import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { device } from '@/device'
import i18n, { loadSavedLanguage } from '@/i18n'
import { formatDateTime } from '@/i18n/format'

import { COMPACT_HEIGHT, NextClassWidget, type WidgetText } from './NextClassWidget'
import { msToNextChange, nextClass, readDay } from './nextClass'

async function widgetText(): Promise<WidgetText> {
  await loadSavedLanguage().catch(() => undefined)
  const t = i18n.t.bind(i18n)
  const kindName = (kind: string) => {
    switch (kind) {
      case 'course':
        return t('classKind.course')
      case 'lab':
        return t('classKind.lab')
      case 'seminar':
        return t('classKind.seminar')
      case 'project':
        return t('classKind.project')
      default:
        return t('classKind.facultative')
    }
  }
  return {
    inClass: t('widget.inClass'),
    until: (time) => t('widget.until', { time }),
    next: t('widget.next'),
    when: (days, time) =>
      days === 0
        ? t('widget.todayAt', { time })
        : days === 1
          ? t('widget.tomorrowAt', { time })
          : t('widget.inDaysAt', { count: days, time }),
    noneTitle: t('widget.noneTitle'),
    noneBody: t('widget.noneBody'),
    noDataTitle: t('widget.noDataTitle'),
    noDataBody: t('widget.noDataBody'),
    kind: (kinds) => kinds.map((k) => kindName(k)).join(' / '),
    noRoom: t('widget.noRoom'),
    asOf: (readAt) =>
      t('widget.asOf', { day: formatDateTime(readAt, readDay(readAt, Date.now())) }),
  }
}

const NAME = 'NextClass'

/** Draws the widget (and redraws it) from the stored timetable, for a widget this tall (dp). */
export async function renderNextClass(height = COMPACT_HEIGHT) {
  const [state, text] = await Promise.all([nextClass(), widgetText()])
  // It says something else once the class starts or ends, also with the app closed.
  device?.redrawWidgetAt?.(NAME, Date.now() + msToNextChange(state) + 1000)
  return <NextClassWidget state={state} text={text} compact={height < COMPACT_HEIGHT} />
}

/** Android asks for the widget when it is added, every 30 minutes, and when resized. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== NAME) return
  if (props.widgetAction === 'WIDGET_DELETED') return
  props.renderWidget(await renderNextClass(props.widgetInfo.height))
}

/** The app redraws the widget when it has a new timetable (no-op without the native module). */
export async function updateNextClassWidget() {
  const lib = await import('react-native-android-widget').catch(() => null)
  if (!lib) return
  await lib
    .requestWidgetUpdate({
      widgetName: NAME,
      renderWidget: (info) => renderNextClass(info.height),
    })
    .catch(() => undefined)
}
