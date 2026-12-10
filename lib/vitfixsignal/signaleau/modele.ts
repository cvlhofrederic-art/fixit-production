// ── Vitfix Signal — constat Signal'Eau : le modèle de questions ─────────────────────────────────────────────────
//
// Port de l'outil Signal'Eau (v2, page écrite sans framework) : ses étapes, les clés de ses champs, ses libellés et ses
// conditions d'affichage, repris tels quels (buildConstatSteps, partySteps, ORIG, startConstat). Sans l'étape des photos,
// ni les modes déclaration et contestation.
// Module pur, sans état global : ce que la v2 lisait dans l'état de la page (l'origine du dégât, la partie du résident)
// se lit dans les réponses `v`, d'où les textes et options qui sont des fonctions de `v` ; la page de la personne
// invitée par un lien (la v2 testait `S.doc === 'recv'`) a sa propre fonction, etapesPartieInvitee.

/** Réponses : clé du champ → texte ou choix, case cochée (booléen), ou liste des réponses d'un champ `checks`. */
export type ValeursSignalEau = Readonly<Record<string, string | boolean | readonly string[]>>

export type PartieSignalEau = 'A' | 'B'
/** Option d'une question à choix : [valeur enregistrée, libellé affiché]. */
export type OptionSignalEau = readonly [string, string]
/** Texte fixe, ou qui dépend des réponses (origine du dégât, partie du résident). */
export type TexteSignalEau = string | ((v: ValeursSignalEau) => string)
export type OptionsSignalEau = readonly OptionSignalEau[] | ((v: ValeursSignalEau) => readonly OptionSignalEau[])

export interface ChampSignalEau {
  id: string
  /** `check` : une case (booléen) ; `checks` : plusieurs réponses parmi les options (liste) ; `radio` : une seule. */
  type: 'text' | 'textarea' | 'check' | 'checks' | 'radio' | 'date' | 'tel' | 'email'
  libelle: TexteSignalEau
  options?: OptionsSignalEau
  /** Condition d'affichage ; absente : toujours affiché. */
  visible?: (v: ValeursSignalEau) => boolean
  /** Demi-largeur (v2 `half`). */
  demi?: boolean
  /** Options les unes sous les autres (v2 `col`). */
  colonne?: boolean
  aide?: string
  /** Texte d'exemple dans le champ vide (v2 `ph`). */
  exemple?: string
  autocomplete?: string
  clavier?: 'numeric' | 'tel' | 'email'
}

export interface EtapeSignalEau {
  /** Clé de l'étape : celle de la v2 quand elle en a une (`syndic`, `sign`, `recap`, `recvsign`). */
  cle: string
  titre: TexteSignalEau
  sousTitre?: string
  partie?: PartieSignalEau
  /** Vide pour les étapes tenues par l'écran (récapitulatif, signature de la personne invitée). */
  champs: readonly ChampSignalEau[]
}

/** Origines du dégât (écran « D'où vient l'eau ? »), dans l'ordre de la v2 : lieu de chaque partie, partie du résident. */
export const ORIGINES_SIGNALEAU = {
  voisin: { titre: 'De chez un voisin', A: 'chez moi', B: 'chez le voisin', resident: 'A' },
  communes: { titre: 'Des parties communes', A: 'chez moi', B: 'parties communes', resident: 'A' },
  chezmoi: { titre: 'De chez moi', A: 'chez le voisin', B: 'chez moi', resident: 'B' },
  inconnu: { titre: 'Je ne sais pas', A: '', B: '', resident: 'A' },
} as const satisfies Readonly<Record<string, { titre: string; A: string; B: string; resident: PartieSignalEau }>>

export type OrigineSignalEau = keyof typeof ORIGINES_SIGNALEAU

function estOrigine(valeur: unknown): valeur is OrigineSignalEau {
  return typeof valeur === 'string' && Object.hasOwn(ORIGINES_SIGNALEAU, valeur)
}

/** Lieu d'une partie selon l'origine choisie (« chez moi », « parties communes »…) ; '' sans origine connue. */
function lieuPartie(v: ValeursSignalEau, partie: PartieSignalEau): string {
  return estOrigine(v.origin) ? ORIGINES_SIGNALEAU[v.origin][partie] : ''
}

/** Partie tenue par le résident qui remplit le constat (`me`), A par défaut. */
export function partieResident(v: ValeursSignalEau): PartieSignalEau {
  return v.me === 'B' ? 'B' : 'A'
}

