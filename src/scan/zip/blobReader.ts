const windowBytes = 64 * 1024;

/**
 * Keeps the last 64 KiB, most reads are small and sequential. Returned arrays are views, copy them
 * to keep them.
 */
export class BlobReader {
  readonly size: number;
  readonly #blob: Blob;
  #window = new Uint8Array(0);
  #windowStart = 0;

  constructor(blob: Blob) {
    this.#blob = blob;
    this.size = blob.size;
  }

  // null if any part is outside the file
  async read(start: number, length: number): Promise<Uint8Array<ArrayBuffer> | null> {
    const end = start + length;
    // written this way so NaN and Infinity fail too
    if (!(start >= 0 && length >= 0 && end <= this.size)) return null;
    if (start < this.#windowStart || end > this.#windowStart + this.#window.length) {
      const windowEnd = Math.min(this.size, Math.max(end, start + windowBytes));
      this.#window = new Uint8Array(await this.#blob.slice(start, windowEnd).arrayBuffer());
      this.#windowStart = start;
    }
    return this.#window.subarray(start - this.#windowStart, end - this.#windowStart);
  }
}
