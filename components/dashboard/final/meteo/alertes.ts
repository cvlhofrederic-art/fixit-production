import {
  CircleCheck, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, ThermometerSun, Wind, type LucideIcon,
} from 'lucide-react'
import type { TypeMotifAlerte } from '@/lib/btp/alerte-meteo'
import type { IconeDuTemps, JourMontre } from '@/lib/btp/meteo-obras'
import type { LieuDeMeteo } from '@/lib/btp/meteo-positions'
import type { RaisonDEchec } from '@/lib/btp/meteo-previsions'
import type { TonStatut } from '../commun/Etiquettes'
import { Flocon } from './flocon'

/** Un chantier ou un lieu de devis suivi, avec ce que la météo en sait. */
export interface Suivi {
  lieu: LieuDeMeteo & { numero?: string; alerteMeteo?: boolean }
  /** Absents : pas de prévisions à montrer. */
  jours?: JourMontre[]
  /** Pourquoi le dernier chargement n'a rien donné ; `à relire` : prévisions lues, mais aucun jour à venir. */
  raison?: RaisonDEchec | 'à relire'
  /** Instant où les prévisions montrées ont été lues. */
  lueA?: number
}

interface Repere { icone: LucideIcon; ton: TonStatut; fr: string; pt: string }

export const ALERTES: Readonly<Record<TypeMotifAlerte, Repere>> = {
  vent: { icone: Wind, ton: 'bad', fr: 'Vent fort', pt: 'Vento forte' },
  pluie: { icone: CloudRain, ton: 'warn', fr: 'Pluie', pt: 'Chuva' },
  gel: { icone: Flocon, ton: 'info', fr: 'Gel', pt: 'Gelo' },
  chaleur: { icone: ThermometerSun, ton: 'warn', fr: 'Chaleur', pt: 'Calor' },
}
export const AUCUNE_ALERTE: Repere = { icone: CircleCheck, ton: 'ok', fr: 'Aucune alerte', pt: 'Sem alertas' }

/** Le temps qu'il fera : l'icône, et le mot que lit un lecteur d'écran. */
export const TEMPS: Readonly<Record<IconeDuTemps, Omit<Repere, 'ton'>>> = {
  sun: { icone: Sun, fr: 'Soleil', pt: 'Sol' },
  'cloud-sun': { icone: CloudSun, fr: 'Éclaircies', pt: 'Céu pouco nublado' },
  cloud: { icone: Cloud, fr: 'Couvert', pt: 'Céu encoberto' },
  'cloud-fog': { icone: CloudFog, fr: 'Brouillard', pt: 'Nevoeiro' },
  'cloud-drizzle': { icone: CloudDrizzle, fr: 'Bruine', pt: 'Chuvisco' },
  'cloud-rain': { icone: CloudRain, fr: 'Pluie', pt: 'Chuva' },
  'cloud-snow': { icone: CloudSnow, fr: 'Neige', pt: 'Neve' },
  'cloud-lightning': { icone: CloudLightning, fr: 'Orage', pt: 'Trovoada' },
}

/** « 18:05 » ; un autre jour, « 24/12, 18:05 » : un écran resté ouvert la nuit ne passe pas pour à jour. */
export function heureDeLecture(instant: number, maintenant: Date): string {
  const lue = new Date(instant)
  const deux = (n: number) => String(n).padStart(2, '0')
  const heure = `${deux(lue.getHours())}:${deux(lue.getMinutes())}`
  return lue.toDateString() === maintenant.toDateString() ? heure : `${deux(lue.getDate())}/${deux(lue.getMonth() + 1)}, ${heure}`
}
