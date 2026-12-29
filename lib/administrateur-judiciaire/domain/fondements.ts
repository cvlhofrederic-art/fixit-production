/**
 * Fondements juridiques des mandats judiciaires : régimes (syndic judiciaire art. 46, administrateur provisoire
 * art. 47 et art. 29-1), textes de référence et reconnaissance du régime à partir du libellé saisi.
 * Les textes sont ceux de la maquette, au caractère près.
 */

/** Régime du mandat : syndic judiciaire (art. 46), AP carence (art. 47), AP copropriété en difficulté (art. 29-1). */
export type Regime = 'sj' | 'ap47' | 'ap291'

/** Synonyme employé par le moteur de délais légaux. */
export type RegimeMandat = Regime

export interface FicheRegime {
  code: Regime
  label: string
  short: string
  basis: string
  duree: string
  mission: string
  pouvoirs: string[]
}

/** Fiches descriptives des régimes (écrans Dossier juridictionnel et Étendue des pouvoirs). */
export const FICHES_REGIMES: Record<Regime, FicheRegime> = {
  sj: {
    code: 'sj',
    label: 'Syndic judiciaire',
    short: 'Syndic judiciaire',
    basis: 'art. 17 L. 1965 · art. 46 décret 1967',
    duree: "fixée par l'ordonnance",
    mission: "Assurer la gestion et convoquer l'AG en vue d'élire un syndic.",
    pouvoirs: [
      'Tous les pouvoirs du syndic (art. 18 à 18-2)',
      "L'AG et le conseil syndical conservent leurs pouvoirs",
      // Sans « taxation » (suite de #1001 · c1) : C. com. art. R. 814-27, cabinet inscrit (texte-remuneration-mandat.ts).
      'Rémunération fixée par le président du tribunal',
    ],
  },
  ap47: {
    code: 'ap47',
    label: 'Administrateur provisoire — carence',
    short: 'AP carence',
    basis: 'art. 47 du décret du 17 mars 1967',
    duree: 'fixée par le juge',
    mission: "Pallier l'absence de syndic et convoquer l'AG élective.",
    pouvoirs: ['Pouvoirs du syndic', 'Aucune preuve de difficulté requise', 'Se faire remettre archives et fonds'],
  },
  ap291: {
    code: 'ap291',
    label: 'Administrateur provisoire — difficulté',
    short: 'AP art. 29-1',
    basis: 'art. 29-1 de la loi du 10 juillet 1965',
    duree: '≥ 12 mois',
    mission: 'Rétablir le fonctionnement normal et redresser la situation financière.',
    pouvoirs: [
      'Pouvoirs du syndic',
      "Tout ou partie des pouvoirs de l'AG (sauf art. 26 a et b)",
      'Tout ou partie des pouvoirs du conseil syndical',
      "Rapport intermédiaire au plus tard à 6 mois (art. 29-1 I), sauf rapport de mandataire ad hoc l'année précédente",
    ],
  },
}

/** Régime contrôlé : null (régime inconnu) admis ; valeur hors des trois régimes : refus. */
export function controlerRegime(regime: Regime | null): Regime | null {
  if (regime !== null && !Object.hasOwn(FICHES_REGIMES, regime))
    throw new Error(`Régime du mandat « ${String(regime)} » inconnu (sj, ap47 ou ap291 attendu).`)
  return regime
}

/**
 * Fiche du régime d'une copropriété, par une heuristique plus grossière que regimeDepuisFondement
 * (« 29-1 » n'importe où → ap291, « 47 » → ap47, sinon sj, y compris pour un mandat ad hoc).
 * Les deux lectures coexistent dans la maquette : ne pas les fusionner.
 */
export const ficheRegimeCopro = (copro: { fondement?: string | null } | null | undefined): FicheRegime => {
  const fondement = (copro && copro.fondement) || ''
  return fondement.includes('29-1') ? FICHES_REGIMES.ap291 : /\b47\b/.test(fondement) ? FICHES_REGIMES.ap47 : FICHES_REGIMES.sj
}

