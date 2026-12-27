// Réponse d'un professionnel à un client particulier, écrite depuis l'écran Messages (/api/pro/messagerie).
//
// L'espace client n'affiche que les messages de ses rendez-vous (`booking_messages`, lus par /api/booking-messages),
// jamais ceux de la Messagerie (`conversation_messages`) : une réponse rangée seulement là ne lui arrivait pas, alors que
// le professionnel la voyait envoyée (26/12/2026). Une lecture ou une écriture en échec lève : la route répond 500.

import { supabaseAdmin } from '@/lib/supabase-server'

/** Rendez-vous où le client lira la réponse, et nom de la société qui lui répond. */
export interface RendezVousDuFil { id: string; societe: string }

const RENDEZ_VOUS_RELUS = 100
const MESSAGES_RELUS = 50

function lignesLues<L>({ data, error }: { data: L[] | null; error: { message: string } | null }, objet: string): L[] {
  if (error) throw new Error(`${objet} : ${error.message}`)
  return data ?? []
}

/**
 * Celui du dernier échange (un message venu d'un rendez-vous garde son identifiant, `metadata.booking_id`), sinon le plus
 * récent. Jamais un rendez-vous annulé : l'espace client ne le montre plus. null si le client n'en a aucun avec ce
 * professionnel.
 */
export async function rendezVousDuFil({ artisanUserId, clientId, conversationId }: {
  artisanUserId: string; clientId: string; conversationId?: string
}): Promise<RendezVousDuFil | null> {
  const fiches = lignesLues(await supabaseAdmin
    .from('profiles_artisan').select('id, company_name').eq('user_id', artisanUserId), 'fiche du professionnel')
  if (fiches.length === 0) return null

  const rendezVous = lignesLues(await supabaseAdmin
    .from('bookings').select('id, artisan_id, status')
    .in('artisan_id', fiches.map((fiche) => fiche.id))
    .eq('client_id', clientId)
    .order('booking_date', { ascending: false })
    .limit(RENDEZ_VOUS_RELUS), 'rendez-vous du client').filter((rdv) => rdv.status !== 'cancelled')
  if (rendezVous.length === 0) return null

  const echanges = conversationId ? lignesLues(await supabaseAdmin
    .from('conversation_messages').select('metadata')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(MESSAGES_RELUS), 'messages de la conversation') : []
  const parIdentifiant = new Map(rendezVous.map((rdv) => [rdv.id, rdv]))
  const duDernierEchange = echanges.map((message) => parIdentifiant.get(message.metadata?.booking_id)).find(Boolean)
  const choisi = duDernierEchange ?? rendezVous[0]
  return { id: choisi.id, societe: fiches.find((fiche) => fiche.id === choisi.artisan_id)?.company_name || '' }
}

/** Range la réponse dans les messages du rendez-vous, comme celles écrites depuis l'agenda. */
export async function remettreAuClient(rendezVous: RendezVousDuFil, message: {
  expediteur: string; type: 'text' | 'photo' | 'voice'; contenu: string; pieceJointe?: string
}): Promise<void> {
  const { error } = await supabaseAdmin.from('booking_messages').insert({
    booking_id: rendezVous.id,
    sender_id: message.expediteur,
    sender_role: 'artisan',
    sender_name: rendezVous.societe,
    content: message.contenu,
    type: message.type,
    ...(message.pieceJointe ? { attachment_url: message.pieceJointe } : {}),
  })
  if (error) throw new Error(`message non remis au client : ${error.message}`)
}
