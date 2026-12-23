import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { read, retryOnce } from '@/campusVirtual/api'

type Schemas = components['schemas']
export type Attendance = Schemas['CampusVirtualAttendanceActivity']
export type Sessions = Schemas['CampusVirtualAttendanceSessions']
export type Session = Schemas['CampusVirtualAttendanceSession']
export type Notice = Schemas['CampusVirtualAttendanceNotice']

const attendanceKey = (cmid: number) => ['campusVirtual', 'attendance', cmid] as const

/** The attendance grade. Reading it opens no session, so it marks nothing. */
export function useAttendance(cmid: number, { enabled }: { enabled: boolean }) {
  return useQuery<Attendance>({
    queryKey: attendanceKey(cmid),
    enabled,
    retry: retryOnce,
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/attendance/{cmid}', {
            params: { path: { cmid } },
            signal,
          }),
        ),
      ),
  })
}

/** A mark changes the grade. */
const gradeAgain = (cmid: number) =>
  void queryClient.invalidateQueries({ queryKey: attendanceKey(cmid) })

/**
 * Opens the sessions around now. A write: Campus Virtual can mark the student present for a
 * session in progress when it is opened, as in the Moodle app.
 */
export async function openSessions(cmid: number): Promise<Sessions> {
  try {
    return await read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/attendance/{cmid}/sessions', {
          params: { path: { cmid } },
          body: { confirm: true },
        }),
      ),
    )
  } finally {
    gradeAgain(cmid)
  }
}

/** Marks a session with a status: the sessions after it. */
export async function markSession(
  cmid: number,
  sessionId: number,
  statusId: number,
  password: string | null,
): Promise<Sessions> {
  try {
    return await read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/attendance/{cmid}/sessions/{sessionId}', {
          params: { path: { cmid, sessionId } },
          body: { statusId, password, confirm: true },
        }),
      ),
    )
  } finally {
    gradeAgain(cmid)
  }
}