/** L'autre partie : celle du voisin ou du syndic. */
export function partieAutre(v: ValeursSignalEau): PartieSignalEau {
  return partieResident(v) === 'B' ? 'A' : 'B'
}

export function texteSignalEau(texte: TexteSignalEau, v: ValeursSignalEau): string {
  return typeof texte === 'function' ? texte(v) : texte
}

export function optionsChampSignalEau(champ: ChampSignalEau, v: ValeursSignalEau): readonly OptionSignalEau[] {
  const options = champ.options
  return typeof options === 'function' ? options(v) : (options ?? [])
}

export function champVisibleSignalEau(champ: ChampSignalEau, v: ValeursSignalEau): boolean {
  return !champ.visible || champ.visible(v)
}

const OUI_NON: readonly OptionSignalEau[] = [['oui', 'Oui'], ['non', 'Non']]

type PrecisionsChamp = Omit<ChampSignalEau, 'id' | 'type' | 'libelle'>
function champ(id: string, type: ChampSignalEau['type'], libelle: TexteSignalEau, precisions: PrecisionsChamp = {}): ChampSignalEau {
  return { id, type, libelle, ...precisions }
}
/** Visible si la réponse à `id` vaut `valeur` (v2 `eq`). */
const vaut = (id: string, valeur: string) => (v: ValeursSignalEau): boolean => v[id] === valeur
/** Visible si la case `id` est cochée. */
const coche = (id: string) => (v: ValeursSignalEau): boolean => Boolean(v[id])

/** Les trois étapes d'une partie (v2 partySteps). `invitee` : page de la personne qui remplit cette partie par un lien. */
function etapesPartie(partie: PartieSignalEau, invitee: boolean): EtapeSignalEau[] {
  const k = (nom: string): string => `${partie.toLowerCase()}_${nom}`
  const titre = (rubrique: string) => (v: ValeursSignalEau): string => {
    const lieu = lieuPartie(v, partie)
    const precision = lieu ? ` : ${lieu}` : ''
    return `Partie ${partie}${precision} — ${rubrique}`
  }
  const qualite: TexteSignalEau = invitee ? 'Vous êtes' : (v) => (partieResident(v) === partie ? 'Vous êtes' : 'Qualité')
  const locataire = vaut(k('qual'), 'locataire')
  return [
    {
      cle: k('identite'), titre: titre('identité'), partie,
      champs: [
        champ(k('nom'), 'text', 'Nom et prénom', { autocomplete: 'name' }),
        champ(k('meme'), 'check', 'Même adresse que le sinistre'),
        champ(k('adr'), 'textarea', 'Adresse', { visible: (v) => !v[k('meme')] }),
        champ(k('bat'), 'text', 'Bâtiment', { demi: true }),
        champ(k('etage'), 'text', 'Étage', { demi: true }),
        champ(k('mail'), 'email', 'Adresse e-mail'),
        champ(k('tel'), 'tel', 'Téléphone'),
      ],
    },
    {
      cle: k('assurance'), titre: titre('assurance'), partie,
      champs: [
        champ(k('ass'), 'text', 'Assureur'),
        champ(k('contrat'), 'text', 'N° de contrat'),
        champ(k('numsin'), 'text', 'N° de sinistre (s’il existe)'),
        champ(k('ag_nom'), 'text', 'Agent ou courtier : nom'),
        champ(k('ag_tel'), 'tel', 'Agent ou courtier : téléphone'),
        champ(k('ag_adr'), 'textarea', 'Agent ou courtier : adresse'),
      ],
    },
    {
      cle: k('situation'), titre: titre('situation'), partie,
      champs: [
        champ(k('habit'), 'radio', 'Le local est-il un local d’habitation ?', { options: OUI_NON }),
        champ(k('resil'), 'radio', 'Une résiliation du bail a-t-elle été demandée ?', { options: OUI_NON }),
        champ(k('meuble'), 'radio', 'Location meublée ou saisonnière ?', { options: OUI_NON }),
        champ(k('qual'), 'radio', qualite, { options: [['locataire', 'Locataire'], ['proprietaire', 'Propriétaire'], ['syndic', 'Syndic ou gérant']] }),
        champ(k('pr_nom'), 'text', 'Propriétaire : nom', { visible: locataire }),
        champ(k('pr_adr'), 'textarea', 'Propriétaire : adresse', { visible: locataire }),
        champ(k('pr_tel'), 'tel', 'Propriétaire : téléphone', { visible: locataire }),
        champ(k('occ'), 'radio', 'Le propriétaire est', {
          options: [['occupant', 'Occupant'], ['non_occupant', 'Non occupant']], visible: vaut(k('qual'), 'proprietaire'),
        }),
        champ(k('dom'), 'radio', 'Dommages subis ?', { options: OUI_NON }),
        champ(k('dom_nat'), 'textarea', 'Nature des dommages', {
          exemple: 'Exemple : plafond de la salle de bains taché, peinture qui cloque, parquet gonflé', visible: vaut(k('dom'), 'oui'),
        }),
      ],
    },
  ]
}

