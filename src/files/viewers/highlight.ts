/**
 * Light colouring for the code UPT courses hand out (`mobile-d/04` §4.2: C, C++, Java, Python,
 * VHDL, Verilog, JS/TS, C#, SQL, shell, JSON, XML, YAML and a few more): highlight.js's grammars,
 * its HTML turned into coloured runs per line, in the web's colours (`components.css` `.cp-code`).
 */
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import kotlin from 'highlight.js/lib/languages/kotlin'
import makefile from 'highlight.js/lib/languages/makefile'
import markdown from 'highlight.js/lib/languages/markdown'
import matlab from 'highlight.js/lib/languages/matlab'
import php from 'highlight.js/lib/languages/php'
import powershell from 'highlight.js/lib/languages/powershell'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import verilog from 'highlight.js/lib/languages/verilog'
import vhdl from 'highlight.js/lib/languages/vhdl'
import x86asm from 'highlight.js/lib/languages/x86asm'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

import { extensionOf } from '@/activity/checks'
import { color } from '@/theme'

const LANGUAGES = {
  bash,
  c,
  cpp,
  csharp,
  css,
  ini,
  java,
  javascript,
  json,
  kotlin,
  makefile,
  markdown,
  matlab,
  php,
  powershell,
  python,
  sql,
  typescript,
  verilog,
  vhdl,
  x86asm,
  xml,
  yaml,
}
for (const [name, grammar] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, grammar)

/** A file's language by its extension (`.ned` and `.ini` stay plain on the web too). */
const BY_EXTENSION: Record<string, keyof typeof LANGUAGES> = {
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  ipynb: 'json',
  xml: 'xml',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  css: 'css',
  scss: 'css',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  cfg: 'ini',
  conf: 'ini',
  properties: 'ini',
  m: 'matlab',
  v: 'verilog',
  sv: 'verilog',
  svh: 'verilog',
  vhd: 'vhdl',
  vhdl: 'vhdl',
  php: 'php',
  asm: 'x86asm',
  s: 'x86asm',
  mk: 'makefile',
  md: 'markdown',
  markdown: 'markdown',
}

export function languageOf(name: string): string | null {
  const base = name.split('/').pop()?.toLowerCase() ?? ''
  if (base === 'makefile') return 'makefile'
  return BY_EXTENSION[extensionOf(name).slice(1)] ?? null
}

/** A run of text in one colour. */
export interface Run {
  text: string
  color?: string
  italic?: boolean
}

function look(classes: string): Pick<Run, 'color' | 'italic'> {
  const kind = classes.split(' ')[0]?.replace(/^hljs-/, '') ?? ''
  if (classes.includes('class_')) return { color: color.subject2 }
  switch (kind) {
    case 'keyword':
    case 'selector-tag':
    case 'built_in':
      return { color: color.primary }
    case 'string':
    case 'regexp':
    case 'template-string':
    case 'attr':
      return { color: color.tertiary }
    case 'number':
    case 'literal':
    case 'symbol':
      return { color: color.subject4 }
    case 'comment':
    case 'quote':
      return { color: color.onSurfaceVariant, italic: true }
    case 'title':
    case 'section':
    case 'name':
    case 'selector-class':
    case 'selector-id':
      return { color: color.secondary }
    case 'type':
    case 'meta':
      return { color: color.subject2 }
    default:
      return {}
  }
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
}
const unescape = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (e) => ENTITIES[e])

/** A file's last newline ends its last line; it doesn't start an empty one. */
function dropFinalEmpty<T>(lines: T[][]): T[][] {
  return lines.length > 1 && lines[lines.length - 1].length === 0 ? lines.slice(0, -1) : lines
}

/** The text as lines of plain runs (no colouring). */
export function plainLines(text: string): Run[][] {
  const lines = text.split(/\r?\n/).map((line) => (line ? [{ text: line }] : []))
  return dropFinalEmpty(lines)
}

/**
 * The text as lines of coloured runs in `language`; plain when the grammar fails. A comment or a
 * string across lines keeps its colour on each line.
 */
export function colouredLines(text: string, language: string): Run[][] {
  let html: string
  try {
    html = hljs.highlight(text.replace(/\r\n?/g, '\n'), { language, ignoreIllegals: true }).value
  } catch {
    return plainLines(text)
  }
  const lines: Run[][] = [[]]
  const stack: Pick<Run, 'color' | 'italic'>[] = []
  const pattern = /<span class="([^"]+)">|<\/span>|([^<]+)/g
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    if (match[1] !== undefined) {
      const own = look(match[1])
      stack.push(own.color ? own : (stack[stack.length - 1] ?? {}))
    } else if (match[2] !== undefined) {
      const style = stack[stack.length - 1] ?? {}
      unescape(match[2])
        .split('\n')
        .forEach((part, i) => {
          if (i > 0) lines.push([])
          if (part) lines[lines.length - 1].push({ text: part, ...style })
        })
    } else stack.pop()
  }
  return dropFinalEmpty(lines)
}
