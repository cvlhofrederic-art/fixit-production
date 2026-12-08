// ── Vitfix Signal — constat amiable dégât des eaux : les questions de l'outil ────────────────────────────────────
//
// Décision du 07/12/2026 : le document produit est le MODÈLE D'ORIGINE rempli (public/modeles/, voir pdf.ts). Les
// questions ci-dessous sont donc celles du modèle, rubrique par rubrique et dans son ordre ; elles reprennent la
// définition de l'outil public existant (vitfix.fr), sans ses modes « déclaration » et « contestation », sans bloc
// « devis partenaire », sans photos.
// Neutralité (relecture juridique du 07/12/2026, garde-fous bloquants) :
//   - rien n'est pré-rempli ni pré-coché dans les rubriques « cause », « origine », « nature de la fuite » et
//     « qualité » des parties ; chaque question à choix peut rester, ou redevenir, sans réponse ;
//   - le cabinet n'est jamais inscrit comme partie A ou B ;
//   - seules données pré-remplies : l'adresse de l'immeuble, la case « immeuble en copropriété », le nom et l'adresse
//     du cabinet dans la rubrique du syndic (valeursInitialesConstatDde) ; jamais le bâtiment, l'étage, le lot, le
//     numéro, la description ni les coordonnées du signalement.
// Les libellés des questions sont ceux du modèle ; les textes d'aide de ce fichier sont des PROPOSITIONS à valider.

export type ValeurConstatDde = string | string[]
/** Réponses de l'outil : clé du champ → texte, choix, ou liste de cases cochées. Une clé absente = sans réponse. */
export type ValeursConstatDde = Record<string, ValeurConstatDde>

export type PartieConstatDde = 'A' | 'B'
export const PARTIES_CONSTAT_DDE: readonly PartieConstatDde[] = ['A', 'B']

export interface OptionConstatDde {
  valeur: string
  libelle: string
}

/** Condition d'affichage d'un champ : la réponse à `cle` vaut `vaut` (choix) ou la contient (cases). */
export interface ConditionConstatDde {
  cle: string
  vaut: string
}

interface ChampBase {
  cle: string
  libelle: string
  aide?: string
  si?: ConditionConstatDde
}
export interface ChampTexteConstatDde extends ChampBase {
  type: 'texte' | 'zone' | 'date' | 'tel' | 'email'
  /** Longueur maximale de la saisie. */
  max: number
  /** Remplissage automatique du navigateur (partie A seulement : c'est la personne qui tient le téléphone). */
  auto?: 'name' | 'email' | 'tel'
}
interface ChampOptionsConstatDde extends ChampBase {
  options: readonly OptionConstatDde[]
}
/** Une seule réponse parmi les options (aucune par défaut). */
export interface ChampChoixConstatDde extends ChampOptionsConstatDde {
  type: 'choix'
}
/** Plusieurs réponses possibles. */
export interface ChampCasesConstatDde extends ChampOptionsConstatDde {
  type: 'cases'
}
export type ChampConstatDde = ChampTexteConstatDde | ChampChoixConstatDde | ChampCasesConstatDde

export interface EtapeConstatDde {
  id: string
  titre: string
  partie?: PartieConstatDde
  /** Phrase d'introduction de l'étape (proposition). */
  intro?: string
  champs: readonly ChampConstatDde[]
  /** Étape des signatures : une zone par partie, sous les champs. */
  signatures?: true
}

const OUI_NON: readonly OptionConstatDde[] = [{ valeur: 'oui', libelle: 'Oui' }, { valeur: 'non', libelle: 'Non' }]
const TEXTE_COURT = 120
const TEXTE_LONG = 300

const INTRO_PARTIE: Record<PartieConstatDde, string> = {
  A: 'Partie A : la première personne qui remplit le constat.',
  B: 'Partie B : l’autre personne concernée (voisin, propriétaire…). Laissez vide si elle n’existe pas.',
}

