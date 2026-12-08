/**
 * App configuration that differs per build.
 *
 * `EXPO_PUBLIC_API_BASE` is inlined into the JavaScript when it is bundled:
 * - EAS `preview` and `production` builds bundle their JS on EAS, with the variable from their
 *   profile in `eas.json` (stage and prod).
 * - A development build or Expo Go loads its JS from your `bun start`, so the value comes from
 *   that shell or a `.env.local` file. Unset there means stage.
 *
 * A release bundle made any other way (`expo run:android --variant release`, `expo export`, a
 * future `eas update`) must set the variable explicitly: falling back to stage there would ship
 * a production-looking app that talks to the wrong API, so it fails loudly instead.
 * Never write an API URL anywhere else.
 */
const STAGE_API = 'https://campuspulse-api-stage.thorsp.net'
/**
 * An API on the machine the phone is plugged into (`adb reverse`), for testing against something
 * other than stage, like the Campus Virtual test lab. Plain HTTP; the native config allows it to
 * these hosts only in such a build (`modules/device/app.plugin.js`, same pattern).
 */
const LOCAL_API = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/

function resolveApiBase(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_BASE || ''
  if (fromEnv) return fromEnv.replace(/\/+$/, '')
  if (__DEV__) return STAGE_API
  throw new Error(
    'EXPO_PUBLIC_API_BASE is not set for this release bundle. Build with an eas.json profile ' +
      'or set the variable explicitly.',
  )
}

export const apiBase: string = resolveApiBase()

/**
 * A preview build (the `preview` update channel, against stage), a local build or development:
 * shows the screens for testers (Profile → Native check). Production builds never do.
 */
export const previewBuild: boolean = __DEV__ || apiBase === STAGE_API || LOCAL_API.test(apiBase)

/** The privacy policy, on the web app (the same text for every build). */
export const privacyUrl = 'https://campuspulse.thorsp.net/privacy'

/**
 * Campus Virtual (Moodle) for this build: UPT's cv.upt.ro and its Microsoft sign-in (issuer 6),
 * unless `EXPO_PUBLIC_CAMPUS_VIRTUAL_URL` names another (a local build points it at the throwaway
 * Moodle lab, `http://localhost:8095`, whose login page is Moodle's own:
 * `EXPO_PUBLIC_CAMPUS_VIRTUAL_SSO=` empty). The API talks to the same site.
 */
export const campusVirtualUrl: string = (
  process.env.EXPO_PUBLIC_CAMPUS_VIRTUAL_URL || 'https://cv.upt.ro'
).replace(/\/+$/, '')
export const campusVirtualSsoIssuer: string =
  process.env.EXPO_PUBLIC_CAMPUS_VIRTUAL_SSO ??
  (process.env.EXPO_PUBLIC_CAMPUS_VIRTUAL_URL ? '' : '6')