/** « Chez A (chez moi) » : le lieu de la partie s'il est connu (option de « Origine de la fuite »). */
const chez = (partie: PartieSignalEau, v: ValeursSignalEau): string => {
  const lieu = lieuPartie(v, partie)
  return lieu ? `Chez ${partie} (${lieu})` : `Chez ${partie}`
}

/**
 * Étapes du constat rempli par le résident (v2 buildConstatSteps), sans l'étape des photos. Comme dans la v2, la liste
 * ne dépend pas des réponses : ce qui en dépend (titres des parties, « Vous êtes », options de l'origine de la fuite,
 * champs conditionnels) se lit avec texteSignalEau, optionsChampSignalEau et champVisibleSignalEau.
 */
export function etapesSignalEau(_valeurs: ValeursSignalEau): EtapeSignalEau[] {
  return [
    {
      cle: 'sinistre', titre: 'Le sinistre',
      champs: [
        champ('s_adr', 'text', 'Adresse (numéro et rue)'),
        champ('s_cp', 'text', 'Code postal', { demi: true, clavier: 'numeric' }),
        champ('s_ville', 'text', 'Ville', { demi: true }),
        champ('s_date', 'date', 'Date du sinistre'),
        champ('s_type', 'radio', 'Type d’immeuble', {
          colonne: true, options: [['maison', 'Maison particulière'], ['copro', 'Immeuble en copropriété'], ['locatif', 'Immeuble locatif']],
        }),
        champ('s_moins10', 'radio', 'Immeuble de moins de 10 ans ?', { options: OUI_NON }),
      ],
    },
    {
      cle: 'syndic', titre: 'Syndic ou gérant',
      champs: [champ('syn_nom', 'text', 'Nom'), champ('syn_adr', 'textarea', 'Adresse'), champ('syn_tel', 'tel', 'Téléphone')],
    },
    ...etapesPartie('A', false),
    ...etapesPartie('B', false),
    {
      cle: 'cause', titre: 'Cause du sinistre',
      champs: [
        champ('c_rech', 'radio', 'Une recherche de fuite a-t-elle été faite ?', { options: OUI_NON }),
        champ('c_rech_par', 'text', 'Par qui ?', { visible: vaut('c_rech', 'oui') }),
        champ('c_ident', 'radio', 'La cause est-elle identifiée ?', { options: OUI_NON }),
        champ('c_rep', 'radio', 'La fuite est-elle réparée ?', { options: OUI_NON, visible: vaut('c_ident', 'oui') }),
        champ('c_orig', 'radio', 'Origine de la fuite', {
          colonne: true, options: (v) => [['A', chez('A', v)], ['B', chez('B', v)], ['ailleurs', 'Ailleurs']],
        }),
        champ('c_orig_prec', 'text', 'Préciser', { visible: vaut('c_orig', 'ailleurs') }),
      ],
    },
    {
      cle: 'nature', titre: 'Nature de la fuite', sousTitre: 'Plusieurs réponses possibles.',
      champs: [
        champ('n_canal', 'check', 'Canalisation'),
        champ('n_canal_t', 'radio', 'Canalisation', { options: [['commune', 'Commune'], ['privative', 'Privative']], visible: coche('n_canal') }),
        champ('n_canal_f', 'radio', 'Usage', { options: [['alimentation', 'Alimentation'], ['evacuation', 'Évacuation']], visible: coche('n_canal') }),
        champ('n_canal_a', 'radio', 'Accès', { options: [['accessible', 'Accessible'], ['non_accessible', 'Non accessible']], visible: coche('n_canal') }),
        champ('n_app', 'check', 'Appareil à effet d’eau'),
        champ('n_chen', 'check', 'Chéneaux ou gouttières'),
        champ('n_infil', 'check', 'Infiltrations'),
        champ('n_infil_t', 'checks', 'Infiltrations par', {
          options: [['toiture', 'Toiture'], ['terrasse', 'Terrasse'], ['facade', 'Façade'], ['fenetre', 'Fenêtre'], ['joint', 'Joint']],
          visible: coche('n_infil'),
        }),
        champ('n_gel', 'check', 'Gel'),
        champ('n_autre', 'check', 'Autre cause'),
        champ('n_autre_p', 'text', 'Préciser', { visible: coche('n_autre') }),
      ],
    },
    {
      cle: 'tiers', titre: 'Responsabilité d’un tiers',
      champs: [
        champ('t_oui', 'radio', 'Un entrepreneur, un installateur ou un vendeur est-il en cause ?', { options: OUI_NON }),
        champ('t_pq', 'textarea', 'Pourquoi ?', { visible: vaut('t_oui', 'oui') }),
        champ('t_nom', 'text', 'Nom', { visible: vaut('t_oui', 'oui') }),
        champ('t_adr', 'textarea', 'Adresse', { visible: vaut('t_oui', 'oui') }),
      ],
    },
    {
      cle: 'sign', titre: 'Signatures',
      champs: [champ('sig_lieu', 'text', 'Fait à', { demi: true }), champ('sig_date', 'date', 'Le', { demi: true })],
    },
    { cle: 'recap', titre: 'Récapitulatif et envoi', champs: [] },
  ]
}

