import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '../../../router/RouterProvider';
import { codeClass, type CodeBuilder } from '../../../test/codeBuilder';
import { ascii, buildZip, type EntrySpec } from '../../../test/zipBuilder';
import { createHandler } from '../../../scan/handleRequest';
import type { WorkerMessage, WorkerRequest } from '../../../scan/messages';
import { Result } from '../Result';
import { CodeToggle } from './CodeToggle';
import { connectWorker, contentsOf } from './contentsClient';

afterEach(cleanup);
// jsdom can't scroll
const scrolled = vi.fn();
Element.prototype.scrollIntoView = scrolled;

const end = (code: CodeBuilder) => code.op(0xb1);
const nops = (count: number) => Array.from({ length: count }, () => 0);
const markup = '<img src=x onerror=alert(1)>';

const classes: EntrySpec[] = [
  {
    name: 'com/example/Main.class',
    data: codeClass(
      'com/example/Main',
      {
        'run()V': (code) => end(code.op(...nops(300)).text('https://pastebin.com/raw/abcd1234')),
        'static hides(I)Ljava/lang/String;': (code) =>
          end(code.text(`${markup}\u202e\u0007`).hiddenText('example')),
        'native outside()V': () => undefined,
      },
      { constants: { KEY: '[B' } },
    ),
  },
  { name: 'assets/<b>bold</b>.txt', data: ascii('hello') },
];

async function show(entries = classes) {
  const messages: WorkerMessage[] = [];
  const worker = { onmessage: null, onerror: null } as unknown as Worker;
  const handle = createHandler((message) => {
    if (message.type === 'contents') act(() => void worker.onmessage?.({ data: message } as never));
    else messages.push(message);
  });
  worker.postMessage = (request: WorkerRequest) => void handle(request);
  const file = new File([await buildZip(entries.map((e) => ({ ...e, stored: true })))], 'mod.jar');
  await handle({ type: 'scan', file });
  const message = messages.at(-1);
  if (message?.type !== 'result') throw new Error('no result');
  render(
    <Result
      file={file}
      result={message.result}
      contents={contentsOf(connectWorker(worker))}
      onAnother={() => undefined}
    />,
    { wrapper: RouterProvider },
  );
}
const finding = (name: string) => screen.getByRole('group', { name });
const openList = async (
  name: 'List of entries' | 'Texts in the code' | 'Addresses in the code',
) => {
  fireEvent.click(screen.getByRole('tab', { name: 'Contents' }));
  if (name !== 'List of entries') await userEvent.click(screen.getByText(name));
};
const view = (name = 'com.example.Main') => screen.findByRole('region', { name });

describe('the list of addresses', () => {
  it('shows an address of the code as text, not as a link', async () => {
    await show();
    await openList('Addresses in the code');
    expect(await screen.findByText('Search the addresses')).toBeTruthy();
    const found = await screen.findAllByText('https://pastebin.com/raw/abcd1234');
    expect(found.every((element) => element.closest('a') === null)).toBe(true);
  });
});

