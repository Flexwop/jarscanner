import { describe, expect, it } from 'vitest';
import { pages } from './registry';

describe('page registry', () => {
  it('has unique kebab-case slugs', () => {
    const slugs = pages.map((page) => page.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('has unique descriptions of 50-160 characters', () => {
    const descriptions = pages.map((page) => page.description);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    for (const description of descriptions) {
      expect(description.length).toBeGreaterThanOrEqual(50);
      expect(description.length).toBeLessThanOrEqual(160);
    }
  });

  it('keeps summaries to one short line', () => {
    for (const page of pages) expect(page.summary.length).toBeLessThanOrEqual(80);
  });
});
