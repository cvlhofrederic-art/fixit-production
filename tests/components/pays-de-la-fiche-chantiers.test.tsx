// tests/components/pays-de-la-fiche-chantiers.test.tsx
//
// Jours fériés, adresses et droit du travail d'une société BTP : le pays du code postal du chantier d'abord, puis celui
// de la FICHE de la société, et la langue de l'écran seulement si la fiche est inconnue (24/12/2026). L'artisan ne change
// pas. Les autres écrans : pays-de-la-fiche-ecrans.test.tsx.
//
// Repère des essais : le mardi 1er décembre 2026 est férié au Portugal, pas en France. Un chantier fini le lundi 30
// novembre est donc en retard ce mardi-là en France, pas au Portugal.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import type { ContextePointage } from '@/lib/btp/pointage-regles'

const etat = vi.hoisted(() => ({
  chantiers: [] as Array<Record<string, unknown>>,
  // Mêmes objets d'un rendu à l'autre, comme l'état des vrais hooks.
  vide: [] as unknown[],
  reglages: { country: 'PT', statut_juridique: 'lda', regime_tva: 'reel_normal' },
  taux: [{ id: 't1', juridiction: 'PT', type_charge: 'irc_seuil_pme', regime: 'all', taux: 10, seuil_min: 0, seuil_max: null, date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'essai', description: null }],
}))
vi.mock('@/lib/hooks/use-btp-data', async (reel) => ({
  ...(await reel<typeof import('@/lib/hooks/use-btp-data')>()),
  useBTPData: ({ table }: { table: string }) => ({
    items: table === 'chantiers' ? etat.chantiers : etat.vide, loading: false, error: null,
    add: async () => null, update: async () => true, remove: async () => true, refresh: async () => {},
  }),
  useBTPSettings: () => ({ settings: etat.reglages, save: async () => true, loading: false }),
}))
vi.mock('@/lib/rentabilite/ref-taux', async (reel) => ({
  ...(await reel<typeof import('@/lib/rentabilite/ref-taux')>()),
  loadRefTaux: async () => etat.taux,
}))
vi.mock('@/lib/btp/geocodage', async (reel) => ({
  ...(await reel<typeof import('@/lib/btp/geocodage')>()),
  geocoderAdresse: vi.fn(async () => ({ latitude: 41.15, longitude: -8.61, precise: true })),
}))
vi.mock('@/lib/btp/agenda-client', async (reel) => ({
  ...(await reel<typeof import('@/lib/btp/agenda-client')>()),
  lireAgenda: async () => ({
    ok: true,
    valeur: {
      disponible: true, ecriture: true, evenements: [], agendas: [{ id: 'a1', nom: 'Agenda', couleur: '#2563EB', membreId: null, position: 0 }],
      chantiers: etat.chantiers.map(c => ({ chantierId: c.id, titre: c.titre, client: null, adresse: null, codePostal: c.codePostal, dateDebut: c.dateDebut, dateFin: c.dateFin, statut: c.statut })),
    },
  }),
}))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'jeton-essai' }))
vi.mock('@/lib/supabase', () => {
  const requete: Record<string, unknown> = {}
  for (const nom of ['select', 'eq', 'is', 'in', 'order', 'or', 'limit', 'not', 'update']) requete[nom] = () => requete
  requete.maybeSingle = async () => ({ data: null, error: null })
  requete.single = requete.maybeSingle
  requete.then = (suite: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(suite)
  return {
    supabase: {
      from: () => requete,
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }),
        getUser: async () => ({ data: { user: { id: 'compte-essai' } } }),
      },
    },
  }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }))

import AgendaBtpSection, { type AgendaBtpSectionProps } from '@/components/dashboard/btp/agenda/AgendaBtpSection'
import { GanttSection } from '@/components/dashboard/btp/GanttSection'
import { MeteoChantierSection } from '@/components/dashboard/btp/MeteoChantierSection'
import { ChantiersBTPV2 } from '@/components/dashboard/ChantiersBTPV2'
import { PointageGeoSection } from '@/components/dashboard/PointageGeoSection'
import RentabiliteChantierSection from '@/components/dashboard/RentabiliteChantierSection'
import { geocoderAdresse } from '@/lib/btp/geocodage'
import type { Country } from '@/lib/config/companyTypes'
import type { Artisan } from '@/lib/types'
import { afficherEcran, FICHES, paysDonneParLaPage, texteEcran, type Langue } from '../helpers/ecrans-pays-de-la-fiche'

type Role = 'pro_societe' | 'artisan'

const OBRA = {
  id: 'c1', titre: 'Obra Essai', client: 'Client Essai', statut: 'En cours', dateDebut: '2026-11-23', dateFin: '2026-11-30',
  adresse: 'Rua Essai 1', ville: 'Essai', codePostal: '', budget: '', avancement: 0, latitude: null, longitude: null,
}
const CODE_POSTAL: Record<Country, string> = { PT: '4050-262', FR: '13008' }

