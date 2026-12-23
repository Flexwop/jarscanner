import { describe, expect, it } from 'vitest';
import { shouldIntercept } from './clicks';

const here = { origin: 'http://localhost:3000', pathname: '/', search: '' };

const plainClick = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};

function anchor(href: string, attributes: Record<string, string> = {}): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = href;
  for (const [name, value] of Object.entries(attributes)) a.setAttribute(name, value);
  return a;
}

describe('shouldIntercept', () => {
  it('intercepts a plain primary click on a same-origin link', () => {
    expect(shouldIntercept(plainClick, anchor('/how-it-works/'), here)).toBe(true);
  });

  it('intercepts an explicit target="_self"', () => {
    expect(shouldIntercept(plainClick, anchor('/how-it-works/', { target: '_self' }), here)).toBe(
      true,
    );
  });

  it('ignores non-primary buttons', () => {
    expect(shouldIntercept({ ...plainClick, button: 1 }, anchor('/how-it-works/'), here)).toBe(
      false,
    );
  });

  it.each(['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const)(
    'ignores clicks with %s',
    (key) => {
      expect(shouldIntercept({ ...plainClick, [key]: true }, anchor('/how-it-works/'), here)).toBe(
        false,
      );
    },
  );

  it('ignores links with another target', () => {
    expect(shouldIntercept(plainClick, anchor('/how-it-works/', { target: '_blank' }), here)).toBe(
      false,
    );
  });

  it('ignores download links', () => {
    expect(shouldIntercept(plainClick, anchor('/report.json', { download: '' }), here)).toBe(false);
  });

  it('ignores links to another origin', () => {
    expect(shouldIntercept(plainClick, anchor('https://github.com/'), here)).toBe(false);
  });

  it('ignores hash-only changes on the same page', () => {
    expect(shouldIntercept(plainClick, anchor('/#section'), here)).toBe(false);
  });

  it('intercepts a hash link to another page', () => {
    expect(shouldIntercept(plainClick, anchor('/how-it-works/#section'), here)).toBe(true);
  });

  it('ignores events another handler already prevented', () => {
    expect(
      shouldIntercept({ ...plainClick, defaultPrevented: true }, anchor('/how-it-works/'), here),
    ).toBe(false);
  });
});
