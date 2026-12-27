/**
 * Composants du nouveau design du tableau de bord pro (06/12/2026) : la préférence de design, la carte « Design » de
 * Mon profil, le menu latéral, la recherche rapide (Ctrl K), la barre du haut et la fenêtre de déconnexion.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useState } from 'react'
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
import CarteDesignFinale from '@/components/dashboard/final/perfil/Design'
import EnTeteNouveau from '@/components/dashboard/nouveau/EnTeteNouveau'
import { ligneDeconnexion } from '@/components/dashboard/final/noms-menu'
import FenetreDeconnexion from '@/components/dashboard/nouveau/FenetreDeconnexion'
import MenuNouveau from '@/components/dashboard/nouveau/MenuNouveau'
import PaletteNouveau from '@/components/dashboard/nouveau/PaletteNouveau'
import { estRaccourciRecherche } from '@/components/dashboard/menu-pro/raccourci-recherche'
import {
  CLE_COULEUR_MENU, CLE_MENU_REDUIT, CLE_RUBRIQUES_REPLIEES, oublierReglagesDeLaPage, REQUETE_GRAND_ECRAN, REQUETE_TIROIR,
} from '@/components/dashboard/nouveau/reglages-affichage'
import type { ActionRapide, GroupeMenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import type { Notification } from '@/lib/types'
import {
  abonnerDesignPro, cleDesignPro, definirCompteDesignPro, enregistrerDesignPro, espaceDuDesign, lireDesignPro,
  oublierChoixDeLaPage,
} from '@/lib/design-pro/preference'
import { useSignalerLaSaisie, type CarteDuProfil } from '@/hooks/dashboard/saisiesDuProfil'
import { useDesignDeLEcran } from '@/hooks/useDesignPro'
import { LanguageProvider } from '@/lib/i18n/context'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

/** Deux comptes qui se partagent un appareil. */
const COMPTE_A = '11111111-1111-4111-8111-111111111111'
const COMPTE_B = '22222222-2222-4222-8222-222222222222'

/** Stockage du navigateur plein ou refusé (navigation privée stricte). */
const refuserLeStockage = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })

/**
 * Navigateur d'une largeur donnée (jsdom n'a pas de matchMedia : sans simulation, le menu se croit sur grand écran).
 * Une requête est une liste : elle correspond si l'une de ses parties correspond. Une partie en syntaxe d'intervalle vaut
 * « not all » pour un navigateur qui ne la lit pas (Safari avant 16.4) ; min-width et max-width sont lus partout ; toute
 * autre requête (mouvements réduits, écran tactile…) ne correspond pas.
 */
const simulerLargeur = (largeur: number, { intervalle = true } = {}) => vi.stubGlobal('matchMedia', (requete: string) => {
  const partieVraie = (partie: string): boolean => {
    const plus = /\(width > (\d+)px\)/.exec(partie)
    const auPlus = /\(width <= (\d+)px\)/.exec(partie)
    const min = /\(min-width: (\d+)px\)/.exec(partie)
    const max = /\(max-width: (\d+)px\)/.exec(partie)
    if (plus || auPlus) return intervalle && (plus ? largeur > Number(plus[1]) : largeur <= Number(auPlus?.[1]))
    if (min) return largeur >= Number(min[1])
    if (max) return largeur <= Number(max[1])
    return false
  }
  return { matches: requete.split(',').some(partieVraie), media: requete, addEventListener: vi.fn(), removeEventListener: vi.fn() }
})

/** Écran étroit (tiroir). */
const simulerPetitEcran = () => simulerLargeur(600)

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

/** Espaces du tableau de bord et leur design par défaut ; l'autre choix est le Rétro dans les deux. */
const ESPACES = [['artisan', 'nouveau'], ['societe', 'final']] as const

describe.each(ESPACES)('préférence de design, espace %s', (espace, parDefaut) => {
  const cle = (compte: string) => cleDesignPro(compte, espace)
  const lire = () => lireDesignPro(espace)
  const choisir = (design: 'nouveau' | 'retro' | 'final') => enregistrerDesignPro(design, espace)

  it(`${parDefaut} par défaut ; le choix du compte enregistré ; ce que l’espace ne propose pas compte comme absent`, () => {
    definirCompteDesignPro(COMPTE_A)
    expect(lire()).toBe(parDefaut)
    localStorage.setItem(cle(COMPTE_A), 'retro')
    expect(lire()).toBe('retro')
    for (const refuse of ['violet', espace === 'societe' ? 'nouveau' : 'final']) {
      localStorage.setItem(cle(COMPTE_A), refuse)
      expect(lire()).toBe(parDefaut)
    }
  })

  it('compte pas encore connu (chargement) : design par défaut, quel que soit le choix d’un compte', () => {
    localStorage.setItem(cle(COMPTE_A), 'retro')
    expect(lire()).toBe(parDefaut)
    definirCompteDesignPro(COMPTE_A)
    expect(lire()).toBe('retro')
  })

  it('deux comptes sur le même appareil : chacun son design ; la page suit le changement de compte', () => {
    const rappel = vi.fn()
    const desabonner = abonnerDesignPro(rappel)
    definirCompteDesignPro(COMPTE_A)
    expect(rappel).toHaveBeenCalledTimes(1)
    expect(choisir('retro')).toBe(true)
    expect(localStorage.getItem(cle(COMPTE_A))).toBe('retro')

    definirCompteDesignPro(COMPTE_B)
    expect(rappel).toHaveBeenCalledTimes(3)
    expect(lire()).toBe(parDefaut)
    choisir(parDefaut)
    expect(localStorage.getItem(cle(COMPTE_B))).toBe(parDefaut)
    expect(localStorage.getItem(cle(COMPTE_A))).toBe('retro')

    definirCompteDesignPro(COMPTE_A)
    expect(lire()).toBe('retro')
    // Même compte redonné : rien ne change, la page n'est pas dérangée.
    const avant = rappel.mock.calls.length
    definirCompteDesignPro(COMPTE_A)
    expect(rappel).toHaveBeenCalledTimes(avant)
    desabonner()
  })

  it('enregistrer range le choix et prévient la page', () => {
    definirCompteDesignPro(COMPTE_A)
    const rappel = vi.fn()
    const desabonner = abonnerDesignPro(rappel)
    expect(choisir('retro')).toBe(true)
    expect(localStorage.getItem(cle(COMPTE_A))).toBe('retro')
    expect(rappel).toHaveBeenCalledTimes(1)
    desabonner()
    choisir(parDefaut)
    expect(rappel).toHaveBeenCalledTimes(1)
  })

  it('stockage refusé : le choix vaut pour la page ouverte, ce compte et cet espace seulement', () => {
    definirCompteDesignPro(COMPTE_A)
    refuserLeStockage()
    expect(choisir('retro')).toBe(false)
    expect(lire()).toBe('retro')
    expect(localStorage.getItem(cle(COMPTE_A))).toBeNull()
    for (const [autre, sonDefaut] of ESPACES) if (autre !== espace) expect(lireDesignPro(autre)).toBe(sonDefaut)
    definirCompteDesignPro(COMPTE_B)
    expect(lire()).toBe(parDefaut)
    definirCompteDesignPro(COMPTE_A)
    expect(lire()).toBe('retro')
    oublierChoixDeLaPage()
    definirCompteDesignPro(COMPTE_A)
    expect(lire()).toBe(parDefaut)
  })

  it('compte pas encore connu : un choix ne s’enregistre pas, il vaut pour la page', () => {
    expect(choisir('retro')).toBe(false)
    expect(lire()).toBe('retro')
    expect(Object.keys(localStorage).filter(nom => nom.startsWith('fixit_design_'))).toEqual([])
  })

  it('lecture refusée par le navigateur : design par défaut', () => {
    definirCompteDesignPro(COMPTE_A)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('refusé', 'SecurityError') })
    expect(lire()).toBe(parDefaut)
  })

  it('choix fait dans un autre onglet pour ce compte : la page suit ; un autre compte ou réglage ne la dérange pas', () => {
    definirCompteDesignPro(COMPTE_A)
    const rappel = vi.fn()
    const desabonner = abonnerDesignPro(rappel)
    globalThis.dispatchEvent(new StorageEvent('storage', { key: 'fixit_autre_cle' }))
    globalThis.dispatchEvent(new StorageEvent('storage', { key: cle(COMPTE_B) }))
    expect(rappel).not.toHaveBeenCalled()
    globalThis.dispatchEvent(new StorageEvent('storage', { key: cle(COMPTE_A) }))
    expect(rappel).toHaveBeenCalledTimes(1)
    // Stockage vidé dans un autre onglet (clé nulle).
    globalThis.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(rappel).toHaveBeenCalledTimes(2)
    desabonner()
  })

  it('choix rapporté d’un autre appareil par la restauration du miroir : la page le relit', () => {
    definirCompteDesignPro(COMPTE_A)
    const rappel = vi.fn()
    const desabonner = abonnerDesignPro(rappel)
    expect(lire()).toBe(parDefaut)
    // La restauration écrit sans événement « storage » (même onglet), puis prévient la page.
    localStorage.setItem(cle(COMPTE_A), 'retro')
    globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE))
    expect(rappel).toHaveBeenCalledTimes(1)
    expect(lire()).toBe('retro')
    desabonner()
    globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE))
    expect(rappel).toHaveBeenCalledTimes(1)
  })
})