const POINTAGE: ContextePointage = {
  gerant: true, rattachement: 'relie', moi: null, chantiers: [], pointageEnCours: null, pointagesOublies: [], historique: [],
  pointageAutoActive: false, reglageDisponible: true,
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 10) })
  localStorage.clear()
  etat.chantiers = [OBRA]
  vi.mocked(geocoderAdresse).mockClear()
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
    const adresse = String(url)
    const table = /table=(\w+)/.exec(adresse)?.[1]
    let corps: unknown = { devis: [], factures: [], documents: [], daily: { time: [] } }
    if (adresse.includes('/api/btp/pointage')) corps = POINTAGE
    else if (table) {
      corps = { [table]: table === 'chantiers' ? etat.chantiers.map(c => ({ ...c, date_debut: '2026-11-23', date_fin: '2026-12-04', budget: 10000 })) : [] }
    }
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

const rien = () => {}
const compte = (fiche: Artisan) => ({ userId: fiche.id, authUserId: 'compte-essai' })
const agenda = (artisan: Artisan, pays: Country | undefined) => ({
  artisan, pays, bookings: [], pendingBookings: [], getCalendarHours: () => ['08:00', '09:00'],
  availability: [1, 2, 3, 4, 5].map(day_of_week => ({ day_of_week, is_available: true })), isDateAbsent: () => ({ absent: false }),
  deleteAbsence: rien, showAbsenceModal: false, setShowAbsenceModal: rien, newAbsence: { start_date: '', end_date: '', reason: '', label: '' },
  setNewAbsence: rien, createAbsence: rien, updateBookingStatus: rien, openDashMessages: rien, transformBookingToDevis: rien, onNavigate: rien,
}) as unknown as AgendaBtpSectionProps

const ECRANS: Record<string, (fiche: Artisan, orgRole: Role, pays: Country | undefined, isPt: boolean) => ReactElement> = {
  Obras: (fiche, orgRole, pays) => <ChantiersBTPV2 artisan={fiche} orgRole={orgRole} pays={pays} />,
  Gantt: (fiche, orgRole, pays) => <GanttSection {...compte(fiche)} orgRole={orgRole} pays={pays} />,
  Agenda: (fiche, _orgRole, pays) => <AgendaBtpSection {...agenda(fiche, pays)} />,
  Pointage: (fiche, orgRole, pays) => <PointageGeoSection artisan={fiche} orgRole={orgRole} pays={pays} />,
  Météo: (fiche, _orgRole, pays, isPt) => <MeteoChantierSection {...compte(fiche)} isPt={isPt} pays={pays} />,
  Rentabilité: (fiche, orgRole, pays) => <RentabiliteChantierSection artisan={fiche} orgRole={orgRole} savedDocuments={[]} pays={pays} />,
}

async function montrer(nom: keyof typeof ECRANS, fiche: Artisan, orgRole: Role, langue: Langue): Promise<string> {
  await afficherEcran(ECRANS[nom](fiche, orgRole, paysDonneParLaPage(fiche, orgRole, langue), langue === 'pt'), langue)
  return texteEcran()
}

describe.each(['Obras', 'Gantt', 'Agenda'])('%s : calendrier d’un chantier', (nom) => {
  /** Pays suivi par l'écran : le chantier porte le signe du retard en France, pas au Portugal. */
  const pays = async (fiche: Artisan, orgRole: Role, langue: Langue) => ((await montrer(nom, fiche, orgRole, langue)).includes('⚠️') ? 'FR' : 'PT')

  it('sans code postal : fériés du pays de la fiche, quelle que soit la langue', async () => {
    expect(await pays(FICHES.portugaise, 'pro_societe', 'fr')).toBe('PT')
    expect(await pays(FICHES.francaise, 'pro_societe', 'pt')).toBe('FR')
  })

  it('code postal de l’autre pays : il passe avant la fiche', async () => {
    etat.chantiers = [{ ...OBRA, codePostal: CODE_POSTAL.FR }]
    expect(await pays(FICHES.portugaise, 'pro_societe', 'fr')).toBe('FR')
    etat.chantiers = [{ ...OBRA, codePostal: CODE_POSTAL.PT }]
    expect(await pays(FICHES.francaise, 'pro_societe', 'pt')).toBe('PT')
  })

  it('fiche sans langue, ou artisan : la langue de l’écran', async () => {
    expect(await pays(FICHES.sansLangue, 'pro_societe', 'fr')).toBe('FR')
    expect(await pays(FICHES.sansLangue, 'pro_societe', 'pt')).toBe('PT')
    expect(await pays(FICHES.portugaise, 'artisan', 'fr')).toBe('FR')
    expect(await pays(FICHES.francaise, 'artisan', 'pt')).toBe('PT')
  })
})