/**
 * Étapes de la personne invitée par un lien à remplir une partie (v2 RECV_STEPS) : les trois étapes de cette partie,
 * où la question de la qualité se lit « Vous êtes », puis sa signature (tenue par l'écran, sans champ).
 */
export function etapesPartieInvitee(partie: PartieSignalEau, _valeurs: ValeursSignalEau): EtapeSignalEau[] {
  return [...etapesPartie(partie, true), { cle: 'recvsign', titre: 'Signature', champs: [] }]
}

/**
 * Réponses de départ (relecture du 07/12/2026) : l'adresse de l'immeuble, « immeuble en copropriété », le nom et
 * l'adresse du cabinet dans la rubrique du syndic. Rien d'autre ; une donnée vide n'est pas posée.
 */
export function valeursInitialesSignalEau(p: { adresseImmeuble: string; cabinetNom: string; cabinetAdresse: string }): ValeursSignalEau {
  const valeurs: Record<string, string> = {}
  const adresse = p.adresseImmeuble.trim()
  if (adresse) valeurs.s_adr = adresse
  valeurs.s_type = 'copro'
  const nom = p.cabinetNom.trim()
  if (nom) valeurs.syn_nom = nom
  const adresseCabinet = p.cabinetAdresse.trim()
  if (adresseCabinet) valeurs.syn_adr = adresseCabinet
  return valeurs
}

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')

/** Date du jour, heure locale (aaaa-mm-jj), comme `today()` de la v2. */
function dateDuJour(): string {
  const d = new Date()
  return `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`
}

/**
 * Réponses après le choix de l'origine du dégât (v2 startConstat) : l'origine, la partie du résident, la date des
 * signatures, et ce que la v2 déduit de ce choix (origine de la fuite chez B, qualité « syndic » de B et immeuble en
 * copropriété pour les parties communes, cause non identifiée si l'origine est inconnue). Ce sont des déductions de la
 * réponse du résident, pas un pré-remplissage venu du signalement.
 * `v` : réponses de départ d'un nouveau constat (valeursInitialesSignalEau) ; la v2 repartait d'un constat vide.
 * Origine inconnue de la v2 : réponses rendues telles quelles. Les réponses reçues ne sont jamais modifiées.
 */
export function choisirOrigineSignalEau(v: ValeursSignalEau, origine: string, aujourdhui: string = dateDuJour()): ValeursSignalEau {
  if (!estOrigine(origine)) return v
  const valeurs: Record<string, string | boolean | readonly string[]> = {
    ...v, origin: origine, me: ORIGINES_SIGNALEAU[origine].resident, sig_date: aujourdhui,
  }
  if (origine === 'voisin' || origine === 'chezmoi') valeurs.c_orig = 'B'
  if (origine === 'communes') {
    valeurs.s_type = 'copro'
    valeurs.b_qual = 'syndic'
    valeurs.c_orig = 'B'
  }
  if (origine === 'inconnu') valeurs.c_ident = 'non'
  return valeurs
}
