/**
 * Calcul des majorités d'assemblée générale (L. 1965 art. 24, 25, 25-1, 26, 26-1 et unanimité).
 * Les textes « detail » sont ceux de la maquette, au caractère près, sauf ceux des passerelles des art. 25-1 et 26-1.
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
 * - D. 1967 art. 19 (second vote après un vote sur chaque candidature mise en concurrence) et art. 19-1 (pas d'art. 25-1
 *   après le second vote de l'art. 26-1) : relus, non modélisés ici.
 *
 * Limite : le calculateur ne reçoit ni la nature de la décision ni le nombre de membres présents, représentés ou ayant
 * voté par correspondance (VoteAssemblee ne les porte pas). Il n'affirme donc rien qu'il ne puisse établir :
 * - art. 25-1, sous le tiers : `possible` faux, et le texte énonce la condition de l'al. 2 (travaux du f de l'art. 25) ;
 * - art. 26-1, tiers des voix atteint : `possible` vrai seulement si les copropriétaires pour sont au moins la moitié
 *   de TOUS les membres (nombre connu, non nul), car ils le sont alors de tout sous-ensemble de votants ; sinon, avec au
 *   moins un copropriétaire pour, `possible` faux et le texte énonce la condition, à vérifier sur la feuille de présence
 *   (le module des résolutions exige ce nombre dans le même cas) ; aucun copropriétaire pour, ou tiers non atteint :
 *   conditions non réunies. L'écran ne connaît que les copropriétaires enregistrés (liste peut-être incomplète,
 *   membresEnregistres) : la moitié de tous les membres n'y est alors jamais tenue pour acquise.
 * Le résultat du vote lui-même (majorité en nombre de l'art. 26) se calcule toujours sur membresTotaux, comme dans la
 * maquette : sur une liste incomplète, « Adoptée » peut être faux. Hors de la décision F20, soumis au référent produit.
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
  /** Vrai : membresTotaux ne compte que les copropriétaires enregistrés, peut-être moins que le syndicat ; faux par défaut. */
  membresEnregistres?: boolean
  pour: number
  contre: number
  abstention: number
  /** Nombre de copropriétaires ayant voté pour (double majorité de l'art. 26). */
  membresPour?: number | null
}

export interface PasserelleMajorite {
  article: 'art25-1' | 'art26-1'
  possible: boolean
  detail: string
}

export interface ResultatMajorite {
  majorite: TypeMajorite
  adopte: boolean
  seuil: number
  voixExprimees: number
  detail: string
  passerelle?: PasserelleMajorite
}

/** Pourcentage à une décimale, point décimal et espace ordinaire avant « % » (pas de format français) ; « · » si base nulle. */
export const formaterPourcentageVoix = (voix: number, base: number): string =>
  base > 0 ? `${((voix / base) * 100).toFixed(1)} %` : '·'

export function calculerMajoriteAG(vote: VoteAssemblee, majorite: TypeMajorite): ResultatMajorite {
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
              : "Moins du tiers des voix : pas de second vote immédiat. Pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre), une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.",
          },
    }
  }
  if (majorite === 'art26') {
    const membresPour = vote.membresPour ?? 0,
      majoriteEnNombre = membresPour > vote.membresTotaux / 2,
      deuxTiersVoix = vote.pour >= (2 * vote.voixTotales) / 3,
      adopte = majoriteEnNombre && deuxTiersVoix,
      tiersDesVoix = vote.pour >= vote.voixTotales / 3,
      // Art. 26-1 : la moitié se compte sur les membres présents, représentés ou ayant voté par correspondance, que le
      // calculateur ne connaît pas. La moitié de tous les membres (nombre connu) vaut pour tout sous-ensemble de votants ;
      // un nombre de copropriétaires enregistrés ne la donne pas, le syndicat peut en compter plus.
      moitieDeTousLesMembres = !vote.membresEnregistres && vote.membresTotaux > 0 && membresPour >= vote.membresTotaux / 2,
      secondVoteAcquis = tiersDesVoix && moitieDeTousLesMembres,
      secondVoteAVerifier = tiersDesVoix && !moitieDeTousLesMembres && membresPour > 0
    return {
      majorite,
      adopte,
      seuil: (2 * vote.voixTotales) / 3,
      voixExprimees,
      detail: `Membres pour ${membresPour} sur ${vote.membresTotaux} (${majoriteEnNombre ? 'majorité en nombre atteinte' : 'majorité en nombre non atteinte'}) · voix pour ${formatNombre(vote.pour)} sur ${formatNombre(vote.voixTotales)} : ${formaterPourcentageVoix(vote.pour, vote.voixTotales)} (deux tiers requis).`,
      passerelle: adopte
        ? undefined
        : {
            article: 'art26-1',
            possible: secondVoteAcquis,
            detail: secondVoteAcquis
              ? "Au moins la moitié des membres présents, représentés ou ayant voté par correspondance et le tiers des voix de tous les copropriétaires : second vote immédiat à la majorité de l'art. 25."
              : secondVoteAVerifier
                ? `Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25 si le nombre de copropriétaires pour (${membresPour}) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (${2 * membresPour} au plus) : à vérifier sur la feuille de présence.`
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
