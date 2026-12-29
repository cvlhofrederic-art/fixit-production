// Shared constants, types, and helpers for marches views

import { CATEGORIES } from '@/lib/marches/categories'

export { CATEGORIES, DEPT_LABELS, FR_REGIONS, TIMELINE_OPTIONS } from '@/lib/marches/categories'

export function getCategoryLabel(id: string, isPt: boolean): string {
  const cat = CATEGORIES.find(c => c.id === id)
  if (!cat) return id
  return `${cat.emoji} ${isPt ? cat.label : cat.labelFr}`
}

export function getCategoryEmoji(id: string): string {
  return CATEGORIES.find(c => c.id === id)?.emoji || '📋'
}

export function daysRemaining(deadline: string): number {
  const now = new Date()
  const end = new Date(deadline)
  const diff = end.getTime() - now.getTime()
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)))
}

