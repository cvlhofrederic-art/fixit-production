// Émission directe d'un document (méthode pro 2026).
//
// Tire le numéro légal SEULEMENT à l'émission (un brouillon n'en consomme aucun,
// art. 242 nonies A I 2° CGI), fige le statut « envoye », persiste dans
// fixit_documents_<artisan> (dédup par id), retire des brouillons et synchronise
// la DB. Source unique du flux « Émettre l'acompte » (FacturesSection).
//
// Miroir de la logique saveAndSend du form BTP (DevisFactureFormBTP) — GARDER LES
// DEUX ALIGNÉS : mêmes clés localStorage, même statut, même sync.

import { stableDocId } from '@/lib/devis-utils'
import { placePourEmettre, StockageNavigateurPleinError } from '@/lib/emission-hors-serveur'
import { computeDocumentTotalHtCents } from '@/lib/devis-totals'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { ErroFaturaCertificada } from '@/lib/invoicexpress/erro-navegador'

export interface EmitDocumentOptions {
  /** Document prêt à émettre (brouillon scalé : acompte au %, TVA conservées). */
  payload: Record<string, unknown>
  /** Identifiant qui fait les clés du navigateur (`fixit_documents_<id>`) : TOUJOURS le compte connecté. */
  artisanId: string
  /**
   * Fiche sous laquelle le document est enregistré en base, quand elle diffère de `artisanId` : la fiche de la
   * SOCIÉTÉ pour un salarié invité d'une société BTP. Par défaut `artisanId`, c'est-à-dire le comportement de
   * toujours pour un artisan et pour un gérant (lib/documents/identite-documents.ts).
   */
  ficheId?: string
  /** Tire le numéro légal définitif (cf. lib/doc-number.fetchNextDocNumber). */
  getNumber: () => Promise<string>
  /** Sync DB (cf. lib/document-sync.syncDocumentSafe). Optionnel pour les tests. */
  sync?: (doc: Record<string, unknown>, artisanId: string) => unknown
  /** Documents déjà à l'écran : un brouillon « émission en cours » écrit sur un autre appareil y est retrouvé. */
  brouillonsConnus?: ReadonlyArray<object>
  /** Supprime de la base le brouillon « émission en cours » quand rien n'a été créé dans InvoiceXpress. */
  retirerDeLaBase?: (id: string) => void
  /** Horodatage injectable (tests). Défaut : maintenant. */
  nowIso?: string
  /**
   * Sociétés BTP : vérifier, AVANT de tirer le numéro, que le navigateur peut enregistrer le document. Stockage plein :
   * StockageNavigateurPleinError, aucun numéro consommé, rien d'écrit. Par défaut : ordre d'origine (artisan).
   */
  verifierPlaceAvantNumero?: boolean
  /**
   * Faturas certifiées (lib/invoicexpress/societes.ts) : émet le document dans InvoiceXpress à la place de `getNumber`
   * et rend les champs qu'il impose (numéro, date, données AT). Aucun numéro n'est alors tiré de la série locale.
   */
  emitirInvoiceXpress?: (doc: Record<string, unknown>) => Promise<Record<string, unknown> & { docNumber: string }>
}

/**
 * Refus de l'émission certifiée rendus avant toute création dans InvoiceXpress (lib/invoicexpress/erros.ts : contrôles
 * du document, de la série, du client ; droits et configuration du serveur).
 */
const REFUS_SANS_CREATION: ReadonlySet<string> = new Set([
  'nao_configurado', 'autenticacao', 'sem_invoicexpress', 'documento_invalido', 'nota_credito_nao_suportada',
  'linhas_negativas', 'sem_linhas', 'descricao_longa', 'linha_sem_designacao', 'taxa_inexistente', 'isencao_sem_motivo',
  'serie_nao_comunicada', 'serie_inexistente', 'cliente_sem_nome', 'cliente_nif_diferente', 'cliente_sem_nif',
  'adiantamento_sobre_fatura', 'aucun_droit',
])

/**
 * Origine d'une émission certifiée : type, sous-type, document source et rang d'un adiantamento. Sert à retrouver le
 * brouillon « émission en cours ». Ni le client, ni le montant, ni le pourcentage : modifiés entre deux essais, ils
 * doivent reprendre le MÊME identifiant, et InvoiceXpress rend alors la fatura déjà créée (ou le serveur la refuse)
 * au lieu d'en créer une seconde. Sans document source, client et montant seuls distinguent deux émissions.
 */
function origemDaEmissao(payload: Record<string, unknown>): string {
  const fontes = [payload.sourceDevisId ?? null, payload.sourceDevisNumber ?? null, payload.parentInvoiceNumber ?? null]
  return JSON.stringify([
    payload.docType ?? null, payload.factureSubType ?? null, ...fontes, payload.acompteOrdre ?? null,
    ...(fontes.some(Boolean) ? [] : [payload.clientName ?? null, computeDocumentTotalHtCents(payload)]),
  ])
}

function safeArray(raw: string | null): Array<Record<string, unknown>> {
  try {
    const v = JSON.parse(raw || '[]')
    return Array.isArray(v)
      ? v.filter((d): d is Record<string, unknown> => d != null && typeof d === 'object')
      : []
  } catch {
    return []
  }
}

