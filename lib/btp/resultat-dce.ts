/**
 * Réponse de l'analyse d'un dossier d'appel d'offres, prête à montrer. La consigne donnée à l'assistant décrit huit sections,
 * mais rien ne garantit leur forme : un texte à la place d'une liste, un objet de plus, une section vide. Tout devient ici des
 * puces de texte ; ce qui ne se lit pas disparaît, rien ne lève d'erreur.
 */

import { jourDe } from './painel'

type Objet = Readonly<Record<string, unknown>>
const estObjet = (valeur: unknown): valeur is Objet => typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

/** Mots devant une puce que son texte seul n'expliquerait pas (« 5 % », « 1 an »), par nom de champ de la réponse. */
const LIBELLES: Readonly<Record<string, readonly [pt: string, fr: string]>> = {
  nature: ['Natureza', 'Nature'],
  localisation: ['Localização', 'Localisation'],
  complexite: ['Complexidade', 'Complexité'],
  risquesPrincipaux: ['Risco', 'Risque'],
  criteresProbables: ['Critério provável', 'Critère probable'],
  certifications: ['Certificação', 'Certification'],
  remise: ['Entrega', 'Remise'],
  validiteOffre: ['Validade da proposta', "Validité de l'offre"],
  executionEstimee: ['Execução estimada', 'Exécution estimée'],
  garanties: ['Garantia', 'Garantie'],
  pointsVigilance: ['A vigiar', 'À surveiller'],
  axeTechnique: ['Técnica', 'Technique'],
  axePrix: ['Preço', 'Prix'],
  axeDelais: ['Prazos', 'Délais'],
  coherenceBPU: ['Preços unitários', 'Prix unitaires'],
  anomaliesPrix: ['Preço a verificar', 'Prix à vérifier'],
  margeRecommandee: ['Margem recomendada', 'Marge recommandée'],
  risquesFinanciers: ['Risco financeiro', 'Risque financier'],
  lotsAExternaliser: ['A subcontratar', 'À sous-traiter'],
  documentRequis: ['Documento exigido', 'Document requis'],
  precautions: ['Precaução', 'Précaution'],
  forces: ['Ponto forte', 'Point fort'],
  faiblesses: ['Ponto fraco', 'Point faible'],
  actionsAmelioratrices: ['A melhorar', 'À améliorer'],
  noteGlobale: ['Pontuação global', 'Note globale'],
  probabiliteGain: ['Probabilidade', 'Probabilité'],
}

/** La consigne impose ces quatre mots français, même pour une réponse en portugais. */
const COMPLEXITES_PT: ReadonlyMap<string, string> = new Map([['faible', 'baixa'], ['moyenne', 'média'], ['élevée', 'elevada'], ['très élevée', 'muito elevada']])

/** Champs qui se lisent ensemble, en une seule puce : « Garantie : retenue de garantie, 5 %, 1 an ». */
const EN_UNE_PUCE: ReadonlySet<string> = new Set(['garanties'])
/** Repères internes, les mêmes sur chaque ligne : ils ne disent rien au lecteur. */
const IGNORES: ReadonlySet<string> = new Set(['statut', 'obligatoire'])
/** Au-delà, la réponse n'est plus celle qui a été demandée. */
const PROFONDEUR_MAXIMALE = 4

/** Un texte ou un nombre, sur une ligne, sans tiret de liste ni gras (« **Prix** ») ; une date ISO seule devient « 08/01/2030 ». */
function enTexte(valeur: unknown): string {
  if (typeof valeur === 'number') return Number.isFinite(valeur) ? String(valeur).replace('.', ',') : ''
  if (typeof valeur !== 'string') return ''
  // Un tiret collé n'est pas une puce : « -5 % » resterait « 5 % ».
  const texte = valeur.replaceAll('**', '').replace(/\s+/g, ' ').trim().replace(/^(?:•|[-–*] )/, '').trim()
  return texte.length === 10 && jourDe(texte) ? texte.split('-').reverse().join('/') : texte
}

const deuxPoints = (isPt: boolean): string => (isPt ? ': ' : ' : ')
const valeursUtiles = (objet: Objet): [cle: string, valeur: unknown][] => Object.entries(objet).filter(([cle]) => !IGNORES.has(cle))

/**
 * Un élément de liste, ou un groupe de champs, tient en une puce : « Planning : Gantt détaillé · jalons, marges ». Après un
 * libellé, de simples virgules : « Critère probable : prix, 40 % ».
 */
function enUnePuce(valeur: unknown, isPt: boolean, profondeur: number, libellee = false): string {
  const groupe = Array.isArray(valeur)
  if (!groupe && !estObjet(valeur)) return enTexte(valeur)
  if (profondeur >= PROFONDEUR_MAXIMALE) return ''
  const champs: unknown[] = groupe ? valeur : valeursUtiles(valeur).map(([, champ]) => champ)
  const mots = champs.map((champ) => enUnePuce(champ, isPt, profondeur + 1)).filter(Boolean)
  if (groupe || libellee || mots.length < 2) return mots.join(', ')
  return mots[0] + deuxPoints(isPt) + mots.slice(1).join(' · ')
}

