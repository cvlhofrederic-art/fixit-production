/**
 * Composants du nouveau design du tableau de bord pro (06/12/2026) : la préférence de design, la carte « Design » de
 * Mon profil, le menu latéral, la recherche rapide (Ctrl K), la barre du haut et la fenêtre de déconnexion.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  lienAdmin: null as string | null,
  precharger: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}))

vi.mock('@/lib/auth/panneau-admin', () => ({ useLienPanneauAdmin: () => mocks.lienAdmin }))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, info: mocks.toastInfo, success: vi.fn() } }))
vi.mock('@/components/dashboard/menu-pro/prechargement', () => ({
  PRECHARGEMENT_SOCIETE: { carte: 'societe' },
  PRECHARGEMENT_ARTISAN: { carte: 'artisan' },
  prechargerSection: mocks.precharger,
}))

import CarteDesign from '@/components/dashboard/CarteDesign'
import EnTeteNouveau from '@/components/dashboard/nouveau/EnTeteNouveau'
import FenetreDeconnexion from '@/components/dashboard/nouveau/FenetreDeconnexion'
import MenuNouveau from '@/components/dashboard/nouveau/MenuNouveau'
import PaletteNouveau from '@/components/dashboard/nouveau/PaletteNouveau'
import { CLE_MENU_REDUIT, CLE_RUBRIQUES_REPLIEES } from '@/components/dashboard/nouveau/reglages-affichage'
import type { ActionRapide, GroupeMenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import type { Notification } from '@/lib/types'
import {
  abonnerDesignPro, CLE_DESIGN_PRO, enregistrerDesignPro, lireDesignPro, oublierChoixDeLaPage,
} from '@/lib/design-pro/preference'

/** Stockage du navigateur plein ou refusé (navigation privée stricte). */
const refuserLeStockage = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })

beforeEach(() => {
  localStorage.clear()
  oublierChoixDeLaPage()
  mocks.lienAdmin = null
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('préférence de design', () => {
  it('nouveau par défaut ; le choix enregistré ; une valeur inconnue compte comme absente', () => {
    expect(lireDesignPro()).toBe('nouveau')
    localStorage.setItem(CLE_DESIGN_PRO, 'retro')
    expect(lireDesignPro()).toBe('retro')
    localStorage.setItem(CLE_DESIGN_PRO, 'violet')
    expect(lireDesignPro()).toBe('nouveau')
  })

  it('enregistrer range le choix et prévient la page', () => {
    const rappel = vi.fn()
    const desabonner = abonnerDesignPro(rappel)
    expect(enregistrerDesignPro('retro')).toBe(true)
    expect(localStorage.getItem(CLE_DESIGN_PRO)).toBe('retro')
    expect(rappel).toHaveBeenCalledTimes(1)
    desabonner()
    enregistrerDesignPro('nouveau')
    expect(rappel).toHaveBeenCalledTimes(1)
  })

  it('stockage refusé : le choix vaut pour la page ouverte seulement', () => {
    refuserLeStockage()
    expect(enregistrerDesignPro('retro')).toBe(false)
    expect(lireDesignPro()).toBe('retro')
    expect(localStorage.getItem(CLE_DESIGN_PRO)).toBeNull()
    oublierChoixDeLaPage()
    expect(lireDesignPro()).toBe('nouveau')
  })

  it('lecture refusée par le navigateur : design par défaut', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('refusé', 'SecurityError') })
    expect(lireDesignPro()).toBe('nouveau')
  })

  it('choix fait dans un autre onglet : la page suit ; un autre réglage ne la dérange pas', () => {
    const rappel = vi.fn()
    const desabonner = abonnerDesignPro(rappel)
    globalThis.dispatchEvent(new StorageEvent('storage', { key: 'fixit_autre_cle' }))
    expect(rappel).not.toHaveBeenCalled()
    globalThis.dispatchEvent(new StorageEvent('storage', { key: CLE_DESIGN_PRO }))
    expect(rappel).toHaveBeenCalledTimes(1)
    // Stockage vidé dans un autre onglet (clé nulle).
    globalThis.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(rappel).toHaveBeenCalledTimes(2)
    desabonner()
  })
})

