'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { subscribeWithReconnect } from '@/lib/realtime-reconnect'
import { coteDuMessage, type DocumentPro } from '@/lib/messagerie-pro'
import type { EtatLecture } from './useLectureDocuments'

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
  /** Un message vient d'arriver ou de changer, dans n'importe quelle conversation. */
  surTempsReel?: (message: Message) => void
  /**
   * Une réponse arrivée trop tard ne touche pas au fil : celle d'une conversation qu'on vient de quitter, ou d'une lecture
   * partie avant un envoi, une action ou une lecture plus récente.
   */
  filStrict?: boolean
}

/** À qui l'on écrit : une conversation, ou un client avec qui il n'y en a pas encore. */
export type Destinataire = Pick<Conversation, 'contact_id' | 'contact_type' | 'contact_name'>

const PAUSE_CONVERSATIONS = 8000
const PAUSE_MESSAGES = 5000

/** Un document est un message texte dont `metadata.document` décrit la pièce (contrat : lib/messagerie-pro.ts). */
export const corpsDuMessage = (compte: string, vers: Destinataire, content: string, metadata: Record<string, unknown> = {}) => ({
  contact_id: vers.contact_id,
  sender_id: compte,
  contact_type: vers.contact_type,
  contact_name: vers.contact_name,
  content,
  type: 'text',
  metadata: { cote: 'artisan', ...metadata },
})

/** Envoie un message (`POST`) ou une action sur un ordre de service (`PATCH`) au nom de la société. */
export const ecrireMessagerie = async (compte: string, method: 'POST' | 'PATCH', corps: Record<string, unknown>) => fetch('/api/pro/messagerie', {
  method,
  headers: { 'Content-Type': 'application/json', ...await enTeteDuCompte() },
  body: JSON.stringify({ ...corps, artisan_user_id: compte }),
})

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