/** Puces d'une valeur de n'importe quelle forme. `cle` : nom du champ d'où elle vient. */
function pucesDe(valeur: unknown, isPt: boolean, cle = '', profondeur = 0): string[] {
  if (profondeur >= PROFONDEUR_MAXIMALE) return []
  const libelle = LIBELLES[cle]?.[isPt ? 0 : 1]
  const enPuce = (element: unknown) => {
    const texte = enUnePuce(element, isPt, profondeur + 1, libelle !== undefined)
    return isPt && cle === 'complexite' ? COMPLEXITES_PT.get(texte.toLowerCase()) ?? texte : texte
  }
  if (estObjet(valeur) && !EN_UNE_PUCE.has(cle)) return valeursUtiles(valeur).flatMap(([champ, contenu]) => pucesDe(contenu, isPt, champ, profondeur + 1))
  const lignes: unknown[] = typeof valeur === 'string' ? valeur.split('\n') : [valeur].flat()
  return lignes.map(enPuce).filter(Boolean).map((texte) => (libelle ? libelle + deuxPoints(isPt) + texte : texte))
}

// ── Notes ────────────────────────────────────────────────────────────────────

const surCent = (nombre: number): number | null => (nombre >= 0 && nombre <= 100 ? nombre : null)

/** Note sur 100, écrite « 66 », « 66/100 » ou en nombre. Null si elle ne se lit pas. */
function noteDe(valeur: unknown): number | null {
  if (typeof valeur === 'number') return surCent(Math.round(valeur))
  const lue = typeof valeur === 'string' ? /^(\d{1,3})(?:[.,]\d+)?(?:\/100|%)?$/.exec(valeur.replace(/\s/g, '')) : null
  return lue ? surCent(Number(lue[1])) : null
}

export interface Probabilite {
  /** Ce que l'assistant a écrit, s'il tient dans une carte ; sinon le nombre qui s'y lit. */
  texte: string
  /** Sur 100 ; null s'il n'y a pas de nombre, ou plusieurs (« 40 à 50 % »). */
  part: number | null
}

/** « 48 % », « Environ 48 % si… » : le nombre vient d'abord. Dans « Élevée si le prix baisse de 5 % », il dit autre chose. */
const EN_POURCENTAGE = /^\D{0,14}[\d.,]+ ?(?:%|$)/
/** Au-delà, le texte ne tient pas en grand dans une carte. */
const TEXTE_COURT = 14

function probabiliteDe(valeur: unknown): Probabilite | null {
  const texte = typeof valeur === 'number' ? `${enTexte(valeur)} %` : enTexte(valeur)
  const nombres = texte.match(/\d+(?:[.,]\d+)?/g) ?? []
  const part = nombres.length === 1 && EN_POURCENTAGE.test(texte) ? surCent(Number(nombres[0].replace(',', '.'))) : null
  if (texte.length > TEXTE_COURT) return part === null ? null : { texte: `${enTexte(part)} %`, part }
  return texte ? { texte, part } : null
}

// ── Résultat ─────────────────────────────────────────────────────────────────

/** Sections de la réponse, dans l'ordre où elles se montrent. */
export const SECTIONS_DU_RESULTAT = [
  'analyseMarche', 'exigencesAdministratives', 'strategieReponse', 'memoireTechnique', 'analyseFinanciere', 'sousTraitance', 'checklistPreDepot', 'scoring',
] as const
export type SectionDuResultat = (typeof SECTIONS_DU_RESULTAT)[number]

export interface ResultatLu {
  /** Note globale sur 100. */
  note: number | null
  probabilite: Probabilite | null
  /** Sans les sections vides. */
  sections: { cle: SectionDuResultat; puces: string[] }[]
}

/** Une note montrée dans sa carte ne se répète pas en puce ; une note illisible, ou une probabilité longuement expliquée, si. */
function sansLesNotes(scoring: unknown, { note, probabilite }: Omit<ResultatLu, 'sections'>): unknown {
  if (!estObjet(scoring)) return scoring
  const { noteGlobale, probabiliteGain, ...reste } = scoring
  return {
    ...(note === null && { noteGlobale }),
    ...(probabilite?.texte !== enTexte(probabiliteGain) && typeof probabiliteGain === 'string' && { probabiliteGain }),
    ...reste,
  }
}

/** Lit la réponse enregistrée, quelle que soit sa forme. */
export function lireResultat(result: unknown, isPt: boolean): ResultatLu {
  const reponse: Objet = estObjet(result) ? result : {}
  const scoring: Objet = estObjet(reponse.scoring) ? reponse.scoring : {}
  const notes = { note: noteDe(scoring.noteGlobale), probabilite: probabiliteDe(scoring.probabiliteGain) }
  const sections = SECTIONS_DU_RESULTAT.map((cle) => ({ cle, puces: pucesDe(cle === 'scoring' ? sansLesNotes(reponse.scoring, notes) : reponse[cle], isPt) }))
  return { ...notes, sections: sections.filter(({ puces }) => puces.length > 0) }
}
