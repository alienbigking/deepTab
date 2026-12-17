import React, { useRef, useState } from 'react'
import { App, Button, Card, Modal } from 'antd'
import styles from './backupRestore.module.less'
import appGridService from '@/pages/appGrid/services/appGrid'
import useAppGridStore from '@/pages/appGrid/stores/appGrid'
import deepTabSyncService from '@/pages/deepTabSync/services/deepTabSync'
import type { AppNode } from '@/pages/appGrid/types/appGrid'
import type { DeepTabSyncPayload } from '@/pages/deepTabSync/types/deepTabSync'
import requestDeepTabAutoSync from '@/pages/deepTabSync/services/autoSync'
import syncStyles from '@/pages/deepTabSync/syncPresentation.module.less'
import { useTranslation } from 'react-i18next'

interface BackupPayload {
  version: 3
  exportedAt: string
  settings: DeepTabSyncPayload
}

const MAX_BACKUP_FILE_SIZE = 64 * 1024 * 1024
const MAX_APP_COUNT = 500
const MAX_FOLDER_CHILDREN = 50

const requiredText = (value: unknown, field: string, maxLength: number) => {
  const text = String(value || '').trim()
  if (!text || text.length > maxLength) {
    throw new Error(`${field}无效`)
  }
  return text
}

const optionalText = (value: unknown, maxLength: number) => {
  if (value === undefined || value === null || value === '') return undefined
  const text = String(value).trim()
  if (text.length > maxLength) throw new Error('备份字段过长')
  return text
}

const normalizeUrl = (value: unknown) => {
  const url = requiredText(value, '应用链接', 2048)
  if (/^deeptab:\/\/widget\/(calendar|weather|todo|hotSearch)$/.test(url)) return url
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('备份中包含不安全的应用链接')
  }
  return parsed.toString()
}

const normalizeBackupItem = (raw: any, fallbackOrder: number): AppNode => {
  if (!raw || typeof raw !== 'object') throw new Error('应用数据无效')

  const base = {
    id: requiredText(raw.id, '应用 ID', 120),
    name: requiredText(raw.name, '应用名称', 100),
    icon: requiredText(raw.icon, '应用图标', 512 * 1024),
    iconBg: optionalText(raw.iconBg, 100),
    order: Number.isFinite(raw.order) ? Number(raw.order) : fallbackOrder,
    categoryId: optionalText(raw.categoryId, 100),
    widgetSpan: raw.widgetSpan === 2 || raw.widgetSpan === 4 ? raw.widgetSpan : undefined,
    createdAt: optionalText(raw.createdAt, 64),
    updatedAt: optionalText(raw.updatedAt, 64),
    syncStatus: 'pending' as const
  }

  if (raw.type === 'folder') {
    if (!Array.isArray(raw.children) || raw.children.length > MAX_FOLDER_CHILDREN) {
      throw new Error('文件夹内容无效或数量超过限制')
    }
    return {
      ...base,
      type: 'folder',
      coverIcon: optionalText(raw.coverIcon, 512 * 1024),
      children: raw.children.map((child: any, index: number) => {
        const normalized = normalizeBackupItem({ ...child, type: 'item' }, index)
        if (normalized.type !== 'item') throw new Error('文件夹子项无效')
        return normalized
      })
    }
  }

  return {
    ...base,
    type: 'item',
    url: normalizeUrl(raw.url)
  }
}

const normalizeBackupApps = (rawApps: unknown[]): AppNode[] => {
  if (rawApps.length > MAX_APP_COUNT) throw new Error('应用数量超过限制')
  const apps = rawApps.map((app, index) => normalizeBackupItem(app, index))
  const ids = new Set<string>()
  apps.forEach((node) => {
    const nodeIds = [
      node.id,
      ...(node.type === 'folder' ? node.children.map((item) => item.id) : [])
    ]
    nodeIds.forEach((id) => {
      if (ids.has(id)) throw new Error('备份中包含重复的应用 ID')
      ids.add(id)
    })
  })
  return apps.sort((a, b) => a.order - b.order).map((app, index) => ({ ...app, order: index }))
}

