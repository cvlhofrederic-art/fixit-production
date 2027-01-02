'use client'

import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { estDevisTerminal, isDocDraftStatus, useDocumentCancel } from '@/components/dashboard/useDocumentCancel'
import { faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import { confirmarEnvioAsFinancas } from '@/lib/invoicexpress/confirmacao'
import { ErroFaturaCertificada, opcaoEmissaoInvoiceXpress } from '@/lib/invoicexpress/navegador'
import { buildAcompteParTauxPrefill, formaterMontantCents } from '@/lib/acompte-par-taux'
import { buildAcomptePrefill, type AcompteParams } from '@/lib/acompte-prefill'
import { adresseSiegeProfil, appliquerAdresseSiegeCourante } from '@/lib/btp/adresse-siege-courante'
import { langueDesMessages } from '@/lib/btp/erreurs-base-btp'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { numeroPorteParUnAutreDocument, stableDocId } from '@/lib/devis-utils'
import { fetchNextDocNumber } from '@/lib/doc-number'
import { syncDocumentSafe } from '@/lib/document-sync'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { computeDevisTotalHT, isSameDoc, messageNumeroDevisEnDouble, STATUTS_DEVIS_APRES_ENVOI, type DevisDocument } from '@/lib/documents/liste-devis'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { emitDocument } from '@/lib/emit-document'
import { messageEmissionArretee } from '@/lib/emission-hors-serveur'
import { acomptesDejaFacturesPourDevis, aNumeroDefinitif, buildFactureDepuisDevis, controlerAcompteSurDevis } from '@/lib/facture-depuis-devis'
import type { OrgRole } from '@/lib/hooks/useOrgRoleContext'
import { traducteurPour, useLocale, useTranslation } from '@/lib/i18n/context'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import { apercuSavedDevis, downloadSavedDevis } from '@/lib/pdf/download-saved-devis'
import { appliquerRibCourant, chargerRibProfil } from '@/lib/rib-profil'
import { appliquerFormeProfil } from '@/lib/statut-juridique-btp'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

/**
 * Brouillon supprimable ? Règle des factures (estFactureBrouillon, useFactures) : un devis passé « envoyé » depuis la
 * liste (boutons Email) sans numéro définitif, aucun ou provisoire BR-, n'a jamais été émis ; en base, il est resté un
 * brouillon. Jusqu'au 18/12/2026, il recevait « Annuler » : sans numéro, la fenêtre d'annulation ne s'ouvrait pas ; avec
 * un BR-, le serveur ne le trouvait pas. Il n'était ni supprimable ni annulable.
 */
export function estDevisBrouillon(doc: { status?: string; docNumber?: string }): boolean {
  if (doc.status === 'envoye' && !aNumeroDefinitif(doc)) return true
  return isDocDraftStatus(doc.status, 'devis')
}

export interface EntreeDevis {
  artisan: Artisan | null
  savedDocuments: DevisDocument[]
  setSavedDocuments: (docs: DevisDocument[] | ((prev: DevisDocument[]) => DevisDocument[])) => void
  /** Ouvre l'éditeur sur un devis enregistré, ou sur sa copie. */
  ouvrirEditeur: (doc: DevisDocument) => void
  orgRole: OrgRole | undefined
  /** PDF au modèle BTP (V3) ; sinon le modèle de l'artisan (V2). */
  useBtpDesign: boolean
  /**
   * Design final : ce que la base a accepté se montre, même si ce navigateur refuse sa copie (stockage plein ou bloqué) ;
   * la liste se recharge depuis la base.
   */
  copieFacultative?: boolean
}

/**
 * Devis enregistrés et tout ce qu'on peut en faire : accepter, refuser, facturer en totalité ou en acompte, annuler,
 * dupliquer, supprimer un brouillon, envoyer, télécharger. Une seule logique pour l'artisan, la société BTP et ses deux
 * designs, sortie de DevisSection le 26/12/2026 : ce qui part vers le serveur est relevé par devis-actions.test.tsx.
 */
export function useDevis({ artisan, savedDocuments, setSavedDocuments, ouvrirEditeur, orgRole, useBtpDesign, copieFacultative = false }: EntreeDevis) {
  const { t } = useTranslation()
  const locale = useLocale()
  const isPt = locale === 'pt'
  const estBtp = orgRole === 'pro_societe'
  // Documents BTP émis en un clic (facture totale, acompte) : dans la langue de la société, pas dans celle de l'écran
  // (lib/btp/langue-documents.ts). Les messages affichés restent dans celle de l'écran (isPt).
  const langueDocuments = langueDocumentsBtp(artisan, locale)
  // Un échec s'annonce dans la langue de l'écran pour une société ; l'artisan garde ses messages.
  const synchroniser = estBtp ? (doc: Record<string, unknown>, ficheId: string) => syncDocumentSafe(doc, ficheId, langueDesMessages(locale)) : syncDocumentSafe

  const [pendingDraftDelete, setPendingDraftDelete] = useState<DevisDocument | null>(null)

  const { cancellingDoc, setCancellingDoc, handleRemoveDoc: _handleRemoveDocRaw, handleCancelled } =
    useDocumentCancel<DevisDocument>({
      artisanId: artisan?.id,
      docType: 'devis',
      isSameDoc,
      setSavedDocuments,
      // Salarié invité : la suppression en base passe par le serveur (la RLS filtrerait sans erreur).
      sousCompte: estSousCompteSociete(artisan),
      // Pré-validé : le modal stylé en amont fait office de confirm() humain.
      confirmDraftDelete: () => true,
      estBrouillon: estDevisBrouillon,
    })

  // Filtre les devis annulés de la liste active (statut 'cancelled' DB EN
  // ou 'annule' localStorage FR). Le record reste en DB pour audit légal
  // (art. L123-22 C. com., conservation 10 ans) mais disparaît du flux actif.
  const devisDocs = useMemo(() => savedDocuments.filter(d =>
    d.docType === 'devis' && d.status !== 'cancelled' && d.status !== 'annule'
  ), [savedDocuments])
  // Factures et avoirs connus : facture déjà émise et acomptes à déduire (émission directe BTP).
  const factures = useMemo(() => savedDocuments.filter(d =>
    d.docType === 'facture' || d.docType === 'avoir'
  ) as unknown as Record<string, unknown>[], [savedDocuments])

  // ── Annuler et supprimer ───────────────────────────────────────────────────

  // Wrapper : pour les brouillons on ouvre un modal stylé (vs `confirm()` natif
  // moche). Pour les docs émis, le hook gère déjà son propre DocumentCancelModal.
  const handleRemoveDoc = (doc: DevisDocument) => {
    // Devis refusé ou expiré : statut terminal, rien à supprimer ni à annuler (les listes n'affichent aucun bouton).
    if (estDevisTerminal(doc.status)) return
    if (estDevisBrouillon(doc)) {
      setPendingDraftDelete(doc)
      return
    }
    // BTP : annulation refusée tant qu'un autre devis porte le même numéro (le serveur annule par numéro).
    if (estBtp && doc.docNumber && numeroPorteParUnAutreDocument(doc, savedDocuments)) {
      toast.error(messageNumeroDevisEnDouble(doc.docNumber, 'annulation', traducteurDevisBtp(locale)))
      return
    }
    _handleRemoveDocRaw(doc)
  }

  const confirmPendingDraftDelete = () => {
    if (!pendingDraftDelete) return
    _handleRemoveDocRaw(pendingDraftDelete)
    setPendingDraftDelete(null)
  }

  // ── Changer un devis dans ce navigateur et dans la liste ───────────────────

  // FR-V1.2 — functional update preserves DB-only entries (incident du 26/05/2026)
  const changerDansLaListe = (doc: DevisDocument, champs: Partial<DevisDocument>) =>
    setSavedDocuments(prev => prev.map(d => isSameDoc(d, doc) ? { ...d, ...champs } : d))

  const changerIci = (doc: DevisDocument, champs: Partial<DevisDocument>) => {
    const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]') as DevisDocument[]
    const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]') as DevisDocument[]
    const mark = (d: DevisDocument): DevisDocument => isSameDoc(d, doc) ? { ...d, ...champs } : d
    localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(docs.map(mark)))
    localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(drafts.map(mark)))
    changerDansLaListe(doc, champs)
  }

  /** La base a déjà changé : la copie de ce navigateur suit, ou la liste seule (`copieFacultative`). */
  const suivreLaBase = (doc: DevisDocument, champs: Partial<DevisDocument>) => {
    try {
      changerIci(doc, champs)
    } catch (err) {
      if (!copieFacultative) throw err
      console.warn('[devis] copie locale non écrite', err)
      changerDansLaListe(doc, champs)
    }
  }

  /** Design final : la base vient d'annuler le devis. */
  const noterAnnulation = () => { if (cancellingDoc) suivreLaBase(cancellingDoc, { status: 'annule' }) }

  // ── Accepter et refuser ────────────────────────────────────────────────────

  /**
   * BTP : le statut est envoyé au serveur avec le seul numéro ; refus, et message, tant qu'un autre devis porte ce numéro.
   * Un devis sans numéro n'a pas de statut à changer.
   */
  const refuserLeChangementDeStatut = (doc: DevisDocument): boolean => {
    if (!doc.docNumber) return true
    if (!estBtp || !numeroPorteParUnAutreDocument(doc, devisDocs)) return false
    toast.error(messageNumeroDevisEnDouble(doc.docNumber, 'statut', traducteurDevisBtp(locale)))
    return true
  }

  /**
   * FR-V7 — Marque manuellement le devis accepté/refusé via l'API : base, puis localStorage. L'audit log est généré par le
   * trigger 080. `demanderRaison` n'est appelée qu'une fois le devis reconnu. Vrai si la base l'a fait ; sinon, dit pourquoi.
   */
  const updateDevisStatus = async (doc: DevisDocument, newStatus: 'accepted' | 'rejected', demanderRaison?: () => string | undefined): Promise<boolean> => {
    if (refuserLeChangementDeStatut(doc)) return false
    const labelAccept = isPt ? 'Aceite' : 'Accepté'
    const labelReject = isPt ? 'Recusado' : 'Refusé'
    const label = newStatus === 'accepted' ? labelAccept : labelReject
    const reason = demanderRaison?.()
    try {
      // Bearer token requis par /api/devis-status (cf. lib/auth-helpers.ts
      // getAuthUser → 401 sans Authorization header). Sans ça, le passage
      // Accepté/Refusé du devis échouait systématiquement en prod côté
      // artisan ET BTP (DevisSection partagé). Même pattern que la PR #184
      // pour /api/document-cancel.
      const { data: { session } } = await supabase.auth.getSession()
      const authHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/devis-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ numero: doc.docNumber, newStatus, reason }),
      })
      const data = await res.json()
      if (!res.ok) {
        // Refus d'un compte invité (code stable, texte français) : traduit dans la langue de l'écran.
        toast.error(messageRefusDocuments({ message: data?.error || (isPt ? 'Erro' : 'Erreur'), code: data?.code }, isPt))
        return false
      }
      suivreLaBase(doc, { status: newStatus === 'accepted' ? 'accepte' : 'refuse' })
      toast.success(`${label} : ${doc.docNumber}`)
      return true
    } catch (e) {
      console.error('[updateDevisStatus] failed:', e)
      toast.error(isPt ? 'Erro de rede' : 'Erreur réseau')
      return false
    }
  }

  // ── Facturer ───────────────────────────────────────────────────────────────

  // Verrou des émissions BTP en un clic (facture totale et acompte) : une seule à la fois. Une
  // référence et non un état : elle est lue avant le rendu suivant, et chaque émission voit
  // l'autre (un acompte en cours n'est pas encore dans la liste que lit la facture totale).
  const emissionEnCours = useRef(false)
  const refuserSiEmissionEnCours = (): boolean => {
    if (!emissionEnCours.current) return false
    toast.error(isPt ? 'Já está a ser emitido um documento. Tente novamente dentro de instantes.' : 'Un document est déjà en cours d\'émission. Réessayez dans un instant.')
    return true
  }

  /** Facture totale telle qu'elle partirait, ou la raison de la refuser : rien n'est écrit, aucun numéro n'est pris. */
  const preparerFactureTotale = (devis: DevisDocument, dateFinTravaux = '') =>
    buildFactureDepuisDevis(devis as unknown as Record<string, unknown>, {
      factures,
      locale: langueDocuments,
      langueMessages: isPt ? 'pt' : 'fr',
      dateFinTravaux,
    })

  /** Société BTP : un acompte de ce pourcentage peut-il partir sur ce devis ? Mêmes garde-fous que la facture totale. */
  const controlerAcompte = (devis: DevisDocument, pourcentage: number) =>
    controlerAcompteSurDevis(devis as unknown as Record<string, unknown>, pourcentage, { factures, locale: isPt ? 'pt' : 'fr' })

  // RIB, forme juridique et adresse du siège du profil au jour de l'émission, pas ceux figés dans le devis.
  const auJourDeLEmission = async (payload: Record<string, unknown>) => {
    const rib = await chargerRibProfil('facture')
    return appliquerAdresseSiegeCourante(
      appliquerFormeProfil(appliquerRibCourant(payload, rib), (artisan as { legal_form?: string } | null)?.legal_form),
      artisan,
    )
  }

  // « Facture totale » côté BTP : le devis devient une facture émise, sans repasser par le
  // formulaire (montants du devis repris, acomptes déjà facturés déduits). Vrai si elle est émise ; sinon, dit pourquoi.
  const emettreFactureTotale = async (devis: DevisDocument, dateFinTravaux = '', proposerUnAcompte?: () => void): Promise<boolean> => {
    if (!artisan?.id || refuserSiEmissionEnCours()) return false
    const resultat = preparerFactureTotale(devis, dateFinTravaux)
    if (!resultat.ok) {
      toast.error(resultat.message)
      // Avant la prestation ou avant la fin des travaux, le bon document est la facture d'acompte.
      if (resultat.erreur === 'prestation_future' || resultat.erreur === 'fin_travaux_future') proposerUnAcompte?.()
      return false
    }
    if (faturacaoInvoiceXpress(idFicheDocuments(artisan)) && !confirmarEnvioAsFinancas(resultat.payload, isPt)) return false
    emissionEnCours.current = true
    const tid = toast.loading(isPt ? 'A emitir a fatura…' : 'Émission de la facture…')
    try {
      const emitted = await emitDocument({
        payload: await auJourDeLEmission(resultat.payload),
        artisanId: artisan.id,
        // `artisanId` reste SON compte (clés de son navigateur) ; la base, elle, enregistre le document sous la
        // fiche de la société pour un salarié invité.
        ficheId: idFicheDocuments(artisan),
        // Numéro du serveur seulement, place du navigateur vérifiée avant de le tirer (lib/emission-hors-serveur.ts).
        // `uidSerie` : la série est celle de la société, jamais une seconde série ouverte par le salarié.
        getNumber: () => fetchNextDocNumber('facture', artisan.id, { repliLocal: false, uidSerie: artisan.user_id }),
        sync: synchroniser,
        verifierPlaceAvantNumero: true,
        // Faturas certifiées (lib/invoicexpress/societes.ts) : émise par InvoiceXpress, jamais numérotée ici.
        ...opcaoEmissaoInvoiceXpress(faturacaoInvoiceXpress(idFicheDocuments(artisan)), savedDocuments),
      })
      setSavedDocuments(prev => [...prev.filter(d => d.id !== emitted.id), emitted as unknown as DevisDocument])
      const deduits = resultat.acomptesDeduits.length
      const numero = String(emitted.docNumber)
      // En franchise, aucune TVA n'est facturée : le montant n'est pas « hors taxes ».
      const franchise = resultat.payload.regimeTva === 'franchise_293b'
      const montant = `${formaterMontantCents(resultat.totalHtCents)} €${franchise ? '' : isPt ? ' sem IVA' : ' HT'}`
      toast.success(
        isPt
          ? `Fatura ${numero} emitida — ${montant} (orçamento ${devis.docNumber})${deduits ? ` — ${deduits} adiantamento(s) deduzido(s)` : ''}`
          : `Facture ${numero} émise — ${montant} (devis ${devis.docNumber})${deduits ? ` — ${deduits} acompte(s) déduit(s)` : ''}`,
        { id: tid },
      )
      return true
    } catch (err) {
      console.warn('[DevisFactureEmit] émission échouée', err)
      // Numéro introuvable sur le serveur ou stockage plein : message en français ; le texte portugais reste inchangé.
      // Refus d'InvoiceXpress : son message (série non communiquée, totaux divergents…), en portugais.
      const message = err instanceof ErroFaturaCertificada ? err.message : isPt ? null : messageEmissionArretee(err, 'facture', 'emission')
      toast.error(message ?? (isPt ? 'Não foi possível emitir a fatura. Tente novamente.' : 'Impossible d\'émettre la facture. Réessayez.'), { id: tid })
      return false
    } finally {
      emissionEnCours.current = false
    }
  }

  /**
   * Émission directe d'une facture d'acompte depuis le devis (méthode pro 2026) : % appliqué à toutes les lignes (TVA du
   * devis conservées), numéro AC- définitif, statut émis, reliée au devis. Vrai si elle est émise ; sinon, dit pourquoi.
   */
  const emettreAcompte = async (parent: DevisDocument, params: AcompteParams): Promise<boolean> => {
    if (!artisan?.id) return false
    // BTP : l'acompte part sans relecture — mêmes garde-fous que la facture totale
    // (devis validé et non refusé, client, régime de TVA, ni double emploi ni dépassement).
    if (estBtp) {
      if (refuserSiEmissionEnCours()) return false
      const controle = controlerAcompte(parent, params.percentage)
      if (!controle.ok) {
        toast.error(controle.message)
        return false
      }
      emissionEnCours.current = true
    }
    const tid = toast.loading(isPt && estBtp ? 'A emitir o adiantamento…' : 'Émission de l\'acompte…')
    try {
      // BTP : une ligne par taux de TVA ; la dernière échéance solde le devis au centime
      // (acomptes déjà facturés pris en compte). Artisan : lignes du devis au pourcentage, inchangé.
      const parentDoc = parent as unknown as Record<string, unknown>
      const prefilled = estBtp
        ? await auJourDeLEmission(buildAcompteParTauxPrefill(parentDoc, params, {
            locale: langueDocuments,
            dejaFacture: acomptesDejaFacturesPourDevis(parentDoc, factures),
          }))
        : buildAcomptePrefill(parentDoc, params)
      if (estBtp && (prefilled.lines as unknown[]).length === 0) {
        toast.error(isPt ? 'Este orçamento não tem nenhum montante: adiantamento não emitido.' : 'Ce devis n\'a aucun montant : acompte non émis.', { id: tid })
        return false
      }
      if (estBtp && faturacaoInvoiceXpress(idFicheDocuments(artisan)) && !confirmarEnvioAsFinancas(prefilled, isPt)) {
        toast.dismiss(tid)
        return false
      }
      const emitted = await emitDocument({
        payload: prefilled,
        artisanId: artisan.id,
        ficheId: idFicheDocuments(artisan),
        // BTP : numéro du serveur seulement, place du navigateur vérifiée avant de le tirer
        // (lib/emission-hors-serveur.ts). Artisan : repli local d'origine, préfixes selon la langue de sa fiche.
        getNumber: estBtp
          ? () => fetchNextDocNumber('acompte', artisan.id, { repliLocal: false, uidSerie: artisan.user_id })
          : () => fetchNextDocNumber('acompte', artisan.id, { portugais: fichePortugaise(artisan) }),
        sync: synchroniser,
        ...(estBtp ? { verifierPlaceAvantNumero: true } : {}),
        // Faturas certifiées (lib/invoicexpress/societes.ts) : émise par InvoiceXpress, jamais numérotée ici.
        ...opcaoEmissaoInvoiceXpress(estBtp && faturacaoInvoiceXpress(idFicheDocuments(artisan)), savedDocuments),
      })
      setSavedDocuments(prev => [...prev.filter(d => d.id !== emitted.id), emitted as unknown as DevisDocument])
      toast.success(
        isPt && estBtp
          ? `Adiantamento de ${params.percentage}% emitido: ${String(emitted.docNumber)} (orçamento ${parent.docNumber})`
          : `Acompte ${params.percentage}% émis : ${String(emitted.docNumber)} (devis ${parent.docNumber})`,
        { id: tid },
      )
      return true
    } catch (err) {
      console.warn('[DevisAcompteEmit] émission échouée', err)
      // BTP en français : numéro introuvable sur le serveur ou stockage plein, dit clairement. Artisan et texte
      // portugais : inchangés.
      const message = err instanceof ErroFaturaCertificada ? err.message
        : estBtp && !isPt ? messageEmissionArretee(err, 'acompte', 'emission') : null
      toast.error(message ?? (isPt && estBtp ? 'Não foi possível emitir o adiantamento. Tente novamente.' : 'Impossible d\'émettre l\'acompte. Réessayez.'), { id: tid })
      return false
    } finally {
      if (estBtp) emissionEnCours.current = false
    }
  }

  // Ordres d'acomptes déjà émis pour un devis (factures d'acompte le référençant)
  // → marqués « déjà émis » dans le sélecteur (ré-émission permise).
  const emittedOrdresForDevis = (devisNumber: string): number[] =>
    savedDocuments
      .filter(d => d.factureSubType === 'acompte' && d.parentInvoiceNumber === devisNumber)
      .map(a => Number(a.acompteOrdre))
      .filter(n => Number.isFinite(n))

  // ── Copier, envoyer, télécharger ───────────────────────────────────────────

  /** Ouvre l'éditeur sur une copie du devis ; rien n'est enregistré ni numéroté avant l'éditeur. */
  const dupliquer = (doc: DevisDocument) => {
    // Strip les champs liés à l'identité/état du devis d'origine
    // pour que le nouveau reçoive un numéro chrono frais via fetchDocNumber
    const { docNumber: _dn, id: _id, status: _st, sentAt: _sa, savedAt: _svd, signatureData: _sig, ...rest } = doc
    // Identifiant UUID, artisan comme BTP : la synchronisation reconnaît le duplicata à son
    // identifiant (horodaté, il était cherché par numéro, et refusé sans numéro).
    const duplicata = { ...rest, id: stableDocId(), docType: 'devis' as const, isDuplicate: true }
    // BTP : le nouveau devis porte l'adresse du siège du jour (profil), pas celle du devis copié.
    const adresseSiege = estBtp ? adresseSiegeProfil(artisan) : ''
    ouvrirEditeur(adresseSiege ? { ...duplicata, companyAddress: adresseSiege } : duplicata)
  }

  /** Note l'envoi dans ce navigateur et dans la liste : la base n'est pas touchée. */
  const marquerEnvoye = (doc: DevisDocument) => changerIci(doc, { status: 'envoye', sentAt: new Date().toISOString() })

  /** Ouvre le message dans la messagerie du poste, sans pièce jointe ; rien n'est noté. */
  const ouvrirEmail = (doc: DevisDocument) => {
    // E-mail au client d'une société BTP : dans la langue de ses documents, comme le devis joint. Artisan : inchangé.
    const tm: (cle: string) => string = estBtp && langueDocuments !== locale ? traducteurPour(langueDocuments) : t
    const subject = encodeURIComponent(`${tm('proDash.devis.title')} ${doc.docNumber} — ${artisan?.company_name || 'Vitfix'}`)
    const totalHTMail = computeDevisTotalHT(doc)
    const body = encodeURIComponent(`${tm('proDash.devis.emailSalutation')} ${doc.clientName || ''},\n\n${tm('proDash.devis.emailCorps')} ${doc.docNumber} ${tm('proDash.devis.emailMontant')} ${totalHTMail.toFixed(2)} € ${tm('proDash.devis.montantHT')}.\n\n${tm('proDash.devis.emailCordialement')},\n${artisan?.company_name || ''}${artisan?.phone ? '\n' + artisan.phone : ''}`)
    window.open(`mailto:${encodeURIComponent(doc.clientEmail ?? '')}?subject=${subject}&body=${body}`)
  }

  /** Prépare le message et note l'envoi. */
  const envoyerEmail = (doc: DevisDocument) => {
    ouvrirEmail(doc)
    // BTP : un devis sans numéro définitif reste un brouillon (il s'émet par « Valider et
    // enregistrer »), comme une facture (FacturesSection). Passé « envoyé », « Enregistrer
    // brouillon » l'écrivait « sent » en base, sans numéro : ni supprimable ni annulable.
    if (estBtp && !aNumeroDefinitif(doc)) return
    // Accepté, signé, refusé, expiré : l'e-mail part, le statut ne recule pas (artisan et BTP).
    if (STATUTS_DEVIS_APRES_ENVOI.has(doc.status ?? '')) return
    marquerEnvoye(doc)
  }

  /** Produit le PDF d'un devis ; un échec se dit. */
  const produirePdf = async (doc: DevisDocument, produire: typeof downloadSavedDevis) => {
    try {
      await produire(doc as Parameters<typeof downloadSavedDevis>[0], {
        locale: locale as 'fr' | 'pt' | 'en',
        t,
        artisan: artisan ? {
          // Fiche de la SOCIÉTÉ pour un salarié invité : elle porte le gabarit, le logo
          // et l'identité légale du document (lib/documents/identite-documents.ts).
          id: idFicheDocuments(artisan),
          company_name: artisan.company_name,
          logo_url: (artisan as { logo_url?: string | null }).logo_url ?? null,
          rm: (artisan as { rm?: string | null }).rm ?? null,
          rc_pro: (artisan as { rc_pro?: string | null }).rc_pro ?? null,
        } : null,
        useBtpDesign,
      })
    } catch (err) {
      console.error('[Devis] download failed', err)
      toast.error(t('proDash.devis.erreurPDF'))
    }
  }

  const telechargerDevis = (doc: DevisDocument) => produirePdf(doc, downloadSavedDevis)
  /** Société BTP : le même PDF, dans un nouvel onglet. */
  const apercevoirDevis = (doc: DevisDocument) => produirePdf(doc, apercuSavedDevis)

  return {
    devisDocs, factures, langueDocuments,
    cancellingDoc, setCancellingDoc, handleCancelled, noterAnnulation, handleRemoveDoc,
    pendingDraftDelete, setPendingDraftDelete, confirmPendingDraftDelete,
    refuserLeChangementDeStatut, updateDevisStatus,
    preparerFactureTotale, controlerAcompte, emettreFactureTotale, emettreAcompte, emittedOrdresForDevis,
    dupliquer, marquerEnvoye, ouvrirEmail, envoyerEmail, telechargerDevis, apercevoirDevis,
  }
}

export type Devis = ReturnType<typeof useDevis>
