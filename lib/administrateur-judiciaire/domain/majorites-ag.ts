/**
 * Calcul des majorités d'assemblée générale (L. 1965 art. 24, 25, 25-1, 26, 26-1 et unanimité).
 * Les textes « detail » sont ceux de la maquette, au caractère près, sauf ceux des passerelles des art. 25-1 et 26-1 et
 * celui de l'art. 26 quand le nombre total de membres manque (voir plus bas).
 * Typographie : espace ordinaire avant « : », comme dans la maquette ; les textes ajoutés depuis la reprennent, pour
 * qu'une même ligne ne mêle pas deux typographies.
 *
 * Décision du 30/11/2026 (questions produit, F20) : le calculateur affiché à l'écran suit la règle du module des
 * résolutions (resolutions-ag.ts, suite du premier vote), qui applique le texte ; les textes de la maquette et les cas
 * de l'oracle de ces deux passerelles sont corrigés. Textes relus sur Légifrance le 02/12/2026 :
 * - L. 1965 art. 25-1 (loi n° 2024-322, en vigueur depuis le 11/04/2024) : al. 1, projet ayant recueilli au moins le
 *   tiers des voix de tous les copropriétaires, second vote immédiat à la majorité de l'art. 24 ; al. 2, sous le tiers,
 *   une nouvelle assemblée convoquée dans les trois mois sur un projet identique peut statuer à la majorité de l'art. 24,
 *   pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre). La
 *   maquette l'annonçait pour toute décision.
 * - L. 1965 art. 26-1 (ordonnance n° 2019-1101, en vigueur depuis le 01/06/2020) : approbation d'au moins la moitié des
 *   membres présents, représentés ou ayant voté par correspondance, représentant au moins le tiers des voix de tous les
 *   copropriétaires, second vote immédiat à la majorité de l'art. 25. La maquette comptait la moitié sur tous les
 *   membres.
 * - D. 1967 art. 19 (second vote après un vote sur chaque candidature mise en concurrence) : relu, non modélisé ici.
 * - D. 1967 art. 19-1 (pas d'art. 25-1 après le second vote de l'art. 26-1) : relu. Le calcul de l'art. 25 ne sait pas
 *   qu'un vote est le second vote de l'art. 26-1 ; les textes de la passerelle de l'art. 26-1 qui l'annoncent le rappellent
 *   donc (« sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1) » ; contrôle juridique de la branche de la
 *   décision du 02/12/2026, #927 · 2). Sans ce rappel, le second vote calculé en art. 25 affichait, au-dessus du tiers,
 *   un second vote de l'art. 25-1 que l'art. 19-1 exclut.
 *
 * Décision du 02/12/2026 (page « Décisions du 30/11 », point #927 · 2, réponse A) : le calculateur reçoit, en plus du
 * vote, trois données facultatives (DonneesDuVote, et le nombre total dans membresTotaux) ; avec elles, il conclut ; sans
 * elles, comportement de la décision F20, décrit plus bas, sauf le résultat de l'art. 26 (dernier paragraphe). Règles
 * reprises des articles ci-dessus, rien d'autre :
 * - case « travaux du f de l'art. 25 » (travauxArt25f ; L. 1965 art. 25-1, al. 2) : sous le tiers des voix, cochée, la
 *   nouvelle assemblée à la majorité de l'art. 24 est annoncée ouverte (pas de second vote immédiat : `possible` faux) ;
 *   non cochée, le texte énonce la condition, comme avant. Elle ne change rien au-dessus du tiers ni hors de l'art. 25 ;
 * - nombre total de copropriétaires, membres du syndicat (membresTotaux, membresEnregistres faux) : base de la majorité
 *   en nombre de l'art. 26 (L. 1965 art. 26, al. 1 : majorité des membres du syndicat) et de la moitié de tous les
 *   membres (art. 26-1, voir plus bas) ;
 * - nombre de membres présents, représentés ou ayant voté par correspondance (membresVotants ; L. 1965 art. 26-1) :
 *   base de la moitié de l'art. 26-1 ; connu, `possible` est vrai si les copropriétaires pour (au moins un) en sont au
 *   moins la moitié et ont au moins le tiers des voix de tous les copropriétaires, faux sinon (« Conditions de l'art.
 *   26-1 non réunies. »), sans « à vérifier » ; il ne change pas le résultat du premier vote. Pris en compte s'il est
 *   entier, au moins égal aux copropriétaires pour et au plus égal au total connu (bornes de voterResolution) ; sinon
 *   ignoré. membresSaisisCoherents contrôle ces nombres à la saisie : l'écran ignore le total et les présents
 *   incohérents.
 *
 * Sans ces données (champs vides à l'écran), comportement de la décision F20 : le calculateur ne connaît ni la nature de
 * la décision ni le nombre de membres présents, représentés ou ayant voté par correspondance. Il n'affirme donc rien
 * qu'il ne puisse établir :
 * - art. 25-1, sous le tiers : `possible` faux, et le texte énonce la condition de l'al. 2 (travaux du f de l'art. 25) ;
 * - art. 26-1, tiers des voix atteint : `possible` vrai seulement si les copropriétaires pour sont au moins la moitié
 *   de TOUS les membres (nombre connu, non nul), car ils le sont alors de tout sous-ensemble de votants ; sinon, avec au
 *   moins un copropriétaire pour, `possible` faux et le texte énonce la condition, à vérifier sur la feuille de présence
 *   (le module des résolutions exige ce nombre dans le même cas) ; aucun copropriétaire pour, ou tiers non atteint :
 *   conditions non réunies. L'écran ne connaît que les fiches des copropriétaires enregistrés (membresEnregistres), et
 *   le syndicat peut compter plus ou moins de membres que de fiches (décision du 08/12/2026, plus bas) : la moitié de
 *   tous les membres n'y est alors jamais tenue pour acquise.
 * Résultat du vote, majorité en nombre de l'art. 26 (L. 1965 art. 26, al. 1 : « majorité des membres du syndicat ») :
 * comptée sur membresTotaux quand c'est le nombre des membres du syndicat (total saisi à l'écran). Copropriétaires
 * enregistrés seulement (membresEnregistres, total non saisi) : la décision du 02/12/2026 gardait ici le calcul de la
 * maquette, où « Adoptée » pouvait être faux sur une liste incomplète. Le contrôle juridique de la branche le juge non
 * conforme à l'art. 26, al. 1 ; la règle la plus prudente est retenue, et soumise au référent métier.
 * Décision du 08/12/2026 (vérification de droit) : une fiche ne vaut pas un membre. La liste compte une fiche par
 * personne et par lot, sans regroupement : une personne qui a plusieurs lots, ou les membres d'une indivision, ont
 * plusieurs fiches, et le syndicat peut compter plus ou moins de membres que de fiches. Le nombre de fiches ne dit donc
 * rien de la majorité en nombre, et le texte ne l'affiche plus comme un nombre de membres (« sur N »). Sans le total,
 * deux tiers des voix atteints : « À vérifier » (aVerifier vrai, `adopte` faux), avec au moins un copropriétaire pour,
 * qu'ils aient ou non la majorité des fiches ; le texte énonce la condition (majorité atteinte si le syndicat compte au
 * plus ⌈2 × copropriétaires pour⌉ − 1 membres) et il n'y a pas de passerelle, l'art. 26-1 supposant le rejet. Sous les
 * deux tiers des voix, ou sans aucun copropriétaire pour : rejet sûr, passerelle comme avant. Avec le nombre total, le
 * calculateur conclut, comme le module des résolutions.
 *
 * Voix (tantièmes) des textes « detail » avec le séparateur des milliers des montants : « Pour 5 200 sur 10 000 voix »
 * (réponses du référent métier du 09/12/2026, #990 · c4).
 */

