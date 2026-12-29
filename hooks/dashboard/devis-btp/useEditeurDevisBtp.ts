'use client'

import { useState, useEffect } from 'react'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import type { PropsEditeurDevis } from './types'
import { useLanguesDevis } from './useLanguesDevis'
import { useDocumentDevis } from './useDocumentDevis'
import { useEntrepriseDevis } from './useEntrepriseDevis'
import { useClientDevis } from './useClientDevis'
import { useFactureDevis } from './useFactureDevis'
import { useReglementDevis } from './useReglementDevis'
import { useLignesDevis } from './useLignesDevis'
import { useEcheancierDevis } from './useEcheancierDevis'
import { useRegimeTvaDevis } from './useRegimeTvaDevis'
import { useDechetsDevis } from './useDechetsDevis'
import { useCatalogueDevis } from './useCatalogueDevis'
import { useNumeroDevis } from './useNumeroDevis'
import { useTotauxDevis } from './useTotauxDevis'
import { useConformiteDevis } from './useConformiteDevis'
import { useImportFournisseur } from './useImportFournisseur'
import { useSelecteurClients } from './useSelecteurClients'
import { useImportIntervention } from './useImportIntervention'
import { useContenuDevis } from './useContenuDevis'
import { useConversionAcompte } from './useConversionAcompte'
import { useEnregistrementDevis } from './useEnregistrementDevis'
import { useJointsDevis } from './useJointsDevis'
import { usePdfDevis } from './usePdfDevis'

/**
 * Éditeur de devis et de factures d'une société BTP : toute la logique, sans affichage. Chaque sujet a son hook ; ils
 * sont appelés dans l'ordre où l'ancien formulaire portait leurs états et leurs effets, à garder : le brouillon
 * automatique doit partir après la composition du nom et de l'adresse du client.
 *
 * L'écran qui l'utilise le monte avec une `key` propre au document (voir DevisSection et FacturesSection) : les états
 * partent de `initialData` au montage seulement.
 *
 * Gestes à appeler plutôt que l'état qu'ils changent, car ils en tiennent d'autres à jour : `changerDeType`,
 * `changerTypeClient`, `handleSelectSubType`, `changerPourcentageAcompte`, `selectClient`. Le tirage du numéro n'est pas
 * rendu : seule la validation (`saveAndSend`) en demande un.
 */
export function useEditeurDevisBtp({
  artisan, services, bookings, initialDocType = 'devis', initialData, onBack, onSave, lecture, garderEnQuittant, ecritAilleurs,
}: PropsEditeurDevis) {
  const langues = useLanguesDevis(artisan)
  const { today, locale, tx, langueDoc, txDoc, paysTva, tauxTvaDefaut, tauxTvaTableAjoutee } = langues
  const doc = useDocumentDevis({ initialData, initialDocType, today, tx })
  const { docType, setDocNumber, docNumberRef } = doc
  const entreprise = useEntrepriseDevis({ artisan, initialData, langueDoc })
  const { tvaNumber } = entreprise
  const client = useClientDevis({ initialData, langueDoc, txDoc, nifFacultatif: faturacaoInvoiceXpress(idFicheDocuments(artisan)) })
  const { clientType, clientName, clientSiret } = client
  const facture = useFactureDevis(initialData)
  const { factureSubType } = facture
  const reglement = useReglementDevis({ initialData, docType, langueDoc })
  const lignes = useLignesDevis({ initialData, langueDoc, tauxTvaDefaut, tauxTvaTableAjoutee, tx })
  const { setLines, materialLines, setMaterialLines } = lignes
  const echeancier = useEcheancierDevis({ artisan, initialData, docType, tx })
  const regime = useRegimeTvaDevis({ initialData, clientType, clientSiret, tvaNumber, tx })
  const { regimeTva, blockSaveOnRegimeErrors } = regime
  const dechets = useDechetsDevis({ initialData, langueDoc })
  const catalogue = useCatalogueDevis({ artisan, services, tauxTvaDefaut, setLines })
  const numero = useNumeroDevis({ artisan, docType, factureSubType, docNumberRef, setDocNumber })
  const { fetchDocNumber } = numero
  const totauxDevis = useTotauxDevis({ lignes, regimeTva, paysTva })
  const { totaux } = totauxDevis
  const conformiteDevis = useConformiteDevis({ langueDoc, entreprise, clientName, lignes })
  const fournisseur = useImportFournisseur({ tx, paysTva, materialLines, setMaterialLines })
  const selecteurClients = useSelecteurClients({ artisan, tx, langueDoc, client })
  const intervention = useImportIntervention({ artisan, services, bookings, tx, tauxTvaDefaut, client, setLines })
  const contenu = useContenuDevis({
    initialData, doc, entreprise, client, regime, facture, reglement, lignes, echeancier, dechets,
  })
  const { buildPayload } = contenu
  const conversion = useConversionAcompte({ initialData, facture, lignes, docNumberRef, setDocNumber })
  const enregistrement = useEnregistrementDevis({
    artisan, initialData, onBack, onSave, lecture, garderEnQuittant, ecritAilleurs, tx, locale, doc, facture, lignes, clientName,
    ribLu: reglement.ribLu, buildPayload, fetchDocNumber, blockSaveOnRegimeErrors,
  })
  const joints = useJointsDevis(artisan)
  const pdf = usePdfDevis({
    artisan, initialData, langues, doc, entreprise, client, regime, facture, reglement, lignes, echeancier, dechets,
    totaux, joints,
  })

  // Fenêtre « Rentabilité du devis »
  const [showRentaModal, setShowRentaModal] = useState(false)

  const { setDocTitle } = doc
  useEffect(() => {
    if (initialData?.docTitle) setDocTitle(initialData.docTitle)
  }, [initialData?.docTitle, setDocTitle])

  return {
    ...langues, ...doc, ...entreprise, ...client, ...facture, ...reglement, ...lignes, ...echeancier, ...regime,
    ...dechets, ...catalogue, ...totauxDevis, ...conformiteDevis, ...fournisseur, ...selecteurClients,
    ...intervention, ...contenu, ...conversion, ...enregistrement, ...joints, ...pdf,
    showRentaModal, setShowRentaModal,
  }
}

/** Tout ce que l'éditeur rend à l'écran. */
export type EditeurDevisBtp = ReturnType<typeof useEditeurDevisBtp>