describe('the code of a finding', () => {
  const show005 = () =>
    within(finding('Medium: Reads from a paste site NET-005')).getByRole('button', {
      name: 'Show code of place 1 of NET-005',
    });

  it('opens at the marked instruction, which gets the focus, and closes again', async () => {
    await show();
    const button = show005();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(button);
    const code = await view();
    expect(await within(code).findByText('Found here')).toBeTruthy();
    const row = document.activeElement as HTMLElement;
    expect(row.tagName).toBe('TR');
    expect(row.textContent).toContain('300ldc_w String https://pastebin.com/raw/abcd1234');
    expect(scrolled).toHaveBeenCalled();
    expect(within(code).getAllByText('203 to 302 of 302 instructions')).toHaveLength(2);
    expect(within(code).getByText('void run()')).toBeTruthy();

    await userEvent.click(within(code).getByRole('button', { name: 'Close class' }));
    expect(screen.queryByRole('region', { name: 'com.example.Main' })).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('can be used with the keyboard alone: other parts, other methods, fields', async () => {
    await show();
    show005().focus();
    await userEvent.keyboard('{Enter}');
    const code = await view();
    const name = 'Previous instructions';
    const [previous] = await within(code).findAllByRole('button', { name });
    if (!previous) throw new Error('no button');
    previous.focus();
    await userEvent.keyboard('{Enter}');
    await within(code).findAllByText('103 to 202 of 302 instructions');
    await userEvent.keyboard('{Enter}{Enter}{Enter}');
    await within(code).findAllByText('1 to 100 of 302 instructions');
    expect(document.activeElement).toBe(previous);
    expect(previous.getAttribute('aria-disabled')).toBe('true');

    within(code).getByRole('button', { name: 'All methods and fields of this class' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(await within(code).findByText('3 methods')).toBeTruthy();
    expect(within(code).getByText('static final byte[] KEY')).toBeTruthy();
    expect(within(code).getByText('native void outside()').closest('li')?.textContent).toContain(
      '(no code)',
    );
    within(code).getByRole('button', { name: 'static String hides(int)' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(await within(code).findByText('invokespecial')).toBeTruthy();
    expect(within(code).queryByText('Found here')).toBeNull();
  });
});

describe('a call', () => {
  const caller: EntrySpec = {
    name: 'com/example/Start.class',
    data: codeClass('com/example/Start', {
      'run()V': (code) =>
        end(
          code
            .op(...nops(150))
            .text('https://pastebin.com/raw/abcd1234')
            .callStatic('com/example/Net', 'get', '()V')
            .callStatic('java/lang/System', 'gc', '()V'),
        ),
    }),
  };
  const called: EntrySpec = {
    name: 'com/example/Net.class',
    data: codeClass('com/example/Net', { 'other()V': end, 'static get()V': end }),
  };

  it('opens the method it calls, and leads back to where it is', async () => {
    await show([caller, called]);
    await userEvent.click(screen.getByRole('button', { name: 'Show code of place 1 of NET-005' }));
    const start = await view('com.example.Start');
    const link = await within(start).findByRole('button', { name: 'com/example/Net.get:()V' });
    expect(within(start).queryByRole('button', { name: /System/ })).toBeNull();
    link.focus();
    await userEvent.keyboard('{Enter}');
    const net = await view('com.example.Net');
    expect(await within(net).findByText('static void get()')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('static void get()');
    expect(within(net).queryByText('Found here')).toBeNull();

    await userEvent.click(within(net).getByRole('button', { name: 'Back to com.example.Start' }));
    const again = await view('com.example.Start');
    expect((await within(again).findByText('You came from here')).closest('tr')).toBe(
      document.activeElement,
    );
    expect(document.activeElement?.textContent).toContain('com/example/Net.get:()V');
    expect(within(again).queryByRole('button', { name: /^Back to/ })).toBeNull();
    await userEvent.click(within(again).getByRole('button', { name: 'Close class' }));
    expect(document.activeElement?.textContent).toBe('Show code of place 1 of NET-005');
  });
});

describe('the Java view', () => {
  it('has brackets, says what it is, and marks the statement of the finding', async () => {
    // while (arg1 != 0) Net.get("..."), with the condition behind the body
    const loop = codeClass('com/example/Main', {
      'static run(I)V': (code) =>
        end(
          code
            .op(0xa7, 0, 9)
            .text('https://pastebin.com/raw/abcd1234')
            .callStatic('com/example/Net', 'get', '(Ljava/lang/String;)V')
            .op(0x1a, 0x9a, 0xff, 0xf9),
        ),
    });
    await show([{ name: 'com/example/Main.class', data: loop }]);
    await userEvent.click(screen.getByRole('button', { name: 'Show code of place 1 of NET-005' }));
    const main = await view();
    await userEvent.click(
      await within(main).findByRole('button', { name: 'Show as Java (simplified)' }),
    );
    const java = await within(main).findByRole('region', { name: 'Java-like view of the method' });
    expect(java.textContent).toBe(
      ['  while (arg1 != 0) {', '    Net.get("https://pastebin.com/raw/abcd1234");', '  }'].join(
        '\n',
      ) + '\n  return;\n',
    );
    const marked = [...java.querySelectorAll('span')].filter(({ className }) => className !== '');
    expect(marked.map(({ textContent }) => textContent.trim())).toEqual([
      'Net.get("https://pastebin.com/raw/abcd1234");',
    ]);
    expect(main.textContent).toContain('This is not the original source');
    expect(main.textContent).not.toContain('goto');
  });
});

describe('a text file', () => {
  const settings = `first <b>line</b>\r\n\turl = https://pastebin.com/raw/abcd1234\u202e\nlast`;

  it('opens at the text of a finding, as text', async () => {
    await show([{ name: 'config.txt', data: ascii(settings) }]);
    await userEvent.click(screen.getByRole('button', { name: 'Show text of place 1 of NET-005' }));
    const box = within(await view('config.txt')).getByRole('region', {
      name: 'Text of config.txt',
    });
    expect(box.tabIndex).toBe(0);
    expect(box.textContent).toBe(
      'first <b>line</b>\n\turl = https://pastebin.com/raw/abcd1234\\u202E\nlast',
    );
    expect(box.querySelector('mark')?.textContent).toContain('pastebin.com/raw/abcd1234');
    expect(box.querySelector('b')).toBeNull();
  });

  it('opens from the list of entries, and other files do not', async () => {
    await show([
      { name: 'config.txt', data: ascii(settings) },
      { name: 'data.bin', data: Uint8Array.of(0, 1, 2) },
    ]);
    await openList('List of entries');
    const button = await screen.findByRole('button', { name: 'config.txt' });
    expect(screen.queryByRole('button', { name: 'data.bin' })).toBeNull();
    await userEvent.click(button);
    const text = await view('config.txt');
    expect(document.activeElement?.textContent).toBe('config.txt');
    await userEvent.click(within(text).getByRole('button', { name: 'Close text' }));
    expect(document.activeElement).toBe(button);
  });
});

describe('the contents', () => {
  it('list and search the entries, and open classes', async () => {
    await show();
    await openList('List of entries');
    const list = await screen.findByRole('list', { name: 'entries' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('assets/<b>bold</b>.txt')).toBeTruthy();
    expect(list.querySelector('b')).toBeNull();

    await userEvent.type(screen.getByLabelText('Search the paths'), 'MAIN');
    await waitFor(() => expect(screen.getByText('1 entry')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'com/example/Main.class' }));
    const code = await view();
    expect(document.activeElement?.textContent).toBe('com.example.Main');
    expect(code.textContent).toContain('Compiled for Java 8');
    expect(await within(code).findByText('3 methods')).toBeTruthy();
  });

  it('list and search the texts, with odd characters made visible', async () => {
    await show();
    await openList('Texts in the code');
    const search = await screen.findByLabelText('Search the texts');
    await userEvent.type(search, 'IMG SRC');
    await waitFor(() => expect(screen.getByText('1 text')).toBeTruthy());
    const texts = () => screen.getByRole('list', { name: 'texts' });
    expect(texts().textContent).toContain(`${markup}\\u202E\\u0007`);
    expect(document.querySelector('img')).toBeNull();

    await userEvent.clear(search);
    await userEvent.click(screen.getByLabelText('Only texts that were hidden in the file'));
    await waitFor(() => expect(texts().textContent).toContain('hidden as single characters'));
    expect(within(texts()).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(within(texts()).getByRole('button', { name: 'Show code of text 1' }));
    expect(await within(await view()).findByText('Found here')).toBeTruthy();
  });

  it('draw at most 100 items of a long list and go on from its end', async () => {
    const many = Array.from({ length: 250 }, (_, i) => ({
      ...{ name: `${String(i).padStart(3, '0')}.txt`, data: ascii('x') },
    }));
    await show(many);
    await openList('List of entries');
    const list = await screen.findByRole('list', { name: 'entries' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(100);
    const next = screen.getAllByRole('button', { name: 'Next entries' });
    expect(next).toHaveLength(2);
    await userEvent.click(next[1] as HTMLElement);
    expect(await screen.findAllByText('101 to 200 of 250 entries')).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByRole('list', { name: 'entries' }));
  });

  it('say so when a class cannot be read any more', async () => {
    render(
      <CodeToggle
        contents={{ ask: () => Promise.resolve(null) }}
        target={{ entry: 1 }}
        heading="h4"
      >
        Show code
      </CodeToggle>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show code' }));
    expect(await screen.findByText(/^Error: This class could not be read/)).toBeTruthy();
  });

  it('makes no promise about the file in any state', async () => {
    await show();
    await openList('List of entries');
    await userEvent.click(await screen.findByRole('button', { name: 'com/example/Main.class' }));
    await within(await view()).findByText('3 methods');
    await openList('Texts in the code');
    await screen.findByRole('list', { name: 'texts' });
    const code = await view();
    await userEvent.click(within(code).getByRole('button', { name: 'void run()' }));
    await within(code).findAllByText('1 to 100 of 302 instructions');
    // "!" is left out, it's in the code of many files. The advice mentions a virus scan.
    expect(document.body.textContent.replaceAll('virus scan', '')).not.toMatch(
      /\b(safe|safely|clean|secure|trusted|verified|malware|virus|antivirus|threats?|infected|harmless)\b/i,
    );
  });
});
