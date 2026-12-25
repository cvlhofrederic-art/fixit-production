/**
 * Recherche publique (app/fr/recherche/page.tsx) : lieu et texte d'une fiche sans ville, lus dans sa présentation.
 *
 * Les prestations choisies jour par jour sont rangées à la fin de la présentation (`<!--DS:{…}-->`). Défaut corrigé le
 * 23/12/2026 : elles s'affichaient à la suite du lieu, sur la carte, et leurs identifiants comptaient comme du texte :
 * chercher « 13 » trouvait un professionnel de Lille. Page réelle, base simulée, données fictives.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const etat = vi.hoisted(() => ({ recherche: '', fiches: [] as Array<Record<string, unknown>> }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(etat.recherche),
  usePathname: () => '/fr/recherche/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}))

// Chaque requête, quels que soient ses filtres, rend les fiches (profiles_artisan) ou rien (catalogue, horaires…).
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const requete: unknown = new Proxy({}, {
        get: (_cible, methode) => (methode === 'then'
          ? (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
            Promise.resolve({ data: table === 'profiles_artisan' ? etat.fiches : [], error: null }).then(ok, ko)
          : () => requete),
      })
      return requete
    },
  },
}))

const { default: RecherchePage } = await import('@/app/fr/recherche/page')

const REGLAGE = '<!--DS:{"1":["13aa13aa-0000-4000-8000-000000000013"]}-->'
const fiche = (id: string, company_name: string, bio: string) => ({
  id, company_name, bio, user_id: `compte-${id}`, company_city: null, categories: ['plomberie'], services: [],
  intervention_zones: null, rating_avg: 0, rating_count: 0, verified: true, active: true, language: 'fr',
})

beforeEach(() => {
  etat.recherche = ''
  etat.fiches = [
    fiche('1', 'Plomberie Modèle', `Plombier basé à Lille ${REGLAGE}`),
    fiche('2', 'Plomberie Témoin', `Plombier basé à Marseille (13001) ${REGLAGE}`),
  ]
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ features: [] })))
})

afterEach(() => { vi.unstubAllGlobals() })

it('la carte montre le lieu seul, jamais le réglage des prestations par jour', async () => {
  const { container } = render(<RecherchePage />)

  expect(await screen.findByText('Lille')).toBeInTheDocument()
  expect(screen.getByText('Marseille, 13001')).toBeInTheDocument()
  expect(container.textContent).not.toContain('DS:')
})

// Relevé du 23/12/2026 : une seule présentation de ce genre figeait la page plus de huit secondes, pour tout visiteur.
it('longue suite d’espaces après « basé à » : la page s’affiche sans attendre', async () => {
  etat.fiches.push(fiche('3', 'Plomberie Espacée', `Plombier basé à ${' '.repeat(2_000)}(Exempleville)`))
  const debut = performance.now()
  render(<RecherchePage />)

  expect(await screen.findByText('Plomberie Espacée')).toBeInTheDocument()
  expect(performance.now() - debut).toBeLessThan(3_000)
})

it('« 13 » ne trouve pas un professionnel de Lille par les identifiants de ce réglage', async () => {
  etat.recherche = 'loc=13'
  render(<RecherchePage />)

  expect(await screen.findByText('Plomberie Témoin')).toBeInTheDocument()
  expect(screen.queryByText('Plomberie Modèle')).toBeNull()
})
