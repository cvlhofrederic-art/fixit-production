import { calculerMajoriteAG, MAJORITES_AG, type TypeMajorite, type VoteAssemblee } from '@/lib/administrateur-judiciaire/domain/majorites-ag'
import type { Bulletin, LignePresence } from '@/lib/administrateur-judiciaire/domain/votes-ag'

/**
 * Résolutions d'assemblée générale : majorité requise, premier et second vote, résultat, amendement, report (point 22
 * du bilan 2 ; cartographie Gestéam, tranche 31 : onglet Votes — Pour, Contre, Abstention, Défaillant ; Majorité par
 * résolution ; boutons Amendement et Reportée). Fonctions pures, sans écran ni table : la résolution stockée (table
 * Resolution de Dexie) attend l'accord de Frédéric.
 *
 * Le droit — 🟢 textes relus sur Légifrance le 29/10/2026 :
 * - pas de quorum en copropriété ; art. 24 : majorité des voix exprimées (abstentions exclues) ; art. 25 : majorité des
 *   voix de tous les copropriétaires ; art. 26 : majorité des membres représentant au moins les deux tiers des voix ;
 *   unanimité : toutes les voix (art. 26, dernier al.) ;
 * - art. 25-1, al. 1 : projet ayant recueilli au moins le tiers des voix de tous les copropriétaires → la même assemblée
 *   se prononce par un second vote immédiat à la majorité de l'art. 24 ; al. 2 (loi n° 2024-322) : sous le tiers, une
 *   nouvelle assemblée, si elle est convoquée dans un délai de trois mois sur un projet identique, peut statuer à la
 *   majorité de l'art. 24, SEULEMENT pour les travaux du f de l'art. 25 (économies d'énergie, réduction des gaz à effet de
 *   serre) ;
 * - art. 26-1 : projet approuvé par au moins la moitié des membres PRÉSENTS, REPRÉSENTÉS OU AYANT VOTÉ PAR
 *   CORRESPONDANCE, représentant au moins le tiers des voix de tous les copropriétaires → second vote immédiat à la
 *   majorité des voix de tous les copropriétaires (art. 25) ; D. 1967 art. 19-1 : pas d'art. 25-1 après ce second vote ;
 * - art. 17-1 A, al. 2 : sur une résolution amendée en cours d'assemblée, le votant par correspondance qui avait voté
 *   pour est assimilé à un défaillant ;
 * - D. 1967 art. 17 : le procès-verbal porte, sous chaque question, le résultat du vote, et les noms et voix des
 *   opposants, des abstentionnistes et des votants assimilés défaillants.
 *
 * 🔵 Déduit : un amendement reste dans la question inscrite et le projet notifié (D. 1967 art. 13 et 11 I 7°) — VitFix
 * n'en contrôle pas le contenu ; les votes « contre » et « abstention » par correspondance restent tels sur une
 * résolution amendée ; le votant par correspondance assimilé défaillant ne compte plus parmi les membres « ayant voté par
 * correspondance » de l'art. 26-1 pour cette résolution.
 * ⚪ Report d'une question : aucun texte ; seul le bouton « Reportée » a été vu dans Gestéam (tranche 31), son effet ne
 * l'a pas été ; le motif du report est un choix de VitFix.
 * Décision du 30/11/2026 (questions produit, F19) : la mise en concurrence est gérée : une résolution peut porter une
 * liste de candidatures (candidatures, facultatif), chacune avec son premier vote (voterCandidature, à la majorité de la
 * résolution), et le second vote de l'art. 25-1 ou de l'art. 26-1 est refusé tant que chaque candidature n'a pas eu son
 * premier vote (voterSecondVote ; D. 1967 art. 19, relu sur Légifrance le 02/12/2026 : quand l'assemblée est appelée à
 * approuver un contrat, un devis ou un marché mettant en concurrence plusieurs candidats, elle « ne peut procéder au
 * second vote prévu à ces articles qu'après avoir voté sur chacune des candidatures à la majorité applicable au premier
 * vote »). Le contenu d'un amendement n'est pas géré : texte libre, déjà porté par le procès-verbal. 🔵 Choix de
 * rédaction : la résolution garde un seul premier vote et un seul second vote ; la liste dit, candidature par
 * candidature, que le premier vote a eu lieu, avec son résultat ; le second vote propre à chaque candidature et le choix
 * entre plusieurs candidatures ne sont pas modélisés. La passerelle (art. 25-1 ou 26-1) reste celle de la résolution : le
 * second vote ne s'ouvre que par le premier vote de la résolution (voterResolution) ; le vote d'une candidature
 * (voterCandidature) ne l'ouvre pas, même si elle recueille seule le tiers des voix, et une résolution rejetée au premier
 * vote n'a pas de second vote. Passerelle appréciée candidature par candidature : question soumise au référent métier, à
 * traiter avec l'écran des votes.
 * majorites-ag.ts (calculateur affiché) : corrigé selon la décision du 30/11/2026 (questions produit, F20), avec l'écran
 * (#927) ; il suit la règle de ce module : sous le tiers, la nouvelle assemblée de l'art. 25-1 est réservée aux travaux
 * du f de l'art. 25 ; la moitié de l'art. 26-1 se compte sur les membres présents, représentés ou ayant voté par
 * correspondance. Sans la nature de la décision ni ce nombre de membres, il énonce la condition quand il ne peut pas
 * conclure ; décision du 02/12/2026 (#927 · 2, réponse A) : il peut les recevoir (case des travaux du f de l'art. 25,
 * nombre total de copropriétaires, membres présents, représentés ou ayant voté par correspondance) et conclut alors comme
 * ce module. Ce module applique le texte en vigueur.
 */

