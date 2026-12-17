import React, { useEffect, useState } from 'react'
import cn from 'classnames'
import { App, Button, Card, Form, Switch } from 'antd'
import styles from './notification.module.less'
import notificationService from './services/notification'
import type { INotificationSettings } from './types/notification'
import { useTranslation } from 'react-i18next'

const Notification: React.FC = () => {
  const { message } = App.useApp()
  const { t } = useTranslation()
  const [settings, setSettings] = useState<INotificationSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission>('default')

  useEffect(() => {
    const load = async () => {
      const data = await notificationService.getNotificationSettings()
      setSettings(data)
      if ('Notification' in window) {
        setPermission(window.Notification.permission)
      }
    }
    void load()
  }, [])

  const save = async (next: INotificationSettings) => {
    setSaving(true)
    try {
      await notificationService.saveNotificationSettings(next)
      setSettings(next)
      message.success(t('notification.saved'))
    } catch {
      message.error(t('notification.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const requestPermission = async () => {
    if (!('Notification' in window)) {
      message.warning(
        t('notification.unsupported', {
          defaultValue: 'This browser does not support notifications'
        })
      )
      return
    }
    const next = await window.Notification.requestPermission()
    setPermission(next)
    if (next === 'granted') {
      message.success(t('notification.enabled', { defaultValue: 'Browser notifications enabled' }))
    }
  }

  const sendTest = () => {
    if (permission !== 'granted') {
      message.warning(
        t('notification.permissionRequired', { defaultValue: 'Allow browser notifications first' })
      )
      return
    }
    new window.Notification('Deep Tab', {
      body: t('notification.testBody', { defaultValue: 'This is a test notification' })
    })
  }

  return (
    <div className={cn(styles.container)}>
      <Card
        title={t('notification.title', { defaultValue: 'Notification settings' })}
        className='dtSettingsCard'
        variant='borderless'
      >
        <Form layout='vertical'>
          <Form.Item label={t('notification.announcements')}>
            <Switch
              checked={settings?.enableAnnouncements !== false}
              loading={saving || !settings}
              onChange={(value) =>
                settings && void save({ ...settings, enableAnnouncements: value })
              }
            />
          </Form.Item>
          <div className={styles.actions}>
            <Button onClick={requestPermission}>
              {t('notification.allow', { defaultValue: 'Allow browser notifications' })}
            </Button>
            <Button onClick={sendTest}>
              {t('notification.sendTest', { defaultValue: 'Send test notification' })}
            </Button>
          </div>
        </Form>
      </Card>
    </div>
  )
}

export default Notification
