// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { EXTENSIONS_HORS_MIDDLEWARE } from '@/lib/securite/csp'
import { CHEMIN_MODELE_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/modele'

// Modèle du constat amiable dégât des eaux, fichier statique de public/modeles/ (correction du 08/12/2026) :
//   - le middleware ne le traite pas : sinon, sous « next dev » et « next start », la requête recevait un 302 de langue
//     vers /fr/modeles/…, qui répond 404 (en production, les assets Cloudflare passent avant le Worker) ;
//   - seul le dossier /modeles/ est exclu, pas l'extension .pdf : la liste des extensions reste celle de
//     lib/securite/csp.ts (garde : tests/securite/csp-politique-unique.test.ts, qui vérifie aussi la politique de
//     sécurité des réponses de ce dossier) ;
//   - le fichier n'est pas indexé (public/_headers pour les assets Cloudflare, next.config.ts ailleurs).

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}))

const { config } = await import('@/middleware')
// path-to-regexp embarqué par Next (sans déclaration de types), celui qui compile le matcher du middleware.
const { pathToRegexp } = createRequire(import.meta.url)('next/dist/compiled/path-to-regexp') as { pathToRegexp: (motif: string) => RegExp }
const [motif] = config.matcher as string[]
const traite = (chemin: string): boolean => pathToRegexp(motif).test(chemin)

describe('modèle du constat : fichier statique hors du middleware', () => {
  it('le fichier est là où l’outil le demande', () => {
    expect(readFileSync(join(process.cwd(), 'public', CHEMIN_MODELE_CONSTAT_DDE)).subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(CHEMIN_MODELE_CONSTAT_DDE.startsWith('/modeles/')).toBe(true)
  })

  it('le middleware ne traite pas /modeles/… ; il traite toujours le reste', () => {
    expect(traite(CHEMIN_MODELE_CONSTAT_DDE)).toBe(false)
    expect(traite('/modeles/autre-fichier.pdf')).toBe(false)
    // Rien d'autre ne sort du middleware : ni les autres PDF, ni les pages dont le nom commence pareil.
    for (const chemin of ['/fr/modeles/constat-amiable-degat-des-eaux.pdf', '/documents/fichier.pdf', '/modeles-de-lettres/', '/modeles', '/fr/', '/api/health/']) {
      expect(traite(chemin), chemin).toBe(true)
    }
  })

  it('la liste des extensions exclues reste celle de lib/securite/csp.ts : « pdf » n’y entre pas', () => {
    expect(motif).toContain(`.*\\.(?:${EXTENSIONS_HORS_MIDDLEWARE})$`)
    expect(EXTENSIONS_HORS_MIDDLEWARE.split('|')).not.toContain('pdf')
  })

  it('public/_headers : /modeles/* n’est pas indexé', () => {
    const regles = readFileSync(join(process.cwd(), 'public/_headers'), 'utf8').split(/\r?\n/)
    const debut = regles.indexOf('/modeles/*')
    expect(debut).toBeGreaterThan(-1)
    expect(regles[debut + 1]).toBe('  X-Robots-Tag: noindex')
  })
})
