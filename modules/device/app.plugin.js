/**
 * Native config of the device module.
 *
 * The share target's manifest entry: an activity alias for SEND / SEND_MULTIPLE (files and
 * images), disabled until the app turns it on (`setShareTargetEnabled`), so CampusPulse appears in
 * Android's share sheet only from the version that can hand shared files in.
 */
const fs = require('node:fs')
const path = require('node:path')
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

const TYPES = ['application/*', 'image/*', 'video/*', 'audio/*', 'text/*']

function filter(action) {
  return {
    action: [{ $: { 'android:name': action } }],
    category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
    data: TYPES.map((type) => ({ $: { 'android:mimeType': type } })),
  }
}

function withShareTarget(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0]
    const aliases = (app['activity-alias'] ?? []).filter(
      (a) => a.$['android:name'] !== '.ShareTarget',
    )
    aliases.push({
      $: {
        'android:name': '.ShareTarget',
        'android:targetActivity': '.MainActivity',
        'android:exported': 'true',
        'android:enabled': 'false',
      },
      'intent-filter': [
        filter('android.intent.action.SEND'),
        filter('android.intent.action.SEND_MULTIPLE'),
      ],
    })
    app['activity-alias'] = aliases
    return c
  })
}

/**
 * A local build (`EXPO_PUBLIC_API_BASE=http://127.0.0.1:<port>`, an API on the machine the phone is
 * plugged into through `adb reverse`) may talk plain HTTP to 127.0.0.1 and localhost, and nothing
 * else; preview and production builds keep Android's default (HTTPS only). Same pattern as
 * `LOCAL_API` in `src/config.ts`.
 */
const LOCAL_API = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/

const NETWORK_SECURITY = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>
`

function withLocalApi(config) {
  if (!LOCAL_API.test(process.env.EXPO_PUBLIC_API_BASE ?? '')) return config
  config = withDangerousMod(config, [
    'android',
    (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'network_security_config.xml'), NETWORK_SECURITY)
      return c
    },
  ])
  return withAndroidManifest(config, (c) => {
    c.modResults.manifest.application[0].$['android:networkSecurityConfig'] =
      '@xml/network_security_config'
    return c
  })
}

module.exports = function withDevice(config) {
  return withLocalApi(withShareTarget(config))
}
