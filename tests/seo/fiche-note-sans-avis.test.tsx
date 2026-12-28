/**
 * Fiche publique d'un professionnel sans aucun avis (app/fr/artisan/[id]/page.tsx, servie aussi par /pt/profissional/ et
 * /pt/empresa/), 26/12/2026 : une note absente s'affichait « 5.0 », avec cinq étoiles pleines et la barre des 5 étoiles
 * remplie, juste au-dessus de « Pas encore d'avis ». Plus de note, d'étoile ni de barre : ce texte seul, à chaque étape.
 * Une fiche notée garde son affichage ; si aucun de ses avis n'est lu, la barre des 5 étoiles ne se remplit plus toute seule.
 * Client Supabase et routes /api simulés, données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import ArtisanProfilePage from '@/app/fr/artisan/[id]/page'

const etat = vi.hoisted(() => {
  const id = 'c0a8e2f4-1b3d-4c5e-8f70-9a1b2c3d4e5f'
  return {
    locale: 'fr' as 'fr' | 'pt',
    fiche: { id, slug: 'atelier-exemple', company_name: 'Atelier Exemple', legal_form: 'EI', categories: ['Peinture'], verified: true },
    note: {} as { rating_avg?: number | null; rating_count?: number | null },
    prestation: { id: 's1', artisan_id: id, name: 'Peinture de façade', description: '', price_ht: 80, price_ttc: 80, duration_minutes: 60, active: true },
    avis: [] as object[],
  }
})

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ slug: etat.fiche.slug }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => (etat.locale === 'pt' ? '/pt/profissional/atelier-exemple/' : '/fr/artisan/atelier-exemple/'),
}))
vi.mock('@/lib/i18n/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/i18n/context')>()),
  useLocale: () => etat.locale,
}))
vi.mock('@/lib/supabase', () => {
  const requete = (table: string) => {
    const chaine = {
      select: () => chaine,
      eq: () => chaine,
      in: () => chaine,
      single: async () => ({ data: { ...etat.fiche, ...etat.note }, error: null }),
      then: (suite: (reponse: unknown) => unknown) =>
        Promise.resolve({ data: table === 'services' ? [etat.prestation] : [], error: null }).then(suite),
    }
    return chaine
  }
  return { supabase: { from: requete, auth: { getSession: async () => ({ data: { session: null } }) } } }
})

const TEXTES = {
  fr: {
    titre: 'Avis clients', vide: "Pas encore d'avis", avis: 'avis',
    rdv: 'Prendre RDV 📅', ouiRdv: '✅ Oui, je prends rendez-vous', retourMotif: 'Retour au choix du motif',
  },
  pt: {
    titre: 'Avaliações', vide: 'Ainda sem avaliações', avis: 'avaliações',
    rdv: 'Marcar 📅', ouiRdv: '✅ Sim, quero marcar', retourMotif: 'Voltar à escolha do motivo',
  },
}
const avisClient = (id: string, rating: number) => ({ id, rating, client_name: 'Cliente', comment: 'Bien', created_at: '2026-11-03T10:00:00Z' })

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true,
    json: async () => (url.startsWith('/api/reviews') ? { reviews: etat.avis } : { data: [], favorites: [] }),
  })))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const texte = () => document.body.textContent ?? ''
const etoiles = () => document.querySelectorAll('.lucide-star').length

/** Section des avis, affichée une fois leur lecture terminée, et longueur de ses barres de répartition (de 5 à 1 étoile). */
const section = () => screen.getByRole('heading', { level: 2, name: TEXTES[etat.locale].titre }).parentElement!
const barres = () => Array.from(section().querySelectorAll<HTMLElement>('[style]'), (element) => element.style.width).filter(Boolean)

async function ouvrirFiche(locale: 'fr' | 'pt', note: typeof etat.note, avis: object[] = []) {
  Object.assign(etat, { locale, note, avis })
  render(<ArtisanProfilePage />)
  await screen.findByRole('heading', { level: 2, name: TEXTES[locale].titre }, { timeout: 5000 })
}
/** Une prestation choisie, l'étape du calendrier : la fiche y tient dans une colonne de rappel. */
function allerAuCalendrier() {
  const l = TEXTES[etat.locale]
  fireEvent.click(screen.getByRole('heading', { name: etat.prestation.name }))
  fireEvent.click(screen.getByText(l.rdv))
  fireEvent.click(screen.getByText(l.ouiRdv))
}
/** Du calendrier au choix du motif : la fiche y tient dans une carte de rappel. */
const revenirAuMotif = () => fireEvent.click(screen.getByText(TEXTES[etat.locale].retourMotif))

describe.each(['fr', 'pt'] as const)('note de la fiche publique sous la locale %s', (locale) => {
  const l = TEXTES[locale]

  it.each([
    ['valeurs par défaut de la base', { rating_avg: 0, rating_count: 0 }],
    ['valeurs absentes', { rating_avg: null, rating_count: null }],
    ['une note sans aucun avis', { rating_avg: 4.9, rating_count: 0 }],
    ['un nombre d’avis sans note', { rating_avg: null, rating_count: 3 }],
  ])('sans avis (%s) : ni note, ni étoile, ni barre, à aucune étape', async (_cas, note) => {
    const sansNote = (etape: string, textesVides: number) => {
      expect(etoiles(), etape).toBe(0)
      expect(texte(), etape).not.toMatch(/⭐|★|[0-5]\.\d/)
      expect(screen.getAllByText(l.vide), etape).toHaveLength(textesVides)
    }

    await ouvrirFiche(locale, note)
    sansNote('fiche : en-tête et section des avis', 2)
    expect(barres()).toEqual([])

    allerAuCalendrier()
    sansNote('calendrier', 1)

    revenirAuMotif()
    sansNote('choix du motif', 1)
  })

  it('avec des avis : note, étoiles, répartition et nombre d’avis, comme avant', async () => {
    await ouvrirFiche(locale, { rating_avg: 4.8, rating_count: 12 }, [avisClient('a1', 5), avisClient('a2', 5), avisClient('a3', 5), avisClient('a4', 4)])
    expect(screen.getAllByText('4.8')).toHaveLength(2)
    expect(texte()).toContain(`4.8(12 ${l.avis})`)
    expect(section()).toHaveTextContent(`4.812 ${l.avis}`)
    expect(barres()).toEqual(['75%', '25%', '0%', '0%', '0%'])
    // En-tête 1, note 5, une par barre 5, cinq par avis lu.
    expect(etoiles()).toBe(31)
    expect(screen.queryByText(l.vide)).toBeNull()

    allerAuCalendrier()
    expect(texte()).toContain('4.8(12)')
    expect(etoiles()).toBe(1)

    revenirAuMotif()
    expect(screen.getByText('4.8')).toBeInTheDocument()
    expect(etoiles()).toBe(1)
    expect(screen.queryByText(l.vide)).toBeNull()
  })

  it('un nombre d’avis enregistré, mais aucun avis lu : aucune barre remplie', async () => {
    await ouvrirFiche(locale, { rating_avg: 4.8, rating_count: 12 })
    expect(section()).toHaveTextContent(`4.812 ${l.avis}`)
    expect(barres()).toEqual(['0%', '0%', '0%', '0%', '0%'])
  })
})
