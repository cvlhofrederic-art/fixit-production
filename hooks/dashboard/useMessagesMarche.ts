'use client'

import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { appelDuCompte, envoiJson } from '@/lib/marches/appel-du-compte'
import type { EtatLecture, FicheBourse, MessageMarche } from '@/lib/marches/types'

interface EntreeMessages {
  fiche: FicheBourse | null | undefined
  isSociete: boolean
  isPt: boolean
  /** L'écran montre lui-même l'échec : pas de message en plus. */
  muet?: boolean
  /** Message commencé puis laissé, à reprendre. */
  depart?: string
}

/** Conversation avec le donneur d'ordre autour d'une candidature. */
export function useMessagesMarche({ fiche, isSociete, isPt, muet = false, depart = '' }: EntreeMessages) {
  const [messages, setMessages] = useState<MessageMarche[]>([])
  const [unreadMessages, setUnreadMessages] = useState(0)
  const [msgInput, setMsgInput] = useState(depart)
  const [msgSending, setMsgSending] = useState(false)
  const [msgLoading, setMsgLoading] = useState(false)
  const [lecture, setLecture] = useState<EtatLecture>('en-cours')
  const ficheId = fiche?.id

  const loadMessages = useCallback(async (marcheId: string, candidatureId: string) => {
    setMsgLoading(true)
    try {
      const res = await appelDuCompte(isSociete, `/api/marches/${marcheId}/messages?candidature_id=${candidatureId}&artisan_id=${ficheId}`)
      setLecture(res.ok ? 'ok' : 'echec')
      if (res.ok) {
        const data = await res.json()
        setMessages(data.messages || [])
        setUnreadMessages(data.unread_count || 0)
      }
    } catch {
      setLecture('echec')
      setMessages([])
    } finally {
      setMsgLoading(false)
    }
  }, [ficheId, isSociete])

  /** Envoie le texte saisi. Rend vrai si le serveur l'a pris ; sinon le texte reste dans le champ. */
  const sendMessage = async (marcheId: string, candidatureId: string): Promise<boolean> => {
    if (!msgInput.trim() || msgSending) return false
    setMsgSending(true)
    try {
      const res = await appelDuCompte(isSociete, `/api/marches/${marcheId}/messages`, envoiJson({
        candidature_id: candidatureId,
        sender_type: 'artisan',
        sender_name: fiche?.company_name || fiche?.email || 'Artisan',
        content: msgInput.trim(),
      }))
      if (!res.ok) return false
      setMsgInput('')
      await loadMessages(marcheId, candidatureId)
      return true
    } catch (e) {
      console.error('Message send failed:', e)
      if (!muet) toast.error(isPt ? 'Erro ao enviar a mensagem' : 'Erreur d\'envoi du message')
      return false
    } finally {
      setMsgSending(false)
    }
  }

  return { messages, unreadMessages, msgInput, setMsgInput, msgSending, msgLoading, lecture, loadMessages, sendMessage }
}
