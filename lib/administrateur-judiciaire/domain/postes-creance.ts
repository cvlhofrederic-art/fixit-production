import type { ReferenceJurisprudence } from '@/lib/administrateur-judiciaire/domain/fondements'

/**
 * Postes de créance d'un dossier de recouvrement (décision J3 du 08/10/2026). Fonctions pures, sans écran.
 *
 * Les deux voies coexistent : procédure accélérée au fond de l'art. 19-2 (provisions exigibles après mise en demeure
 * restée infructueuse) et action de droit commun. Le fondement n'est donc pas porté par le dossier mais par CHAQUE
 * poste de créance, pour un exercice donné. Le registre recouvrement.ts (figé par les tests oracle) n'est pas touché.
 *
 * J67, R40 (décision du 17/11/2026) : un échéancier amiable en cours ne bloque pas l'exigibilité des provisions
 * qui échoient ensuite (L. 1965 art. 14-1 et 19-2, lus sur Légifrance le 17/11/2026 ; voir contentieux.ts). Il ne couvre
 * que les sommes qu'il vise : elles ont un terme convenu et ne peuvent être exigées avant (C. civ. art. 1305-2), sauf
 * clause de déchéance de l'accord. Un poste qu'il couvre le dit (`echeancierAmiableEnCours`) ; dans une demande 19-2,
 * avertissementsProcedure ajoute un avertissement non bloquant, avec le rappel de J3 (un échéancier demandé ou signé
 * pendant les trente jours de la mise en demeure peut lui ôter son caractère infructueux : point non tranché). Le poste
 * n'est pas persisté : enregistrement : à brancher.
 *
 * J67, R98 (décision du 17/11/2026 ; reste « après la PR #741 », fait le 01/12/2026) : un poste peut porter le motif
 * qui l'exclut de la procédure de l'art. 19-2 (`horsArt19_2`, recopié du poste de dette :
 * imputation-encaissements.PosteDette). 🟢 D. 1967 art. 43, al. 2 (en vigueur depuis le 04/06/2004, relu sur Légifrance
 * le 01/12/2026) : pour les deux provisions appelées sur le budget précédent quand le budget n'est voté qu'en cours
 * d'exercice, « La procédure prévue à l'article 19-2 de la loi du 10 juillet 1965 ne s'applique pas à cette situation. »
 * Une mise en demeure de l'art. 19-2 qui vise un tel poste donne l'alerte « hors_art_19_2 » (controlerMiseEnDemeure19_2).
 * 🔵 Choix : une alerte, pas un refus à la création du poste (le fondement se corrige ensuite) ; à confirmer.
 */

export const FONDEMENTS_RECOUVREMENT = ['art_19_2', 'droit_commun'] as const
export type FondementRecouvrement = (typeof FONDEMENTS_RECOUVREMENT)[number]

export const LIBELLES_FONDEMENT_RECOUVREMENT: Record<FondementRecouvrement, string> = {
  art_19_2: 'Procédure accélérée au fond (L. 1965 art. 19-2)',
  droit_commun: 'Action de droit commun',
}

export interface PosteCreance {
  id: string
  /** Exercice comptable auquel la somme se rattache (libellé de l'exercice, ex. « 2025 »). */
  exercice: string
  /** Nature de la somme (ex. provision du budget prévisionnel, provision travaux, charges). */
  nature: string
  montantCentimes: number
  fondement: FondementRecouvrement
  /** Somme couverte par un échéancier amiable en cours (J67, R40) ; absent : non. */
  echeancierAmiableEnCours?: boolean
  /**
   * Motif qui exclut la somme de la procédure de l'art. 19-2 (J67, R98 : provision de D. 1967 art. 43, al. 2), recopié du
   * poste de dette ; absent : rien ne l'exclut.
   */
  horsArt19_2?: string
}

/**
 * Vérifie un poste de créance : exercice et nature renseignés, montant en centimes entiers > 0, fondement connu,
 * échéancier amiable à oui ou non s'il est renseigné, motif « hors art. 19-2 » non vide s'il est renseigné.
 */
