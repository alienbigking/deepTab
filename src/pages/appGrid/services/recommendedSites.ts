import { env } from '@/config/env'
import http from '@/utils/http'

const categories = [
  'efficiency',
  'ai',
  'dev',
  'study',
  'video',
  'social',
  'shopping',
  'design'
] as const
export type RecommendedSiteCategory = (typeof categories)[number]

export interface RecommendedApp {
  key: string
  name: string
  icon: string
  url: string
  desc: string
  category: RecommendedSiteCategory
  popularity: number
  updatedAt: string | number
  iconBg?: string
  widgetSpan?: 2 | 4
}

const isRecommendedApp = (site: unknown): site is RecommendedApp => {
  if (!site || typeof site !== 'object') return false
  const app = site as Partial<RecommendedApp>
  if (
    !app.key ||
    typeof app.name !== 'string' ||
    typeof app.desc !== 'string' ||
    typeof app.url !== 'string' ||
    typeof app.icon !== 'string' ||
    !categories.includes(app.category as RecommendedSiteCategory) ||
    !Number.isFinite(app.popularity)
  )
    return false
  try {
    return ['https:', 'http:'].includes(new URL(app.url).protocol)
  } catch {
    return false
  }
}

export const getRecommendedSites = async (language: string): Promise<RecommendedApp[] | null> => {
  try {
    const { data } = await http<{ configured: boolean; list: unknown[] }>(
      `${env.HOST_API_URL.replace(/\/$/, '')}/api/deepTab/recommended-sites`,
      { params: { language }, timeout: 5000 }
    )
    return data?.configured && Array.isArray(data.list) ? data.list.filter(isRecommendedApp) : null
  } catch {
    return null
  }
}
