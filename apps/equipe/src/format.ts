// Mise en forme des valeurs que rend /api/btp/pointage : la route envoie une date « AAAA-MM-JJ », des heures
// « HH:MM:SS » et une durée en heures décimales (lib/btp/pointage-regles.ts, heureLocale). Le salarié lit, comme
// sur le tableau de bord, « qui., 26/11 », « 07:58 » et « 7 h 30 ».
//
// Module pur : couvert par tests/mobile/app-equipe-erreurs.test.ts.
import { formatHeures } from '@/components/dashboard/btp/pointage/textes'
import type { Langue } from './textes'

const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/
const HEURE = /^(\d{2}):(\d{2})(?::\d{2})?$/

/** « 2026-11-26 » → « qui., 26/11 » (pt) ou « jeu. 26/11 » (fr). Une valeur inattendue est rendue telle quelle. */
export function dateLisible(date: string, langue: Langue): string {
  const m = DATE_ISO.exec(date)
  if (m === null) return date
  // Midi UTC : aucun fuseau ne fait changer le jour.
  const instant = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  if (Number.isNaN(instant.getTime())) return date
  return instant.toLocaleDateString(langue === 'pt' ? 'pt-PT' : 'fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  })
}

/** « 07:58:12 » → « 07:58 ». Une valeur inattendue est rendue telle quelle. */
export function heureCourte(heure: string): string {
  const m = HEURE.exec(heure)
  return m === null ? heure : `${m[1]}:${m[2]}`
}

/** 7.5 → « 7 h 30 », comme le tableau de bord (formatHeures). */
export function dureeLisible(heures: number): string {
  return Number.isFinite(heures) ? formatHeures(heures) : ''
}