export const ETATS_RESOLUTION = ['a_voter', 'second_vote', 'adoptee', 'rejetee', 'reportee'] as const
export type EtatResolution = (typeof ETATS_RESOLUTION)[number]

export const LIBELLES_ETATS_RESOLUTION: Record<EtatResolution, string> = {
  a_voter: 'à voter',
  second_vote: 'second vote à tenir',
  adoptee: 'adoptée',
  rejetee: 'rejetée',
  reportee: 'reportée',
}

export interface SaisieResolution {
  id: string
  agId: string
  numero: number
  intitule: string
  /** Majorité requise (Gestéam : « Majorité : Art. … »). */
  majorite: TypeMajorite
  /** Travaux du f de l'art. 25 (économies d'énergie, gaz à effet de serre) : ouvre l'al. 2 de l'art. 25-1. */
  travauxArt25f?: boolean
  /**
   * Mise en concurrence (décision du 30/11/2026, questions produit, F19 ; D. 1967 art. 19) : candidatures entre
   * lesquelles l'assemblée choisit (contrat, devis, marché) ; au moins deux. Absent : résolution sans mise en concurrence.
   */
  candidatures?: readonly SaisieCandidature[]
}

/** Candidature d'une mise en concurrence : un identifiant et un libellé (nom de l'entreprise, référence du devis). */
export interface SaisieCandidature {
  id: string
  libelle: string
}

export interface CandidatureResolution extends SaisieCandidature {
  /** Premier vote sur cette candidature, à la majorité requise de la résolution (D. 1967 art. 19) ; null : pas encore tenu. */
  premierVote: VoteResolution | null
}

export interface VoteResolution {
  vote: VoteAssemblee
  majorite: TypeMajorite
  adopte: boolean
  detail: string
}

export type SuiteResolution =
  | { code: 'second_vote_immediat'; majorite: 'art24' | 'art25'; fondement: string }
  | { code: 'nouvelle_ag_trois_mois'; majorite: 'art24'; fondement: string }

