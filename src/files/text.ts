/**
 * A text file's bytes as text (the web's `viewers/text.ts`): UTF-8 when the bytes are valid UTF-8,
 * else Windows-1250, the older Romanian files' encoding; the student can pick another. Decoded here
 * rather than with `TextDecoder`, which only knows UTF-8 on the phone.
 */

export const ENCODINGS = ['utf-8', 'windows-1250', 'iso-8859-2'] as const
export type Encoding = (typeof ENCODINGS)[number]

/** Bytes 0x80–0xFF in the single-byte encodings. */
const HIGH: Record<Exclude<Encoding, 'utf-8'>, string> = {
  'windows-1250':
    '\u20ac\ufffd\u201a\ufffd\u201e\u2026\u2020\u2021\ufffd\u2030\u0160\u2039\u015a\u0164' +
    '\u017d\u0179\ufffd\u2018\u2019\u201c\u201d\u2022\u2013\u2014\ufffd\u2122\u0161\u203a' +
    '\u015b\u0165\u017e\u017a\u00a0\u02c7\u02d8\u0141\u00a4\u0104\u00a6\u00a7\u00a8\u00a9' +
    '\u015e\u00ab\u00ac\u00ad\u00ae\u017b\u00b0\u00b1\u02db\u0142\u00b4\u00b5\u00b6\u00b7' +
    '\u00b8\u0105\u015f\u00bb\u013d\u02dd\u013e\u017c\u0154\u00c1\u00c2\u0102\u00c4\u0139' +
    '\u0106\u00c7\u010c\u00c9\u0118\u00cb\u011a\u00cd\u00ce\u010e\u0110\u0143\u0147\u00d3' +
    '\u00d4\u0150\u00d6\u00d7\u0158\u016e\u00da\u0170\u00dc\u00dd\u0162\u00df\u0155\u00e1' +
    '\u00e2\u0103\u00e4\u013a\u0107\u00e7\u010d\u00e9\u0119\u00eb\u011b\u00ed\u00ee\u010f' +
    '\u0111\u0144\u0148\u00f3\u00f4\u0151\u00f6\u00f7\u0159\u016f\u00fa\u0171\u00fc\u00fd' +
    '\u0163\u02d9',
  'iso-8859-2':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d' +
    '\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b' +
    '\u009c\u009d\u009e\u009f\u00a0\u0104\u02d8\u0141\u00a4\u013d\u015a\u00a7\u00a8\u0160' +
    '\u015e\u0164\u0179\u00ad\u017d\u017b\u00b0\u0105\u02db\u0142\u00b4\u013e\u015b\u02c7' +
    '\u00b8\u0161\u015f\u0165\u017a\u02dd\u017e\u017c\u0154\u00c1\u00c2\u0102\u00c4\u0139' +
    '\u0106\u00c7\u010c\u00c9\u0118\u00cb\u011a\u00cd\u00ce\u010e\u0110\u0143\u0147\u00d3' +
    '\u00d4\u0150\u00d6\u00d7\u0158\u016e\u00da\u0170\u00dc\u00dd\u0162\u00df\u0155\u00e1' +
    '\u00e2\u0103\u00e4\u013a\u0107\u00e7\u010d\u00e9\u0119\u00eb\u011b\u00ed\u00ee\u010f' +
    '\u0111\u0144\u0148\u00f3\u00f4\u0151\u00f6\u00f7\u0159\u016f\u00fa\u0171\u00fc\u00fd' +
    '\u0163\u02d9',
}

/** Code units are joined in slices: `String.fromCharCode` takes a bounded argument list. */
const SLICE = 8192

function join(units: Uint16Array, length: number): string {
  let text = ''
  for (let i = 0; i < length; i += SLICE)
    text += String.fromCharCode(...units.subarray(i, Math.min(length, i + SLICE)))
  return text
}

/** UTF-8, or null when the bytes aren't valid UTF-8 (overlongs, surrogates, cut sequences). */
function utf8(bytes: Uint8Array): string | null {
  const units = new Uint16Array(bytes.length)
  let n = 0
  let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0
  while (i < bytes.length) {
    const b = bytes[i]
    if (b < 0x80) {
      units[n++] = b
      i++
      continue
    }
    let need: number
    let cp: number
    let min: number
    if (b >= 0xc2 && b <= 0xdf) [need, cp, min] = [1, b & 0x1f, 0x80]
    else if (b >= 0xe0 && b <= 0xef) [need, cp, min] = [2, b & 0x0f, 0x800]
    else if (b >= 0xf0 && b <= 0xf4) [need, cp, min] = [3, b & 0x07, 0x10000]
    else return null
    if (i + need >= bytes.length) return null
    for (let k = 1; k <= need; k++) {
      const c = bytes[i + k]
      if ((c & 0xc0) !== 0x80) return null
      cp = (cp << 6) | (c & 0x3f)
    }
    if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null
    if (cp >= 0x10000) {
      cp -= 0x10000
      units[n++] = 0xd800 + (cp >> 10)
      units[n++] = 0xdc00 + (cp & 0x3ff)
    } else units[n++] = cp
    i += need + 1
  }
  return join(units, n)
}

function singleByte(bytes: Uint8Array, encoding: Exclude<Encoding, 'utf-8'>): string {
  const high = HIGH[encoding]
  const units = new Uint16Array(bytes.length)
  for (let i = 0; i < bytes.length; i++)
    units[i] = bytes[i] < 0x80 ? bytes[i] : high.charCodeAt(bytes[i] - 0x80)
  return join(units, bytes.length)
}

/** The text: in `encoding` when given, else UTF-8 if valid, else Windows-1250. */
export function decodeText(
  bytes: Uint8Array,
  encoding: Encoding | null,
): { text: string; encoding: Encoding } {
  if (encoding === 'utf-8')
    return { text: utf8(bytes) ?? singleByte(bytes, 'windows-1250'), encoding }
  if (encoding) return { text: singleByte(bytes, encoding), encoding }
  const text = utf8(bytes)
  return text !== null
    ? { text, encoding: 'utf-8' }
    : { text: singleByte(bytes, 'windows-1250'), encoding: 'windows-1250' }
}
