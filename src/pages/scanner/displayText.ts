// "mod<U+202E>gpj.jar" would show up as "modraj.jpg" (https://trojansource.codes/)
const invisible = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

export function displayText(text: string): string {
  return text.replace(invisible, (char) =>
    // surrogate pairs as two escapes, like in Java source
    Array.from(
      { length: char.length },
      (_, i) => `\\u${char.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`,
    ).join(''),
  );
}
