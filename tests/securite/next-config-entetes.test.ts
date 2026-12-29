/**
 * En-têtes que Next et OpenNext posent d'eux-mêmes, hors headers() de next.config.ts : « x-powered-by: Next.js »
 * (pages HTML, next/dist/server/send-payload.js) et « x-opennext: 1 » (@opennextjs/aws core/routing/util.js) dépendent
 * tous deux de poweredByHeader. On vérifie la configuration réellement exportée, après withSentryConfig.
 * Espaces privés (succursale AJ, espace Vitfix Signal) : X-Robots-Tag sur leurs pages rendues.
 */
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import configurationNext from '@/next.config'
import { SOURCE_IDENTIFIANT_CABINET_QR } from '@/lib/vitfixsignal/chemin-cabinet'

describe('next.config.ts : en-têtes du framework', () => {
  it('désactive poweredByHeader, y compris après withSentryConfig', () => {
    expect(configurationNext.poweredByHeader).toBe(false)
  })
})

type RegleEntetes = { source: string; headers: Array<{ key: string; value: string }> }

describe('next.config.ts : espaces jamais indexables', () => {
  const robotsDe = async (source: string): Promise<string | undefined> => {
    const regles: RegleEntetes[] = (await configurationNext.headers?.()) ?? []
    return regles.find((regle) => regle.source === source)?.headers.find((entete) => entete.key === 'X-Robots-Tag')?.value
  }

  it.each(['/:locale(fr|pt)/vitfixsignal/:path*', '/vitfixsignal/:path*'])('espace Vitfix Signal (%s) : noindex', async (source) => {
    expect(await robotsDe(source)).toBe('noindex, nofollow, noarchive')
  })

  it.each(['/:locale(fr|pt)/administrateur-judiciaire/:path*', '/administrateur-judiciaire/:path*'])('succursale AJ (%s) : inchangée', async (source) => {
    expect(await robotsDe(source)).toBe('noindex, nofollow, noarchive')
  })

  // Chemin public d'un cabinet client (vitfix.io/<identifiant>/…) et ses pages internes : le jeton est l'adresse du
  // formulaire, jamais indexée (le middleware pose aussi l'en-tête, OpenNext n'ajoutant pas headers() à ses réponses).
  it.each([
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/signalement/:path*`,
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/confirmation-adresse/:path*`,
    // Ouverture de l'accès d'un gestionnaire (PR 2, lot 3).
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/invitation/:path*`,
    // Espace du cabinet (PR 2, lot 4) : connexion professionnelle et suivi du gestionnaire.
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/connexion/:path*`,
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/suivi/:path*`,
    // Désinscription des messages de diffusion (PR 3, lot 6) : page publique, jamais indexée.
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/desinscription/:path*`,
    `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat/:path*`,
    '/cabinet/:path*',
  ])('chemin public d’un cabinet (%s) : noindex', async (source) => {
    expect(await robotsDe(source)).toBe('noindex, nofollow, noarchive')
  })
})

// Constat Signal'Eau (plan du 09/12/2026, tâche 14 ; audit de sécurité du lot 1, I-3) : la page de la personne invitée
// (/<identifiant>/constat/#<jeton>) n'est gardée par aucun cache et n'envoie aucun en-tête Referer. En-têtes rejoués comme
// OpenNext les pose (getNextConfigHeaders : règles prises dans l'ordre, la dernière l'emporte pour une même clé), avec la
// regex du routes-manifest construite comme au build par Next.
describe('next.config.ts : page de la partie invitée du constat', () => {
  type Phase = 'header'
  const { buildCustomRoute } = createRequire(import.meta.url)('next/dist/lib/build-custom-route') as {
    buildCustomRoute: (phase: Phase, regle: RegleEntetes) => { regex: string }
  }
  const entetesDe = async (chemin: string): Promise<Record<string, string>> => {
    const regles: RegleEntetes[] = (await configurationNext.headers?.()) ?? []
    const entetes: Record<string, string> = {}
    for (const regle of regles) {
      if (!new RegExp(buildCustomRoute('header', regle).regex).test(chemin)) continue
      for (const { key, value } of regle.headers) entetes[key] = value
    }
    return entetes
  }

  it.each(['/cabinet-exemple/constat/', '/cabinet-exemple/constat'])('%s : jamais en cache, aucun Referer, jamais indexée', async (chemin) => {
    const entetes = await entetesDe(chemin)
    // « no-transform » (audit du lot 2, décision 55) : aucun intermédiaire ne réécrit la page, dont le script lit le jeton.
    expect(entetes['Cache-Control']).toBe('private, no-store, no-transform')
    expect(entetes['Referrer-Policy']).toBe('no-referrer')
    expect(entetes['X-Robots-Tag']).toBe('noindex, nofollow, noarchive')
  })

  it('les autres pages publiques du cabinet gardent la politique du site', async () => {
    const entetes = await entetesDe('/cabinet-exemple/desinscription/')
    expect(entetes['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(entetes['Cache-Control']).toBeUndefined()
  })
})
