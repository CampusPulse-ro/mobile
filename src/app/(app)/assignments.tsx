import { Redirect } from 'expo-router'

/**
 * The old assignments list (app 0.1.x): its assignments are on Deadlines now, each opening its
 * activity. Kept for one version, for links in older notifications.
 */
export default function AssignmentsRedirect() {
  return <Redirect href="/deadlines" />
}