export async function emitDocument(opts: EmitDocumentOptions): Promise<Record<string, unknown>> {
  const { payload, artisanId, getNumber, sync } = opts

  // Numéro définitif : tiré seulement si le doc n'en a pas (vide) ou porte un
  // numéro provisoire BR- (brouillon). Un numéro déjà légal n'est jamais réécrit.
  const provisional = String(payload.docNumber || '')
  const numeroATirer = !provisional || provisional.toUpperCase().startsWith('BR-')
  // Identité stable OBLIGATOIRE (UUID). buildAcomptePrefill pose id:undefined ;
  // sans id, la dédup localStorage (`d.id !== finalDoc.id`) supprimait tous les
  // docs sans id (un 2e acompte écrasait le 1er) ET la sync DB (onConflict='id')
  // ne persistait pas → l'acompte disparaissait de la liste Factures.
  const id = (payload.id as string) || stableDocId()
  const docsKey = `fixit_documents_${artisanId}`

  // Société BTP : place vérifiée AVANT de consommer un numéro du serveur. Avant, un stockage plein faisait échouer
  // l'écriture après coup : numéro perdu, trou dans la série.
  if (opts.verifierPlaceAvantNumero && numeroATirer && !placePourEmettre(docsKey, { ...payload, id })) {
    throw new StockageNavigateurPleinError()
  }

  // Fatura certifiée : numéro, date et données AT d'InvoiceXpress ; sinon numéro de la série locale du serveur.
  //
  // L'identifiant du document est la clé d'idempotence d'InvoiceXpress. Un brouillon marqué « émission en cours » est
  // donc enregistré AVANT l'appel : si l'émission échoue après la finalisation (réseau, QR, relecture), un nouveau clic
  // sur le même bouton retrouve ce brouillon par l'origine du document, réutilise son identifiant, et InvoiceXpress rend
  // la fatura déjà créée au lieu d'en créer une seconde, déclarée à l'AT et inconnue de Vitfix Pro.
  const draftsKey = `fixit_drafts_${artisanId}`
  let idEmissao = id
  let camposInvoiceXpress: (Record<string, unknown> & { docNumber: string }) | null = null
  if (numeroATirer && opts.emitirInvoiceXpress) {
    const origem = origemDaEmissao(payload)
    const brouillons = safeArray(localStorage.getItem(draftsKey))
    const connus = (opts.brouillonsConnus ?? []) as ReadonlyArray<Record<string, unknown>>
    const pendente = [...brouillons, ...connus].find(d => d.emissaoInvoiceXpressPendente === origem
      && typeof d.id === 'string' && d.id !== '' && !aNumeroDefinitif(d))
    idEmissao = pendente ? String(pendente.id) : id
    const enCours = {
      ...payload, id: idEmissao, docNumber: '', status: 'brouillon', emissaoInvoiceXpressPendente: origem,
      savedAt: opts.nowIso || new Date().toISOString(),
    }
    localStorage.setItem(draftsKey, JSON.stringify([...brouillons.filter(d => d.id !== idEmissao), enCours]))
    // En base AVANT l'appel : visible des autres appareils et comptes de la société, qui reprendront le même identifiant.
    await sync?.(enCours, opts.ficheId || artisanId)
    try {
      camposInvoiceXpress = await opts.emitirInvoiceXpress({ ...payload, id: idEmissao, docNumber: '', status: 'brouillon' })
    } catch (erreur) {
      // Refus AVANT toute création dans InvoiceXpress (série non communiquée, ligne refusée, configuration absente…) :
      // le brouillon que cet appel venait d'écrire n'a rien à reprendre, il est retiré. Un brouillon d'un essai
      // précédent, ou tout autre échec (réseau, InvoiceXpress injoignable), reste pour la reprise.
      if (!pendente && erreur instanceof ErroFaturaCertificada && REFUS_SANS_CREATION.has(erreur.codigo)) {
        localStorage.setItem(draftsKey, JSON.stringify(safeArray(localStorage.getItem(draftsKey)).filter(d => d.id !== idEmissao)))
        opts.retirerDeLaBase?.(idEmissao)
      }
      throw erreur
    }
    // Numéro déjà porté par un autre document du navigateur : la même fatura rendue une seconde fois, jamais enregistrée
    // en double.
    const numero = camposInvoiceXpress.docNumber
    if (safeArray(localStorage.getItem(docsKey)).some(d => d.docNumber === numero && d.id !== idEmissao)) {
      throw new ErroFaturaCertificada('ja_registada', `A fatura ${numero} já está registada no Vitfix Pro: nada foi duplicado.`)
    }
  }
  const docNumber = camposInvoiceXpress ? camposInvoiceXpress.docNumber : numeroATirer ? await getNumber() : provisional

  const now = opts.nowIso || new Date().toISOString()
  const { emissaoInvoiceXpressPendente: _marqueur, ...sansMarqueur } = payload
  const finalDoc: Record<string, unknown> = {
    ...sansMarqueur,
    ...(camposInvoiceXpress ?? {}),
    id: idEmissao,
    docNumber,
    status: 'envoye',
    savedAt: now,
    sentAt: now,
  }

  // Persistance : (ré)insère dans les documents émis (dédup par id), retire des brouillons.
  const docs = safeArray(localStorage.getItem(docsKey))
  localStorage.setItem(docsKey, JSON.stringify([...docs.filter(d => d.id !== finalDoc.id), finalDoc]))

  const drafts = safeArray(localStorage.getItem(draftsKey))
  localStorage.setItem(draftsKey, JSON.stringify(drafts.filter(d => d.id !== finalDoc.id)))

  // Le document part en base sous la fiche de la société pour un salarié invité, sous la sienne sinon : les deux
  // lectures du tableau de bord filtrent sur le propriétaire, pas sur l'auteur.
  sync?.(finalDoc, opts.ficheId || artisanId)
  return finalDoc
}
