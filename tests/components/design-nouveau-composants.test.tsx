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
import { estRaccourciRecherche } from '@/components/dashboard/menu-pro/raccourci-recherche'
import {
  CLE_MENU_REDUIT, CLE_RUBRIQUES_REPLIEES, oublierReglagesDeLaPage,
} from '@/components/dashboard/nouveau/reglages-affichage'
import type { ActionRapide, GroupeMenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import type { Notification } from '@/lib/types'
import {
  abonnerDesignPro, CLE_DESIGN_PRO, enregistrerDesignPro, lireDesignPro, oublierChoixDeLaPage,
} from '@/lib/design-pro/preference'

/** Stockage du navigateur plein ou refusé (navigation privée stricte). */
const refuserLeStockage = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })

/** Écran étroit (tiroir) : matchMedia('(min-width: 901px)') ne correspond pas. */
const simulerPetitEcran = () => vi.stubGlobal('matchMedia', (requete: string) => ({
  matches: false, media: requete, addEventListener: vi.fn(), removeEventListener: vi.fn(),
}))

beforeEach(() => {
  localStorage.clear()
  oublierChoixDeLaPage()
  oublierReglagesDeLaPage()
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

  it('petit écran : le menu réduit enregistré sur l’ordinateur ne change rien dans le tiroir', () => {
    simulerPetitEcran()
    localStorage.setItem(CLE_MENU_REDUIT, '1')
    monter({ ouvert: true })
    expect(menu()).not.toHaveClass('mini')
    expect(screen.getByRole('button', { name: 'Commercial' })).not.toHaveAttribute('tabindex')
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Agenda, 120 en attente' }))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('stockage refusé : le menu réduit vaut pour la page ouverte', () => {
    refuserLeStockage()
    monter()
    fireEvent.click(screen.getByRole('button', { name: 'Réduire le menu' }))
    expect(menu()).toHaveClass('mini')
    expect(localStorage.getItem(CLE_MENU_REDUIT)).toBeNull()
  })

  it('tiroir ouvert : le focus entre sur l’écran ouvert, puis revient au bouton du menu à la fermeture', () => {
    render(<button type="button">Ouvrir le menu</button>)
    const boutonMenu = screen.getByRole('button', { name: 'Ouvrir le menu' })
    boutonMenu.focus()
    const { rendu, ...props } = monter({ ouvert: true, activePage: 'calendar' })
    expect(menu()).toHaveAttribute('id', 'dn-menu-principal')
    expect(screen.getByRole('button', { name: 'Agenda, 120 en attente' })).toHaveFocus()
    rendu.rerender(<MenuNouveau {...props} ouvert={false} />)
    expect(boutonMenu).toHaveFocus()
  })

  it('« Mon espace salarié » : la pastille compte de nouveaux documents (singulier compris)', () => {
    const avecDocuments = (badge: number): GroupeMenuNouveau[] => [{
      id: 'compte', nom: 'Compte', compte: true,
      entrees: [{ id: 'espace_salarie', section: 'espace_salarie', libelle: 'Mon espace salarié', badge, badgeDocuments: true }],
    }]
    monter({ groupes: avecDocuments(4) })
    expect(screen.getByRole('button', { name: 'Mon espace salarié, 4 nouveaux documents' })).toBeInTheDocument()
    cleanup()
    monter({ groupes: avecDocuments(1), isPt: true })
    expect(screen.getByRole('button', { name: 'Mon espace salarié, 1 novo documento' })).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: 'Voir tous les modules' })).toBeNull()
  })

  it('aucun résultat : « Voir tous les modules » (comme le menu Rétro) ferme la recherche et ouvre les modules', () => {
    const voirTousLesModules = vi.fn()
    const p = monter({ voirTousLesModules })
    fireEvent.change(p.champ, { target: { value: 'zzz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Voir tous les modules' }))
    expect(p.fermer).toHaveBeenCalledTimes(1)
    expect(voirTousLesModules).toHaveBeenCalledTimes(1)
  })

  it('clavier : les lignes hors de Tab, le focus reste dans la fenêtre, Échap ferme d’où qu’il vienne', () => {
    const p = monter({ voirTousLesModules: vi.fn() })
    for (const option of screen.getAllByRole('option')) expect(option).toHaveAttribute('tabindex', '-1')
    // Un clic sur une ligne ne retire pas le focus au champ.
    expect(fireEvent.mouseDown(screen.getByRole('option', { name: /^Agenda/ }))).toBe(false)
    // Le champ seul est atteignable : Tab y reste.
    expect(fireEvent.keyDown(p.champ, { key: 'Tab' })).toBe(false)
    expect(p.champ).toHaveFocus()

    // Sans résultat, Tab va du champ au lien et du lien au champ ; Maj+Tab fait le tour dans l'autre sens.
    fireEvent.change(p.champ, { target: { value: 'zzz' } })
    const lien = screen.getByRole('button', { name: 'Voir tous les modules' })
    expect(fireEvent.keyDown(p.champ, { key: 'Tab' })).toBe(true)
    lien.focus()
    expect(fireEvent.keyDown(lien, { key: 'Tab' })).toBe(false)
    expect(p.champ).toHaveFocus()
    fireEvent.keyDown(p.champ, { key: 'Tab', shiftKey: true })
    expect(lien).toHaveFocus()
    expect(p.fermer).not.toHaveBeenCalled()
    fireEvent.keyDown(lien, { key: 'Escape' })
    expect(p.fermer).toHaveBeenCalledTimes(1)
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
    const p = monter({ isPt: true, actions: [{ id: 'nouveau_devis', module: 'devis', libelle: 'Novo orçamento' }], voirTousLesModules: vi.fn() })
    expect(screen.getByRole('dialog', { name: 'Pesquisar módulos e ações' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Ações' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Módulos' })).toBeInTheDocument()
    fireEvent.change(p.champ, { target: { value: 'zzz' } })
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum resultado para «zzz».')
    expect(screen.getByRole('button', { name: 'Ver todos os módulos' })).toBeInTheDocument()
  })
})