import { formatNombre } from '@/lib/administrateur-judiciaire/domain/format'

export type TypeMajorite = 'art24' | 'art25' | 'art26' | 'unanimite'

/** Résultat d'un vote : voix en tantièmes, membres en nombre de copropriétaires. */
export interface VoteAssemblee {
  voixTotales: number
  membresTotaux: number
  /**
   * Vrai : membresTotaux est le nombre de fiches de copropriétaires enregistrés, pas celui des membres du syndicat (une
   * fiche ne vaut pas un membre : décision du 08/12/2026) ; faux par défaut.
   */
  membresEnregistres?: boolean
  pour: number
  contre: number
  abstention: number
  /** Nombre de copropriétaires ayant voté pour (double majorité de l'art. 26). */
  membresPour?: number | null
}

/**
 * Données du vote que le calculateur demande en plus (décision du 02/12/2026, #927 · 2, réponse A). Facultatives :
 * absentes, le calcul est celui de la décision F20 (sauf le résultat de l'art. 26 sans nombre total : voir l'en-tête). Le
 * nombre total de copropriétaires passe par VoteAssemblee.membresTotaux (membresEnregistres faux).
 */
export interface DonneesDuVote {
  /** Travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre) : L. 1965 art. 25-1, al. 2. */
  travauxArt25f?: boolean
  /**
   * Membres présents, représentés ou ayant voté par correspondance, base de la moitié de l'art. 26-1 ; absent ou null :
   * inconnu. Ignoré s'il n'est pas entier, s'il est inférieur aux copropriétaires pour ou supérieur au total connu.
   */
  membresVotants?: number | null
}

