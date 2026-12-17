import { env } from '@/config/env'
import http from '@/utils/http'
import type { DeepTabSyncPayload, DeepTabSyncRecord } from '../types/deepTabSync'
import type { AppItem, AppNode } from '@/pages/appGrid/types/appGrid'
import type { AppCategory } from '@/pages/appCategory/types/appCategory'
import type { ITodoItem } from '@/pages/widgetsContainer/types/widgetsContainer'
import {
  DEEP_TAB_SYNC_BASELINE_KEY,
  DEEP_TAB_SYNC_CLOUD_UPDATED_AT_KEY,
  DEEP_TAB_SYNC_CONFLICT_KEY
} from './syncProtocol'

interface SyncBaseline {
  userId: string
  updateDate: number
  payload: DeepTabSyncPayload
}

export type DeepTabSyncComparison =
  | { status: 'equal'; cloud: DeepTabSyncRecord | null }
  | { status: 'localOnly'; cloud: DeepTabSyncRecord | null }
  | { status: 'cloudOnly'; cloud: DeepTabSyncRecord; local: DeepTabSyncPayload }
  | { status: 'conflict'; cloud: DeepTabSyncRecord }

const SYNC_KEYS = [
  'app_grid_data',
  'app_grid_icon_settings',
  'app_categories',
  'wallpaperConfig',
  'themeConfig',
  'generalSettings',
  'searchEngineConfig',
  'searchSettings',
  'widgetConfig',
  'todoList',
  'bottom_bar_pins',
  'notificationSettings',
  'appSettings',
  'desktopPetConfig'
]

const storageToPayload = (storage: Record<string, any>): DeepTabSyncPayload => ({
  appGridData: storage.app_grid_data,
  appGridIconSettings: storage.app_grid_icon_settings,
  appCategories: storage.app_categories,
  wallpaperConfig: storage.wallpaperConfig,
  themeConfig: storage.themeConfig,
  generalSettings: storage.generalSettings,
  searchEngineConfig: storage.searchEngineConfig,
  searchSettings: storage.searchSettings,
  widgetConfig: storage.widgetConfig,
  todoList: storage.todoList,
  bottomBarPins: storage.bottom_bar_pins,
  notificationSettings: storage.notificationSettings,
  appSettings: storage.appSettings,
  desktopPetConfig: storage.desktopPetConfig
})

const payloadToStorage = (payload: DeepTabSyncPayload): Record<string, any> => {
  const bottomBarPins =
    payload.bottomBarPins ??
    (payload as DeepTabSyncPayload & { bottom_bar_pins?: any }).bottom_bar_pins

  const entries: [string, any][] = [
    ['app_grid_data', payload.appGridData],
    ['app_grid_icon_settings', payload.appGridIconSettings],
    ['app_categories', payload.appCategories],
    ['wallpaperConfig', payload.wallpaperConfig],
    ['themeConfig', payload.themeConfig],
    ['generalSettings', payload.generalSettings],
    ['searchEngineConfig', payload.searchEngineConfig],
    ['searchSettings', payload.searchSettings],
    ['widgetConfig', payload.widgetConfig],
    ['todoList', payload.todoList],
    ['bottom_bar_pins', bottomBarPins],
    ['notificationSettings', payload.notificationSettings],
    ['appSettings', payload.appSettings],
    ['desktopPetConfig', payload.desktopPetConfig]
  ]
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined))
}

const buildUrl = (path: string) => `${env.HOST_API_URL.replace(/\/$/, '')}${path}`

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!value || typeof value !== 'object') return value
  const record = value as Record<string, unknown>
  return Object.keys(record)
    .sort()
    .reduce<Record<string, unknown>>((result, key) => {
      if (record[key] !== undefined) result[key] = canonicalize(record[key])
      return result
    }, {})
}

const valuesEqual = (left: unknown, right: unknown) =>
  JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))

