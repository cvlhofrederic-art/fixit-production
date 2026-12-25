'use client'

import { useState, useCallback } from 'react'
import { docIdentityKey, isStableDocId } from '@/lib/devis-utils'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { changerEtatDocumentSociete } from '@/lib/documents/societe-client'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { useLocale } from '@/lib/i18n/context'

// FR-V1 — Hook partagé entre FacturesSection et DevisSection pour gérer le
// flow d'annulation : brouillon → hard delete localStorage ; émis → modal.
// Évite de dupliquer la logique de manipulation localStorage et d'état.

export interface CancellableDoc {
  id?: string
  docNumber?: string
  status?: string
}

// FR-V1.1 — paramétré par docType pour éviter le bug "doc fantôme"
// (cf. audit code-reviewer #16). Pour facture, l'état émis se reconnaît à
// 'pending'/'paid'/'overdue'/'cancelled'/'refunded' (DB EN) ou 'paye'/
// 'en_retard'/'annule'/'rembourse' (localStorage FR).
// Devis « ✓ Accepté » ('accepted' en base, 'accepte' dans le navigateur) : émis, comme un devis signé. Absent de
// cette liste, il recevait la corbeille des brouillons, et la suppression posait deleted_at en base (réservé aux
// brouillons, migration 078) ; il passe désormais par l'annulation (accepted → cancelled, lib/validation.ts).
const DEVIS_EMITTED = new Set([
  'sent', 'signed', 'accepted', 'expired', 'cancelled',
  'envoye', 'signe', 'accepte', 'expire', 'annule',
])
const FACTURE_EMITTED = new Set([
  'pending', 'paid', 'overdue', 'cancelled', 'refunded',
  'paye', 'en_retard', 'annule', 'rembourse',
])

// Devis refusé ou expiré : statut terminal (DEVIS_TRANSITIONS, lib/validation.ts). Il ne s'annule pas (le serveur
// refuse expired → cancelled) et ne se supprime pas : la suppression douce est réservée aux brouillons, et chez un
// salarié invité le serveur la refuse (409), le devis revenant au rechargement. Ni corbeille ni « Annuler » sur ces
// devis (décision de Frédéric du 18/12/2026).
const DEVIS_TERMINAUX = new Set(['rejected', 'expired', 'refuse', 'expire'])

export function estDevisTerminal(status: string | undefined): boolean {
  return !!status && DEVIS_TERMINAUX.has(status)
}

export function isDocDraftStatus(
  status: string | undefined,
  docType: 'devis' | 'facture',
): boolean {
  if (!status) return true
  const emitted = docType === 'devis' ? DEVIS_EMITTED : FACTURE_EMITTED
  return !emitted.has(status)
}

interface UseDocumentCancelOptions<T extends CancellableDoc> {
  artisanId: string | undefined
  /** Type de document — déterminé l'enum DB pour isDocDraftStatus + autorise
   *  la modal côté caller (devis vs facture). */
  docType: 'devis' | 'facture'
  /** Identité unique d'un doc — par défaut comparaison par docNumber. */
  isSameDoc?: (a: T, b: T) => boolean
  /** Confirme la suppression brouillon ; retourner false annule. */
  confirmDraftDelete: (doc: T) => boolean
  /**
   * Brouillon supprimable ? Par défaut : statut hors des statuts émis (isDocDraftStatus). Une liste peut l'élargir :
   * un devis passé « envoyé » sans numéro définitif reste un brouillon (DevisSection, estDevisBrouillon).
   */
  estBrouillon?: (doc: T) => boolean
  /**
   * Salarié invité d'une société BTP : la suppression en base passe par le serveur. Depuis le navigateur, la RLS
   * filtrerait l'UPDATE sans renvoyer d'erreur, et le brouillon reviendrait au rechargement
   * (lib/documents/identite-documents.ts).
   */
  sousCompte?: boolean
  /** Callback pour rafraîchir la liste après mutation.
   *  Accepte un array OU un functional updater (préservation entrées DB-only). */
  setSavedDocuments: (docs: T[] | ((prev: T[]) => T[])) => void
}

