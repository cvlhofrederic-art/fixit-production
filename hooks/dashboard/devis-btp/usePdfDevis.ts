'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { codeStatutJuridiqueBtp } from '@/lib/statut-juridique-btp'
import { svgToImageDataUrl } from '@/lib/signature-canvas'
import { libelleRemiseGlobale } from '@/lib/remise-commerciale'
import { generateDevisPdfV3 } from '@/lib/pdf/devis-pdf-v3'
import { modeleDocumentSociete } from '@/lib/pdf/modeles-societes'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { getDecennaleEligibility } from '@/lib/decennale-eligibility'
import { champsDocumentBtp } from '@/lib/devis-btp-libelles'
import { faturaInvoiceXpressDoDocumento } from '@/lib/invoicexpress/societes'
import { apercuSavedDevis, downloadSavedDevis, type SavedDevis } from '@/lib/pdf/download-saved-devis'
import * as Sentry from '@sentry/nextjs'
import { traducteurPour } from '@/lib/i18n/context'
import { supabase } from '@/lib/supabase'
import type {
  ArtisanEditeur, DocumentInitial, LanguesDevis, DocumentDevis, EntrepriseDevis, RegimeDevis, ClientDevis,
  LignesDevis, TotauxDevis, FactureDevis, ReglementDevis, EcheancierDevis, DechetsDevis, JointsDevis,
} from './types'

