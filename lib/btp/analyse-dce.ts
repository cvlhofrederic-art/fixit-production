/**
 * Analyse d'un dossier d'appel d'offres par l'assistant : ce qui lui est envoyé et ce qu'il rend. Logique pure, partagée par
 * l'écran actuel et par le design final.
 */

import type { Country } from '@/lib/config/companyTypes'
import { jourDe } from './painel'

/** `pending` : demande partie, réponse pas encore enregistrée. */
export type StatutAnalyse = 'pending' | 'done' | 'error'

/** Analyse enregistrée. `result` : la réponse telle quelle, ou `{ error }` ; sa forme n'est jamais garantie. */
export interface AnalyseDce {
  id: string
  titre: string
  country: Country
  projectType: string
  createdAt: string
  result?: Record<string, unknown>
  status: StatutAnalyse
}

/** Dossier tel qu'il se saisit. `lots` : un par ligne. */
export interface SaisieDossier {
  titre: string
  country: Country
  projectType: string
  description: string
  budget: string
  deadline: string
  lots: string
}

export const dossierVide = (country: Country): SaisieDossier => (
  { titre: '', country, projectType: '', description: '', budget: '', deadline: '', lots: '' })

// ── Types de projet ──────────────────────────────────────────────────────────

/** La valeur choisie, enregistrée et envoyée reste le libellé français. */
const TYPES_PROJET_PT: Record<string, string> = {
  'Rénovation': 'Renovação',
  'Gros œuvre': 'Estrutura e toscos',
  'Second œuvre': 'Especialidades e acabamentos',
  'VRD': 'Arruamentos e redes',
  'Électricité': 'Eletricidade',
  'Plomberie/CVC': 'Canalização/AVAC',
  'Peinture/Finitions': 'Pintura/Acabamentos',
  'Couverture/Étanchéité': 'Coberturas/Impermeabilização',
  'Démolition': 'Demolição',
  'Construction neuve': 'Construção nova',
}

export const TYPES_PROJET = Object.keys(TYPES_PROJET_PT)

/** Un type inconnu s'affiche tel qu'il est enregistré. */
export const libelleTypeProjet = (type: string, isPt: boolean): string => (isPt ? TYPES_PROJET_PT[type] ?? type : type)

// ── Demande ──────────────────────────────────────────────────────────────────

/** Les lots saisis, sans les lignes vides. */
export const lotsSaisis = (lots: string): string[] => lots.split('\n').filter(Boolean).map((lot) => lot.trim())

/**
 * Corps de la demande. `champDuLot` : nom donné à l'intitulé d'un lot. La route lit « intitule » ; l'écran actuel envoie
 * « designation », qu'elle ignore, et sa demande est donc refusée.
 */
export function demandeDAnalyse({ country, projectType, description, budget, deadline, lots }: SaisieDossier, champDuLot: 'intitule' | 'designation') {
  return {
    country, projectType, projectDescription: description, budget: Number.parseFloat(budget) || 0, deadline,
    lots: lotsSaisis(lots).map((lot, i) => ({ numero: String(i + 1), [champDuLot]: lot })),
  }
}

// ── Dossier prêt à partir ────────────────────────────────────────────────────

/** Bornes de la route /api/dce-analyse. */
export const DESCRIPTION_MAXIMALE = 5000
const LOTS_AU_PLUS = 50
const LOT_MAXIMAL = 300

/** Dossier sans espaces inutiles ni lignes vides : c'est lui qui part. */
export const dossierNet = (dossier: SaisieDossier): SaisieDossier => (
  { ...dossier, titre: dossier.titre.trim(), description: dossier.description.trim(), lots: dossier.lots.split('\n').map((lot) => lot.trim()).filter(Boolean).join('\n') })

/** Ce que la route refuserait, dans l'ordre du formulaire ; la date vide ou mal tapée est arrêtée ici aussi. */
const FAUTES: readonly { champ: keyof SaisieDossier; en: (dossier: SaisieDossier) => boolean; pt: string; fr: string }[] = [
  { champ: 'titre', en: ({ titre }) => titre === '', pt: 'Indique o título do concurso', fr: "Indiquez le titre de l'appel d'offres" },
  { champ: 'projectType', en: ({ projectType }) => projectType === '', pt: 'Escolha o tipo de projeto', fr: 'Choisissez le type de projet' },
  { champ: 'budget', en: ({ budget }) => (Number(budget) || 0) <= 0, pt: 'Indique o orçamento estimado', fr: 'Indiquez le budget estimé' },
  { champ: 'deadline', en: ({ deadline }) => !jourDe(deadline)?.startsWith('20'), pt: 'Indique a data limite de entrega', fr: 'Indiquez la date limite de remise' },
  { champ: 'description', en: ({ description }) => description === '', pt: 'Descreva o projeto', fr: 'Décrivez le projet' },
  { champ: 'lots', en: ({ lots }) => lotsSaisis(lots).length === 0, pt: 'Indique pelo menos um lote', fr: 'Indiquez au moins un lot' },
  { champ: 'lots', en: ({ lots }) => lotsSaisis(lots).length > LOTS_AU_PLUS, pt: `Indique ${LOTS_AU_PLUS} lotes, no máximo`, fr: `Indiquez ${LOTS_AU_PLUS} lots au plus` },
  { champ: 'lots', en: ({ lots }) => lotsSaisis(lots).some((lot) => lot.length > LOT_MAXIMAL), pt: 'Encurte o nome do lote mais longo', fr: 'Raccourcissez le nom du lot le plus long' },
]

