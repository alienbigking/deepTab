import { runPendingDeepTabSync } from '@/pages/deepTabSync/services/backgroundSync'
import { PET_FOCUS_TIMER_ALARM, reconcilePetFocusTimer } from '@/pages/desktopPet/services/petFocusTimer'
import {
  DEEP_TAB_SYNC_REQUEST,
  DEEP_TAB_SYNC_RETRY_ALARM,
  type DeepTabSyncMessage
} from '@/pages/deepTabSync/services/syncProtocol'

chrome.runtime.onInstalled.addListener(() => {
  console.log('Deep Tab extension installed or updated')
  void runPendingDeepTabSync()
  void reconcilePetFocusTimer()
})

chrome.runtime.onStartup.addListener(() => {
  void runPendingDeepTabSync()
  void reconcilePetFocusTimer()
})

chrome.runtime.onMessage.addListener((message: DeepTabSyncMessage) => {
  if (message?.type !== DEEP_TAB_SYNC_REQUEST) return
  void runPendingDeepTabSync()
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === PET_FOCUS_TIMER_ALARM) void reconcilePetFocusTimer()
  if (alarm.name !== DEEP_TAB_SYNC_RETRY_ALARM) return
  void runPendingDeepTabSync()
})
