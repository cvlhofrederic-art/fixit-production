'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Bell, CalendarDays, Calculator, CircleHelp, ClipboardList, FileText, LogOut, Menu, MessagesSquare, Puzzle, Search,
  Settings, ShieldHalf, Store, User, type LucideIcon,
} from 'lucide-react'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import type { Booking, Notification } from '@/lib/types'
import LienPanneauAdmin from '@/components/common/LienPanneauAdmin'
import {
  genreDeLaNotification, tempsRelatifNotification, useNotificationsPro, type GenreNotification,
} from '@/components/dashboard/menu-pro/useNotificationsPro'
import {
  estAppareilApple, estRaccourciRecherche, useLibelleRaccourciRecherche,
} from '@/components/dashboard/menu-pro/raccourci-recherche'
import { ID_DECONNEXION, textesDeLaCoquille } from '@/components/dashboard/final/noms-menu'
import PaletteNouveau from './PaletteNouveau'
import type { ActionRapide, IdActionRapide } from './menu-nouveau'

/** Icône de chaque genre de notification (le design Rétro garde ses émojis). */
const ICONES_NOTIFICATION: Readonly<Record<GenreNotification, LucideIcon>> = {
  message: MessagesSquare,
  reservation: CalendarDays,
  devis: FileText,
  tva: Calculator,
  mission: ClipboardList,
  marketplace: Store,
  autre: Bell,
}

interface EnTeteNouveauProps {
  isPt: boolean
  artisan: { company_name?: string; user_id?: string } | null
  /** Rôle affiché sous le nom du compte (Gérant, Chef de chantier, Artisan…). */
  libelleRole: string
  /** Salarié de terrain : ni « Modules » ni actions rapides hors de ses droits (comme le menu). */
  salarieDeTerrain: boolean
  // ── Notifications (mêmes états que l'en-tête Rétro) ──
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
  // ── Navigation ──
  navigateTo: (page: string) => void
  /** Module choisi dans la recherche rapide, quand son ouverture diffère de navigateTo (design final). */
  ouvrirParLaRecherche?: (page: string) => void
  ouvrirMenu: () => void
  /** Tiroir du menu ouvert (petit écran) : état annoncé par le bouton du menu. */
  menuOuvert: boolean
  /** Recherche rapide : modules du menu de ce compte et actions qu'il peut lancer. */
  cherchables: ReadonlyArray<ModuleCherchable>
  actions: ReadonlyArray<ActionRapide>
  /** Section ouverte par un module (motifs → prestations côté BTP). */
  sectionDuModule: (id: string) => string
  lancerAction: (id: IdActionRapide) => void
  demanderDeconnexion: () => void
  /** Design final de la société BTP : textes de sa maquette. */
  designFinal?: boolean
}

type Fenetre = 'notifications' | 'compte' | null

/** « 3 non lues ». Le design actuel écrit aussi « 1 non lues » ; le design final accorde. */
function compteDesNonLues(nombre: number, isPt: boolean, designFinal: boolean): string {
  if (designFinal && nombre === 1) return isPt ? '1 não lida' : '1 non lue'
  return isPt ? `${nombre} não lidas` : `${nombre} non lues`
}

/**
 * Barre du haut du nouveau design (maquette « Vitfix Pro Painel », 06/12/2026) : bouton du menu sur petit écran,
 * recherche rapide (Ctrl K), cloche des notifications et menu du compte. Notifications : même logique que l'en-tête
 * Rétro (menu-pro/useNotificationsPro).
 */
