import type { FileErrorCode } from '@kavo/shared';

export type TextEncodingName = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

export type DecodeResult =
  { ok: true; text: string; encoding: TextEncodingName } | { ok: false; code: FileErrorCode };

/** Share of NUL bytes at odd/even offsets that marks BOM-less UTF-16 text. */
function looksUtf16WithoutBom(buf: Buffer): 'utf-16le' | 'utf-16be' | null {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  let evenNul = 0;
  let oddNul = 0;
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) {
      if (i % 2 === 0) evenNul++;
      else oddNul++;
    }
  }
  const half = sample.length / 2;
  if (oddNul > half * 0.3 && evenNul === 0) return 'utf-16le';
  if (evenNul > half * 0.3 && oddNul === 0) return 'utf-16be';
  return null;
}

/**
 * Turns an uploaded file into text (§9.4 "UTF-8/UTF-16 sniff"). Order: byte-order
 * marks → BOM-less UTF-16 → strict UTF-8 → Windows-1252, the usual encoding of
 * non-UTF-8 exports from Indian banks. Binary files (NUL bytes that aren't UTF-16,
 * or a PDF signature) are rejected instead of being parsed as garbage.
 */
export function decodeStatement(buf: Buffer): DecodeResult {
  if (buf.length === 0) return { ok: false, code: 'EMPTY_FILE' };
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ok: false, code: 'NOT_TEXT' };

  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { ok: true, text: buf.subarray(3).toString('utf8'), encoding: 'utf-8' };
  }
  if (buf[0] === 0xff && buf[1] === 0xfe) {
    return {
      ok: true,
      text: new TextDecoder('utf-16le').decode(buf.subarray(2)),
      encoding: 'utf-16le',
    };
  }
  if (buf[0] === 0xfe && buf[1] === 0xff) {
    return {
      ok: true,
      text: new TextDecoder('utf-16be').decode(buf.subarray(2)),
      encoding: 'utf-16be',
    };
  }

  const utf16 = looksUtf16WithoutBom(buf);
  if (utf16) return { ok: true, text: new TextDecoder(utf16).decode(buf), encoding: utf16 };
  if (buf.includes(0)) return { ok: false, code: 'NOT_TEXT' };

  try {
    return {
      ok: true,
      text: new TextDecoder('utf-8', { fatal: true }).decode(buf),
      encoding: 'utf-8',
    };
  } catch {
    return {
      ok: true,
      text: new TextDecoder('windows-1252').decode(buf),
      encoding: 'windows-1252',
    };
  }
}
