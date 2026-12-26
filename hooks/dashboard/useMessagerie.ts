'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { subscribeWithReconnect } from '@/lib/realtime-reconnect'
import { coteDuMessage, type DocumentPro } from '@/lib/messagerie-pro'

/**
 * Messagerie de l'artisan et de la société BTP : conversations, fil ouvert, envois et ordres de service. L'écran garde
 * ce qui se choisit (onglet, recherche, saisie, fenêtres) et dit lui-même les refus, par `signaler`.
 */

export type Conversation = {
  id: string
  artisan_id: string
  contact_id: string
  contact_type: 'particulier' | 'pro'
  contact_name: string
  contact_avatar: string
  last_message_at: string
  last_message_preview: string
  unread_count: number
  created_at: string
}

export type OrdreDeService = {
  titre: string
  adresse: string
  date_souhaitee: string
  description: string
  urgence: 'basse' | 'normale' | 'haute' | 'urgente'
  statut: 'en_attente' | 'accepte' | 'refuse' | 'en_cours' | 'termine'
  mission_id?: string
  arrival_time?: string
}

export type Message = {
  id: string
  conversation_id: string
  sender_id: string
  type: 'text' | 'ordre_mission' | 'photo' | 'voice' | 'system'
  content: string
  ordre_mission?: OrdreDeService
  /** metadata.cote ('artisan' | 'donneur_ordre') et metadata.document : cf. lib/messagerie-pro.ts */
  metadata: Record<string, unknown>
  read: boolean
  created_at: string
}

/** `sans rendez-vous` : un particulier sans rendez-vous n'a aucun endroit où lire la réponse (lib/messagerie-rendez-vous.ts). */
export type Refus = 'sans rendez-vous' | 'envoi' | 'action'

interface EntreeMessagerie {
  artisan: { id: string; user_id: string; company_name?: string }
  /** Une conversation vient d'être ouverte et lue : la cloche du parent se met à jour. */
  onConversationRead?: () => void
  /** Appelé dès que le serveur refuse ou ne répond pas, avant toute relecture. */
  signaler: (refus: Refus) => void
}

const PAUSE_CONVERSATIONS = 8000
const PAUSE_MESSAGES = 5000

/** En-tête du compte connecté ; vide sans session. */
export async function enTeteDuCompte(): Promise<Record<string, string>> {
  const jeton = (await supabase.auth.getSession()).data.session?.access_token || ''
  return jeton ? { Authorization: `Bearer ${jeton}` } : {}
}

/** Même contenu (réponse d'une relecture identique à l'affichage) : l'état garde sa référence, rien ne se redessine. */
const memeContenu = (a: unknown[], b: unknown[]): boolean => a.length === b.length && JSON.stringify(a) === JSON.stringify(b)

/** Copie locale, pour un affichage immédiat au retour ; quota plein ou stockage bloqué : ignoré. */
function ecrireCache(cle: string, valeur: unknown) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur))
  } catch (e) {
    console.warn('[messagerie] cache local indisponible', e)
  }
}

/** Copie locale, ou `null` si elle manque ou ne se lit pas. */
function lireCache<T>(cle: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(cle) || 'null') as T | null
  } catch (e) {
    console.warn('[messagerie] cache local illisible', e)
    return null
  }
}

const nonLus = (conversations: readonly Conversation[]): number => conversations.reduce((total, c) => total + (c.unread_count || 0), 0)
const dernierMessage = (c: Conversation): number => new Date(c.last_message_at).getTime()

/** Appelle `relire` à l'ouverture puis régulièrement, sauf onglet du navigateur caché. */
function relireRegulierement(relire: () => void, pause: number): () => void {
  const minuterie = setInterval(() => {
    if (!document.hidden) relire()
  }, pause)
  return () => clearInterval(minuterie)
}

