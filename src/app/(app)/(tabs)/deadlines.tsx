import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useMe } from '@/auth/account'
import { UptNudge } from '@/auth/UptNudge'
import { AccountButton } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { Fab, useFabScroll } from '@/components/Fab'
import { Icon, type IconName } from '@/components/Icon'
import { List } from '@/components/List'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, LargeTitle, TopAppBar } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import { CampusVirtualLine } from '@/deadlines/DueSoon'
import { DeadlineSheet, type Editing } from '@/deadlines/DeadlineSheet'
import { bucketOf, buckets, isOpen, lateFirst, type Bucket, type DueItem } from '@/deadlines/items'
import { useSetDeadlineDone, type ManualDeadline } from '@/deadlines/manual'
import { CvDueRow, OwnDueRow } from '@/deadlines/rows'
import { useDueItems } from '@/deadlines/useDueItems'
import { haptic } from '@/design/haptics'
import { useMoving } from '@/design/useMoving'
import { Bell } from '@/notifications/Bell'
import { color, radius, space, type } from '@/theme'

/**
 * Deadlines, in D (the web's `DeadlinesPage` at phone size): Campus Virtual's deadlines and the
 * student's own in one list, grouped by how soon they're due, each group with its count; the done
 * ones and the closed assignments folded at the end. A Campus Virtual row opens its activity (a
 * flight from the row); an own row opens its sheet (`?edit=<id>`), and its checkbox, or a swipe to
 * the right, ticks it off with Undo. Add is the extended FAB (`?new`), smaller while scrolling down.
 */
