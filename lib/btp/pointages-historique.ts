/**
 * Pointages d'une société vus par le gérant : heures d'une saisie à la main, notes du serveur, résumé de la semaine. Règles
 * pures, partagées par l'écran Pointage actuel et par celui du design final.
 */

import { cleDate } from '@/lib/agenda/dates'
import { NOTE_A_REGULARISER, NOTE_DEPART_APRES_COUPURE, NOTE_DOUBLON } from '@/lib/btp/pointage-regles'

/** Pointage tel que useBTPData le rend. */
export interface PointageLu {
  id: string
  employe: string
  chantier?: string
  date: string
  heureArrivee: string
  heureDepart?: string
  heuresTravaillees: number
  mode?: string
  notes?: string
}

/** Heures entre l'arrivée et le départ, pause déduite ; 0 si le départ est vide ou avant l'arrivée. */
export const calculerHeures = (arrivee: string, depart: string, pauseMinutes: number): number => {
  const [ah, am] = arrivee.split(':').map(Number)
  const [dh, dm] = depart.split(':').map(Number)
  return Math.max(0, ((dh * 60 + dm) - (ah * 60 + am) - pauseMinutes) / 60)
}

/** Lundi et dimanche de la semaine d'un jour (heure locale), au format AAAA-MM-JJ. */
export function semaineDe(jour: Date): { debut: string; fin: string } {
  const lundi = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate() - ((jour.getDay() + 6) % 7))
  const dimanche = new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 6)
  return { debut: cleDate(lundi), fin: cleDate(dimanche) }
}

/** Fonctions proposées à la saisie : [valeur enregistrée, libellé]. */
export const postesProposes = (isPt: boolean): ReadonlyArray<readonly [valeur: string, libelle: string]> => (isPt ? POSTES_PT : POSTES_FR)
// La valeur portugaise d'origine « Chefe de obra » reste enregistrée telle quelle, seul son libellé suit le glossaire
// (« Encarregado »).
const POSTES_PT = [
  ['Chefe de obra', 'Encarregado'], ['Pedreiro', 'Pedreiro'], ['Eletricista', 'Eletricista'], ['Canalizador', 'Canalizador'],
  ['Carpinteiro', 'Carpinteiro'], ['Pintor', 'Pintor'], ['Servente', 'Servente'],
] as const
const POSTES_FR = ['Chef de chantier', 'Maçon', 'Électricien', 'Plombier', 'Charpentier', 'Peintre', 'Manoeuvre'].map(p => [p, p] as const)

const echapperRegExp = (texte: string) => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NOTE_COUPURE_ENREGISTREE = new RegExp(`${echapperRegExp(NOTE_DEPART_APRES_COUPURE)} ; dernière présence vue sur le chantier à (\\d{2}:\\d{2}) : à vérifier\\.`, 'g')

/**
 * Notes posées en français par le serveur (lib/btp/pointage-regles.ts) : traduites en portugais à l'affichage seulement,
 * la valeur enregistrée ne change pas ; un texte libre saisi par le gérant reste tel quel.
 */
export function notesAffichees(notes: string, isPt: boolean): string {
  if (!isPt) return notes
  return notes
    .split(NOTE_A_REGULARISER).join('Saída não registada: a regularizar.')
    .split(NOTE_DOUBLON).join('Registo em duplicado: a verificar.')
    .replace(NOTE_COUPURE_ENREGISTREE, 'Saída registada manualmente após uma interrupção do acompanhamento GPS; última presença registada na obra às $1: a verificar.')
}

/**
 * Pointage refermé sans heures par le serveur (départ oublié, doublon) : à régulariser par le gérant. Départ pointé à la
 * main après une coupure du suivi GPS : à vérifier (la note donne la dernière présence vue sur le chantier).
 */
export function remarqueDuServeur(pointage: { notes?: string | null }): 'a_regulariser' | 'a_verifier' | null {
  const notes = pointage.notes ?? ''
  if (notes.includes(NOTE_A_REGULARISER) || notes.includes(NOTE_DOUBLON)) return 'a_regulariser'
  return notes.includes(NOTE_DEPART_APRES_COUPURE) ? 'a_verifier' : null
}

/** Pointage fait par le téléphone, et non saisi à la main ; sans méthode connue, il est manuel. */
export const estAutomatique = ({ mode }: Pick<PointageLu, 'mode'>): boolean => (mode ?? 'manuel') !== 'manuel'

export interface SemaineDUnEmploye {
  employe: string
  /** Heures par jour de la semaine (Date.getDay()). */
  parJour: Readonly<Record<number, number>>
  total: number
}

/** Heures de chacun, jour par jour, entre deux dates comprises. */
export function resumeParEmploye(pointages: readonly PointageLu[], { debut, fin }: { debut: string; fin: string }): SemaineDUnEmploye[] {
  const deLaSemaine = pointages.filter(p => p.date >= debut && p.date <= fin)
  return [...new Set(deLaSemaine.map(p => p.employe))].filter(Boolean).map(employe => {
    const parJour: Record<number, number> = {}
    let total = 0
    for (const p of deLaSemaine.filter(x => x.employe === employe)) {
      const jour = new Date(`${p.date}T12:00:00`).getDay()
      parJour[jour] = (parJour[jour] || 0) + (p.heuresTravaillees || 0)
      total += p.heuresTravaillees || 0
    }
    return { employe, parJour, total }
  })
}