export function useMessagerie({ artisan, onConversationRead, signaler, surTempsReel, filStrict = false }: Readonly<EntreeMessagerie>) {
  const { user_id: compte } = artisan
  const cleListe = `fixit_messagerie_convs_${artisan.id}`
  const debutCleFil = `fixit_messagerie_msgs_${artisan.id}_`

  const [conversations, setConversations] = useState<Conversation[]>(() => lireCache<Conversation[]>(cleListe) ?? [])
  const [ouverte, setOuverte] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [chargement, setChargement] = useState(false)
  const [lectureListe, setLectureListe] = useState<EtatLecture>('en cours')
  const [filLu, setFilLu] = useState<{ id: string; etat: EtatLecture }>()
  const [envoiEnCours, setEnvoiEnCours] = useState(false)
  const [nonLusParticuliers, setNonLusParticuliers] = useState(0)
  const [nonLusPro, setNonLusPro] = useState(0)
  // Rappel du parent lu par référence : une nouvelle fonction à chaque rendu du parent ne doit pas relancer l'ouverture
  // de la conversation.
  const prevenir = useRef(onConversationRead)
  const annoncer = useRef(surTempsReel)
  useEffect(() => { prevenir.current = onConversationRead; annoncer.current = surTempsReel })
  const filOuvert = useRef<string>(undefined)
  // Rang de la dernière lecture lancée, et de la dernière dont le fil tient compte.
  const lancee = useRef(0)
  const appliquee = useRef(0)

  /** Change le fil affiché ; les lectures déjà en route ne connaissent pas ce changement et ne l'effacent pas. */
  const changerMessages: typeof setMessages = useCallback((suite) => {
    lancee.current += 1
    appliquee.current = lancee.current
    setMessages(suite)
  }, [])

  // Une réponse en erreur (429, 500…) ne remplace jamais la liste affichée ni sa copie. Rend la liste lue, ou `null`.
  const relireConversations = useCallback(async (): Promise<Conversation[] | null> => {
    const echouer = () => {
      setLectureListe((avant) => (avant === 'faite' ? avant : 'en échec'))
      return null
    }
    try {
      const headers = await enTeteDuCompte()
      const demander = (genre: Conversation['contact_type']) => fetch(`/api/pro/messagerie?artisan_user_id=${compte}&contact_type=${genre}`, { headers })
      const reponses = await Promise.all([demander('particulier'), demander('pro')])
      if (reponses.some((r) => !r.ok)) {
        console.warn('[messagerie] conversations non rechargées', ...reponses.map((r) => r.status))
        return echouer()
      }
      const [particuliers, pros] = (await Promise.all(reponses.map((r) => r.json())))
        .map((lu): Conversation[] => (Array.isArray(lu.conversations) ? lu.conversations : []))
      const toutes = [...particuliers, ...pros].sort((a, b) => dernierMessage(b) - dernierMessage(a))
      setConversations((avant) => (memeContenu(avant, toutes) ? avant : toutes))
      setNonLusParticuliers(nonLus(particuliers))
      setNonLusPro(nonLus(pros))
      setLectureListe('faite')
      ecrireCache(cleListe, toutes)
      return toutes
    } catch (e) {
      console.error('[messagerie] load conversations error:', e)
      const gardees = lireCache<Conversation[]>(cleListe)
      if (gardees) setConversations(gardees)
      return echouer()
    }
  }, [compte, cleListe])

  /**
   * `silencieux` (relecture régulière, temps réel, après un envoi) : ni la liste ni la cloche ne sont relues, elles ont
   * leur propre rythme. `indicateur` : l'attente se voit, à l'ouverture d'une conversation sans copie locale. Rend les
   * messages lus, ou `null`.
   */
  const relireMessages = useCallback(async (id: string, silencieux = false, indicateur = !silencieux): Promise<Message[] | null> => {
    lancee.current += 1
    const rang = lancee.current
    const depassee = () => filStrict && filOuvert.current === id && rang < appliquee.current
    const tropTard = () => depassee() || (filStrict && filOuvert.current !== id)
    const echouer = () => {
      if (!tropTard()) setFilLu((avant) => (avant?.id === id && avant.etat === 'faite' ? avant : { id, etat: 'en échec' }))
      return null
    }
    if (indicateur) setChargement(true)
    try {
      const res = await fetch(`/api/pro/messagerie?artisan_user_id=${compte}&conversation_id=${id}`, { headers: await enTeteDuCompte() })
      if (!res.ok) {
        console.warn('[messagerie] messages non rechargés', res.status)
        return echouer()
      }
      const lu = await res.json()
      if (!Array.isArray(lu.messages)) return echouer()
      const recus = lu.messages as Message[]
      if (!depassee()) ecrireCache(debutCleFil + id, recus)
      if (tropTard()) return recus
      appliquee.current = rang
      setMessages((avant) => (memeContenu(avant, recus) ? avant : recus))
      setFilLu((avant) => (avant?.id === id && avant.etat === 'faite' ? avant : { id, etat: 'faite' }))
      if (silencieux) return recus
      void relireConversations()
      prevenir.current?.()
      return recus
    } catch (e) {
      console.error('[messagerie] load messages error:', e)
      // Déjà affichée à l'ouverture, la copie locale peut être plus ancienne que le fil : elle n'a pas le dernier envoi.
      const gardes = filStrict ? null : lireCache<Message[]>(debutCleFil + id)
      if (gardes) setMessages(gardes)
      return echouer()
    } finally {
      if (indicateur) setChargement(false)
    }
  }, [compte, relireConversations, debutCleFil, filStrict])

  const relireApres = async (id: string) => {
    await relireMessages(id, true)
    void relireConversations()
  }

  const poster = (vers: Conversation, content: string, metadata?: Record<string, unknown>) =>
    ecrireMessagerie(compte, 'POST', corpsDuMessage(compte, { ...vers, contact_name: artisan.company_name || 'Artisan' }, content, metadata))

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
      const res = await ecrireMessagerie(compte, 'PATCH', { message_id: messageId, action, artisan_name: artisan.company_name || 'Artisan', ...plus })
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
    filOuvert.current = idOuverte
    if (!idOuverte) return
    // Sans copie locale : jamais les messages de la conversation précédente sous ce contact.
    const gardes = lireCache<Message[]>(debutCleFil + idOuverte)
    setMessages(gardes ?? [])
    void relireMessages(idOuverte, false, !gardes)
    return relireRegulierement(() => void relireMessages(idOuverte, true), PAUSE_MESSAGES)
  }, [idOuverte, relireMessages, debutCleFil])

  const lectureFil: EtatLecture = filLu !== undefined && filLu.id === idOuverte ? filLu.etat : 'en cours'

  useEffect(() => {
    const table = { schema: 'public', table: 'conversation_messages' } as const
    const canal = supabase
      .channel(`messagerie_${compte}`)
      .on('postgres_changes', { event: 'INSERT', ...table }, ({ new: ligne }) => {
        const recu = ligne as Message
        // Messages du donneur d'ordre seulement : les miens arrivent par la relecture. Par côté et non par expéditeur :
        // en démonstration, le syndic peut être le même compte.
        if (ouverte && recu.conversation_id === ouverte.id && coteDuMessage(recu, ouverte.artisan_id || compte) !== 'artisan') {
          changerMessages((avant) => (avant.some((m) => m.id === recu.id) ? avant : [...avant, recu]))
          // Une lecture en route vient d'être écartée, peut-être la première : le fil entier se relit sans attendre.
          if (filStrict) void relireMessages(ouverte.id, true)
        }
        void relireConversations()
        annoncer.current?.(recu)
      })
      .on('postgres_changes', { event: 'UPDATE', ...table }, ({ new: ligne }) => {
        if (ouverte) void relireMessages(ouverte.id, true)
        annoncer.current?.(ligne as Message)
      })
    subscribeWithReconnect(canal, (statut, err) => {
      console.error(`[MessagerieArtisan] Realtime ${statut}:`, err)
    })
    return () => { void supabase.removeChannel(canal) }
  }, [compte, ouverte, relireConversations, relireMessages, changerMessages, filStrict])

  return {
    conversations, ouverte, ouvrir: setOuverte, messages, chargement, envoiEnCours,
    nonLusParticuliers, nonLusPro, envoyerTexte, envoyerDocument, agirSurOrdre,
    lectureListe, lectureFil, relireConversations, relireMessages, changerMessages,
  }
}
