import { describe, expect, it } from 'vitest';
import tokensCss from './tokens.css?raw';

function readColors(block: string): Map<string, string> {
  const colors = new Map<string, string>();
  for (const [, name, value] of block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    if (name && value) colors.set(name, value);
  }
  return colors;
}

function themes(): Record<'dark' | 'light', Map<string, string>> {
  const lightStart = tokensCss.indexOf('@media (prefers-color-scheme: light)');
  if (lightStart === -1) throw new Error('no light theme block in tokens.css');
  return {
    dark: readColors(tokensCss.slice(0, lightStart)),
    light: readColors(tokensCss.slice(lightStart)),
  };
}

// WCAG 2
function luminance(hex: string): number {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const backgrounds = ['bg', 'bg-subtle', 'bg-code', 'tint-high', 'tint-medium'];
const fills = ['severity-high', 'severity-medium', 'severity-low', 'severity-info', 'known'];

describe.each(['dark', 'light'] as const)('%s theme', (theme) => {
  const { dark, [theme]: own } = themes();
  const color = (name: string) => {
    // not overridden in light: same as dark
    const value = own.get(name) ?? dark.get(name);
    if (!value) throw new Error(`--${name} is not defined for the ${theme} theme`);
    return value;
  };

  it.each(
    ['fg', 'fg-muted', 'accent', 'error', 'warn'].flatMap((text) =>
      backgrounds.map((bg) => [text, bg] as const),
    ),
  )('--%s on --%s is at least 4.5:1', (text, bg) => {
    expect(contrast(color(text), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['accent', ...fills])('--%s carries its text with at least 4.5:1', (fill) => {
    expect(contrast(color(`${fill}-fg`), color(fill))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(backgrounds)('--border-control on --%s is at least 3:1', (bg) => {
    expect(contrast(color('border-control'), color(bg))).toBeGreaterThanOrEqual(3);
  });
});
