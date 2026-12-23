export type FileType = 'windows' | 'linux' | 'macos' | 'class' | 'zip' | 'script';

/** the PE header can start later, see isWindowsProgram */
export const headBytes = 4096;

/**
 * PE https://learn.microsoft.com/windows/win32/debug/pe-format
 * ELF https://man7.org/linux/man-pages/man5/elf.5.html
 * Mach-O: mach-o/loader.h and mach-o/fat.h, ZIP: APPNOTE 4.3.7, class files: JVMS 4.1
 */
export function detectFileType(head: Uint8Array): FileType | null {
  if (head.length < 4) return null;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  switch (view.getUint32(0)) {
    case 0x7f454c46:
      return 'linux';
    // 64 and 32 bit, both byte orders
    case 0xfeedface:
    case 0xfeedfacf:
    case 0xcefaedfe:
    case 0xcffaedfe:
      return 'macos';
    case 0x504b0304:
      return 'zip';
    case 0xcafebabe:
      // fat Mach-O has the same magic as class files. Next comes the CPU count there, the version
      // (45+) here.
      return head.length >= 8 && view.getUint32(4) < 45 ? 'macos' : 'class';
  }
  if (view.getUint16(0) === 0x4d5a) return isWindowsProgram(view) ? 'windows' : null;
  return view.getUint16(0) === 0x2321 && isShebang(head) ? 'script' : null;
}

// "MZ" alone isn't enough, "PE\0\0" has to be at the offset stored at 0x3C
function isWindowsProgram(view: DataView): boolean {
  if (view.byteLength < 0x40) return false;
  const header = view.getUint32(0x3c, true);
  // beyond what we kept, assume it's there
  if (header + 4 > view.byteLength) return header < 0x100000;
  return view.getUint32(header) === 0x50450000;
}

function isShebang(head: Uint8Array): boolean {
  let at = 2;
  while (head[at] === 0x20) at += 1;
  return head[at] === 0x2f;
}