export default function DeadlinesScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ new?: string; edit?: string }>()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  const me = useMe()
  const { items, ended, own, cv, now, copy } = useDueItems({ past: true })
  const setDone = useSetDeadlineDone()
  const [refreshing, setRefreshing] = useState(false)
  /** Every late one, not only the newest; closed again the next time the screen is made. */
  const [allLate, setAllLate] = useState(false)
  const page = useRef<Animated.ScrollView>(null)
  const [titleBottom, setTitleBottom] = useState(0)
  const [layout, move] = useMoving()

  // The app bar follows the scroll; the FAB shrinks while scrolling down and grows back up.
  const { scrollY, onScroll, extended } = useFabScroll()

  // The sheet is a parameter, so a link (or Today's row) can open it, and Back closes it.
  const editing: Editing =
    params.new !== undefined
      ? { mode: 'add' }
      : params.edit
        ? { mode: 'edit', id: params.edit }
        : null
  const openSheet = (next: Exclude<Editing, null>) =>
    router.setParams(
      next.mode === 'add' ? { new: '1', edit: undefined } : { edit: next.id, new: undefined },
    )
  const closeSheet = () => router.setParams({ new: undefined, edit: undefined })
  // A deadline deleted elsewhere: its sheet can't open.
  const missing = editing?.mode === 'edit' && own.data && !own.data.some((d) => d.id === editing.id)
  useEffect(() => {
    if (missing) {
      router.setParams({ edit: undefined })
      snackbar(t('deadlines.own.gone'))
    }
  }, [missing, router, snackbar, t])

  const toggle = (deadline: ManualDeadline, done: boolean) => {
    const failed = () => snackbar(t('deadlines.doneFailed'))
    move()
    setDone.mutate({ id: deadline.id, done }, { onError: failed })
    if (done) {
      haptic('success')
      snackbar(t('deadlines.markedDone', { title: deadline.title }), {
        label: t('deadlines.undo'),
        onPress: () => setDone.mutate({ id: deadline.id, done: false }, { onError: failed }),
      })
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([own.refetch(), cv.refetch(), me.refetch()]).catch(() => undefined)
    setRefreshing(false)
  }

  const linked = me.data?.uptLinked ?? false
  const cvShown = cv.data !== undefined
  const open = items.filter(isOpen)
  // Done: ticked off ahead of its date. Past: every date gone that needs nothing more here (done
  // ones, closed assignments, and those the timeline has dropped). Overdue ones stay in Overdue.
  const done = items
    .filter((item) => item.done && item.dueAt >= now)
    .sort((a, b) => a.dueAt - b.dueAt)
  const past = [...items.filter((item) => !isOpen(item) && !done.includes(item)), ...ended].sort(
    (a, b) => b.dueAt - a.dueAt,
  )
  const grouped = new Map<Bucket, DueItem[]>()
  for (const item of open) {
    const bucket = bucketOf(item.dueAt, now)
    grouped.set(bucket, [...(grouped.get(bucket) ?? []), item])
  }

  const late = lateFirst(grouped.get('overdue') ?? [], allLate)

  const row = (item: DueItem) =>
    item.source === 'cv' ? (
      <CvDueRow key={item.key} item={item} now={now} />
    ) : (
      <OwnDueRow
        key={item.key}
        item={item}
        now={now}
        onOpen={() => openSheet({ mode: 'edit', id: item.deadline.id })}
        onToggle={(value) => toggle(item.deadline, value)}
      />
    )

  let body: ReactNode
  if (own.isPending && !own.data) {
    body = <ListSkeleton label={t('deadlines.loading')} />
  } else if (own.isError && !own.data) {
    body = (
      <EmptyState
        icon="cloudOff"
        title={t('deadlines.loadFailed')}
        action={
          <Button
            label={t('deadlines.retry')}
            icon="refresh"
            variant="tonal"
            onPress={() => void own.refetch()}
          />
        }
      >
        {t('deadlines.own.unreachable')}
      </EmptyState>
    )
  } else if (items.length === 0 && ended.length === 0 && !cv.pending && !cv.unread) {
    body = (
      <EmptyState
        icon="checklist"
        title={t('deadlines.emptyTitle')}
        action={
          <Button
            label={t('deadlines.add')}
            icon="add"
            onPress={() => openSheet({ mode: 'add' })}
          />
        }
      >
        {cvShown ? t('deadlines.emptyBodyBoth') : t('deadlines.emptyBody')}
      </EmptyState>
    )
  } else {
    body = (
      <>
        {linked && cv.pending && !cvShown && cv.line !== 'missing' ? (
          <ListSkeleton label={t('deadlines.loadingCv')} />
        ) : null}
        {open.length === 0 && !cv.unread && !(linked && cv.pending) ? (
          <EmptyState icon="celebration" shape="sunny" title={t('deadlines.allDone')} />
        ) : null}
        {buckets.map((bucket) => {
          const group = grouped.get(bucket)
          if (!group) return null
          return (
            <Animated.View key={bucket} layout={layout} style={styles.group}>
              <GroupTitle
                label={t(`deadlines.groups.${bucket}`)}
                count={group.length}
                danger={bucket === 'overdue'}
              />
              <List>{(bucket === 'overdue' ? late.shown : group).map(row)}</List>
              {bucket === 'overdue' && late.more > 0 ? (
                <View style={styles.start}>
                  <Button
                    label={
                      allLate
                        ? t('deadlines.showFewerLate')
                        : t('deadlines.showAllLate', { count: group.length })
                    }
                    icon={allLate ? 'keyboardArrowUp' : 'keyboardArrowDown'}
                    variant="text"
                    onPress={() => {
                      move()
                      setAllLate(!allLate)
                      // They were the page above it: back to where the late ones start.
                      if (allLate) page.current?.scrollTo({ y: 0, animated: true })
                    }}
                  />
                </View>
              ) : null}
            </Animated.View>
          )
        })}
        <Collapsed
          icon="doneAll"
          label={t('deadlines.groups.doneCount', { count: done.length })}
          items={done}
          row={row}
          layout={layout}
          onFold={move}
        />
        <Collapsed
          icon="history"
          label={t('deadlines.groups.pastCount', { count: past.length })}
          items={past}
          row={row}
          layout={layout}
          onFold={move}
        />
      </>
    )
  }

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={page}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            progressViewOffset={insets.top + BAR}
            colors={[color.onPrimaryContainer]}
            progressBackgroundColor={color.primaryContainer}
          />
        }
      >
        <LargeTitle
          title={t('deadlines.title')}
          subtitle={cvShown ? t('deadlines.subtitleBoth') : t('deadlines.subtitle')}
          onBottom={setTitleBottom}
        />
        <View style={styles.list}>
          <SavedNotice own query={copy} />
          {cv.line === 'missing' && !own.data ? null : (
            <CampusVirtualLine campusVirtual={cv} uptLinked={me.data?.uptLinked} />
          )}
          {body}
          <View style={styles.about}>
            <Icon name="info" size={16} color={color.onSurfaceVariant} />
            <Text style={[type.bodyS, styles.muted, styles.flex]}>
              {cvShown || cv.unread ? t('deadlines.aboutBoth') : t('deadlines.aboutOwn')}
            </Text>
          </View>
          <UptNudge />
        </View>
      </Animated.ScrollView>
      <TopAppBar
        large
        title={t('deadlines.title')}
        scrollY={scrollY}
        titleBottom={titleBottom}
        actions={
          <>
            <Bell />
            <AccountButton />
          </>
        }
      />
      <View style={styles.fab} pointerEvents="box-none">
        <Fab
          icon="add"
          label={t('deadlines.addShort')}
          extended={extended}
          onPress={() => openSheet({ mode: 'add' })}
        />
      </View>
      <DeadlineSheet editing={missing ? null : editing} onClose={closeSheet} />
    </View>
  )
}