/** PDF du document (aperçu ou téléchargement), depuis la saisie en cours. */
export function usePdfDevis({
  artisan, initialData, langues, doc, entreprise, client, regime, facture, reglement, lignes, echeancier, dechets, totaux, joints,
}: {
  artisan: ArtisanEditeur; initialData: DocumentInitial; langues: LanguesDevis; doc: DocumentDevis
  entreprise: EntrepriseDevis; client: ClientDevis; regime: RegimeDevis; facture: FactureDevis; reglement: ReglementDevis
  lignes: LignesDevis; echeancier: EcheancierDevis; dechets: DechetsDevis; totaux: TotauxDevis['totaux']
  joints: Pick<JointsDevis, 'attachedRapport' | 'selectedPhotos'>
}) {
  const { t, locale, tx, langueDoc } = langues
  const {
    docType, docNumber, docTitle, docDate, docValidity, executionDelayDays, executionDelayType, prestationDate,
  } = doc
  const {
    statutJuridique, companyName, companySiret, companyAddress, companyRCS, companyPhone, companyEmail, tvaNumber,
    companyAPE, companyCapital, insuranceType, insuranceName, insuranceNumber, insuranceCoverage, mediatorName,
    mediatorUrl,
  } = entreprise
  const {
    clientType, clientName, clientEmail, clientPhone, clientSiret, clientAddress, interventionAddress,
    interventionBatiment, interventionEtage, interventionEspacesCommuns, interventionExterieur,
  } = client
  const { tvaEnabled, regimeTva, autoliquidationBTP, marchePrincipalRef, maitreOuvrageFinal } = regime
  const {
    factureSubType, situationNumber, situationAvancement, acompteOrdre, acompteTotal, acomptePourcentage,
    parentInvoiceNumber, avoirMotif,
  } = facture
  const { profileIban, profileBic, paymentMode, paymentDelay, penaltyRate, recoveryFee, escompte, notes } = reglement
  const {
    lines, materialLines, fraisLines, customTables, linesName, materialLinesName, fraisLinesName,
    materialLinesEnabled, fraisLinesEnabled, remiseGlobale, langueRemise,
  } = lignes
  const { acomptesEnabled, acomptes } = echeancier
  const { dechetsChantier } = dechets
  const { attachedRapport, selectedPhotos } = joints
  const [pdfLoading, setPdfLoading] = useState(false)

  const generatePdf = async (action: 'preview' | 'download') => {
    setPdfLoading(true)
    try {
      // Fatura certifiée (InvoiceXpress) : figée. Son PDF reprend le document émis (initialData), comme le bouton de la
      // liste, jamais l'écran, qui reste modifiable : un prix ou un client changé ici ne passerait pas sous son QR.
      if (faturaInvoiceXpressDoDocumento(initialData as { docNumber?: unknown; invoicexpress?: unknown } | undefined)) {
        const rendre = action === 'preview' ? apercuSavedDevis : downloadSavedDevis
        await rendre(initialData as unknown as SavedDevis, {
          locale: langueDoc,
          t: langueDoc === locale ? t : traducteurPour(langueDoc),
          artisan: artisan ? {
            id: idFicheDocuments(artisan),
            company_name: artisan.company_name,
            logo_url: ((artisan as Record<string, unknown>).logo_url as string) || null,
            rm: companyRCS || null,
            rc_pro: insuranceNumber || null,
          } : null,
          useBtpDesign: true,
        })
        toast.success(action === 'download' ? tx('PDF téléchargé') : tx('PDF généré'))
        return
      }
      // Délai, titre par défaut, type de client et rétractation : mêmes règles que
      // le téléchargement depuis la liste (lib/devis-btp-libelles.ts). Sans délai,
      // executionDelay est vide et le PDF affiche lui-même « À convenir » / « A combinar ».
      // Type de client : SIRET 14 chiffres + checksum Luhn valide → client
      // forcément pro (hotfix audit 04/05/2026 : avant, un faux "12345678901234"
      // forçait pro et supprimait la rétractation 14 jours, art. L.221-18 C. conso.).
      const champs = champsDocumentBtp({
        locale: langueDoc, docType, docNumber, docTitle, factureSubType,
        executionDelayDays, executionDelayType, clientType, clientSiret,
      })
      const validLabor = lines.filter(l => (l.description || '').trim())
      // Si la section Matériaux/Frais est désactivée par l'utilisateur (toggle),
      // ses lignes ne doivent PAS compter dans les totaux — sinon mismatch entre
      // Sous-total HT (calc form) et détail TVA (qui itère seulement sur les
      // sections rendues côté PDF). Bug visible : "TVA 10% sur 62 927,28 €" ne
      // tombait pas juste car les lignes désactivées étaient incluses dans HT
      // mais exclues du breakdown TVA. Fix : aligner les deux logiques.
      const validMaterials = materialLinesEnabled
        ? materialLines.filter(l => (l.description || '').trim())
        : []
      const validFrais = fraisLinesEnabled
        ? fraisLines.filter(l => (l.description || '').trim())
        : []
      const validCustom = customTables.flatMap(t => (t.lines || []).filter(l => (l.description || '').trim()))
      const validLines = [...validLabor, ...validMaterials, ...validFrais, ...validCustom]

      // Diagnostic Sentry — capture la forme des sections envoyées au PDF V3
      // pour identifier les bugs "section manquante" en prod sans PII des lignes.
      // Niveau breadcrumb : visible uniquement quand un autre event (toast erreur)
      // est capturé. Empêche le spam Sentry sur génération normale.
      Sentry.addBreadcrumb({
        category: 'pdf-v3',
        level: 'info',
        message: 'generatePdf sections',
        data: {
          action,
          laborCount: validLabor.length,
          materialCount: validMaterials.length,
          fraisCount: validFrais.length,
          customCount: validCustom.length,
          materialEnabled: materialLinesEnabled,
          fraisEnabled: fraisLinesEnabled,
          customTablesNames: customTables.map(t => t.name).slice(0, 10),
        },
      })
      // Source unique de vérité : `totaux` useMemo (ligne 592+) calcule
      // déjà subtotalHT, ventilation TVA et TTC avec les helpers money.ts
      // (arrondi BOFiP, sans drift IEEE 754). Plus de recalcul ad-hoc ici
      // qui divergerait du form display ou du PDF (cf. audit 03/05/2026).
      const totalNet = totaux.totalHT
      const totalTTCcalc = totaux.totalTTC
      const currencyFormat = (n: number) => {
        const formatted = n.toLocaleString(langueDoc === 'pt' ? 'pt-PT' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        // Replace narrow no-break space (\u202F) and no-break space (\u00A0)
        // with regular space — jsPDF's helvetica font renders them as '/'
        return formatted.replace(/[\u202F\u00A0]/g, ' ') + ' €'
      }

      // Map display label → internal code for V3 generator (formes portugaises comprises)
      const statusCode = codeStatutJuridiqueBtp(statutJuridique)

      await generateDevisPdfV3({
        action,
        // Langue de la société (langueDoc), et les libellés du PDF avec elle : jamais ceux de l'écran.
        locale: langueDoc,
        localeFormats: { currencyFormat, taxLabel: langueDoc === 'pt' ? 'IVA' : 'TVA' },
        t: langueDoc === locale ? t : traducteurPour(langueDoc),
        docType, docNumber, docTitle: champs.docTitle, docDate, docValidity,
        // Date de prestation : utilise la valeur saisie par l'utilisateur, ou
        // chaîne vide si non renseignée → le PDF affichera "À convenir" (cf.
        // logique dans devis-pdf-v3.ts ligne 577 et 581).
        prestationDate: prestationDate || '',
        executionDelay: champs.executionDelay,
        // Sous-type facture (méthode pro 2026) — pilote label PDF
        factureSubType, situationNumber, situationAvancement,
        // Acompte fractionné + avoir (label PDF, mentions légales)
        acompteOrdre, acompteTotal, acomptePourcentage,
        parentInvoiceNumber: parentInvoiceNumber || undefined,
        avoirMotif: avoirMotif || undefined,
        companyStatus: statusCode,
        companyName, companySiret, companyAddress, companyRCS: companyRCS || '', companyCapital: companyCapital || '',
        companyPhone, companyEmail,
        tvaEnabled, tvaNumber: tvaNumber || '', companyAPE: companyAPE || '',
        insuranceName: insuranceName || '', insuranceNumber: insuranceNumber || '', insuranceCoverage: insuranceCoverage || '', insuranceType,
        decennaleEligibility: getDecennaleEligibility(
          ((artisan as { categories?: string[] })?.categories) ?? ((artisan as { type_activite?: string })?.type_activite) ?? null,
        ),
        mediatorName: mediatorName || '', mediatorUrl: mediatorUrl || '', isHorsEtablissement: champs.isHorsEtablissement,
        clientName: clientName || '', clientEmail: clientEmail || '', clientAddress: clientAddress || '', clientPhone: clientPhone || '', clientSiret: clientSiret || '', clientType: champs.clientType,
        interventionAddress: interventionAddress || '', interventionBatiment: interventionBatiment || '', interventionEtage: interventionEtage || '',
        interventionEspacesCommuns: interventionEspacesCommuns || '', interventionExterieur: interventionExterieur || '',
        paymentMode: paymentMode || 'Virement bancaire',
        paymentDue: paymentDelay || '30 jours',
        paymentCondition: escompte || '', discount: '', penaltyRate: penaltyRate || '', recoveryFee: recoveryFee || '',
        // RIB chargé depuis le profil paramètres entreprise (cf. useEffect plus haut).
        iban: profileIban, bic: profileBic,
        lines: validLines.length > 0 ? validLines : lines,
        laborLines: validLabor,
        materialLines: validMaterials,
        fraisLines: validFrais,
        // BTP — noms personnalisés et tables custom
        linesName,
        materialLinesName,
        fraisLinesName,
        materialLinesEnabled,
        fraisLinesEnabled,
        customTables: customTables.map(t => ({
          id: t.id,
          name: t.name,
          lines: (t.lines || []).filter(l => (l.description || '').trim().length > 0),
        })).filter(t => t.lines.length > 0),
        subtotalHT: totalNet,
        totalTTC: tvaEnabled ? totalTTCcalc : totalNet,
        // Remise commerciale : HT avant remise et ligne « Remise commerciale (x %) » du PDF.
        ...(totaux.remise !== 0
          ? { totalHTBrut: totaux.subTotalBrut, remiseGlobale: { montantHT: totaux.remise, libelle: libelleRemiseGlobale(remiseGlobale, langueRemise), base: totaux.baseRemise } }
          : {}),
        // Ventilation TVA pré-calculée — le PDF V3 ne recalcule plus, élimine
        // le drift form ↔ PDF observé sur 50+ lignes.
        // computeTva() retourne breakdown=[] en franchise/autoliquidation,
        // donc on transmet de la même manière (undefined si pas de breakdown).
        tvaBreakdown: totaux.tvaBreakdown.length > 0 ? totaux.tvaBreakdown : undefined,
        // Régime TVA — source de vérité pour les mentions PDF (PDF V3 lit ce
        // champ pour conditionner mention 293 B / 283-2 nonies et label total).
        regimeTva,
        // Rétro-compat : flag boolean lu par PDF V3 actuellement.
        autoliquidationBTP,
        // TVA intra du preneur — affichée dans bloc DESTINATAIRE en autoliq
        // (art. 242 nonies A I-3° annexe II CGI). Si non saisi explicitement,
        // PDF V3 calcule auto depuis SIRET FR.
        tvaIntraPreneur: ((initialData as { tvaIntraPreneur?: string })?.tvaIntraPreneur) || undefined,
        // Loi AGEC — gestion des déchets (D.541-45-1 C. env.). PDF V3 émet
        // mention structurée si au moins un champ rempli, sinon mention courte.
        dechetsChantier,
        // Caractérisation sous-traitance — PDF V3 ajoute un bloc dans legal1
        // uniquement quand regimeTva === 'autoliquidation_btp'. Facultatifs.
        marchePrincipalRef,
        maitreOuvrageFinal,
        acomptesEnabled: acomptesEnabled || false,
        acomptes: acomptes || [],
        notes: notes || '', sourceDevisRef: null,
        signatureData: null, attachedRapport, selectedPhotos,
        artisan: artisan ? {
          // Fiche de la SOCIÉTÉ pour un salarié invité (lib/documents/identite-documents.ts).
          id: idFicheDocuments(artisan),
          logo_url: ((artisan as Record<string, unknown>).logo_url as string) || undefined,
          company_name: artisan.company_name || undefined,
          rm: companyRCS || undefined,
          rc_pro: insuranceNumber || undefined,
        } : null,
        // Modèle propre à la société (Provence Pro, Method Soluções) ; sinon modèle BTP par défaut
        modele: modeleDocumentSociete(idFicheDocuments(artisan)),
        ptFiscalData: null,
        svgToImageDataUrl,
        fetchFreshLogo: async () => {
          try {
            const { data: freshA } = await supabase.from('profiles_artisan').select('logo_url').eq('id', idFicheDocuments(artisan)).single()
            return (freshA?.logo_url as string) || null
          } catch { return null }
        },
      })

      toast.success(action === 'download' ? tx('PDF téléchargé') : tx('PDF généré'))
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[DevisBTP] PDF failed', err)
      // Lot 6 Sentry du 28/10/2026 : l'échec est remonté avec l'action et le type de document, et affiché.
      Sentry.captureException(err, { tags: { pdf_action: action, doc_type: docType } })
      toast.error(tx('Erreur PDF : {erreur}', { erreur: msg }))
    } finally {
      setPdfLoading(false)
    }
  }

  return {
    pdfLoading, generatePdf,
  }
}