describe('carte « Design » de Mon profil', () => {
  it('nouveau design coché par défaut ; choisir Rétro l’enregistre et le coche', () => {
    render(<CarteDesign isPt={false} />)
    const nouveau = screen.getByRole('radio', { name: /Nouveau/ })
    const retro = screen.getByRole('radio', { name: /Rétro/ })
    expect(screen.getByRole('group', { name: 'Choisissez l’apparence du tableau de bord.' })).toBeInTheDocument()
    expect(nouveau).toBeChecked()
    fireEvent.click(retro)
    expect(localStorage.getItem(CLE_DESIGN_PRO)).toBe('retro')
    expect(retro).toBeChecked()
    expect(nouveau).not.toBeChecked()
    expect(mocks.toastInfo).not.toHaveBeenCalled()
  })

  it('en portugais, sur le design enregistré', () => {
    localStorage.setItem(CLE_DESIGN_PRO, 'retro')
    render(<CarteDesign isPt />)
    expect(screen.getByRole('group', { name: 'Escolha o aspeto do painel.' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Retro/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Novo/ })).not.toBeChecked()
    expect(screen.getByText('Esta escolha aplica-se a este dispositivo.')).toBeInTheDocument()
  })

  it('stockage refusé : le design change pour la page et un message le dit', () => {
    refuserLeStockage()
    render(<CarteDesign isPt={false} />)
    fireEvent.click(screen.getByRole('radio', { name: /Rétro/ }))
    expect(screen.getByRole('radio', { name: /Rétro/ })).toBeChecked()
    expect(mocks.toastInfo).toHaveBeenCalledWith(expect.stringContaining('cette page seulement'))
  })
})

