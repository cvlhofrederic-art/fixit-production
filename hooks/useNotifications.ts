import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { subscribeWithReconnect } from '@/lib/realtime-reconnect'
import { POLL_NOTIFICATIONS, POLL_MISSIONS, TOAST_LONG, TOAST_DEFAULT } from '@/lib/constants'
import type { Notification } from '@/lib/types'

/**
 * Sondage périodique « un seul intervalle à la fois » : appel immédiat puis toutes les `intervalleMs` tant que
 * l'onglet est visible ; rien tant qu'il est caché (reprise avec un appel immédiat quand il redevient visible).
 * Renvoie la fonction d'arrêt (intervalle coupé, écouteur retiré, requêtes en cours annulées).
 */
export function sonderQuandVisible(action: () => void | Promise<void>, intervalleMs: number, controleur: AbortController): () => void {
  let intervalle: ReturnType<typeof setInterval> | null = null
  const demarrer = () => {
    if (intervalle !== null) return
    void action()
    intervalle = setInterval(() => { void action() }, intervalleMs)
  }
  const suspendre = () => {
    if (intervalle === null) return
    clearInterval(intervalle)
    intervalle = null
  }
  const surVisibilite = () => { if (document.hidden) suspendre(); else demarrer() }
  if (!document.hidden) demarrer()
  document.addEventListener('visibilitychange', surVisibilite)
  return () => {
    suspendre()
    document.removeEventListener('visibilitychange', surVisibilite)
    controleur.abort()
  }
}

type RealtimeCallbacks = {
  onNavigate: (page: string) => void
  onNewBooking: (booking: any) => void
  getAuthToken: () => Promise<string | null>
  t: (key: string) => string
  isPt: boolean
  /** Société BTP (orgRole pro_societe) : ses messages partent de plusieurs comptes (gérant, co-gérant, secrétaire). */
  estSociete?: boolean
}

