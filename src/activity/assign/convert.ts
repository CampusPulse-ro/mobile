/**
 * Conversions done on the phone before handing in (`mobile-d/04` §4.6, the web's
 * `assign/convert.ts`): photos to PDF (each downscaled and re-encoded natively first, HEIC
 * included, then one A4 page each, turned to fit), text or code to PDF (Roboto / Roboto Mono
 * embedded, so ș ț ă î â come out right), several PDFs into one, several files into one .zip, and
 * a photo made smaller. The student's files never leave the phone for these.
 */
import fontkit from '@pdf-lib/fontkit'
import { Asset } from 'expo-asset'
import { File } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { zipSync } from 'fflate'
import { PDFDocument, rgb } from 'pdf-lib/dist/pdf-lib.esm.js'

import { extensionOf } from '../checks'
import { decodeText } from '@/files/text'

export type Conversion = 'textToPdf' | 'imagesToPdf' | 'pdfsToPdf' | 'zip' | 'shrink'

/** A4 in PDF points, portrait. */
const A4: [number, number] = [595.28, 841.89]
const MARGIN = 48
/** The long side photos are brought down to (300 dpi on A4). */
const LONG_SIDE = 2480

const IMAGE = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.gif', '.bmp'])
const PROSE = new Set(['.txt', '.md', '.markdown', '.log'])

export function isImage(name: string): boolean {
  return IMAGE.has(extensionOf(name))
}

/** The name without its extension. */
export const baseName = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

/** Lets the screen draw between pages: a long conversion stays responsive. */
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

async function fontBytes(mono: boolean): Promise<Uint8Array> {
  const asset = Asset.fromModule(
    mono
      ? require('@expo-google-fonts/roboto-mono/400Regular/RobotoMono_400Regular.ttf')
      : require('../../../assets/fonts/RobotoFlex-Regular.ttf'),
  )
  await asset.downloadAsync()
  return new File(asset.localUri ?? asset.uri).bytes()
}

/** Text without what a PDF font can't draw: control characters (tabs become four spaces). */
function printable(line: string): string {
  // eslint-disable-next-line no-control-regex -- removing control characters is the point
  return line.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u007f]/g, '')
}

/** Text or code as a PDF: code in mono, prose wrapped at words; pages as it needs. */
async function textToPdf(uri: string, name: string): Promise<Uint8Array> {
  const mono = !PROSE.has(extensionOf(name))
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await fontBytes(mono), { subset: true })
  const size = mono ? 9.5 : 11
  const leading = size * 1.45
  const width = A4[0] - 2 * MARGIN
  // Missing glyphs (emoji, scripts the font lacks) are dropped rather than failing the whole file.
  const glyphs = new Set(font.getCharacterSet())
  const safe = (text: string) =>
    [...text].filter((char) => char === ' ' || glyphs.has(char.codePointAt(0) ?? 0)).join('')
  const wrap = (line: string): string[] => {
    const out: string[] = []
    if (mono) {
      let rest = line
      while (font.widthOfTextAtSize(rest, size) > width) {
        let cut = Math.max(
          1,
          Math.floor((rest.length * width) / font.widthOfTextAtSize(rest, size)),
        )
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--
        out.push(rest.slice(0, cut))
        rest = rest.slice(cut)
      }
      out.push(rest)
      return out
    }
    let current = ''
    for (const word of line.split(/(\s+)/)) {
      const next = current + word
      if (current && font.widthOfTextAtSize(next.trimEnd(), size) > width) {
        out.push(current.trimEnd())
        current = word.trimStart()
      } else current = next
    }
    out.push(current)
    return out
  }

  const text = decodeText(await new File(uri).bytes(), null).text
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) => wrap(safe(printable(line))))
  let page = doc.addPage(A4)
  let y = A4[1] - MARGIN - size
  for (const [i, line] of lines.entries()) {
    if (y < MARGIN) {
      page = doc.addPage(A4)
      y = A4[1] - MARGIN - size
    }
    if (line) page.drawText(line, { x: MARGIN, y, size, font, color: rgb(0.1, 0.1, 0.12) })
    y -= leading
    if (i % 200 === 199) await yieldToUi()
  }
  return doc.save()
}