export default function EnTeteNouveau(props: Readonly<EnTeteNouveauProps>) {
  const {
    isPt, artisan, libelleRole, salarieDeTerrain, notifications, showNotifDropdown, setShowNotifDropdown, unreadNotifCount,
    notifLoading, navigateTo, ouvrirMenu, menuOuvert, cherchables, actions, sectionDuModule, lancerAction, demanderDeconnexion,
    ouvrirParLaRecherche = navigateTo, designFinal = false,
  } = props
  const [compteOuvert, setCompteOuvert] = useState(false)
  const [paletteOuverte, setPaletteOuverte] = useState(false)
  // Où la recherche rend le focus en se fermant (choisi à son ouverture).
  const [retourDuFocus, setRetourDuFocus] = useState<HTMLElement | null>(null)
  const [defile, setDefile] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)
  const compteRef = useRef<HTMLDivElement>(null)
  const clocheRef = useRef<HTMLButtonElement>(null)
  const avatarRef = useRef<HTMLButtonElement>(null)
  const raccourci = useLibelleRaccourciRecherche()

  const fenetre: Fenetre = (showNotifDropdown && 'notifications') || (compteOuvert && 'compte') || null
  const fermerFenetres = useCallback(() => {
    setShowNotifDropdown(false)
    setCompteOuvert(false)
  }, [setShowNotifDropdown])

  const { marquerToutLu, ouvrirNotification } = useNotificationsPro({
    artisan, isPt,
    setUnreadNotifCount: props.setUnreadNotifCount, setNotifications: props.setNotifications,
    setNotifLoading: props.setNotifLoading, getDashAuthToken: props.getDashAuthToken, bookings: props.bookings,
    setSelectedBooking: props.setSelectedBooking, setShowBookingDetail: props.setShowBookingDetail,
    navigateTo, fermer: () => setShowNotifDropdown(false),
  })

  /**
   * Ouvre la recherche rapide. Le focus y reviendra à sa fermeture : à l'élément qui l'avait, ou au bouton de la
   * fenêtre (notifications, compte) qu'elle referme en s'ouvrant, si le focus était dedans.
   */
  const ouvrirPalette = useCallback(() => {
    if (paletteOuverte) return
    const actif = document.activeElement instanceof HTMLElement ? document.activeElement : null
    let retour = actif
    if (actif && notifRef.current?.contains(actif)) retour = clocheRef.current
    else if (actif && compteRef.current?.contains(actif)) retour = avatarRef.current
    setRetourDuFocus(retour)
    fermerFenetres()
    setPaletteOuverte(true)
  }, [paletteOuverte, fermerFenetres])

  // Ctrl K (⌘K sur Mac, comme le menu Rétro) ouvre la recherche rapide, de n'importe où dans le tableau de bord.
  useEffect(() => {
    const apple = estAppareilApple()
    const surTouche = (e: KeyboardEvent) => {
      if (!estRaccourciRecherche(e, apple)) return
      e.preventDefault()
      ouvrirPalette()
    }
    globalThis.addEventListener('keydown', surTouche)
    return () => globalThis.removeEventListener('keydown', surTouche)
  }, [ouvrirPalette])

  // À l'ouverture d'une fenêtre, le focus va sur sa première ligne : la notification la plus récente plutôt que
  // « Tout marquer comme lu » (Entrée tapée aussitôt ne doit rien effacer), sinon la première commande.
  useEffect(() => {
    if (!fenetre) return
    const ancre = fenetre === 'notifications' ? notifRef.current : compteRef.current
    const cible = ancre?.querySelector<HTMLElement>('.dn-pop .dn-al-row')
      ?? ancre?.querySelector<HTMLElement>('.dn-pop button:not([disabled]), .dn-pop a[href]')
    cible?.focus()
  }, [fenetre])

  // Clic hors de la fenêtre ouverte, ou Échap : elle se referme. Échap rend le focus au bouton qui l'a ouverte s'il
  // était dans la fenêtre (ou perdu) ; parti ailleurs dans la page, il y reste.
  useEffect(() => {
    if (!fenetre) return
    const ancre = fenetre === 'notifications' ? notifRef.current : compteRef.current
    const bouton = fenetre === 'notifications' ? clocheRef.current : avatarRef.current
    const surClic = (e: MouseEvent) => { if (ancre && !ancre.contains(e.target as Node)) fermerFenetres() }
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const actif = document.activeElement
      const focusDansLaFenetre = !actif || actif === document.body || !!ancre?.contains(actif)
      fermerFenetres()
      if (focusDansLaFenetre) bouton?.focus()
    }
    document.addEventListener('mousedown', surClic)
    globalThis.addEventListener('keydown', surTouche)
    return () => {
      document.removeEventListener('mousedown', surClic)
      globalThis.removeEventListener('keydown', surTouche)
    }
  }, [fenetre, fermerFenetres])

  // Ombre sous la barre dès que le contenu défile (comme la maquette).
  useEffect(() => {
    const contenu = document.querySelector('.v5-ct')
    if (!contenu) return
    const surDefilement = () => setDefile(contenu.scrollTop > 4)
    contenu.addEventListener('scroll', surDefilement, { passive: true })
    return () => contenu.removeEventListener('scroll', surDefilement)
  }, [])

  const ouvrirModule = useCallback((id: string) => {
    if (id === ID_DECONNEXION) demanderDeconnexion()
    else ouvrirParLaRecherche(sectionDuModule(id))
  }, [ouvrirParLaRecherche, sectionDuModule, demanderDeconnexion])
  const allerA = (section: string) => { fermerFenetres(); navigateTo(section) }
  const nomCompte = artisan?.company_name || 'Pro'
  const tr = (pt: string, fr: string) => (isPt ? pt : fr)
  const nonLues = compteDesNonLues(unreadNotifCount, isPt, designFinal)
  const nomCloche = tr('Notificações', 'Notifications')
  const libelleCloche = unreadNotifCount > 0 ? `${nomCloche} (${nonLues})` : nomCloche

  return (
    <header className={`dn-top${defile ? ' scrolled' : ''}`}>
      <button
        type="button"
        className="dn-icon-btn dn-menu-btn"
        onClick={ouvrirMenu}
        aria-label={isPt ? 'Abrir menu' : 'Ouvrir le menu'}
        aria-expanded={menuOuvert}
        aria-controls="dn-menu-principal"
      >
        <Menu className="dn-i" aria-hidden="true" />
      </button>

      <button
        type="button"
        className="dn-search"
        onClick={ouvrirPalette}
        aria-label={`${textesDeLaCoquille(isPt, designFinal).rechercher} (${raccourci})`}
      >
        <Search className="dn-i" aria-hidden="true" />
        <span>{isPt ? 'Pesquisar' : 'Rechercher'}</span>
        <kbd>{raccourci}</kbd>
      </button>

      <div className="dn-top-r">
        <div className="dn-anchor" ref={notifRef}>
          <button
            ref={clocheRef}
            type="button"
            className="dn-icon-btn"
            aria-label={libelleCloche}
            aria-haspopup="dialog"
            aria-expanded={fenetre === 'notifications'}
            aria-controls={fenetre === 'notifications' ? 'dn-pop-notifications' : undefined}
            onClick={() => { setCompteOuvert(false); setShowNotifDropdown(!showNotifDropdown) }}
          >
            <Bell className="dn-i" aria-hidden="true" />
            {unreadNotifCount > 0 && <span className="dn-badge" aria-hidden="true">{unreadNotifCount > 99 ? '99+' : unreadNotifCount}</span>}
          </button>
          {fenetre === 'notifications' && (
            <div id="dn-pop-notifications" className="dn-pop open dn-pop-notif" role="dialog" aria-label={isPt ? 'Notificações' : 'Notifications'}>
              <div className="dn-pop-h">
                <span className="dn-al-ic sm"><Bell className="dn-i" aria-hidden="true" /></span>
                <span>
                  <b>{isPt ? 'Notificações' : 'Notifications'}</b>
                  <small>
                    {unreadNotifCount > 0 ? nonLues : tr('Nenhuma por ler', 'Tout est lu')}
                  </small>
                </span>
                {unreadNotifCount > 0 && (
                  <button type="button" className="dn-lien" onClick={() => void marquerToutLu()} disabled={notifLoading}>
                    {isPt ? 'Marcar tudo como lido' : 'Tout marquer comme lu'}
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <p className="dn-pop-vide">{isPt ? 'Sem notificações' : 'Aucune notification'}</p>
              ) : (
                notifications.slice(0, 20).map(n => {
                  const genre = genreDeLaNotification(n.type)
                  const Icone = ICONES_NOTIFICATION[genre]
                  return (
                    <button
                      key={n.id}
                      type="button"
                      className={`dn-row dn-al-row${n.read ? '' : ' nonlue'}`}
                      aria-busy={notifLoading || undefined}
                      onClick={() => void ouvrirNotification(n)}
                    >
                      <span className="dn-al-ic sm" data-genre={genre}><Icone className="dn-i" aria-hidden="true" /></span>
                      <span>
                        <b>{n.title}</b>
                        {n.body && <small>{n.body}</small>}
                        <small className="dn-temps">{tempsRelatifNotification(n.created_at, isPt)}</small>
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          )}
        </div>

        <div className="dn-anchor" ref={compteRef}>
          <button
            ref={avatarRef}
            type="button"
            className="dn-avatar"
            aria-label={isPt ? `Conta ${nomCompte}` : `Compte ${nomCompte}`}
            aria-haspopup="dialog"
            aria-expanded={fenetre === 'compte'}
            aria-controls={fenetre === 'compte' ? 'dn-pop-compte' : undefined}
            onClick={() => { setShowNotifDropdown(false); setCompteOuvert(!compteOuvert) }}
          >
            <User className="dn-i" aria-hidden="true" />
          </button>
          {fenetre === 'compte' && (
            <div id="dn-pop-compte" className="dn-pop open" role="dialog" aria-label={isPt ? 'Conta' : 'Compte'}>
              <div className="dn-pop-h">
                <span className="dn-avatar sm" aria-hidden="true"><User className="dn-i" aria-hidden="true" /></span>
                <span><b>{nomCompte}</b><small>{libelleRole}</small></span>
              </div>
              <button type="button" className="dn-row" onClick={() => allerA('settings')}>
                <Settings className="dn-i" aria-hidden="true" />{isPt ? 'O meu perfil' : 'Mon profil'}
              </button>
              {!salarieDeTerrain && (
                <button type="button" className="dn-row" onClick={() => allerA('modules')}>
                  <Puzzle className="dn-i" aria-hidden="true" />{isPt ? 'Módulos' : 'Modules'}
                </button>
              )}
              <button type="button" className="dn-row" onClick={() => allerA('help')}>
                <CircleHelp className="dn-i" aria-hidden="true" />{isPt ? 'Ajuda' : 'Aide'}
              </button>
              <LienPanneauAdmin className="dn-row">
                <ShieldHalf className="dn-i" aria-hidden="true" />{isPt ? 'Painel de administração' : 'Panneau admin'}
              </LienPanneauAdmin>
              <div className="dn-pop-sep" />
              {/* Focus d'abord rendu à l'avatar : « Annuler » dans la fenêtre de déconnexion l'y ramène. */}
              <button type="button" className="dn-row danger" onClick={() => { avatarRef.current?.focus(); fermerFenetres(); demanderDeconnexion() }}>
                <LogOut className="dn-i" aria-hidden="true" />{isPt ? 'Sair' : 'Déconnexion'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Hors de la barre (portail) : sinon le menu latéral passerait par-dessus le voile de la recherche. */}
      {paletteOuverte && createPortal(
        <PaletteNouveau
          fermer={() => setPaletteOuverte(false)}
          isPt={isPt}
          cherchables={cherchables}
          actions={actions}
          ouvrirModule={ouvrirModule}
          lancerAction={lancerAction}
          voirTousLesModules={salarieDeTerrain ? undefined : () => navigateTo('modules')}
          retourDuFocus={retourDuFocus}
          designFinal={designFinal}
        />,
        document.body,
      )}
    </header>
  )
}