export function useNotifications(
  userId: string | undefined,
  artisanId: string | undefined,
  callbacks: RealtimeCallbacks
) {
  const { onNavigate, onNewBooking, getAuthToken, t, isPt } = callbacks
  // Refs stables pour éviter les closures stale dans le channel Realtime
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks
  const [notifications, setNotifications] = useState<any[]>([])
  const [showNotifDropdown, setShowNotifDropdown] = useState(false)
  const [unreadNotifCount, setUnreadNotifCount] = useState(0)
  const [unreadMsgCount, setUnreadMsgCount] = useState(0)
  /** Noms des conversations non lues, lus avec le compteur (Tableau de bord final). */
  const [unreadMsgSenders, setUnreadMsgSenders] = useState<string[]>([])
  // Browser notifications helper
  const sendBrowserNotif = useCallback((title: string, body: string, onClick?: () => void) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission !== 'granted') return
    if (document.visibilityState === 'visible') return
    try {
      const notif = new window.Notification(title, {
        body,
        icon: '/icon-192x192.png',
        badge: '/icon-192x192.png',
        tag: `vitfix-${Date.now()}`,
      })
      if (onClick) notif.onclick = () => { window.focus(); onClick(); notif.close() }
      setTimeout(() => notif.close(), TOAST_LONG)
    } catch {}
  }, [])

  // Request browser notification permission on mount
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (window.Notification.permission === 'default') {
      const timer = setTimeout(() => { window.Notification.requestPermission() }, TOAST_DEFAULT)
      return () => clearTimeout(timer)
    }
  }, [])

  // Requêtes en cours des sondages : annulées au démontage (plus de « Failed to fetch » à la fermeture de la page).
  const abandonRef = useRef<AbortController | null>(null)

  // Load notifications from API — paused when tab is hidden
  useEffect(() => {
    if (!userId) return
    const controleur = new AbortController()
    const loadNotifs = async () => {
      try {
        const token = await getAuthToken()
        const res = await fetch(`/api/syndic/notify-artisan?artisan_id=${userId}&limit=30`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controleur.signal,
        })
        if (res.ok) {
          const data = await res.json()
          if (data.notifications) {
            setNotifications(data.notifications)
            setUnreadNotifCount(data.notifications.filter((n: Notification) => !n.read).length)
          }
        }
      } catch {}
    }
    // Lot 8 Sentry du 28/10/2026 : un seul intervalle à la fois (avant, un montage onglet caché laissait courir deux
    // sondages en parallèle), rien tant que l'onglet est caché, annulation au démontage.
    return sonderQuandVisible(loadNotifs, POLL_NOTIFICATIONS, controleur)
  }, [userId])

  // Load unread message count — paused when tab is hidden
  const refreshUnreadMsgCount = useCallback(async () => {
    if (!userId) return
    const signal = abandonRef.current?.signal
    try {
      const token = await getAuthToken()
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {}
      const [clientsRes, proRes] = await Promise.all([
        fetch(`/api/pro/messagerie?artisan_user_id=${userId}&contact_type=particulier`, { headers, signal }),
        fetch(`/api/pro/messagerie?artisan_user_id=${userId}&contact_type=pro`, { headers, signal }),
      ])
      // Réponse en erreur (429, 500…) : le compteur affiché est conservé (avant : remis à 0, clignotement).
      if (!clientsRes.ok || !proRes.ok) return
      const [cd, pd] = await Promise.all([clientsRes.json(), proRes.json()])
      const nonLues: Array<{ contact_name?: string | null; unread_count?: number }> =
        [...(cd.conversations || []), ...(pd.conversations || [])].filter((c) => (c.unread_count || 0) > 0)
      setUnreadMsgCount(nonLues.reduce((s, c) => s + (c.unread_count || 0), 0))
      const noms = nonLues.map((c) => c.contact_name || '').filter(Boolean)
      // Mêmes noms qu'au sondage précédent : la liste garde son identité, aucun écran ne se redessine.
      setUnreadMsgSenders((avant) => (avant.join('\n') === noms.join('\n') ? avant : noms))
    } catch (e) {
      // Requête annulée au démontage ou à la fermeture de la page : rien à signaler.
      if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) return
      console.warn('[notifications] compteur de messages non lus non rechargé', e)
    }
  }, [userId, getAuthToken])

  useEffect(() => {
    if (!userId) return
    const controleur = new AbortController()
    abandonRef.current = controleur
    const arreter = sonderQuandVisible(refreshUnreadMsgCount, POLL_MISSIONS, controleur)
    return () => {
      arreter()
      if (abandonRef.current === controleur) abandonRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  // Realtime subscription for notifications + bookings + messages
  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`notifs_${userId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'artisan_notifications',
        filter: `artisan_id=eq.${userId}`,
      }, (payload) => {
        const n = payload.new as any
        const { t: _t, isPt: _isPt, onNavigate: _onNav } = callbacksRef.current
        if (n.artisan_id === userId) {
          setNotifications(prev => [n, ...prev].slice(0, 30))
          setUnreadNotifCount(prev => prev + 1)
          const typeLabels: Record<string, string> = {
            new_mission: `📋 ${_t('proDash.notifs.newMission')}`,
            mission_update: `🔄 ${_t('proDash.notifs.missionUpdate')}`,
            planning_change: `📅 ${_t('proDash.notifs.planningChange')}`,
            message: `💬 ${_t('proDash.notifs.message')}`,
            new_booking: `📅 ${_t('proDash.notifs.newBooking')}`,
            marche_new: _isPt ? '🏛️ Nova oportunidade disponível' : '🏛️ Nouveau marché disponible',
            marche_message: _isPt ? '💬 Mensagem sobre uma oportunidade' : '💬 Message sur un marché',
            marche_won: _isPt ? '🎉 Candidatura aceite!' : '🎉 Candidature acceptée !',
            marche_rejected: _isPt ? '❌ Candidatura recusada' : '❌ Candidature refusée',
            tva_threshold: _isPt ? '🧾 Alerta de IVA' : '🧾 Alerte TVA',
            marketplace_demande: _isPt ? '🏗️ Novo pedido no Marketplace da construção' : '🏗️ Nouvelle demande — Marketplace BTP',
            marketplace_accepte: _isPt ? '✅ Pedido aceite no Marketplace da construção' : '✅ Demande acceptée — Marketplace BTP',
            marketplace_refuse: _isPt ? '❌ Pedido recusado no Marketplace da construção' : '❌ Demande refusée — Marketplace BTP',
          }
          sendBrowserNotif(
            typeLabels[n.type] || (_isPt ? '🔔 Notificação Vitfix' : '🔔 Notification Vitfix'),
            n.message || n.title || _t('proDash.notifs.newNotif'),
            () => {
              if (n.type === 'new_mission') _onNav('missions')
              else if (n.type === 'message') _onNav('messages')
              else if (n.type === 'new_booking') _onNav('calendar')
              else if (n.type?.startsWith('marche_')) _onNav('marches')
              else if (n.type?.startsWith('marketplace_')) _onNav('marketplace_btp')
            }
          )
        }
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'conversation_messages',
      }, (payload) => {
        const msg = payload.new as any
        const { t: _t, isPt: _isPt, onNavigate: _onNav, estSociete: _estSociete } = callbacksRef.current
        // Société BTP : un message du côté prestataire (`metadata.cote = 'artisan'`) vient d'un autre de ses comptes
        // (co-gérant, secrétaire), ce n'est pas un message reçu. L'artisan garde le filtre d'avant (règle n° 1).
        const deLaSociete = _estSociete === true && msg.metadata?.cote === 'artisan'
        if (msg.sender_id !== userId && !deLaSociete) {
          setUnreadMsgCount(prev => prev + 1)
          sendBrowserNotif(
            _isPt ? '💬 Nova mensagem' : '💬 Nouveau message',
            msg.content ? (msg.content.length > 80 ? msg.content.substring(0, 80) + '…' : msg.content) : _t('proDash.notifs.newMsgReceived'),
            () => _onNav('messages')
          )
        }
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'bookings',
        filter: `artisan_id=eq.${artisanId}`,
      }, (payload) => {
        const b = payload.new as any
        const { isPt: _isPt, onNavigate: _onNav, onNewBooking: _onNew } = callbacksRef.current
        if (b.artisan_id === artisanId) {
          _onNew(b)
          sendBrowserNotif(
            _isPt ? '📅 Nova marcação' : '📅 Nouveau rendez-vous',
            _isPt
              ? `${b.booking_date || 'Data a confirmar'} · ${b.client_name || 'Novo cliente'}`
              : `${b.booking_date || 'Date à confirmer'} — ${b.client_name || 'Nouveau client'}`,
            () => _onNav('calendar')
          )
        }
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'booking_messages',
      }, (payload) => {
        const msg = payload.new as any
        if (msg.sender_role === 'client') {
          const { isPt: _isPt } = callbacksRef.current
          sendBrowserNotif(
            '💬 ' + (msg.sender_name || (_isPt ? 'Cliente' : 'Client')),
            msg.content ? (msg.content.length > 80 ? msg.content.substring(0, 80) + '…' : msg.content) : (_isPt ? 'Nova mensagem' : 'Nouveau message'),
            () => onNavigate('calendar')
          )
        }
      })

    subscribeWithReconnect(channel, (status, err) => {
      console.error(`[pro/dashboard] Realtime ${status}:`, err)
    })
    return () => { supabase.removeChannel(channel) }
  }, [userId, artisanId, sendBrowserNotif])

  return {
    notifications,
    setNotifications,
    showNotifDropdown,
    setShowNotifDropdown,
    unreadNotifCount,
    setUnreadNotifCount,
    unreadMsgCount,
    setUnreadMsgCount,
    unreadMsgSenders,
    refreshUnreadMsgCount,
    sendBrowserNotif,
  }
}
