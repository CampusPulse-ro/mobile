/**
 * CSS's `color-mix(in srgb, a p%, b)` for React Native, which has none: `mix(a, b, p)` is `a` at
 * `p` (0 to 1) over `b`, per sRGB channel, the same arithmetic the browser does, so a colour the
 * web mixes in CSS comes out identical here. `transparent` as `b` keeps `a`'s colour and scales its
 * alpha, as CSS does (premultiplied).
 */
type Rgba = [number, number, number, number]

function parse(hex: string): Rgba {
  if (hex === 'transparent') return [0, 0, 0, 0]
  const h = hex.replace('#', '')
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) / 255 : 1]
}

function hex2(v: number): string {
  return Math.round(Math.min(255, Math.max(0, v)))
    .toString(16)
    .padStart(2, '0')
}

export function mix(a: string, b: string, p: number): string {
  const ca = parse(a)
  const cb = parse(b)
  const alpha = ca[3] * p + cb[3] * (1 - p)
  if (alpha === 0) return '#00000000'
  // Premultiplied, as CSS Color 4 interpolates.
  const ch = (i: number) => (ca[i] * ca[3] * p + cb[i] * cb[3] * (1 - p)) / alpha
  const out = `#${hex2(ch(0))}${hex2(ch(1))}${hex2(ch(2))}`
  return alpha >= 0.999 ? out : `${out}${hex2(alpha * 255)}`
}

/** A colour at an opacity: `alpha('#afc6ff', 0.12)`. */
export function alpha(color: string, opacity: number): string {
  return mix(color, 'transparent', opacity)
}