/** How many rows a folded group opens with (Past can hold every assignment of four years). */
const FOLD_PAGE = 20

/** A group's title (label-l, primary; Overdue in error with its icon) and how many it holds. */
function GroupTitle({ label, count, danger }: { label: string; count: number; danger: boolean }) {
  const ink = danger ? color.error : color.primary
  return (
    <View style={styles.groupTitle} accessible accessibilityRole="header">
      {danger ? <Icon name="warning" size={18} color={ink} /> : null}
      <Text style={[type.labelL, styles.groupText, { color: ink }]}>{label}</Text>
      <Text style={[type.labelL, styles.count, { color: ink }]}>{count}</Text>
    </View>
  )
}

/**
 * A group that stays folded until opened (Done, and Past), its count in its header; rows come in
 * and go out on opacity. A long one opens a page at a time.
 */
function Collapsed({
  icon,
  label,
  items,
  row,
  layout,
  onFold,
}: {
  icon: IconName
  label: string
  items: DueItem[]
  row: (item: DueItem) => ReactNode
  layout: ReturnType<typeof useMoving>[0]
  onFold: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(FOLD_PAGE)
  if (items.length === 0) return null
  return (
    <Animated.View layout={layout} style={styles.collapsed}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          onFold()
          setOpen(!open)
        }}
        style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
      >
        <Icon name={icon} color={color.onSurfaceVariant} />
        <Text style={[type.bodyL, styles.muted, styles.flex]}>{label}</Text>
        <View style={open ? styles.flip : undefined}>
          <Icon name="keyboardArrowDown" color={color.onSurfaceVariant} />
        </View>
      </Pressable>
      {open ? (
        <Animated.View entering={FadeIn} exiting={FadeOut}>
          <List>{items.slice(0, shown).map(row)}</List>
          {items.length > shown ? (
            <Button
              label={t('deadlines.showMore', { count: Math.min(FOLD_PAGE, items.length - shown) })}
              variant="text"
              onPress={() => setShown(shown + FOLD_PAGE)}
            />
          ) : null}
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}

function ListSkeleton({ label }: { label: string }) {
  return (
    <Waiting own label={label} style={styles.skeleton}>
      <Skeleton style={styles.skTitle} />
      <Skeleton style={[styles.skRow, styles.skFirst]} />
      <Skeleton style={styles.skRow} />
      <Skeleton style={[styles.skRow, styles.skLast]} />
    </Waiting>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingBottom: 112 },
  list: { paddingHorizontal: space.lg, gap: space.sm },
  group: { gap: 0 },
  groupTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.xl,
    paddingBottom: space.sm,
    paddingHorizontal: space.xs,
  },
  groupText: { fontFamily: 'RobotoFlex-SemiBold' },
  count: { opacity: 0.8, fontVariant: ['tabular-nums'] },
  start: { alignItems: 'flex-start' },
  collapsed: { marginTop: space.xl, gap: 2 },
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    minHeight: 56,
    paddingHorizontal: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainerLow,
  },
  flip: { transform: [{ rotate: '180deg' }] },
  pressed: { opacity: 0.8 },
  about: { flexDirection: 'row', gap: space.sm, marginTop: space.xl, paddingHorizontal: 4 },
  muted: { color: color.onSurfaceVariant },
  flex: { flex: 1 },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
  skeleton: { gap: 2, paddingTop: space.lg },
  skTitle: { height: 20, width: 128, borderRadius: 8, marginBottom: space.sm },
  skRow: { height: 72, borderRadius: radius.xs },
  skFirst: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  skLast: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
})
