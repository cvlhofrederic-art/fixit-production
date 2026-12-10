// tests/components/vitfixsignal/constat-dde-reglage.test.tsx
//
// Fenêtre « Constat dégât des eaux » d'un cabinet (super admin ; décision du 07/12/2026) : proposition inactive par
// défaut ; activer exige l'adresse du cabinet et la case de son accord écrit, contrôlées avant tout appel ; l'accord pour
// le logo est un réglage à part. Cabinets et adresses fictifs.

import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'
import type { CabinetQr } from '@/lib/vitfixsignal/types'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const { default: ReglageConstatDdeCabinetQr } = await import('@/components/vitfixsignal/constat-dde/ReglageConstatDdeCabinetQr')
const { default: CabinetsQr } = await import('@/components/vitfixsignal/CabinetsQr')

const t = TEXTES_CONSTAT_DDE.reglage
const K1 = 'ca000000-0000-4000-8000-000000000001'
const URL_REGLAGE = `/api/vitfixsignal/cabinets/${K1}/constat-dde`
const ADRESSE = '1 place Fictive, 75000 Paris'
const cabinet: CabinetQr = { id: K1, nom: 'Cabinet Exemple', identifiant: 'cabinet-exemple', langue: 'fr', domaines: ['exemple.test'], identifiantFige: true, nbCoproprietes: 1, nbGestionnaires: 2 }
/** Couleurs et lien d'invitation (plan Signal'Eau du 09/12/2026, tâche 3) : non réglés ici. */
const SANS_HABILLAGE = { couleurPrincipale: null, couleurAccent: null, lien: false, lienLe: null }
const INACTIF = { active: false, activeLe: null, logo: false, logoLe: null, adresse: '', ...SANS_HABILLAGE }
const ACTIF = { active: true, activeLe: '2026-12-07T10:00:00+00:00', logo: false, logoLe: null, adresse: ADRESSE, ...SANS_HABILLAGE }

type Appel = { url: string; methode: string; corps: unknown }
let appels: Appel[] = []
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
function simulerFetch(routeur: (appel: Appel) => Response) {
  appels = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const appel = { url, methode: init?.method ?? 'GET', corps: init?.body ? JSON.parse(String(init.body)) : null }
    appels.push(appel)
    return routeur(appel)
  }))
}
const ecritures = () => appels.filter((a) => a.methode === 'PUT')
const onFermer = vi.fn()
const rendre = () => render(<ReglageConstatDdeCabinetQr cabinet={cabinet} onFermer={onFermer} />)
const champAdresse = () => screen.getByLabelText(t.adresse)
const caseAccord = () => screen.getByLabelText(t.accordProposition)
const caseLogo = () => screen.getByLabelText(t.accordLogo)

beforeEach(() => {
  vi.clearAllMocks()
  simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ reglage: ACTIF, modifie: true })))
})
afterEach(() => vi.unstubAllGlobals())

