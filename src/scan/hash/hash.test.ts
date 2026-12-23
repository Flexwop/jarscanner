// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ascii } from '../../test/zipBuilder';
import { hashFile } from './hashFile';
import { md5 } from './md5';

const noop = () => undefined;

afterEach(() => vi.unstubAllGlobals());

describe('md5', () => {
  // RFC 1321, appendix A.5
  it.each([
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['a', '0cc175b9c0f1b6a831c399e269772661'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
    [
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
      'd174ab98d277d9f5a5611c2c9f419d9f',
    ],
    ['1234567890'.repeat(8), '57edf4a22be3c955ac49da2e2107b67a'],
  ])('of "%s"', (text, expected) => {
    expect(md5(ascii(text))).toBe(expected);
  });

  // from GNU md5sum, around the padding edges
  it.each([
    [55, 'ef1772b6dff9a122358552954ad0df65'],
    [56, '3b0c8ac703f828b04c6c197006d17218'],
    [63, 'b06521f39153d618550606be297466d5'],
    [64, '014842d480b571495a4a0363793f7367'],
    [65, 'c743a45e0d2e6a95cb859adae0248435'],
    [119, '8a7bd0732ed6a28ce75f6dabc90e1613'],
    [120, '5f61c0ccad4cac44c75ff505e1f1e537'],
    [1000000, '7707d6ae4e027c70eea2a935c2296f21'],
  ])('of %i times "a"', (length, expected) => {
    expect(md5(ascii('a'.repeat(length)))).toBe(expected);
  });

  it('reads a view that does not start at the beginning of its buffer', () => {
    expect(md5(ascii('xxabc').subarray(2))).toBe('900150983cd24fb0d6963f7d28e17f72');
  });
});

it('md5 reports every 8 MiB and gives the same sum across the steps', () => {
  const onStep = vi.fn();
  // head -c 20971520 /dev/zero | md5sum
  expect(md5(new Uint8Array(20 * 1024 * 1024), onStep)).toBe('8f4e33f3dc3e414ff94e5fb6905cba8c');
  expect(onStep).toHaveBeenCalledTimes(2);
});

describe('hashFile', () => {
  // NIST, "Cryptographic Standards and Guidelines: Example Values", SHA1.pdf and SHA256.pdf,
  // https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values
  it.each([
    [
      'abc',
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      'a9993e364706816aba3e25717850c26c9cd0d89d',
    ],
    [
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
      '84983e441c3bd26ebaae4aa1f95129e5e54670f1',
    ],
  ])('of "%s"', async (text, sha256, sha1) => {
    expect(await hashFile(new Blob([text]), noop)).toEqual({ sha256, sha1, md5: md5(ascii(text)) });
  });

  it('gives up without WebCrypto or when the file cannot be read', async () => {
    const broken = new Blob(['x']);
    broken.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError'));
    expect(await hashFile(broken, noop)).toBeNull();
    vi.stubGlobal('crypto', {});
    expect(await hashFile(new Blob(['x']), noop)).toBeNull();
  });
});
