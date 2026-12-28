/**
 * Accès à la succursale Administrateur Judiciaire (middleware) : réservée aux comptes syndic et au super_admin.
 * Le client Supabase est simulé : on ne teste que la décision de routage et l'en-tête X-Robots-Tag des redirections
 * (OpenNext n'ajoute pas les headers() de next.config.ts aux réponses 3xx du middleware).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

let utilisateurCourant: { app_metadata: { role?: string } } | null = null

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: utilisateurCourant } }) },
  }),
}))

const { middleware } = await import('@/middleware')

async function visiter(chemin: string) {
  const reponse = await middleware(new NextRequest(`https://vitfix.io${chemin}`))
  const location = reponse.headers.get('location')
  // Le site est en trailingSlash : on compare les chemins sans la barre finale.
  return {
    statut: reponse.status,
    vers: location ? new URL(location).pathname.replace(/(.)\/$/, '$1') : null,
    robots: reponse.headers.get('x-robots-tag'),
    cache: reponse.headers.get('cache-control'),
  }
}

const connecte = (role?: string) => {
  utilisateurCourant = { app_metadata: { role } }
}

describe('accès à /administrateur-judiciaire', () => {
  beforeEach(() => {
    utilisateurCourant = null
  })

  it('redirige un visiteur non connecté vers la connexion syndic', async () => {
    expect(await visiter('/fr/administrateur-judiciaire/')).toMatchObject({ vers: '/fr/syndic/login' })
  })

  // Module en France seulement (décision du 28/11/2026) : même adresse que le layout du module, /fr/syndic/login/.
  it.each(['fr', 'pt', 'en', 'es', 'nl'])('sans session, /%s/ : connexion syndic en français, requête non reprise', async (langue) => {
    for (const page of ['', 'dossiers/', '?vue=1']) {
      const reponse = await middleware(new NextRequest(`https://vitfix.io/${langue}/administrateur-judiciaire/${page}`))
      expect(reponse.status).toBe(307)
      expect(reponse.headers.get('location')).toBe('https://vitfix.io/fr/syndic/login/')
    }
  })

  // Adresse sans langue : EN, ES et NL passent par /pt/, comme les autres pages communes (règle de main du 26/12/2026).
  it.each([['fr', 'fr'], ['pt', 'pt'], ['en', 'pt'], ['es', 'pt'], ['nl', 'pt']])('sans session ni langue dans l’URL (navigateur en « %s ») : langue ajoutée, puis connexion syndic en français', async (langue, prefixe) => {
    const reponse = await middleware(new NextRequest('https://vitfix.io/administrateur-judiciaire/', { headers: { 'accept-language': langue } }))
    const etape = new URL(reponse.headers.get('location') ?? '').pathname
    expect(etape).toBe(`/${prefixe}/administrateur-judiciaire/`)
    expect(await visiter(etape)).toMatchObject({ statut: 307, vers: '/fr/syndic/login' })
  })

  it.each([['fr', 'fr'], ['pt', 'pt'], ['en', 'pt'], ['es', 'pt'], ['nl', 'pt']])(
    'inchangé depuis /%s/ : autre rôle → /%s/auth/login, tableau de bord Syndic sans session → connexion syndic de la même langue',
    async (langue, cible) => {
      expect(await visiter(`/${langue}/syndic/dashboard/`)).toMatchObject({ statut: 307, vers: `/${cible}/syndic/login` })
      connecte('artisan')
      expect(await visiter(`/${langue}/administrateur-judiciaire/`)).toMatchObject({ statut: 307, vers: `/${cible}/auth/login` })
    },
  )

  it.each(['syndic', 'syndic_gestionnaire', 'syndic_admin'])('laisse passer un compte %s', async (role) => {
    connecte(role)
    expect(await visiter('/fr/administrateur-judiciaire/')).toMatchObject({ statut: 200, vers: null })
  })

  it('laisse passer le super_admin', async () => {
    connecte('super_admin')
    expect(await visiter('/fr/administrateur-judiciaire/')).toMatchObject({ statut: 200, vers: null })
  })

  it.each(['artisan', 'pro_societe', 'coproprio', 'locataire', undefined])(
    'renvoie un compte %s vers /auth/login (qui le redirige vers son espace)',
    async (role) => {
      connecte(role)
      expect(await visiter('/fr/administrateur-judiciaire/')).toMatchObject({ vers: '/fr/auth/login' })
    },
  )

  it('ajoute d’abord la langue quand l’URL n’en a pas', async () => {
    const { statut, vers } = await visiter('/administrateur-judiciaire/')
    expect(statut).toBe(302)
    expect(vers).toMatch(/^\/(fr|pt|en|nl|es)\/administrateur-judiciaire$/)
  })

  it('ne change rien aux routes voisines (/syndic/v54-fr reste publique)', async () => {
    expect(await visiter('/fr/syndic/v54-fr/')).toMatchObject({ statut: 200, vers: null })
  })
})

describe('X-Robots-Tag sur les redirections de la succursale', () => {
  const NOINDEX = 'noindex, nofollow, noarchive'

  beforeEach(() => {
    utilisateurCourant = null
  })

  it('redirection de langue (302) d’une URL sans langue', async () => {
    expect(await visiter('/administrateur-judiciaire/')).toMatchObject({ statut: 302, robots: NOINDEX })
  })

  it.each(['/fr/administrateur-judiciaire/', '/pt/administrateur-judiciaire/', '/en/administrateur-judiciaire/', '/fr/administrateur-judiciaire/dossiers/'])(
    'redirection vers la connexion syndic (307) d’un visiteur non connecté : %s',
    async (chemin) => {
      expect(await visiter(chemin)).toMatchObject({ statut: 307, robots: NOINDEX })
    },
  )

  it('redirection vers /auth/login (307) d’un compte non syndic', async () => {
    connecte('artisan')
    expect(await visiter('/fr/administrateur-judiciaire/')).toMatchObject({ statut: 307, vers: '/fr/auth/login', robots: NOINDEX })
  })

  it('ne marque pas les redirections des autres espaces', async () => {
    expect(await visiter('/fr/pro/dashboard/')).toMatchObject({ statut: 307, vers: '/fr/auth/login', robots: null })
    expect(await visiter('/fr/syndic/dashboard/')).toMatchObject({ statut: 307, vers: '/fr/syndic/login', robots: null })
    expect(await visiter('/pro/dashboard/')).toMatchObject({ statut: 302, robots: null })
  })
})

describe('bouton retour après « Déconnexion »', () => {
  it('la page du module n’est gardée par aucun cache : « retour » la redemande, et sans session elle renvoie à la connexion', async () => {
    connecte('syndic')
    expect((await visiter('/fr/administrateur-judiciaire/')).cache).toContain('no-store')
    utilisateurCourant = null
    expect(await visiter('/fr/administrateur-judiciaire/')).toMatchObject({ statut: 307, vers: '/fr/syndic/login' })
  })
})
