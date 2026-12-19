// Planning jour par jour d'une obra pour l'appli Vitfix Equipa (18/12/2026), tiré des étapes du Gantt
// (chantiers_btp.sous_taches, components/dashboard/btp/GanttSection.tsx) : « planning par jour avec étapes ».
//
// La colonne est un jsonb sans contrôle à l'écriture : chaque étape est relue champ par champ, et seul ce que l'équipe
// doit savoir part vers le téléphone (nom, jours, horaire, responsable, avancement) ; jamais le devis ni la ligne de
// devis d'où l'étape vient, ni sa couleur. Une étape terminée (100 %) n'est plus envoyée.
//
// Un jour du planning est un jour de travail de l'obra : celui de son calendrier (semaine de travail et fériés,
// lib/btp/calendrier-obra.ts, la règle des écrans Obras et Gantt), sauf si « Equipa por dia » l'a retouché : un samedi
// travaillé y a sa liste d'employés, un jour chômé une liste vide (lib/btp/equipe-par-jour.ts).
//
// Module pur côté serveur (route /api/btp/equipa/obra) : jours « AAAA-MM-JJ » calculés en UTC.

import { jourInscrit, jourSuivant, jourValide, lireEquipeParJour, type JourOuvre } from '@/lib/btp/equipe-par-jour'
import type { JourPlanning, TachePlanning } from '@/lib/btp/documents-obra'

/** Jours couverts par le planning de l'appli, aujourd'hui compris. */
export const HORIZON_PLANNING_JOURS = 31

/** Étapes lues au plus dans une obra (un Gantt réel en a quelques dizaines). */
const TACHES_MAX = 300

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/

// Caractères de contrôle et de mise en forme invisibles : retirés d'un texte saisi dans le Gantt.
const INVISIBLES = /[\p{Cc}\p{Cf}]/gu

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function texte(valeur: unknown, max: number): string {
  if (typeof valeur !== 'string') return ''
  return valeur.replace(INVISIBLES, '').replace(/\s+/g, ' ').trim().slice(0, max).trim()
}

/**
 * Étapes du Gantt de l'obra, relues et réduites (TachePlanning). Ignorées : une étape sans nom, sans jours valables
 * (ou qui finit avant de commencer), rangée sous une autre obra, ou terminée. Un horaire n'est gardé que complet et dans
 * l'ordre (début avant fin) ; sinon l'étape part sans horaire.
 */
export function tachesDuPlanning(sousTaches: unknown, chantierId: string): TachePlanning[] {
  if (!Array.isArray(sousTaches)) return []
  const taches: TachePlanning[] = []
  for (let index = 0; index < sousTaches.length && index < TACHES_MAX; index++) {
    const brute = sousTaches[index]
    if (!estObjet(brute)) continue
    const nom = texte(brute.nom, 200)
    const { debut, fin } = brute
    if (!nom || !jourValide(debut) || !jourValide(fin) || fin < debut) continue
    if (typeof brute.chantierId === 'string' && brute.chantierId !== '' && brute.chantierId !== chantierId) continue
    const avancementBrut = Number(brute.avancement)
    const avancement = Number.isFinite(avancementBrut) ? Math.min(100, Math.max(0, Math.round(avancementBrut))) : 0
    if (avancement >= 100) continue
    const { heureDebut, heureFin } = brute
    const horaire = typeof heureDebut === 'string' && typeof heureFin === 'string'
      && HEURE.test(heureDebut) && HEURE.test(heureFin) && heureDebut < heureFin
    const id = texte(brute.id, 64)
    taches.push({
      id: id || `etape-${index}`,
      nom,
      debut,
      fin,
      heureDebut: horaire ? heureDebut as string : null,
      heureFin: horaire ? heureFin as string : null,
      responsable: texte(brute.responsable, 80),
      avancement,
    })
  }
  return taches
}

/**
 * Le jour est-il travaillé sur l'obra ? Un jour retouché dans « Equipa por dia » l'est s'il a quelqu'un ; sinon, le
 * calendrier de l'obra décide (semaine de travail, fériés).
 */
export function jourTravailleObra(equipeParJour: unknown, ouvre: JourOuvre): (jour: string) => boolean {
  const parJour = lireEquipeParJour(equipeParJour)
  return jour => (jourInscrit(parJour, jour) ? parJour[jour].length > 0 : ouvre(jour))
}

const parHoraireEtNom = (a: TachePlanning, b: TachePlanning): number => {
  if (a.heureDebut !== b.heureDebut) {
    if (a.heureDebut === null) return 1
    if (b.heureDebut === null) return -1
    return a.heureDebut.localeCompare(b.heureDebut)
  }
  return a.nom.localeCompare(b.nom)
}

/**
 * Planning jour par jour, d'`aujourdhui` à `aujourdhui + horizonJours - 1` : les jours travaillés qui ont au moins une
 * étape, chacune rangée par heure de début (sans horaire en dernier), puis par nom. `aujourdhui` invalide : aucun jour.
 */
export function planningJourParJour(
  taches: readonly TachePlanning[],
  p: { aujourdhui: string; horizonJours?: number; estTravaille: (jour: string) => boolean },
): JourPlanning[] {
  if (!jourValide(p.aujourdhui) || taches.length === 0) return []
  const horizon = Math.max(1, Math.min(HORIZON_PLANNING_JOURS, Math.floor(p.horizonJours ?? HORIZON_PLANNING_JOURS)))
  const jours: JourPlanning[] = []
  let jour = p.aujourdhui
  for (let i = 0; i < horizon; i++, jour = jourSuivant(jour)) {
    if (!p.estTravaille(jour)) continue
    const duJour = taches.filter(t => t.debut <= jour && jour <= t.fin)
    if (duJour.length > 0) jours.push({ jour, taches: duJour.slice().sort(parHoraireEtNom) })
  }
  return jours
}
