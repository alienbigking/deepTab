import React, { useEffect, useMemo, useRef, useState } from 'react'
import { App, Modal, Form, Input, Select, Empty } from 'antd'
import type { Apps, AddAppParams } from './types/appGrid'
import appGridService from './services/appGrid'
import styles from './addAppModal.module.less'
import AddAppModalSidebar, { AddAppModalSidebarMode } from './addAppModalSidebar'
import AddAppModalCustom from './addAppModalCustom'
import AddAppModalWidgets from './addAppModalWidgets'
import AddAppModalNav from './addAppModalNav'
import useAppCategoryStore from '@/pages/appCategory/stores/appCategory'
import { modalMaskStyle, modalMaskTransitionName } from '@/common/modalMotion'
import { isImageIconSource } from './iconFallback'
import { useTranslation } from 'react-i18next'

interface AddAppModalProps {
  open: boolean
  editingApp?: Apps | null
  onClose: () => void
  onSuccess: () => void
}

import { getRecommendedSites, type RecommendedApp, type RecommendedSiteCategory } from './services/recommendedSites'
import { normalizeLanguage } from '@/i18n/types'

type AppCategory = 'all' | RecommendedSiteCategory
type AppSort = 'today' | 'recent' | 'popular'

const categoryItems: { key: AppCategory }[] = [
  { key: 'all' },
  { key: 'efficiency' },
  { key: 'ai' },
  { key: 'dev' },
  { key: 'study' },
  { key: 'video' },
  { key: 'social' },
  { key: 'shopping' },
  { key: 'design' }
]
const categoryFallbacks: Record<AppCategory, string> = {
  all: 'All', efficiency: 'Productivity', ai: 'AI', dev: 'Development', study: 'Learning',
  video: 'Video', social: 'Social', shopping: 'Shopping', design: 'Design'
}
const builtInCategoryIds = new Set(['home', 'ai', 'design', 'dev', 'shop'])

const navApps: RecommendedApp[] = [
  {
    key: 'google',
    name: 'Google 搜索',
    icon: 'G',
    iconBg: '#4285f4',
    url: 'https://www.google.com',
    desc: '快速打开 Google 搜索',
    category: 'efficiency',
    popularity: 9800,
    updatedAt: '2026-05-01'
  },
  {
    key: 'github',
    name: 'GitHub',
    icon: 'GH',
    iconBg: '#111827',
    url: 'https://github.com',
    desc: '访问你的代码仓库',
    category: 'dev',
    popularity: 9400,
    updatedAt: '2026-04-28'
  },
  {
    key: 'chatgpt',
    name: 'ChatGPT',
    icon: 'AI',
    iconBg: '#10a37f',
    url: 'https://chat.openai.com',
    desc: 'AI 助手，提升效率',
    category: 'ai',
    popularity: 9600,
    updatedAt: '2026-05-18'
  },
  {
    key: 'bilibili',
    name: '哔哩哔哩',
    icon: 'B',
    iconBg: '#13a8ff',
    url: 'https://www.bilibili.com',
    desc: '视频、番剧与学习内容',
    category: 'video',
    popularity: 8800,
    updatedAt: '2026-04-18'
  },
  {
    key: 'youtube',
    name: 'YouTube',
    icon: 'YT',
    iconBg: '#ff0033',
    url: 'https://www.youtube.com',
    desc: '全球视频平台',
    category: 'video',
    popularity: 9300,
    updatedAt: '2026-04-22'
  },
  {
    key: 'x',
    name: 'X',
    icon: 'X',
    iconBg: '#111111',
    url: 'https://x.com',
    desc: '关注全球实时热点',
    category: 'social',
    popularity: 7900,
    updatedAt: '2026-05-03'
  },
  {
    key: 'zhihu',
    name: '知乎',
    icon: '知',
    iconBg: '#1677ff',
    url: 'https://www.zhihu.com',
    desc: '中文问答社区',
    category: 'study',
    popularity: 7600,
    updatedAt: '2026-03-30'
  },
  {
    key: 'taobao',
    name: '淘宝',
    icon: '淘',
    iconBg: '#ff6a00',
    url: 'https://www.taobao.com',
    desc: '综合购物平台',
    category: 'shopping',
    popularity: 8500,
    updatedAt: '2026-04-05'
  },
  {
    key: 'figma',
    name: 'Figma',
    icon: 'F',
    iconBg: '#a259ff',
    url: 'https://www.figma.com',
    desc: '在线设计协作工具',
    category: 'design',
    popularity: 8100,
    updatedAt: '2026-05-14'
  }
]