describe('raccourci de la recherche (les deux designs)', () => {
  const touche = (k: Partial<KeyboardEvent>) => ({ key: 'k', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...k })

  it('Ctrl+K hors Mac ; jamais avec Maj ou Alt (Ctrl+Maj+K duplique l’onglet sous Edge)', () => {
    expect(estRaccourciRecherche(touche({ ctrlKey: true }), false)).toBe(true)
    expect(estRaccourciRecherche(touche({ ctrlKey: true, key: 'K' }), false)).toBe(true)
    expect(estRaccourciRecherche(touche({ metaKey: true }), false)).toBe(false)
    expect(estRaccourciRecherche(touche({ ctrlKey: true, shiftKey: true }), false)).toBe(false)
    expect(estRaccourciRecherche(touche({ ctrlKey: true, altKey: true }), false)).toBe(false)
    expect(estRaccourciRecherche(touche({ ctrlKey: true, metaKey: true }), false)).toBe(false)
    expect(estRaccourciRecherche(touche({ ctrlKey: true, key: 'j' }), false)).toBe(false)
    // Certains claviers virtuels envoient un keydown sans touche.
    expect(estRaccourciRecherche(touche({ ctrlKey: true, key: undefined }), false)).toBe(false)
  })

  it('sur Mac, ⌘K seulement : Ctrl+K efface la fin de la ligne dans les champs de texte', () => {
    expect(estRaccourciRecherche(touche({ metaKey: true }), true)).toBe(true)
    expect(estRaccourciRecherche(touche({ ctrlKey: true }), true)).toBe(false)
  })
})

