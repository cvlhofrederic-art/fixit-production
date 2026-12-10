// ── Vitfix Signal — constat Signal'Eau : le modèle de questions ─────────────────────────────────────────────────
//
// Port de l'outil Signal'Eau (v2, page écrite sans framework) : ses étapes, les clés de ses champs, ses libellés et ses
// conditions d'affichage, repris tels quels (buildConstatSteps, partySteps, ORIG, startConstat). Sans l'étape des photos,
// ni les modes déclaration et contestation.
// Module pur, sans état global : ce que la v2 lisait dans l'état de la page (l'origine du dégât, la partie du résident)
// se lit dans les réponses `v` passées à etapesSignalEau, qui rend titres, libellés et options déjà résolus, en texte
// simple ; seules les conditions d'affichage restent des fonctions de `v`. La page de la personne invitée par un lien
// (la v2 testait `S.doc === 'recv'`) a sa propre fonction, etapesPartieInvitee.

import { estOrigineSignalEau, type CleOrigineSignalEau } from '@/lib/vitfixsignal/constat-dde/formes'

/** Réponses : clé du champ → texte ou choix, case cochée (booléen), ou liste des réponses d'un champ `checks`. */
export type ValeursSignalEau = Readonly<Record<string, string | boolean | readonly string[]>>

export type PartieSignalEau = 'A' | 'B'
/** Option d'une question à choix : [valeur enregistrée, libellé affiché]. */
export type OptionSignalEau = readonly [string, string]

export interface ChampSignalEau {
  id: string
  /** `check` : une case (booléen) ; `checks` : plusieurs réponses parmi les options (liste) ; `radio` : une seule. */
  type: 'text' | 'textarea' | 'check' | 'checks' | 'radio' | 'date' | 'tel' | 'email'
  libelle: string
  options?: readonly OptionSignalEau[]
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
  titre: string
  sousTitre?: string
  partie?: PartieSignalEau
  /** Vide pour les étapes tenues par l'écran (récapitulatif, signature de la personne invitée). */
  champs: readonly ChampSignalEau[]
}

/**
 * Origines du dégât (écran « D'où vient l'eau ? »), dans l'ordre de la v2 : lieu de chaque partie, partie du résident.
 * Clés : celles de CLES_ORIGINES_SIGNALEAU (constat-dde/formes.ts, module sans dépendance que la page du QR code charge),
 * ni plus ni moins (`satisfies` sur un objet littéral refuse une clé en trop ; garde de l'ordre :
 * tests/lib/vitfixsignal-constat-dde-formes.test.ts).
 */
/** Seul lieu qui se lit de la même façon par tous ; les autres sont vus de chez le résident. */
const PARTIES_COMMUNES = 'parties communes'

export const ORIGINES_SIGNALEAU = {
  voisin: { titre: 'De chez un voisin', A: 'chez moi', B: 'chez le voisin', resident: 'A' },
  communes: { titre: 'Des parties communes', A: 'chez moi', B: PARTIES_COMMUNES, resident: 'A' },
  chezmoi: { titre: 'De chez moi', A: 'chez le voisin', B: 'chez moi', resident: 'B' },
  inconnu: { titre: 'Je ne sais pas', A: '', B: '', resident: 'A' },
} as const satisfies Readonly<Record<CleOrigineSignalEau, { titre: string; A: string; B: string; resident: PartieSignalEau }>>

export type OrigineSignalEau = CleOrigineSignalEau

// Origine connue (clé de ORIGINES_SIGNALEAU) : le contrôle de formes.ts, rendu ici sous son nom (une seule copie).
export { estOrigineSignalEau }

/** Lieu d'une partie selon l'origine choisie (« chez moi », « parties communes »…) ; '' sans origine connue. */
function lieuPartie(v: ValeursSignalEau, partie: PartieSignalEau): string {
  return estOrigineSignalEau(v.origin) ? ORIGINES_SIGNALEAU[v.origin][partie] : ''
}

/** Partie tenue par le résident qui remplit le constat (`me`), A par défaut. */
export function partieResident(v: ValeursSignalEau): PartieSignalEau {
  return v.me === 'B' ? 'B' : 'A'
}

