import { Redirect, useLocalSearchParams } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { useCampusVirtualAssignments } from '@/campusVirtual/api'
import { LoadingIndicator } from '@/components/Shape'
import { color } from '@/theme'

/** A positive whole number from a route param, or null. */
function idParam(value: string | string[] | undefined): number | null {
  const number = typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(number) && number > 0 ? number : null
}

/**
 * The old assignment screen (`/assignment/<id>?cmid=<cmid>`, app 0.1.x) goes to the assignment's
 * activity screen: by its `cmid` when the link has it, else by finding the assignment's id in the
 * assignments list; Deadlines when neither works. Kept for one version, for older links.
 */
export default function AssignmentRedirect() {
  const params = useLocalSearchParams<{ id: string; cmid?: string }>()
  const cmid = idParam(params.cmid)
  const id = idParam(params.id)
  const assignments = useCampusVirtualAssignments({ enabled: cmid === null && id !== null })
  const found = assignments.data?.find((a) => a.id === id)?.cmid ?? null
  const target = cmid ?? found
  if (target !== null) {
    return <Redirect href={{ pathname: '/activity/[cmid]', params: { cmid: String(target) } }} />
  }
  if (id === null || assignments.isError || assignments.data) return <Redirect href="/deadlines" />
  return (
    <View style={styles.wait}>
      <LoadingIndicator />
    </View>
  )
}

const styles = StyleSheet.create({
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface },
})