const widgetApps: RecommendedApp[] = [
  {
    key: 'widget_calendar',
    name: '日历',
    icon: '27',
    iconBg: '#f59e0b',
    url: 'deeptab://widget/calendar',
    widgetSpan: 4,
    desc: '在主页添加日期与进度小组件入口',
    category: 'efficiency',
    popularity: 7200,
    updatedAt: '2026-05-10'
  },
  {
    key: 'widget_weather',
    name: '天气',
    icon: '☁',
    iconBg: '#38bdf8',
    url: 'deeptab://widget/weather',
    widgetSpan: 4,
    desc: '快速查看城市天气和预报',
    category: 'efficiency',
    popularity: 7000,
    updatedAt: '2026-05-11'
  },
  {
    key: 'widget_todo',
    name: '待办',
    icon: '✓',
    iconBg: '#7c3aed',
    url: 'deeptab://widget/todo',
    widgetSpan: 4,
    desc: '管理今天要完成的事项',
    category: 'efficiency',
    popularity: 6800,
    updatedAt: '2026-05-12'
  },
  {
    key: 'widget_hot_search',
    name: '热搜',
    icon: '热',
    iconBg: '#ef4444',
    url: 'deeptab://widget/hotSearch',
    widgetSpan: 4,
    desc: '追踪各平台热门榜单',
    category: 'social',
    popularity: 7400,
    updatedAt: '2026-05-13'
  }
]

const normalizeUrl = (value: string) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^(https?:\/\/|deeptab:\/\/)/i.test(raw)) return raw
  return `https://${raw}`
}

const faviconUrlFromInput = (value: string) => {
  const normalized = normalizeUrl(value)
  if (!normalized || normalized.startsWith('deeptab://')) return ''
  try {
    const url = new URL(normalized)
    return `${url.protocol}//${url.hostname}/favicon.ico`
  } catch {
    return ''
  }
}

const faviconUrlsFromInput = (value: string) => {
  const normalized = normalizeUrl(value)
  if (!normalized || normalized.startsWith('deeptab://')) return []
  try {
    const url = new URL(normalized)
    const origin = `${url.protocol}//${url.hostname}`
    return [
      `${origin}/favicon.ico`,
      `https://icons.duckduckgo.com/ip3/${url.hostname}.ico`,
      `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(origin)}&sz=128`
    ]
  } catch {
    return []
  }
}

const fallbackNameFromUrl = (value: string) => {
  const normalized = normalizeUrl(value)
  if (!normalized || normalized.startsWith('deeptab://')) return ''
  try {
    const hostname = new URL(normalized).hostname.replace(/^www\./, '')
    return hostname.split('.')[0] || hostname
  } catch {
    return ''
  }
}

const isUrlLikeText = (value: string) => {
  const text = String(value || '').trim()
  if (!text) return false
  if (/^https?:\/\//i.test(text)) return true
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(text)
}

const displayNameFromValues = (name: string, url: string) => {
  const text = String(name || '').trim()
  return isUrlLikeText(text) ? fallbackNameFromUrl(url) || text : text
}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

const fetchImageAsDataUrl = async (url: string) => {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 4000)

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit'
    })
    if (!response.ok) return ''

    const blob = await response.blob()
    if (!blob.size || !blob.type.startsWith('image/')) return ''
    return blobToDataUrl(blob)
  } catch {
    return ''
  } finally {
    window.clearTimeout(timer)
  }
}

const canRenderImage = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image()
    const timer = window.setTimeout(() => resolve(false), 2000)
    image.onload = () => {
      window.clearTimeout(timer)
      resolve(true)
    }
    image.onerror = () => {
      window.clearTimeout(timer)
      resolve(false)
    }
    image.src = src
  })

