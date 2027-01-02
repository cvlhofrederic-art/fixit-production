'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  cleDesDocuments, documentsDemandes, envoyerFichier, estPdf, etatDuDocument, lireDocumentsDeposes, lirePdf,
  type DocumentsDeposes, type LectureDocument, type RoleConformite,
} from '@/lib/conformite'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale, useTranslation } from '@/lib/i18n/context'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'
import type { WalletDocConfig } from '@/lib/walletConformite'
import { caseDocumentDejaDepose, nomDocumentPt } from '@/lib/wallet-conformite-pt'
import { useLiensFrais } from '@/hooks/useLiensFrais'

export interface EntreeConformite {
  artisan: Artisan
  orgRole: RoleConformite
  /** Pays de la fiche d'une société BTP, dont il donne les documents ; absent pour l'artisan, qui suit la langue. */
  pays?: Country
  /**
   * Vrai : les documents du navigateur sont relus dès qu'ils ont pu changer ailleurs (autre onglet, copie du serveur,
   * dépôt fini après être sorti de l'écran), puis juste avant d'écrire : deux dépôts de suite n'en perdent aucun.
   * Faux, comme dans l'écran actuel : la liste affichée au moment du geste est réécrite.
   */
  relire?: boolean
}

interface ContenuDuDossier {
  lien?: (valeur: string | undefined) => string | undefined
  note?: (docKey: string) => string | undefined
  fin?: string
}

/** Un dépôt s'est terminé dans ce même onglet ; l'événement « storage » ne part que vers les autres. */
const EVENEMENT_CONFORMITE = 'vitfix:conformite'
const ARRIVEES = [EVENEMENT_CONFORMITE, EVENEMENT_STOCKAGE_RESTAURE, 'storage']
const suivreLesArrivees = (relire: () => void) => {
  ARRIVEES.forEach(arrivee => globalThis.addEventListener(arrivee, relire))
  return () => ARRIVEES.forEach(arrivee => globalThis.removeEventListener(arrivee, relire))
}

/** Vrai si ce compte a lui-même déposé un fichier gardé ici ; ceux de la société sont sous la fiche du gérant. */
export const useADesDocuments = (artisan: Artisan): boolean => useSyncExternalStore(
  suivreLesArrivees, () => Object.values(lireDocumentsDeposes(cleDesDocuments(artisan))).some(doc => !!doc?.url), () => false,
)

type Changement = (documents: DocumentsDeposes) => DocumentsDeposes

/** Une copie qui ne se lit pas compte pour vide à l'écran ; écrire par-dessus perdrait les documents qu'elle contient. */
function refuserUneCopieIllisible(cle: string): void {
  const copie: unknown = JSON.parse(localStorage.getItem(cle) || '{}')
  if (typeof copie !== 'object' || copie === null || Array.isArray(copie)) throw new Error('liste des documents illisible')
}

/**
 * Change les documents gardés dans ce navigateur, à partir de ce qu'il contient à cet instant, et prévient l'écran ouvert.
 * Lève une erreur, sans rien écrire, si la copie ne se lit pas ou si le navigateur refuse d'écrire (stockage plein).
 */
export function changerLesDocuments(cle: string, changer: Changement): DocumentsDeposes {
  refuserUneCopieIllisible(cle)
  const documents = changer(lireDocumentsDeposes(cle))
  localStorage.setItem(cle, JSON.stringify(documents))
  globalThis.dispatchEvent(new Event(EVENEMENT_CONFORMITE))
  return documents
}

export async function jetonDeSession(): Promise<string | undefined> {
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token
}

/** Dit au syndic lié si le document est là et jusqu'à quand il vaut. Sans réponse, rien ne change ici. */
export async function prevenirLeSyndic(docKey: string, hasDocument: boolean, expiryDate?: string): Promise<void> {
  try {
    const jeton = await jetonDeSession()
    if (!jeton) return
    await fetch('/api/wallet-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${jeton}` },
      body: JSON.stringify({ docKey, hasDocument, expiryDate: expiryDate || null }),
    })
  } catch (erreur) {
    console.warn('[conformité] syndic non prévenu :', erreur instanceof Error ? erreur.message : erreur)
  }
}