/** L'autre partie : celle du voisin ou du syndic. */
export function partieAutre(v: ValeursSignalEau): PartieSignalEau {
  return partieResident(v) === 'B' ? 'A' : 'B'
}

export function champVisibleSignalEau(champ: ChampSignalEau, v: ValeursSignalEau): boolean {
  return !champ.visible || champ.visible(v)
}

/** Une réponse : texte ou choix, case cochée, ou liste des réponses d'un champ `checks`. */
type ReponseSignalEau = ValeursSignalEau[string]

/** Réponse vide (texte vide, case décochée, aucun choix) : retirée des réponses gardées ou envoyées. */
export const reponseVideSignalEau = (valeur: ReponseSignalEau): boolean =>
  valeur === '' || valeur === false || (Array.isArray(valeur) && valeur.length === 0)

/**
 * Réponses affichées d'une liste d'étapes : [clé, réponse] des champs dont la condition d'affichage est remplie, sans les
 * réponses vides (règle de la saisie), dans l'ordre des étapes. Sert à la réponse envoyée par la personne invitée (sa
 * partie) et à ce qu'elle voit des déclarations du résident (projection d'un lien, constat-dde/liens.ts).
 */
export function reponsesVisiblesSignalEau(etapes: readonly EtapeSignalEau[], v: ValeursSignalEau): Array<[string, ReponseSignalEau]> {
  return etapes.flatMap((e) => e.champs).filter((c) => champVisibleSignalEau(c, v)).flatMap((c): Array<[string, ReponseSignalEau]> => {
    const valeur = v[c.id]
    return valeur === undefined || reponseVideSignalEau(valeur) ? [] : [[c.id, valeur]]
  })
}

/** Mots d'un texte, sans casse ; la ponctuation sépare, le trait d'union et l'apostrophe restent dans le mot. */
const mots = (texte: string): string[] => texte.toLocaleLowerCase('fr').split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean)

/** `morceau` (un ou plusieurs mots) est écrit dans `texte`, par mots entiers et à la suite. */
function motsEcrits(texte: readonly string[], morceau: string): boolean {
  const cherches = mots(morceau)
  if (cherches.length === 0) return false
  for (let i = 0; i + cherches.length <= texte.length; i++) {
    if (cherches.every((m, j) => texte[i + j] === m)) return true
  }
  return false
}

/**
 * Code postal (et ville, s'il y en a une) déjà écrits dans « numéro et rue », par mots entiers : c'est l'adresse
 * entière de l'immeuble, pré-remplie là (tâche 12). Le code postal est exigé : une ville seule peut être le nom de la
 * rue (« rue de Paris »). Seule copie de ce contrôle (revue finale de la branche, D1) : le PDF (signaleau/pdf.ts) et
 * l'adresse sur une ligne des écrans (message au voisin, page de l'invité, devis) s'en servent, pour ne pas répéter le
 * code postal et la ville. Les trois textes sont attendus sans espaces de bord.
 */
export function cpVilleDejaEcritsSignalEau(rue: string, cp: string, ville: string): boolean {
  const r = mots(rue)
  return cp !== '' && motsEcrits(r, cp) && (ville === '' || motsEcrits(r, ville))
}

/**
 * « titre de l'étape : question » de la réponse `cle`, pour la nommer à l'écran (réponse coupée dans le document,
 * réponse refusée par un lien) sans jamais montrer son identifiant ; null si la question n'est pas dans ces étapes.
 */
export function questionSignalEau(etapes: readonly EtapeSignalEau[], cle: string): string | null {
  for (const etape of etapes) {
    const trouve = etape.champs.find((c) => c.id === cle)
    if (trouve) return `${etape.titre} : ${trouve.libelle}`
  }
  return null
}

const OUI_NON: readonly OptionSignalEau[] = [['oui', 'Oui'], ['non', 'Non']]

