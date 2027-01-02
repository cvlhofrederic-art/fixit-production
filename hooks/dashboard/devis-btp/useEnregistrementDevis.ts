'use client'

import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { toast } from 'sonner'
import { langueDesMessages } from '@/lib/btp/erreurs-base-btp'
import { brouillonDeLaBase, isStableDocId, numeroDeVersion, versionSuivante } from '@/lib/devis-utils'
import { messageEmissionArretee, placePourEmettre, StockageNavigateurPleinError } from '@/lib/emission-hors-serveur'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { syncDocumentSafe } from '@/lib/document-sync'
import { factureEmise } from '@/lib/documents/date-facture'
import { faturaInvoiceXpressDoDocumento, faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import { confirmarEnvioAsFinancas } from '@/lib/invoicexpress/confirmacao'
import { camposDaFaturaInvoiceXpress, pedirFaturaInvoiceXpress, ErroFaturaCertificada } from '@/lib/invoicexpress/navegador'
import type { LanguesDevis, DocumentDevis, LignesDevis, FactureDevis, PropsEditeurDevis, ContenuDevis, ReglementDevis } from './types'

type Brouillon = ReturnType<ContenuDevis['buildPayload']>

/** Ce que la personne a saisi. Sans le RIB : lu dans le profil, il arrive après l'ouverture. */
const saisieDe = (contenu: object): string => JSON.stringify({ ...contenu, iban: undefined, bic: undefined })

/** Repris de Mon profil à l'ouverture quand le brouillon ne les a pas ; le RIB, lui, est toujours celui du profil. */
const REPRIS_DU_PROFIL = ['insuranceName', 'insuranceNumber', 'mediatorName', 'mediatorUrl', 'companyPhone', 'companyEmail'] as const
/** La liste imprime le brouillon tel qu'enregistré : porte-t-il ce que Mon profil donne à celui-ci ? Sans RIB enregistré, elle prend celui du profil. */
const profilRepris = (enregistre: Partial<Brouillon>, affiche: Brouillon, ribLu: boolean): boolean => (
  (!ribLu || !enregistre.iban || (enregistre.iban === affiche.iban && (enregistre.bic || '') === affiche.bic))
  && REPRIS_DU_PROFIL.every((champ) => enregistre[champ] || !affiche[champ]))

/** Par brouillon, la dernière version que la base a reçue de cette page : renvoyée après une panne, l'avant-dernière y arrive après l'autre. */
const recues = new Map<string, number>()

/**
 * Enregistrement : brouillon à la demande, brouillon automatique 1,5 s après la dernière saisie, validation (numéro du
 * serveur, document émis). Les écritures vont dans le navigateur puis au serveur, dans cet ordre.
 */
export function useEnregistrementDevis({
  artisan, initialData, onBack, onSave, lecture = false, garderEnQuittant = false, ecritAilleurs, tx, locale, doc, facture, lignes, clientName,
  ribLu, buildPayload, fetchDocNumber, blockSaveOnRegimeErrors,
}: Pick<PropsEditeurDevis, 'artisan' | 'initialData' | 'onBack' | 'onSave' | 'lecture' | 'garderEnQuittant' | 'ecritAilleurs'> & Pick<LanguesDevis, 'tx' | 'locale'> & {
  doc: Pick<DocumentDevis, 'docType' | 'docNumber' | 'docNumberRef' | 'setDocNumber' | 'setDocDate'>
  facture: Pick<FactureDevis, 'factureSubType' | 'parentInvoiceNumber' | 'avoirMotif'>
  lignes: Pick<LignesDevis, 'lines' | 'materialLines' | 'fraisLines' | 'customTables'>
  clientName: string
  ribLu: ReglementDevis['ribLu']
  buildPayload: ContenuDevis['buildPayload']
  fetchDocNumber: () => Promise<string>
  blockSaveOnRegimeErrors: () => boolean
}) {
  const { docType, docNumber, docNumberRef, setDocNumber, setDocDate } = doc
  const { factureSubType, parentInvoiceNumber, avoirMotif } = facture
  const { lines, materialLines, fraisLines, customTables } = lignes
  // Saving / loading flags
  const [saving, setSaving] = useState(false)
  // Autosave : timestamp du dernier enregistrement automatique du brouillon
  // (affiché en libellé discret « Enregistré » près du bouton brouillon).
  const [lastAutosaveAt, setLastAutosaveAt] = useState<number | null>(null)

  // Dernière version enregistrée d'ici : ce qui y était saisi, et le document. D'abord, le document ouvert.
  const [ouverte] = useState(() => ({ saisie: saisieDe(buildPayload()), document: initialData as Partial<Brouillon> | undefined }))
  const version = useRef(ouverte)

  /** Range dans ce navigateur la version suivante du brouillon, avec son numéro (versionGardee, lib/devis-utils), et dit où elle va. */
  const rangerBrouillon = (payload: Brouillon, saisie: string, toutSeul: boolean): 'nulle part' | 'ici' | 'base' => {
    const { document } = version.current
    const inchange = saisie === version.current.saisie
    const numero = numeroDeVersion(document)
    const brouillons = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]') as Array<{ id?: string }>
    const ici = brouillons.find((d) => d.id === payload.id)
    // Ouvert, puis enregistré tout seul sans que rien n'y soit saisi : sur une page restée ouverte, cela effaçait ce qu'un autre
    // onglet, ou un autre appareil, avait écrit depuis. La base a déjà cette version ? Seul ce que Mon profil a de nouveau
    // s'enregistre, pour la liste d'ici.
    const sansSaisie = toutSeul && inchange
    const dejaEnBase = sansSaisie && (brouillonDeLaBase(document) || numero <= (recues.get(payload.id) ?? -1))
    if (sansSaisie && numeroDeVersion(ici) > numero) return 'nulle part'
    if (dejaEnBase && profilRepris(document ?? {}, payload, ribLu)) return 'nulle part'
    // Nouvelle saisie : après la version ouverte, et après celle de ce navigateur si un autre onglet l'a écrite. La même
    // saisie : juste après la sienne, donc avant ce qu'un autre appareil en a tiré.
    Object.assign(payload, { versionBrouillon: inchange ? numero + 1 : versionSuivante(document, ici) })
    localStorage.setItem(`fixit_drafts_${artisan.id}`, JSON.stringify([...brouillons.filter((d) => d.id !== payload.id), payload]))
    version.current = { saisie, document: payload }
    if (!dejaEnBase) return 'base'
    recues.set(payload.id, numeroDeVersion(payload))
    return 'ici'
  }

  const envoyerALaBase = async (payload: Brouillon) => {
    // Fiche de la SOCIÉTÉ pour un salarié invité : /api/devis/sync n'accepte qu'un `profiles_artisan.id` de
    // sa société. Avec `artisan.id` (son compte), chaque enregistrement répondait 403 APRÈS avoir consommé
    // un numéro légal — un trou définitif dans la série du gérant, et un écran qui disait « enregistré ».
    if (await syncDocumentSafe(payload, idFicheDocuments(artisan) || artisan.id, langueDesMessages(locale))) recues.set(payload.id, numeroDeVersion(payload))
  }

  // Faturas certifiées (lib/invoicexpress/societes.ts) : le numéro, l'ATCUD, la signature et le QR viennent
  // d'InvoiceXpress à la validation ; aucune numérotation locale. Une fatura certifiée déjà émise est figée.
  const emissaoInvoiceXpress = docType === 'facture' && faturacaoInvoiceXpress(idFicheDocuments(artisan))
  const faturaInvoiceXpressEmitida = faturaInvoiceXpressDoDocumento(initialData as { docNumber?: unknown; invoicexpress?: unknown } | undefined)

  const saveDraft = (opts?: { silent?: boolean; siChange?: boolean }) => {
    if (lecture) return
    const saisie = saisieDe(buildPayload())
    // Duplicata, avoir ou brouillon ouvert puis refermé sans rien y changer : il n'y a rien à garder.
    if (opts?.siChange && saisie === version.current.saisie) return
    if (!artisan?.id) {
      if (!opts?.silent) toast.error(tx('Compte non identifié'))
      return
    }
    if (faturaInvoiceXpressEmitida) {
      if (!opts?.silent) toast.error(tx('Facture certifiée (InvoiceXpress) : elle ne peut plus être modifiée. Pour la corriger, émettez une note de crédit dans InvoiceXpress.'))
      return
    }
    if (!opts?.silent) setSaving(true)
    try {
      // Statut effectif :
      //   - Nouveau doc (jamais émis)        → 'brouillon'
      //   - Doc déjà émis (envoye/signe/...) → conserve le statut courant
      //     pour éviter le rejet 409 "Invalid status transition" côté sync API
      //     (transitions descendantes interdites par doc-status-transition).
      //     Le user "modifie" un devis envoyé sans le rétrograder en brouillon.
      const existingStatus = (initialData as { status?: string } | undefined)?.status
      const isExistingEmitted = existingStatus && existingStatus !== 'brouillon' && existingStatus !== 'draft'
      const effectiveStatus = isExistingEmitted ? existingStatus : 'brouillon'

      const payload = {
        ...buildPayload(), status: effectiveStatus, savedAt: new Date().toISOString(),
        // Moment de l'émission gardé : sans lui, une facture émise passe pour une facture à émettre, datée du jour. Un
        // devis émis basculé en facture n'a pas émis cette facture : elle ne reprend pas le sien.
        ...(isExistingEmitted && initialData?.docType === docType ? { sentAt: (initialData as { sentAt?: string }).sentAt } : {}),
      }

      if (ecritAilleurs?.(payload.id)) return

      let destination: ReturnType<typeof rangerBrouillon> = 'base'
      if (isExistingEmitted) {
        // Mise à jour d'un devis déjà émis : écrit dans `fixit_documents_<id>`
        // (pas dans drafts) pour rester cohérent avec la liste affichée.
        const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan.id}`) || '[]')
        const filtered = docs.filter((d: { id?: string }) => d.id !== payload.id)
        filtered.push(payload)
        localStorage.setItem(`fixit_documents_${artisan.id}`, JSON.stringify(filtered))
      } else destination = rangerBrouillon(payload, saisie, opts?.silent === true)
      if (destination === 'nulle part') return
      // Ancien brouillon à identifiant horodaté et sans numéro (conversion devis → facture
      // d'avant, duplication) : la synchronisation exige un UUID ou un numéro et répondrait 400
      // (« Document invalide — sync refusée »). Il reste local jusqu'à sa validation, qui lui
      // attribue un numéro.
      if (destination === 'base' && (isStableDocId(payload.id) || payload.docNumber)) void envoyerALaBase(payload)
      if (opts?.silent) {
        setLastAutosaveAt(Date.now())
      } else {
        toast.success(isExistingEmitted ? (docType === 'facture' ? tx('Facture mise à jour') : tx('Devis mis à jour')) : tx('Brouillon enregistré'))
      }
      onSave?.(payload as never)
    } catch (err) {
      console.error('[DevisBTP] saveDraft failed', err)
      if (!opts?.silent) toast.error(tx('Impossible d\'enregistrer le brouillon'))
      // Stockage du navigateur plein : rien n'est gardé non plus par le serveur. Une seule bulle, que l'essai suivant remplace.
      else if (garderEnQuittant) toast.error(tx('Impossible d\'enregistrer le brouillon'), { id: 'btp-brouillon-non-enregistre' })
    } finally {
      if (!opts?.silent) setSaving(false)
    }
  }

  // ── Autosave (méthode pro Stripe) ──
  // Enregistre le brouillon 1,5 s après la dernière modification, en silence
  // (ni toast ni spinner). Jamais de saisie perdue, même sans clic « Enregistrer ».
  // Ne touche JAMAIS un document déjà émis (status ≠ brouillon/draft) ni un
  // formulaire vide. saveDraft écrit localStorage + sync cloud via l'id stable.
  // Déclencheur : le contenu que le brouillon enregistre (buildPayload), et non une liste de champs
  // tenue à la main — elle oubliait les tables personnalisées, l'adresse, les notes, les acomptes…
  // (saisie perdue si l'utilisateur quittait sans « Enregistrer »). Le numéro n'est pas une saisie.
  const contenuBrouillon = JSON.stringify({ ...buildPayload(), docNumber: undefined })
  const saveDraftRef = useRef(saveDraft)
  saveDraftRef.current = saveDraft
  const attente = useRef<ReturnType<typeof setTimeout> | null>(null)
  const annulerLAttente = () => {
    if (attente.current) clearTimeout(attente.current)
    attente.current = null
  }
  useEffect(() => {
    const st = (initialData as { status?: string } | undefined)?.status
    const isEmitted = !!st && st !== 'brouillon' && st !== 'draft'
    if (lecture || isEmitted || !artisan?.id) return
    const hasContent = clientName.trim().length > 0 ||
      [...lines, ...materialLines, ...fraisLines, ...customTables.flatMap((tbl) => tbl.lines || [])]
        .some((l) => (l.description || '').trim().length > 0)
    if (!hasContent) return
    attente.current = setTimeout(() => {
      attente.current = null
      saveDraftRef.current({ silent: true })
    }, 1500)
    return annulerLAttente
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contenuBrouillon])

  // Éditeur fermé, écran quitté ou page rechargée pendant cette attente : le brouillon part tout de suite. Un effet de mise
  // en page, car son nettoyage passe avant celui du dessus, qui annule l'attente.
  useLayoutEffect(() => {
    if (!garderEnQuittant) return
    const enregistrerLAttente = () => {
      if (!attente.current) return
      annulerLAttente()
      saveDraftRef.current({ silent: true, siChange: true })
    }
    window.addEventListener('pagehide', enregistrerLAttente)
    return () => {
      window.removeEventListener('pagehide', enregistrerLAttente)
      enregistrerLAttente()
    }
  }, [garderEnQuittant])

  const saveAndSend = async () => {
    if (lecture || !artisan?.id) return
    if (faturaInvoiceXpressEmitida) {
      toast.error(tx('Facture certifiée (InvoiceXpress) : elle ne peut plus être modifiée. Pour la corriger, émettez une note de crédit dans InvoiceXpress.'))
      return
    }
    if (!clientName.trim()) { toast.error(tx('Renseignez le nom du client')); return }
    // Avoir : prix négatifs autorisés (annulation). Le check ≠ 0 reste.
    const isAvoir = factureSubType === 'avoir'
    if (emissaoInvoiceXpress && isAvoir) {
      toast.error(tx('Les notes de crédit de cette société ne sont pas encore émises par InvoiceXpress depuis Vitfix Pro : émettez-la directement dans InvoiceXpress.'))
      return
    }
    const hasChiffredLine = [...lines, ...materialLines, ...fraisLines].some((l) =>
      (l.description || '').trim().length > 0 && (isAvoir ? l.priceHT !== 0 : l.priceHT > 0),
    )
    if (!hasChiffredLine) {
      toast.error(isAvoir
        ? tx('Ajoutez au moins une ligne avec un montant négatif (annulation)')
        : tx('Ajoutez au moins une prestation ou un matériau chiffré'),
      )
      return
    }
    if (isAvoir) {
      if (!parentInvoiceNumber.trim()) {
        toast.error(tx('Renseignez le numéro de la facture annulée par cet avoir')); return
      }
      if (avoirMotif.trim().length < 5 || avoirMotif.trim().length > 500) {
        toast.error(tx('Motif d\'annulation requis (5–500 caractères, preuve fiscale L123-22)')); return
      }
    }
    // Hard block : régime TVA incohérent (autoliquidation B2C, SIREN absent, etc.)
    // Bloque l'émission pour éviter une redevabilité indue (art. 283-3 CGI).
    if (blockSaveOnRegimeErrors()) return
    setSaving(true)
    try {
      // ── Attribution du numéro DÉFINITIF (méthode pro) ──
      // Jusqu'ici le document portait un numéro provisoire BR-AAAA-NNN (non
      // comptable). C'est SEULEMENT ici, à la validation, qu'on consomme le vrai
      // numéro de séquence (next_doc_number serveur, jamais un compteur du navigateur) —
      // d'où une numérotation comptable continue, sans trou (242 nonies A I 2°).
      // Un brouillon ouvert puis abandonné ne consomme donc aucun numéro légal.
      const provisional = docNumberRef.current || docNumber
      let finalNumber = provisional
      // Champs imposés par la fatura certifiée (numéro et date d'InvoiceXpress, ATCUD, signature, QR).
      let camposInvoiceXpress: Record<string, unknown> = {}
      // Un document déjà numéroté garde son type (useDocumentDevis, typeFige) : aucun orçamento ne devient fatura ici.
      if (emissaoInvoiceXpress && (!provisional || provisional.toUpperCase().startsWith('BR-'))) {
        // Même garde que la numérotation locale : le navigateur doit pouvoir enregistrer la fatura AVANT qu'elle soit
        // finalisée dans InvoiceXpress.
        if (!placePourEmettre(`fixit_documents_${artisan.id}`, buildPayload())) {
          toast.error(locale === 'pt'
            ? tx('Impossible de valider la facture')
            : messageEmissionArretee(new StockageNavigateurPleinError(), 'facture', 'validation'))
          return
        }
        // La fatura part aux Finanças et ne s'effacera plus : la personne le confirme d'abord.
        if (!confirmarEnvioAsFinancas(buildPayload(), locale === 'pt')) return
        try {
          const fatura = await pedirFaturaInvoiceXpress({ ...buildPayload(), docNumber: '', status: 'brouillon' })
          camposInvoiceXpress = camposDaFaturaInvoiceXpress(fatura)
          finalNumber = fatura.numero
          docNumberRef.current = fatura.numero
          setDocNumber(fatura.numero)
          setDocDate(fatura.data)
        } catch (err) {
          // Refus (série non communiquée à l'AT, totaux divergents, InvoiceXpress injoignable…) : aucun numéro, la fatura
          // reste un brouillon (sauvegarde automatique) et le message du serveur dit pourquoi.
          console.warn('[DevisBTP] émission InvoiceXpress refusée', err)
          toast.error(err instanceof ErroFaturaCertificada ? err.message : tx('Impossible de valider la facture'))
          return
        }
      } else if (!provisional || provisional.toUpperCase().startsWith('BR-')) {
        const sujet = docType === 'facture' ? 'facture' : 'devis'
        // Les messages détaillés (lib/emission-hors-serveur.ts) sont en français seulement : en portugais, le message
        // traduit « Impossible de valider… » du formulaire, comme dans DevisSection.
        const enPortugais = locale === 'pt'
        // Place dans le navigateur vérifiée AVANT de consommer un numéro du serveur : un stockage plein faisait
        // échouer l'enregistrement après coup, et le numéro tiré était perdu (trou dans la série).
        if (!placePourEmettre(`fixit_documents_${artisan.id}`, buildPayload())) {
          toast.error(enPortugais
            ? (docType === 'facture' ? tx('Impossible de valider la facture') : tx('Impossible de valider le devis'))
            : messageEmissionArretee(new StockageNavigateurPleinError(), sujet, 'validation'))
          return
        }
        docNumberRef.current = '' // purge le provisoire pour forcer le vrai numéro
        try {
          finalNumber = await fetchDocNumber()
        } catch (err) {
          // Serveur muet : aucun numéro attribué, le document reste un brouillon (enregistré par la sauvegarde
          // automatique) et l'utilisateur le lit.
          const message = enPortugais ? null : messageEmissionArretee(err, sujet, 'validation')
          if (!message) throw err
          toast.error(message)
          return
        }
      }
      // Facture déjà émise, validée une nouvelle fois sous le même numéro : son émission reste celle d'origine, et une
      // facture payée ne redevient pas « envoyée ». Un devis émis basculé en facture n'est pas une facture émise.
      const origine = initialData as { docType?: string; docNumber?: string; status?: string; sentAt?: string } | undefined
      const dejaEmise = docType === 'facture' && origine?.docType === 'facture' && origine.docNumber === finalNumber && factureEmise(origine)
      const maintenant = new Date().toISOString()
      const payload = {
        ...buildPayload(), docNumber: finalNumber, savedAt: maintenant,
        ...camposInvoiceXpress, emissaoInvoiceXpressPendente: undefined,
        status: dejaEmise ? origine.status : 'envoye', sentAt: dejaEmise ? origine.sentAt : maintenant,
      }
      // Identité = id stable : le doc passe de brouillon (sans numéro) à émis
      // (numéro légal attribué). On déduplique par id — retiré des brouillons,
      // (ré)inséré dans les documents émis.
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan.id}`) || '[]')
      const filtered = docs.filter((d: { id?: string }) => d.id !== payload.id)
      filtered.push(payload)
      localStorage.setItem(`fixit_documents_${artisan.id}`, JSON.stringify(filtered))
      // Fiche de la SOCIÉTÉ pour un salarié invité (voir saveDraft) ; les clés du navigateur ci-dessus restent
      // les siennes.
      void syncDocumentSafe(payload as Record<string, unknown>, idFicheDocuments(artisan) || artisan.id, langueDesMessages(locale))
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]')
      const newDrafts = drafts.filter((d: { id?: string }) => d.id !== payload.id)
      localStorage.setItem(`fixit_drafts_${artisan.id}`, JSON.stringify(newDrafts))
      toast.success(docType === 'facture' ? tx('Facture validée') : tx('Devis validé'))
      // Émis : le brouillon en attente ne doit plus reparaître.
      annulerLAttente()
      onSave?.(payload as never)
      onBack()
    } catch (err) {
      console.error('[DevisBTP] saveAndSend failed', err)
      toast.error(docType === 'facture' ? tx('Impossible de valider la facture') : tx('Impossible de valider le devis'))
    } finally {
      setSaving(false)
    }
  }

  return {
    saving, lastAutosaveAt, saveDraft, saveAndSend,
  }
}
