import { Redirect } from 'expo-router'

/** The Timetable tab became Week (app 0.2.0); kept for links in older notifications. */
export default function RetiredTimetable() {
  return <Redirect href="/week" />
}