function etapesPartie(p: PartieConstatDde): EtapeConstatDde[] {
  const cle = (nom: string) => `${p}_${nom}`
  const auto = (valeur: 'name' | 'email' | 'tel') => (p === 'A' ? { auto: valeur } : {})
  return [
    {
      id: `${p}-identite`, titre: `Partie ${p} — identité`, partie: p, intro: INTRO_PARTIE[p],
      champs: [
        { cle: cle('nom'), libelle: 'Nom et prénom', type: 'texte', max: TEXTE_COURT, ...auto('name') },
        { cle: cle('adresse'), libelle: 'Adresse', type: 'zone', max: TEXTE_LONG },
        { cle: cle('bat'), libelle: 'Bâtiment', type: 'texte', max: 20 },
        { cle: cle('etage'), libelle: 'Étage', type: 'texte', max: 20 },
        { cle: cle('mail'), libelle: 'Mail', type: 'email', max: TEXTE_COURT, ...auto('email') },
        { cle: cle('tel'), libelle: 'Téléphone', type: 'tel', max: 30, ...auto('tel') },
      ],
    },
    {
      id: `${p}-assurance`, titre: `Partie ${p} — assurance`, partie: p,
      champs: [
        { cle: cle('assureur'), libelle: 'Assureur', type: 'texte', max: TEXTE_COURT },
        { cle: cle('contrat'), libelle: 'Contrat n°', type: 'texte', max: 60 },
        { cle: cle('sinistre'), libelle: 'Sinistre n°', type: 'texte', max: 60, aide: 'Si le sinistre est déjà déclaré.' },
        { cle: cle('agent'), libelle: 'Agent / courtier', type: 'texte', max: TEXTE_COURT },
        { cle: cle('agenttel'), libelle: 'Téléphone de l’agent', type: 'tel', max: 30 },
        { cle: cle('agentadr'), libelle: 'Adresse de l’assureur, de l’agent ou du courtier', type: 'zone', max: TEXTE_LONG },
      ],
    },
    {
      id: `${p}-situation`, titre: `Partie ${p} — situation`, partie: p,
      champs: [
        { cle: cle('hab'), libelle: 'S’agit-il d’un local à usage d’habitation ?', type: 'choix', options: OUI_NON },
        { cle: cle('resil'), libelle: 'La résiliation du bail a-t-elle été demandée ?', type: 'choix', options: OUI_NON },
        { cle: cle('meuble'), libelle: 'Location meublée ou saisonnière ?', type: 'choix', options: OUI_NON },
        {
          cle: cle('qual'), libelle: `Qualité de la partie ${p}`, type: 'choix',
          options: [
            { valeur: 'loc', libelle: 'Locataire / occupant non propriétaire' },
            { valeur: 'prop', libelle: 'Propriétaire / copropriétaire' },
            { valeur: 'syndic', libelle: 'Syndic' },
            { valeur: 'gerant', libelle: 'Gérant de l’immeuble' },
          ],
        },
        {
          cle: cle('proprio'), libelle: 'Nom et coordonnées du propriétaire ou du gérant du logement', type: 'zone', max: TEXTE_LONG,
          si: { cle: cle('qual'), vaut: 'loc' },
        },
        {
          cle: cle('occ'), libelle: 'Propriétaire', type: 'choix', si: { cle: cle('qual'), vaut: 'prop' },
          options: [{ valeur: 'occ', libelle: 'Occupant' }, { valeur: 'nonocc', libelle: 'Non occupant' }],
        },
        { cle: cle('dom'), libelle: 'Des dommages ont-ils été subis ?', type: 'choix', options: OUI_NON },
        {
          cle: cle('domdesc'), libelle: 'Nature des dommages', type: 'texte', max: TEXTE_COURT, si: { cle: cle('dom'), vaut: 'oui' },
          aide: 'Par exemple : plafond de la salle de bain taché, peinture cloquée.',
        },
      ],
    },
  ]
}

