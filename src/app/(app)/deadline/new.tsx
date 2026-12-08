import { Redirect } from 'expo-router'

/** The old add screen (app 0.1.x): adding is the sheet on Deadlines now. Kept for one version. */
export default function NewDeadlineRedirect() {
  return <Redirect href={{ pathname: '/deadlines', params: { new: '1' } }} />
}