export interface Resolution extends Omit<SaisieResolution, 'candidatures'> {
  /** F19 — candidatures de la mise en concurrence, chacune avec son premier vote ; absent : pas de mise en concurrence. */
  candidatures?: CandidatureResolution[]
  etat: EtatResolution
  amendee: boolean
  texteAmende: string | null
  premierVote: VoteResolution | null
  secondVote: VoteResolution | null
  /** Ce que le premier vote ouvre : second vote immédiat, ou nouvelle assemblée (art. 25-1, al. 2). */
  suite: SuiteResolution | null
  motifReport: string | null
}

/** F19 — candidatures d'une mise en concurrence : au moins deux, identifiants uniques, libellés non vides. */
function creerCandidatures(numero: number, candidatures: readonly SaisieCandidature[]): CandidatureResolution[] {
  const prefixe = `Résolution ${numero} : mise en concurrence`
  if (!Array.isArray(candidatures) || candidatures.length < 2)
    throw new Error(`${prefixe} : au moins deux candidatures attendues, ou aucune liste (D. 1967 art. 19 : plusieurs candidats).`)
  const vues = new Set<string>()
  return candidatures.map((candidature) => {
    const id = typeof candidature.id === 'string' ? candidature.id.trim() : ''
    if (!id) throw new Error(`${prefixe} : identifiant de candidature attendu.`)
    if (vues.has(id)) throw new Error(`${prefixe} : candidature « ${id} » en double.`)
    vues.add(id)
    const libelle = typeof candidature.libelle === 'string' ? candidature.libelle.replace(/\s+/g, ' ').trim() : ''
    if (!libelle) throw new Error(`${prefixe} : libellé de la candidature « ${id} » attendu.`)
    return { id, libelle, premierVote: null }
  })
}

export function creerResolution(saisie: SaisieResolution): Resolution {
  if (!Number.isInteger(saisie.numero) || saisie.numero < 1)
    throw new Error(`Numéro de résolution invalide (${saisie.numero}) : entier ≥ 1 attendu.`)
  if (!saisie.intitule.trim()) throw new Error('Intitulé de résolution attendu.')
  if (!Object.hasOwn(MAJORITES_AG, saisie.majorite)) throw new Error(`Majorité inconnue : « ${saisie.majorite} ».`)
  const { candidatures, ...reste } = saisie
  return {
    ...reste,
    ...(candidatures === undefined ? {} : { candidatures: creerCandidatures(saisie.numero, candidatures) }),
    intitule: saisie.intitule.replace(/\s+/g, ' ').trim(),
    etat: 'a_voter',
    amendee: false,
    texteAmende: null,
    premierVote: null,
    secondVote: null,
    suite: null,
    motifReport: null,
  }
}

const voterA = (vote: VoteAssemblee, majorite: TypeMajorite): VoteResolution => {
  const resultat = calculerMajoriteAG(vote, majorite)
  return { vote, majorite, adopte: resultat.adopte, detail: resultat.detail }
}

/**
 * Membres présents, représentés, en visioconférence ou ayant voté par correspondance (base de la moitié du 26-1), moins
 * les comptes `exclus` (votants par correspondance assimilés défaillants sur une résolution amendée).
 */
export function membresVotants(feuille: LignePresence[], exclus: readonly string[] = []): number {
  return feuille.filter((l) => l.etat !== 'absent' && !exclus.includes(l.compteId)).length
}