interface UseDocumentCancelReturn<T extends CancellableDoc> {
  cancellingDoc: T | null
  setCancellingDoc: (doc: T | null) => void
  /** Appelé sur clic « Supprimer/Annuler » : route vers hard delete OU modal. */
  handleRemoveDoc: (doc: T) => void
  /** Appelé après succès API — marque le doc comme `annule` localement. */
  handleCancelled: () => void
}

/**
 * Logique partagée d'annulation/suppression pour les listes devis/facture.
 * Pas de hard delete côté DB — Supabase RLS refuse DELETE sur ces tables ;
 * la « suppression » brouillon retire seulement de localStorage côté client.
 */
export function useDocumentCancel<T extends CancellableDoc>(
  opts: UseDocumentCancelOptions<T>,
): UseDocumentCancelReturn<T> {
  const { artisanId, docType, isSameDoc, confirmDraftDelete, setSavedDocuments, sousCompte, estBrouillon } = opts
  const [cancellingDoc, setCancellingDoc] = useState<T | null>(null)
  // Refus de la suppression dits dans la langue de l'écran.
  const estPt = useLocale() === 'pt'

  const matchDoc = (a: T, b: T): boolean => {
    if (isSameDoc) return isSameDoc(a, b)
    // Identité STABLE : id d'abord (les brouillons n'ont pas de numéro),
    // fallback docNumber pour les docs legacy sans id.
    const ka = docIdentityKey(a)
    const kb = docIdentityKey(b)
    return Boolean(ka) && ka === kb
  }

  const handleRemoveDoc = useCallback((doc: T) => {
    if (estBrouillon ? estBrouillon(doc) : isDocDraftStatus(doc.status, docType)) {
      if (!confirmDraftDelete(doc)) return
      // FR-V1.2 — Sync write-through cache localStorage avec la mutation.
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisanId}`) || '[]') as T[]
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisanId}`) || '[]') as T[]
      localStorage.setItem(`fixit_documents_${artisanId}`, JSON.stringify(docs.filter(d => !matchDoc(d, doc))))
      localStorage.setItem(`fixit_drafts_${artisanId}`, JSON.stringify(drafts.filter(d => !matchDoc(d, doc))))
      // CRITIQUE : functional update sur `prev` qui contient déjà le merge
      // localStorage + DB. Ne PAS faire `setSavedDocuments([...updDocs, ...updDrafts])`
      // car ça écraserait les entrées DB-only — incident Sud travaux 2026-05-26 :
      // 10 factures DB ont disparu de l'UI après une annulation parce que ce pattern
      // tronquait le state au contenu localStorage uniquement.
      setSavedDocuments(prev => prev.filter(d => !matchDoc(d, doc)))
      // Rien n'a été supprimé en base (document que la base garde émis, refus du serveur) : il revient dans la liste et
      // dans le navigateur. Sinon il quittait l'écran, puis revenait au rechargement (relecture du 18/12/2026).
      const remettreLeDocument = () => {
        const remettre = (cle: string, avant: T[]) => {
          const retires = avant.filter(d => matchDoc(d, doc))
          if (retires.length === 0) return
          const actuels = JSON.parse(localStorage.getItem(cle) || '[]') as T[]
          localStorage.setItem(cle, JSON.stringify([...actuels.filter(d => !matchDoc(d, doc)), ...retires]))
        }
        remettre(`fixit_documents_${artisanId}`, docs)
        remettre(`fixit_drafts_${artisanId}`, drafts)
        setSavedDocuments(prev => (prev.some(d => matchDoc(d, doc)) ? prev : [...prev, doc]))
      }
      // Soft-delete DB si le brouillon y est AUSSI persisté (id UUID stable).
      // Sans ça, un brouillon synchronisé en base (ex. DEV-2026-010) réapparaît
      // au rechargement : fetchDocumentsFromSupabase filtre `deleted_at IS NULL`
      // sans filtrer le statut. No-op si le doc n'est pas en base (0 ligne).
      // RLS `devis_owner_update`/`factures_owner_update` autorise l'UPDATE par le
      // propriétaire ; le hard-DELETE reste bloqué (soft-delete only).
      const dbId = (doc as { id?: string }).id
      if (dbId && isStableDocId(dbId)) {
        if (sousCompte) {
          // Le brouillon a déjà quitté l'écran : un refus doit se dire, sinon il revient au rechargement sans
          // qu'un mot ait été prononcé.
          void changerEtatDocumentSociete('supprimer_brouillon', docType, dbId).then(resultat => {
            if (resultat.ok) return
            // Refus : le serveur n'a rien supprimé, le document revient. Seule exception, rare : la réponse de la base
            // perdue après l'écriture (la corbeille suivante répond alors une réussite). Il ne revient pas s'il n'est pas
            // en base (resté dans le navigateur : la suppression locale suffit) ni si l'issue est inconnue (réseau).
            if (resultat.code !== 'document_introuvable' && resultat.code !== 'reseau_indisponible') remettreLeDocument()
            toast.error(messageRefusDocuments(resultat, estPt))
          })
        } else {
          const table = docType === 'facture' ? 'factures' : 'devis'
          // Seulement si la ligne est encore un brouillon en base, comme le serveur l'exige pour un salarié
          // (supprimerBrouillon) : une liste restée ouverte dans un autre onglet peut montrer en brouillon un document
          // émis depuis (numéro légal, signé), qui ne doit pas quitter la série.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(supabase.from(table) as any)
            .update({ deleted_at: new Date().toISOString() }, { count: 'exact' })
            .eq('id', dbId)
            .eq('status', 'draft')
            .then(async ({ error, count }: { error: unknown; count: number | null }) => {
              if (error) { console.warn('[doc-delete] soft-delete DB échoué', error); return }
              // Aucune ligne touchée, ou nombre non rendu : brouillon resté dans le navigateur (rien en base), ligne
              // déjà supprimée, ou ligne que la base garde émise. Celle-ci seule ne doit pas quitter l'écran en silence :
              // la relecture la reconnaît (émise et non supprimée).
              if (count) return
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const { data: emise, error: erreurLecture } = await (supabase.from(table) as any)
                .select('id').eq('id', dbId).neq('status', 'draft').is('deleted_at', null).maybeSingle()
              if (erreurLecture) { console.warn('[doc-delete] relecture après la suppression échouée', erreurLecture); return }
              if (!emise) return
              remettreLeDocument()
              toast.error(messageRefusDocuments({ message: '', code: 'brouillon_deja_emis' }, estPt))
            })
            .catch((e: unknown) => console.warn('[doc-delete] soft-delete DB échoué', e))
        }
      }
      return
    }
    setCancellingDoc(doc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artisanId, docType, confirmDraftDelete, setSavedDocuments, sousCompte, estBrouillon, estPt])

  const handleCancelled = useCallback(() => {
    if (!cancellingDoc) return
    // FR-V1.2 — Sync write-through cache localStorage avec la mutation.
    const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisanId}`) || '[]') as T[]
    const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisanId}`) || '[]') as T[]
    const mark = (d: T): T => matchDoc(d, cancellingDoc) ? ({ ...d, status: 'annule' } as T) : d
    localStorage.setItem(`fixit_documents_${artisanId}`, JSON.stringify(docs.map(mark)))
    localStorage.setItem(`fixit_drafts_${artisanId}`, JSON.stringify(drafts.map(mark)))
    // CRITIQUE : functional update préserve les entrées DB-only du state.
    setSavedDocuments(prev => prev.map(mark))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancellingDoc, artisanId, setSavedDocuments])

  return { cancellingDoc, setCancellingDoc, handleRemoveDoc, handleCancelled }
}
