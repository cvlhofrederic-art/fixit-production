'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { isDocDraftStatus, useDocumentCancel } from '@/components/dashboard/useDocumentCancel'
import { faturaInvoiceXpressDoDocumento, faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import { ErroFaturaCertificada, opcaoEmissaoInvoiceXpress } from '@/lib/invoicexpress/navegador'
import type { PaiementSaisi } from '@/hooks/dashboard/usePaiementFacture'
import { buildAcompteParTauxPrefill } from '@/lib/acompte-par-taux'
import { buildAcomptePrefill, type AcompteParams } from '@/lib/acompte-prefill'
import { appliquerAdresseSiegeCourante } from '@/lib/btp/adresse-siege-courante'
import { langueDesMessages } from '@/lib/btp/erreurs-base-btp'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { computeDocumentTotalHT } from '@/lib/devis-totals'
import { docIdentityKey, isStableDocId, memeDocument, numeroPorteParUnAutreDocument, optionsFusionPourRole } from '@/lib/devis-utils'
import { fetchNextDocNumber } from '@/lib/doc-number'
import { syncDocumentSafe } from '@/lib/document-sync'
import { formaterDatePaiement } from '@/lib/documents/date-paiement'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import {
  buildAvoirPrefill, messageAnnulationNumeroEnDouble, messageRefusPaiement, STATUTS_APRES_ENVOI,
  type AvoirDemande, type PersistedDocument,
} from '@/lib/documents/liste-factures'
import { appliquerPaiement, sousTypeFacture } from '@/lib/documents/paiement-facture'
import { changerEtatDocumentSociete } from '@/lib/documents/societe-client'
import { emitDocument } from '@/lib/emit-document'
import { messageEmissionArretee } from '@/lib/emission-hors-serveur'
import { aNumeroDefinitif } from '@/lib/facture-depuis-devis'
import type { OrgRole } from '@/lib/hooks/useOrgRoleContext'
import { traducteurPour, useTranslation } from '@/lib/i18n/context'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import { apercuSavedDevis, downloadSavedDevis } from '@/lib/pdf/download-saved-devis'
import { appliquerRibCourant, chargerRibProfil } from '@/lib/rib-profil'
import { appliquerFormeProfil } from '@/lib/statut-juridique-btp'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

/**
 * Brouillon supprimable ? Une facture émise (BTP : en un clic ; artisan : par le formulaire ou en acompte) garde
 * le statut local 'envoye' jusqu'au rechargement du tableau de bord : elle porte un numéro définitif, elle s'annule
 * (fenêtre d'annulation) et ne se supprime pas. Un brouillon passé à « envoyé » sans numéro
 * définitif (aucun, ou provisoire « BR- ») reste supprimable. Autres rôles : règle historique.
 */
export function estFactureBrouillon(doc: { status?: string; docNumber?: string }, orgRole: OrgRole | undefined): boolean {
  if ((orgRole === 'pro_societe' || orgRole === 'artisan') && doc.status === 'envoye' && aNumeroDefinitif(doc)) return false
  return isDocDraftStatus(doc.status, 'facture')
}

/** Avoir, dans l'un ou l'autre des deux enregistrements qu'il a eus. */
export const estAvoir = (doc: PersistedDocument): boolean => sousTypeFacture(doc) === 'avoir' || doc.docType === 'avoir'

export interface EntreeFactures {
  artisan: Artisan
  savedDocuments: PersistedDocument[]
  setSavedDocuments: (docs: PersistedDocument[] | ((prev: PersistedDocument[]) => PersistedDocument[])) => void
  /** Ouvre l'éditeur : vide, ou sur un document. */
  openFactureForm: (doc?: PersistedDocument | null) => void
  orgRole: OrgRole | undefined
  /** PDF au modèle BTP (V3) ; sinon le modèle de l'artisan (V2). */
  useBtpDesign: boolean
}

/**
 * Factures enregistrées et tout ce qu'on peut en faire : payer, dater, émettre un acompte, préparer un avoir, annuler,
 * supprimer un brouillon, envoyer, télécharger. Une seule logique pour l'artisan, la société BTP et ses deux designs,
 * sortie de FacturesSection le 26/12/2026 : ce qui part vers le serveur est relevé par factures-actions.test.tsx.
 */
export function useFactures({ artisan, savedDocuments, setSavedDocuments, openFactureForm, orgRole, useBtpDesign }: EntreeFactures) {
  const { t, locale } = useTranslation()
  // Messages écrits en français : portugais sur /pt (lib/devis-btp-traduction-pt.json), français tel quel sinon.
  const tx = traducteurDevisBtp(locale)
  const estBtp = orgRole === 'pro_societe'
  // Un échec s'annonce dans la langue de l'écran pour une société ; l'artisan garde ses messages.
  const synchroniser = estBtp ? (doc: Record<string, unknown>, ficheId: string) => syncDocumentSafe(doc, ficheId, langueDesMessages(locale)) : syncDocumentSafe

  const [pendingDraftDelete, setPendingDraftDelete] = useState<PersistedDocument | null>(null)

  // Société BTP : deux factures distinctes peuvent porter le même numéro (optionsFusionPourRole) ; chaque action ne
  // touche que la facture visée. Artisan : identité d'origine (numéro).
  const optionsIdentite = optionsFusionPourRole(orgRole)
  const estLeDocument = (d: PersistedDocument, cible: PersistedDocument): boolean =>
    optionsIdentite ? memeDocument(d, cible, optionsIdentite) : docIdentityKey(d) === docIdentityKey(cible)

  const { cancellingDoc, setCancellingDoc, handleRemoveDoc: _handleRemoveDocRaw, handleCancelled } =
    useDocumentCancel<PersistedDocument>({
      artisanId: artisan?.id,
      docType: 'facture',
      isSameDoc: optionsIdentite ? (a, b) => memeDocument(a, b, optionsIdentite) : undefined,
      setSavedDocuments,
      // Salarié invité : la suppression en base passe par le serveur (la RLS filtrerait sans erreur).
      sousCompte: estSousCompteSociete(artisan),
      // Pré-validé : le modal stylé en amont fait office de confirm() humain.
      confirmDraftDelete: () => true,
    })

  // Filtre les factures annulées de la liste active (statut 'cancelled' DB EN
  // ou 'annule' localStorage FR). Le record reste en DB pour audit légal
  // (art. L123-22 C. com., conservation 10 ans) mais disparaît du flux actif.
  const factureDocs = useMemo(() => savedDocuments.filter(d =>
    d.docType === 'facture' && d.status !== 'cancelled' && d.status !== 'annule'
  ), [savedDocuments])

  /** Ouvre la fenêtre d'annulation d'une facture émise, quel que soit le nom de son statut. */
  const demanderAnnulation = (doc: PersistedDocument) => {
    // Fatura certifiée par InvoiceXpress : l'annuler ici seulement laisserait la fatura finalisée dans InvoiceXpress et
    // déclarée à l'AT. Elle s'annule dans InvoiceXpress (ou par une nota de crédito).
    if (estBtp && faturaInvoiceXpressDoDocumento(doc as { docNumber?: unknown; invoicexpress?: unknown })) {
      toast.error(tx('Facture certifiée (InvoiceXpress) : annulez-la dans InvoiceXpress ou émettez une note de crédit. Elle reste émise dans Vitfix Pro.'))
      return
    }
    // BTP : annulation refusée tant qu'une autre facture porte le même numéro (le serveur annule par numéro).
    if (estBtp && numeroPorteParUnAutreDocument(doc, savedDocuments)) {
      toast.error(messageAnnulationNumeroEnDouble(doc.docNumber, tx))
      return
    }
    // Sans passer par le hook : une facture émise au statut local 'envoye' (BTP, artisan), il la supprimerait comme un
    // brouillon.
    setCancellingDoc(doc)
  }

  // Wrapper : pour les brouillons on ouvre un modal stylé (vs `confirm()` natif
  // moche). Pour les docs émis, l'annulation avec son motif.
  const handleRemoveDoc = (doc: PersistedDocument) => {
    if (estFactureBrouillon(doc, orgRole)) setPendingDraftDelete(doc)
    else demanderAnnulation(doc)
  }

  /**
   * Design final : la base vient d'annuler la facture. Si ce navigateur ne peut pas l'écrire (stockage plein ou bloqué),
   * la liste la montre quand même annulée : elle se recharge depuis la base.
   */
  const noterAnnulation = () => {
    try {
      handleCancelled()
    } catch (err) {
      console.warn('[annulation] copie locale non écrite', err)
      setSavedDocuments(prev => prev.map(d => (cancellingDoc && estLeDocument(d, cancellingDoc) ? { ...d, status: 'annule' } : d)))
    }
  }

  const confirmPendingDraftDelete = () => {
    if (!pendingDraftDelete) return
    _handleRemoveDocRaw(pendingDraftDelete)
    setPendingDraftDelete(null)
  }

  const textePaiement = (cle: string, valeurs: Record<string, string | number>): string =>
    t(`proDash.factures.paiement.${cle}`).replace(/\{(\w+)\}/g, (brut, nom: string) => (nom in valeurs ? String(valeurs[nom]) : brut))

  /** Écrit un paiement en base avec son jour ; rend le message d'échec à afficher, ou null. */
  const payerAvecDate = async (doc: PersistedDocument, jour: string): Promise<string | null> => {
    const id = (doc as { id?: string }).id
    if (id && isStableDocId(id)) {
      // Serveur (société, titulaire compris, et artisan) : le jour est écrit dans le contenu du document (raw_data).
      const resultat = await changerEtatDocumentSociete('marquer_payee', 'facture', id, { datePaiement: jour })
      return resultat.ok ? null : messageRefusPaiement(resultat, {
        sousCompte: estSousCompteSociete(artisan),
        estPt: locale === 'pt',
        repli: textePaiement('echec', { numero: doc.docNumber || '' }),
      })
    }
    if (estSousCompteSociete(artisan)) {
      return tx("Impossible d'enregistrer « payée » pour {numero} : rouvrez-le depuis la liste.", { numero: doc.docNumber || tx('ce document') })
    }
    if (doc.docNumber) {
      // Titulaire ou artisan, document ancien sans identifiant stable : chemin d'avant (statut par numéro, RLS du
      // propriétaire).
      // Le jour reste dans ce navigateur (et son miroir user_storage).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from('factures') as any).update({ status: 'paid' }).eq('numero', doc.docNumber)
      if (error) {
        console.warn('[paiement] sync DB (legacy/numéro) échoué', error)
        return textePaiement('echec', { numero: doc.docNumber })
      }
    }
    return null
  }

  /**
   * Enregistre les paiements un par un ; s'arrête au premier échec, en gardant ceux déjà enregistrés. Vrai si tous le
   * sont ; sinon la raison est affichée.
   */
  const enregistrerPaiements = async (paiements: PaiementSaisi<PersistedDocument>[]): Promise<boolean> => {
    const reussis: PaiementSaisi<PersistedDocument>[] = []
    for (const paiement of paiements) {
      const echec = await payerAvecDate(paiement.doc, paiement.date)
      if (echec) {
        toast.error(echec)
        break
      }
      reussis.push(paiement)
    }
    if (reussis.length > 0) {
      const apply = (d: PersistedDocument): PersistedDocument => {
        const paiement = reussis.find(p => estLeDocument(d, p.doc))
        return paiement ? appliquerPaiement(d, paiement.date) : d
      }
      if (artisan?.id) {
        try {
          const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan.id}`) || '[]') as PersistedDocument[]
          localStorage.setItem(`fixit_documents_${artisan.id}`, JSON.stringify(docs.map(apply)))
        } catch (err) {
          // Quota du navigateur : la base a déjà le paiement, la liste se recharge depuis elle.
          console.warn('[paiement] copie locale non écrite', err)
        }
      }
      setSavedDocuments(prev => prev.map(apply))
      toast.success(reussis.length === 1
        ? textePaiement('toastUn', { numero: reussis[0].doc.docNumber || '', date: formaterDatePaiement(reussis[0].date) })
        : textePaiement('toastPlusieurs', { nombre: reussis.length, numeros: reussis.map(p => p.doc.docNumber).join(', ') }))
    }
    return reussis.length === paiements.length
  }

  /** Acomptes émis sur une facture : leur nombre donne le rang proposé au suivant. */
  const acomptesEmisSur = (parentNumber: string): PersistedDocument[] =>
    factureDocs.filter(d => sousTypeFacture(d) === 'acompte' && d.parentInvoiceNumber === parentNumber)

  // Ordres d'acomptes déjà émis pour cette facture (échéancier du devis) —
  // pour marquer les étapes déjà facturées.
  const emittedOrdresFor = (parentNumber: string): number[] =>
    acomptesEmisSur(parentNumber).map(d => Number(d.acompteOrdre)).filter(n => Number.isFinite(n))

  // Avoir déjà préparé ou émis pour cette facture (1 seul avoir
  // par facture, sinon comptabilité ambiguë — cf. BOI-TVA-DECLA-30-20-20-30 §70).
  const avoirDe = (parentNumber: string): PersistedDocument | undefined =>
    factureDocs.find(d => estAvoir(d) && d.parentInvoiceNumber === parentNumber)

  /**
   * Émission DIRECTE (méthode pro 2026) : le % est appliqué à TOUTES les lignes (TVA conservées), puis l'acompte est
   * émis en un clic — numéro AC- définitif, statut émis, persistance + sync DB, modèle V3. Vrai s'il est émis ; sinon
   * la raison est affichée et rien n'a été enregistré.
   */
  const emettreAcompte = async (parent: PersistedDocument, params: AcompteParams): Promise<boolean> => {
    // Faturas certifiées : la facture porte déjà tout le montant ; un acompte sur elle serait une seconde fatura.
    if (estBtp && faturacaoInvoiceXpress(idFicheDocuments(artisan))) {
      toast.error(tx('Cette facture porte déjà le montant total : pour un paiement partiel, émettez un reçu dans InvoiceXpress.'))
      return false
    }
    // BTP : une ligne par taux de TVA, dans la langue de la société et non dans celle de l'écran
    // (lib/btp/langue-documents.ts). Artisan : lignes de la facture au pourcentage, inchangé.
    const prefilled = estBtp
      ? buildAcompteParTauxPrefill(parent as unknown as Record<string, unknown>, params, { locale: langueDocumentsBtp(artisan, locale) })
      : buildAcomptePrefill(parent as unknown as Record<string, unknown>, params)
    const tid = toast.loading(tx("Émission de l'acompte…"))
    try {
      const emitted = await emitDocument({
        // BTP : RIB, forme juridique et adresse du siège du profil au jour de l'émission, pas ceux figés dans la
        // facture parente.
        payload: estBtp
          ? appliquerAdresseSiegeCourante(
              appliquerFormeProfil(appliquerRibCourant(prefilled, await chargerRibProfil('facture')), (artisan as { legal_form?: string } | null)?.legal_form),
              artisan,
            )
          : prefilled,
        artisanId: artisan.id,
        ficheId: idFicheDocuments(artisan),
        // BTP : numéro du serveur seulement, place du navigateur vérifiée avant de le tirer
        // (lib/emission-hors-serveur.ts). Artisan : repli local d'origine, préfixes selon la langue de sa fiche.
        getNumber: estBtp
          ? () => fetchNextDocNumber('acompte', artisan.id, { repliLocal: false, uidSerie: artisan.user_id })
          : () => fetchNextDocNumber('acompte', artisan.id, { portugais: fichePortugaise(artisan) }),
        sync: synchroniser,
        ...(estBtp ? { verifierPlaceAvantNumero: true } : {}),
      })
      setSavedDocuments(prev => [...prev.filter(d => d.id !== emitted.id), emitted as unknown as PersistedDocument])
      // Échéance enregistrée en français (« À la signature »), affichée traduite.
      toast.success(
        tx('Acompte {pourcentage}% émis : {numero} — {declencheur}', {
          pourcentage: params.percentage, numero: String(emitted.docNumber), declencheur: tx(params.declencheur),
        }),
        { id: tid },
      )
      return true
    } catch (err) {
      console.warn('[AcompteEmit] émission échouée', err)
      // Sur /pt, message portugais général : messageEmissionArretee n'existe qu'en français (comme DevisSection).
      const message = err instanceof ErroFaturaCertificada ? err.message
        : estBtp && locale !== 'pt' ? messageEmissionArretee(err, 'acompte', 'emission') : null
      toast.error(message ?? tx("Impossible d'émettre l'acompte. Réessayez."), { id: tid })
      return false
    }
  }

  /** Ouvre l'éditeur sur un brouillon d'avoir ; rien n'est enregistré ni numéroté avant l'éditeur. */
  const preparerAvoir = (parent: PersistedDocument, demande: AvoirDemande) => {
    openFactureForm(buildAvoirPrefill(parent, demande, artisan, locale))
    toast.success(tx("Avoir préparé sur {numero}. Numéro attribué à l'enregistrement.", { numero: parent.docNumber }))
  }

  /** Note l'envoi dans ce navigateur et dans la liste : la base n'est pas touchée. */
  const passerEnvoyee = (doc: PersistedDocument) => {
    const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]') as PersistedDocument[]
    const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]') as PersistedDocument[]
    const now = new Date().toISOString()
    const envoyer = (d: PersistedDocument): PersistedDocument => (estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
    localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(docs.map(envoyer)))
    localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(drafts.map(envoyer)))
    // FR-V1.2 — functional update preserves DB-only entries (incident du 26/05/2026)
    setSavedDocuments(prev => prev.map(envoyer))
  }

  const marquerEnvoyee = (doc: PersistedDocument) => {
    // BTP : un brouillon sans numéro ne passe pas « envoyé » : il s'émet par « Valider et
    // enregistrer », qui lui donne son numéro.
    if (estBtp && !aNumeroDefinitif({ docNumber: doc.docNumber })) {
      toast.error(tx("Ce brouillon n'a pas encore de numéro : ouvrez-le et cliquez sur « Valider et enregistrer » pour l'émettre."))
      return
    }
    passerEnvoyee(doc)
  }

  /** Ouvre le message dans la messagerie du poste, sans pièce jointe ; rien n'est noté. */
  const ouvrirEmail = (doc: PersistedDocument) => {
    // Société BTP : dans la langue de ses documents, comme la facture jointe. Artisan : inchangé.
    const langueMail = langueDocumentsBtp(artisan, locale)
    const tm: (cle: string) => string = estBtp && langueMail !== locale ? traducteurPour(langueMail) : t
    const subject = encodeURIComponent(`${tm('proDash.factures.title')} ${doc.docNumber} — ${artisan?.company_name || 'Fixit'}`)
    const corps = tm('proDash.factures.emailCorps').replace('{docNumber}', doc.docNumber).replace('{montant}', computeDocumentTotalHT(doc).toFixed(2))
    const signature = `${artisan?.company_name || ''}${artisan?.phone ? '\n' + artisan.phone : ''}`
    const body = encodeURIComponent(`${tm('proDash.factures.emailSalutation')} ${doc.clientName || ''},\n\n${corps}\n\n${tm('proDash.factures.emailFormule')},\n${signature}`)
    window.open(`mailto:${encodeURIComponent(doc.clientEmail ?? '')}?subject=${subject}&body=${body}`)
  }

  /** Prépare le message et note l'envoi. */
  const envoyerEmail = (doc: PersistedDocument) => {
    ouvrirEmail(doc)
    // BTP : un brouillon sans numéro reste un brouillon (il s'émet par « Valider et enregistrer »).
    if (estBtp && !aNumeroDefinitif({ docNumber: doc.docNumber })) return
    // Payée, annulée, remboursée, en retard : l'e-mail part, le statut ne recule pas.
    if (STATUTS_APRES_ENVOI.has(doc.status ?? '')) return
    passerEnvoyee(doc)
  }

  /** Produit le PDF d'une facture ; un échec se dit. */
  const produirePdf = async (doc: PersistedDocument, produire: typeof downloadSavedDevis) => {
    try {
      await produire(doc as Parameters<typeof downloadSavedDevis>[0], {
        locale: locale as 'fr' | 'pt' | 'en',
        t,
        artisan: artisan ? {
          // Fiche de la SOCIÉTÉ pour un salarié invité (lib/documents/identite-documents.ts).
          id: idFicheDocuments(artisan),
          company_name: artisan.company_name,
          logo_url: (artisan as { logo_url?: string | null }).logo_url ?? null,
          rm: (artisan as { rm?: string | null }).rm ?? null,
          rc_pro: (artisan as { rc_pro?: string | null }).rc_pro ?? null,
        } : null,
        useBtpDesign,
      })
    } catch (err) {
      console.error('[Facture] download failed', err)
      toast.error(t('proDash.factures.erreurPDF'))
    }
  }

  const telechargerFacture = (doc: PersistedDocument) => produirePdf(doc, downloadSavedDevis)
  /** Société BTP : le même PDF, dans un nouvel onglet. */
  const apercevoirFacture = (doc: PersistedDocument) => produirePdf(doc, apercuSavedDevis)

  return {
    factureDocs,
    cancellingDoc, setCancellingDoc, handleCancelled, noterAnnulation, handleRemoveDoc, demanderAnnulation,
    pendingDraftDelete, setPendingDraftDelete, confirmPendingDraftDelete,
    enregistrerPaiements, emettreAcompte, preparerAvoir, marquerEnvoyee, envoyerEmail, ouvrirEmail, telechargerFacture, apercevoirFacture,
    acomptesEmisSur, emittedOrdresFor, avoirDe,
  }
}

export type Factures = ReturnType<typeof useFactures>
