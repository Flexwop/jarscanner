import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { severities } from '../../scan/findings';
import { indicatorGroups } from '../../scan/rules/catalogue';
import { RouterProvider } from '../../router/RouterProvider';
import { findReport, reports } from '../../scan/rules/published';
import Rules from './Rules';

afterEach(cleanup);
const indicators = indicatorGroups.flatMap((group) => group.indicators);

describe('Rules', () => {
  it('lists every rule under its number', () => {
    render(<Rules />, { wrapper: RouterProvider });
    for (const { id, title, looksFor, why, legitimateUses } of indicators) {
      const heading = screen.getByRole('heading', { level: 3, name: `${id}: ${title}` });
      expect(heading.id).toBe(id);
      const text = heading.parentElement?.textContent;
      for (const part of [looksFor, why, legitimateUses]) expect(text).toContain(part);
    }
  });
});

describe('the published indicators', () => {
  it('are listed with their report and a date, and no address can be opened', () => {
    render(<Rules />, { wrapper: RouterProvider });
    for (const { by, date, texts, sources } of reports) {
      const heading = screen.getByRole('heading', { name: new RegExp(`by ${by}, ${date}$`) });
      const section = heading.parentElement;
      for (const text of texts) expect(section?.textContent).toContain(text);
      for (const { url } of sources) expect(section?.innerHTML).toContain(url);
    }
    expect(document.body.innerHTML).not.toMatch(/thisisafalsepositive\.st|85\.217\.144\.130/);
  });

  it('have no address in the source that works, and match in every spelling', () => {
    for (const { id, texts } of reports) {
      for (const text of texts) {
        expect(text, text).not.toMatch(/^[\w-]+\.(?:st|ru|to|com|dev)$|^[\d.]+$/);
        const real = text.replaceAll('[.]', '.');
        expect(findReport(`see ${real.toUpperCase()}!`)).toEqual({ id, at: 4 });
        expect(findReport(`x${real}`) ?? findReport(`${real}x`), text).toBeNull();
      }
    }
  });
});

describe('the catalogue', () => {
  it('has unique numbers and complete entries', () => {
    expect(new Set(indicators.map(({ id }) => id)).size).toBe(indicators.length);
    for (const { id, severity, title, sources, ...texts } of indicators) {
      expect(id).toMatch(/^[A-Z]+-\d{3}$/);
      expect(severities).toContain(severity);
      expect(title, id).toMatch(/^[A-Z].*[^.]$/);
      for (const text of [texts.looksFor, texts.why, texts.legitimateUses]) {
        expect(text, id).toMatch(/^[\w./].*[.]$/);
      }
      expect(texts.evidence.length, id).toBeGreaterThan(0);
      expect(sources.length, id).toBeGreaterThan(0);
      for (const { url } of sources) expect(new URL(url).protocol).toBe('https:');
    }
  });
});