describe('préférence de design, un espace face à l’autre', () => {
  it('la société BTP a son espace ; tout autre rôle suit celui de l’artisan (règle n° 1)', () => {
    expect(espaceDuDesign('pro_societe')).toBe('societe')
    for (const role of ['artisan', 'pro_conciergerie', 'pro_gestionnaire', undefined]) expect(espaceDuDesign(role)).toBe('artisan')
  })

  it('clés du compte suivies par le miroir user_storage (préfixe fixit_, identifiant du compte) ; celle de l’artisan n’a pas changé', () => {
    expect(cleDesignPro(COMPTE_A, 'artisan')).toBe(`fixit_design_pro_${COMPTE_A}`)
    expect(cleDesignPro(COMPTE_A, 'societe')).toBe(`fixit_design_societe_${COMPTE_A}`)
  })

  it('société : un choix fait avant l’ouverture du design final (27/12/2026) ne compte plus ; l’artisan garde le sien', () => {
    definirCompteDesignPro(COMPTE_A)
    localStorage.setItem(`fixit_design_pro_${COMPTE_A}`, 'retro')
    expect(lireDesignPro('societe')).toBe('final')
    expect(lireDesignPro('artisan')).toBe('retro')
    // Compte qui passe d'un espace à l'autre (super admin) : un choix fait dans l'un ne touche pas l'autre.
    enregistrerDesignPro('nouveau', 'artisan')
    enregistrerDesignPro('retro', 'societe')
    expect([lireDesignPro('artisan'), lireDesignPro('societe')]).toEqual(['nouveau', 'retro'])
  })
})

describe('design de l’écran ouvert, quand le choix vient d’ailleurs', () => {
  /** Le tableau de bord réduit à son design ; `affiche` : sa coquille est à l'écran, chargement fini. */
  function Page({ espace, ecran, affiche = true }: Readonly<{ espace: 'artisan' | 'societe'; ecran: string; affiche?: boolean }>) {
    return <main data-design={useDesignDeLEcran(espace, ecran, affiche)}><input aria-label="Nom" /></main>
  }
  const montre = () => screen.getByRole('main').dataset.design
  const enregistreAilleurs = (espace: 'artisan' | 'societe', design: string) => localStorage.setItem(cleDesignPro(COMPTE_A, espace), design)
  /** Par où arrive un choix fait ailleurs : un autre onglet, ou un autre appareil par la restauration du miroir. */
  const ARRIVEES = [
    ['un autre onglet', (espace: 'artisan' | 'societe') => new StorageEvent('storage', { key: cleDesignPro(COMPTE_A, espace) })],
    ['un autre appareil', () => new Event(EVENEMENT_STOCKAGE_RESTAURE)],
  ] as const
  const choisirAilleurs = (espace: 'artisan' | 'societe', design: string, evenement: (espace: 'artisan' | 'societe') => Event) => {
    enregistreAilleurs(espace, design)
    act(() => { globalThis.dispatchEvent(evenement(espace)) })
  }
  beforeEach(() => { definirCompteDesignPro(COMPTE_A) })

  it.each(ARRIVEES)('société, choix venu d’%s : il attend l’écran suivant si l’on se sert de celui-ci, saisie comprise', (_origine, evenement) => {
    const { rerender } = render(<Page espace="societe" ecran="clients" />)
    fireEvent.input(screen.getByLabelText('Nom'), { target: { value: 'Mairie' } })
    choisirAilleurs('societe', 'retro', evenement)
    expect(montre()).toBe('final')
    // Un second événement et un autre rendu ne le font pas passer non plus.
    choisirAilleurs('societe', 'retro', evenement)
    rerender(<Page espace="societe" ecran="clients" />)
    expect([montre(), screen.getByLabelText<HTMLInputElement>('Nom').value]).toEqual(['final', 'Mairie'])

    rerender(<Page espace="societe" ecran="devis" />)
    expect(montre()).toBe('retro')
    // Revenir sur le premier écran n'y ramène pas l'ancien design.
    rerender(<Page espace="societe" ecran="clients" />)
    expect(montre()).toBe('retro')
  })

  it.each(['pointerDown', 'keyDown', 'input', 'drop'] as const)('société : %s suffit à montrer qu’on se sert de l’écran', (geste) => {
    render(<Page espace="societe" ecran="clients" />)
    fireEvent[geste](screen.getByLabelText('Nom'))
    choisirAilleurs('societe', 'retro', ARRIVEES[0][1])
    expect(montre()).toBe('final')
  })

  it.each(ARRIVEES)('société, choix venu d’%s, écran auquel on n’a pas touché : il s’applique aussitôt', (_origine, evenement) => {
    const { rerender } = render(<Page espace="societe" ecran="clients" />)
    fireEvent.pointerDown(screen.getByLabelText('Nom'))
    rerender(<Page espace="societe" ecran="devis" />)
    choisirAilleurs('societe', 'retro', evenement)
    expect(montre()).toBe('retro')
  })

  it('société : un geste pendant le chargement ne retient pas le design par défaut', () => {
    const { rerender } = render(<Page espace="societe" ecran="home" affiche={false} />)
    fireEvent.pointerDown(document.body)
    rerender(<Page espace="societe" ecran="home" />)
    choisirAilleurs('societe', 'retro', ARRIVEES[1][1])
    expect(montre()).toBe('retro')
  })

  it('société : le choix fait dans cette page s’applique aussitôt, même après une saisie ; il tient ensuite face à un autre', () => {
    render(<Page espace="societe" ecran="settings" />)
    fireEvent.keyDown(screen.getByLabelText('Nom'))
    act(() => { enregistrerDesignPro('retro', 'societe') })
    expect(montre()).toBe('retro')
    fireEvent.input(screen.getByLabelText('Nom'), { target: { value: 'Mairie' } })
    choisirAilleurs('societe', 'final', ARRIVEES[0][1])
    expect(montre()).toBe('retro')
  })

  it('société : un autre compte connecté sur l’appareil a son propre design', () => {
    render(<Page espace="societe" ecran="clients" />)
    fireEvent.pointerDown(screen.getByLabelText('Nom'))
    localStorage.setItem(cleDesignPro(COMPTE_B, 'societe'), 'retro')
    act(() => { definirCompteDesignPro(COMPTE_B) })
    expect(montre()).toBe('retro')
  })

  it.each(ARRIVEES)('artisan, choix venu d’%s : il s’applique aussitôt, comme avant (mêmes écrans, la saisie reste)', (_origine, evenement) => {
    render(<Page espace="artisan" ecran="clients" />)
    fireEvent.input(screen.getByLabelText('Nom'), { target: { value: 'Mairie' } })
    choisirAilleurs('artisan', 'retro', evenement)
    expect([montre(), screen.getByLabelText<HTMLInputElement>('Nom').value]).toEqual(['retro', 'Mairie'])
  })
})