describe('barre du haut du nouveau design', () => {
  // Horloge figée : « il y a 5 min » ne dépend pas du temps écoulé entre la collecte et l'exécution des tests.
  const MAINTENANT = new Date('2026-12-06T10:00:00Z').getTime()
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MAINTENANT)
  })
  afterEach(() => { vi.useRealTimers() })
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
      setShowBookingDetail: vi.fn(), navigateTo: vi.fn(), ouvrirMenu: vi.fn(), menuOuvert: false, cherchables: CHERCHABLES, actions: ACTIONS,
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

  it('recherche sans résultat : « Voir tous les modules » ouvre l’écran Modules ; pas pour un salarié de terrain', () => {
    const p = monter()
    fireEvent.keyDown(globalThis.window, { key: 'k', ctrlKey: true })
    fireEvent.change(screen.getByRole('combobox', { name: 'Rechercher' }), { target: { value: 'zzz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Voir tous les modules' }))
    expect(p.navigateTo).toHaveBeenCalledWith('modules')
    expect(screen.queryByRole('combobox')).toBeNull()
    cleanup()

    monter({ salarieDeTerrain: true, libelleRole: 'Chef de chantier' })
    fireEvent.keyDown(globalThis.window, { key: 'k', ctrlKey: true })
    fireEvent.change(screen.getByRole('combobox', { name: 'Rechercher' }), { target: { value: 'zzz' } })
    expect(screen.getByRole('status')).toHaveTextContent('Aucun résultat pour « zzz ».')
    expect(screen.queryByRole('button', { name: 'Voir tous les modules' })).toBeNull()
  })

  it('petit écran : le bouton menu ouvre le menu et dit s’il est ouvert', () => {
    const p = monter()
    const bouton = screen.getByRole('button', { name: 'Ouvrir le menu' })
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(bouton).toHaveAttribute('aria-controls', 'dn-menu-principal')
    fireEvent.click(bouton)
    expect(p.ouvrirMenu).toHaveBeenCalledTimes(1)
    cleanup()
    monter({ menuOuvert: true })
    expect(screen.getByRole('button', { name: 'Ouvrir le menu' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('Ctrl+Maj+K ne prend pas la main ; sur Mac, ⌘K ouvre la recherche, pas Ctrl+K, et le bouton l’affiche', () => {
    monter()
    fireEvent.keyDown(globalThis.window, { key: 'K', ctrlKey: true, shiftKey: true })
    expect(screen.queryByRole('combobox')).toBeNull()
    cleanup()

    vi.spyOn(Navigator.prototype, 'platform', 'get').mockReturnValue('MacIntel')
    monter()
    expect(screen.getByRole('button', { name: 'Rechercher un module ou une action (⌘K)' })).toHaveTextContent('⌘K')
    fireEvent.keyDown(globalThis.window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('combobox')).toBeNull()
    fireEvent.keyDown(globalThis.window, { key: 'k', metaKey: true })
    expect(screen.getByRole('combobox', { name: 'Rechercher' })).toBeInTheDocument()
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
    // « Annuler » dans la fenêtre de déconnexion rendra le focus à l'avatar, pas à la page.
    expect(screen.getByRole('button', { name: 'Compte Société Exemple' })).toHaveFocus()
  })

  it('fenêtre ouverte : le focus va sur sa première commande ; Échap le rend au bouton qui l’a ouverte', () => {
    const p = monter()
    const avatar = screen.getByRole('button', { name: 'Compte Société Exemple' })
    fireEvent.click(avatar)
    expect(screen.getByRole('button', { name: 'Mon profil' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Mon profil' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Compte' })).toBeNull()
    expect(avatar).toHaveFocus()
    cleanup()

    monter({ showNotifDropdown: true, setShowNotifDropdown: p.setShowNotifDropdown })
    expect(screen.getByRole('button', { name: 'Tout marquer comme lu' })).toHaveFocus()
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Notifications (1 non lues)' })).toHaveFocus()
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

  it('Tab et Maj+Tab restent dans la fenêtre', () => {
    monter()
    const annuler = screen.getByRole('button', { name: 'Annuler' })
    const sortir = screen.getByRole('button', { name: 'Se déconnecter' })
    sortir.focus()
    expect(fireEvent.keyDown(sortir, { key: 'Tab' })).toBe(false)
    expect(annuler).toHaveFocus()
    expect(fireEvent.keyDown(annuler, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(sortir).toHaveFocus()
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