export interface PasserelleMajorite {
  article: 'art25-1' | 'art26-1'
  /** Vrai : second vote immédiat ouvert (art. 25-1, al. 1 ; art. 26-1). */
  possible: boolean
  detail: string
}

export interface ResultatMajorite {
  majorite: TypeMajorite
  adopte: boolean
  /**
   * Art. 26 seulement, vrai ou absent : résultat non établi, faute du nombre total de membres du syndicat (copropriétaires
   * enregistrés seulement, au moins un copropriétaire pour et deux tiers des voix atteints) ; `adopte` est alors faux,
   * `detail` énonce la condition et il n'y a pas de passerelle. L. 1965 art. 26, al. 1 ; contrôle juridique de la branche
   * de la décision du 02/12/2026 (#927 · 2) ; décision du 08/12/2026 (vérification de droit : une fiche ne vaut pas un
   * membre).
   */
  aVerifier?: true
  seuil: number
  voixExprimees: number
  detail: string
  passerelle?: PasserelleMajorite
}

/** Pourcentage à une décimale, point décimal et espace ordinaire avant « % » (pas de format français) ; « · » si base nulle. */
export const formaterPourcentageVoix = (voix: number, base: number): string =>
  base > 0 ? `${((voix / base) * 100).toFixed(1)} %` : '·'

/**
 * Nombre de membres présents, représentés ou ayant voté par correspondance retenu pour l'art. 26-1, ou null : entier, au
 * moins égal aux copropriétaires pour (et à 0), au plus égal au total s'il est connu (mêmes bornes que voterResolution).
 */
function votantsRetenus(vote: VoteAssemblee, membresPour: number, votants: number | null | undefined): number | null {
  if (votants === null || votants === undefined || !Number.isInteger(votants) || votants < Math.max(membresPour, 0)) return null
  const totalConnu = !vote.membresEnregistres && vote.membresTotaux > 0
  return totalConnu && votants > vote.membresTotaux ? null : votants
}

/** Nombre de copropriétaires (membres du syndicat) : entier, positif ou nul. */
const entier = (n: number) => Number.isInteger(n) && n >= 0

/**
 * Nombre de copropriétaires pour saisi (art. 26) : vrai s'il est entier, positif ou nul. Exigé même sans total
 * (réponses du référent métier du 14/12/2026, #987 · d3 A) : on compte des membres du syndicat, et un nombre comme 0,3
 * donnait sans total « 0 copropriétaire au plus ».
 */
export const membresPourEntier = (membresPour: number): boolean => entier(membresPour)

/**
 * Nombres de copropriétaires saisis dans le calculateur (décision du 02/12/2026, #927 · 2, réponse A) : vrai s'ils sont
 * cohérents. `null` : champ vide. Le nombre de copropriétaires pour est toujours entier, positif ou nul (#987 · d3 A ;
 * avant, sans total ni présents, il n'était pas contrôlé). Rien de saisi pour le total et les présents : vrai. Sinon, tous
 * entiers et positifs, et copropriétaires pour ≤ présents, représentés ou ayant voté par correspondance ≤ total : ceux
 * qui votent font partie des présents, eux-mêmes membres du syndicat. Un total saisi compte au moins un copropriétaire :
 * un syndicat sans membre n'existe pas, et un total de 0 remplacerait les copropriétaires enregistrés par une base nulle
 * (relecture de la branche, décision du 02/12/2026, #927 · 2).
 */
export function membresSaisisCoherents({
  membresPour,
  membresSyndicat,
  membresVotants,
}: {
  membresPour: number
  membresSyndicat: number | null
  membresVotants: number | null
}): boolean {
  if (!entier(membresPour)) return false
  if (membresSyndicat === null && membresVotants === null) return true
  if (membresSyndicat !== null && !(entier(membresSyndicat) && membresSyndicat >= Math.max(membresPour, 1))) return false
  if (membresVotants !== null && !(entier(membresVotants) && membresVotants >= membresPour)) return false
  return membresSyndicat === null || membresVotants === null || membresVotants <= membresSyndicat
}