/**
 * A photo as a JPEG no bigger than `long` on its long side, re-encoded on the phone (HEIC, WebP
 * and PNG decoded natively): a cache file.
 */
async function asJpeg(uri: string, long = LONG_SIDE, compress = 0.85) {
  const probe = await ImageManipulator.manipulate(uri).renderAsync()
  const wide = probe.width >= probe.height
  const big = Math.max(probe.width, probe.height) > long
  const context = ImageManipulator.manipulate(uri)
  if (big) context.resize(wide ? { width: long } : { height: long })
  const image = await context.renderAsync()
  return image.saveAsync({ format: SaveFormat.JPEG, compress })
}

/**
 * One A4 page per photo, landscape for a wide one, the photo fitted inside the margins; `small`
 * makes it again at 1600 px and a lower quality, for a size limit.
 */
async function imagesToPdf(uris: string[], small = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const uri of uris) {
    const jpeg = small ? await asJpeg(uri, 1600, 0.6) : await asJpeg(uri)
    const image = await doc.embedJpg(await new File(jpeg.uri).bytes())
    const wide = image.width > image.height
    const [w, h] = wide ? [A4[1], A4[0]] : A4
    const margin = 24
    const scale = Math.min((w - 2 * margin) / image.width, (h - 2 * margin) / image.height, 1)
    const page = doc.addPage([w, h])
    const iw = image.width * scale
    const ih = image.height * scale
    page.drawImage(image, { x: (w - iw) / 2, y: (h - ih) / 2, width: iw, height: ih })
    try {
      new File(jpeg.uri).delete()
    } catch {
      // a cache file
    }
    await yieldToUi()
  }
  return doc.save()
}

async function pdfsToPdf(uris: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const uri of uris) {
    const source = await PDFDocument.load(await new File(uri).bytes())
    const pages = await doc.copyPages(source, source.getPageIndices())
    for (const page of pages) doc.addPage(page)
    await yieldToUi()
  }
  return doc.save()
}

function zip(files: { uri: string; name: string }[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) {
    // Two files of the same name inside one zip: the second becomes `name (2).ext`.
    let name = file.name
    for (let n = 2; entries[name]; n++) {
      const dot = file.name.lastIndexOf('.')
      name =
        dot > 0 ? `${file.name.slice(0, dot)} (${n})${file.name.slice(dot)}` : `${file.name} (${n})`
    }
    entries[name] = new File(file.uri).bytesSync()
  }
  return zipSync(entries, { level: 6 })
}

/**
 * Runs a conversion into `target` (a file the stage made); its name and type. Throws when a file
 * can't be read (a protected PDF, an image the phone can't decode).
 */
export async function convert(
  kind: Conversion,
  files: { uri: string; name: string }[],
  target: File,
  zipName: string,
  /** What a converted file was made from (to make it again, smaller). */
  sources?: { uri: string; name: string }[],
): Promise<{ name: string; mimeType: string }> {
  const first = files[0]
  const pdf = `${baseName(first.name)}.pdf`
  switch (kind) {
    case 'textToPdf':
      target.write(await textToPdf(first.uri, first.name))
      return { name: pdf, mimeType: 'application/pdf' }
    case 'imagesToPdf':
      target.write(await imagesToPdf(files.map((f) => f.uri)))
      return { name: pdf, mimeType: 'application/pdf' }
    case 'pdfsToPdf':
      target.write(await pdfsToPdf(files.map((f) => f.uri)))
      return { name: pdf, mimeType: 'application/pdf' }
    case 'zip':
      target.write(zip(files))
      return { name: `${zipName}.zip`, mimeType: 'application/zip' }
    case 'shrink': {
      // A PDF made from photos: made again from them, smaller.
      if (extensionOf(first.name) === '.pdf' && sources?.length) {
        target.write(
          await imagesToPdf(
            sources.map((f) => f.uri),
            true,
          ),
        )
        return { name: first.name, mimeType: 'application/pdf' }
      }
      // A photo smaller than the limit at a size still good to read: 2000 px, then quality down.
      const jpeg = await asJpeg(first.uri, 2000, 0.75)
      new File(jpeg.uri).moveSync(target)
      return { name: `${baseName(first.name)}.jpg`, mimeType: 'image/jpeg' }
    }
  }
}