describe('carte « Design » d’une société : chaque design a la sienne', () => {
  /** Mon profil réduit à sa carte « Design » (`carte` faux : pas encore chargée), et à des saisies pas encore enregistrées. */
  function MonProfil({ langue = 'fr', ecran = 'settings', carte = true, aEnregistrer = [] }: Readonly<{
    langue?: 'fr' | 'pt'; ecran?: string; carte?: boolean; aEnregistrer?: CarteDuProfil[]
  }>) {
    const design = useDesignDeLEcran('societe', ecran, true)
    useSignalerLaSaisie('paiement', aEnregistrer.includes('paiement'))
    useSignalerLaSaisie('zones', aEnregistrer.includes('zones'))
    useSignalerLaSaisie('conditions', aEnregistrer.includes('conditions'))
    if (!carte) return null
    return (
      <LanguageProvider initialLocale={langue}>
        {design === 'retro' ? <CarteDesign isPt={langue === 'pt'} espace="societe" /> : <CarteDesignFinale />}
      </LanguageProvider>
    )
  }
  const bouton = (nom: RegExp) => screen.getByRole<HTMLInputElement>('radio', { name: nom })
  beforeEach(() => { definirCompteDesignPro(COMPTE_A) })

  it('choisir l’autre design : le focus reste sur le choix, dans la carte qui s’ouvre ; dans les deux sens', () => {
    render(<MonProfil />)
    bouton(/^Nouveau/).focus()
    fireEvent.click(bouton(/^Rétro/))
    expect(document.activeElement).toBe(bouton(/^Rétro/))
    expect(bouton(/^Rétro/).closest('.choix-design')).not.toBeNull()
    fireEvent.click(bouton(/^Nouveau/))
    expect(document.activeElement).toBe(bouton(/^Nouveau/))
    expect(bouton(/^Nouveau/).closest('.pf-card')).not.toBeNull()
  })

  it('ouvrir Mon profil ne prend pas le focus : ni la première fois, ni après un choix quitté avant l’arrivée de l’autre carte', () => {
    const { rerender } = render(<MonProfil />)
    expect(document.activeElement).toBe(document.body)
    rerender(<MonProfil carte={false} />)
    act(() => { enregistrerDesignPro('retro', 'societe') })
    rerender(<MonProfil carte={false} ecran="devis" />)
    rerender(<MonProfil />)
    expect(bouton(/^Rétro/)).toBeChecked()
    expect(document.activeElement).toBe(document.body)
  })

  it('une carte qui grandit au-dessus ne pousse pas le choix hors de l’écran, jusqu’au premier geste', () => {
    let grandir = () => {}
    const cesser = vi.fn()
    vi.stubGlobal('ResizeObserver', class {
      constructor(rappel: () => void) { grandir = rappel }
      observe() { /* appelé à la main par l'essai */ }
      disconnect() { cesser() }
    })
    let haut = 300
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, haut, 10, 10))
    render(<main className="v5-ct"><MonProfil /></main>)
    const zone = screen.getByRole('main')
    fireEvent.click(bouton(/^Rétro/))
    haut = 1250
    grandir()
    expect(zone.scrollTop).toBe(950)
    haut = 300
    grandir()
    expect(zone.scrollTop).toBe(950)
    expect(cesser).not.toHaveBeenCalled()
    fireEvent.wheel(zone)
    expect(cesser).toHaveBeenCalledTimes(1)
  })

  it('un champ pris entre-temps garde le focus', () => {
    render(<><input aria-label="Recherche" /><MonProfil /></>)
    screen.getByLabelText('Recherche').focus()
    fireEvent.click(bouton(/^Rétro/))
    expect(document.activeElement).toBe(screen.getByLabelText('Recherche'))
  })

  it.each([
    ['fr', /^Nouveau/, 'Changer de design sans enregistrer ? Changements qui n’ont pas été enregistrés : paiement, conditions.'],
    ['pt', /^Novo/, 'Mudar de design sem guardar? Alterações que não foram guardadas: pagamento, condições.'],
  ] as const)('Rétro (%s), saisie à enregistrer dans Mon profil : la question d’abord ; refuser garde l’écran, accepter en change', (langue, nouveau, question) => {
    localStorage.setItem(cleDesignPro(COMPTE_A, 'societe'), 'retro')
    const confirmer = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirmer)
    render(<MonProfil langue={langue} aEnregistrer={['conditions', 'paiement']} />)
    fireEvent.click(bouton(nouveau))
    expect(confirmer).toHaveBeenLastCalledWith(question)
    expect(localStorage.getItem(cleDesignPro(COMPTE_A, 'societe'))).toBe('retro')
    expect(bouton(/^R[eé]tro/)).toBeChecked()
    fireEvent.click(bouton(nouveau))
    expect(confirmer).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem(cleDesignPro(COMPTE_A, 'societe'))).toBe('final')
  })

  it('Rétro, tout est enregistré : pas de question', () => {
    localStorage.setItem(cleDesignPro(COMPTE_A, 'societe'), 'retro')
    const confirmer = vi.fn()
    vi.stubGlobal('confirm', confirmer)
    const { rerender } = render(<MonProfil aEnregistrer={['zones']} />)
    rerender(<MonProfil />)
    fireEvent.click(bouton(/^Nouveau/))
    expect(confirmer).not.toHaveBeenCalled()
    expect(localStorage.getItem(cleDesignPro(COMPTE_A, 'societe'))).toBe('final')
  })
})