export function creerPosteCreance(poste: PosteCreance): PosteCreance {
  if (!(FONDEMENTS_RECOUVREMENT as readonly string[]).includes(poste.fondement))
    throw new Error(`Fondement de recouvrement inconnu : « ${poste.fondement} ».`)
  if (!poste.exercice.trim()) throw new Error("Poste de créance sans exercice : l'exercice est obligatoire.")
  if (!poste.nature.trim()) throw new Error('Poste de créance sans nature : la nature est obligatoire.')
  if (!Number.isInteger(poste.montantCentimes) || poste.montantCentimes <= 0)
    throw new Error(`Montant invalide (${poste.montantCentimes}) : centimes entiers strictement positifs attendus.`)
  if (poste.echeancierAmiableEnCours !== undefined && typeof poste.echeancierAmiableEnCours !== 'boolean')
    throw new Error(`Échéancier amiable en cours invalide (${String(poste.echeancierAmiableEnCours)}) : oui ou non attendu.`)
  if (poste.horsArt19_2 !== undefined && (typeof poste.horsArt19_2 !== 'string' || !poste.horsArt19_2.trim()))
    throw new Error('Motif « hors art. 19-2 » vide : le motif est attendu, ou rien.')
  return { ...poste }
}

/** J67, R98 : source de l'alerte « hors_art_19_2 », selon que le motif cite ou non D. 1967 art. 43, al. 2. */
const sourceHorsArt19_2 = (motif: string): string => (motif.includes('D. 1967 art. 43, al. 2') ? 'D. 1967 art. 43, al. 2 ; J67, R98' : 'motif porté par le poste')

/** Jurisprudence appliquée au contrôle de la mise en demeure de l'art. 19-2. */
export const JURISPRUDENCE_MISE_EN_DEMEURE_19_2 = {
  unExerciceParMiseEnDemeure: {
    citation: 'Cass. 3e civ., 15 janv. 2026, n° 23-23.534, FS-B',
    portee: "Une mise en demeure par exercice pour agir selon l'art. 19-2.",
    verification: 'SOURCE_SECONDAIRE',
  },
  natureEtMontantParProvision: {
    citation: 'Cass. avis, 12 déc. 2024, n° 24-70.007 ; appliqué par Cass. 3e civ., 18 juin 2026, n° 24-19.950',
    portee:
      "La mise en demeure précise la nature et le montant de chaque provision réclamée, à peine d'irrecevabilité de la demande.",
    verification: 'SOURCE_SECONDAIRE',
  },
} as const satisfies Record<string, ReferenceJurisprudence>

/** Poste visé par une mise en demeure, avec ce que le courrier MENTIONNE effectivement (null = non mentionné). */
export interface PosteVise {
  posteId: string
  natureMentionnee: string | null
  montantMentionneCentimes: number | null
}

export interface AlerteMiseEnDemeure {
  code: 'plusieurs_exercices' | 'hors_art_19_2' | 'nature_ou_montant_manquant'
  /** Poste concerné ; absent pour une alerte qui porte sur la mise en demeure entière. */
  posteId?: string
  motif: string
  source: string
}

/**
 * Contrôle une mise en demeure au regard de l'art. 19-2 (J3). Seuls les postes de fondement 19-2 sont contrôlés :
 * - plusieurs exercices visés par une seule mise en demeure → alerte ;
 * - somme que la procédure de l'art. 19-2 ne vise pas (`horsArt19_2` ; J67, R98) → alerte, avec le motif ;
 * - nature ou montant d'une provision non mentionné → alerte (à peine d'irrecevabilité).
 * Lève une erreur si un poste visé est introuvable. Renvoie [] si la mise en demeure est conforme.
 */
