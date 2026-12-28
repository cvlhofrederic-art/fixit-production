import { useCallback, useEffect, useRef, useState } from 'react'
import { enTeteDuCompte } from '@/hooks/dashboard/useMessagerie'
import type { ChatMessage } from '@/lib/types'
import { MESSAGES_D_UN_RENDEZ_VOUS } from './limites'

export type LectureRendezVous = 'en cours' | 'faite' | 'en échec' | 'interdite'
/** `envoi` : fichier déposé, ou texte, que le serveur n'a pas enregistré ; `incertain` : réponse perdue, et rien n'a pu être relu. */
export type IssueRendezVous = 'envoyé' | 'refusé' | 'incertain'

/** Photo ou message vocal ; `adresse` une fois le fichier déposé : un nouvel essai ne le dépose pas deux fois. */
export interface Piece {
  type: 'photo' | 'voice'
  fichier: File
  adresse?: string
}

/** Texte que l'espace du client et la base connaissent déjà pour un message vocal. */
const TEXTE_VOCAL = '🎤 Message vocal'

const coupes = (messages: readonly ChatMessage[]): boolean => messages.length >= MESSAGES_D_UN_RENDEZ_VOUS

/** Les messages lus ; si le serveur a coupé les derniers, ceux que l'on connaît déjà restent. */
function completer(avant: readonly ChatMessage[], lus: ChatMessage[]): ChatMessage[] {
  if (!coupes(lus)) return lus
  const rendus = new Set(lus.map(({ id }) => id))
  return [...lus, ...avant.filter(({ id }) => !rendus.has(id))]
}

async function lireMessages(id: string): Promise<{ messages?: ChatMessage[]; interdits: boolean }> {
  try {
    const res = await fetch(`/api/booking-messages?booking_id=${encodeURIComponent(id)}`, { headers: await enTeteDuCompte() })
    const { data } = await res.json() as { data?: ChatMessage[] }
    return { messages: res.ok && Array.isArray(data) ? data : undefined, interdits: res.status === 403 }
  } catch (e) {
    console.error('[rendez-vous] messages non lus :', e)
    return { interdits: false }
  }
}

async function deposer(fichier: File): Promise<string | undefined> {
  const corps = new FormData()
  corps.append('file', fichier)
  corps.append('bucket', 'booking-attachments')
  corps.append('folder', 'messages')
  try {
    const res = await fetch('/api/upload', { method: 'POST', headers: await enTeteDuCompte(), body: corps })
    const { url } = await res.json() as { url?: string }
    return res.ok && url ? url : undefined
  } catch (e) {
    console.error('[rendez-vous] fichier non déposé :', e)
    return undefined
  }
}

/** Messages échangés avec le client sur un rendez-vous. Rien ne lève ni ne repart tout seul : l'issue est rendue. */
export function useMessagesDuRendezVous(id: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [lecture, setLecture] = useState<LectureRendezVous>('en cours')
  const monte = useRef(true)
  const derniere = useRef(0)

  const relire = useCallback(async (): Promise<ChatMessage[] | undefined> => {
    derniere.current += 1
    const numero = derniere.current
    const { messages: lus, interdits } = await lireMessages(id)
    // Une lecture partie avant un envoi ne le connaît pas : elle l'effacerait de l'écran.
    if (!monte.current || numero !== derniere.current) return lus
    if (lus) setMessages((avant) => completer(avant, lus))
    const enEchec = interdits ? 'interdite' : 'en échec'
    setLecture((avant) => (lus || avant === 'faite' ? 'faite' : enEchec))
    return lus
  }, [id])

  useEffect(() => {
    monte.current = true
    queueMicrotask(() => void relire())
    return () => { monte.current = false }
  }, [relire])

  /** Réponse perdue : le message est-il enregistré quand même ? Un message identique déjà connu ne compte pas. */
  const verifier = async (corps: Record<string, string>): Promise<IssueRendezVous> => {
    const connus = lecture === 'faite' ? new Set(messages.map((message) => message.id)) : undefined
    const lus = await relire()
    if (!lus) return 'incertain'
    const pareils = lus.filter((message) => message.sender_role === 'artisan' && message.content === corps.content && (message.attachment_url ?? '') === (corps.attachment_url ?? ''))
    if (pareils.length === 0) return coupes(lus) ? 'incertain' : 'refusé'
    if (!connus) return 'incertain'
    if (pareils.some((message) => !connus.has(message.id))) return 'envoyé'
    return coupes(lus) ? 'incertain' : 'refusé'
  }

  const poster = async (corps: Record<string, string>): Promise<IssueRendezVous> => {
    try {
      const res = await fetch('/api/booking-messages', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...await enTeteDuCompte() }, body: JSON.stringify({ booking_id: id, ...corps }),
      })
      if (res.status >= 400 && res.status < 500) return 'refusé'
      const { data } = await res.json() as { data?: ChatMessage }
      if (res.ok && data) {
        setMessages((avant) => [...avant.filter((message) => message.id !== data.id), data])
        void relire()
        return 'envoyé'
      }
    } catch (e) {
      console.error('[rendez-vous] envoi sans réponse :', e)
    }
    return verifier(corps)
  }

  const envoyerTexte = (texte: string) => poster({ content: texte.trim() })

  /** Rend la pièce à renvoyer si elle n'est pas partie. */
  const envoyerPiece = async (piece: Piece): Promise<{ issue: IssueRendezVous; piece: Piece }> => {
    const { type, fichier } = piece
    const adresse = piece.adresse ?? await deposer(fichier)
    if (!adresse) return { issue: 'refusé', piece }
    const issue = await poster({ content: type === 'voice' ? TEXTE_VOCAL : '', type, attachment_url: adresse })
    return { issue, piece: { ...piece, adresse } }
  }

  return { messages, coupes: coupes(messages), lecture, relire, envoyerTexte, envoyerPiece }
}
