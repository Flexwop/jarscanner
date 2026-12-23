// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseJson } from './json';
import { parseManifest } from './manifest';
import { parseToml } from './toml';
import type { Parsed } from './values';
import { parseYaml } from './yaml';

// drops the null prototypes
const plain = ({ value }: Parsed) => JSON.parse(JSON.stringify(value)) as unknown;

describe('parseJson', () => {
  it('leaves comment marks inside strings alone', () => {
    const source = `{ /* a */ "url": "https://x/*y*/", // "b"\n "q": "\\"//" }`;
    expect(parseJson(source)).toEqual({
      value: { url: 'https://x/*y*/', q: '"//' },
      error: null,
    });
  });

  it('gives up on anything else', () => {
    for (const source of ['{ a: 1 }', '{"a": 1,}', '/*', '"', '']) {
      expect(parseJson(source).error, source).toBe('It is not valid JSON.');
    }
  });
});

describe('parseToml', () => {
  // Taken from https://toml.io/en/v1.0.0
  it('reads the forms of the specification', () => {
    const source = `
# This is a full-line comment
key = "value"  # This is a comment at the end of a line
another = "# This is not a comment"
bare_key = "value"
bare-key = "value"
"character encoding" = "value"
physical.color = "orange"
site."google.com" = true
str = "I'm a string. \\"You can quote me\\". Name\\tJos\\u00E9\\nLocation\\tSF."
str1 = """
Roses are red
Violets are blue"""
str2 = """\\
       The quick brown \\
       fox jumps over \\
       the lazy dog.\\
       """
str6 = """Here are fifteen quotation marks: ""\\"""\\"""\\"""\\"""\\"."""
str7 = """"This," she said, "is just a pointless statement.""""
winpath  = 'C:\\Users\\nodejs\\templates'
lines  = '''
The first newline is
trimmed in raw strings.
'''
int5 = 1_000
odt1 = 1979-05-27T07:32:00Z
nested_mixed_array = [ [ 1, 2 ], ["a", "b", "c"] ]
integers3 = [
  1,
  2, # this is ok
]
point = { x = 1, y = 2 }
animal = { type.name = "pug" }
[dog."tater.man"]
type.name = "pug"
[[fruits]]
name = "apple"
[fruits.physical]
color = "red"
[[fruits.varieties]]
name = "red delicious"
[[fruits]]
name = "banana"
`;
    const result = parseToml(source);
    expect(result.error).toBeNull();
    expect(plain(result)).toEqual({
      key: 'value',
      another: '# This is not a comment',
      bare_key: 'value',
      'bare-key': 'value',
      'character encoding': 'value',
      physical: { color: 'orange' },
      site: { 'google.com': 'true' },
      str: 'I\'m a string. "You can quote me". Name\tJosé\nLocation\tSF.',
      str1: 'Roses are red\nViolets are blue',
      str2: 'The quick brown fox jumps over the lazy dog.',
      str6: 'Here are fifteen quotation marks: """"""""""""""".',
      str7: '"This," she said, "is just a pointless statement."',
      winpath: 'C:\\Users\\nodejs\\templates',
      lines: 'The first newline is\ntrimmed in raw strings.\n',
      int5: '1_000',
      odt1: '1979-05-27T07:32:00Z',
      nested_mixed_array: [
        ['1', '2'],
        ['a', 'b', 'c'],
      ],
      integers3: ['1', '2'],
      point: { x: '1', y: '2' },
      animal: { type: { name: 'pug' } },
      dog: { 'tater.man': { type: { name: 'pug' } } },
      fruits: [
        { name: 'apple', physical: { color: 'red' }, varieties: [{ name: 'red delicious' }] },
        { name: 'banana' },
      ],
    });
  });

  it.each([
    ['a = 1\nb =\n', 2],
    ['a = "open\n', 1],
    ['a = """\nopen\n', 1],
    ['a = "\\q"\n', 1],
    ['a = "\\UFFFFFFFF"\n', 1],
    ['a = "x" y\n', 1],
    ['a = 1\na.b = 2\n', 2],
    ['a = 1\n[[a]]\n', 2],
    ['a = ["x" 2]\n', 1],
    ['a = []\n[a.b]\n', 2],
    ['[a\n', 1],
    ['= 1\n', 1],
    ['just text\n', 1],
  ])('stops with a line number: %j', (source, line) => {
    expect(parseToml(source).error).toMatch(new RegExp(`^Line ${line}: .+\\.$`));
  });
});

describe('parseYaml', () => {
  it('reads the forms plugin.yml files use', () => {
    const source = `---
plain: Bob's plugin: the "best"#1 # comment
double: "a \\"b\\" \\u00fc # c"
single: 'it''s'
"quoted key": x
url: http://x.y/#anchor
number: 1.10
empty:
nothing: ~
flow: [a, 'b, c', "d"]
long: [
  a,
  b
]
same:
- one
- "two"
deep:
  A:
    required: false
  'B':
over: first
  second
text: |
  one

    two # kept
folded: >-
  one
  two

  three
`;
    const keys = [
      ...['plain', 'double', 'single', 'quoted key', 'url', 'number', 'empty', 'nothing'],
      ...['flow', 'long', 'same', 'deep', 'over', 'text', 'folded'],
    ];
    const result = parseYaml(source.replaceAll('\n', '\r\n'), keys);
    expect(result.error).toBeNull();
    expect(plain(result)).toEqual({
      plain: 'Bob\'s plugin: the "best"#1',
      double: 'a "b" ü # c',
      single: "it's",
      'quoted key': 'x',
      url: 'http://x.y/#anchor',
      number: '1.10',
      empty: '',
      nothing: '',
      flow: ['a', 'b, c', 'd'],
      long: ['a', 'b'],
      same: ['one', 'two'],
      deep: { A: { required: 'false' }, B: '' },
      over: 'first second',
      text: 'one\n\n  two # kept',
      folded: 'one two\n\nthree',
    });
  });

  it('ignores what it was not asked for, however odd', () => {
    const source =
      'permissions: &x\n  a: {b: [c]}\n  - d\n<<: *x\nname: a\ncommands:\n\t?: [\nversion: 1\n';
    const result = parseYaml(source, ['name', 'version']);
    expect(plain(result)).toEqual({ name: 'a', version: '1' });
  });

  it.each([
    ['name: &a x\n', 1],
    ['name: !!str x\n', 1],
    ['name: "open\n', 1],
    ['name: "\\q"\n', 1],
    ['name: {a: b}\n', 1],
    ['name: [a\n', 1],
    ['name: x\n  y: z\n', 2],
    ['name:\n  - a: b\n', 2],
    ['name:\n  - [a]\n', 2],
    ['name:\n    a: b\n  c: d\n', 3],
    ['name: |x\n', 1],
    ['just text\n', 1],
  ])('says where it could not read an asked key: %j', (source, line) => {
    expect(parseYaml(source, ['name']).error).toMatch(new RegExp(`^Line ${line}: .+\\.$`));
  });
});

describe('parseManifest', () => {
  it('joins continued lines and stops after the main section', () => {
    const source =
      'Manifest-Version: 1.0\r\nImplementation-Version: 1.\r\n 2.3\r\nBad\r\n\r\nName: a/B.class\r\nX: 1\r\n';
    expect([...parseManifest(source)]).toEqual([
      ['manifest-version', '1.0'],
      ['implementation-version', '1.2.3'],
    ]);
    expect(parseManifest('A: 1\n\nB: 2').size).toBe(1);
  });
});