/** Documents demandés à l'entreprise et documents déposés : dépôt, date de validité, retrait, dossier par e-mail. */
export function useConformite({ artisan, orgRole, pays, relire = false }: EntreeConformite) {
  const { t } = useTranslation()
  const isPt = useLocale() === 'pt'
  const storageKey = cleDesDocuments(artisan)
  const { liste, portugais, metierLabel, fallback, legalForm } = useMemo(
    () => documentsDemandes({ artisan, orgRole, pays, isPt }), [artisan, orgRole, pays, isPt])

  const [docs, setDocs] = useState<DocumentsDeposes>(() => lireDocumentsDeposes(storageKey))
  useEffect(() => {
    if (!relire) return
    return suivreLesArrivees(() => setDocs(lireDocumentsDeposes(storageKey)))
  }, [relire, storageKey])

  // Un document déjà déposé dans une case absente de la liste reste affiché : avec la liste portugaise, et, pour une
  // société française, s'il a été déposé (ou s'affiche) en portugais, où elle voyait cette liste avant le 24/12/2026.
  // Le design final (`relire`) les garde tous.
  const resteAffiche = (id: string) => relire || portugais || (!!pays && (isPt || nomDocumentPt(id) !== null))
  const WALLET_DOCS: WalletDocConfig[] = [
    ...liste,
    ...Object.entries(docs)
      .filter(([id, doc]) => !!doc?.url && resteAffiche(id) && !liste.some(d => d.id === id))
      .map(([id, doc]) => caseDocumentDejaDepose(id, doc.name, isPt)),
  ]
  const [uploading, setUploading] = useState<Record<string, boolean>>({})
  const [removing, setRemoving] = useState<Record<string, boolean>>({})
  const [savingExpiry, setSavingExpiry] = useState<Record<string, boolean>>({})
  const [editExpiry, setEditExpiry] = useState<string | null>(null)
  const [sendEmail, setSendEmail] = useState('')
  const [showUploadModal, setShowUploadModal] = useState<string | null>(null)
  const [scanResults, setScanResults] = useState<Record<string, LectureDocument>>({})
  const [scanning, setScanning] = useState<Record<string, boolean>>({})

  const saveToStorage = (updated: DocumentsDeposes) => {
    setDocs(updated)
    localStorage.setItem(storageKey, JSON.stringify(updated))
  }
  /** Écrit un changement, à partir de la liste relue ou de celle affichée, et rend la nouvelle liste. */
  const enregistrer = (changer: Changement): DocumentsDeposes => {
    if (relire) return changerLesDocuments(storageKey, changer)
    const updated = changer(docs)
    saveToStorage(updated)
    return updated
  }

  // Société BTP : « Voir » et « Envoyer le dossier » utilisent un lien frais (le lien gardé au dépôt cesse de s'ouvrir
  // au bout de 7 jours) ; la valeur enregistrée n'est pas réécrite. Côté artisan, rien ne change.
  const lienDocument = useLiensFrais(orgRole === 'pro_societe', Object.values(docs).map(d => d?.url))

  // Dépôt de l'écran actuel. Celui du design final continue quand on quitte l'écran (final/conformidade/depots.ts).
  const handleUpload = async (docKey: string, file: File) => {
    if (!artisan?.id) return
    setUploading(prev => ({ ...prev, [docKey]: true }))
    try {
      const jeton = await jetonDeSession()
      const url = await envoyerFichier(artisan.id, docKey, file, jeton)
      if (url) {
        const updated = { ...docs, [docKey]: { ...docs[docKey], url, uploadedAt: new Date().toISOString(), name: file.name } }
        saveToStorage(updated)
        void prevenirLeSyndic(docKey, true, docs[docKey]?.expiryDate)
        // Scan anti-fraude en arrière-plan (PDF uniquement)
        if (estPdf(file)) await lireApresDepot(artisan.id, docKey, file, updated, jeton)
      } else {
        // Réponse en erreur (session, droits, limite d'envois, format, taille, serveur) : rien n'est enregistré, on le
        // dit. Jamais data.error tel quel : français (anglais pour la limite d'envois), parfois un détail interne.
        toast.error(t('proDash.messagerie.docErreurEnvoi'))
      }
    } catch (e) {
      console.error('Upload wallet doc error:', e)
      toast.error(t('proDash.messagerie.docErreurEnvoi'))
    } finally {
      setUploading(prev => ({ ...prev, [docKey]: false }))
      setShowUploadModal(null)
    }
  }

  const lireApresDepot = async (ficheId: string, docKey: string, file: File, deposes: DocumentsDeposes, jeton?: string) => {
    setScanning(prev => ({ ...prev, [docKey]: true }))
    try {
      const scan = await lirePdf(ficheId, docKey, file, jeton)
      if (!scan) return
      setScanResults(prev => ({ ...prev, [docKey]: scan }))
      // Auto-fill date d'expiration si détectée
      const validTo = scan.extractedData?.validTo
      if (validTo && !docs[docKey]?.expiryDate) {
        saveToStorage({ ...deposes, [docKey]: { ...deposes[docKey], expiryDate: validTo } })
        void prevenirLeSyndic(docKey, true, validTo)
      }
    } catch (scanErr) {
      console.error('Scan anti-fraude error:', scanErr)
    } finally {
      setScanning(prev => ({ ...prev, [docKey]: false }))
    }
  }

  // `dater` et `retirer` lèvent aussitôt l'erreur du navigateur s'il refuse d'écrire ; la promesse est l'envoi au syndic.
  const dater = (docKey: string, date: string): Promise<void> | undefined => {
    const updated = enregistrer(documents => ({ ...documents, [docKey]: { ...documents[docKey], expiryDate: date } }))
    return updated[docKey]?.url ? prevenirLeSyndic(docKey, true, date) : undefined
  }
  const retirer = (docKey: string): Promise<void> => {
    enregistrer(({ [docKey]: _retire, ...restants }) => restants)
    return prevenirLeSyndic(docKey, false)
  }

  const setExpiry = async (docKey: string, date: string) => {
    setSavingExpiry(prev => ({ ...prev, [docKey]: true }))
    try {
      const envoi = dater(docKey, date)
      setEditExpiry(null)
      await envoi
    } finally {
      setSavingExpiry(prev => ({ ...prev, [docKey]: false }))
    }
  }

  const removeDoc = async (docKey: string) => {
    setRemoving(prev => ({ ...prev, [docKey]: true }))
    try {
      await retirer(docKey)
    } finally {
      setRemoving(prev => ({ ...prev, [docKey]: false }))
    }
  }

  /**
   * E-mail prêt à relire, avec le lien de chaque document déposé. `lien` : lien à y mettre pour une valeur enregistrée ;
   * `note` : ce qui suit le nom d'un document ; `fin` : phrase après la liste.
   */
  const adresseDuDossier = ({ lien = lienDocument, note, fin = '' }: ContenuDuDossier = {}) => {
    const deuxPoints = isPt ? ':' : ' :'
    const nom = artisan?.company_name || ''
    const lines = WALLET_DOCS.filter(d => docs[d.id]?.url).map(d => `${d.nom}${note?.(d.id) ?? ''}${deuxPoints} ${lien(docs[d.id].url)}`).join('\n')
    const sujet = t('proDash.wallet.dossierConformiteSubject')
    const subject = encodeURIComponent(isPt ? `${sujet}: ${nom || 'Profissional'}` : `${sujet} — ${nom || 'Artisan'}`)
    const greeting = isPt ? 'Olá' : 'Bonjour'
    const closing = isPt ? 'Com os melhores cumprimentos' : 'Cordialement'
    const telephone = artisan?.phone ? '\n' + artisan.phone : ''
    const suite = fin && `${fin}\n\n`
    const body = encodeURIComponent(`${greeting},\n\n${t('proDash.wallet.dossierConformiteBody')} ${nom}${deuxPoints}\n\n${lines}\n\n${suite}${closing},\n${nom}${telephone}`)
    return `mailto:${encodeURIComponent(sendEmail || '')}?subject=${subject}&body=${body}`
  }
  const handleSendDossier = () => { window.open(adresseDuDossier()) }

  return {
    docs, WALLET_DOCS, portugais, metierLabel, fallback, legalForm, getStatus: etatDuDocument, lienDocument,
    handleUpload, uploading, scanning, scanResults, setExpiry, savingExpiry, editExpiry, setEditExpiry, removeDoc, removing, dater, retirer,
    sendEmail, setSendEmail, adresseDuDossier, handleSendDossier, showUploadModal, setShowUploadModal,
  }
}