describe.each(ESPACES)('carte « Design » de Mon profil, espace %s', (espace, parDefaut) => {
  const cle = (compte: string) => cleDesignPro(compte, espace)
  beforeEach(() => { definirCompteDesignPro(COMPTE_A) })

  it('deux designs, le nouveau coché par défaut ; choisir Rétro l’enregistre pour le compte et le coche ; on en revient', () => {
    render(<CarteDesign isPt={false} espace={espace} />)
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    const nouveau = screen.getByRole('radio', { name: /^Nouveau/ })
    const retro = screen.getByRole('radio', { name: /^Rétro/ })
    expect(screen.getByRole('group', { name: 'Choisissez l’apparence du tableau de bord.' })).toBeInTheDocument()
    expect(nouveau).toBeChecked()
    fireEvent.click(retro)
    expect(localStorage.getItem(cle(COMPTE_A))).toBe('retro')
    expect(retro).toBeChecked()
    expect(nouveau).not.toBeChecked()
    expect(mocks.toastInfo).not.toHaveBeenCalled()
    expect(screen.getByText('Ce choix vaut pour votre compte, sur tous vos appareils.')).toBeInTheDocument()
    fireEvent.click(nouveau)
    expect(localStorage.getItem(cle(COMPTE_A))).toBe(parDefaut)
    expect(nouveau).toBeChecked()
  })

  it('en portugais, sur le design enregistré par ce compte', () => {
    localStorage.setItem(cle(COMPTE_A), 'retro')
    render(<CarteDesign isPt espace={espace} />)
    expect(screen.getByRole('group', { name: 'Escolha o aspeto do painel.' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^Retro/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /^Novo/ })).not.toBeChecked()
    expect(screen.getByText('Esta escolha aplica-se à sua conta, em todos os seus dispositivos.')).toBeInTheDocument()
  })

  it('autre compte connecté sur l’appareil : la carte montre son propre choix', () => {
    localStorage.setItem(cle(COMPTE_A), 'retro')
    act(() => { definirCompteDesignPro(COMPTE_B) })
    render(<CarteDesign isPt={false} espace={espace} />)
    expect(screen.getByRole('radio', { name: /^Nouveau/ })).toBeChecked()
  })

  it('stockage refusé : le design change pour la page et un message le dit', () => {
    refuserLeStockage()
    render(<CarteDesign isPt={false} espace={espace} />)
    fireEvent.click(screen.getByRole('radio', { name: /^Rétro/ }))
    expect(screen.getByRole('radio', { name: /^Rétro/ })).toBeChecked()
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
  /** Entrées que le menu fait défiler jusqu'à les montrer (jsdom n'a pas scrollIntoView). */
  function suivreLesDefilements(): string[] {
    const montrees: string[] = []
    Element.prototype.scrollIntoView = function () { montrees.push(this.getAttribute('data-libelle') ?? '') }
    return montrees
  }
  afterEach(() => { Reflect.deleteProperty(Element.prototype, 'scrollIntoView') })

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

  it('design final : la rubrique de l’écran ouvert se replie aussi ; un écran qui s’ouvre déplie la sienne, qui le reste', () => {
    const { rendu, ...props } = monter({ designFinal: true })
    const ouvrir = (activePage: string) => rendu.rerender(<MenuNouveau {...props} activePage={activePage} />)
    const cliquer = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }))
    const depliees = () => ['Principal', 'Commercial', 'Compte'].filter((nom) => screen.getByRole('button', { name: nom, expanded: true }))
    const retenues = () => JSON.parse(localStorage.getItem(CLE_RUBRIQUES_REPLIEES) ?? '[]')
    const etat = (nom: string) => screen.getByRole('button', { name: nom }).getAttribute('aria-expanded')

    cliquer('Principal')
    expect([etat('Principal'), retenues()]).toEqual(['false', ['principal']])
    cliquer('Principal')
    expect(depliees()).toHaveLength(3)
    cliquer('Principal')
    cliquer('Commercial')
    // Un autre écran de la même rubrique, puis d'une autre : chacune se déplie, et le reste une fois quittée.
    ouvrir('calendar')
    expect([etat('Principal'), etat('Commercial'), retenues()]).toEqual(['true', 'false', ['commercial']])
    ouvrir('prestations')
    ouvrir('home')
    expect([etat('Commercial'), retenues()]).toEqual(['true', []])

    // Repliée depuis un autre onglet, elle reste dépliée ici ; un seul clic la replie.
    localStorage.setItem(CLE_RUBRIQUES_REPLIEES, '["principal"]')
    act(() => { globalThis.dispatchEvent(new Event('storage')) })
    cliquer('Commercial')
    expect([etat('Principal'), etat('Commercial')]).toEqual(['true', 'false'])
    cliquer('Principal')
    expect([etat('Principal'), retenues()]).toEqual(['false', ['principal', 'commercial']])
    // Revenu au design actuel, elle est de nouveau tenue dépliée, et un clic change ce qui est retenu, comme avant.
    rendu.rerender(<MenuNouveau {...props} designFinal={false} />)
    expect(etat('Principal')).toBe('true')
    cliquer('Principal')
    expect([etat('Principal'), retenues()]).toEqual(['true', ['commercial']])
  })

  it('design final : rouvrir l’écran déjà affiché déplie sa rubrique, et le menu défile jusqu’à son entrée', () => {
    const { rendu, ...props } = monter({ designFinal: true })
    const principal = screen.getByRole('button', { name: 'Principal' })
    fireEvent.click(principal)
    expect(principal).toHaveAttribute('aria-expanded', 'false')
    const montrees = suivreLesDefilements()
    rendu.rerender(<MenuNouveau {...props} reouvertures={1} />)
    expect(principal).toHaveAttribute('aria-expanded', 'true')
    expect(localStorage.getItem(CLE_RUBRIQUES_REPLIEES)).toBe('[]')
    expect(montrees).toEqual(['Tableau de bord'])
  })

  it.each([
    ['design final : le menu défile de nouveau', true, ['Agenda', 'Agenda']],
    ['design actuel : une seule fois, à l’ouverture', false, ['Agenda']],
  ])('entrée de l’écran ouvert visible une fois rangée par le compte, %s', (_cas, designFinal, attendues) => {
    const montrees = suivreLesDefilements()
    const { rendu, ...props } = monter({ designFinal, activePage: 'calendar', rubriquesLues: false })
    rendu.rerender(<MenuNouveau {...props} rubriquesLues />)
    expect(montrees).toEqual(attendues)
  })

  it('design final, menu réduit : un écran qui s’ouvre ne déplie pas sa rubrique, encore repliée une fois le menu agrandi', () => {
    localStorage.setItem(CLE_MENU_REDUIT, '1')
    localStorage.setItem(CLE_RUBRIQUES_REPLIEES, '["principal","commercial"]')
    const { rendu, ...props } = monter({ designFinal: true })
    rendu.rerender(<MenuNouveau {...props} activePage="prestations" />)
    expect(JSON.parse(localStorage.getItem(CLE_RUBRIQUES_REPLIEES) ?? '[]')).toEqual(['principal', 'commercial'])
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir le menu' }))
    const etats = () => ['Principal', 'Commercial'].map((nom) => screen.getByRole('button', { name: nom }).getAttribute('aria-expanded'))
    expect(etats()).toEqual(['false', 'false'])
    // Menu agrandi : un clic déplie la rubrique de l'écran ouvert, et l'écran suivant déplie la sienne.
    fireEvent.click(screen.getByRole('button', { name: 'Commercial' }))
    expect(etats()).toEqual(['false', 'true'])
    rendu.rerender(<MenuNouveau {...props} activePage="home" />)
    expect(etats()).toEqual(['true', 'true'])
    // Le design actuel tient toujours dépliée la rubrique de l'écran ouvert, menu réduit ou non.
    localStorage.setItem(CLE_RUBRIQUES_REPLIEES, '["principal"]')
    cleanup()
    localStorage.setItem(CLE_MENU_REDUIT, '1')
    monter()
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir le menu' }))
    expect(etats()).toEqual(['true', 'true'])
  })

  it('design final, organisation du compte lue juste après l’affichage : seule sa rubrique est retenue dépliée', () => {
    localStorage.setItem(CLE_RUBRIQUES_REPLIEES, '["principal","commercial"]')
    const retenues = () => JSON.parse(localStorage.getItem(CLE_RUBRIQUES_REPLIEES) ?? '[]')
    // Rubriques d'origine : l'écran ouvert est rangé dans « Principal », que le compte a repliée.
    const { rendu, ...props } = monter({ designFinal: true, activePage: 'calendar', rubriquesLues: false })
    expect(retenues()).toEqual(['principal', 'commercial'])
    // Celles du compte : il l'a déplacé dans « Commercial ».
    const agenda = { id: 'calendar', section: 'calendar', libelle: 'Agenda' }
    const groupes = GROUPES.map((g) => ({
      ...g, entrees: [...g.entrees.filter((entree) => entree.id !== 'calendar'), ...(g.id === 'commercial' ? [agenda] : [])],
    }))
    rendu.rerender(<MenuNouveau {...props} groupes={groupes} rubriquesLues />)
    expect(retenues()).toEqual(['principal'])
    expect(screen.getByRole('button', { name: 'Commercial' })).toHaveAttribute('aria-expanded', 'true')
  })

  it.each([[false, 'Menu noir', 'Menu blanc'], [true, 'Menu preto', 'Menu branco']])('design final (portugais : %s) : menu blanc par défaut ; le bouton rend le noir, gardé pour la prochaine visite', (isPt, auNoir, auBlanc) => {
    monter({ designFinal: true, isPt })
    expect(menu()).toHaveClass('dn-blanc')
    fireEvent.click(screen.getByRole('button', { name: auNoir }))
    expect(menu()).not.toHaveClass('dn-blanc')
    expect(localStorage.getItem(CLE_COULEUR_MENU)).toBe('noir')
    cleanup()
    monter({ designFinal: true, isPt })
    expect(menu()).not.toHaveClass('dn-blanc')
    fireEvent.click(screen.getByRole('button', { name: auBlanc }))
    expect(menu()).toHaveClass('dn-blanc')
    expect(localStorage.getItem(CLE_COULEUR_MENU)).toBe('blanc')
  })

  it('le menu change de couleur en fondu, le temps du passage seulement', () => {
    vi.useFakeTimers()
    try {
      monter({ designFinal: true })
      expect(menu()).not.toHaveClass('dn-fondu')
      fireEvent.click(screen.getByRole('button', { name: 'Menu noir' }))
      expect(menu()).toHaveClass('dn-fondu')
      act(() => { vi.advanceTimersByTime(400) })
      expect(menu()).not.toHaveClass('dn-fondu')
    } finally { vi.useRealTimers() }
  })

  it.each(['pro_societe', 'artisan'] as const)('hors du design final (%s) : menu noir, sans bouton, même après un choix fait dans le design final', (orgRole) => {
    localStorage.setItem(CLE_COULEUR_MENU, 'blanc')
    monter({ orgRole })
    expect(menu()).toHaveClass('dn-side', { exact: true })
    expect(screen.queryByRole('button', { name: /Menu (noir|blanc)/ })).toBeNull()
    expect(document.querySelector('[data-famille]')).toBeNull()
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

  it('seuils du menu : les mêmes listes de requêtes que la feuille (intervalle, puis forme classique)', () => {
    expect(REQUETE_GRAND_ECRAN).toBe('(width > 900px), (min-width: 901px)')
    expect(REQUETE_TIROIR).toBe('(width <= 900px), (max-width: 900px)')
    const feuille = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/design-nouveau.css'), 'utf8')
      .replaceAll(/\/\*[\s\S]*?\*\//g, '')
    const seuils = [...feuille.matchAll(/@media ([^{]*)\{/g)].map(m => m[1].trim()).filter(q => /\b90[01]px/.test(q))
    expect(seuils.length).toBeGreaterThanOrEqual(4)
    for (const seuil of seuils) {
      expect([REQUETE_GRAND_ECRAN, REQUETE_TIROIR, '(pointer: coarse) and (width > 900px), (pointer: coarse) and (min-width: 901px)'])
        .toContain(seuil)
    }
    expect(seuils).toContain(REQUETE_GRAND_ECRAN)
    expect(seuils).toContain(REQUETE_TIROIR)
  })

  it('largeur fractionnaire entre 900 et 901 px (zoom à 110 %, Windows à 125 %) : grand écran, menu utilisable', () => {
    simulerLargeur(900.5)
    monter()
    expect(menu()).not.toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: 'Réduire le menu' })).toBeInTheDocument()
  })

  describe('navigateur sans syntaxe d’intervalle (Safari avant 16.4, iOS compris)', () => {
    it('grand écran : menu utilisable, réduit aux icônes si l’appareil l’a retenu', () => {
      simulerLargeur(1280, { intervalle: false })
      localStorage.setItem(CLE_MENU_REDUIT, '1')
      monter()
      expect(menu()).not.toHaveAttribute('inert')
      expect(menu()).toHaveClass('mini')
      expect(screen.getByRole('button', { name: 'Agrandir le menu' })).toBeInTheDocument()
    })

    it('petit écran : tiroir fermé inerte, ouvert utilisable', () => {
      simulerLargeur(600, { intervalle: false })
      const { rendu, ...props } = monter()
      expect(menu()).toHaveAttribute('inert')
      rendu.rerender(<MenuNouveau {...props} ouvert />)
      expect(menu()).not.toHaveAttribute('inert')
      expect(screen.queryByRole('button', { name: 'Réduire le menu' })).toBeNull()
    })

    it('entre 900 et 901 px, ni tiroir ni grand écran : une colonne utilisable, pas réduite', () => {
      simulerLargeur(900.5, { intervalle: false })
      localStorage.setItem(CLE_MENU_REDUIT, '1')
      monter()
      expect(menu()).not.toHaveAttribute('inert')
      expect(menu()).not.toHaveClass('mini')
    })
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

  it('tiroir ouvert après coup (fermé → ouvert) : le focus entre sur l’écran ouvert, sans bulle même pour un libellé coupé', () => {
    // Libellés plus larges que leur place : sur grand écran, le focus montre leur bulle.
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(100)
    monter()
    act(() => { screen.getByRole('button', { name: 'Agenda, 120 en attente' }).focus() })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Agenda')
    cleanup()

    simulerPetitEcran()
    const { rendu, ...props } = monter({ activePage: 'calendar' })
    const agenda = screen.getByRole('button', { name: 'Agenda, 120 en attente' })
    expect(agenda).not.toHaveFocus()
    rendu.rerender(<MenuNouveau {...props} ouvert />)
    expect(agenda).toHaveFocus()
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('design final, tiroir ouvert sur une rubrique repliée : le focus va sur son titre', () => {
    // jsdom ne met rien en page : une entrée de rubrique repliée est cachée, comme dans le navigateur.
    Object.defineProperty(Element.prototype, 'checkVisibility', {
      configurable: true, value(this: Element) { return !this.closest('.dn-grp.closed .dn-grp-items') },
    })
    try {
      simulerPetitEcran()
      const { rendu, ...props } = monter({ designFinal: true, activePage: 'prestations' })
      fireEvent.click(screen.getByRole('button', { name: 'Commercial' }))
      rendu.rerender(<MenuNouveau {...props} ouvert />)
      expect(screen.getByRole('button', { name: 'Commercial' })).toHaveFocus()
    } finally {
      delete (Element.prototype as { checkVisibility?: unknown }).checkVisibility
    }
  })

  it('design final, « Déconnexion » dans le tiroir : il se ferme, et « Annuler » rend le focus au bouton du menu', () => {
    simulerPetitEcran()
    function Coquille() {
      const [ouvert, setOuvert] = useState(false)
      const [sortie, setSortie] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOuvert(true)}>Ouvrir le menu</button>
          <MenuNouveau
            orgRole="pro_societe" groupes={GROUPES} activePage="home" navigateTo={vi.fn()} isPt={false} ouvert={ouvert}
            fermer={() => setOuvert(false)} demanderDeconnexion={() => { setOuvert(false); setSortie(true) }} designFinal
          />
          {sortie && <FenetreDeconnexion isPt={false} nomCompte="Société Exemple" annuler={() => setSortie(false)} confirmer={vi.fn()} designFinal />}
        </>
      )
    }
    render(<Coquille />)
    const boutonMenu = screen.getByRole('button', { name: 'Ouvrir le menu' })
    act(() => { boutonMenu.focus() })
    fireEvent.click(boutonMenu)
    fireEvent.click(within(menu()).getByRole('button', { name: 'Déconnexion' }))
    expect(menu()).toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(boutonMenu).toHaveFocus()
  })

  it('tiroir refermé alors que le focus est parti ailleurs dans la page : il y reste', () => {
    render(<><button type="button">Ouvrir le menu</button><button type="button">Ailleurs</button></>)
    screen.getByRole('button', { name: 'Ouvrir le menu' }).focus()
    const { rendu, ...props } = monter({ ouvert: true, activePage: 'calendar' })
    expect(screen.getByRole('button', { name: 'Agenda, 120 en attente' })).toHaveFocus()
    const ailleurs = screen.getByRole('button', { name: 'Ailleurs' })
    act(() => { ailleurs.focus() })
    rendu.rerender(<MenuNouveau {...props} ouvert={false} />)
    expect(ailleurs).toHaveFocus()
  })

  it('tiroir ouvert : Tab fait le tour du menu sans en sortir, rubrique repliée sautée ; refermé, il est inerte', () => {
    simulerPetitEcran()
    // Le navigateur dit quelles commandes sont affichées (jsdom ne calcule pas la mise en page) : pas celles d'une
    // rubrique repliée.
    Object.defineProperty(Element.prototype, 'checkVisibility', {
      configurable: true,
      value(this: Element) { return !this.closest('.dn-grp.closed .dn-grp-items') },
    })
    try {
      const { rendu, ...props } = monter({ ouvert: true })
      expect(menu()).not.toHaveAttribute('inert')
      // Pas de « Réduire le menu » dans le tiroir.
      expect(screen.queryByRole('button', { name: 'Réduire le menu' })).toBeNull()
      const logo = screen.getByRole('button', { name: 'Vitfix, aller au tableau de bord' })
      const deconnexion = screen.getByRole('button', { name: 'Déconnexion' })
      act(() => { deconnexion.focus() })
      expect(fireEvent.keyDown(deconnexion, { key: 'Tab' })).toBe(false)
      expect(logo).toHaveFocus()
      expect(fireEvent.keyDown(logo, { key: 'Tab', shiftKey: true })).toBe(false)
      expect(deconnexion).toHaveFocus()
      // Entre les deux, Tab suit son cours.
      act(() => { logo.focus() })
      expect(fireEvent.keyDown(logo, { key: 'Tab' })).toBe(true)

      // Rubrique « Compte » repliée : son en-tête devient la dernière commande affichée.
      const compte = screen.getByRole('button', { name: 'Compte' })
      fireEvent.click(compte)
      act(() => { compte.focus() })
      expect(fireEvent.keyDown(compte, { key: 'Tab' })).toBe(false)
      expect(logo).toHaveFocus()

      rendu.rerender(<MenuNouveau {...props} ouvert={false} />)
      expect(menu()).toHaveAttribute('inert')
    } finally {
      delete (Element.prototype as { checkVisibility?: unknown }).checkVisibility
    }
  })

  it('grand écran : jamais inerte, Tab libre, « Réduire le menu » présent', () => {
    monter()
    expect(menu()).not.toHaveAttribute('inert')
    const reduire = screen.getByRole('button', { name: 'Réduire le menu' })
    act(() => { reduire.focus() })
    expect(fireEvent.keyDown(reduire, { key: 'Tab' })).toBe(true)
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
    cleanup()
    // Design final : ses écrans refaits, et ceux d'avant pour les autres.
    monter({ designFinal: true })
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Tableau de bord' }))
    expect(mocks.precharger).toHaveBeenLastCalledWith(expect.objectContaining({ carte: 'societe', home: expect.any(Function), revenus: expect.any(Function) }), 'home')
  })

  it('« Panneau admin » seulement pour un super_admin, dans le bloc Compte', () => {
    monter()
    expect(screen.queryByRole('link', { name: 'Panneau admin' })).toBeNull()
    cleanup()
    mocks.lienAdmin = '/admin/dashboard'
    monter()
    expect(screen.getByRole('link', { name: 'Panneau admin' })).toHaveAttribute('href', '/admin/dashboard')
  })

  it.each([
    [false, 'link', 'Panneau admin'],
    [true, 'link', 'Painel de administração'],
    [false, 'button', 'Agrandir le menu'],
  ])('design final, menu réduit (portugais : %s) : %s « %s » montre sa bulle comme les autres entrées', (isPt, role, libelle) => {
    mocks.lienAdmin = '/admin/dashboard'
    localStorage.setItem(CLE_MENU_REDUIT, '1')
    const { rendu, ...props } = monter({ isPt, designFinal: true })
    const entree = screen.getByRole(role, { name: libelle })
    fireEvent.mouseEnter(entree)
    expect(screen.getByRole('tooltip')).toHaveTextContent(libelle)
    fireEvent.mouseLeave(entree)
    expect(screen.queryByRole('tooltip')).toBeNull()
    act(() => { entree.focus() })
    expect(screen.getByRole('tooltip')).toHaveTextContent(libelle)
    act(() => { entree.blur() })
    // Design actuel : inchangé.
    rendu.rerender(<MenuNouveau {...props} designFinal={false} />)
    act(() => { entree.focus() })
    expect(screen.queryByRole('tooltip')).toBeNull()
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

  it('clic dans la fenêtre hors d’une commande : le champ garde le focus, donc le clavier', () => {
    const p = monter()
    expect(fireEvent.mouseDown(document.querySelector('.dn-pal-foot') as Element)).toBe(false)
    expect(fireEvent.mouseDown(document.querySelector('.dn-pal-g') as Element)).toBe(false)
    // Le champ se clique normalement.
    expect(fireEvent.mouseDown(p.champ)).toBe(true)
    expect(p.fermer).not.toHaveBeenCalled()
  })

  it('Échap ferme la recherche seulement : le tiroir du menu ouvert dessous reste ouvert', () => {
    simulerPetitEcran()
    const fermerMenu = vi.fn()
    render(
      <MenuNouveau
        orgRole="pro_societe" groupes={[]} activePage="home" navigateTo={vi.fn()} demanderDeconnexion={vi.fn()}
        isPt={false} ouvert fermer={fermerMenu}
      />,
    )
    const p = monter()
    fireEvent.keyDown(p.champ, { key: 'Escape' })
    expect(p.fermer).toHaveBeenCalledTimes(1)
    expect(fermerMenu).not.toHaveBeenCalled()
    // Hors de la recherche, Échap ferme toujours le tiroir.
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(fermerMenu).toHaveBeenCalledTimes(1)
  })

  it('rend le focus à l’élément choisi par la barre du haut ; jamais dans une partie devenue inerte', () => {
    render(
      <>
        <button type="button">avant</button>
        <button type="button">retour</button>
        <div data-testid="zone"><button type="button">dans la zone</button></div>
      </>,
    )
    screen.getByRole('button', { name: 'avant' }).focus()
    const props = { fermer: vi.fn(), isPt: false, cherchables: CHERCHABLES, actions: [], ouvrirModule: vi.fn(), lancerAction: vi.fn() }
    const premiere = render(<PaletteNouveau {...props} retourDuFocus={screen.getByRole('button', { name: 'retour' })} />)
    premiere.unmount()
    expect(screen.getByRole('button', { name: 'retour' })).toHaveFocus()

    // Tiroir du menu refermé par le module choisi : le focus ne retourne pas dedans.
    const dansLaZone = screen.getByRole('button', { name: 'dans la zone' })
    dansLaZone.focus()
    const seconde = render(<PaletteNouveau {...props} />)
    screen.getByTestId('zone').setAttribute('inert', '')
    seconde.unmount()
    expect(dansLaZone).not.toHaveFocus()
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

  it('design final : mots français de la maquette ; un ancien nom d’action la retrouve encore', () => {
    const pointer: ActionRapide = { id: 'saisir_heures', module: 'pointage', libelle: 'Pointer des heures', motsCles: 'Saisir des heures' }
    const p = monter({ designFinal: true, actions: [...ACTIONS, pointer] })
    expect(screen.getByRole('dialog', { name: 'Rechercher modules et actions' }).parentElement).toHaveClass('dn-pal', 'dn-final')
    expect(p.champ).toHaveAttribute('placeholder', 'Rechercher modules et actions')
    expect([...document.querySelectorAll('.dn-pal kbd')].map((touche) => touche.textContent)).toEqual(['Esc', '↑', '↓', 'Enter', 'Esc'])
    fireEvent.change(p.champ, { target: { value: 'saisir' } })
    expect(libelles()).toEqual(['Pointer des heures'])
    cleanup()
    // Design actuel : rien de la feuille du design final ne s'y applique.
    monter()
    expect(document.querySelector('.dn-pal')?.className).toBe('dn-pal')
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

  it('design final : la recherche a sa propre façon d’ouvrir un module ; le menu du compte garde la navigation ordinaire', () => {
    const p = monter({ designFinal: true, ouvrirParLaRecherche: vi.fn() })
    fireEvent.keyDown(globalThis.window, { key: 'k', ctrlKey: true })
    fireEvent.change(screen.getByRole('combobox', { name: 'Rechercher' }), { target: { value: 'presta' } })
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Rechercher' }), { key: 'Enter' })
    expect(p.ouvrirParLaRecherche).toHaveBeenCalledWith('prestations')
    expect(p.navigateTo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Compte Société Exemple' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mon profil' }))
    expect(p.navigateTo).toHaveBeenCalledWith('settings')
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

  it('fenêtre ouverte : le focus va sur sa première ligne ; Échap le rend au bouton qui l’a ouverte', () => {
    const p = monter()
    const avatar = screen.getByRole('button', { name: 'Compte Société Exemple' })
    fireEvent.click(avatar)
    expect(screen.getByRole('button', { name: 'Mon profil' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Mon profil' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Compte' })).toBeNull()
    expect(avatar).toHaveFocus()
    cleanup()

    monter({ showNotifDropdown: true, setShowNotifDropdown: p.setShowNotifDropdown })
    // La notification la plus récente, pas « Tout marquer comme lu » : Entrée tapée aussitôt n'efface rien.
    expect(screen.getByRole('button', { name: /Devis signé/ })).toHaveFocus()
    fireEvent.keyDown(globalThis.window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Notifications (1 non lues)' })).toHaveFocus()
    cleanup()

    // Liste pas encore arrivée : la première commande.
    monter({ showNotifDropdown: true, notifications: [], unreadNotifCount: 2 })
    expect(screen.getByRole('button', { name: 'Tout marquer comme lu' })).toHaveFocus()
  })

  it('Échap avec le focus parti ailleurs dans la page : la fenêtre se ferme, le focus reste où il est', () => {
    render(<button type="button">Ailleurs</button>)
    const setShowNotifDropdown = vi.fn()
    monter({ showNotifDropdown: true, setShowNotifDropdown })
    const ailleurs = screen.getByRole('button', { name: 'Ailleurs' })
    act(() => { ailleurs.focus() })
    fireEvent.keyDown(ailleurs, { key: 'Escape' })
    expect(setShowNotifDropdown).toHaveBeenLastCalledWith(false)
    expect(ailleurs).toHaveFocus()
  })

  it.each([
    [false, '1 non lue', 'Notifications (1 non lue)'],
    [true, '1 não lida', 'Notificações (1 não lida)'],
  ])('design final, une seule notification non lue (portugais : %s) : au singulier', (isPt, texte, nom) => {
    monter({ isPt, designFinal: true, showNotifDropdown: true })
    expect(within(screen.getByRole('dialog')).getByText(texte)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
    cleanup()
    monter({ isPt, designFinal: true, unreadNotifCount: 2 })
    expect(screen.getByRole('button', { name: isPt ? 'Notificações (2 não lidas)' : 'Notifications (2 non lues)' })).toBeInTheDocument()
  })

  it.each([
    [false, 'déconnexion', 'Déconnexion', 'Compte'],
    [true, 'sair', 'Sair', 'Conta'],
  ])('design final, recherche rapide (portugais : %s) : « %s » ouvre la fenêtre de déconnexion', (isPt, saisie, libelle, rubrique) => {
    const p = monter({ isPt, designFinal: true, cherchables: [...CHERCHABLES, ligneDeconnexion(isPt)] })
    fireEvent.keyDown(globalThis.window, { key: 'k', ctrlKey: true })
    const derniere = screen.getAllByRole('option').at(-1)
    expect([...(derniere?.children ?? [])].slice(1).map((e) => e.textContent)).toEqual([libelle, rubrique])
    expect(derniere?.querySelector('svg')).toHaveClass('lucide-log-out')
    const champ = screen.getByRole('combobox')
    fireEvent.change(champ, { target: { value: saisie } })
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(p.demanderDeconnexion).toHaveBeenCalledTimes(1)
    expect(p.navigateTo).not.toHaveBeenCalled()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('notification de message : une icône à elle', () => {
    monter({ showNotifDropdown: true })
    expect([...document.querySelectorAll<HTMLElement>('.dn-al-row .dn-al-ic')].map((icone) => icone.dataset.genre)).toEqual(['devis', 'message'])
  })

  it('Ctrl K depuis le menu du compte : la recherche le referme, puis rend le focus à l’avatar', () => {
    monter()
    const avatar = screen.getByRole('button', { name: 'Compte Société Exemple' })
    fireEvent.click(avatar)
    const monProfil = screen.getByRole('button', { name: 'Mon profil' })
    expect(monProfil).toHaveFocus()
    fireEvent.keyDown(monProfil, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog', { name: 'Compte' })).toBeNull()
    const champ = screen.getByRole('combobox', { name: 'Rechercher' })
    expect(champ).toHaveFocus()
    // Ctrl K une seconde fois, recherche ouverte : rien ne change.
    fireEvent.keyDown(champ, { key: 'k', ctrlKey: true })
    expect(champ).toHaveFocus()
    fireEvent.keyDown(champ, { key: 'Escape' })
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(avatar).toHaveFocus()
  })

  it('salarié de terrain : pas de « Modules » dans le menu du compte ; super_admin : « Panneau admin »', () => {
    mocks.lienAdmin = '/admin/dashboard'
    monter({ salarieDeTerrain: true, libelleRole: 'Chef de chantier' })
    fireEvent.click(screen.getByRole('button', { name: 'Compte Société Exemple' }))
    const fenetre = screen.getByRole('dialog', { name: 'Compte' })
    expect(within(fenetre).queryByRole('button', { name: 'Modules' })).toBeNull()
    expect(within(fenetre).getByRole('link', { name: 'Panneau admin' })).toHaveAttribute('href', '/admin/dashboard')
  })

  it('design final : la recherche garde le nom de la maquette, du bouton à la fenêtre', () => {
    monter({ designFinal: true })
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher modules et actions (Ctrl K)' }))
    expect(screen.getByRole('dialog', { name: 'Rechercher modules et actions' })).toBeInTheDocument()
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

  it('déconnexion en échec : un message, la fenêtre redevient utilisable, le focus sur « Annuler »', async () => {
    monter({ confirmer: vi.fn(async () => { throw new Error('réseau') }) })
    const sortir = screen.getByRole('button', { name: 'Se déconnecter' })
    sortir.focus()
    await act(async () => { fireEvent.click(sortir) })
    expect(mocks.toastError).toHaveBeenCalledWith('La déconnexion a échoué. Réessayez.')
    expect(sortir).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled()
    // Les boutons, désactivés pendant l'essai, avaient perdu le focus : il revient sur la sortie sans risque.
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
  })

  it('clic dans la fenêtre hors des boutons : elle garde le focus ; Tab repart du premier, Maj+Tab du dernier', () => {
    monter()
    const fenetre = screen.getByRole('alertdialog', { name: 'Se déconnecter ?' })
    expect(fenetre).toHaveAttribute('tabindex', '-1')
    fenetre.focus()
    expect(fireEvent.keyDown(fenetre, { key: 'Tab' })).toBe(false)
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fenetre.focus()
    expect(fireEvent.keyDown(fenetre, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toHaveFocus()
  })

  it('design final : le bouton rouge dit « Déconnexion », comme la maquette', () => {
    const p = monter({ designFinal: true })
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }))
    expect(p.confirmer).toHaveBeenCalledTimes(1)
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
