'use client'

import { useCallback } from 'react'
import { faturaInvoiceXpressDoDocumento } from '@/lib/invoicexpress/societes'
import type {
  DocumentInitial, DocumentDevis, EntrepriseDevis, RegimeDevis, ClientDevis, LignesDevis, FactureDevis,
  ReglementDevis, EcheancierDevis, DechetsDevis,
} from './types'

/**
 * Contenu enregistré d'un document. Liste explicite : un champ absent d'ici est perdu à l'enregistrement, et la
 * synchronisation écrit la ligne entière.
 */
export function useContenuDevis({ initialData, doc, entreprise, client, regime, facture, reglement, lignes, echeancier, dechets }: {
  initialData: DocumentInitial; doc: DocumentDevis; entreprise: EntrepriseDevis; client: ClientDevis; regime: RegimeDevis
  facture: FactureDevis; reglement: ReglementDevis; lignes: LignesDevis; echeancier: EcheancierDevis; dechets: DechetsDevis
}) {
  const {
    docType, docNumber, chantierId, chantierChoisiRef, docId, docTitle, docDate, docValidity, executionDelayDays,
    executionDelayType, prestationDate,
  } = doc
  const {
    statutJuridique, companyName, companySiret, companyAddress, companyRCS, companyPhone, companyEmail, tvaNumber,
    companyAPE, companyCapital, insuranceType, insuranceName, insuranceNumber, insuranceCoverage, mediatorName,
    mediatorUrl,
  } = entreprise
  const {
    clientType, clientName, clientEmail, clientPhone, clientSiret, clientAddress, clientFirstName, clientLastName,
    clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry,
    interventionAddress, interventionBatiment, interventionEtage, interventionEspacesCommuns, interventionExterieur,
    ordreDeService,
  } = client
  const { tvaEnabled, regimeTva, autoliquidationBTP, marchePrincipalRef, maitreOuvrageFinal } = regime
  const {
    factureSubType, situationNumber, situationAvancement, acompteOrdre, acompteTotal, acomptePourcentage,
    parentInvoiceNumber, avoirMotif,
  } = facture
  const { profileIban, profileBic, paymentMode, paymentDelay, penaltyRate, recoveryFee, escompte, notes } = reglement
  const {
    lines, materialLines, fraisLines, customTables, linesName, materialLinesName, fraisLinesName,
    materialLinesEnabled, fraisLinesEnabled, remiseGlobale,
  } = lignes
  const { acomptesEnabled, acomptes } = echeancier
  const { dechetsChantier } = dechets
  const buildPayload = useCallback(() => {
    return {
      id: docId,
      docType,
      docNumber,
      docTitle,
      docDate,
      docValidity,
      executionDelayDays,
      executionDelayType,
      prestationDate,
      factureSubType,
      situationNumber,
      situationAvancement,
      // Acompte fractionné (méthode pro BTP 2026)
      acompteOrdre,
      acompteTotal,
      acomptePourcentage,
      // Avoir / note de crédit
      parentInvoiceNumber: parentInvoiceNumber || undefined,
      avoirMotif: avoirMotif || undefined,
      // Entreprise
      companyStatus: statutJuridique,
      companyName,
      companySiret,
      companyAddress,
      companyRCS,
      companyCapital,
      companyPhone,
      companyEmail,
      tvaEnabled,
      tvaNumber,
      companyAPE,
      // Assurance
      insuranceType,
      insuranceName,
      insuranceNumber,
      insuranceCoverage,
      mediatorName,
      mediatorUrl,
      isHorsEtablissement: clientType === 'particulier',
      // Client
      clientType,
      clientName,
      clientEmail,
      clientPhone,
      clientSiret,
      clientAddress,
      // BTP — champs identité et adresse détaillés (persistés pour l'édition et la base clients)
      clientFirstName,
      clientLastName,
      clientStreet,
      clientFloor,
      clientApartmentNumber,
      clientPostalCode,
      clientCity,
      clientCountry,
      interventionAddress,
      interventionBatiment,
      interventionEtage,
      interventionEspacesCommuns,
      interventionExterieur,
      ordreDeService,
      // Lignes — les sections masquées sont persistées vides pour exclure
      // leurs montants du total côté API et de la liste devis (bug : sinon
      // les sections cachées étaient sommées par computeDocumentTotalHtCents
      // et le total enregistré ne correspondait pas au RÉSUMÉ affiché).
      lines,
      materialLines: materialLinesEnabled ? materialLines : [],
      fraisLines: fraisLinesEnabled ? fraisLines : [],
      // BTP — tables personnalisables (noms, masquage doux, tables custom additionnelles)
      linesName,
      materialLinesName,
      fraisLinesName,
      materialLinesEnabled,
      fraisLinesEnabled,
      customTables,
      // Acomptes
      acomptesEnabled,
      acomptes,
      // Lien devis → facture (méthode pro 2026) : conserve la référence du devis
      // source à travers l'émission, pour la traçabilité et l'échéancier d'acomptes.
      sourceDevisNumber: (initialData as { sourceDevisNumber?: string } | undefined)?.sourceDevisNumber,
      sourceDevisId: (initialData as { sourceDevisId?: string } | undefined)?.sourceDevisId,
      // Paiement
      paymentMode,
      paymentDelay,
      penaltyRate,
      recoveryFee,
      escompte,
      // Remise commerciale sur le total (lib/remise-commerciale.ts) — absente sans remise.
      remiseGlobale: remiseGlobale,
      // Régime TVA — source unique de vérité pour le PDF et la sync DB
      regimeTva,
      // Rétro-compat : flag boolean utilisé par PDF V3 (devis-pdf-v3.ts)
      autoliquidationBTP,
      // SIREN du donneur d'ordre (extrait du SIRET, 9 premiers chiffres) —
      // requis pour la mention autoliquidation. Persisté pour ré-affichage
      // dans la liste factures et export CA3 ultérieur.
      clientSiren: (clientSiret || '').replace(/\s/g, '').slice(0, 9) || undefined,
      // Gestion des déchets (loi AGEC art. D.541-45-1 C. env.)
      dechetsChantier,
      // Caractérisation sous-traitance (loi n°75-1334 du 31/12/1975)
      marchePrincipalRef,
      maitreOuvrageFinal,
      // N° TVA intracommunautaire émetteur (snapshot) — obligatoire pour
      // autoliquidation BTP.
      tvaIntraEmetteur: tvaNumber || undefined,
      // RIB & coordonnées bancaires — verrouillés au moment de l'émission.
      // Sans persistance, le téléchargement depuis la liste devis ne disposait
      // pas de l'IBAN (form fetch /api/artisan-payment-info au montage, mais le
      // payload sauvegardé n'incluait pas iban/bic) → RIB visible en aperçu,
      // absent en download. Bug 06/05/2026.
      iban: profileIban,
      bic: profileBic,
      // Notes
      notes,
      // Fatura certifiée par InvoiceXpress (numéro, ATCUD, signature, QR) : gardée telle quelle, seulement si elle est
      // bien celle de ce document (lib/invoicexpress/societes.ts) ; un document dupliqué ne l'emporte jamais.
      invoicexpress: faturaInvoiceXpressDoDocumento(initialData as { docNumber?: unknown; invoicexpress?: unknown } | undefined) ?? undefined,
      // Brouillon « émission en cours » d'une fatura certifiée (lib/emit-document.ts) : marqueur gardé tant qu'il est un
      // brouillon, pour que « Faturar » réutilise son identifiant après une ouverture dans l'éditeur.
      emissaoInvoiceXpressPendente: (initialData as { emissaoInvoiceXpressPendente?: string } | undefined)?.emissaoInvoiceXpressPendente,
      // Rattachement au chantier. Sans cette ligne, l'enregistrement effaçait la liaison : voir l'état plus haut.
      //
      // Un chantier choisi part tel quel. La chaîne vide part seulement si elle a été CHOISIE dans le sélecteur :
      // c'est le seul moyen de délier (aucun autre écran ne le sait, et la clé étrangère sans ON DELETE rendrait
      // le chantier impossible à supprimer). Un vide jamais touché reste absent du corps JSON (`undefined`) : la
      // route ne touche pas la colonne, et un rattachement que cette copie ignore n'est plus défait.
      chantierId: chantierId || (chantierChoisiRef.current ? '' : undefined),
    }
  }, [
    initialData, docId, docNumber, docType, docTitle, docDate, docValidity, executionDelayDays, executionDelayType, prestationDate, chantierId,
    statutJuridique, companyName, companySiret, companyAddress, companyRCS, companyCapital, companyPhone, companyEmail,
    tvaEnabled, tvaNumber, companyAPE,
    insuranceType, insuranceName, insuranceNumber, insuranceCoverage, mediatorName, mediatorUrl,
    clientName, clientEmail, clientPhone, clientSiret, clientAddress, clientType,
    clientFirstName, clientLastName, clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry,
    interventionAddress, interventionBatiment, interventionEtage, interventionEspacesCommuns, interventionExterieur, ordreDeService,
    lines, materialLines, fraisLines,
    linesName, materialLinesName, fraisLinesName, materialLinesEnabled, fraisLinesEnabled, customTables,
    acomptesEnabled, acomptes,
    paymentMode, paymentDelay, penaltyRate, recoveryFee, escompte, autoliquidationBTP, regimeTva, remiseGlobale,
    profileIban, profileBic,
    notes, dechetsChantier, marchePrincipalRef, maitreOuvrageFinal,
    // Sous-type facture + champs acompte fractionné + avoir (méthode pro BTP 2026)
    factureSubType, situationNumber, situationAvancement,
    acompteOrdre, acompteTotal, acomptePourcentage,
    parentInvoiceNumber, avoirMotif, chantierChoisiRef,
  ])

  return {
    buildPayload,
  }
}
