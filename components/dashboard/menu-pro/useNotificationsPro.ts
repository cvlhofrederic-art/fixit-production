'use client'

import { toast } from 'sonner'
import type { Booking, Notification } from '@/lib/types'
import { notificationOuvreMessagerie } from '@/lib/messagerie-pro'

/**
 * Notifications de l'en-tête du tableau de bord pro (artisan et société BTP) : marquer comme lues, ouvrir l'écran qui
 * correspond, icône et ancienneté. Source commune des deux designs (06/12/2026) : l'en-tête « Rétro » (V5Header) et
 * celui du nouveau design (nouveau/EnTeteNouveau) font exactement la même chose au clic.
 */
export interface ProprietesNotificationsPro {
  artisan: { user_id?: string } | null
  isPt: boolean
  setUnreadNotifCount: (fn: (prev: number) => number) => void
  setNotifications: (fn: (prev: Notification[]) => Notification[]) => void
  setNotifLoading: (v: boolean) => void
  getDashAuthToken: () => Promise<string | null>
  bookings: Booking[]
  setSelectedBooking: (b: Booking) => void
  setShowBookingDetail: (v: boolean) => void
  navigateTo: (page: string) => void
  /** Referme la liste déroulante des notifications. */
  fermer: () => void
}

/** Identifiant de la réservation citée par une notification (`data_json` en texte ou en objet ; illisible → null). */
function reservationCitee(n: Notification): unknown {
  try {
    const donnees = typeof n.data_json === 'string' ? JSON.parse(n.data_json || '{}') : (n.data_json || {})
    return (donnees as Record<string, unknown>)?.booking_id ?? null
  } catch {
    // data_json mal formé : la notification ouvre l'agenda sans réservation précise.
    return null
  }
}

/** Écran ouvert par une notification, selon son type. */
export function ecranDeLaNotification(n: Notification): string {
  if (n.type === 'message' || n.type === 'booking_message') return 'messages'
  if (n.type === 'new_booking') return 'calendar'
  // Ordre de mission : à accepter dans Messagerie > Pro.
  if (notificationOuvreMessagerie(n)) return 'messages'
  if (n.type === 'new_mission' || n.type === 'planning_change') return 'calendar'
  if (n.type === 'devis_signed') return 'devis'
  if (n.type === 'tva_threshold') return 'comptabilite'
  if (n.type?.startsWith('marketplace_')) return 'marketplace_btp'
  return 'home'
}

/** Ancienneté courte d'une notification (« 5min », « 3h », « 2j » / « 2d »). */
export function tempsRelatifNotification(dateStr: string | undefined, isPt: boolean): string {
  if (!dateStr) return ''
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return isPt ? 'agora mesmo' : "à l'instant"
  if (mins < 60) return `${mins}min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}${isPt ? 'd' : 'j'}`
}

/** Genre d'une notification, pour son icône (émoji dans le design Rétro, icône Lucide dans le nouveau). */
export type GenreNotification = 'message' | 'reservation' | 'devis' | 'tva' | 'mission' | 'marketplace' | 'autre'

export function genreDeLaNotification(type?: string): GenreNotification {
  if (type === 'message' || type === 'booking_message') return 'message'
  if (type === 'new_booking') return 'reservation'
  if (type === 'devis_signed') return 'devis'
  if (type === 'tva_threshold') return 'tva'
  if (type === 'new_mission' || type === 'planning_change') return 'mission'
  if (type?.startsWith('marketplace_')) return 'marketplace'
  return 'autre'
}

async function marquerLues(props: ProprietesNotificationsPro, corps: Record<string, unknown>): Promise<void> {
  const token = await props.getDashAuthToken()
  await fetch('/api/syndic/notify-artisan', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(corps),
  })
}

export function useNotificationsPro(props: ProprietesNotificationsPro) {
  const { artisan, isPt, setNotifications, setUnreadNotifCount, setNotifLoading } = props

  const marquerToutLu = async () => {
    setNotifLoading(true)
    try {
      await marquerLues(props, { mark_all_read: true, artisan_id: artisan?.user_id })
      setNotifications(prev => prev.map(n => ({ ...n, read: true })))
      setUnreadNotifCount(() => 0)
    } catch {
      toast.error(isPt ? 'Impossível marcar as notificações como lidas' : 'Impossible de marquer les notifications comme lues')
    } finally {
      setNotifLoading(false)
    }
  }

  const ouvrirNotification = async (n: Notification) => {
    if (!n.read) {
      setNotifLoading(true)
      try {
        await marquerLues(props, { notification_id: n.id, artisan_id: artisan?.user_id })
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x))
        setUnreadNotifCount(prev => Math.max(0, prev - 1))
      } catch {
        toast.error(isPt ? 'Impossível marcar a notificação como lida' : 'Impossible de marquer la notification comme lue')
      } finally {
        setNotifLoading(false)
      }
    }
    props.fermer()

    const ecran = ecranDeLaNotification(n)
    if (n.type === 'new_booking') {
      const bookingId = reservationCitee(n)
      const trouvee = bookingId ? props.bookings.find((b: Booking) => b.id === bookingId) : null
      if (trouvee) {
        props.setSelectedBooking(trouvee)
        props.setShowBookingDetail(true)
      }
    }
    props.navigateTo(ecran)
  }

  return { marquerToutLu, ouvrirNotification }
}