/** Ce qu'ouvre un premier vote manqué (art. 25-1, 26-1), ou null. */
function suiteDuPremierVote(resolution: Resolution, vote: VoteAssemblee, votants: number | undefined): SuiteResolution | null {
  const tiers = vote.pour * 3 >= vote.voixTotales
  if (resolution.majorite === 'art25') {
    if (tiers) return { code: 'second_vote_immediat', majorite: 'art24', fondement: 'L. 1965 art. 25-1, al. 1' }
    return resolution.travauxArt25f ? { code: 'nouvelle_ag_trois_mois', majorite: 'art24', fondement: 'L. 1965 art. 25-1, al. 2' } : null
  }
  if (resolution.majorite === 'art26' && tiers) {
    const pour = vote.membresPour ?? 0
    // Les votants font partie des membres : la moitié atteinte sur tous les membres l'est aussi sur les votants.
    if (pour * 2 >= vote.membresTotaux) return { code: 'second_vote_immediat', majorite: 'art25', fondement: 'L. 1965 art. 26-1' }
    if (votants === undefined)
      throw new Error(
        `Résolution ${resolution.numero} : nombre de membres présents, représentés ou ayant voté par correspondance requis pour l'art. 26-1 (tiers des voix atteint).`,
      )
    return pour * 2 >= votants ? { code: 'second_vote_immediat', majorite: 'art25', fondement: 'L. 1965 art. 26-1' } : null
  }
  return null
}

const exigerEtat = (resolution: Resolution, action: string): void => {
  if (resolution.etat !== 'a_voter')
    throw new Error(`Résolution ${resolution.numero} : ${action} impossible, elle est ${LIBELLES_ETATS_RESOLUTION[resolution.etat]} (seule une résolution à voter le permet).`)
}

/**
 * Premier vote : adoptée à la majorité requise ; sinon second vote immédiat (art. 25-1, 26-1) ou rejet, avec, pour les
 * travaux de l'art. 25 f sous le tiers, la nouvelle assemblée de l'art. 25-1 al. 2. `membresVotants` : base de la moitié
 * du 26-1, exigée quand le tiers des voix est atteint sans la moitié de tous les membres. Renvoie une copie.
 */
export function voterResolution(resolution: Resolution, vote: VoteAssemblee, options: { membresVotants?: number } = {}): Resolution {
  exigerEtat(resolution, 'le vote')
  const votants = options.membresVotants
  if (votants !== undefined && (!Number.isInteger(votants) || votants < (vote.membresPour ?? 0) || votants > vote.membresTotaux))
    throw new Error(
      `Résolution ${resolution.numero} : nombre de membres votants invalide (${votants}) : entier entre les membres pour (${vote.membresPour ?? 0}) et les membres du syndicat (${vote.membresTotaux}).`,
    )
  const premierVote = voterA(vote, resolution.majorite)
  if (premierVote.adopte) return { ...resolution, etat: 'adoptee', premierVote, suite: null }
  const suite = suiteDuPremierVote(resolution, vote, votants)
  return { ...resolution, etat: suite?.code === 'second_vote_immediat' ? 'second_vote' : 'rejetee', premierVote, suite }
}

/**
 * Décision du 30/11/2026 (questions produit, F19) — premier vote sur une candidature d'une résolution mise en
 * concurrence, à la majorité requise de la résolution (D. 1967 art. 19 : « à la majorité applicable au premier vote »).
 * Possible tant que la résolution est à voter ou attend son second vote ; une seule fois par candidature. Il ne change
 * pas l'état de la résolution : il lève, candidature par candidature, le refus du second vote. Renvoie une copie.
 */
export function voterCandidature(resolution: Resolution, candidatureId: string, vote: VoteAssemblee): Resolution {
  const prefixe = `Résolution ${resolution.numero}`
  const candidatures = resolution.candidatures ?? []
  if (candidatures.length === 0) throw new Error(`${prefixe} : elle ne porte aucune candidature (pas de mise en concurrence).`)
  if (resolution.etat !== 'a_voter' && resolution.etat !== 'second_vote')
    throw new Error(`${prefixe} : vote sur une candidature impossible, elle est ${LIBELLES_ETATS_RESOLUTION[resolution.etat]}.`)
  const candidature = candidatures.find((c) => c.id === candidatureId)
  if (candidature === undefined) throw new Error(`${prefixe} : candidature « ${candidatureId} » inconnue.`)
  if (candidature.premierVote !== null) throw new Error(`${prefixe} : la candidature « ${candidature.libelle} » a déjà eu son premier vote.`)
  const premierVote = voterA(vote, resolution.majorite)
  return { ...resolution, candidatures: candidatures.map((c) => (c === candidature ? { ...c, premierVote } : c)) }
}

