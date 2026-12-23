/**
 * Dates proposées ou posées par les écrans du tableau de bord pro : le jour du poste (23/12/2026). Elles passaient par
 * l'heure UTC : en France, entre minuit et 1 h (2 h l'été), une dépense, un rapport, un agrément ou une retenue libérée
 * partaient datés de la veille. Le balayage du code, à la fin, couvre aussi les écrans qui ne sont pas montés ici.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Artisan } from '@/lib/types'
import { dansLeFuseau } from '../helpers/fuseau'

const btp = vi.hoisted(() => ({ lignes: {} as Record<string, unknown[]>, aucune: [] as unknown[], update: vi.fn(async () => true) }))
vi.mock('@/lib/hooks/use-btp-data', async (original) => ({
  ...(await original<typeof import('@/lib/hooks/use-btp-data')>()),
  useBTPData: ({ table }: { table: string }) => ({ items: btp.lignes[table] ?? btp.aucune, loading: false, add: vi.fn(), update: btp.update }),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } },
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (cle: string) => cle }) }))
vi.mock('@/components/common/RobotAvatars', () => ({ LeaAvatar: () => null }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/rapport-pdf', () => ({ generateRapportPDF: vi.fn() }))
vi.mock('@/components/dashboard/rapports/RapportPDFPreview', () => ({ default: () => null }))

import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'
import RapportsSection from '@/components/dashboard/RapportsSection'
import { CheckinOutSection, RevPARSection } from '@/components/dashboard/ConciergerieSections'
import { RetenuesGarantieSection } from '@/components/dashboard/btp/RetenuesGarantieSection'
import { SousTraitanceDC4Section } from '@/components/dashboard/btp/SousTraitanceDC4Section'
import { mapToSupabase } from '@/lib/hooks/use-btp-data'

const artisan = { id: 'fiche-exemple', user_id: 'compte-exemple', company_name: 'Entreprise Exemple' } as unknown as Artisan
const champDate = (conteneur: HTMLElement) => conteneur.querySelector<HTMLInputElement>('input[type="date"]')?.value

describe('dates proposées, en France le 1er janvier à 0 h 30', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => {
    localStorage.clear()
    btp.lignes = {}
    btp.update.mockClear()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') })
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('artisan, comptabilité : la dépense est datée du jour, et la suivante aussi', () => {
    const { container } = render(<ComptabiliteSection bookings={[]} artisan={artisan} services={[]} orgRole="artisan" />)
    fireEvent.click(screen.getByRole('button', { name: 'Dépenses' }))
    fireEvent.click(screen.getAllByRole('button', { name: /Ajouter une charge/ })[0])
    expect(champDate(container)).toBe('2027-01-01')

    fireEvent.change(screen.getByPlaceholderText('Ex: Achat vis et boulons'), { target: { value: 'Vis' } })
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(JSON.parse(localStorage.getItem('fixit_expenses_fiche-exemple') ?? '[]')).toMatchObject([{ label: 'Vis', date: '2027-01-01' }])

    fireEvent.click(screen.getAllByRole('button', { name: /Ajouter une charge/ })[0])
    expect(champDate(container)).toBe('2027-01-01')
  })

  it.each(['artisan', 'pro_societe'])('%s : un nouveau rapport d’intervention est daté du jour', (role) => {
    const { container } = render(<RapportsSection artisan={artisan} bookings={[]} services={[]} orgRole={role} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Nouveau rapport' }))
    expect(champDate(container)).toBe('2027-01-01')
  })

  it('société BTP : retenue libérée et sous-traitant agréé à la date du jour', () => {
    btp.lignes = {
      retenues: [{ id: 'r1', chantier: 'Villa Exemple', client: 'Client', montantMarche: 1000, tauxRetenue: 5, montantRetenu: 50, dateFinTravaux: '2026-01-15', statut: 'mainlevée_demandée', caution: false }],
      dc4: [{ id: 's1', entreprise: 'Sous-traitant Exemple', siret: '', responsable: '', chantier: 'Villa Exemple', lot: '', montantMarche: 1000, tauxTVA: 20, statut: 'en_attente', dc4Genere: false }],
    }
    render(<RetenuesGarantieSection userId="fiche-exemple" orgRole="pro_societe" />)
    fireEvent.click(screen.getByRole('button', { name: 'proDash.btp.retenues.liberer' }))
    expect(btp.update).toHaveBeenLastCalledWith('r1', { statut: 'libérée', dateLiberation: '2027-01-01' })
    cleanup()

    render(<SousTraitanceDC4Section userId="fiche-exemple" orgRole="pro_societe" />)
    fireEvent.click(screen.getByRole('button', { name: 'Agréer' }))
    expect(btp.update).toHaveBeenLastCalledWith('s1', { statut: 'agréé', dateAgrement: '2027-01-01' })
  })

  it('société BTP : une ligne enregistrée sans date prend celle du jour, une date saisie est gardée', () => {
    for (const table of ['pointages', 'depenses', 'situations', 'rapports'] as const) {
      expect(mapToSupabase(table, {}), table).toMatchObject({ date: '2027-01-01' })
      expect(mapToSupabase(table, { date: '2026-12-31' }), table).toMatchObject({ date: '2026-12-31' })
    }
  })

  it('conciergerie : arrivées du jour et chiffres du mois en cours', () => {
    const passage = (id: string, client: string, date: string) => ({ id, type: 'checkin', logement: 'Studio', client, date, heure: '15:00', statut: 'planifié', codeAcces: '', notes: '', etat: [] })
    localStorage.setItem('checkinout_compte-exemple', JSON.stringify([passage('p1', 'Voyageur du 31', '2026-12-31'), passage('p2', 'Voyageur du 1er', '2027-01-01')]))
    render(<CheckinOutSection userId="compte-exemple" />)
    expect(screen.getByText(/Voyageur du 1er/)).toBeTruthy()
    expect(screen.queryByText(/Voyageur du 31/)).toBeNull()
    cleanup()

    const { container } = render(<RevPARSection userId="compte-exemple" />)
    expect(container.querySelector<HTMLInputElement>('input[type="month"]')?.value).toBe('2027-01')
  })
})

describe('écrans du pro : aucune date « AAAA-MM-JJ » tirée de l’heure UTC', () => {
  const CIBLES = [
    'app/(commun)/pro', 'components/chat', 'components/dashboard', 'components/pro-mobile', 'components/stats', 'hooks', 'lib/hooks',
    'components/DevisFactureForm.tsx', 'components/DevisFactureFormBTP.tsx',
  ]
  const DATE_UTC = /toISOString\(\)\s*\.(?:split\(['"]T['"]\)|(?:slice|substring|substr)\(0, ?(?:7|10)\))/g

  it('cleDate (lib/agenda/dates.ts) à la place de toISOString', () => {
    const fichiers = CIBLES.flatMap((cible) => {
      const chemin = join(process.cwd(), cible)
      if (statSync(chemin).isFile()) return [cible]
      return readdirSync(chemin, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f)).map(f => `${cible}/${f.replaceAll('\\', '/')}`)
    })
    expect(fichiers.length).toBeGreaterThan(150)
    const trouves = fichiers.flatMap(f => (readFileSync(join(process.cwd(), f), 'utf8').match(DATE_UTC) ?? []).map(() => f))
    // Seule exception : l'échéance d'une facture émise avant le rendu complet, comparée à l'ancien calcul pour rester telle quelle.
    expect(trouves).toEqual(['components/DevisFactureForm.tsx'])
  })
})
