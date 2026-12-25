/**
 * Accueil du tableau de bord pro (components/dashboard/HomeSection.tsx) : les rendez-vous du jour sont ceux du jour du
 * poste (23/12/2026). Le jour passait par l'heure UTC : en France, entre minuit et 1 h (2 h l'été), l'écran affichait
 * « Aujourd'hui » avec les rendez-vous de la veille. À l'ouest de Greenwich, une date relue en heure UTC reculait d'un jour,
 * planning de la société BTP compris.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { dansLeFuseau } from '../helpers/fuseau'

const donnees = vi.hoisted(() => ({ aucune: [] as unknown[], chantiers: [] as unknown[] }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table }: { table: string }) => ({ items: table === 'chantiers' ? donnees.chantiers : donnees.aucune }),
}))
vi.mock('@/components/dashboard/btp/seguros/useSegurosAccueil', () => ({ useSegurosAccueil: () => null }))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())

import HomeSection from '@/components/dashboard/HomeSection'

type Proprietes = ComponentProps<typeof HomeSection>

const rendezVous = (id: string, jour: string, prestation: string) => ({
  id, status: 'confirmed', booking_date: jour, booking_time: '09:00', notes: 'Client: M. Exemple', services: { name: prestation },
})
const RENDEZ_VOUS = [
  rendezVous('b1', '2027-07-14', 'Peinture de la veille'),
  rendezVous('b2', '2027-07-15', 'Dépannage du jour'),
  rendezVous('b3', '2027-07-16', 'Pose du lendemain'),
]

const afficher = (orgRole: Proprietes['orgRole'], donneesEcran: Partial<Proprietes> = {}) => render(
  <HomeSection {...({
    artisan: { id: 'art-1', user_id: 'usr-1', company_name: 'Entreprise Exemple' }, orgRole, bookings: RENDEZ_VOUS, services: [],
    pendingBookings: [], completedBookings: [], totalRevenue: 0, firstName: 'Essai', navigateTo: vi.fn(), setActivePage: vi.fn(),
    setShowNewRdv: vi.fn(), setShowDevisForm: vi.fn(), setShowFactureForm: vi.fn(), openDevisForm: vi.fn(), openFactureForm: vi.fn(),
    setSidebarOpen: vi.fn(), openNewMotif: vi.fn(), ...donneesEcran,
  } as unknown as Proprietes)} />,
).container
const accueil = (...ecran: Parameters<typeof afficher>) => afficher(...ecran).textContent ?? ''
/** Moment écrit au bout de l'alerte de chaque facture (« Aujourd'hui », « Hier »…), deux au plus. */
const momentsDesAlertes = (...factures: Array<{ docDate?: string; savedAt?: string }>) => {
  const documentsEnregistres = factures.map((facture, i) => ({ id: `f${i}`, docType: 'facture', docNumber: `F-${i}`, status: 'envoye', clientName: 'M. Exemple', lines: [], ...facture }))
  const ecran = afficher('pro_conciergerie', { documentsEnregistres } as unknown as Partial<Proprietes>)
  return [...ecran.querySelectorAll('.v22-alert')].map((alerte) => /(?:Aujourd'hui|Hier|il y a \d+j|\d\d\/\d\d)$/.exec(alerte.textContent ?? '')?.[0])
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('rendez-vous du jour sur l’accueil, en France à 1 h 30 l’été', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-07-14T23:30:00Z') })
  })

  // Deux mises en page lisent la même liste : celle de l'artisan et celle des autres comptes pros (conciergerie, gestionnaire).
  for (const role of ['artisan', 'pro_conciergerie'] as const) {
    it(`${role} : ceux du 15, ni la veille ni le lendemain`, () => {
      const ecran = accueil(role)
      expect(ecran).toContain('Dépannage du jour')
      expect(ecran).not.toContain('Peinture de la veille')
      expect(ecran).not.toContain('Pose du lendemain')
    })
  }

  it('société BTP : planning des sept jours, à partir du 15', () => {
    const ecran = accueil('pro_societe')
    expect(ecran).toContain('Dépannage du jour')
    expect(ecran).toContain('Pose du lendemain')
    expect(ecran).not.toContain('Peinture de la veille')
  })

  it('alertes de la conciergerie : une facture du 15 est d’« Aujourd’hui », une du 14 d’« Hier »', () => {
    expect(momentsDesAlertes({ docDate: '2027-07-15' }, { docDate: '2027-07-14' })).toEqual(["Aujourd'hui", 'Hier'])
  })

  it('alertes : enregistrée la veille à 22 h, une facture sans date est d’« Hier »', () => {
    expect(momentsDesAlertes({ savedAt: '2027-07-14T20:00:00Z' })).toEqual(['Hier'])
  })
})

describe('planning de l’accueil aux Açores l’hiver, une heure de retard sur l’heure UTC, le mercredi 23 décembre 2026', () => {
  dansLeFuseau('Atlantic/Azores')
  const bookings = [rendezVous('b1', '2026-12-22', 'Peinture de la veille'), rendezVous('b2', '2026-12-23', 'Dépannage du jour'), rendezVous('b3', '2026-12-24', 'Pose du lendemain')] as unknown as Proprietes['bookings']
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') })
    donnees.chantiers = [{ id: 'c1', titre: 'Villa Exemple', client: 'Mme Exemple', statut: 'En cours', budget: '', dateDebut: '2026-12-23', dateFin: '2026-12-29', equipe: 'A' }]
  })
  afterEach(() => { donnees.chantiers = [] })

  it('société BTP : rendez-vous et chantiers au bon jour de la semaine', () => {
    const ecran = accueil('pro_societe', { bookings })
    expect(ecran).toContain('MerDépannage du jour')
    expect(ecran).toContain('JeuPose du lendemain')
    expect(ecran).not.toContain('Peinture de la veille')
    expect(ecran).toContain('MerDémarrage — Villa Exemple')
    expect(ecran).toContain('MarLivraison — Villa Exemple')
    expect(ecran).toContain('29 déc.')
  })

  it('artisan : le rendez-vous du jour porte le bon jour de la semaine', () => {
    expect(accueil('artisan', { bookings })).toContain('mer.Dépannage du jour')
  })

  it('alertes : une facture du jour est d’« Aujourd’hui »', () => {
    expect(momentsDesAlertes({ docDate: '2026-12-23' }, { docDate: '2026-12-22' })).toEqual(["Aujourd'hui", 'Hier'])
  })
})