/** Art. 25-1 sous le tiers des voix : première phrase, commune aux deux états de la case des travaux du f de l'art. 25. */
const MOINS_DU_TIERS = 'Moins du tiers des voix : pas de second vote immédiat.'

/**
 * Art. 25-1 sous le tiers des voix. L. 1965 art. 25-1, al. 2 : la nouvelle assemblée, convoquée dans un délai de trois mois
 * sur un projet identique, peut statuer à la majorité de l'art. 24, pour les seuls travaux du f de l'art. 25. Case cochée
 * (décision du 02/12/2026, #927 · 2, réponse A) : elle est ouverte ; case non cochée : la condition est énoncée (texte de
 * #927, inchangé).
 */
function texteSousLeTiers(travauxArt25f: boolean | undefined): string {
  return travauxArt25f
    ? `${MOINS_DU_TIERS} Travaux du f de l'art. 25 : une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.`
    : `${MOINS_DU_TIERS} Pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre), une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.`
}

/** D. 1967 art. 19-1 : le second vote de l'art. 26-1 n'ouvre pas celui de l'art. 25-1 (rappel ; voir l'en-tête). */
const SANS_SECOND_VOTE_25_1 = "sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1)"

/**
 * Art. 26, début du texte « detail » : majorité en nombre (L. 1965 art. 26, al. 1 : majorité des membres du syndicat).
 * `inconnue` (copropriétaires enregistrés seulement, au moins un copropriétaire pour) : condition énoncée ; membresPour >
 * total / 2 revient à total < 2 × membresPour, soit au plus ⌈2 × membresPour⌉ − 1 membres. Total connu : texte de la
 * maquette. `membresTotaux` null (copropriétaires enregistrés seulement, aucun pour) : sans « sur N », un nombre de fiches
 * n'étant pas un nombre de membres (décision du 08/12/2026).
 */
function texteMembresArt26(membresPour: number, membresTotaux: number | null, majoriteEnNombre: boolean, inconnue: boolean): string {
  if (inconnue) {
    const auPlus = Math.ceil(2 * membresPour) - 1
    return `Membres pour ${membresPour} : majorité en nombre atteinte si le syndicat compte ${auPlus} copropriétaire${auPlus > 1 ? 's' : ''} au plus (nombre total à saisir)`
  }
  const surLeTotal = membresTotaux === null ? '' : ` sur ${membresTotaux}`
  return `Membres pour ${membresPour}${surLeTotal} (${majoriteEnNombre ? 'majorité en nombre atteinte' : 'majorité en nombre non atteinte'})`
}