export interface LibelleRegime {
  libelle: string
  fondement: string
}

/** Libellés longs des régimes (distincts des fiches : textes différents, à conserver tous les deux). */
export const LIBELLES_REGIMES: Record<Regime, LibelleRegime> = {
  sj: {
    libelle: "Syndic désigné en justice (carence de l'assemblée)",
    fondement: 'L. 1965 art. 17 · D. 1967 art. 46',
  },
  ap47: {
    libelle: 'Administrateur provisoire · syndicat dépourvu de syndic',
    fondement: 'L. 1965 art. 17 · D. 1967 art. 47',
  },
  ap291: {
    libelle: 'Administrateur provisoire · copropriété en difficulté',
    fondement: 'L. 1965 art. 29-1 et s.',
  },
}

export type TexteReference = 'L1965' | 'D1967' | 'CPC'

export const TEXTES_REFERENCE: Record<TexteReference, { court: string; long: string }> = {
  L1965: {
    court: 'L. 1965',
    long: 'Loi n° 65-557 du 10 juillet 1965',
  },
  D1967: {
    court: 'D. 1967',
    long: 'Décret n° 67-223 du 17 mars 1967',
  },
  CPC: {
    court: 'CPC',
    long: 'Code de procédure civile',
  },
}

/** Référence à un article d'un texte (ex. { texte: 'D1967', article: '59, dernier al.' }). */
export interface ReferenceTexte {
  texte: TexteReference
  article: string
}

/**
 * Décision de justice citée à l'appui d'une règle. `verification` dit d'où vient la certitude :
 * `TEXTE_LU` = texte intégral lu sur Légifrance ; `SOURCE_SECONDAIRE` = retrouvée dans des commentaires publiés (texte
 * intégral non relu) ; `A_CONFIRMER` = citée, mais introuvable à ce jour : la règle repose sur la décision métier, pas
 * sur l'arrêt.
 */
export interface ReferenceJurisprudence {
  citation: string
  portee: string
  verification: 'TEXTE_LU' | 'SOURCE_SECONDAIRE' | 'A_CONFIRMER'
}

/** « L. 1965 art. 18-2 », « D. 1967 art. 59, dernier al. »… */
export function citerFondement(reference: ReferenceTexte): string {
  return `${TEXTES_REFERENCE[reference.texte].court} art. ${reference.article}`
}

/**
 * Régime reconnu dans un libellé de fondement. L'ordre des tests compte : vide, « ad hoc » ou « 29-1 A/B/C » → null ;
 * puis « 29-1 » → ap291 ; « 47 » → ap47 ; « 46 » ou « syndic judiciaire » → sj ; sinon null (hors moteur de délais).
 * « 29-1 C » (décision du 08/12/2026, vérification de droit) : L. 1965 art. 29-1 C (en vigueur depuis le 27/03/2014)
 * commence par « Pour exercer les fonctions de mandataire ad hoc prévues à l'article 29-1 A » : c'est un mandat ad hoc,
 * comme « 29-1 A » et « 29-1 B », et non l'administration provisoire de l'art. 29-1.
 */
export function regimeDepuisFondement(fondement: string | null | undefined): Regime | null {
  const texte = (fondement || '').toLowerCase()
  return !texte.trim() || /ad\s*hoc|29-1\s*[a-c]\b/.test(texte)
    ? null
    : /29-1/.test(texte)
      ? 'ap291'
      : /\b47\b/.test(texte)
        ? 'ap47'
        : /\b46\b/.test(texte) || texte.includes('syndic judiciaire')
          ? 'sj'
          : null
}

/** Choix du formulaire de copropriété (reconnus par regimeDepuisFondement, sauf le mandat ad hoc). */
export const FONDEMENTS_FORMULAIRE_COPROPRIETE = [
  'Syndic judiciaire (art. 46)',
  'Administrateur provisoire (art. 47)',
  'Administration provisoire (art. 29-1)',
  'Mandat ad hoc',
] as const

