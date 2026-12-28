// tests/securite/secrets-adresse.test.ts
//
// Des adresses du site portent un secret qui suffit à agir sans compte : jeton d'une invitation d'équipe ou de résident,
// d'une annonce de travaux, d'un nouveau mot de passe, d'un suivi, d'une offre de fournisseur. La mesure d'audience et
// Sentry gardent l'adresse des pages : le secret n'y part jamais, le reste de l'adresse reste lisible.
// Sentry du navigateur, avec le vrai SDK : tests/securite/sentry-navigateur-desinscription.test.tsx.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

const optionsInit = vi.hoisted(() => [] as Array<Record<string, (evenement: unknown, indice: object) => unknown>>)
vi.mock('@sentry/nextjs', () => ({ init: (options: (typeof optionsInit)[number]) => { optionsInit.push(options) } }))
vi.mock('@/lib/consentement-cookies', () => ({ isAnalyticsAllowed: () => true }))

const JETON = 'Zq3-essai_'.repeat(4)

/** Adresse ouverte, puis ce qui peut en être gardé. */
const ADRESSES: Array<[string, string]> = [
  [`/fr/pro/invite?token=${JETON}`, '/fr/pro/invite?token=[jeton]'],
  [`/fr/syndic/invite?token=${JETON}&x=1#haut`, '/fr/syndic/invite?token=[jeton]&x=1#haut'],
  [`/pt/coproprietaire/invite/?token=${JETON}`, '/pt/coproprietaire/invite/?token=[jeton]'],
  [`/fr/marches/gerer?id=essai&token=${JETON}`, '/fr/marches/gerer?id=essai&token=[jeton]'],
  [`/auth/confirm/?token_hash=${JETON}&type=recovery`, '/auth/confirm/?token_hash=[jeton]&type=recovery'],
  [`/fr/#access_token=${JETON}&refresh_token=${JETON}&type=invite`, '/fr/#access_token=[jeton]&refresh_token=[jeton]&type=invite'],
  [`/fr/tracking/${JETON}/`, '/fr/tracking/[jeton]/'],
  [`/pt/rfq/repondre/${JETON}`, '/pt/rfq/repondre/[jeton]'],
]
const SANS_SECRET = ['/fr/recherche?service=plomberie&ville=marseille#haut', '/fr/pro/dashboard/?section=devis', '/api/tracking/update']

beforeEach(() => {
  optionsInit.length = 0
  vi.resetModules()
  vi.unstubAllGlobals()
})

describe('mesure d’audience', () => {
  /** Ouvre l'adresse en venant de cette même adresse, et rend la page vue envoyée. */
  async function pageVue(adresse: string): Promise<{ page_url: string; properties: { referrer: string } }> {
    const envoi = vi.fn(async (_url: string, _options: { body: string }) => new Response(null, { status: 202 }))
    vi.stubGlobal('fetch', envoi)
    window.history.replaceState(null, '', adresse)
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(window.location.href)
    const { trackPageView } = await import('@/lib/analytics')
    trackPageView()
    window.dispatchEvent(new Event('pagehide'))
    return JSON.parse(envoi.mock.calls[0][1].body).events[0]
  }

  it.each(ADRESSES)('%s : page et provenance gardées sans leur secret', async (adresse, gardee) => {
    const { page_url, properties } = await pageVue(adresse)
    expect(page_url).toBe(window.location.origin + gardee)
    expect(properties.referrer).toBe(window.location.origin + gardee)
    // Contrôle de /api/analytics/track : la page vue reste acceptée.
    expect(z.string().url().max(2048).safeParse(page_url).success).toBe(true)
  })

  it.each(SANS_SECRET)('%s : gardée telle quelle', async (adresse) => {
    expect((await pageVue(adresse)).page_url).toBe(window.location.origin + adresse)
  })
})

describe.each([
  ['serveur', () => import('@/sentry.server.config')],
  ['edge', () => import('@/sentry.edge.config')],
])('Sentry, %s', (_nom, charger) => {
  /** Événement tel que le SDK le remplit : adresse, requête, en-tête Referer, chemin de Next, fil d'Ariane, spans. */
  const evenement = (adresse: string) => ({
    transaction: `GET ${adresse}`,
    request: {
      url: `https://vitfix.io${adresse}`,
      query_string: adresse.split('#')[0].split('?')[1] ?? '',
      headers: { referer: `https://vitfix.io${adresse}` },
    },
    contexts: { nextjs: { request_path: adresse } },
    breadcrumbs: [{ category: 'fetch', data: { url: `https://vitfix.io${adresse}` } }],
    spans: [{ description: `GET ${adresse}`, data: { 'url.full': `https://vitfix.io${adresse}` } }],
  })

  it.each(['beforeSend', 'beforeSendTransaction'])('%s : aucun secret, adresses lisibles', async (crochet) => {
    await charger()
    for (const [adresse, gardee] of ADRESSES) {
      const texte = JSON.stringify(optionsInit[0][crochet](evenement(adresse), {}))
      expect(texte, adresse).not.toContain(JETON)
      expect(texte, adresse).toContain(`"request_path":"${gardee}"`)
    }
    for (const adresse of SANS_SECRET) {
      expect(optionsInit[0][crochet](evenement(adresse), {}), adresse).toEqual(evenement(adresse))
    }
  })
})
