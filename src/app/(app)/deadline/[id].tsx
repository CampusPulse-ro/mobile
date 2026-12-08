import { Redirect, useLocalSearchParams } from 'expo-router'

/** The old edit screen (app 0.1.x): a deadline opens in its sheet on Deadlines now. Kept for one version. */
export default function DeadlineRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return (
    <Redirect
      href={id ? { pathname: '/deadlines', params: { edit: id } } : { pathname: '/deadlines' }}
    />
  )
}