/** Un des quatre choix de la liste « Régime » du formulaire de copropriété. */
export type ChoixFondementFormulaire = (typeof FONDEMENTS_FORMULAIRE_COPROPRIETE)[number]

const CHOIX_FORMULAIRE_PAR_REGIME: Record<Regime, ChoixFondementFormulaire> = {
  sj: 'Syndic judiciaire (art. 46)',
  ap47: 'Administrateur provisoire (art. 47)',
  ap291: 'Administration provisoire (art. 29-1)',
}

/**
 * Choix de la liste « Régime » qui correspond à un fondement enregistré écrit autrement (« art. 29-1 — difficulté » de
 * la démonstration, choix de l'assistant de mandat…) : le choix lui-même, « Mandat ad hoc » pour un fondement qui le
 * nomme (« ad hoc », art. 29-1 A, B ou C : mandataire ad hoc, L. 1965 ; 29-1 C selon la vérification de droit du
 * 08/12/2026), sinon le régime lu par regimeDepuisFondement (même lecture que le moteur de délais). null si aucun choix
 * ne correspond (vide, texte non reconnu).
 */
export function choixFondementFormulaire(fondement: string | null | undefined): ChoixFondementFormulaire | null {
  const texte = (fondement ?? '').trim()
  const identique = FONDEMENTS_FORMULAIRE_COPROPRIETE.find((choix) => choix === texte)
  if (identique) return identique
  if (/ad\s*hoc|29-1\s*[a-c]\b/i.test(texte)) return 'Mandat ad hoc'
  const regime = regimeDepuisFondement(texte)
  return regime ? CHOIX_FORMULAIRE_PAR_REGIME[regime] : null
}

/**
 * Valeur de départ de la liste « Régime » en modification (décision du 09/12/2026, #986 · c6 A) : le choix qui correspond
 * au fondement enregistré ; sinon le fondement tel quel, pour que la liste ne montre pas un régime faux (avant : son
 * premier choix, « Syndic judiciaire (art. 46) », pour tout fondement écrit autrement que ses choix).
 */
export const valeurListeRegime = (fondement: string | null | undefined): string =>
  choixFondementFormulaire(fondement) ?? texteDeLigneListe(fondement)

/**
 * Texte d'une ligne de liste sans attribut value : le navigateur en fait la valeur de la ligne après avoir retiré les
 * espaces au bord et réduit les espaces doublés. Écrit ainsi, un fondement non reconnu garde sa ligne sélectionnée.
 */
const texteDeLigneListe = (texte: string | null | undefined): string => (texte ?? '').trim().replace(/\s+/g, ' ')

/** Options de la liste « Régime » en modification : les quatre choix, puis le fondement enregistré si aucun ne lui correspond (vide compris). */
export function optionsListeRegime(fondement: string | null | undefined): string[] {
  return choixFondementFormulaire(fondement) === null
    ? [...FONDEMENTS_FORMULAIRE_COPROPRIETE, texteDeLigneListe(fondement)]
    : [...FONDEMENTS_FORMULAIRE_COPROPRIETE]
}

/**
 * Fondement à enregistrer après la liste « Régime » : le fondement enregistré, tel qu'il est écrit, tant que la liste
 * montre sa valeur de départ (« Enregistrer » sans y toucher, comme avant) ; sinon le choix fait.
 */
export function fondementApresListeRegime(saisie: string, enregistre: string | null | undefined): string {
  return saisie === valeurListeRegime(enregistre) ? (enregistre ?? '') : saisie
}

/** Choix de l'assistant de mandat (le premier est la valeur par défaut). */
export const FONDEMENTS_ASSISTANT_MANDAT = [
  'art. 46 décret du 17 mars 1967 (carence)',
  'art. 47 décret du 17 mars 1967 (syndicat dépourvu de syndic)',
  'art. 29-1 loi du 10 juillet 1965 (copropriété en difficulté)',
] as const
