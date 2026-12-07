import type { CalendarTransition } from '@/tabs/transition'
import type { CellVariant } from '@/timetable/week/cells'

/** Profile → Design options (preview builds): which Today ↔ Week transition and cell run. */
export const designOptions: { transition: CalendarTransition; cells: CellVariant } = {
  transition: 'calendar',
  cells: 'plus',
}
