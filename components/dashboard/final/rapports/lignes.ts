import { dateValide } from '@/lib/agenda/dates'
import type { FacturePainel } from '@/lib/btp/painel'
import { normalizeForSearch } from '@/lib/fuzzy-match'
import type { RapportIntervention, StatutRapport } from '@/lib/rapports-intervention'
import { rattachementAuxChantiers } from '@/lib/rentabilite/ca-chantier'
import type { SavedDocument } from '@/lib/types'
import type { TonStatut } from '../commun/Etiquettes'
import type { Obra } from '../commun/useObras'

interface NomDuStatut {
  pt: string
  fr: string
  ton: TonStatut
}

/** Les statuts d'un rapport, dans l'ordre de la liste à choix. */
export const STATUTS: Readonly<Record<StatutRapport, NomDuStatut>> = {
  termine: { pt: 'Concluído', fr: 'Terminé', ton: 'ok' },
  en_cours: { pt: 'Em curso', fr: 'En cours', ton: 'yel' },
  a_reprendre: { pt: 'A retomar', fr: 'À reprendre', ton: 'warn' },
  sous_garantie: { pt: 'Em garantia', fr: 'Sous garantie', ton: 'info' },
}

/** Nom et couleur d'un statut enregistré ; absent s'il n'est pas l'un des quatre (« brouillon », donnée ancienne). */
export const statutConnu = (statut: string | undefined): NomDuStatut | undefined => STATUTS[statut as StatutRapport]

/** Une ligne du tableau. Un rapport de l'assistant n'a ni référence, ni date, et le client peut manquer : texte vide. */
export interface LigneRapport {
  id: string
  reference: string
  /** Ce qui nomme le rapport quand il n'a pas de numéro : son client, son motif, ou le mot « Rapport ». */
  nom: string
  /** « CH-001 », si le devis ou la facture du rapport porte un chantier connu. */
  numero?: string
  /** Travaux dont il s'agit : ils donnent l'icône. */
  objet: string
  client: string
  motif: string
  /** « AAAA-MM-JJ ». */
  jour?: string
  statut: string
  ton: TonStatut
  termine: boolean
  envoye: boolean
  rapport: RapportIntervention
}

/**
 * Trouve le chantier d'un rapport : celui que porte le devis ou la facture qu'il nomme. Le rapport n'en a pas lui-même, et
 * le nom de son client ne suffirait pas à le deviner.
 */
export function chantierDesRapports(documents: readonly SavedDocument[], obras: readonly Obra[]): (rapport: RapportIntervention) => Obra | undefined {
  const parCle = new Map<string, FacturePainel>()
  for (const document of documents as readonly FacturePainel[]) {
    // Deux copies d'un même document : celle qui dit son chantier l'emporte.
    for (const cle of [document.id, document.docNumber]) if (cle && !parCle.get(cle)?.chantierId) parCle.set(cle, document)
  }
  const parId = new Map(obras.map((obra) => [obra.id, obra]))
  // Sans nom de client, la règle commune ne retient que le chantier écrit sur le document.
  const rattacher = rattachementAuxChantiers(obras.map(({ id }) => ({ id })))
  return ({ linkedDevisId, linkedFactureId, refDevisFact }) => {
    const chantiers = [linkedDevisId, linkedFactureId, refDevisFact].map((cle) => rattacher({ chantierId: parCle.get(cle || '')?.chantierId }).chantierId)
    return parId.get(chantiers.find(Boolean) ?? '')
  }
}

/**
 * Travaux ou matériaux, un par ligne. L'assistant peut les ranger en un seul texte, comme il les a reçus : lu comme une
 * liste, il ferait tomber la fenêtre et le PDF.
 */
const enListe = (lignes: unknown): string[] => {
  if (Array.isArray(lignes)) return lignes.map((ligne) => String(ligne ?? ''))
  return typeof lignes === 'string' ? lignes.split('\n') : []
}

function ligneDuRapport(rapport: RapportIntervention, obra: Obra | undefined, numeros: ReadonlyMap<string, string>, isPt: boolean): LigneRapport {
  const { id, rapportNumber, clientName, motif, interventionDate, status, sentStatus } = rapport
  const connu = statutConnu(status)
  return {
    id, reference: rapportNumber || '', nom: rapportNumber || clientName || motif || (isPt ? 'Relatório' : 'Rapport'),
    numero: obra && numeros.get(obra.id), objet: obra?.titre || motif || '', client: clientName || '', motif: motif || '',
    jour: interventionDate && dateValide(interventionDate) ? interventionDate : undefined,
    statut: connu ? connu[isPt ? 'pt' : 'fr'] : status || '', ton: connu?.ton ?? 'mute', termine: status === 'termine',
    envoye: sentStatus === 'envoye',
    rapport: { ...rapport, travaux: enListe(rapport.travaux), materiaux: enListe(rapport.materiaux) },
  }
}

/** Rapports du compte, l'intervention la plus récente d'abord ; ceux qui n'ont pas de date viennent à la fin. */
export function lignesDesRapports(
  rapports: readonly RapportIntervention[], chantierDe: ReturnType<typeof chantierDesRapports>, numeros: ReadonlyMap<string, string>, isPt: boolean,
): LigneRapport[] {
  return rapports.map((rapport) => ligneDuRapport(rapport, chantierDe(rapport), numeros, isPt))
    .sort((a, b) => (b.jour ?? '').localeCompare(a.jour ?? '') || b.reference.localeCompare(a.reference))
}

/** Lignes dont la référence, le client, le motif ou le numéro de chantier contient ce texte, sans tenir compte des accents. */
export function chercher(lignes: readonly LigneRapport[], texte: string): readonly LigneRapport[] {
  const cherche = normalizeForSearch(texte)
  return lignes.filter(({ reference, client, motif, numero = '' }) => normalizeForSearch([reference, client, motif, numero].join(' ')).includes(cherche))
}

/**
 * Tiret ou puce en tête de ligne, comme on les tape dans une liste : le PDF met déjà les siens. Un moins collé à un chiffre
 * (« -5 °C ») reste.
 */
const PUCE = /^\s*(?:[-–—*•·▪]\s+|[•·▪]|[-–—](?=\p{L}|$))/u

/** Assemble une phrase dont un mot peut manquer : un rapport de l'assistant n'a pas de numéro. */
export const enPhrase = (...mots: readonly (string | false | undefined)[]): string => mots.filter(Boolean).join(' ')

/** Travaux ou matériaux tels que le rapport les garde. */
export const sansPuces = (lignes: readonly string[] | undefined): string[] => (lignes ?? []).map((ligne) => ligne.replace(PUCE, ''))
