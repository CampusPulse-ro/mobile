/**
 * S6: TeX → SVG with MathJax's SVG output on Hermes (no WebView): MathJax's lite DOM adaptor,
 * then react-native-svg draws the result. `ex` sizes become dp (1 ex ≈ 8 dp at a 16 dp font).
 */
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js'
import { TeX } from 'mathjax-full/js/input/tex.js'
import { mathjax } from 'mathjax-full/js/mathjax.js'
import { SVG } from 'mathjax-full/js/output/svg.js'
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js'
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js'
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js'

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const doc = mathjax.document('', {
  InputJax: new TeX({ packages: ['base', 'ams', 'newcommand'] }),
  OutputJax: new SVG({ fontCache: 'none' }),
})

export function texToSvg(tex: string, display = true): string {
  const node = doc.convert(tex, { display })
  const html = adaptor.innerHTML(node)
  return html.replace(/(-?\d*\.?\d+)ex/g, (_, n: string) => `${(Number(n) * 8).toFixed(2)}`)
}