type PrecisionsChamp = Omit<ChampSignalEau, 'id' | 'type' | 'libelle'>
function champ(id: string, type: ChampSignalEau['type'], libelle: string, precisions: PrecisionsChamp = {}): ChampSignalEau {
  return { id, type, libelle, ...precisions }
}
/** Visible si la réponse à `id` vaut `valeur` (v2 `eq`). */
const vaut = (id: string, valeur: string) => (v: ValeursSignalEau): boolean => v[id] === valeur
/** Visible si la case `id` est cochée. */
const coche = (id: string) => (v: ValeursSignalEau): boolean => Boolean(v[id])

/**
 * Qui lit les étapes : le résident (lieu de chaque partie vu de chez lui, « Vous êtes » pour sa partie), la personne
 * invitée qui remplit sa partie par un lien (« Vous êtes » pour celle-ci), ou personne en particulier — `neutre` :
 * déclarations du résident montrées à la personne invitée avant sa signature (arbitrage 41), sans « Vous êtes ». Hors
 * du regard du résident, aucun lieu vu de chez lui (« chez moi » serait faux pour un autre) : chaque partie est désignée
 * par sa lettre, « parties communes » excepté.
 */
type RegardSignalEau = 'resident' | 'invitee' | 'neutre'

/**
 * Lieu d'une partie selon l'origine choisie, pour qui lit : « chez moi » et « chez le voisin » sont vus de chez le
 * résident et ne sont montrés qu'à lui ; « parties communes » l'est à tous (tâche 16). '' sinon, ou sans origine connue.
 */
function lieuVu(v: ValeursSignalEau, partie: PartieSignalEau, regard: RegardSignalEau): string {
  const lieu = lieuPartie(v, partie)
  return regard === 'resident' || lieu === PARTIES_COMMUNES ? lieu : ''
}

/**
 * Les trois étapes d'une partie (v2 partySteps), titres et libellés résolus avec `v` et lus selon `regard`. La personne
 * invitée lit toujours « Vous êtes » pour sa partie ; le regard neutre, « Qualité » pour les deux.
 */