const mergeByKey = <T>(
  baseline: T[] = [],
  local: T[] = [],
  cloud: T[] = [],
  keyOf: (item: T) => string,
  reconcile: (base: T | undefined, local: T, cloud: T) => T
): T[] => {
  const baseByKey = new Map(baseline.map((item) => [keyOf(item), item]))
  const localByKey = new Map(local.map((item) => [keyOf(item), item]))
  const cloudByKey = new Map(cloud.map((item) => [keyOf(item), item]))
  const originalOrder = baseline.map(keyOf).filter((id) => localByKey.has(id))
  const localOrder = local.map(keyOf).filter((id) => baseByKey.has(id))
  const preferred = valuesEqual(originalOrder, localOrder)
    ? [...cloud, ...local]
    : [...local, ...cloud]

  return [...new Set(preferred.map(keyOf))].flatMap((id) => {
    const base = baseByKey.get(id)
    const left = localByKey.get(id)
    const right = cloudByKey.get(id)
    if (base !== undefined && (left === undefined || right === undefined)) return []
    if (left === undefined) return right === undefined ? [] : [right]
    if (right === undefined) return [left]
    return [reconcile(base, left, right)]
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const mergeFields = <T extends object>(baseline: T | undefined, local: T, cloud: T): T =>
  Object.fromEntries(
    [
      ...new Set([...Object.keys(baseline || {}), ...Object.keys(local), ...Object.keys(cloud)])
    ].map((key) => {
      const field = key as keyof T
      const base = baseline?.[field]
      const left = local[field]
      const right = cloud[field]
      if (baseline && valuesEqual(left, base)) return [key, right]
      if (isRecord(base) && isRecord(left) && isRecord(right)) {
        return [key, mergeFields(base, left, right)]
      }
      const value = baseline ? left : (left ?? right)
      return [key, value]
    })
  ) as T

const mergePayloads = (
  local: DeepTabSyncPayload,
  cloud: DeepTabSyncPayload,
  baseline?: DeepTabSyncPayload
): DeepTabSyncPayload => {
  const result = mergeFields(baseline, local, cloud)
  const id = (item: { id: string }) => item.id
  if (local.appGridData || cloud.appGridData) {
    const nodes = mergeByKey<AppNode>(
      baseline?.appGridData,
      local.appGridData,
      cloud.appGridData,
      id,
      (base, left, right) => {
        if (left.type !== 'folder' || right.type !== 'folder') return mergeFields(base, left, right)
        return {
          ...mergeFields(base?.type === 'folder' ? base : undefined, left, right),
          children: mergeByKey<AppItem>(
            base?.type === 'folder' ? base.children : [],
            left.children,
            right.children,
            id,
            mergeFields
          )
        }
      }
    )
    const rootIds = new Set(nodes.map(id))
    result.appGridData = nodes.map((node, order) => ({
      ...node,
      ...(node.type === 'folder'
        ? {
            children: node.children
              .filter((child) => {
                if (rootIds.has(child.id)) return false
                rootIds.add(child.id)
                return true
              })
              .map((child, childOrder) => ({ ...child, order: childOrder }))
          }
        : {}),
      order
    }))
  }
  if (local.appCategories || cloud.appCategories) {
    result.appCategories = mergeByKey<AppCategory>(
      baseline?.appCategories,
      local.appCategories,
      cloud.appCategories,
      id,
      mergeFields
    ).map((item, order) => ({ ...item, order }))
  }
  if (local.todoList || cloud.todoList) {
    result.todoList = mergeByKey<ITodoItem>(
      baseline?.todoList,
      local.todoList,
      cloud.todoList,
      id,
      mergeFields
    )
  }
  if (local.bottomBarPins || cloud.bottomBarPins) {
    result.bottomBarPins = {
      pinnedAppIds: mergeByKey(
        baseline?.bottomBarPins?.pinnedAppIds,
        local.bottomBarPins?.pinnedAppIds,
        cloud.bottomBarPins?.pinnedAppIds,
        (pin) => pin,
        (_base, pin) => pin
      )
    }
  }
  return result
}

const rememberCloudRecord = async (record: DeepTabSyncRecord | null) => {
  if (!record) return
  await chrome.storage.local.set({
    [DEEP_TAB_SYNC_CLOUD_UPDATED_AT_KEY]: Number(record.updateDate) || Date.now(),
    [DEEP_TAB_SYNC_BASELINE_KEY]: {
      userId: record.userId,
      updateDate: Number(record.updateDate) || Date.now(),
      payload: record.payload
    } satisfies SyncBaseline
  })
  await chrome.storage.local.remove([DEEP_TAB_SYNC_CONFLICT_KEY])
}

export default {
  async collectLocalPayload(): Promise<DeepTabSyncPayload> {
    const storage = await chrome.storage.local.get(SYNC_KEYS)
    return storageToPayload(storage)
  },

  async matchesLocalPayload(payload: DeepTabSyncPayload): Promise<boolean> {
    return valuesEqual(await this.collectLocalPayload(), payload)
  },

  async applyPayloadToLocal(payload: DeepTabSyncPayload): Promise<void> {
    const data = payloadToStorage(payload)
    if (Object.keys(data).length > 0) {
      await chrome.storage.local.set(data)
    }
  },

  async getCloudSync(): Promise<DeepTabSyncRecord | null> {
    const response = await http<{ syncData: DeepTabSyncRecord | null }>(
      buildUrl('/api/deepTab/sync')
    )
    return response.data?.syncData || null
  },

  async saveCloudSync(
    payload: DeepTabSyncPayload,
    expectedVersion: number | null
  ): Promise<DeepTabSyncRecord> {
    const response = await http<{ syncData: DeepTabSyncRecord }>(
      buildUrl('/api/deepTab/sync/conditional'),
      {
        method: 'PUT',
        data: {
          expectedVersion,
          payload
        }
      }
    )
    const record = response.data?.syncData || null
    if (!record) throw new Error('Could not verify the saved cloud configuration')
    await rememberCloudRecord(record)
    return record
  },

  async hasCloudConflict(): Promise<boolean> {
    return (await this.compareLocalAndCloud()).status === 'conflict'
  },

  async compareLocalAndCloud(): Promise<DeepTabSyncComparison> {
    const [local, cloud, storage] = await Promise.all([
      this.collectLocalPayload(),
      this.getCloudSync(),
      chrome.storage.local.get([DEEP_TAB_SYNC_BASELINE_KEY, DEEP_TAB_SYNC_CLOUD_UPDATED_AT_KEY])
    ])

    if (!cloud) return { status: 'localOnly', cloud: null }
    if (valuesEqual(local, cloud.payload)) return { status: 'equal', cloud }

    const baseline = storage[DEEP_TAB_SYNC_BASELINE_KEY] as SyncBaseline | undefined
    if (!baseline || baseline.userId !== cloud.userId) {
      return { status: 'conflict', cloud }
    }

    const localChanged = !valuesEqual(local, baseline.payload)
    const cloudChanged = !valuesEqual(cloud.payload, baseline.payload)
    if (localChanged && cloudChanged) return { status: 'conflict', cloud }
    if (cloudChanged) return { status: 'cloudOnly', cloud, local }
    return { status: 'localOnly', cloud }
  },

  async uploadLocalToCloud(cloud?: DeepTabSyncRecord | null): Promise<DeepTabSyncRecord> {
    const current = cloud === undefined ? await this.getCloudSync() : cloud
    const payload = await this.collectLocalPayload()
    return this.saveCloudSync(payload, current?.version ?? null)
  },

  async downloadCloudToLocal(
    existingRecord?: DeepTabSyncRecord | null
  ): Promise<DeepTabSyncRecord | null> {
    const syncData = existingRecord === undefined ? await this.getCloudSync() : existingRecord
    if (syncData?.payload) {
      await this.applyPayloadToLocal(syncData.payload)
    }
    await rememberCloudRecord(syncData)
    return syncData
  },

  async markCloudAsBaseline(record: DeepTabSyncRecord): Promise<void> {
    await rememberCloudRecord(record)
  },

  async mergeWithCloud(record: DeepTabSyncRecord): Promise<DeepTabSyncRecord | null> {
    const [local, stored] = await Promise.all([
      this.collectLocalPayload(),
      chrome.storage.local.get(DEEP_TAB_SYNC_BASELINE_KEY)
    ])
    const baseline = stored[DEEP_TAB_SYNC_BASELINE_KEY] as SyncBaseline | undefined
    const merged = mergePayloads(
      local,
      record.payload,
      baseline?.userId === record.userId ? baseline.payload : undefined
    )
    const saved = await this.saveCloudSync(merged, record.version)
    const latest = await this.collectLocalPayload()
    const reconciled = valuesEqual(latest, local) ? merged : mergePayloads(latest, merged, local)
    await this.applyPayloadToLocal(reconciled)
    return saved
  }
}
