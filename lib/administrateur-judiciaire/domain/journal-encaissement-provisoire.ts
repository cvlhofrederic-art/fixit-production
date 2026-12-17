/*
 * PROVISOIRE : attend la réponse du référent métier (qenc-04).
 * Décision du 17/12/2026 du responsable du projet : en attendant la réponse à la question posée le 16/12/2026, l'écran
 * des encaissements applique l'option A proposée, dans CETTE SEULE fonction, pour que l'aperçu et l'enregistrement
 * marchent dans le brouillon.
 * Option A (numérotation du cabinet dans Gestéam : un 512xx par compte bancaire, le suivant libre pour un second compte
 * de même nature, auxiliaire 00000, repère 0, journal B1, B2…). Le numéro d'un compte clôturé n'est jamais redonné ; le
 * journal d'un compte qui a déjà reçu un paiement est repris tel quel (figé après le premier paiement).
 * Le numéro de la nature courant (51200) vient seulement de la cartographie Gestéam (tranches 13, 25, 29) et des tests
 * existants ; les autres natures sont refusées en attendant la table du référent métier : rien n'est inventé au-delà de
 * l'option A.
 * Journaux déjà utilisés : lus sur les seuls encaissements (aucune autre table n'en porte aujourd'hui).
 * À remplacer en entier par la réponse ; ce n'est pas un avis comptable.
 */
import { NATURES_COMPTE_BANCAIRE, type NatureCompteBancaire } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import type { JournalEncaissement } from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'

export type JournalProvisoire =
  | { propose: true; journal: JournalEncaissement; dejaUtilise: boolean }
  | { propose: false; motif: string }

/** Premier élément de la suite qui n'est pas déjà pris ; null si tous le sont. */
function premierLibre(candidats: Iterable<string>, pris: ReadonlySet<string>): string | null {
  for (const candidat of candidats) if (!pris.has(candidat)) return candidat
  return null
}

function* numeros512(segment: string): Generator<string> {
  for (let nn = 0; nn < 100; nn++) yield `${segment}.512${String(nn).padStart(2, '0')}.00000.0`
}

function* codesDeJournal(): Generator<string> {
  for (let k = 1; k < 100; k++) yield `B${k}`
}

/**
 * Journal de banque (code, compte 512) proposé pour le compte bancaire qui reçoit un paiement, ou le refus, en clair.
 * `journauxEcrits` : le journal de chaque encaissement déjà écrit du syndicat, comptes clôturés compris.
 */
export function journalEncaissementProvisoire(
  compte: { banqueId: string; nature: NatureCompteBancaire },
  segment: string,
  journauxEcrits: readonly JournalEncaissement[],
): JournalProvisoire {
  const deja = journauxEcrits.find((j) => j.banqueId === compte.banqueId)
  if (deja) return { propose: true, journal: { ...deja }, dejaUtilise: true }
  if (compte.nature !== 'courant')
    return {
      propose: false,
      motif: `${NATURES_COMPTE_BANCAIRE[compte.nature].libelle} : numéro de compte 512 et code de journal pas encore arrêtés pour cette nature de compte. Encaissement impossible pour l’instant.`,
    }
  const compteEncaissement = premierLibre(numeros512(segment), new Set(journauxEcrits.map((j) => j.compteEncaissement)))
  const code = premierLibre(codesDeJournal(), new Set(journauxEcrits.map((j) => j.code)))
  if (compteEncaissement === null || code === null)
    return { propose: false, motif: 'Plus aucun numéro de compte 512 ni code de journal libre pour un compte courant de ce syndicat. Encaissement impossible pour l’instant.' }
  return { propose: true, journal: { code, banqueId: compte.banqueId, compteEncaissement }, dejaUtilise: false }
}
