# CampusPulse design system (mobile)

The design is **prototype D** (Material 3 Expressive), the same as the web app's. The whole system
(tokens, naming rules, the component inventory) is described once, in the web repo:
[web/docs/design-system.md](https://github.com/CampusPulse-ro/web/blob/main/docs/design-system.md).
This page is only what's different on the phone. "It's about the feel, not the perfect replication":
the same design language, made for Android.

## Tokens

- **Use them through `@/theme`:** the M3 colour roles (`color.surface`, `color.surfaceContainerHigh`,
  `color.onSurfaceVariant`, `color.primary`, `color.live`, `color.subject3Container`…), `space.md`,
  `radius.lgInc`, the type scale as text styles (`style={[type.bodyM, { color: color.onSurfaceVariant }]}`)
  and `shadow.elevation2` (a `boxShadow` value). Never a hex colour or a magic number in a screen.
- They're generated, never written by hand: `src/design/tokens.json` is a byte-for-byte copy of web's
  `design/tokens.json`; `src/design/tokens.ts` is generated from it. **To change a token:** change
  web's file first (its own PR), then run `bun run design:tokens` here and commit both files. CI
  ("Design tokens match") fails on a hand-edited `tokens.ts`.
- **Old names** (`color.page`, `color.ink`, `type.bodySmall`…) live on in `src/design/legacy.ts`,
  mapped onto the M3 roles, only for screens not yet rebuilt in D. New code never imports it; it is
  deleted with the last old screen.
- React Native has no `color-mix()`: `mix(a, b, p)` and `alpha(c, p)` in `src/design/mix.ts` do the
  same sRGB arithmetic as the browser.
- **Gradients are SVG** (`react-native-svg`'s `LinearGradient`, as the calendar cell's sheen), never
  `experimental_backgroundImage`: on Android 12 it crashed the app when a view's style changed.
- **Many shadows that move together** (the calendar's raised cells, swiped a week at a time) use the
  view's `elevation` on Android instead of a blurred `boxShadow` token: the blur costs a few ms a
  frame per screenful. One-off shadows (a FAB, the segmented control's thumb) keep the token.

## Type

**Roboto Flex**, as static cuts in `assets/fonts/` (made once from the variable font: weights 400 to
700, and a narrow cut at width 78 for codes and rooms), embedded by the expo-font plugin. On Android a
custom font's weight is picked by its family name, so a text style names its cut
(`RobotoFlex-Medium`) instead of setting `fontWeight`; emphasized = the next cut up. Every style has
`includeFontPadding: false`. Roboto Flex's digits are tabular already.

Font scaling: body text scales freely; large app bar titles to 1.5×; nav labels and calendar cells to
1.3×; the Today card's minutes don't (its number is said in words). Check screens at 1.0, 1.3 and 2.0.
**A text with `maxFontSizeMultiplier` is `Text` from `@/components/Text`**, not React Native's: on
Android's new architecture the cap stops the font size but not the line height, which then grows with
the system font size and pushes the text out of its box.

## Icons and shapes

- `Icon` draws Material Symbols Rounded from SVG paths (`src/components/icons.ts`, the web's set and
  names); `…Fill` for a selected destination. Add an icon on both apps.
- `ShapeBadge` / `SubjectAvatar` / `LoadingIndicator` use M3 Expressive's shape library
  (`src/shared/shapes.ts`, copied from the web): every shape has the same points, so a morph moves
  each point on the UI thread.

## Motion

- **Springs, D's numbers** (`src/design/motion.ts`): `spatialFast/Default/Slow` move things (may
  overshoot a little), `effectsFast/Default/Slow` change colour and opacity (never overshoot), as
  Reanimated configs (`damping = 2ζ√k`). Gesture releases carry the finger's velocity.
- **Reduced motion**: `ReducedMotionConfig` at the root follows Android's "Remove animations";
  components that move something themselves check `useReducedMotion()` and use `fade` (150 ms).
- **Shared values: `sv.get()` / `sv.set(…)`**, never `.value`, so the React Compiler can optimise.
- **The Flight layer** (`src/flight/`): D's container transform. A copy of what was tapped grows into
  the screen above the navigator (`FlightHost`, after the root stack), the screen is pushed beneath it
  with no animation at 60 %, and the copy fades once the screen has laid out. A screen a flight can
  open calls `useFlightScreen(key, fill)`: `landed` on its root's `onLayout`, `close` for its back
  arrow (system Back too), which flies home into the row it came from.
- **Haptics** (`src/design/haptics.ts`): Android's own primitives with a fixed vocabulary
  (`selection`, `toggleOn/Off`, `success`, `reject`, `longPress`, `dragStart/End`, `threshold`);
  never on scrolling, tab switches, opening or closing things.

## Components

Same names and props as the web's (Penpot is no longer the source). In `src/components/`:

| Component                                                                                   | What                                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `Button`, `IconButton`, `ButtonRow`                                                         | pill buttons whose corners square off while pressed; `loading` shows the shape indicator   |
| `TextField`                                                                                 | label above a filled tonal box, hint or error below                                        |
| `Banner`, `Chip`, `EmptyState`, `Skeleton` (+ `useSkeletonGate`), `LiveDot`, `WavyProgress` | as on the web                                                                              |
| `Dialog`                                                                                    | M3 basic dialog in its own window; Back is Cancel                                          |
| `Sheet` (+ `SheetScrollView`)                                                               | our bottom sheet: drag handle, scroll hand-off, keyboard, two detents with `tall`          |
| `Segmented`, `Switch`/`SwitchRow`, `List`/`ListItem`/`SectionTitle`                         | as on the web                                                                              |
| `Pager`                                                                                     | pages that follow the finger (days, weeks); horizontal drags start inside the content only |
| `TopAppBar` (+ `LargeTitle`, `useAppBarScroll`)                                             | large on tabs (the headline scrolls under a sticky bar), small on pushed screens           |
| `Snackbar` (`useSnackbar()`)                                                                | one line and one action, above the nav bar                                                 |
| `Fab`                                                                                       | extended FAB that collapses while scrolling down                                           |
| `Avatar`, `AccountButton`                                                                   | the account's initials; opens Profile with a flight                                        |
| `NavBar`, `NavItem` (`src/tabs/`)                                                           | D's navigation bar on expo-router's headless tabs                                          |

`usePress()` gives anything we draw D's press feedback: the M3 state layer and squaring corners.
Android's ripple stays off.

## Shared code with the web

Pure TypeScript the two apps share (the timetable model and dates, the shape library) lives in the
web repo and is copied into `src/shared/` by `bun run shared:sync`, which records the web commit and
each file's hash in `src/shared/SOURCE.json`. Never edit those files here: change them on the web,
then sync. CI ("Shared code matches its web copy") fails on a copy that differs from its record.

## Timetable (`src/timetable/`)

The web's timetable model (`src/shared/timetable/model.ts`: phases, the day's state, breaks, lanes,
subject looks) drives these phone pieces:

| Component                                     | What                                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `DayCard`                                     | Today's card: a shape per state of the day that morphs, the minutes rolling (`NumberRoll`), the wave while a class is on |
| `ClassRow`, `ClassSheet`                      | a class in a list; in detail, as a bottom sheet (`?class=` on Today and Week)                                            |
| `WeekGrid`, `Cell` (`cells.ts`), `WeekAgenda` | the week as raised calendar cells in lanes with the now line, or as a list by day                                        |
| `SetupPrompt`, `SetupHeader`, `Choice`        | the timetable setup's pieces                                                                                             |

Today ↔ Week (`src/tabs/transition.ts`, `RevealClip`): switching between the two tabs, the whole
calendar grows out of the shown day's column while Today fades out under the see-through Week, whose
title takes the place of Today's and whose Week/Agenda control fades in after it; backwards on the way
back. Today registers its class list, Week its columns; the coordinator measures them once laid out and
never stalls (no measure in time: a plain switch). Week renders in the background soon after the app
opens, so its first visit runs the transition too. The cells are the web's refined raised cells.
