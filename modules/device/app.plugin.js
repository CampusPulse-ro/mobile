/**
 * The share target's manifest entry: an activity alias for SEND / SEND_MULTIPLE (files and
 * images), disabled until the app turns it on (`setShareTargetEnabled`), so CampusPulse appears in
 * Android's share sheet only from the version that can hand shared files in.
 */
const { withAndroidManifest } = require('expo/config-plugins')

const TYPES = ['application/*', 'image/*', 'video/*', 'audio/*', 'text/*']

function filter(action) {
  return {
    action: [{ $: { 'android:name': action } }],
    category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
    data: TYPES.map((type) => ({ $: { 'android:mimeType': type } })),
  }
}

module.exports = function withShareTarget(config) {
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