export function controlerMiseEnDemeure19_2(
  miseEnDemeure: { postesVises: PosteVise[] },
  postes: PosteCreance[],
): AlerteMiseEnDemeure[] {
  const vises = miseEnDemeure.postesVises.map((vise) => {
    const poste = postes.find((candidat) => candidat.id === vise.posteId)
    if (!poste) throw new Error(`Poste de créance introuvable (id=${vise.posteId}).`)
    return { vise, poste }
  })
  const en19_2 = vises.filter(({ poste }) => poste.fondement === 'art_19_2')
  const alertes: AlerteMiseEnDemeure[] = []
  const exercices = [...new Set(en19_2.map(({ poste }) => poste.exercice))].sort((a, b) => a.localeCompare(b))
  if (exercices.length > 1)
    alertes.push({
      code: 'plusieurs_exercices',
      motif: `Une même mise en demeure vise plusieurs exercices (${exercices.join(', ')}) : une mise en demeure par exercice est requise pour l'art. 19-2.`,
      source: JURISPRUDENCE_MISE_EN_DEMEURE_19_2.unExerciceParMiseEnDemeure.citation,
    })
  for (const { poste } of en19_2)
    if (poste.horsArt19_2?.trim())
      alertes.push({
        code: 'hors_art_19_2',
        posteId: poste.id,
        motif: `« ${poste.nature} » (exercice ${poste.exercice}) est hors de la procédure de l'art. 19-2 : ${poste.horsArt19_2.trim()}. La retirer de la demande de l'art. 19-2 et la réclamer par l'action de droit commun.`,
        source: sourceHorsArt19_2(poste.horsArt19_2),
      })
  for (const { vise, poste } of en19_2)
    if (!vise.natureMentionnee?.trim() || vise.montantMentionneCentimes === null)
      alertes.push({
        code: 'nature_ou_montant_manquant',
        posteId: poste.id,
        motif: `La mise en demeure ne mentionne pas ${vise.natureMentionnee?.trim() ? 'le montant' : 'la nature'} de la provision « ${poste.nature} » (exercice ${poste.exercice}) : demande irrecevable en l'état.`,
        source: JURISPRUDENCE_MISE_EN_DEMEURE_19_2.natureEtMontantParProvision.citation,
      })
  return alertes
}

export interface AvertissementProcedure {
  code: 'autorite_chose_jugee' | 'pas_de_demande_reconventionnelle' | 'sommes_sous_echeancier_amiable'
  texte: string
  /** Postes visés (sommes sous échéancier amiable seulement, J67, R40). */
  postesIds?: string[]
}

/** Avertissements à afficher dès qu'un poste relève de l'art. 19-2 (décision J3 ; certitude : à confirmer). */
export const AVERTISSEMENTS_PROCEDURE_19_2: AvertissementProcedure[] = [
  {
    code: 'autorite_chose_jugee',
    texte:
      "Le rejet de la demande en procédure accélérée au fond a l'autorité de la chose jugée : la même créance ne pourra pas être présentée à nouveau.",
  },
  {
    code: 'pas_de_demande_reconventionnelle',
    texte: "Le juge de l'art. 19-2 ne connaît pas des demandes reconventionnelles.",
  },
]

/**
 * J67, R40 : sommes d'une demande 19-2 couvertes par un échéancier amiable en cours (terme convenu, C. civ. art. 1305-2),
 * avec le rappel de J3 sur la mise en demeure ; avertissement non bloquant ; null sans telle somme.
 */
function avertissementEcheancierAmiable(postes19_2: PosteCreance[]): AvertissementProcedure | null {
  const sousAccord = postes19_2.filter((poste) => poste.echeancierAmiableEnCours === true)
  if (sousAccord.length === 0) return null
  const sommes = sousAccord.map((poste) => `« ${poste.nature} » (exercice ${poste.exercice})`).join(', ')
  return {
    code: 'sommes_sous_echeancier_amiable',
    texte: `Sommes sous échéancier amiable en cours, ${sommes} : ces sommes ont un terme convenu : vérifier la clause de déchéance de l'accord avant de les réclamer (C. civ. art. 1305-2). Un échéancier demandé ou signé pendant les trente jours de la mise en demeure peut aussi lui ôter son caractère « infructueux » (L. 1965 art. 19-2 ; J3 : point non tranché).`,
    postesIds: sousAccord.map((poste) => poste.id),
  }
}

/** Avertissements de procédure applicables à un ensemble de postes. */
export function avertissementsProcedure(postes: PosteCreance[]): AvertissementProcedure[] {
  const postes19_2 = postes.filter((poste) => poste.fondement === 'art_19_2')
  if (postes19_2.length === 0) return []
  const echeancier = avertissementEcheancierAmiable(postes19_2)
  return echeancier === null ? AVERTISSEMENTS_PROCEDURE_19_2 : [...AVERTISSEMENTS_PROCEDURE_19_2, echeancier]
}
