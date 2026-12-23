import { describe, expect, it } from 'vitest';
import { problemKinds } from '../../scan/problems';
import { displayText } from './displayText';
import { describeVersions } from './javaVersion';
import { count, formatBytes } from './numbers';
import { problemTexts } from './problemTexts';

describe('displayText', () => {
  it('shows characters that hide or reorder text', () => {
    expect(displayText('mod\u202Egpj.jar')).toBe('mod\\u202Egpj.jar');
    expect(displayText('a\u0000b\nc\u200Bd\uFEFF\u2028')).toBe(
      'a\\u0000b\\u000Ac\\u200Bd\\uFEFF\\u2028',
    );
    // soft hyphen, half a surrogate pair, tag character
    expect(displayText('a\u00ADb\uD800c\u{E0061}')).toBe('a\\u00ADb\\uD800c\\uDB40\\uDC61');
  });

  it('leaves ordinary text of any script alone', () => {
    const text = 'Größe/тест/模组 (1).jar <b>&amp;</b> 😀';
    expect(displayText(text)).toBe(text);
  });
});

describe('describeVersions', () => {
  const range = (oldest: number, newest: number) =>
    describeVersions({ oldest: { major: oldest, minor: 0 }, newest: { major: newest, minor: 0 } });

  it('names Java versions', () => {
    expect(describeVersions(null)).toBe('No class files');
    expect(range(52, 52)).toBe('Java 8 (class file version 52)');
    expect(range(52, 65)).toBe('Java 8 to Java 21 (class file versions 52 to 65)');
    expect(range(45, 48)).toBe('Java 1.1 to Java 1.4 (class file versions 45 to 48)');
    expect(range(3, 71)).toBe(
      'an unknown Java version to a Java version after 26 (class file versions 3 to 71)',
    );
  });
});

describe('numbers', () => {
  it('formats counts and sizes', () => {
    expect(count(1, 'entry', 'entries')).toBe('1 entry');
    expect(count(1204, 'class', 'classes')).toBe('1,204 classes');
    expect(formatBytes(0)).toBe('0 bytes');
    expect(formatBytes(1536)).toBe('1.5 kB');
    expect(formatBytes(256 * 1024 * 1024)).toBe('256 MB');
  });
});

describe('problemTexts', () => {
  it('has a text for every kind that ends as a sentence', () => {
    for (const kind of problemKinds) {
      for (const n of [1, 2]) expect(problemTexts[kind].text(n), kind).toMatch(/^[A-Z0-9].*\.$/);
    }
  });
});
