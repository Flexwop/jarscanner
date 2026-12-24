import { useRef } from 'react';
import { Link } from '../../router/Link';
import { About } from './About';
import { FileField } from './FileField';
import { ScanProgress } from './ScanProgress';
import { useScan } from './useScan';
import styles from './Scanner.module.css';

export function Scanner() {
  const { state, announcement, start, startMany, reset } = useScan();
  const input = useRef<HTMLInputElement>(null);

  const isMany = state.status === 'many';
  const isDone = state.status === 'done' || isMany;

  const focusInput = () => input.current?.focus();

  return (
    <>
      <h1 tabIndex={-1} className={isDone ? 'visually-hidden' : undefined}>
        Jar scanner
      </h1>
      {!isDone && (
        <p className="summary">Look inside a Minecraft mod or plugin .jar without running it.</p>
      )}

      <FileField
        input={input}
        error={state.status === 'failed' ? state.message : null}
        isHidden={isDone}
        onFile={start}
        onMany={startMany}
      />
      {!isDone && (
        <>
          <h2>Why trust it</h2>
          <ul>
            <li>Your file is read in your browser and never uploaded.</li>
            <li>
              Every <Link href="/rules/">rule</Link> is listed, with its reason and source.
            </li>
            <li>
              It is <Link href="/how-it-works/#real-files">tried on real harmful files</Link>.
            </li>
            <li>
              The <a href="https://github.com/Flexwop/jarscanner">source code</a> is public.
            </li>
          </ul>
          <p>
            <Link href="/changes/#checks">What it checks</Link>
          </p>
        </>
      )}
      <noscript>
        <p className="error">Error: The scan needs JavaScript, which is switched off.</p>
      </noscript>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      {state.status === 'scanning' && (
        <ScanProgress
          file={state.file}
          progress={state.progress}
          onCancel={() => {
            reset('cancelled');
            focusInput();
          }}
        />
      )}
      {state.status === 'collecting' && <p>Looking for files.</p>}
      {state.status === 'cancelled' && <p>Scan cancelled.</p>}
      {isMany && (
        <state.View
          picked={state.picked}
          scan={state.scan}
          onClose={() => {
            reset('idle');
            // the field is still hidden until the next render
            setTimeout(focusInput);
          }}
        />
      )}
      {state.status === 'done' && (
        <state.View
          file={state.file}
          result={state.result}
          contents={state.contents}
          onAnother={() => input.current?.click()}
        />
      )}

      {isDone ? (
        <details className={styles.about}>
          <summary>About this scanner: what it does, what it does not do, and its limits</summary>
          <About />
        </details>
      ) : (
        <About />
      )}
    </>
  );
}