describe('réglage du constat dégât des eaux d’un cabinet', () => {
  it('inactif par défaut : rien de coché, rien d’écrit à l’ouverture', async () => {
    rendre()
    expect(screen.getByRole('status')).toHaveTextContent(t.chargement)
    expect(await screen.findByText(t.inactive)).toBeInTheDocument()
    expect(screen.getByText(t.logoSansAccord)).toBeInTheDocument()
    expect(champAdresse()).toHaveValue('')
    expect(caseAccord()).not.toBeChecked()
    expect(caseLogo()).not.toBeChecked()
    expect(appels).toEqual([{ url: URL_REGLAGE, methode: 'GET', corps: null }])
  })

  it('activer sans adresse, puis sans la case de l’accord écrit : refusé à l’écran, aucun appel', async () => {
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.adresseRequise)).toBeInTheDocument()
    await waitFor(() => expect(champAdresse()).toHaveFocus())
    fireEvent.change(champAdresse(), { target: { value: 'Paris' } })
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.adresseInvalide)).toBeInTheDocument()
    // Séparateur de ligne Unicode (collé depuis un document) : refusé comme un saut de ligne, la base le refuserait.
    fireEvent.change(champAdresse(), { target: { value: '1 place Fictive\u2028 75000 Paris' } })
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.adresseInvalide)).toBeInTheDocument()
    fireEvent.change(champAdresse(), { target: { value: ADRESSE } })
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.accordRequis)).toBeInTheDocument()
    expect(ecritures()).toEqual([])
  })

  it('activer : adresse et accord écrit ; l’état complet part, la fenêtre montre ce que le serveur rend', async () => {
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.change(champAdresse(), { target: { value: `  ${ADRESSE} ` } })
    fireEvent.click(caseAccord())
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.activee)).toBeInTheDocument()
    expect(ecritures()).toEqual([{ url: URL_REGLAGE, methode: 'PUT', corps: { active: true, logo: false, adresse: ADRESSE, accordEcrit: true } }])
    expect(screen.getByText('Proposition activée le 7 décembre 2026')).toBeInTheDocument()
    expect(caseAccord()).toBeChecked()
    expect(caseAccord()).toBeDisabled()
    expect(screen.getByRole('button', { name: t.suspendre })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.activer })).not.toBeInTheDocument()
  })

  it('accord du logo : enregistré à part, sans activer', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ reglage: { ...INACTIF, logo: true, logoLe: '2026-12-07T10:00:00+00:00' }, modifie: true })))
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.click(caseLogo())
    fireEvent.click(screen.getByRole('button', { name: t.enregistrer }))
    expect(await screen.findByText(t.enregistre)).toBeInTheDocument()
    expect(ecritures()).toEqual([{ url: URL_REGLAGE, methode: 'PUT', corps: { active: false, logo: true, adresse: '', accordEcrit: false } }])
    expect(screen.getByText('Logo sur la page du constat : accord enregistré le 7 décembre 2026')).toBeInTheDocument()
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
  })

  it('désactiver un cabinet actif ; enregistrer sans changement : aucun appel', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: ACTIF, langue: 'fr' }) : json({ reglage: { ...INACTIF, adresse: ADRESSE }, modifie: true })))
    rendre()
    await screen.findByText('Proposition activée le 7 décembre 2026')
    fireEvent.click(screen.getByRole('button', { name: t.enregistrer }))
    expect(await screen.findByText(t.rien)).toBeInTheDocument()
    expect(ecritures()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: t.suspendre }))
    expect(await screen.findByText(t.suspendue)).toBeInTheDocument()
    expect(ecritures()).toEqual([{ url: URL_REGLAGE, methode: 'PUT', corps: { active: false, logo: false, adresse: ADRESSE, accordEcrit: false } }])
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
  })

  it('cabinet en portugais : la fenêtre prévient que la proposition ne s’affichera pas', async () => {
    simulerFetch(() => json({ reglage: INACTIF, langue: 'pt' }))
    rendre()
    expect(await screen.findByText(t.languePt)).toBeInTheDocument()
  })

  it('migration absente (503 base_absente) : réglage annoncé indisponible, seul « Fermer » reste', async () => {
    simulerFetch(() => json({ error: 'base_absente' }, 503))
    rendre()
    expect(await screen.findByText(t.indisponible)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.activer })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.fermer }))
    expect(onFermer).toHaveBeenCalledTimes(1)
  })

  it('écriture refusée (403) : message à l’écran, la saisie est gardée', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ error: 'interdit' }, 403)))
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.change(champAdresse(), { target: { value: ADRESSE } })
    fireEvent.click(caseAccord())
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.refuse)).toBeInTheDocument()
    expect(champAdresse()).toHaveValue(ADRESSE)
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
  })
})

describe('vue Cabinets : entrée du réglage', () => {
  it('« Constat dégât des eaux » sur la carte du cabinet ouvre sa fenêtre', async () => {
    render(<CabinetsQr cabinets={[cabinet]} erreur={null} coproprietes={[]} onModifie={vi.fn()} onReessayer={vi.fn()} onJournal={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: t.bouton }))
    const fenetre = await screen.findByRole('dialog')
    expect(within(fenetre).getByText('Constat amiable dégât des eaux — Cabinet Exemple')).toBeInTheDocument()
    expect(await within(fenetre).findByText(t.inactive)).toBeInTheDocument()
    expect(appels).toEqual([{ url: URL_REGLAGE, methode: 'GET', corps: null }])
  })
})