const backupSections = {
  appGridData: 'profile.homeIcons',
  appGridIconSettings: 'sidebar.iconControl',
  appCategories: 'profile.categories',
  wallpaperConfig: 'sidebar.wallpaper',
  themeConfig: 'sidebar.theme',
  generalSettings: 'sidebar.general',
  searchEngineConfig: 'sidebar.searchEngine',
  searchSettings: 'general.search',
  widgetConfig: 'addApp.widgets',
  todoList: 'todo.title',
  bottomBarPins: 'general.bottomBar',
  notificationSettings: 'sidebar.notification',
  appSettings: 'common.settings',
  desktopPetConfig: 'pet.title'
} satisfies Record<keyof DeepTabSyncPayload, string>

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseBackup = (data: unknown): DeepTabSyncPayload => {
  if (!isObject(data)) throw new Error('Invalid backup')
  const raw =
    data.version === 3
      ? data.settings
      : data.version === 2
        ? {
            appGridData: data.apps,
            appGridIconSettings: data.iconSettings,
            wallpaperConfig: data.wallpaperConfig ?? undefined
          }
        : undefined
  if (!isObject(raw)) throw new Error('Unsupported backup version')

  const settings = Object.fromEntries(
    Object.keys(backupSections)
      .filter((key) => raw[key] !== undefined)
      .map((key) => [key, raw[key]])
  ) as DeepTabSyncPayload
  const listKeys = ['appGridData', 'appCategories', 'todoList'] as const
  for (const [key, value] of Object.entries(settings)) {
    if (listKeys.some((listKey) => listKey === key)) {
      if (!Array.isArray(value)) throw new Error('Invalid backup list')
    } else if (!isObject(value)) {
      throw new Error('Invalid backup setting')
    }
  }
  if (!Object.keys(settings).length) throw new Error('Empty backup')

  if (settings.appGridData) settings.appGridData = normalizeBackupApps(settings.appGridData)
  if (
    settings.appCategories?.some(
      (item) =>
        !isObject(item) ||
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        !Number.isFinite(item.order)
    )
  )
    throw new Error('Invalid categories')
  if (
    settings.todoList?.some(
      (item) =>
        !isObject(item) ||
        typeof item.id !== 'string' ||
        typeof item.text !== 'string' ||
        typeof item.completed !== 'boolean'
    )
  )
    throw new Error('Invalid tasks')
  if (
    settings.bottomBarPins &&
    (!Array.isArray(settings.bottomBarPins.pinnedAppIds) ||
      settings.bottomBarPins.pinnedAppIds.some((id) => typeof id !== 'string'))
  )
    throw new Error('Invalid Dock pins')
  if (
    settings.generalSettings &&
    (!isObject(settings.generalSettings.search) ||
      !isObject(settings.generalSettings.other) ||
      !isObject(settings.generalSettings.controlBar))
  )
    throw new Error('Invalid general settings')
  if (
    settings.searchEngineConfig &&
    (!Array.isArray(settings.searchEngineConfig.customEngines) ||
      settings.searchEngineConfig.customEngines.some(
        (engine) =>
          !isObject(engine) ||
          typeof engine.id !== 'string' ||
          typeof engine.name !== 'string' ||
          typeof engine.url !== 'string' ||
          !/^https?:\/\//i.test(engine.url)
      ))
  )
    throw new Error('Invalid search engines')
  if (
    settings.widgetConfig?.hotSearchHiddenPlatforms !== undefined &&
    (!Array.isArray(settings.widgetConfig.hotSearchHiddenPlatforms) ||
      settings.widgetConfig.hotSearchHiddenPlatforms.some((key) => typeof key !== 'string'))
  )
    throw new Error('Invalid trending settings')
  if (settings.wallpaperConfig) {
    const wallpaper = settings.wallpaperConfig.currentWallpaper
    if (!isObject(wallpaper)) throw new Error('Invalid wallpaper')
    if (wallpaper.type === 'image' || wallpaper.type === 'dynamic') {
      const source = wallpaper.type === 'image' ? wallpaper.url : wallpaper.videoUrl
      for (const url of [source, wallpaper.thumbnail]) {
        if (typeof url !== 'string' || !/^https?:\/\//i.test(url))
          throw new Error('Invalid wallpaper URL')
        normalizeUrl(url)
      }
    } else if (
      wallpaper.type !== 'gradient' ||
      typeof wallpaper.gradient !== 'string' ||
      /url\s*\(/i.test(wallpaper.gradient)
    )
      throw new Error('Invalid wallpaper')
  }
  return settings
}

const BackupRestore: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const { apps, setApps, iconSettings, setIconSettings } = useAppGridStore()
  const { message } = App.useApp()
  const { t } = useTranslation()
  const [preview, setPreview] = useState<DeepTabSyncPayload | null>(null)
  const [restoring, setRestoring] = useState(false)

  const handleQuickBackup = async () => {
    console.log('正在备份')
    try {
      await appGridService.saveAll(apps)
      await appGridService.saveIconSettings(iconSettings)
      message.success(t('backup.savedLocal', { defaultValue: 'Saved to local storage' }))
    } catch (error) {
      console.error('备份失败:', error)
      message.error(t('backup.failed', { defaultValue: 'Backup failed. Try again later.' }))
    }
  }

  const handleSyncLocal = async () => {
    try {
      const localApps = await appGridService.getList()
      const localIconSettings = await appGridService.getIconSettings()
      setApps(localApps)
      if (localIconSettings) {
        setIconSettings(localIconSettings)
      }
      message.success(t('backup.loadedLocal', { defaultValue: 'Loaded from local storage' }))
    } catch (error) {
      console.error('同步失败:', error)
      message.error(t('backup.syncFailed', { defaultValue: 'Could not load local storage' }))
    }
  }

  const handleUploadCloud = async () => {
    try {
      await appGridService.saveAll(apps)
      await appGridService.saveIconSettings(iconSettings)
      await deepTabSyncService.uploadLocalToCloud()
      message.success(t('sync.synced'))
    } catch (error: any) {
      console.error('云端同步失败:', error)
      message.error(
        error?.message ||
          t('backup.cloudUploadFailed', {
            defaultValue: 'Cloud upload failed. Sign in and check the service.'
          })
      )
    }
  }

  const handleDownloadCloud = async () => {
    try {
      const syncData = await deepTabSyncService.downloadCloudToLocal()
      if (!syncData?.payload) {
        message.info(t('backup.noCloudData', { defaultValue: 'There is no cloud data to restore' }))
        return
      }

      const localApps = await appGridService.getList()
      const localIconSettings = await appGridService.getIconSettings()
      setApps(localApps)
      if (localIconSettings) {
        setIconSettings(localIconSettings)
      }
      message.success(t('backup.cloudRestored', { defaultValue: 'Restored from cloud' }))
    } catch (error: any) {
      console.error('云端恢复失败:', error)
      message.error(
        error?.message ||
          t('backup.cloudDownloadFailed', {
            defaultValue: 'Cloud restore failed. Sign in and check the service.'
          })
      )
    }
  }

  const handleExport = async () => {
    try {
      const payload: BackupPayload = {
        version: 3,
        exportedAt: new Date().toISOString(),
        settings: await deepTabSyncService.collectLocalPayload()
      }

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json'
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `deeptab-backup-${Date.now()}.json`
      anchor.click()
      URL.revokeObjectURL(url)

      message.success(t('backup.exported', { defaultValue: 'Backup file exported' }))
    } catch (error) {
      console.error('导出失败:', error)
      message.error(t('backup.exportFailed', { defaultValue: 'Export failed. Try again later.' }))
    }
  }

  const triggerImport = () => {
    fileInputRef.current?.click()
  }

  const handleImport: React.ChangeEventHandler<HTMLInputElement> = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      if (file.size > MAX_BACKUP_FILE_SIZE) {
        throw new Error('Backup exceeds the file size limit')
      }
      const text = await file.text()
      setPreview(parseBackup(JSON.parse(text)))
    } catch (error) {
      console.error('导入失败:', error)
      message.error(
        t('backup.importFailed', { defaultValue: 'Import failed. The file format is invalid.' })
      )
    } finally {
      event.target.value = ''
    }
  }

  const restoreBackup = async () => {
    if (!preview || restoring) return
    setRestoring(true)
    try {
      await deepTabSyncService.applyPayloadToLocal(preview)
      await requestDeepTabAutoSync('backupRestore')
      window.location.reload()
    } catch (error) {
      console.error('恢复备份失败:', error)
      message.error(t('backup.importFailed'))
      setRestoring(false)
    }
  }

  return (
    <div className={styles.container}>
      <Card
        title={t('backup.title', { defaultValue: 'Backup & Restore' })}
        className='dtSettingsCard'
        variant='borderless'
      >
        <div className={styles.content}>
          <div className={styles.header}>
            <p className={styles.subTitle}>
              {t('backup.subtitle', {
                defaultValue:
                  'Back up your personalized settings to sync or restore them across devices.'
              })}
            </p>
          </div>

          <div className={styles.sections}>
            <div className={styles.section}>
              <div className={styles.sectionTitle}>
                {t('backup.localTitle', { defaultValue: 'Local data' })}
              </div>
              <div className={styles.sectionDesc}>
                {t('backup.localDescription', {
                  defaultValue: 'Save the current settings to browser storage manually.'
                })}
              </div>
              <div className={styles.actions}>
                <Button type='primary' onClick={handleQuickBackup}>
                  {t('backup.backupNow', { defaultValue: 'Back up now' })}
                </Button>
                <Button onClick={handleSyncLocal}>
                  {t('backup.loadLocal', { defaultValue: 'Load from local' })}
                </Button>
              </div>
            </div>

            <div className={styles.section}>
              <div className={styles.sectionTitle}>
                {t('backup.cloudTitle', { defaultValue: 'Cloud sync' })}
              </div>
              <div className={styles.sectionDesc}>
                {t('backup.cloudDescription', {
                  defaultValue:
                    'Sign in to sync the current settings to the service or restore them to this device.'
                })}
              </div>
              <div className={styles.actions}>
                <Button type='primary' onClick={handleUploadCloud}>
                  {t('backup.uploadCloud', { defaultValue: 'Upload to cloud' })}
                </Button>
                <Button onClick={handleDownloadCloud}>
                  {t('backup.restoreCloud', { defaultValue: 'Restore from cloud' })}
                </Button>
              </div>
            </div>

            <div className={styles.section}>
              <div className={styles.sectionTitle}>
                {t('backup.exportImport', { defaultValue: 'Export / Import' })}
              </div>
              <div className={styles.sectionDesc}>
                {t('backup.fileDescription', {
                  defaultValue:
                    'Export a JSON backup file or restore the current settings from an existing backup.'
                })}
              </div>
              <div className={styles.actions}>
                <Button onClick={handleExport}>
                  {t('backup.exportLocal', { defaultValue: 'Export local data' })}
                </Button>
                <Button onClick={triggerImport}>
                  {t('backup.importData', { defaultValue: 'Import backup data' })}
                </Button>
              </div>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type='file'
            accept='application/json'
            style={{ display: 'none' }}
            onChange={handleImport}
          />
        </div>
      </Card>
      <Modal
        open={Boolean(preview)}
        title={t('backup.previewTitle')}
        rootClassName={syncStyles.modalRoot}
        className={syncStyles.modal}
        transitionName=''
        centered
        confirmLoading={restoring}
        closable={!restoring}
        maskClosable={!restoring}
        keyboard={!restoring}
        cancelText={t('common.cancel')}
        cancelButtonProps={{ disabled: restoring }}
        okText={t('backup.confirmRestore')}
        onCancel={() => setPreview(null)}
        onOk={() => void restoreBackup()}
      >
        <p>{t('backup.previewDescription')}</p>
        <ul>
          {Object.entries(backupSections)
            .filter(([key]) => preview && Object.hasOwn(preview, key))
            .map(([key, label]) => (
              <li key={key}>{t(label)}</li>
            ))}
        </ul>
      </Modal>
    </div>
  )
}

export default BackupRestore
