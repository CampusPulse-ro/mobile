// The widget library calls these components as plain functions, outside React: the React Compiler's
// memo cache (a hook) threw "Invalid hook call" there and the widget drew nothing.
'use no memo'

import { FlexWidget, TextWidget } from 'react-native-android-widget'

import { hhmm } from '@/shared/timetable/dates'
import { shortOf, timeRange } from '@/shared/timetable/model'
import { color } from '@/theme'

import type { NextClass } from './nextClass'

type Hex = `#${string}`
const hex = (c: string) => c as Hex

export interface WidgetText {
  inClass: string
  until: (time: string) => string
  next: string
  when: (days: number, time: string) => string
  noneTitle: string
  noneBody: string
  noDataTitle: string
  noDataBody: string
  kind: (kinds: string[]) => string
  noRoom: string
  /** How old the copy is: "as of Monday". */
  asOf: (readAt: number) => string
}

/**
 * Below this height (dp) the widget drops its last line: a launcher may give a 4 × 2 widget only
 * its minimum height (110 dp), where five lines don't fit.
 */
export const COMPACT_HEIGHT = 140

/** The home-screen widget (react-native-android-widget primitives, D's colours and type). */
export function NextClassWidget({
  state,
  text,
  compact = false,
}: {
  state: NextClass
  text: WidgetText
  compact?: boolean
}) {
  const shell = {
    height: 'match_parent' as const,
    width: 'match_parent' as const,
    backgroundColor: hex(color.surfaceContainerHigh),
    borderRadius: 24,
    padding: 16,
    flexDirection: 'column' as const,
    justifyContent: 'center' as const,
  }
  const asOf = 'readAt' in state && state.readAt ? text.asOf(state.readAt) : null
  if (state.kind === 'none' || state.kind === 'noData') {
    const body = state.kind === 'none' ? text.noneBody : text.noDataBody
    return (
      <FlexWidget style={shell} clickAction="OPEN_APP">
        <TextWidget
          text={state.kind === 'none' ? text.noneTitle : text.noDataTitle}
          style={{ fontSize: 16, fontFamily: 'RobotoFlex-Medium', color: hex(color.onSurface) }}
        />
        <TextWidget
          text={asOf ? `${body} · ${asOf}` : body}
          style={{
            fontSize: 13,
            fontFamily: 'RobotoFlex-Regular',
            color: hex(color.onSurfaceVariant),
            marginTop: 4,
          }}
          maxLines={2}
        />
      </FlexWidget>
    )
  }
  const c = state.c
  const live = state.kind === 'now'
  const eyebrow = live ? text.inClass : text.next
  const when = live ? text.until(hhmm(c.end)) : text.when(state.days, hhmm(c.start))
  return (
    <FlexWidget style={shell} clickAction="OPEN_APP">
      <FlexWidget
        style={{ flexDirection: 'row', width: 'match_parent', justifyContent: 'space-between' }}
      >
        <TextWidget
          text={eyebrow}
          style={{
            fontSize: 13,
            fontFamily: 'RobotoFlex-Medium',
            color: hex(live ? color.live : color.primary),
          }}
        />
        <TextWidget
          text={when}
          style={{
            fontSize: 13,
            fontFamily: 'RobotoFlex-Medium',
            color: hex(color.onSurfaceVariant),
          }}
        />
      </FlexWidget>
      <TextWidget
        text={c.o.room ?? text.noRoom}
        style={{
          fontSize: 34,
          fontFamily: 'RobotoFlexNarrow-Bold',
          color: hex(color.onSurface),
          marginTop: 2,
        }}
        maxLines={1}
      />
      <TextWidget
        // Without the last line, an old copy's age takes the place of the subject's long name.
        text={`${shortOf(c.o)} · ${compact && asOf ? asOf : c.o.subject}`}
        style={{ fontSize: 15, fontFamily: 'RobotoFlex-Medium', color: hex(color.onSurface) }}
        maxLines={1}
        truncate="END"
      />
      {compact ? null : (
        <TextWidget
          text={asOf ? `${timeRange(c)} · ${asOf}` : `${text.kind(c.o.kinds)}, ${timeRange(c)}`}
          style={{
            fontSize: 13,
            fontFamily: 'RobotoFlex-Regular',
            color: hex(color.onSurfaceVariant),
            marginTop: 2,
          }}
          maxLines={1}
        />
      )}
    </FlexWidget>
  )
}
