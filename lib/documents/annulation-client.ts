/** Côté navigateur : annulation d'un devis ou d'une facture émis, avec son motif (fenêtres d'annulation des deux designs). */
import { isLegacyDocId, isStableDocId } from '@/lib/devis-utils'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { supabase } from '@/lib/supabase'

interface AnnulationDemandee {
  docType: 'devis' | 'facture'
  docNumber: string
  /** Joint s'il désigne un seul document (UUID, ou horodatage historique) : le serveur vérifie la ligne trouvée par numéro. */
  docId?: string
  reason: string
}

/** Annule le document au serveur ; rend le refus à afficher, ou null. Lève si le réseau ne répond pas. */
export async function annulerDocument({ docType, docNumber, docId, reason }: AnnulationDemandee, isPt: boolean): Promise<string | null> {
  const champIdentifiant = isStableDocId(docId) || isLegacyDocId(docId) ? { id: docId } : {}
  // Bearer token requis par /api/document-cancel (cf. lib/auth-helpers.ts
  // getAuthUser : 401 si pas d'Authorization header). Sans ça, l'annulation
  // retourne systématiquement Unauthorized en production.
  const { data: { session } } = await supabase.auth.getSession()
  const authHeader: Record<string, string> = session?.access_token
    ? { 'Authorization': `Bearer ${session.access_token}` }
    : {}
  const res = await fetch('/api/document-cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader },
    body: JSON.stringify({ docType, numero: docNumber, reason, ...champIdentifiant }),
  })
  const data = await res.json()
  if (res.ok) return null
  // Refus du serveur (code stable, texte français) : traduit dans la langue de l'écran. La limite de débit
  // (429) répond sans code, en anglais.
  const code = data?.code ?? (res.status === 429 ? 'trop_de_requetes' : undefined)
  return messageRefusDocuments({ message: data?.error || (isPt ? 'Erro ao anular' : 'Erreur lors de l\'annulation'), code }, isPt)
}