/** F19 — refus du second vote tant qu'une candidature n'a pas eu son premier vote (D. 1967 art. 19). */
function exigerPremierVoteDeChaqueCandidature(resolution: Resolution): void {
  const sansVote = (resolution.candidatures ?? []).filter((c) => c.premierVote === null).map((c) => `« ${c.libelle} »`)
  if (sansVote.length === 0) return
  const lesquelles =
    sansVote.length > 1 ? `les candidatures ${sansVote.join(', ')} n'ont pas eu leur premier vote` : `la candidature ${sansVote[0]} n'a pas eu son premier vote`
  throw new Error(
    `Résolution ${resolution.numero} : second vote refusé, mise en concurrence : ${lesquelles} ; l'assemblée ne procède au second vote qu'après avoir voté sur chacune des candidatures, à la majorité applicable au premier vote (D. 1967 art. 19).`,
  )
}

/**
 * Second vote immédiat, à la majorité qu'ouvre le premier vote ; adoptée ou rejetée, sans autre passerelle. Résolution
 * mise en concurrence (F19) : refusé tant que chaque candidature n'a pas eu son premier vote (D. 1967 art. 19).
 */
export function voterSecondVote(resolution: Resolution, vote: VoteAssemblee): Resolution {
  if (resolution.etat !== 'second_vote' || resolution.suite?.code !== 'second_vote_immediat')
    throw new Error(
      `Résolution ${resolution.numero} : aucun second vote à tenir (elle est ${LIBELLES_ETATS_RESOLUTION[resolution.etat]}).`,
    )
  exigerPremierVoteDeChaqueCandidature(resolution)
  const secondVote = voterA(vote, resolution.suite.majorite)
  return { ...resolution, etat: secondVote.adopte ? 'adoptee' : 'rejetee', secondVote, suite: null }
}

/** Amendement en séance, avant le vote ; le texte amendé est conservé. Renvoie une copie. */
export function amenderResolution(resolution: Resolution, texteAmende: string): Resolution {
  exigerEtat(resolution, "l'amendement")
  if (!texteAmende.trim()) throw new Error(`Résolution ${resolution.numero} : texte amendé attendu.`)
  return { ...resolution, amendee: true, texteAmende: texteAmende.trim() }
}

/**
 * Bulletins d'une résolution amendée : le « pour » d'un votant par correspondance est retiré (assimilé défaillant, art.
 * 17-1 A al. 2), les autres bulletins restent. Renvoie les bulletins (entrée de votes-ag.depouiller) et les comptes
 * assimilés défaillants (à exclure de membresVotants et à nommer au PV, D. 1967 art. 17).
 */
export function bulletinsApresAmendement(
  feuille: LignePresence[],
  bulletins: Record<string, Bulletin>,
): { bulletins: Record<string, Bulletin>; defaillantsAssimiles: string[] } {
  const parCorrespondance = new Set(feuille.filter((l) => l.etat === 'correspondance').map((l) => l.compteId))
  const defaillantsAssimiles = Object.entries(bulletins)
    .filter(([compteId, b]) => b === 'pour' && parCorrespondance.has(compteId))
    .map(([compteId]) => compteId)
  return {
    bulletins: Object.fromEntries(Object.entries(bulletins).filter(([compteId]) => !defaillantsAssimiles.includes(compteId))),
    defaillantsAssimiles,
  }
}

/** Report de la question (⚪ aucun texte), avec son motif. Renvoie une copie. */
export function reporterResolution(resolution: Resolution, motif: string): Resolution {
  exigerEtat(resolution, 'le report')
  return { ...resolution, etat: 'reportee', motifReport: motif.trim() || null }
}
