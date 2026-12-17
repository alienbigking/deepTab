import type { DesktopPetFocusTimer } from '../types/desktopPet'

export const PET_FOCUS_TIMER_KEY = 'desktopPetFocusTimer'
export const PET_FOCUS_TIMER_ALARM = 'desktopPet.focusTimer'
export const PET_FOCUS_COMPLETION_KEY = 'desktopPetFocusCompletion'
const timerLock = 'desktopPet.focusTimer'

const idleTimer: DesktopPetFocusTimer = {
  mode: 'focus',
  status: 'idle',
  durationMinutes: 25,
  endAt: 0,
  remainingSeconds: 25 * 60
}

const normalize = (value?: Partial<DesktopPetFocusTimer>): DesktopPetFocusTimer => ({
  mode: value?.mode === 'break' ? 'break' : 'focus',
  status: value?.status === 'running' || value?.status === 'paused' ? value.status : 'idle',
  durationMinutes: Math.max(1, Math.min(Number(value?.durationMinutes) || 25, 120)),
  endAt: Number(value?.endAt) || 0,
  remainingSeconds: Math.max(0, Number(value?.remainingSeconds) || 0)
})

const getTimer = async (): Promise<DesktopPetFocusTimer> => {
  const result = await chrome.storage.local.get(PET_FOCUS_TIMER_KEY)
  return result[PET_FOCUS_TIMER_KEY] ? normalize(result[PET_FOCUS_TIMER_KEY]) : idleTimer
}

const saveTimer = async (timer: DesktopPetFocusTimer) => {
  await chrome.storage.local.set({ [PET_FOCUS_TIMER_KEY]: normalize(timer) })
  if (timer.status === 'running') {
    await chrome.alarms.create(PET_FOCUS_TIMER_ALARM, { when: timer.endAt })
  } else {
    await chrome.alarms.clear(PET_FOCUS_TIMER_ALARM)
  }
}

const settleTimer = async () => {
  const timer = await getTimer()
  if (timer.status !== 'running') return
  if (timer.endAt > Date.now()) {
    await chrome.alarms.create(PET_FOCUS_TIMER_ALARM, { when: timer.endAt })
    return
  }
  await chrome.storage.local.set({
    [PET_FOCUS_TIMER_KEY]: idleTimer,
    [PET_FOCUS_COMPLETION_KEY]: timer.mode
  })
  await chrome.alarms.clear(PET_FOCUS_TIMER_ALARM)
}

export const reconcilePetFocusTimer = () => navigator.locks.request(timerLock, settleTimer)

export default {
  get: getTimer,

  async claimCompletion(): Promise<'focus' | 'break' | null> {
    return navigator.locks.request(timerLock, async () => {
      if (typeof document !== 'undefined' && document.hidden) return null
      const stored = await chrome.storage.local.get(PET_FOCUS_COMPLETION_KEY)
      const mode = stored[PET_FOCUS_COMPLETION_KEY]
      if (mode !== 'focus' && mode !== 'break') return null
      await chrome.storage.local.remove(PET_FOCUS_COMPLETION_KEY)
      return mode
    })
  },
  async start(mode: 'focus' | 'break', durationMinutes: number): Promise<void> {
    const minutes = Math.max(1, Math.min(durationMinutes, 120))
    const seconds = minutes * 60
    await navigator.locks.request(timerLock, async () => {
      await chrome.storage.local.remove(PET_FOCUS_COMPLETION_KEY)
      await saveTimer({
        mode,
        status: 'running',
        durationMinutes: minutes,
        endAt: Date.now() + seconds * 1000,
        remainingSeconds: seconds
      })
    })
  },
  async pause(): Promise<void> {
    await navigator.locks.request(timerLock, async () => {
      const timer = await getTimer()
      if (timer.status !== 'running') return
      if (timer.endAt <= Date.now()) return settleTimer()
      await saveTimer({
        ...timer,
        status: 'paused',
        remainingSeconds: Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000)),
        endAt: 0
      })
    })
  },
  async resume(): Promise<void> {
    await navigator.locks.request(timerLock, async () => {
      const timer = await getTimer()
      if (timer.status !== 'paused') return
      await saveTimer({
        ...timer,
        status: 'running',
        endAt: Date.now() + timer.remainingSeconds * 1000
      })
    })
  },
  async reset(): Promise<void> {
    await navigator.locks.request(timerLock, async () => {
      await chrome.storage.local.remove(PET_FOCUS_COMPLETION_KEY)
      await saveTimer(idleTimer)
    })
  }
}