/** Le premier champ à corriger avant l'envoi, et la raison à montrer. */
export function fauteDuDossier(dossier: SaisieDossier, isPt: boolean): { champ: keyof SaisieDossier; message: string } | undefined {
  const net = dossierNet(dossier)
  const faute = FAUTES.find(({ en }) => en(net))
  return faute && { champ: faute.champ, message: isPt ? faute.pt : faute.fr }
}

// ── Analyse prête à montrer ──────────────────────────────────────────────────

/** `interrompue` : la page qui attendait la réponse a été fermée ; personne ne l'enregistrera plus. */
export type EtatAnalyse = 'enCours' | 'interrompue' | 'terminee' | 'erreur'

export interface AnalyseLue {
  id: string
  titre: string
  pays: Country | null
  type: string
  /** Jour de la demande, null si illisible. */
  jour: Date | null
  etat: EtatAnalyse
  result: unknown
}

/** La route abandonne après une minute et demie. */
const ATTENTE_MAXIMALE = 10 * 60_000

const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

function etatDe(statut: unknown, jour: Date | null, maintenant: number): EtatAnalyse {
  if (statut === 'done') return 'terminee'
  if (statut === 'error') return 'erreur'
  return jour && maintenant - jour.getTime() <= ATTENTE_MAXIMALE ? 'enCours' : 'interrompue'
}

function lireAnalyse(ligne: Record<string, unknown>, maintenant: number): AnalyseLue {
  const creee = new Date(enTexte(ligne.createdAt))
  const jour = Number.isNaN(creee.getTime()) ? null : creee
  const pays = ligne.country === 'PT' || ligne.country === 'FR' ? ligne.country : null
  return { id: enTexte(ligne.id), titre: enTexte(ligne.titre), pays, type: enTexte(ligne.projectType), jour, etat: etatDe(ligne.status, jour, maintenant), result: ligne.result }
}

/** Toutes, de la plus récente à la plus ancienne. `maintenant` : en millisecondes. */
export function lireAnalyses(lignes: readonly unknown[], maintenant: number): AnalyseLue[] {
  return lignes.filter((ligne): ligne is Record<string, unknown> => typeof ligne === 'object' && ligne !== null)
    .map((ligne) => lireAnalyse(ligne, maintenant)).sort((a, b) => (b.jour?.getTime() ?? 0) - (a.jour?.getTime() ?? 0))
}

/** Raisons d'échec de la route, en portugais ; elle ne les écrit qu'en français. */
const RAISONS_PT: Readonly<Record<string, string>> = {
  "L'analyse par IA est indisponible pour le moment. Réessayez plus tard.": 'A análise com IA está indisponível de momento. Tente mais tarde.',
  'Réponse vide du modèle IA. Réessayez.': 'A IA não respondeu. Tente novamente.',
  'Réponse IA mal formatée. Réessayez.': 'A resposta da IA não pôde ser lida. Tente novamente.',
  'Erreur interne. Réessayez dans quelques instants.': 'Erro interno. Tente novamente dentro de momentos.',
  'Réservé aux comptes de société': 'Reservado às contas de empresa',
}

/** Pourquoi une analyse a échoué, en mots compréhensibles : ni panne de réseau brute, ni nom de champ de la route. */
export function raisonDeLErreur(result: unknown, isPt: boolean): string {
  const brute = typeof result === 'object' && result !== null && 'error' in result ? enTexte(result.error).replaceAll('’', "'") : ''
  if (/^\w*Error\b/.test(brute)) return isPt ? 'A ligação foi interrompida antes da resposta. Tente novamente.' : 'La connexion a été coupée avant la réponse. Réessayez.'
  if (brute.startsWith('Too many')) return isPt ? 'Demasiados pedidos seguidos. Aguarde um minuto.' : "Trop de demandes à la suite. Attendez une minute."
  if (brute in RAISONS_PT) return isPt ? RAISONS_PT[brute] : brute
  return isPt ? 'A análise falhou. Inicie uma nova.' : "L'analyse a échoué. Lancez-en une nouvelle."
}