/** Étapes de l'outil, dans l'ordre du modèle ; la dernière (le document) est tenue par l'écran, sans champ. */
export const ETAPES_CONSTAT_DDE: readonly EtapeConstatDde[] = [
  {
    id: 'sinistre', titre: 'Le sinistre',
    champs: [
      { cle: 'adresse', libelle: 'Adresse complète du lieu du sinistre', type: 'zone', max: TEXTE_LONG },
      { cle: 'date', libelle: 'Date du dégât des eaux', type: 'date', max: 10 },
      {
        cle: 'type', libelle: 'S’agit-il', type: 'choix',
        options: [
          { valeur: 'maison', libelle: 'D’une maison particulière' },
          { valeur: 'copro', libelle: 'D’un immeuble en copropriété' },
          { valeur: 'locatif', libelle: 'D’un immeuble locatif' },
        ],
      },
      { cle: 'neuf', libelle: 'Immeuble construit depuis moins de 10 ans ?', type: 'choix', options: OUI_NON },
    ],
  },
  {
    id: 'syndic', titre: 'Syndic ou gérant',
    champs: [
      { cle: 'syndic', libelle: 'Nom et adresse du syndic ou du gérant', type: 'zone', max: TEXTE_LONG },
      { cle: 'syndictel', libelle: 'Téléphone', type: 'tel', max: 30 },
    ],
  },
  ...etapesPartie('A'),
  ...etapesPartie('B'),
  {
    id: 'cause', titre: 'Cause du dégât des eaux',
    intro: 'Décrivez seulement ce que vous avez constaté vous-même. Une question dont vous ne connaissez pas la réponse peut rester sans réponse.',
    champs: [
      { cle: 'rech', libelle: 'Une recherche de fuite a-t-elle été effectuée par un artisan ou une entreprise ?', type: 'choix', options: OUI_NON },
      { cle: 'rechqui', libelle: 'Par qui ?', type: 'texte', max: TEXTE_COURT, si: { cle: 'rech', vaut: 'oui' } },
      { cle: 'ident', libelle: 'La cause est-elle identifiée ?', type: 'choix', options: OUI_NON },
      { cle: 'repar', libelle: 'La cause est-elle réparée ?', type: 'choix', options: OUI_NON },
      {
        cle: 'orig', libelle: 'L’origine est située chez', type: 'choix',
        options: [{ valeur: 'A', libelle: 'A' }, { valeur: 'B', libelle: 'B' }, { valeur: 'ailleurs', libelle: 'Ailleurs' }],
      },
      { cle: 'origprec', libelle: 'Préciser', type: 'texte', max: TEXTE_COURT, si: { cle: 'orig', vaut: 'ailleurs' } },
    ],
  },
  {
    id: 'nature', titre: 'Nature de la fuite',
    champs: [
      {
        cle: 'nat', libelle: 'Il s’agit de (une ou plusieurs réponses)', type: 'cases',
        options: [
          { valeur: 'canal', libelle: 'Fuite sur canalisation' },
          { valeur: 'appareil', libelle: 'Fuite ou débordement d’appareil à effet d’eau (évier, lavabo, machine à laver, chaudière, cumulus…)' },
          { valeur: 'cheneau', libelle: 'Fuite ou débordement de chéneaux ou gouttières' },
          { valeur: 'infil', libelle: 'Infiltrations' },
          { valeur: 'gel', libelle: 'Gel' },
          { valeur: 'autre', libelle: 'Autre cause' },
        ],
      },
      // Ordre du modèle, sans valeur par défaut (garde-fou n° 3).
      {
        cle: 'canal1', libelle: 'Canalisation', type: 'choix', si: { cle: 'nat', vaut: 'canal' },
        options: [{ valeur: 'commune', libelle: 'Commune' }, { valeur: 'privative', libelle: 'Privative' }],
      },
      {
        cle: 'canal2', libelle: 'Type', type: 'choix', si: { cle: 'nat', vaut: 'canal' },
        options: [{ valeur: 'alim', libelle: 'Alimentation' }, { valeur: 'evac', libelle: 'Évacuation' }],
      },
      {
        cle: 'canal3', libelle: 'Accès', type: 'choix', si: { cle: 'nat', vaut: 'canal' },
        options: [{ valeur: 'acc', libelle: 'Accessible' }, { valeur: 'nonacc', libelle: 'Non accessible' }],
      },
      {
        cle: 'infil', libelle: 'Infiltrations par', type: 'cases', si: { cle: 'nat', vaut: 'infil' },
        options: [
          { valeur: 'toiture', libelle: 'Toiture' },
          { valeur: 'terrasse', libelle: 'Terrasse' },
          { valeur: 'facade', libelle: 'Façade' },
          { valeur: 'fenetre', libelle: 'Fenêtre ou porte-fenêtre' },
          { valeur: 'joint', libelle: 'Joint d’étanchéité (sanitaire ou carrelage)' },
        ],
      },
      { cle: 'autretxt', libelle: 'Laquelle ?', type: 'texte', max: TEXTE_COURT, si: { cle: 'nat', vaut: 'autre' } },
    ],
  },
  {
    id: 'tiers', titre: 'Entrepreneur, installateur ou vendeur',
    champs: [
      { cle: 'entr', libelle: 'Un entrepreneur, un installateur ou un vendeur vous paraît-il être à l’origine du sinistre ?', type: 'choix', options: OUI_NON },
      { cle: 'entrpq', libelle: 'Préciser pourquoi', type: 'zone', max: TEXTE_LONG, si: { cle: 'entr', vaut: 'oui' } },
      { cle: 'entrnom', libelle: 'Nom et adresse', type: 'zone', max: TEXTE_LONG, si: { cle: 'entr', vaut: 'oui' } },
    ],
  },
  {
    id: 'signatures', titre: 'Signatures', signatures: true,
    champs: [
      { cle: 'faita', libelle: 'Fait à', type: 'texte', max: 60 },
      { cle: 'le', libelle: 'Le', type: 'date', max: 10 },
    ],
  },
]

