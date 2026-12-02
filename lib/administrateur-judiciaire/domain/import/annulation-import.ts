import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  examinerAnnulation,
  type ConstatAnnulation,
  type EntreeConstatAnnulation,
  type ExamenAnnulation,
} from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import type { ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { refusArretesIllisibles } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'

/**
 * « Annuler tout l'import » (décision du 02/12/2026, point 913 · 4, choix A) : tous les relevés en place d'un même
 * fichier (même `importId`), en une fois, avec un seul motif. Un fichier CFONB 120 porte souvent un relevé par jour.
 * Fonctions pures ; l'écriture est dans db/annulation-releve.ts.
 * - Aucune règle nouvelle : chaque relevé est examiné comme s'il était annulé seul (examinerAnnulation), et ses écritures
 *   contraires sont celles de l'annulation d'un relevé. Les relevés déjà annulés ne sont pas reçus.
 * - Tout ou rien : un seul relevé refusé, et rien n'est annulé. Le message dit quel relevé bloque, avec le texte de son
 *   refus, et combien d'autres sont refusés.
 * - Quel refus dire quand il y en a plusieurs : d'abord un refus que la déclôture ne lève pas (sinon l'écran ferait
 *   abandonner un arrêté, sans retour, pour un import qui resterait refusé : même ordre que pour un relevé seul) ; à
 *   défaut, celui du relevé qui demande de déclôturer le plus d'arrêtés (les autres n'en demandent pas davantage).
 * - Deux relevés au moins : pour un seul, « Annuler ce relevé » suffit.
 * - Un relevé repris en partie n'est signalé que s'il reste en place : ceux de l'import sont annulés ensemble.
 */

/** Relevé de l'import et son constat, celui de son annulation seule. */
export interface ConstatDuReleve {
  releve: ReleveImporte
  constat: ConstatAnnulation
}

/** Constat sur tout l'import : les nombres de lignes et d'écritures sont des totaux, `refus` vaut pour l'import entier. */
export interface ConstatAnnulationImport extends ConstatAnnulation {
  /** Relevés qui seraient annulés, dans l'ordre reçu. */
  releves: readonly ConstatDuReleve[]
}

const RELEVES_MIN = 2

type ExamenDuReleve = ExamenAnnulation & { releve: ReleveImporte }

type NombreDuConstat = 'lignes' | 'lignesDansLeSolde' | 'aVentiler' | 'lignesArreteEnCours'

const somme = (constats: readonly ConstatAnnulation[], nombre: NombreDuConstat): number =>
  constats.reduce((total, constat) => total + constat[nombre], 0)

/** Constat avant l'annulation de tout l'import (voir l'en-tête) : une entrée par relevé en place. */
export function constaterAnnulationImport(entrees: readonly EntreeConstatAnnulation[]): ConstatAnnulationImport {
  const ids = new Set(entrees.map(({ releve }) => releve.id)),
    examens = entrees.map((entree): ExamenDuReleve => ({
      releve: entree.releve,
      ...examinerAnnulation({ ...entree, autresReleves: entree.autresReleves.filter((autre) => !ids.has(autre.id)) }),
    })),
    constats = examens.map(({ constat }) => constat)
  return {
    releves: examens.map(({ releve, constat }) => ({ releve, constat })),
    lignes: somme(constats, 'lignes'),
    lignesDansLeSolde: somme(constats, 'lignesDansLeSolde'),
    aVentiler: somme(constats, 'aVentiler'),
    refus: refusDeLImport(entrees, examens),
    arreteEnCours: constats.find(({ arreteEnCours }) => arreteEnCours !== null)?.arreteEnCours ?? null,
    lignesArreteEnCours: somme(constats, 'lignesArreteEnCours'),
    repriseEnPartie: constats.some(({ repriseEnPartie }) => repriseEnPartie),
  }
}

const RIEN_NEST_ANNULE = 'Aucun relevé de cet import n’est annulé'

function refusDeLImport(entrees: readonly EntreeConstatAnnulation[], examens: readonly ExamenDuReleve[]): string | null {
  if (examens.length === 0) return 'Tous les relevés de cet import sont déjà annulés.'
  if (examens.length < RELEVES_MIN) return 'Il ne reste qu’un relevé à annuler dans cet import : utiliser « Annuler ce relevé ».'
  // Arrêté illisible : c'est le compte qui bloque, pas un relevé.
  const illisible = refusArretesIllisibles(Math.max(...entrees.map(({ illisibles }) => illisibles)))
  if (illisible) return `${RIEN_NEST_ANNULE}. ${illisible}`
  const refuses = examens.filter(({ constat }) => constat.refus !== null)
  if (refuses.length === 0) return null
  const { releve, constat } = refusADire(refuses)
  return (
    `${RIEN_NEST_ANNULE}, à cause du relevé du ${dateIsoVersFr(releve.dateOuverture)} au ${dateIsoVersFr(releve.dateCloture)}. ` +
    `${constat.refus}${autresRefuses(refuses.length - 1)}`
  )
}

/** Refus à dire parmi ceux des relevés, au moins un (ordre : voir l'en-tête). */
function refusADire(refuses: readonly ExamenDuReleve[]): ExamenDuReleve {
  const sansIssue = refuses.find(({ arretesADecloturer }) => arretesADecloturer === 0)
  return sansIssue ?? refuses.reduce((retenu, candidat) => (candidat.arretesADecloturer > retenu.arretesADecloturer ? candidat : retenu))
}

function autresRefuses(nombre: number): string {
  if (nombre === 0) return ''
  return nombre > 1 ? ` ${nombre} autres relevés de cet import sont refusés aussi.` : ' 1 autre relevé de cet import est refusé aussi.'
}
