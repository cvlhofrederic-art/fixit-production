/*
 * PROVISOIRE : attend la réponse du référent métier (qenc-04).
 * Décision du 17/12/2026 du responsable du projet : en attendant la réponse à la question posée le 16/12/2026, l'écran
 * des encaissements applique l'option A proposée, dans CETTE SEULE fonction, pour que l'aperçu et l'enregistrement
 * marchent dans le brouillon.
 * Option A (numérotation du cabinet dans Gestéam : un 512xx par compte bancaire, le suivant libre pour un second compte
 * de même nature, auxiliaire 00000, repère 0, journal B1, B2…). Le numéro d'un compte clôturé n'est jamais redonné ; le
 * journal d'un compte qui a déjà reçu un paiement est repris tel quel (figé après le premier paiement).
 *
 * CE QUI N'EST PAS DONNÉ PAR L'OPTION A, à trancher avant toute fusion :
 * - Le numéro de chaque nature n'a pas été relevé (qenc-04 : le référent métier le donne en réponse). 51200 pour le
 *   compte courant est un POINT DE DÉPART CHOISI EN CODANT, pas un numéro lu dans Gestéam : la cartographie ne montre
 *   51200 que comme début de la plage « Banques » (51200 à 51900, Caisse des dépôts comprise) et comme compte
 *   centralisateur du cabinet (segment 0000) ; les tests existants ne l'emploient que comme valeur fictive.
 * - Les autres natures sont refusées : rien ne dit quel numéro leur donner. Conséquence : dans le mode « Compte à la
 *   Caisse des dépôts », qui est la pratique du cabinet (J37), l'écran refuse aujourd'hui tout paiement. Appliquer la
 *   même règle « le suivant libre » à la Caisse des dépôts est un choix du responsable du projet, pas fait ici.
 * - Les codes de journal s'arrêtent à B9 : au-delà, la suite de Gestéam n'est pas connue, la fonction refuse.
 * - Le choix par défaut enc-05 A (numéro proposé puis CONFIRMÉ sur la fiche du compte bancaire, aucun paiement avant
 *   confirmation, modifiable jusqu'au premier paiement) N'EST PAS APPLIQUÉ dans le brouillon : la fiche du compte est
 *   dans « Banque & recouvrement », que cette PR ne touche pas (décision du 17/12/2026, point 5). De fait, le numéro
 *   proposé est figé par le premier paiement validé, sans confirmation à part (ce que l'étude nommait l'option B) :
 *   l'écran le dit avant de valider. À régler avant toute fusion.
 * - Le blocage du mode « compte centralisateur du cabinet » (enc-04 A) ne dépend PAS de cette fonction : il est écrit à
 *   part dans encaissements-vue.compteQuiRecoit et doit survivre à son remplacement.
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

/** B1 à B9 : la suite de Gestéam au-delà n'est pas connue, rien n'est inventé. */
function* codesDeJournal(): Generator<string> {
  for (let k = 1; k <= 9; k++) yield `B${k}`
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
    return { propose: false, motif: 'Plus aucun numéro de compte 512 ni code de journal libre (B1 à B9) pour un compte courant de ce syndicat. Encaissement impossible pour l’instant.' }
  return { propose: true, journal: { code, banqueId: compte.banqueId, compteEncaissement }, dejaUtilise: false }
}