/** Tous les champs, à plat (stockage, plan du document, tests). */
export const CHAMPS_CONSTAT_DDE: readonly ChampConstatDde[] = ETAPES_CONSTAT_DDE.flatMap((e) => e.champs)

const CHAMP_PAR_CLE: ReadonlyMap<string, ChampConstatDde> = new Map(CHAMPS_CONSTAT_DDE.map((c) => [c.cle, c]))

const ETAPE_PAR_CLE: ReadonlyMap<string, EtapeConstatDde> = new Map(ETAPES_CONSTAT_DDE.flatMap((e) => e.champs.map((c) => [c.cle, e] as const)))

/** Nom d'une question pour l'écran : « étape : libellé » (les parties A et B ont les mêmes libellés) ; '' : clé inconnue. */
export function libelleQuestionConstatDde(cle: string): string {
  const champ = CHAMP_PAR_CLE.get(cle)
  const etape = ETAPE_PAR_CLE.get(cle)
  return champ && etape ? `${etape.titre} : ${champ.libelle}` : ''
}

/** Texte d'une réponse ('' : sans réponse, ou réponse d'un autre genre). */
export const texteConstatDde = (valeurs: ValeursConstatDde, cle: string): string => {
  const v = valeurs[cle]
  return typeof v === 'string' ? v : ''
}

/** Cases cochées d'une réponse (liste vide : aucune). */
export const casesConstatDde = (valeurs: ValeursConstatDde, cle: string): readonly string[] => {
  const v = valeurs[cle]
  return Array.isArray(v) ? v : []
}

/** La condition d'un champ est-elle remplie ? Sans condition : toujours. */
export function champVisibleConstatDde(champ: ChampConstatDde, valeurs: ValeursConstatDde): boolean {
  if (!champ.si) return true
  const v = valeurs[champ.si.cle]
  return Array.isArray(v) ? v.includes(champ.si.vaut) : v === champ.si.vaut
}

export interface PreRemplissageConstatDde {
  /** Adresse de l'immeuble ('' : la copropriété n'en a pas). */
  adresseImmeuble: string
  /** Nom du cabinet qui gère l'immeuble (syndic, ou administrateur provisoire). */
  cabinetNom: string
  /** Adresse du cabinet, saisie dans son réglage ('' : absente). */
  cabinetAdresse: string
}

/**
 * Réponses de départ : seules données pré-remplies (relecture du 07/12/2026, condition 7) — l'adresse de l'immeuble,
 * la case « immeuble en copropriété », le nom et l'adresse du cabinet dans la rubrique du syndic. Rien d'autre.
 */
export function valeursInitialesConstatDde(pre: Readonly<PreRemplissageConstatDde>): ValeursConstatDde {
  const valeurs: ValeursConstatDde = { type: 'copro' }
  const adresse = pre.adresseImmeuble.trim()
  if (adresse) valeurs.adresse = adresse
  const syndic = [pre.cabinetNom.trim(), pre.cabinetAdresse.trim()].filter(Boolean).join(', ')
  if (syndic) valeurs.syndic = syndic
  return valeurs
}

const FORMAT_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Réponses relues depuis l'enregistrement local : seules les clés connues, du bon genre, bornées ; une option inconnue,
 * une date mal formée ou une valeur d'un autre genre est écartée (jamais d'erreur).
 */
export function nettoyerValeursConstatDde(brut: unknown): ValeursConstatDde {
  const valeurs: ValeursConstatDde = {}
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return valeurs
  for (const [cle, v] of Object.entries(brut as Record<string, unknown>)) {
    const champ = CHAMP_PAR_CLE.get(cle)
    if (!champ) continue
    if (champ.type === 'cases') {
      if (!Array.isArray(v)) continue
      const connues = champ.options.map((o) => o.valeur).filter((o) => v.includes(o))
      if (connues.length > 0) valeurs[cle] = connues
    } else if (typeof v !== 'string' || v === '') {
      continue
    } else if (champ.type === 'choix') {
      if (champ.options.some((o) => o.valeur === v)) valeurs[cle] = v
    } else if (champ.type === 'date') {
      if (FORMAT_DATE.test(v)) valeurs[cle] = v
    } else {
      valeurs[cle] = v.slice(0, champ.max)
    }
  }
  return valeurs
}

/** Date ISO (aaaa-mm-jj) en jj/mm/aaaa ; '' si elle est mal formée. */
export function dateFrConstatDde(iso: string): string {
  if (!FORMAT_DATE.test(iso)) return ''
  const [a, m, j] = iso.split('-')
  return `${j}/${m}/${a}`
}