describe('Rentabilité : impôt et jours de travail du pays de la fiche', () => {
  const voir = async (fiche: Artisan, orgRole: Role, langue: Langue) => {
    await afficherEcran(ECRANS.Rentabilité(fiche, orgRole, paysDonneParLaPage(fiche, orgRole, langue), langue === 'pt'), langue)
    await waitFor(() => expect(texteEcran()).toMatch(/Impôt \(|Imposto \(/))
    return texteEcran()
  }

  it('société portugaise en français : IRC ; société française en portugais : IS', async () => {
    expect(await voir(FICHES.portugaise, 'pro_societe', 'fr')).toContain('Impôt (IRC)')
    expect(await voir(FICHES.francaise, 'pro_societe', 'pt')).toContain('Imposto (IS)')
  })

  it('fiche sans langue, ou artisan : la langue de l’écran', async () => {
    expect(await voir(FICHES.sansLangue, 'pro_societe', 'pt')).toContain('Imposto (IRC)')
    expect(await voir(FICHES.portugaise, 'artisan', 'fr')).toContain('Impôt (IS)')
  })
})

describe('Pointage : obligations avant le pointage automatique', () => {
  const rappel = async (fiche: Artisan, orgRole: Role, langue: Langue) => {
    await montrer('Pointage', fiche, orgRole, langue)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: langue === 'pt' ? /Afetações|Atribuições/ : /Affectations/ })) })
    return texteEcran()
  }

  it('société portugaise en français : droit portugais, en français', async () => {
    const texte = await rappel(FICHES.portugaise, 'pro_societe', 'fr')
    expect(texte).toContain('Le Code du travail portugais (art. 20)')
    expect(texte).toContain('Avant d’activer le pointage automatique')
    expect(texte).not.toContain('Consultez le CSE')
  })

  it('société française en portugais : droit français, en portugais', async () => {
    const texte = await rappel(FICHES.francaise, 'pro_societe', 'pt')
    expect(texte).toContain('Consulte o CSE')
    expect(texte).not.toContain('Código do Trabalho')
  })

  it('fiche sans langue, ou artisan : la langue de l’écran', async () => {
    expect(await rappel(FICHES.portugaise, 'artisan', 'fr')).toContain('Consultez le CSE')
    expect(await rappel(FICHES.francaise, 'artisan', 'pt')).toContain('O Código do Trabalho (art. 20.º)')
    expect(await rappel(FICHES.sansLangue, 'pro_societe', 'fr')).toContain('Consultez le CSE')
    expect(await rappel(FICHES.sansLangue, 'pro_societe', 'pt')).toContain('O Código do Trabalho (art. 20.º)')
  })
})

describe('Météo : recherche de l’adresse d’un chantier', () => {
  it('seuils rappelés sous les prévisions : arrêt obligatoire en France, déconseillé au Portugal', async () => {
    expect(await montrer('Météo', FICHES.portugaise, 'pro_societe', 'fr')).toContain('grue/échafaudage déconseillés')
    expect(await montrer('Météo', FICHES.francaise, 'pro_societe', 'pt')).toContain('paragem da grua e dos andaimes')
    expect(await montrer('Météo', FICHES.portugaise, 'artisan', 'fr')).toContain('arrêt grue/échafaudage')
  })

  const paysCherche = async (fiche: Artisan, orgRole: Role, langue: Langue) => {
    vi.mocked(geocoderAdresse).mockClear()
    localStorage.clear()
    await montrer('Météo', fiche, orgRole, langue)
    await waitFor(() => expect(geocoderAdresse).toHaveBeenCalled())
    return vi.mocked(geocoderAdresse).mock.calls[0][1]
  }

  it('société : code postal d’abord, puis la fiche, puis la langue', async () => {
    expect(await paysCherche(FICHES.portugaise, 'pro_societe', 'fr')).toBe('PT')
    expect(await paysCherche(FICHES.francaise, 'pro_societe', 'pt')).toBe('FR')
    expect(await paysCherche(FICHES.sansLangue, 'pro_societe', 'pt')).toBe('PT')
    etat.chantiers = [{ ...OBRA, codePostal: CODE_POSTAL.FR }]
    expect(await paysCherche(FICHES.portugaise, 'pro_societe', 'fr')).toBe('FR')
  })

  it('artisan : la langue de l’écran, même avec un code postal de l’autre pays', async () => {
    etat.chantiers = [{ ...OBRA, codePostal: CODE_POSTAL.PT }]
    expect(await paysCherche(FICHES.portugaise, 'artisan', 'fr')).toBe('FR')
    etat.chantiers = [{ ...OBRA, codePostal: CODE_POSTAL.FR }]
    expect(await paysCherche(FICHES.francaise, 'artisan', 'pt')).toBe('PT')
  })
})