export function calculerMajoriteAG(vote: VoteAssemblee, majorite: TypeMajorite, donnees: DonneesDuVote = {}): ResultatMajorite {
  const voixExprimees = vote.pour + vote.contre
  if (majorite === 'art24') {
    const adopte = voixExprimees > 0 && vote.pour > vote.contre
    return {
      majorite,
      adopte,
      seuil: voixExprimees / 2,
      voixExprimees,
      detail: `Pour ${formatNombre(vote.pour)}, contre ${formatNombre(vote.contre)} : ${formaterPourcentageVoix(vote.pour, voixExprimees)} des voix exprimées (abstentions ${formatNombre(vote.abstention)} non comptées).`,
    }
  }
  if (majorite === 'art25') {
    const adopte = vote.pour > vote.voixTotales / 2,
      tiersAtteint = vote.pour >= vote.voixTotales / 3
    return {
      majorite,
      adopte,
      seuil: vote.voixTotales / 2,
      voixExprimees,
      detail: `Pour ${formatNombre(vote.pour)} sur ${formatNombre(vote.voixTotales)} voix de tous les copropriétaires : ${formaterPourcentageVoix(vote.pour, vote.voixTotales)} (majorité absolue requise).`,
      passerelle: adopte
        ? undefined
        : {
            article: 'art25-1',
            possible: tiersAtteint,
            detail: tiersAtteint
              ? "Au moins le tiers des voix : second vote immédiat à la majorité de l'art. 24."
              : texteSousLeTiers(donnees.travauxArt25f),
          },
    }
  }
  if (majorite === 'art26') {
    const membresPour = vote.membresPour ?? 0,
      majoriteEnNombre = membresPour > vote.membresTotaux / 2,
      // L. 1965 art. 26, al. 1 : majorité des membres du syndicat. Copropriétaires enregistrés seulement : membresTotaux
      // compte des fiches, et une fiche ne vaut pas un membre (décision du 08/12/2026) ; avec au moins un copropriétaire
      // pour, la majorité en nombre est inconnue, qu'ils aient ou non la majorité des fiches : sans le total, deux tiers
      // des voix atteints = « À vérifier ». Voir l'en-tête.
      majoriteEnNombreInconnue = vote.membresEnregistres === true && membresPour > 0,
      deuxTiersVoix = vote.pour >= (2 * vote.voixTotales) / 3,
      adopte = majoriteEnNombre && deuxTiersVoix && !majoriteEnNombreInconnue,
      aVerifier = majoriteEnNombreInconnue && deuxTiersVoix,
      tiersDesVoix = vote.pour >= vote.voixTotales / 3,
      // Art. 26-1 : la moitié se compte sur les membres présents, représentés ou ayant voté par correspondance. Nombre
      // saisi (#927 · 2 A) : le calculateur conclut. Sinon, la moitié de tous les membres (nombre connu) vaut pour tout
      // sous-ensemble de votants ; un nombre de fiches de copropriétaires enregistrés ne la donne pas, le syndicat pouvant
      // compter plus ou moins de membres que de fiches (décision du 08/12/2026).
      votants = votantsRetenus(vote, membresPour, donnees.membresVotants),
      moitieDeTousLesMembres = !vote.membresEnregistres && vote.membresTotaux > 0 && membresPour >= vote.membresTotaux / 2,
      secondVoteAcquis =
        tiersDesVoix && (votants === null ? moitieDeTousLesMembres : membresPour > 0 && membresPour >= votants / 2),
      secondVoteAVerifier = votants === null && tiersDesVoix && !moitieDeTousLesMembres && membresPour > 0
    return {
      majorite,
      adopte,
      ...(aVerifier ? { aVerifier: true as const } : {}),
      seuil: (2 * vote.voixTotales) / 3,
      voixExprimees,
      detail: `${texteMembresArt26(membresPour, vote.membresEnregistres === true ? null : vote.membresTotaux, majoriteEnNombre, majoriteEnNombreInconnue)} · voix pour ${formatNombre(vote.pour)} sur ${formatNombre(vote.voixTotales)} : ${formaterPourcentageVoix(vote.pour, vote.voixTotales)} (deux tiers requis).`,
      // Pas de passerelle tant que le rejet n'est pas établi : l'art. 26-1 suppose le rejet.
      passerelle: adopte || aVerifier
        ? undefined
        : {
            article: 'art26-1',
            possible: secondVoteAcquis,
            detail: secondVoteAcquis
              ? `Au moins la moitié des membres présents, représentés ou ayant voté par correspondance et le tiers des voix de tous les copropriétaires : second vote immédiat à la majorité de l'art. 25, ${SANS_SECOND_VOTE_25_1}.`
              : secondVoteAVerifier
                ? `Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25, ${SANS_SECOND_VOTE_25_1}, si le nombre de copropriétaires pour (${membresPour}) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (${2 * membresPour} au plus) : à vérifier sur la feuille de présence.`
                : "Conditions de l'art. 26-1 non réunies.",
          },
    }
  }
  const adopte = vote.pour >= vote.voixTotales && vote.voixTotales > 0
  return {
    majorite,
    adopte,
    seuil: vote.voixTotales,
    voixExprimees,
    detail: `Unanimité de tous les copropriétaires : pour ${formatNombre(vote.pour)} sur ${formatNombre(vote.voixTotales)}.`,
  }
}

export interface DefinitionMajorite {
  libelle: string
  base: string
  exemples: string
}

/** L'ordre des clés donne l'ordre des options du calculateur (art24, art25, art26, unanimite). */
export const MAJORITES_AG: Record<TypeMajorite, DefinitionMajorite> = {
  art24: {
    libelle: 'Majorité simple',
    base: 'L. 1965 art. 24',
    exemples: "approbation des comptes, budget, travaux d'entretien",
  },
  art25: {
    libelle: 'Majorité absolue',
    base: 'L. 1965 art. 25',
    exemples: "désignation du syndic, conseil syndical, travaux d'économie d'énergie",
  },
  art26: {
    libelle: 'Double majorité',
    base: 'L. 1965 art. 26',
    exemples: 'actes de disposition, modification du règlement',
  },
  unanimite: {
    libelle: 'Unanimité',
    base: 'L. 1965 art. 26, dernier al.',
    exemples: 'aliénation de parties communes nécessaires au respect de la destination',
  },
}
