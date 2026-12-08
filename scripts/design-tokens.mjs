/**
 * The app's design tokens come from the web repo's design/tokens.json, the one source for both
 * apps (docs/design-system.md). This script:
 *
 * 1. downloads that file from web's `main`, byte for byte, into src/design/tokens.json;
 * 2. generates src/design/tokens.ts (`color`, `space`, `radius`, `type`, `shadow`), which
 *    src/theme.ts re-exports. DTCG aliases (`{color.tertiary}`) are resolved to the value they
 *    point at.
 *
 * `bun run design:tokens` does both. With `--offline` it only regenerates from the committed copy:
 * that is what CI runs, so CI never depends on the web repo.
 *
 * Names: the M3 roles of the JSON in camelCase (`surface-container-high` -> `surfaceContainerHigh`,
 * `title-m` -> `titleM`). The type scale is set in Roboto Flex: React Native on Android picks a
 * custom font's weight by its family name, not `fontWeight`, so each role names the static cut of
 * its weight (`RobotoFlex-Medium`), embedded by the expo-font plugin (app.json).
 */
import { readFile, writeFile } from 'node:fs/promises'

const url = 'https://raw.githubusercontent.com/CampusPulse-ro/web/main/design/tokens.json'
const copy = 'src/design/tokens.json'
const target = 'src/design/tokens.ts'

if (!process.argv.includes('--offline')) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`)
  const text = await response.text()
  JSON.parse(text) // refuse anything that isn't JSON before overwriting the copy
  await writeFile(copy, text)
  console.log(`${copy} <- ${url}`)
}

const tokens = JSON.parse(await readFile(copy, 'utf8'))

/** The group's tokens in file order, skipping `$type`, `$description` and other `$` keys. */
function entries(group) {
  return Object.entries(group).filter(([name]) => !name.startsWith('$'))
}

/** `surface-container-high` -> `surfaceContainerHigh`, `lg-inc` -> `lgInc`. */
function camel(name) {
  return name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())
}

/** A DTCG alias (`{color.tertiary}`) is replaced by the value it points at, recursively. */
function resolve(value, where, seen = []) {
  if (typeof value === 'string') {
    const alias = /^\{([^{}]+)\}$/.exec(value)
    if (!alias) return value
    const path = alias[1]
    if (seen.includes(path))
      throw new Error(`${copy}: ${where}: alias loop ${[...seen, path].join(' -> ')}`)
    const [groupName, ...rest] = path.split('.')
    const token = tokens[groupName]?.[rest.join('.')]
    if (!token || !('$value' in token)) throw new Error(`${copy}: ${where}: no token ${path}`)
    return resolve(token.$value, where, [...seen, path])
  }
  if (Array.isArray(value)) return value.map((v) => resolve(v, where, seen))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, where, seen)]))
  }
  return value
}

function group(name, type) {
  const g = tokens[name]
  if (!g || g.$type !== type) throw new Error(`${copy}: no "${name}" group of $type ${type}`)
  return entries(g)
}

function block(name, pairs, comment) {
  return [
    ...(comment ? [`/** ${comment} */`] : []),
    `export const ${name} = {`,
    ...pairs.map(([k, v]) => `  ${k}: ${v},`),
    '} as const',
    '',
  ]
}

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i

const colors = group('color', 'color').map(([name, token]) => {
  const value = resolve(token.$value, `color.${name}`)
  if (typeof value !== 'string' || !HEX.test(value)) {
    throw new Error(`${copy}: color.${name} is not a hex color: ${value}`)
  }
  return [camel(name), `'${value}'`]
})

/** A px value (`'16px'`) as a React Native number (density-independent pixels). */
function px(value, where) {
  const match = typeof value === 'string' ? /^(-?\d+(?:\.\d+)?)px$/.exec(value) : null
  if (!match) throw new Error(`${copy}: ${where} is not a px value: ${value}`)
  return Number(match[1])
}

function pixels(groupName) {
  return group(groupName, 'dimension').map(([name, token]) => [
    camel(name),
    String(px(resolve(token.$value, `${groupName}.${name}`), `${groupName}.${name}`)),
  ])
}

/** The static Roboto Flex cut for a weight (assets/fonts, embedded by the expo-font plugin). */
const FAMILY = {
  400: 'RobotoFlex-Regular',
  500: 'RobotoFlex-Medium',
  600: 'RobotoFlex-SemiBold',
  700: 'RobotoFlex-Bold',
}

/**
 * The type scale as React Native text styles: Roboto Flex's cut for the role's weight, the size,
 * the line height in dp (a ratio in the JSON, DTCG), the letter spacing, and no extra font padding
 * on Android, so lines are as tall as on the web and text centres in its box.
 */
const typeStyles = group('type', 'typography').map(([name, token]) => {
  const where = `type.${name}`
  const t = resolve(token.$value, where)
  const fontSize = px(t.fontSize, `${where}.fontSize`)
  if (typeof t.lineHeight !== 'number')
    throw new Error(`${copy}: ${where}.lineHeight must be a ratio`)
  const family = FAMILY[t.fontWeight]
  if (!family)
    throw new Error(`${copy}: ${where}.fontWeight ${t.fontWeight} has no Roboto Flex cut`)
  const style = [
    `fontFamily: '${family}'`,
    `fontSize: ${fontSize}`,
    `lineHeight: ${Math.round(fontSize * t.lineHeight)}`,
    `letterSpacing: ${px(t.letterSpacing ?? '0px', `${where}.letterSpacing`)}`,
    'includeFontPadding: false',
  ]
  return [camel(name), `{ ${style.join(', ')} }`]
})

/** A DTCG shadow (one layer or several) as a React Native `boxShadow` string. */
function boxShadow(value, where) {
  const layers = Array.isArray(value) ? value : [value]
  return layers
    .map((l, i) => {
      if (typeof l.color !== 'string' || !HEX.test(l.color))
        throw new Error(`${copy}: ${where}[${i}].color is not a hex color`)
      const parts = ['offsetX', 'offsetY', 'blur', 'spread'].map(
        (k) => `${px(l[k] ?? '0px', `${where}[${i}].${k}`)}px`,
      )
      return `${parts.join(' ')} ${l.color}`
    })
    .join(', ')
}

const shadows = group('shadow', 'shadow').map(([name, token]) => [
  camel(name),
  `'${boxShadow(resolve(token.$value, `shadow.${name}`), `shadow.${name}`)}'`,
])

const lines = [
  `// Generated by \`bun run design:tokens\` from ${copy}, a copy of the web repo's design/tokens.json.`,
  '// Do not edit: change the tokens there, then run the script here (docs/design-system.md).',
  '',
  ...block('color', colors, 'Material 3 colour roles (dark scheme) and the subject colours.'),
  ...block('space', pixels('space')),
  ...block('radius', pixels('radius'), 'The M3 Expressive shape scale (corner radii).'),
  ...block(
    'type',
    typeStyles,
    'The M3 type scale on Roboto Flex, as text styles. Emphasized: `emphasized(type.titleM)`.',
  ),
  ...block('shadow', shadows, 'Elevation, as `boxShadow` values: only where something floats.'),
  '/** Roboto Flex cuts by weight; `emphasized` moves a role one step up. */',
  `export const fontFamily = ${JSON.stringify(FAMILY)} as const`,
  '',
]

await writeFile(target, lines.join('\n'))
console.log(`${target} <- ${copy}`)
