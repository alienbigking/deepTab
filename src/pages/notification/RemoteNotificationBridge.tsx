import React, { useEffect } from 'react'
import { useNotification } from '@/common/ui'
import deepTabNotificationService from './services/deepTabNotification'
import notificationService from './services/notification'

const pollInterval = 60 * 1000
const initialPollDelay = 3 * 1000

const clampDuration = (seconds?: number) => {
  const value = Number(seconds) || 10
  return Math.max(3, Math.min(value, 60)) * 1000
}

const RemoteNotificationBridge: React.FC = () => {
  const { showNotification } = useNotification()
  useEffect(() => {
    let disposed = false
    let firstTimer: number | undefined
    let timer: number | undefined

    const load = async () => {
      if (document.hidden || disposed) return
      try {
        await navigator.locks.request(
          'deepTab.announcements',
          { ifAvailable: true },
          async (lock) => {
            if (
              !lock ||
              (await notificationService.getNotificationSettings()).enableAnnouncements === false
            )
              return
            const list = await deepTabNotificationService.getUnseenNotifications()
            for (const item of list) {
              if (
                disposed ||
                document.hidden ||
                (await notificationService.getNotificationSettings()).enableAnnouncements === false
              )
                return
              showNotification(item.type || 'info', item.title, item.content, {
                actionText: item.actionText,
                actionUrl: item.actionUrl,
                duration: clampDuration(item.durationSeconds)
              })
              await deepTabNotificationService.markSeen([item])
              if (list.length > 1)
                await new Promise<void>((resolve) => window.setTimeout(resolve, 350))
            }
          }
        )
      } catch (error) {
        console.warn('获取 DeepTab 后台通知失败:', error)
      }
    }

    firstTimer = window.setTimeout(() => {
      void load()
    }, initialPollDelay)
    timer = window.setInterval(load, pollInterval)
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (
        area === 'local' &&
        changes.notificationSettings?.oldValue?.enableAnnouncements === false &&
        changes.notificationSettings.newValue?.enableAnnouncements !== false
      )
        void load()
    }
    chrome.storage.onChanged.addListener(onChanged)

    return () => {
      disposed = true
      chrome.storage.onChanged.removeListener(onChanged)
      if (firstTimer) {
        window.clearTimeout(firstTimer)
      }
      if (timer) {
        window.clearInterval(timer)
      }
    }
  }, [showNotification])

  return null
}

export default RemoteNotificationBridge