describe('menu latéral du nouveau design', () => {
  const GROUPES: GroupeMenuNouveau[] = [
    {
      id: 'principal', nom: 'Principal', entrees: [
        { id: 'home', section: 'home', libelle: 'Tableau de bord' },
        { id: 'calendar', section: 'calendar', libelle: 'Agenda', badge: 120 },
      ],
    },
    {
      id: 'commercial', nom: 'Commercial', entrees: [
        { id: 'motifs', section: 'prestations', libelle: 'Prestations' },
        { id: 'messages', section: 'messages', libelle: 'Messagerie', badge: 3 },
        { id: 'agent_fixy', section: 'agent_fixy', libelle: 'Fixy', pastille: true },
      ],
    },
    { id: 'compte', nom: 'Compte', compte: true, entrees: [{ id: 'settings', section: 'settings', libelle: 'Mon profil' }] },
  ]

  function monter(props: Partial<Parameters<typeof MenuNouveau>[0]> = {}) {
    const p = {
      orgRole: 'pro_societe' as const, groupes: GROUPES, activePage: 'home', navigateTo: vi.fn(),
      demanderDeconnexion: vi.fn(), isPt: false, ouvert: false, fermer: vi.fn(), ...props,
    }
    const rendu = render(<MenuNouveau {...p} />)
    return { ...p, rendu }
  }
  const menu = () => screen.getByRole('complementary', { name: 'Menu principal' })

  it('chaque entrée ouvre son écran ; le logo ramène au tableau de bord', () => {
    const p = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Prestations' }))
    expect(p.navigateTo).toHaveBeenLastCalledWith('prestations')
    fireEvent.click(screen.getByRole('button', { name: 'Vitfix, aller au tableau de bord' }))
    expect(p.navigateTo).toHaveBeenLastCalledWith('home')
  })

  it('écran ouvert marqué, pastilles (99+ au-delà de 99, nombre exact lu), point « en service » de Fixy', () => {
    monter({ activePage: 'prestations' })
    expect(screen.getByRole('button', { name: 'Prestations' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Tableau de bord' })).not.toHaveAttribute('aria-current')
    const agenda = screen.getByRole('button', { name: 'Agenda, 120 en attente' })
    expect(agenda.querySelector('.dn-nl')?.textContent).toBe('99+')
    expect(screen.getByRole('button', { name: 'Messagerie, 3 en attente' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fixy' }).querySelector('.dn-dot')).not.toBeNull()
  })

  it('rubrique repliée, retenue sur l’appareil ; celle de l’écran ouvert reste dépliée', () => {
    const { rendu } = monter()
    const commercial = screen.getByRole('button', { name: 'Commercial' })
    expect(commercial).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(commercial)
    expect(commercial).toHaveAttribute('aria-expanded', 'false')
    expect(JSON.parse(localStorage.getItem(CLE_RUBRIQUES_REPLIEES) ?? '[]')).toEqual(['commercial'])
    rendu.unmount()

    monter({ activePage: 'prestations' })
    expect(screen.getByRole('button', { name: 'Commercial' })).toHaveAttribute('aria-expanded', 'true')
    cleanup()
    monter()
    expect(screen.getByRole('button', { name: 'Commercial' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('réglage abîmé dans le stockage : toutes les rubriques dépliées', () => {
    localStorage.setItem(CLE_RUBRIQUES_REPLIEES, '{pas du json')
    monter()
    expect(screen.getByRole('button', { name: 'Commercial' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('menu réduit aux icônes, avec la bulle du libellé au survol, retenu sur l’appareil', () => {
    const { rendu } = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Réduire le menu' }))
    expect(menu()).toHaveClass('mini')
    expect(localStorage.getItem(CLE_MENU_REDUIT)).toBe('1')
    // En-têtes de rubrique hors du parcours au clavier (ce ne sont plus que des filets).
    expect(screen.getByRole('button', { name: 'Commercial' })).toHaveAttribute('tabindex', '-1')
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Agenda, 120 en attente' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('Agenda')
    fireEvent.mouseLeave(screen.getByRole('button', { name: 'Agenda, 120 en attente' }))
    expect(screen.queryByRole('tooltip')).toBeNull()
    rendu.unmount()

    monter()
    expect(menu()).toHaveClass('mini')
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir le menu' }))
    expect(menu()).not.toHaveClass('mini')
    expect(localStorage.getItem(CLE_MENU_REDUIT)).toBe('0')
  })

  it('déconnexion : la page demande confirmation', () => {
    const p = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }))
    expect(p.demanderDeconnexion).toHaveBeenCalledTimes(1)
    expect(p.navigateTo).not.toHaveBeenCalled()
  })

  it('petit écran : tiroir ouvert, Échap le referme ; fermé, Échap ne fait rien', () => {
    const ferme = monter()
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(ferme.fermer).not.toHaveBeenCalled()
    cleanup()
    const ouvert = monter({ ouvert: true })
    expect(menu()).toHaveClass('ouvert')
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(ouvert.fermer).toHaveBeenCalledTimes(1)
  })

  it('survol ou focus d’une entrée : le code de son écran est préchargé, selon le rôle', () => {
    monter()
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Tableau de bord' }))
    expect(mocks.precharger).toHaveBeenCalledWith({ carte: 'societe' }, 'home')
    cleanup()
    monter({ orgRole: 'artisan' })
    fireEvent.focus(screen.getByRole('button', { name: 'Tableau de bord' }))
    expect(mocks.precharger).toHaveBeenLastCalledWith({ carte: 'artisan' }, 'home')
  })

  it('« Panneau admin » seulement pour un super_admin, dans le bloc Compte', () => {
    monter()
    expect(screen.queryByRole('link', { name: 'Panneau admin' })).toBeNull()
    cleanup()
    mocks.lienAdmin = '/admin/dashboard'
    monter()
    expect(screen.getByRole('link', { name: 'Panneau admin' })).toHaveAttribute('href', '/admin/dashboard')
  })

  it('en portugais', () => {
    monter({ isPt: true })
    expect(screen.getByRole('button', { name: 'Vitfix, ir para o Painel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recolher menu' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agenda, 120 pendentes' })).toBeInTheDocument()
  })
})

const CHERCHABLES: ModuleCherchable[] = [
  { id: 'devis', libelle: 'Devis', rubrique: 'Commercial', description: 'Créer et envoyer des devis' },
  { id: 'factures', libelle: 'Factures', rubrique: 'Facturation', description: 'Suivi des paiements' },
  { id: 'motifs', libelle: 'Prestations', rubrique: 'Principal', description: 'Catalogue des services' },
  { id: 'calendar', libelle: 'Agenda', rubrique: 'Principal', description: 'Rendez-vous' },
]
const ACTIONS: ActionRapide[] = [
  { id: 'nouveau_devis', module: 'devis', libelle: 'Nouveau devis' },
  { id: 'nouvelle_facture', module: 'factures', libelle: 'Nouvelle facture' },
  { id: 'nouveau_rdv', module: 'calendar', libelle: 'Nouveau rendez-vous' },
]

describe('recherche rapide (Ctrl K)', () => {
  function monter(props: Partial<Parameters<typeof PaletteNouveau>[0]> = {}) {
    const p = { fermer: vi.fn(), isPt: false, cherchables: CHERCHABLES, actions: ACTIONS, ouvrirModule: vi.fn(), lancerAction: vi.fn(), ...props }
    render(<PaletteNouveau {...p} />)
    return { ...p, champ: screen.getByRole('combobox', { name: p.isPt ? 'Pesquisar' : 'Rechercher' }) }
  }
  const libelles = () => screen.queryAllByRole('option').map((option) => option.querySelector('.dn-pal-l')?.textContent)
  const ligneChoisie = () => screen.getAllByRole('option').find((option) => option.getAttribute('aria-selected') === 'true')
    ?.querySelector('.dn-pal-l')?.textContent

  it('s’ouvre sur le champ : actions puis modules, la première ligne choisie', () => {
    const { champ } = monter()
    expect(champ).toHaveFocus()
    expect(within(screen.getByRole('group', { name: 'Actions' })).getAllByRole('option')).toHaveLength(3)
    expect(within(screen.getByRole('group', { name: 'Modules' })).getAllByRole('option')).toHaveLength(4)
    expect(libelles()).toEqual(['Nouveau devis', 'Nouvelle facture', 'Nouveau rendez-vous', 'Devis', 'Factures', 'Prestations', 'Agenda'])
    expect(ligneChoisie()).toBe('Nouveau devis')
    expect(champ).toHaveAttribute('aria-activedescendant', 'dn-pal-o-0')
    expect(champ).toHaveAttribute('aria-expanded', 'true')
  })

  it('filtre sans majuscules ni accents ; Entrée lance la ligne choisie et ferme', () => {
    const p = monter()
    fireEvent.change(p.champ, { target: { value: 'FACT' } })
    expect(libelles()).toEqual(['Nouvelle facture', 'Factures'])
    fireEvent.keyDown(p.champ, { key: 'Enter' })
    expect(p.fermer).toHaveBeenCalledTimes(1)
    expect(p.lancerAction).toHaveBeenCalledWith('nouvelle_facture')
    expect(p.ouvrirModule).not.toHaveBeenCalled()
  })

  it('nom de module tapé en entier : Entrée ouvre le module, pas l’action placée au-dessus', () => {
    const p = monter()
    fireEvent.change(p.champ, { target: { value: 'Devis' } })
    expect(libelles()).toEqual(['Nouveau devis', 'Devis'])
    expect(ligneChoisie()).toBe('Devis')
    fireEvent.keyDown(p.champ, { key: 'Enter' })
    expect(p.ouvrirModule).toHaveBeenCalledWith('devis')
    expect(p.lancerAction).not.toHaveBeenCalled()
  })

  it('cherche aussi dans la description : « paiements » trouve les Factures', () => {
    const p = monter()
    fireEvent.change(p.champ, { target: { value: 'paiements' } })
    expect(libelles()).toEqual(['Factures'])
  })

  it('flèches : la ligne choisie descend et remonte, en boucle', () => {
    const p = monter()
    fireEvent.keyDown(p.champ, { key: 'ArrowUp' })
    expect(ligneChoisie()).toBe('Agenda')
    fireEvent.keyDown(p.champ, { key: 'ArrowDown' })
    expect(ligneChoisie()).toBe('Nouveau devis')
    fireEvent.keyDown(p.champ, { key: 'ArrowDown' })
    expect(p.champ).toHaveAttribute('aria-activedescendant', 'dn-pal-o-1')
    fireEvent.keyDown(p.champ, { key: 'Enter' })
    expect(p.lancerAction).toHaveBeenCalledWith('nouvelle_facture')
  })

  it('aucun résultat : un message, Entrée ne lance rien', () => {
    const p = monter()
    fireEvent.change(p.champ, { target: { value: 'zzz' } })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Aucun résultat pour « zzz ».')
    expect(p.champ).toHaveAttribute('aria-expanded', 'false')
    expect(p.champ).not.toHaveAttribute('aria-activedescendant')
    fireEvent.keyDown(p.champ, { key: 'Enter' })
    expect(p.fermer).not.toHaveBeenCalled()
    expect(p.ouvrirModule).not.toHaveBeenCalled()
  })

  it('Échap ou un clic sur le voile ferme ; un clic sur une ligne la lance', () => {
    const p = monter()
    fireEvent.keyDown(p.champ, { key: 'Escape' })
    expect(p.fermer).toHaveBeenCalledTimes(1)
    fireEvent.mouseDown(document.querySelector('.dn-pal') as Element)
    expect(p.fermer).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(p.fermer).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('option', { name: /^Agenda/ }))
    expect(p.ouvrirModule).toHaveBeenCalledWith('calendar')
  })

  it('rend le focus là où il était à la fermeture', () => {
    render(<button type="button">avant</button>)
    const avant = screen.getByRole('button', { name: 'avant' })
    avant.focus()
    const { unmount } = render(
      <PaletteNouveau fermer={vi.fn()} isPt={false} cherchables={CHERCHABLES} actions={[]} ouvrirModule={vi.fn()} lancerAction={vi.fn()} />,
    )
    expect(screen.getByRole('combobox')).toHaveFocus()
    unmount()
    expect(avant).toHaveFocus()
  })

  it('en portugais', () => {
    monter({ isPt: true, actions: [{ id: 'nouveau_devis', module: 'devis', libelle: 'Novo orçamento' }] })
    expect(screen.getByRole('dialog', { name: 'Pesquisar módulos e ações' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Ações' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Módulos' })).toBeInTheDocument()
  })
})

describe('barre du haut du nouveau design', () => {
  const MAINTENANT = Date.now()
  const NOTIFICATIONS = [
    { id: 'n-1', type: 'devis_signed', title: 'Devis signé', body: 'Le devis D-001 est signé', read: false, created_at: new Date(MAINTENANT - 5 * 60_000).toISOString() },
    { id: 'n-2', type: 'message', title: 'Nouveau message', read: true, created_at: new Date(MAINTENANT - 3 * 3_600_000).toISOString() },
  ] as Notification[]

  function monter(props: Partial<Parameters<typeof EnTeteNouveau>[0]> = {}) {
    const p = {
      isPt: false, artisan: { company_name: 'Société Exemple', user_id: 'compte-1' }, libelleRole: 'Gérant',
      salarieDeTerrain: false, notifications: NOTIFICATIONS, showNotifDropdown: false, setShowNotifDropdown: vi.fn(),
      unreadNotifCount: 1, setUnreadNotifCount: vi.fn(), setNotifications: vi.fn(), notifLoading: false,
      setNotifLoading: vi.fn(), getDashAuthToken: vi.fn(async () => 'jeton'), bookings: [], setSelectedBooking: vi.fn(),
      setShowBookingDetail: vi.fn(), navigateTo: vi.fn(), ouvrirMenu: vi.fn(), cherchables: CHERCHABLES, actions: ACTIONS,
      sectionDuModule: (id: string) => (id === 'motifs' ? 'prestations' : id), lancerAction: vi.fn(), demanderDeconnexion: vi.fn(),
      ...props,
    }
    render(<EnTeteNouveau {...p} />)
    return p
  }

  it('Ctrl K ouvre la recherche rapide ; un module choisi ouvre son écran (motifs → prestations)', () => {
    const p = monter()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(globalThis.window, { key: 'k', ctrlKey: true })
    const champ = screen.getByRole('combobox', { name: 'Rechercher' })
    fireEvent.change(champ, { target: { value: 'presta' } })
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(p.navigateTo).toHaveBeenCalledWith('prestations')
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('le bouton Rechercher ouvre aussi la recherche ; une action rapide passe à la page', () => {
    const p = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher un module ou une action (Ctrl K)' }))
    fireEvent.click(screen.getByRole('option', { name: /Nouveau devis/ }))
    expect(p.lancerAction).toHaveBeenCalledWith('nouveau_devis')
  })

  it('petit écran : le bouton menu ouvre le menu', () => {
    const p = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }))
    expect(p.ouvrirMenu).toHaveBeenCalledTimes(1)
  })

  it('cloche : nombre de non lues dans son nom ; elle ouvre les notifications', () => {
    const p = monter()
    const cloche = screen.getByRole('button', { name: 'Notifications (1 non lues)' })
    expect(cloche).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(cloche)
    expect(p.setShowNotifDropdown).toHaveBeenCalledWith(true)
  })

  it('notifications : tout marquer comme lu ; une notification ouvre son écran', async () => {
    const appels = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', appels)
    const p = monter({ showNotifDropdown: true })
    const fenetre = screen.getByRole('dialog', { name: 'Notifications' })
    expect(within(fenetre).getByText('1 non lues')).toBeInTheDocument()
    expect(within(fenetre).getByText('5min')).toBeInTheDocument()

    fireEvent.click(within(fenetre).getByRole('button', { name: 'Tout marquer comme lu' }))
    await waitFor(() => expect(p.setUnreadNotifCount).toHaveBeenCalled())
    expect(appels).toHaveBeenCalledWith('/api/syndic/notify-artisan', expect.objectContaining({
      method: 'PATCH',
      headers: expect.objectContaining({ Authorization: 'Bearer jeton' }),
      body: JSON.stringify({ mark_all_read: true, artisan_id: 'compte-1' }),
    }))

    fireEvent.click(within(fenetre).getByRole('button', { name: /Devis signé/ }))
    await waitFor(() => expect(p.navigateTo).toHaveBeenCalledWith('devis'))
    expect(p.setShowNotifDropdown).toHaveBeenCalledWith(false)
  })

  it('aucune notification : un message ; tout lu : pas de bouton « tout marquer »', () => {
    monter({ showNotifDropdown: true, notifications: [], unreadNotifCount: 0 })
    const fenetre = screen.getByRole('dialog', { name: 'Notifications' })
    expect(within(fenetre).getByText('Aucune notification')).toBeInTheDocument()
    expect(within(fenetre).getByText('Tout est lu')).toBeInTheDocument()
    expect(within(fenetre).queryByRole('button', { name: 'Tout marquer comme lu' })).toBeNull()
  })

  it('Échap, ou un clic à côté, referme la fenêtre ouverte', () => {
    const setShowNotifDropdown = vi.fn()
    monter({ showNotifDropdown: true, setShowNotifDropdown })
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(setShowNotifDropdown).toHaveBeenLastCalledWith(false)
    setShowNotifDropdown.mockClear()
    fireEvent.mouseDown(document.body)
    expect(setShowNotifDropdown).toHaveBeenLastCalledWith(false)
  })

  it('menu du compte : nom, rôle, Mon profil, Modules, Aide, Déconnexion', () => {
    const p = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Compte Société Exemple' }))
    const fenetre = screen.getByRole('dialog', { name: 'Compte' })
    expect(within(fenetre).getByText('Gérant')).toBeInTheDocument()
    expect(within(fenetre).getAllByRole('button').map((bouton) => bouton.textContent)).toEqual(['Mon profil', 'Modules', 'Aide', 'Déconnexion'])
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Mon profil' }))
    expect(p.navigateTo).toHaveBeenCalledWith('settings')
    expect(screen.queryByRole('dialog', { name: 'Compte' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Compte Société Exemple' }))
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }))
    expect(p.demanderDeconnexion).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Compte' })).toBeNull()
  })

  it('salarié de terrain : pas de « Modules » dans le menu du compte ; super_admin : « Panneau admin »', () => {
    mocks.lienAdmin = '/admin/dashboard'
    monter({ salarieDeTerrain: true, libelleRole: 'Chef de chantier' })
    fireEvent.click(screen.getByRole('button', { name: 'Compte Société Exemple' }))
    const fenetre = screen.getByRole('dialog', { name: 'Compte' })
    expect(within(fenetre).queryByRole('button', { name: 'Modules' })).toBeNull()
    expect(within(fenetre).getByRole('link', { name: 'Panneau admin' })).toHaveAttribute('href', '/admin/dashboard')
  })

  it('en portugais', () => {
    monter({ isPt: true, unreadNotifCount: 0 })
    expect(screen.getByRole('button', { name: 'Notificações' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pesquisar módulos e ações (Ctrl K)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Conta Société Exemple' }))
    expect(screen.getByRole('button', { name: 'O meu perfil' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
  })
})

describe('fenêtre de déconnexion', () => {
  function monter(props: Partial<Parameters<typeof FenetreDeconnexion>[0]> = {}) {
    const p = { isPt: false, nomCompte: 'Société Exemple', annuler: vi.fn(), confirmer: vi.fn(async () => {}), ...props }
    render(<FenetreDeconnexion {...p} />)
    return p
  }

  it('demande confirmation, le focus sur « Annuler » ; Échap ou Annuler referment sans rien fermer', () => {
    const p = monter()
    expect(screen.getByRole('alertdialog', { name: 'Se déconnecter ?' }))
      .toHaveAccessibleDescription('Vous allez quitter le compte Société Exemple sur cet appareil.')
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(p.annuler).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(p.annuler).toHaveBeenCalledTimes(2)
    expect(p.confirmer).not.toHaveBeenCalled()
  })

  it('« Se déconnecter » lance la déconnexion ; pendant ce temps, rien ne l’interrompt', async () => {
    let finir: () => void = () => {}
    const p = monter({ confirmer: vi.fn(() => new Promise<void>((resoudre) => { finir = resoudre })) })
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }))
    expect(p.confirmer).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    fireEvent.mouseDown(document.querySelector('.dn-modal') as Element)
    expect(p.annuler).not.toHaveBeenCalled()
    await act(async () => { finir() })
  })

  it('déconnexion en échec : un message, et la fenêtre redevient utilisable', async () => {
    monter({ confirmer: vi.fn(async () => { throw new Error('réseau') }) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' })) })
    expect(mocks.toastError).toHaveBeenCalledWith('La déconnexion a échoué. Réessayez.')
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled()
  })

  it('en portugais ; un clic à côté de la fenêtre l’annule', () => {
    const p = monter({ isPt: true })
    expect(screen.getByRole('alertdialog', { name: 'Terminar sessão?' }))
      .toHaveAccessibleDescription('Vai sair da conta Société Exemple neste dispositivo.')
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
    fireEvent.mouseDown(document.querySelector('.dn-modal') as Element)
    expect(p.annuler).toHaveBeenCalledTimes(1)
  })
})
