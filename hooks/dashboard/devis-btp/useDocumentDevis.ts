'use client'

import { useState, useRef } from 'react'
import { stableDocId } from '@/lib/devis-utils'
import { aNumeroDefinitif, estDocumentEmis } from '@/lib/documents/liste-effective'
import { dateDuDocument } from '@/lib/documents/date-facture'
import type { DocumentInitial, LanguesDevis } from './types'

/**
 * Document ouvert : type, numéro, identité, titre, dates et délais, chantier.
 *
 * Identité : UUID stable (stableDocId, lib/devis-utils). Un brouillon n'a PAS de numéro (numéro légal tiré à la
 * validation seulement, useNumeroDevis) ; l'identité de la ligne EST l'id, donc deux brouillons ne s'écrasent jamais.
 */
export function useDocumentDevis({ initialData, initialDocType, today, tx }: {
  initialData: DocumentInitial; initialDocType: 'devis' | 'facture'; today: string; tx: LanguesDevis['tx']
}) {
  const [docType, setDocType] = useState<'devis' | 'facture'>(
    (initialData?.docType as 'devis' | 'facture') || initialDocType
  )
  // Numéro de document : initialement vide ou hérité de initialData. La séquence
  // continue (RPC `next_doc_number`) est appelée à la première sauvegarde via
  // `fetchDocNumber()`. Évite : doublons localStorage entre devices, trous dans
  // la séquence (art. 242 nonies A I 2° CGI), préfixes mélangés DEV/FACT.
  const [docNumber, setDocNumber] = useState<string>(initialData?.docNumber || '')
  // Document émis, ou déjà au numéro d'une série (DEV, FACT…) : son type ne change plus (25/12/2026). L'onglet faisait
  // d'un devis validé une facture à son numéro, à sa date et à sa place. Statut lu sur le document ouvert : choisir le
  // sous-type « Acompte » vide le numéro.
  const typeFige = estDocumentEmis(initialData) || aNumeroDefinitif({ docNumber })
  /** Onglet de l'autre type quand celui du document est figé : grisé, la raison au survol. Un ancien avoir (type « avoir ») vaut facture. */
  const ongletFige = (type: 'devis' | 'facture') => (typeFige && (docType === 'devis') !== (type === 'devis')
    ? { disabled: true, title: tx('Document déjà numéroté ou envoyé : son type ne change plus. Pour facturer un devis, utilisez « Facturer » dans la liste.') }
    : {})
  /**
   * Onglets : l'autre type est un autre document, avec son identifiant et sa date. Avec un seul identifiant, le brouillon
   * de devis enregistré remplaçait celui de la facture au rechargement (la liste réunit devis et factures par identifiant).
   */
  const changerDeType = (type: 'devis' | 'facture') => {
    if ((docType === 'devis') !== (type === 'devis')) {
      setDocId(autreDoc.id)
      // Brouillon de devis d'un autre jour : la facture se date du jour (antidatage interdit, initialBtpDocDate).
      setDocDate(autreDoc.date ?? (type === 'facture' ? today : docDate))
      setAutreDoc({ id: docId, date: docDate })
    }
    setDocType(type)
  }
  /**
   * Chantier auquel ce document est rattaché (colonne `chantier_id`, migration 060).
   *
   * Jusqu'au 26/11/2026 ce formulaire ignorait entièrement ce champ. Or `buildPayload` est une liste explicite :
   * tout champ absent est perdu à l'enregistrement, et l'upsert de `/api/devis/sync` écrit la ligne ENTIÈRE. Un
   * devis rattaché depuis l'écran Chantiers était donc DÉLIÉ en silence à la première retouche — et le CA par
   * chantier de l'écran Rentabilité, qui n'impute que les documents rattachés, restait à 0 €.
   */
  const [chantierId, setChantierId] = useState<string>((initialData as { chantierId?: string } | undefined)?.chantierId || '')
  /**
   * Le sélecteur de chantier a été touché pendant cette saisie. Sans cela, un document dont la copie ne connaît pas
   * son chantier envoyait « aucun chantier » (chaîne vide) et la synchronisation le DÉLIAIT : copie en mémoire lue
   * avant un rattachement fait dans l'écran Obras (« Associar orçamento », obra créée depuis ce devis), puis rouvert
   * ici, l'enregistrement automatique d'un brouillon suffisait (relecture adverse du 28/11/2026). Le vide ne part
   * plus que s'il a été choisi.
   */
  const chantierChoisiRef = useRef(false)
  const docNumberRef = useRef<string>(initialData?.docNumber || '')
  // Identité stable de la ligne (UUID). initialData.id prime (doc existant, ou
  // adopté depuis le cloud au hydrate) ; sinon nouvel UUID = nouveau document.
  const [docId, setDocId] = useState<string>(() => (initialData as { id?: string } | undefined)?.id || stableDocId())
  // Document de l'autre onglet : son identifiant, et sa date s'il a déjà été affiché (voir changerDeType).
  const [autreDoc, setAutreDoc] = useState<{ id: string; date?: string }>(() => ({ id: stableDocId() }))
  const [docTitle, setDocTitle] = useState(initialData?.docTitle || '')

  // Antidatage interdit (art. 1737-II CGI, pénalité jusqu'à 50 %) : une facture
  // brouillon (issue d'une conversion devis → facture) ne peut hériter du
  // docDate du devis. Date d'émission = today (art. 289 CGI + pratique Henrri/
  // EBP/Pennylane/Sage). Préserve la date d'origine pour les factures déjà
  // émises — historisation comptable (arrêté 22 mars 2017).
  const [docDate, setDocDate] = useState(() => dateDuDocument(initialData ?? {}, today))
  const [docValidity, setDocValidity] = useState<number>(initialData?.docValidity || 30)
  const [executionDelayDays, setExecutionDelayDays] = useState<number>(initialData?.executionDelayDays || 0)
  const [executionDelayType, setExecutionDelayType] = useState<string>(initialData?.executionDelayType || 'ouvres')
  // Date de prestation (différente de la date d'émission, date de rédaction du document). Sur un devis, c'est le
  // début du chantier (libellé « Début du chantier » / « Início da obra » depuis le 01/12/2026), repris par Obras
  // comme début de l'obra importée ; sur une facture, la date de la prestation. Optionnelle : si vide, le PDF par
  // défaut affiche "À convenir" (même logique que executionDelay vide).
  const [prestationDate, setPrestationDate] = useState<string>(initialData?.prestationDate || '')
  // Début du chantier lu par l'aperçu des mentions (jj/mm/aaaa, comme le PDF) ; '' si aucune date valide.
  const debutChantierAffiche = /^\d{4}-\d{2}-\d{2}$/.test(prestationDate) ? prestationDate.split('-').reverse().join('/') : ''

  return {
    docType, setDocType, docNumber, setDocNumber, docNumberRef, typeFige, ongletFige, changerDeType,
    chantierId, setChantierId, chantierChoisiRef, docId, docTitle, setDocTitle,
    docDate, setDocDate, docValidity, setDocValidity, executionDelayDays, setExecutionDelayDays,
    executionDelayType, setExecutionDelayType, prestationDate, setPrestationDate, debutChantierAffiche,
  }
}
