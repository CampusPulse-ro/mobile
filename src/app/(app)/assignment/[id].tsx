import { useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, View, type TextInput } from 'react-native'

import {
  AssignmentDetails,
  BackHeader,
  NotConnected,
  openInCampusVirtual,
  useAssignments,
  useAssignmentText,
  useSubmission,
} from '@/assignments'
import { CampusVirtualExpiredError } from '@/campusVirtual'
import { scrollToField, useKeyboardOverlap } from '@/components/keyboard'
import { EmptyState, LoadingState } from '@/components/States'
import { Button, Screen } from '@/components/ui'
import { color, space } from '@/design/legacy'

/** A positive whole number from a route param, or null. */
function idParam(value: string | string[] | undefined): number | null {
  const number = typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(number) && number > 0 ? number : null
}

/**
 * One Campus Virtual assignment (`/assignment/<id>?cmid=<cmid>`): its rules come from the
 * assignments list, its submission is loaded here. `cmid` keeps "Open in Campus Virtual" working
 * when the assignment can't be found in the list.
 */
export default function AssignmentScreen() {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const params = useLocalSearchParams<{ id: string; cmid?: string }>()
  const id = idParam(params.id)
  const assignments = useAssignments()
  const submission = useSubmission(id)
  const rules = id === null ? null : (assignments.data?.find((a) => a.id === id) ?? null)
  const cmid = rules?.cmid ?? idParam(params.cmid)
  const [refreshing, setRefreshing] = useState(false)
  // On Android the screen isn't shrunk for the keyboard (#57): the content is padded by the part
  // it covers, and the online-text field, while focused, is scrolled into view above it.
  const frame = useRef<View>(null)
  const scroll = useRef<ScrollView>(null)
  const content = useRef<View>(null)
  const contentTop = useRef(0)
  const editor = useRef<TextInput | null>(null)
  const { overlap: keyboard, onLayout } = useKeyboardOverlap(frame)
  useEffect(() => {
    if (keyboard > 0)
      scrollToField(scroll.current, content.current, contentTop.current, editor.current)
  }, [keyboard])
  const onTextFocus = (input: TextInput | null) => {
    editor.current = input
    if (input && keyboard > 0) {
      scrollToField(scroll.current, content.current, contentTop.current, input)
    }
  }

  // Pull to read both again: after an uncertain write, this is how to see what Campus Virtual holds.
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([assignments.refetch(), submission.refetch()])
    setRefreshing(false)
  }

  let body
  if (rules) {
    // Found: shown even when a later reload of the list fails, so nothing typed is lost.
    body = <AssignmentDetails rules={rules} submission={submission} onTextFocus={onTextFocus} />
  } else if (assignments.isPending && id !== null) {
    body = <LoadingState />
  } else if (assignments.error instanceof CampusVirtualExpiredError || assignments.data === null) {
    body = <NotConnected expired={assignments.error instanceof CampusVirtualExpiredError} />
  } else if (assignments.isError && !assignments.data) {
    body = (
      <EmptyState title={t('assignments.loadFailed')} about={t('assignments.loadFailedAbout')}>
        <Button label={t('assignments.retry')} onPress={() => void assignments.refetch()} />
      </EmptyState>
    )
  } else {
    body = (
      <EmptyState title={t('assignments.notFound')} about={t('assignments.notFoundAbout')}>
        {cmid !== null ? (
          <Button
            label={t('assignments.detail.openInCampusVirtual')}
            variant="secondary"
            onPress={() => openInCampusVirtual(cmid)}
          />
        ) : null}
      </EmptyState>
    )
  }

  return (
    <Screen>
      <View ref={frame} style={styles.frame} onLayout={onLayout}>
        <ScrollView
          ref={scroll}
          // Padded by the keyboard on Android, so Save stays reachable while the text is edited (#57).
          contentContainerStyle={[styles.content, { paddingBottom: space.xxl + keyboard }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={color.inkMuted}
              colors={[color.accent]}
              progressBackgroundColor={color.raised}
            />
          }
        >
          <View
            ref={content}
            style={styles.inner}
            onLayout={(event) => {
              contentTop.current = event.nativeEvent.layout.y
            }}
          >
            <BackHeader
              title={rules?.name ?? t('assignments.assignment')}
              subtitle={rules ? text.course(rules) : undefined}
              fallback="/assignments"
            />
            {body}
          </View>
        </ScrollView>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  inner: { gap: space.lg },
})
