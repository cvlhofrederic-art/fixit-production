/**
 * Devis et factures rattachés aux chantiers d'une société BTP : rangement par chantier, devis encore libres, messages d'un
 * rattachement, statut en portugais. Règles pures, communes à l'écran actuel (components/dashboard/ChantiersBTPV2.tsx) et au
 * design final ; les lectures et les écritures sont dans hooks/dashboard/useDocumentsEtEmployes.ts.
 */

type TypeDocument = 'devis' | 'facture'

/** Devis encore libre, proposé par « Lier un devis ». Montant hors taxe, null s'il est inconnu. */
export interface DevisALier { id: string; numero: string; client_name: string; total_ht: number | null; status: string }

/** Devis ou facture rattaché à un chantier. */
export interface DocumentLie extends DevisALier { type: TypeDocument }

/** Documents rattachés, par identifiant de chantier. */
export type DocumentsParChantier = Record<string, DocumentLie[]>

/** Ligne de la table devis ou factures, lue par le navigateur ou par le serveur. */
export type LigneDocument = Readonly<Record<string, unknown>>

export const COLONNES_DOCUMENT = 'id, numero, client_name, total_ht_cents, status'

/** Nombre de devis proposés au plus, à l'import comme à la liaison. */
export const DEVIS_PROPOSES_MAX = 50

const enTexte = (valeur: unknown): string => (valeur ? String(valeur) : '')

const enDocument = (d: LigneDocument): DevisALier => ({
  id: String(d.id),
  numero: enTexte(d.numero),
  client_name: enTexte(d.client_name),
  total_ht: d.total_ht_cents == null ? null : Number(d.total_ht_cents) / 100,
  status: enTexte(d.status),
})

/** Devis et factures rattachés, rangés par chantier : les devis d'abord. Une ligne sans chantier est ignorée. */
export function grouperDocumentsLies(devis: readonly LigneDocument[], factures: readonly LigneDocument[]): DocumentsParChantier {
  const groupes: DocumentsParChantier = {}
  const ranger = (type: TypeDocument) => (d: LigneDocument) => {
    if (!d.chantier_id) return
    const chantierId = String(d.chantier_id)
    groupes[chantierId] ??= []
    groupes[chantierId].push({ ...enDocument(d), type })
  }
  devis.forEach(ranger('devis'))
  factures.forEach(ranger('facture'))
  return groupes
}

/** Devis proposés par « Lier un devis » (au plus 50, dans l'ordre reçu : les plus récents d'abord). */
export const devisALier = (lignes: readonly LigneDocument[]): DevisALier[] => lignes.slice(0, DEVIS_PROPOSES_MAX).map(enDocument)

/**
 * Ce que la suppression d'un chantier fait de ses documents, su avant de la demander : « facture » : le serveur la refusera ;
 * « devis » : ses devis seront déliés, pas supprimés (app/api/btp, décision du 29/11/2026) ; null : rien à dire. Une situation de
 * travaux, une retenue, un sous-traitant ou un document pour l'équipe la font refuser aussi : seul le serveur le sait.
 */
export function effetDeLaSuppression(documents: readonly DocumentLie[] = []): TypeDocument | null {
  if (documents.some(d => d.type === 'facture')) return 'facture'
  return documents.length > 0 ? 'devis' : null
}

/** Ce que les documents du tableau de bord disent de plus qu'une ligne de la table. */
export interface DetailsDocument {
  /** Objet du document, tel que saisi dans le devis ou la facture. */
  titre: string
  /** « AAAA-MM-JJ », ou '' si elle est inconnue. */
  date: string
  /** Genre d'une facture : 'acompte', 'avoir', 'situation' ou 'standard' ; '' si le document ne le dit pas. */
  genre: string
}

/**
 * Documents d'un chantier avec leur titre, leur date et leur genre : la table n'a pas ces colonnes, le tableau de bord les a déjà
 * lus. Un document qu'il n'a pas garde des champs vides.
 */
export function detaillerDocumentsLies(
  lies: readonly DocumentLie[], duTableauDeBord: readonly LigneDocument[],
): Array<DocumentLie & DetailsDocument> {
  const parId = new Map(duTableauDeBord.map(d => [d.id, d]))
  return lies.map(lie => {
    const document = parId.get(lie.id)
    return { ...lie, titre: enTexte(document?.docTitle), date: enTexte(document?.docDate), genre: enTexte(document?.factureSubType) }
  })
}

/** Issue du rattachement d'un devis à l'obra créée depuis lui. `motif` : refus du serveur, dans la langue de l'écran. */
export type IssueRattachement = { etat: 'lie' } | { etat: 'deja_rattache' } | { etat: 'refuse'; motif?: string }

/** Message de l'issue ; un brouillon sans numéro se dit « o orçamento » / « le devis », sans espace en trop. */
export function messageRattachementImporte(issue: IssueRattachement, numero: string, isPt: boolean): string {
  const ref = numero ? ` ${numero}` : ''
  if (issue.etat === 'lie') return isPt ? `Orçamento${ref} associado à obra` : `Devis${ref} lié au chantier`
  if (issue.etat === 'deja_rattache') {
    return isPt
      ? `O orçamento${ref} já está associado a outra obra e continua associado a ela.`
      : `Le devis${ref} est déjà lié à un autre chantier : il y reste lié.`
  }
  // Un motif du serveur (rôle sans droit de liaison…) remplace le renvoi vers « Associar orçamento », qu'il exclurait.
  if (issue.motif) return isPt ? `Obra criada, mas o orçamento${ref} não foi associado. ${issue.motif}` : `Chantier créé, mais le devis${ref} n’a pas été lié. ${issue.motif}`
  return isPt
    ? `Obra criada, mas o orçamento${ref} não foi associado: use « Associar orçamento ».`
    : `Chantier créé, mais le devis${ref} n’a pas été lié : utilisez « Lier un devis ».`
}

/**
 * Statut enregistré d'un devis ou d'une facture (anglais ou français selon l'origine), affiché en portugais :
 * [orçamento (masculin), fatura (féminin)]. La valeur enregistrée ne change pas ; un statut inconnu s'affiche tel quel.
 */
const STATUT_DOCUMENT_PT: Record<string, [string, string]> = {
  draft: ['Rascunho', 'Rascunho'], brouillon: ['Rascunho', 'Rascunho'],
  sent: ['Enviado', 'Enviada'], envoye: ['Enviado', 'Enviada'], envoyé: ['Enviado', 'Enviada'],
  pending: ['Pendente', 'Pendente'],
  accepted: ['Aceite', 'Aceite'], accepte: ['Aceite', 'Aceite'], accepté: ['Aceite', 'Aceite'],
  signed: ['Assinado', 'Assinada'], signe: ['Assinado', 'Assinada'], signé: ['Assinado', 'Assinada'],
  rejected: ['Recusado', 'Recusada'], refuse: ['Recusado', 'Recusada'], refusé: ['Recusado', 'Recusada'],
  cancelled: ['Anulado', 'Anulada'], annule: ['Anulado', 'Anulada'], annulé: ['Anulado', 'Anulada'],
  paid: ['Pago', 'Paga'], payee: ['Pago', 'Paga'], payée: ['Pago', 'Paga'],
  overdue: ['Em atraso', 'Em atraso'], en_retard: ['Em atraso', 'Em atraso'],
  refunded: ['Reembolsado', 'Reembolsada'], rembourse: ['Reembolsado', 'Reembolsada'],
}
export const statutDocumentPt = (statut: string, type: TypeDocument) => STATUT_DOCUMENT_PT[statut]?.[type === 'facture' ? 1 : 0] ?? statut