const resolveFaviconIcon = async (url: string) => {
  const candidates = faviconUrlsFromInput(url)

  for (const candidate of candidates) {
    const dataUrl = await fetchImageAsDataUrl(candidate)
    if (dataUrl && (await canRenderImage(dataUrl))) return dataUrl
  }

  return ''
}

const iconTextFromName = (value: string) => {
  const text = String(value || '').trim()
  if (!text) return 'A'
  const chinese = text.match(/[\u4e00-\u9fa5]/g)
  if (chinese?.length) return chinese.slice(0, 8).join('')
  const letters = text.replace(/[^a-z0-9]/gi, '').slice(0, 8)
  return (letters || text.slice(0, 8)).toUpperCase()
}

const AddAppModal: React.FC<AddAppModalProps> = (props) => {
  const { open = false, editingApp = null, onClose, onSuccess } = props
  const { message } = App.useApp()
  const { t, i18n } = useTranslation()
  const catalogLanguage = normalizeLanguage(i18n.resolvedLanguage || i18n.language)
  const [remoteCatalog, setRemoteCatalog] = useState<{ language: string; sites: RecommendedApp[] | null } | null>(null)
  const localizedCategoryItems = categoryItems.map((item) => ({
    ...item,
    label: t(`addAppCatalog.categories.${item.key}`, { defaultValue: categoryFallbacks[item.key] })
  }))
  const [form] = Form.useForm()
  const [activeSidebar, setActiveSidebar] = useState<AddAppModalSidebarMode>('nav')
  const [activeSubTab, setActiveSubTab] = useState<AppSort>('today')
  const [iconColor, setIconColor] = useState<string>('#1890ff')
  const [searchKeyword, setSearchKeyword] = useState('')
  const [targetCategoryId, setTargetCategoryId] = useState('home')
  const [activeCategory, setActiveCategory] = useState<AppCategory>('all')
  const [saving, setSaving] = useState(false)
  const [autoFilling, setAutoFilling] = useState(false)
  const autoFillIdRef = useRef(0)
  const lastAutoNameRef = useRef('')
  const urlValue = Form.useWatch('url', form)
  const categories = useAppCategoryStore((s) => s.categories)
  const initCategories = useAppCategoryStore((s) => s.init)

  useEffect(() => {
    if (!open || activeSidebar !== 'nav') return
    let active = true
    void getRecommendedSites(catalogLanguage).then((sites) => {
      if (active) setRemoteCatalog({ language: catalogLanguage, sites })
    })
    return () => { active = false }
  }, [open, activeSidebar, catalogLanguage])

  useEffect(() => {
    void initCategories()
  }, [initCategories])

  useEffect(() => {
    if (open && editingApp) {
      form.setFieldsValue({
        name: editingApp.name,
        icon: editingApp.icon,
        iconText: isImageIconSource(editingApp.icon)
          ? iconTextFromName(editingApp.name)
          : editingApp.icon.slice(0, 8),
        url: editingApp.url,
        iconBgMode: editingApp.iconBg ? 'custom' : 'theme'
      })
      setIconColor(editingApp.iconBg || '#1890ff')
      setTargetCategoryId(editingApp.categoryId || 'home')
      setActiveSidebar('custom')
    } else if (open) {
      form.resetFields()
      form.setFieldsValue({ iconBgMode: 'theme' })
      setActiveSidebar('nav')
      setActiveSubTab('today')
      setIconColor('#1890ff')
      setSearchKeyword('')
      setTargetCategoryId('home')
      setActiveCategory('all')
      lastAutoNameRef.current = ''
    }
  }, [open, editingApp, form])

  const categoryOptions = categories.map((category) => ({
    value: category.id,
    label: `${t('addApp.addTo', { defaultValue: 'Add to' })}: ${builtInCategoryIds.has(category.id)
      ? t(`categories.${category.id}`, { defaultValue: category.name })
      : category.name}`
  }))

  const recommendedApps = useMemo(
    () => activeSidebar === 'widgets'
      ? widgetApps.map((app) => ({
          ...app,
          name: app.key === 'widget_calendar'
            ? t('calendar.title')
            : app.key === 'widget_weather'
              ? t('weather.title')
              : app.key === 'widget_todo'
                ? t('todo.title')
                : app.key === 'widget_hot_search'
                  ? t('hotSearch.title')
                  : app.name
        }))
      : (remoteCatalog?.language === catalogLanguage ? remoteCatalog.sites : null) ?? navApps,
    [activeSidebar, catalogLanguage, remoteCatalog, t]
  )

  const filteredRecommendedApps = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase()
    const list = recommendedApps.filter((app) => {
      const matchCategory = activeCategory === 'all' || app.category === activeCategory
      const matchKeyword =
        !keyword ||
        [app.name, app.url, app.desc].some((value) => value.toLowerCase().includes(keyword))
      return matchCategory && matchKeyword
    })

    return [...list].sort((a, b) => {
      if (activeSubTab === 'popular') return b.popularity - a.popularity
      if (activeSubTab === 'recent') {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      }
      return 0
    })
  }, [activeCategory, activeSubTab, recommendedApps, searchKeyword])

  const handleSidebarChange = (mode: AddAppModalSidebarMode) => {
    setActiveSidebar(mode)
    setActiveCategory('all')
    setActiveSubTab('today')
  }

  const autoFillWebsiteInfo = async (url: string, manual = false) => {
    const requestId = autoFillIdRef.current + 1
    autoFillIdRef.current = requestId
    const icon = faviconUrlFromInput(url)
    const fallbackName = fallbackNameFromUrl(url)

    if (!icon) {
      if (manual) message.warning(t('addApp.validUrl', { defaultValue: 'Enter a valid website address' }))
      return
    }

    const currentName = String(form.getFieldValue('name') || '').trim()
    const canFillName = !currentName || currentName === lastAutoNameRef.current

    form.setFieldValue('icon', icon)
    if (fallbackName && canFillName) {
      form.setFieldValue('name', fallbackName)
      form.setFieldValue('iconText', iconTextFromName(fallbackName))
      lastAutoNameRef.current = fallbackName
    }

    setAutoFilling(true)
    try {
      const resolvedIcon = await resolveFaviconIcon(url)
      if (autoFillIdRef.current !== requestId) return
      if (resolvedIcon) form.setFieldValue('icon', resolvedIcon)
      if (manual) message.success(t('addApp.iconFetched', { defaultValue: 'Website icon found' }))
    } catch (error) {
      if (manual) message.info(t('addApp.defaultIcon', { defaultValue: 'Using the default website icon' }))
    } finally {
      if (autoFillIdRef.current === requestId) setAutoFilling(false)
    }
  }

  useEffect(() => {
    if (!open || activeSidebar !== 'custom' || editingApp) return
    const url = String(urlValue || '').trim()
    if (!url) return

    const timer = window.setTimeout(() => {
      void autoFillWebsiteInfo(url)
    }, 500)

    return () => window.clearTimeout(timer)
  }, [activeSidebar, editingApp, open, urlValue])

  const handleFetchIcon = () => {
    void autoFillWebsiteInfo(form.getFieldValue('url'), true)
  }

  const addRecommendedApp = async (app: RecommendedApp) => {
    setSaving(true)
    try {
      const icon = await resolveFaviconIcon(app.url)
      await appGridService.add({
        name: app.name,
        icon: icon || app.icon,
        iconBg: app.iconBg,
        url: normalizeUrl(app.url),
        categoryId: targetCategoryId,
        widgetSpan: app.widgetSpan
      })
      message.success(t('addApp.added', { name: app.name, defaultValue: `Added ${app.name}` }))
      onSuccess()
      onClose()
    } catch (error) {
      console.error('添加失败:', error)
      message.error(t('addApp.failed', { defaultValue: 'Could not add the app' }))
    } finally {
      setSaving(false)
    }
  }

  const saveCustomApp = async (closeAfterSave: boolean) => {
    setSaving(true)
    try {
      const values = await form.validateFields()
      const { iconText: _iconText, iconBgMode: _iconBgMode, ...appValues } = values
      const icon = String(values.icon || '').trim()
      const name = displayNameFromValues(values.name, values.url)
      const iconText = iconTextFromName(values.iconText || name)
      const resolvedIcon = /^https?:\/\//i.test(icon)
        ? await resolveFaviconIcon(values.url)
        : icon
      const finalIcon = resolvedIcon || iconText
      const useCustomIconBg = values.iconBgMode === 'custom'
      const finalIconBg = isImageIconSource(finalIcon) || !useCustomIconBg ? undefined : iconColor
      const payload = {
        ...appValues,
        name,
        icon: finalIcon,
        iconBg: finalIconBg,
        url: normalizeUrl(values.url),
        categoryId: targetCategoryId
      }

      if (editingApp) {
        await appGridService.update(editingApp.id, payload)
        message.success(t('addApp.updated', { defaultValue: 'App updated' }))
        onSuccess()
        onClose()
        return
      }

      await appGridService.add(payload as AddAppParams)
      message.success(t('addApp.success', { defaultValue: 'App added' }))
      onSuccess()

      if (closeAfterSave) {
        form.resetFields()
        onClose()
      } else {
        form.resetFields()
        form.setFieldsValue({ iconBgMode: 'theme' })
        setIconColor('#1890ff')
      }
    } catch (error) {
      console.error('保存失败:', error)
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    form.resetFields()
    onClose()
  }

  const listNode =
    filteredRecommendedApps.length === 0 ? (
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('addApp.noMatches', { defaultValue: 'No matching apps found' })} />
    ) : activeSidebar === 'widgets' ? (
      <AddAppModalWidgets
        apps={filteredRecommendedApps}
        activeCategory={activeCategory}
        categories={localizedCategoryItems}
        activeSubTab={activeSubTab}
        loading={saving}
        onChangeCategory={setActiveCategory}
        onChangeSubTab={setActiveSubTab}
        onAddApp={addRecommendedApp}
      />
    ) : (
      <AddAppModalNav
        apps={filteredRecommendedApps}
        activeCategory={activeCategory}
        categories={localizedCategoryItems}
        activeSubTab={activeSubTab}
        loading={saving}
        onChangeCategory={setActiveCategory}
        onChangeSubTab={setActiveSubTab}
        onAddApp={addRecommendedApp}
      />
    )

  return (
    <Modal
      title={editingApp ? t('addApp.edit', { defaultValue: 'Edit app' }) : t('addApp.title', { defaultValue: 'Add app' })}
      open={open}
      onCancel={handleCancel}
      rootClassName={styles.addAppModalRoot}
      centered
      width={1000}
      transitionName=''
      maskTransitionName={modalMaskTransitionName}
      maskStyle={modalMaskStyle}
      styles={{ body: { height: 'min(720px, calc(100vh - 160px))' } }}
      footer={null}
      destroyOnHidden
    >
      <div className={styles.addAppModal}>
        <AddAppModalSidebar active={activeSidebar} onChange={handleSidebarChange} />

        <div className={styles.addAppContent}>
          <div className={styles.addAppHeader}>
            <div>{editingApp ? t('addApp.editHint', { defaultValue: 'Update app details and category' }) : t('addApp.hint', { defaultValue: 'Choose a common website or switch to Custom icon' })}</div>
          </div>

          <div className={styles.addAppSearchRow}>
            <Input.Search
              placeholder={activeSidebar === 'custom' ? t('addApp.customNoSearch', { defaultValue: 'Search is not needed in custom mode' }) : t('addApp.search', { defaultValue: 'Search sites or apps' })}
              allowClear
              disabled={activeSidebar === 'custom'}
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
            <Select
              style={{ width: 160 }}
              value={targetCategoryId}
              options={categoryOptions.length ? categoryOptions : [{ value: 'home', label: `${t('addApp.addTo', { defaultValue: 'Add to' })}: ${t('addApp.home', { defaultValue: 'Home' })}` }]}
              onChange={setTargetCategoryId}
            />
          </div>

          {activeSidebar === 'custom' ? (
            <AddAppModalCustom
              form={form}
              iconColor={iconColor}
              loading={saving}
              autoFilling={autoFilling}
              onIconColorChange={setIconColor}
              onFetchIcon={handleFetchIcon}
              onSave={() => void saveCustomApp(true)}
              onSaveAndContinue={() => void saveCustomApp(false)}
            />
          ) : (
            listNode
          )}
        </div>
      </div>
    </Modal>
  )
}

export default AddAppModal
