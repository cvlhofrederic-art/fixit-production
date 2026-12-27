import { useEffect, useRef } from 'react'
import { corpsDuMessage, ecrireMessagerie, type Destinataire, type Message, type useMessagerie } from '@/hooks/dashboard/useMessagerie'
import { coteDuMessage } from '@/lib/messagerie-pro'
import type { Artisan } from '@/lib/types'
import type { Etape } from './ordre'
import type { OrdresLus } from './useOrdres'

/** Quelqu'un à qui l'on écrit ; sans `id`, la conversation naît avec le premier message. */
export interface Contact extends Destinataire {
  id?: string
}

/** Une même personne peut avoir deux conversations : comme particulier, et comme professionnel. */
export const cleDuContact = ({ contact_type: type, contact_id: id }: Pick<Destinataire, 'contact_type' | 'contact_id'>): string => `${type} ${id}`

/** `incertain` : la réponse du serveur n'est pas arrivée, et la conversation n'a pas pu être relue pour savoir. */
export type Issue = 'envoyé' | 'refusé' | 'sans rendez-vous' | 'trop de messages' | 'incertain'
export interface Envoi {
  issue: Issue
  conversationId?: string
}
export type IssueAction = 'faite' | 'dépassée' | 'refusée' | 'incertaine'
export type Action = Exclude<Etape, 'en_attente'>

const REFUS: Readonly<Record<number, Issue>> = { 409: 'sans rendez-vous', 429: 'trop de messages' }
/** Le serveur a répondu non. Sans réponse, ou en panne, il a pu enregistrer quand même. */
const estUnRefus = (statut: number): boolean => statut >= 400 && statut < 500

interface EntreeEcritures {
  artisan: Artisan
  messagerie: ReturnType<typeof useMessagerie>
  ordres: OrdresLus
}

/** Envoyer un message, ou faire avancer un ordre de service. Rien ne lève ni ne repart tout seul : l'issue est rendue. */
export function useEcritures({ artisan, messagerie, ordres }: Readonly<EntreeEcritures>) {
  const { user_id: compte } = artisan
  const { ouverte, messages, lectureFil, lectureListe, relireConversations, relireMessages, changerMessages } = messagerie
  // Une réponse peut arriver après un changement de conversation : c'est celle d'alors qui compte, pas celle du clic.
  const affichee = useRef(ouverte?.id)
  useEffect(() => { affichee.current = ouverte?.id })

  /** Réponse perdue : le message est-il dans la conversation ? `connus` : ceux qui y étaient avant ; absent s'ils n'étaient pas lus. */
  const verifier = async (vers: Contact, contenu: string, connus: ReadonlySet<string> | undefined): Promise<Envoi> => {
    const conversationId = vers.id ?? await retrouver(vers)
    if (conversationId === undefined) return { issue: 'refusé' }
    const lus = conversationId === null ? null : await relireMessages(conversationId, true)
    if (!lus || !conversationId) return { issue: 'incertain' }
    const pareils = lus.filter((message) => coteDuMessage(message, compte) === 'artisan' && message.content?.trim() === contenu)
    if (pareils.length === 0) return { issue: 'refusé' }
    if (!connus) return { issue: 'incertain' }
    return pareils.some(({ id }) => !connus.has(id)) ? { issue: 'envoyé', conversationId } : { issue: 'refusé' }
  }

  /** Conversation née d'un premier message ; `null` si la liste n'a pas pu être relue. */
  const retrouver = async (vers: Contact): Promise<string | null | undefined> => {
    const liste = await relireConversations()
    return liste ? liste.find((c) => c.contact_id === vers.contact_id && c.contact_type === vers.contact_type)?.id : null
  }

  /** Rien n'était lu de la conversation, ou de la liste qui dirait qu'elle existe : un ancien message identique ne se distinguerait pas. */
  const messagesConnus = (vers: Contact): ReadonlySet<string> | undefined => {
    if (!vers.id) return lectureListe === 'faite' ? new Set() : undefined
    return ouverte?.id === vers.id && lectureFil === 'faite' ? new Set(messages.map(({ id }) => id)) : undefined
  }

  const envoyer = async (vers: Contact, texte: string, metadata?: Record<string, unknown>): Promise<Envoi> => {
    const contenu = texte.trim()
    const connus = messagesConnus(vers)
    try {
      const res = await ecrireMessagerie(compte, 'POST', corpsDuMessage(compte, vers, contenu, metadata))
      if (estUnRefus(res.status)) return { issue: REFUS[res.status] ?? 'refusé' }
      if (res.ok) {
        const lu = await res.json() as { message?: Message; conversation_id?: string }
        const { message, conversation_id: conversationId = vers.id } = lu
        if (message && affichee.current === message.conversation_id) {
          changerMessages((avant) => (avant.some(({ id }) => id === message.id) ? avant : [...avant, message]))
        }
        if (vers.id) void relireMessages(vers.id, true)
        void relireConversations()
        return { issue: 'envoyé', conversationId }
      }
    } catch (e) {
      console.error('[messagerie] envoi sans réponse :', e)
    }
    return verifier(vers, contenu, connus)
  }

  const relireLOrdre = async (id: string): Promise<unknown> => {
    const [lignes, fil] = await Promise.all([ordres.relire(), ouverte ? relireMessages(ouverte.id, true) : null])
    const ligne = lignes?.find((un) => un.id === id) ?? fil?.find((message) => message.id === id)
    return ligne?.ordre_mission
  }

  const agir = async (id: string, action: Action, plus: Record<string, string> = {}): Promise<IssueAction> => {
    let statut = 0
    try {
      const res = await ecrireMessagerie(compte, 'PATCH', { message_id: id, action, artisan_name: artisan.company_name || 'Artisan', ...plus })
      statut = res.status
      if (res.ok) {
        const { ordre_mission: enregistre } = await res.json() as { ordre_mission?: Message['ordre_mission'] }
        if (enregistre) {
          ordres.appliquer(id, { ...enregistre })
          changerMessages((avant) => avant.map((message) => (message.id === id ? { ...message, ordre_mission: enregistre } : message)))
        }
        void relireLOrdre(id)
        void relireConversations()
        return 'faite'
      }
    } catch (e) {
      console.error('[messagerie] action sans réponse :', e)
    }
    // Déjà traité ailleurs, ou réponse perdue : l'état du serveur fait foi.
    const actuel = await relireLOrdre(id) as { statut?: string; arrival_time?: string } | undefined
    if (statut === 409) return 'dépassée'
    if (estUnRefus(statut)) return 'refusée'
    if (!actuel) return 'incertaine'
    if (actuel.statut !== action) return 'refusée'
    // Accepté, mais à une autre heure que la mienne : par un collègue.
    return plus.arrival_time && actuel.arrival_time !== plus.arrival_time ? 'dépassée' : 'faite'
  }

  return { envoyer, agir }
}
