import { useSyncExternalStore } from 'react'

import type { FileRef } from './store'
import { saveFile } from './useFileSource'

/** A course's files being saved for offline, one after another, in the background. */
export interface SaveJob {
  courseId: number
  /** The course's short name ("DSA"), for the live bar. */
  name: string
  done: number
  total: number
  /** Files that couldn't be read (offline, gone, failed). */
  failed: number
  running: boolean
  stopped: boolean
}

const jobs = new Map<number, { job: SaveJob; controller: AbortController }>()
const listeners = new Set<() => void>()
let snapshot: ReadonlyMap<number, SaveJob> = new Map()

function publish() {
  snapshot = new Map([...jobs].map(([id, entry]) => [id, entry.job]))
  for (const listener of listeners) listener()
}

function update(courseId: number, change: Partial<SaveJob>) {
  const entry = jobs.get(courseId)
  if (!entry) return
  entry.job = { ...entry.job, ...change }
  publish()
}

/**
 * Saves a course's files for offline in the background (the web's `saveJobs.ts`), the student free
 * to leave the page: one at a time (a course can hold dozens), each from the phone's own copy when
 * it is current. Stop ends it after the file under way; what was saved stays.
 */
export function startSaving(courseId: number, files: FileRef[], name: string) {
  if (jobs.get(courseId)?.job.running) return
  const controller = new AbortController()
  jobs.set(courseId, {
    job: { courseId, name, done: 0, total: files.length, failed: 0, running: true, stopped: false },
    controller,
  })
  publish()
  void (async () => {
    let done = 0
    let failed = 0
    for (const file of files) {
      if (controller.signal.aborted) break
      try {
        await saveFile(file, courseId, { signal: controller.signal })
      } catch {
        if (controller.signal.aborted) break
        failed += 1
      }
      done += 1
      update(courseId, { done, failed })
    }
    update(courseId, { running: false, stopped: controller.signal.aborted })
  })()
}

export function stopSaving(courseId: number) {
  jobs.get(courseId)?.controller.abort()
}

/** Forgets a finished job (its result was dismissed). */
export function dismissSaving(courseId: number) {
  if (jobs.get(courseId)?.job.running) return
  jobs.delete(courseId)
  publish()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Every course's saving (the live bar). */
export function useSaveJobs(): ReadonlyMap<number, SaveJob> {
  return useSyncExternalStore(subscribe, () => snapshot)
}

export function useSaveJob(courseId: number): SaveJob | null {
  return useSyncExternalStore(subscribe, () => snapshot.get(courseId) ?? null)
}

/** Stops every course's saving (sign-out: nothing may be written for the next student). */
export function stopAllSaving() {
  for (const entry of jobs.values()) entry.controller.abort()
  jobs.clear()
  publish()
}
