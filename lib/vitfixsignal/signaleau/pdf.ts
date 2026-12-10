// ── Vitfix Signal — constat Signal'Eau : remplissage du modèle d'origine ─────────────────────────────────────────
//
// Port de l'outil Signal'Eau (v2) : offData (réponses → rubriques du modèle), addrSinistre, partyAddr, et l'ordre et les
// conditions d'écriture de pdfConstatOfficiel (propriétaire si locataire, occupation si propriétaire, nature des
// dommages s'il y en a, précisions de la cause selon la réponse). Les zones et les cases sont celles du moteur existant
// (ZONES_CONSTAT_DDE, CASES_CONSTAT_DDE, identiques à OFF_L et OFF_BX de la v2), la partie B décalée comme dans la v2.
// planSignalEau (pur) dit QUOI écrire ; ecrireOperationsConstatDde l'écrit, dans le navigateur. Une réponse sans case
// dans le modèle n'en reçoit aucune. La `cle` d'un texte est l'identifiant de la question Signal'Eau d'où il vient
// (la première réponse écrite pour un texte composé) : l'écran s'en sert pour dire quelle réponse est coupée.

import { chargerModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'
import {
  CASES_CONSTAT_DDE, DECALAGE_B_CONSTAT_DDE, ecrireOperationsConstatDde,
  type DocumentConstatDde, type OperationConstatDde, type SignaturesConstatDde,
} from '@/lib/vitfixsignal/constat-dde/pdf'
import type { PartieSignalEau, ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'

/** Texte à écrire et question d'où il vient. */
interface Reponse { texte: string; cle: string }

/** Réponse en texte, sans ses espaces de bord ; '' si absente ou d'un autre type (case, liste). */
function reponse(v: ValeursSignalEau, cle: string): Reponse {
  const valeur = v[cle]
  return { texte: typeof valeur === 'string' ? valeur.trim() : '', cle }
}

/** Réponses non vides jointes (v2 `j` : « , ») ; la clé est celle de la première réponse écrite. */
function joindre(separateur: string, ...morceaux: readonly Reponse[]): Reponse {
  const ecrits = morceaux.filter((m) => m.texte)
  return { texte: ecrits.map((m) => m.texte).join(separateur), cle: ecrits[0]?.cle ?? '' }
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
 * rue (« rue de Paris »).
 */
function cpVilleDejaEcrits(rue: string, cp: string, ville: string): boolean {
  const r = mots(rue)
  return cp !== '' && motsEcrits(r, cp) && (ville === '' || motsEcrits(r, ville))
}

/**
 * Adresse du sinistre (v2 addrSinistre) : « numéro et rue, code postal ville », sans séparateur pour une partie vide,
 * sans répéter le code postal et la ville déjà écrits dans « numéro et rue ».
 */
function adresseSinistre(v: ValeursSignalEau): Reponse {
  const rue = reponse(v, 's_adr')
  const cp = reponse(v, 's_cp')
  const ville = reponse(v, 's_ville')
  if (cpVilleDejaEcrits(rue.texte, cp.texte, ville.texte)) return rue
  return joindre(', ', rue, joindre(' ', cp, ville))
}

/** Valeur traduite pour une case (tables de offData) ; '' hors table. */
function traduire(table: Readonly<Record<string, string>>, valeur: unknown): string {
  return typeof valeur === 'string' && Object.hasOwn(table, valeur) ? table[valeur] : ''
}

const QUALITES: Readonly<Record<string, string>> = { locataire: 'loc', proprietaire: 'prop', syndic: 'syndic' }
const OCCUPATIONS: Readonly<Record<string, string>> = { occupant: 'occ', non_occupant: 'nonocc' }
const USAGES_CANALISATION: Readonly<Record<string, string>> = { alimentation: 'alim', evacuation: 'evac' }
const ACCES_CANALISATION: Readonly<Record<string, string>> = { accessible: 'acc', non_accessible: 'nonacc' }
/** Natures de la fuite : case cochée dans les réponses → case du modèle, dans l'ordre de la v2. */
const NATURES: ReadonlyArray<readonly [string, string]> = [
  ['n_canal', 'canal'], ['n_app', 'appareil'], ['n_chen', 'cheneau'],
  ['n_infil', 'infil'], ['n_gel', 'gel'], ['n_autre', 'autre'],
]
const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})/

/**
 * Ce que la v2 écrit sur le modèle pour ces réponses, dans son ordre : sinistre et syndic, partie A, partie B, cause,
 * nature, tiers, lieu et date. Une réponse dont la condition n'est pas remplie (ex. propriétaire d'une partie qui n'est
 * pas locataire) n'est pas écrite, même gardée dans les réponses ; une réponse vide n'écrit rien.
 */
export function planSignalEau(v: ValeursSignalEau): OperationConstatDde[] {
  const plan: OperationConstatDde[] = []
  const ecrire = (zone: string, { texte, cle }: Reponse, dx = 0): void => {
    if (texte) plan.push({ genre: 'texte', cle, zone, texte, dx })
  }
  /** Coche la case de chaque valeur (une réponse ou une liste) qui en a une dans ce groupe (v2 `box`). */
  const cocher = (groupe: string, valeurs: unknown, dx = 0): void => {
    for (const valeur of Array.isArray(valeurs) ? valeurs : [valeurs]) {
      if (typeof valeur === 'string' && Object.hasOwn(CASES_CONSTAT_DDE[groupe], valeur)) {
        plan.push({ genre: 'case', groupe, valeur, dx })
      }
    }
  }

  ecrire('adresse', adresseSinistre(v))
  ecrire('syndic', joindre(', ', reponse(v, 'syn_nom'), reponse(v, 'syn_adr')))
  ecrire('syndictel', reponse(v, 'syn_tel'))
  const date = DATE_ISO.exec(reponse(v, 's_date').texte)
  if (date) plan.push({ genre: 'date-sinistre', jour: date[3], mois: date[2], annee: date[1] })
  cocher('type', v.s_type)
  cocher('neuf', v.s_moins10)

  for (const partie of ['A', 'B'] as const satisfies readonly PartieSignalEau[]) {
    const p = partie.toLowerCase()
    const r = (nom: string): Reponse => reponse(v, `${p}_${nom}`)
    const dxTexte = partie === 'B' ? DECALAGE_B_CONSTAT_DDE.texte : 0
    const dxCase = partie === 'B' ? DECALAGE_B_CONSTAT_DDE.cases : 0
    ecrire('nom', r('nom'), dxTexte)
    // v2 partyAddr : « même adresse que le sinistre » coché, l'adresse du sinistre ; sinon celle de la partie.
    ecrire('adr', v[`${p}_meme`] ? adresseSinistre(v) : r('adr'), dxTexte)
    ecrire('bat', r('bat'), dxTexte)
    ecrire('etage', r('etage'), dxTexte)
    ecrire('mail', r('mail'), dxTexte)
    ecrire('tel', r('tel'), dxTexte)
    ecrire('assureur', r('ass'), dxTexte)
    ecrire('contrat', r('contrat'), dxTexte)
    ecrire('sinistre', r('numsin'), dxTexte)
    ecrire('agent', r('ag_nom'), dxTexte)
    ecrire('agenttel', r('ag_tel'), dxTexte)
    ecrire('agentadr', r('ag_adr'), dxTexte)
    cocher('hab', v[`${p}_habit`], dxCase)
    cocher('resil', v[`${p}_resil`], dxCase)
    cocher('meuble', v[`${p}_meuble`], dxCase)
    const qualite = traduire(QUALITES, v[`${p}_qual`])
    cocher('qual', qualite, dxCase)
    cocher('dom', v[`${p}_dom`], dxCase)
    if (qualite === 'loc') ecrire('proprio', joindre(', ', r('pr_nom'), r('pr_adr'), r('pr_tel')), dxTexte)
    if (qualite === 'prop') cocher('occ', traduire(OCCUPATIONS, v[`${p}_occ`]), dxCase)
    if (v[`${p}_dom`] === 'oui') ecrire('domdesc', r('dom_nat'), dxTexte)
  }

  cocher('rech', v.c_rech)
  if (v.c_rech === 'oui') ecrire('rechqui', reponse(v, 'c_rech_par'))
  cocher('ident', v.c_ident)
  if (v.c_ident === 'oui') cocher('repar', v.c_rep)
  cocher('orig', v.c_orig)
  if (v.c_orig === 'ailleurs') ecrire('origprec', reponse(v, 'c_orig_prec'))
  const natures = NATURES.flatMap(([cle, nature]) => (v[cle] ? [nature] : []))
  cocher('nat', natures)
  if (natures.includes('canal')) {
    cocher('canal1', v.n_canal_t)
    cocher('canal2', traduire(USAGES_CANALISATION, v.n_canal_f))
    cocher('canal3', traduire(ACCES_CANALISATION, v.n_canal_a))
  }
  if (natures.includes('infil')) cocher('infil', v.n_infil_t)
  if (natures.includes('autre')) ecrire('autretxt', reponse(v, 'n_autre_p'))
  cocher('entr', v.t_oui)
  if (v.t_oui === 'oui') {
    ecrire('entrpq', reponse(v, 't_pq'))
    ecrire('entrnom', joindre(', ', reponse(v, 't_nom'), reponse(v, 't_adr')))
  }
  ecrire('faita', reponse(v, 'sig_lieu'))
  // v2 fr() : aaaa-mm-jj devient jj/mm/aaaa ; une autre écriture reste telle quelle.
  const signature = reponse(v, 'sig_date').texte
  const iso = DATE_ISO.exec(signature)
  if (signature) plan.push({ genre: 'date-signature', texte: iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : signature })
  return plan
}

/**
 * Constat rempli depuis les réponses Signal'Eau et les signatures tracées, dans le navigateur. Le modèle est celui que
 * la page a déjà préchargé (chargerModeleConstatDde : aucune autre requête). Lève « modele_indisponible » ou
 * « constat_non_cree » (codes seuls, jamais une valeur saisie).
 */
export async function remplirSignalEau(
  v: ValeursSignalEau, signatures: Readonly<SignaturesConstatDde> = {},
): Promise<DocumentConstatDde> {
  const modele = await chargerModeleConstatDde()
  return ecrireOperationsConstatDde(planSignalEau(v), signatures, modele)
}