function etapesPartie(partie: PartieSignalEau, v: ValeursSignalEau, regard: RegardSignalEau): EtapeSignalEau[] {
  const k = (nom: string): string => `${partie.toLowerCase()}_${nom}`
  const lieu = lieuVu(v, partie, regard)
  const precision = lieu ? ` : ${lieu}` : ''
  const titre = (rubrique: string): string => `Partie ${partie}${precision} — ${rubrique}`
  const qualite = regard === 'invitee' || (regard === 'resident' && partieResident(v) === partie) ? 'Vous êtes' : 'Qualité'
  const locataire = vaut(k('qual'), 'locataire')
  return [
    {
      cle: k('identite'), titre: titre('identité'), partie,
      champs: [
        champ(k('nom'), 'text', 'Nom et prénom', { autocomplete: 'name' }),
        champ(k('meme'), 'check', 'Même adresse que le sinistre'),
        champ(k('adr'), 'textarea', 'Adresse', { visible: (valeurs) => !valeurs[k('meme')] }),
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

/** « Chez A (chez moi) » : le lieu de la partie s'il est connu, selon le regard (option de « Origine de la fuite »). */
const chez = (partie: PartieSignalEau, v: ValeursSignalEau, regard: RegardSignalEau): string => {
  const lieu = lieuVu(v, partie, regard)
  return lieu ? `Chez ${partie} (${lieu})` : `Chez ${partie}`
}

/**
 * Étapes du constat rempli par le résident (v2 buildConstatSteps), sans l'étape des photos. Titres, libellés et options
 * sont résolus avec `v` (lieu des parties selon l'origine, « Vous êtes » pour la partie du résident, « Qualité » pour
 * l'autre) : à rappeler quand l'origine ou la partie du résident change. Les conditions d'affichage se lisent avec
 * champVisibleSignalEau. Regard neutre : les mêmes étapes et les mêmes champs, sans lieu ni « Vous êtes » (déclarations
 * du résident montrées à la personne invitée).
 */
export function etapesSignalEau(v: ValeursSignalEau, regard: 'resident' | 'neutre' = 'resident'): EtapeSignalEau[] {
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
    ...etapesPartie('A', v, regard),
    ...etapesPartie('B', v, regard),
    {
      cle: 'cause', titre: 'Cause du sinistre',
      champs: [
        champ('c_rech', 'radio', 'Une recherche de fuite a-t-elle été faite ?', { options: OUI_NON }),
        champ('c_rech_par', 'text', 'Par qui ?', { visible: vaut('c_rech', 'oui') }),
        champ('c_ident', 'radio', 'La cause est-elle identifiée ?', { options: OUI_NON }),
        champ('c_rep', 'radio', 'La fuite est-elle réparée ?', { options: OUI_NON, visible: vaut('c_ident', 'oui') }),
        champ('c_orig', 'radio', 'Origine de la fuite', {
          colonne: true, options: [['A', chez('A', v, regard)], ['B', chez('B', v, regard)], ['ailleurs', 'Ailleurs']],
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
      // Relecture juridique de la tâche 16 (m3) : libellé du modèle, « vous paraît-il être à l'origine » : une opinion
      // du déclarant, jamais une mise en cause ; c'est ce que la personne invitée lit dans « Ce que {nom} a indiqué ».
      cle: 'tiers', titre: 'Tiers à l’origine du sinistre',
      champs: [
        // Correction du tour 1 : en regard neutre, la personne invitée lit ce que le déclarant a répondu ; « vous » y serait faux.
        champ('t_oui', 'radio', `Un entrepreneur, un installateur ou un vendeur ${regard === 'neutre' ? 'lui' : 'vous'} paraît-il être à l’origine du sinistre ?`, { options: OUI_NON }),
        champ('t_pq', 'textarea', 'Pourquoi ?', { visible: vaut('t_oui', 'oui') }),
        champ('t_nom', 'text', 'Nom', { visible: vaut('t_oui', 'oui') }),
        champ('t_adr', 'textarea', 'Adresse', { visible: vaut('t_oui', 'oui') }),
      ],
    },
    {
      cle: 'sign', titre: 'Signatures',
      champs: [champ('sig_lieu', 'text', 'Fait à', { demi: true }), champ('sig_date', 'date', 'Le', { demi: true })],
    },
    // « et document » : rien n'est envoyé à cette étape sans une action à part (lien, invitation, devis).
    { cle: 'recap', titre: 'Récapitulatif et document', champs: [] },
  ]
}

/**
 * Étapes de la personne invitée par un lien à remplir une partie (v2 RECV_STEPS) : les trois étapes de cette partie,
 * titres résolus avec `v` (l'origine reçue avec le lien) et question de la qualité libellée « Vous êtes », puis sa
 * signature (tenue par l'écran, sans champ).
 */
export function etapesPartieInvitee(partie: PartieSignalEau, v: ValeursSignalEau): EtapeSignalEau[] {
  return [...etapesPartie(partie, v, 'invitee'), { cle: 'recvsign', titre: 'Signature', champs: [] }]
}

/**
 * Étapes des déclarations du résident montrées à la personne invitée avant sa signature (arbitrage 41) : tout le constat
 * en regard neutre, sans les étapes de sa partie, ni les signatures (« Fait à » et « Le », que le résident remplit au
 * moment du PDF : arbitrage 43), ni le récapitulatif.
 */
export function etapesDeclareesSignalEau(partieInvitee: PartieSignalEau, v: ValeursSignalEau): EtapeSignalEau[] {
  return etapesSignalEau(v, 'neutre').filter((e) => e.partie !== partieInvitee && e.cle !== 'sign' && e.cle !== 'recap')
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
 * Précondition : appeler sur les réponses de départ (`valeursInitialesSignalEau`) ; changer d'origine repart de ces
 * réponses, sinon les déductions de l'origine précédente restent (la v2 repartait d'un constat vide).
 * Origine inconnue de la v2 : réponses rendues telles quelles. Les réponses reçues ne sont jamais modifiées.
 */
export function choisirOrigineSignalEau(v: ValeursSignalEau, origine: string, aujourdhui: string = dateDuJour()): ValeursSignalEau {
  if (!estOrigineSignalEau(origine)) return v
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
