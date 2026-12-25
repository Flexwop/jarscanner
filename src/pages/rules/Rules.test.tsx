import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { severities } from '../../scan/findings';
import { indicatorGroups } from '../../scan/rules/catalogue';
import { RouterProvider } from '../../router/RouterProvider';
import { knownFiles } from '../../scan/rules/knownFiles';
import { fileReports } from '../../scan/rules/fileReports';
import { knownHashes } from '../../scan/rules/knownHashes';
import { findReport, published } from '../../scan/rules/published';
import { reports } from '../../scan/rules/reports';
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
    for (const { id, name, by, date, sources } of reports) {
      const { texts = [] } = published.find((own) => own.id === id) ?? {};
      expect(texts.length, id).toBeGreaterThan(0);
      const title = `${name.charAt(0).toUpperCase()}${name.slice(1)}, published by ${by}, ${date}`;
      const heading = screen.getByRole('heading', { name: title });
      const section = heading.parentElement;
      for (const text of texts) expect(section?.textContent).toContain(text);
      for (const { url } of sources) expect(section?.innerHTML).toContain(url);
    }
    expect(document.body.innerHTML).not.toMatch(/thisisafalsepositive\.st|85\.217\.144\.130/);
  });

  it('show the hashes of the files on request, each at its report', async () => {
    render(<Rules />, { wrapper: RouterProvider });
    const [first = ''] = knownFiles['solar-files'] ?? [];
    expect(screen.queryByText(first)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show the hashes' }));
    const section = (await screen.findByText(first)).closest('section');
    expect(section?.textContent).toContain('Files of Solar, published by crashdemons');
    expect(screen.queryByRole('button', { name: 'Show the hashes' })).toBeNull();
    for (const [id, hashes] of Object.entries(knownFiles)) {
      for (const hash of hashes) expect(screen.getByText(hash), id).toBeTruthy();
    }
  });

  it('have hashes that are complete, there once, and belong to a report', () => {
    const all = Object.values(knownFiles).flat();
    expect(new Set(all).size).toBe(all.length);
    for (const hash of all) expect(hash).toMatch(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
    const ids = [...reports, ...fileReports].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.keys(knownFiles)) expect(ids).toContain(id);
    for (const { id } of fileReports) expect(Object.keys(knownFiles)).toContain(id);
  });

  it('give the worker the start of every hash', () => {
    const starts = Object.entries(knownFiles).map(([id, hashes]) => [
      id,
      hashes.map((hash) => hash.slice(0, 16)).join(' '),
    ]);
    expect(knownHashes).toEqual(Object.fromEntries(starts));
  });

  it('have no address in the source that works, and match in every spelling', () => {
    for (const { id, texts } of published) {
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
