/**
 * An EAS Update reaches only installed apps of the same version (runtime version = app version),
 * so native code must never change without a new version and a new APK. This records the Expo
 * fingerprint of the Android native layer (dependencies with native code, config plugins, app.json)
 * for the app version, in native-fingerprint.json.
 *
 * `bun run native:fingerprint` writes the record (in the PR that bumps the version for a new
 * APK). `--check` (CI, and before every EAS Update) fails when the native layer differs from the
 * record while the version is the same, or the version changed without a new record.
 *
 * Run it on a clean `bun install`: a local Android build edits files inside node_modules (React
 * Native's Gradle plugin strips `package=` from some libraries' manifests), which changes the hash.
 * CI's own hash is in its failure message.
 */
import { createFingerprintAsync } from '@expo/fingerprint'
import { readFile, writeFile } from 'node:fs/promises'

const RECORD = 'native-fingerprint.json'
const app = JSON.parse(await readFile('app.json', 'utf8'))
const version = app.expo.version
const { hash } = await createFingerprintAsync('.', {
  platforms: ['android'],
  // A local build's generated folders aren't sources of the native layer.
  ignorePaths: ['android/**/*', 'ios/**/*', 'dist/**/*', '.expo/**/*'],
})

if (process.argv.includes('--check')) {
  const record = JSON.parse(await readFile(RECORD, 'utf8'))
  if (record.version !== version) {
    console.error(
      `app.json is ${version} but ${RECORD} records ${record.version}: run bun run native:fingerprint`,
    )
    process.exit(1)
  }
  if (record.android !== hash) {
    console.error(
      `The native layer changed (fingerprint ${hash}, ${version} was ${record.android}).\n` +
        'A native change needs a new app version and a new APK: bump expo.version in app.json, then bun run native:fingerprint.',
    )
    process.exit(1)
  }
  console.log(`native layer matches ${version} (${hash.slice(0, 12)})`)
} else {
  await writeFile(RECORD, `${JSON.stringify({ version, android: hash }, null, 2)}\n`)
  console.log(`${RECORD}: ${version} ${hash}`)
}