export function useMessagerie({ artisan, onConversationRead, signaler }: Readonly<EntreeMessagerie>) {
  const { user_id: compte } = artisan
  const cleListe = `fixit_messagerie_convs_${artisan.id}`
  const debutCleFil = `fixit_messagerie_msgs_${artisan.id}_`

  const [conversations, setConversations] = useState<Conversation[]>(() => lireCache<Conversation[]>(cleListe) ?? [])
  const [ouverte, setOuverte] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [chargement, setChargement] = useState(false)
  const [envoiEnCours, setEnvoiEnCours] = useState(false)
  const [nonLusParticuliers, setNonLusParticuliers] = useState(0)
  const [nonLusPro, setNonLusPro] = useState(0)
  // Rappel du parent lu par référence : une nouvelle fonction à chaque rendu du parent ne doit pas relancer l'ouverture
  // de la conversation.
  const prevenir = useRef(onConversationRead)
  useEffect(() => { prevenir.current = onConversationRead })

  // Une réponse en erreur (429, 500…) ne remplace jamais la liste affichée ni sa copie.
  const relireConversations = useCallback(async () => {
    try {
      const headers = await enTeteDuCompte()
      const demander = (genre: Conversation['contact_type']) => fetch(`/api/pro/messagerie?artisan_user_id=${compte}&contact_type=${genre}`, { headers })
      const reponses = await Promise.all([demander('particulier'), demander('pro')])
      if (reponses.some((r) => !r.ok)) {
        console.warn('[messagerie] conversations non rechargées', ...reponses.map((r) => r.status))
        return
      }
      const [particuliers, pros] = (await Promise.all(reponses.map((r) => r.json())))
        .map((lu): Conversation[] => (Array.isArray(lu.conversations) ? lu.conversations : []))
      const toutes = [...particuliers, ...pros].sort((a, b) => dernierMessage(b) - dernierMessage(a))
      setConversations((avant) => (memeContenu(avant, toutes) ? avant : toutes))
      setNonLusParticuliers(nonLus(particuliers))
      setNonLusPro(nonLus(pros))
      ecrireCache(cleListe, toutes)
    } catch (e) {
      console.error('[messagerie] load conversations error:', e)
      const gardees = lireCache<Conversation[]>(cleListe)
      if (gardees) setConversations(gardees)
    }
  }, [compte, cleListe])

  /**
   * `silencieux` (relecture régulière, temps réel, après un envoi) : ni la liste ni la cloche ne sont relues, elles ont
   * leur propre rythme. `indicateur` : l'attente se voit, à l'ouverture d'une conversation sans copie locale.
   */
  const relireMessages = useCallback(async (id: string, silencieux = false, indicateur = !silencieux) => {
    if (indicateur) setChargement(true)
    try {
      const res = await fetch(`/api/pro/messagerie?artisan_user_id=${compte}&conversation_id=${id}`, { headers: await enTeteDuCompte() })
      if (!res.ok) {
        console.warn('[messagerie] messages non rechargés', res.status)
        return
      }
      const lu = await res.json()
      if (!Array.isArray(lu.messages)) return
      const recus = lu.messages as Message[]
      setMessages((avant) => (memeContenu(avant, recus) ? avant : recus))
      ecrireCache(debutCleFil + id, recus)
      if (silencieux) return
      void relireConversations()
      prevenir.current?.()
    } catch (e) {
      console.error('[messagerie] load messages error:', e)
      const gardes = lireCache<Message[]>(debutCleFil + id)
      if (gardes) setMessages(gardes)
    } finally {
      if (indicateur) setChargement(false)
    }
  }, [compte, relireConversations, debutCleFil])

  const relireApres = async (id: string) => {
    await relireMessages(id, true)
    void relireConversations()
  }

  const ecrire = async (method: 'POST' | 'PATCH', corps: Record<string, unknown>) => fetch('/api/pro/messagerie', {
    method,
    headers: { 'Content-Type': 'application/json', ...await enTeteDuCompte() },
    body: JSON.stringify({ ...corps, artisan_user_id: compte }),
  })

  /** Un document est un message texte dont `metadata.document` décrit la pièce (contrat : lib/messagerie-pro.ts). */
  const poster = (vers: Conversation, content: string, metadata: Record<string, unknown> = {}) => ecrire('POST', {
    contact_id: vers.contact_id,
    sender_id: compte,
    contact_type: vers.contact_type,
    contact_name: artisan.company_name || 'Artisan',
    content,
    type: 'text',
    metadata: { cote: 'artisan', ...metadata },
  })

  /** Le message s'affiche tout de suite, sous un identifiant provisoire que la relecture remplace. */
  const envoyerTexte = async (texte: string) => {
    if (!ouverte) return
    setEnvoiEnCours(true)
    setMessages((avant) => [...avant, {
      id: `temp-${Date.now()}`, conversation_id: ouverte.id, sender_id: compte, type: 'text', content: texte,
      metadata: { cote: 'artisan' }, read: true, created_at: new Date().toISOString(),
    }])
    try {
      const res = await poster(ouverte, texte)
      if (!res.ok) signaler(res.status === 409 ? 'sans rendez-vous' : 'envoi')
      await relireApres(ouverte.id)
    } catch (e) {
      console.error('[messagerie] send error:', e)
      signaler('envoi')
    } finally {
      setEnvoiEnCours(false)
    }
  }

  /** Seulement à un donneur d'ordre. `false` : non envoyé, le formulaire reste ouvert et le dit. */
  const envoyerDocument = async (document: DocumentPro, contenu: string): Promise<boolean> => {
    if (ouverte?.contact_type !== 'pro') return false
    try {
      const res = await poster(ouverte, contenu, { document })
      if (!res.ok) return false
      await relireApres(ouverte.id)
      return true
    } catch (e) {
      console.error('[messagerie] send document error:', e)
      return false
    }
  }

  /** Accepter (avec `arrival_time` et `duration_hours`), refuser, démarrer ou terminer un ordre de service. */
  const agirSurOrdre = async (messageId: string, action: string, plus: Record<string, string> = {}) => {
    try {
      const res = await ecrire('PATCH', { message_id: messageId, action, artisan_name: artisan.company_name || 'Artisan', ...plus })
      if (!res.ok) signaler('action')
      if (ouverte) await relireApres(ouverte.id)
    } catch (e) {
      console.error('[messagerie] ordre action error:', e)
      signaler('action')
    }
  }

  useEffect(() => {
    void relireConversations()
    return relireRegulierement(() => void relireConversations(), PAUSE_CONVERSATIONS)
  }, [relireConversations])

  const idOuverte = ouverte?.id
  useEffect(() => {
    if (!idOuverte) return
    // Sans copie locale : jamais les messages de la conversation précédente sous ce contact.
    const gardes = lireCache<Message[]>(debutCleFil + idOuverte)
    setMessages(gardes ?? [])
    void relireMessages(idOuverte, false, !gardes)
    return relireRegulierement(() => void relireMessages(idOuverte, true), PAUSE_MESSAGES)
  }, [idOuverte, relireMessages, debutCleFil])

  useEffect(() => {
    const table = { schema: 'public', table: 'conversation_messages' } as const
    const canal = supabase
      .channel(`messagerie_${compte}`)
      .on('postgres_changes', { event: 'INSERT', ...table }, ({ new: ligne }) => {
        const recu = ligne as Message
        // Messages du donneur d'ordre seulement : les miens arrivent par la relecture. Par côté et non par expéditeur :
        // en démonstration, le syndic peut être le même compte.
        if (ouverte && recu.conversation_id === ouverte.id && coteDuMessage(recu, ouverte.artisan_id || compte) !== 'artisan') {
          setMessages((avant) => (avant.some((m) => m.id === recu.id) ? avant : [...avant, recu]))
        }
        void relireConversations()
      })
      .on('postgres_changes', { event: 'UPDATE', ...table }, () => {
        if (ouverte) void relireMessages(ouverte.id, true)
      })
    subscribeWithReconnect(canal, (statut, err) => {
      console.error(`[MessagerieArtisan] Realtime ${statut}:`, err)
    })
    return () => { void supabase.removeChannel(canal) }
  }, [compte, ouverte, relireConversations, relireMessages])

  return {
    conversations, ouverte, ouvrir: setOuverte, messages, chargement, envoiEnCours,
    nonLusParticuliers, nonLusPro, envoyerTexte, envoyerDocument, agirSurOrdre,
  }
}
