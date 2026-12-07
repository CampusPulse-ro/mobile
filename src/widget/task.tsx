import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import i18n, { loadSavedLanguage } from '@/i18n'

import { NextClassWidget, type WidgetText } from './NextClassWidget'
import { nextClass } from './nextClass'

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
  }
}

/** Draws the widget (and redraws it) from the stored timetable. */
export async function renderNextClass() {
  const [state, text] = await Promise.all([nextClass(), widgetText()])
  return <NextClassWidget state={state} text={text} />
}

/** Android asks for the widget when it is added, every 30 minutes, and when resized. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== 'NextClass') return
  if (props.widgetAction === 'WIDGET_DELETED') return
  props.renderWidget(await renderNextClass())
}

/** The app redraws the widget when it has a new timetable (no-op without the native module). */
export async function updateNextClassWidget() {
  const lib = await import('react-native-android-widget').catch(() => null)
  if (!lib) return
  await lib
    .requestWidgetUpdate({ widgetName: 'NextClass', renderWidget: () => renderNextClass() })
    .catch(() => undefined)
}
