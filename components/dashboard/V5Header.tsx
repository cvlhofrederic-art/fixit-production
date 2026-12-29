'use client'

import { useLocale } from '@/lib/i18n/context'
import type { Notification, Booking } from '@/lib/types'
import { genreDeLaNotification, tempsRelatifNotification, useNotificationsPro, type GenreNotification } from '@/components/dashboard/menu-pro/useNotificationsPro'

/** Icône (émoji) de chaque genre de notification dans le design Rétro. */
const ICONES_NOTIFICATION: Record<GenreNotification, string> = {
  message: '💬', reservation: '📅', devis: '📄', tva: '🧮', mission: '📋', marketplace: '🏪', autre: '🔔',
}

interface V5HeaderProps {
  artisan: { user_id?: string; company_name?: string } | null
  initials: string
  notifications: Notification[]
  showNotifDropdown: boolean
  setShowNotifDropdown: (v: boolean) => void
  unreadNotifCount: number
  setUnreadNotifCount: (fn: (prev: number) => number) => void
  setNotifications: (fn: (prev: Notification[]) => Notification[]) => void
  notifLoading: boolean
  setNotifLoading: (v: boolean) => void
  getDashAuthToken: () => Promise<string | null>
  bookings: Booking[]
  setSelectedBooking: (b: Booking) => void
  setShowBookingDetail: (v: boolean) => void
  navigateTo: (page: string) => void
  sidebarOpen: boolean
  setSidebarOpen: (v: boolean) => void
}

export default function V5Header({
  artisan, initials, notifications,
  showNotifDropdown, setShowNotifDropdown,
  unreadNotifCount, setUnreadNotifCount,
  setNotifications, notifLoading, setNotifLoading,
  getDashAuthToken, bookings,
  setSelectedBooking, setShowBookingDetail,
  navigateTo, sidebarOpen, setSidebarOpen,
}: V5HeaderProps) {

  const locale = useLocale()
  const isPt = locale === 'pt'

  // Marquer comme lues, ouvrir l'écran de la notification : logique commune aux deux designs (menu-pro).
  const { marquerToutLu: markAllRead, ouvrirNotification: handleNotifClick } = useNotificationsPro({
    artisan, isPt, setUnreadNotifCount, setNotifications, setNotifLoading, getDashAuthToken, bookings,
    setSelectedBooking, setShowBookingDetail, navigateTo, fermer: () => setShowNotifDropdown(false),
  })

  const getNotifIcon = (type?: string) => ICONES_NOTIFICATION[genreDeLaNotification(type)]

  const getRelativeTime = (dateStr?: string) => tempsRelatifNotification(dateStr, isPt)

  return (
    <header className="v5-hdr">
      {/* Mobile menu button */}
      <button
        className="md:hidden"
        style={{ position: 'absolute', left: 16, background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#333' }}
        onClick={() => setSidebarOpen(!sidebarOpen)}
        aria-label="Menu"
      >
        ☰
      </button>

      {/* Notifications */}
      <div className="v5-notif-wrap">
        <button className="v5-notif-btn" onClick={() => setShowNotifDropdown(!showNotifDropdown)} aria-label={unreadNotifCount > 0 ? (isPt ? `Notificações (${unreadNotifCount} não lidas)` : `Notifications (${unreadNotifCount} non lues)`) : (isPt ? 'Notificações' : 'Notifications')}>
          {isPt ? 'Notificações' : 'Notifications'}
          {unreadNotifCount > 0 && (
            <span style={{ background: '#fff', color: '#F57C00', borderRadius: 8, padding: '0 5px', fontSize: 10, fontWeight: 700, marginLeft: 4 }}>
              {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
            </span>
          )}
          <span style={{ fontSize: 14, marginLeft: 3 }}>▾</span>
        </button>

        {showNotifDropdown && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setShowNotifDropdown(false)} />
            <div className="v5-notif-dd" style={{ zIndex: 100, maxWidth: 'calc(100vw - 20px)' }}>
              <div className="v5-notif-dd-hdr">
                <span className="v5-notif-dd-title">{isPt ? 'Notificações' : 'Notifications'}</span>
                {unreadNotifCount > 0 && (
                  <button className="v5-notif-dd-link" onClick={markAllRead} type="button">
                    {isPt ? 'Marcar tudo como lido' : 'Tout marquer comme lu'}
                  </button>
                )}
              </div>
              <div style={{ maxHeight: 380, overflowY: 'auto' }}>
                {notifications.length === 0 ? (
                  <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: 12, color: '#999' }}>
                    {isPt ? 'Sem notificações' : 'Aucune notification'}
                  </div>
                ) : (
                  notifications.slice(0, 20).map((n: Notification) => (
                    <div
                      key={n.id}
                      className={`v5-notif-item${!n.read ? ' unread' : ''}`}
                      style={{ cursor: notifLoading ? 'wait' : 'pointer' }}
                      onClick={() => handleNotifClick(n)}
                    >
                      <div
                        className="v5-notif-av"
                        style={{ background: !n.read ? '#FFF8E1' : '#F5F5F5' }}
                      >
                        {getNotifIcon(n.type)}
                      </div>
                      <div className="v5-notif-body">
                        <div className="v5-notif-text">
                          <strong>{n.title}</strong>
                        </div>
                        {n.body && (
                          <div style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
                            {n.body}
                          </div>
                        )}
                        <div className="v5-notif-time">
                          {getRelativeTime(n.created_at)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Avatar */}
      <div className="v5-hdr-avatar" title={artisan?.company_name || 'Pro'}>
        {initials}
      </div>
    </header>
  )
}
