// tests/securite/sentry-navigateur-desinscription.test.tsx
//
// Vitfix Signal, PR 3 (cahier § 7.5, § 8.1, § 8.2 « Journalisation : Sentry … jamais … de jeton » et « Jamais dans une
// URL : … jeton de la page (il est dans le fragment) ») — Sentry du NAVIGATEUR (instrumentation-client.ts, chargé par
// Next sur toutes les pages, y compris la page sans coquille /<identifiant>/desinscription/).
// Constat de la relecture 2 : la page efface le fragment (history.replaceState) ; l'intégration « breadcrumbs » du SDK
// enregistre cette navigation avec l'adresse D'AVANT (« from » : …/desinscription/#<jeton>) ; ce fil d'Ariane part avec
// toute erreur capturée ensuite sur la page (ChunkLoadError après un déploiement, extension, rendu). Une erreur levée
// AVANT l'effacement emporterait aussi le fragment dans request.url.
// Éprouvé avec le VRAI fichier instrumentation-client.ts, le VRAI SDK navigateur (@sentry/browser, celui qu'emporte
// @sentry/nextjs) et le VRAI composant de la page ; le transport est local (enveloppes gardées en mémoire) : aucune
// requête réseau.

import React from 'react'
import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const enveloppes = vi.hoisted(() => [] as string[])

vi.mock('@sentry/nextjs', async () => {
  const navigateur = await vi.importActual<typeof import('@sentry/browser')>('@sentry/browser')
  const { createTransport } = await vi.importActual<typeof import('@sentry/core')>('@sentry/core')
  return {
    ...navigateur,
    captureRouterTransitionStart: () => undefined,
    init: (options: Parameters<typeof navigateur.init>[0]) => navigateur.init({
      ...options,
      // DSN d'exemple (aucun envoi : transport local) ; toutes les autres options sont celles du fichier du projet.
      dsn: 'https://0123456789abcdef0123456789abcdef@o0.ingest.sentry.io/0',
      transport: (o) => createTransport(o, async (requete) => {
        enveloppes.push(typeof requete.body === 'string' ? requete.body : new TextDecoder().decode(requete.body))
        return { statusCode: 200 }
      }),
    }),
  }
})
vi.mock('@/lib/sentry-utilisateur', () => ({ lierUtilisateurSentry: () => undefined }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))

const SIGNATURE_PAGE = 'b'.repeat(64)
const JETON_PAGE = `${'a'.repeat(32)}.${SIGNATURE_PAGE}`
const SIGNATURE_UN_CLIC = 'd'.repeat(64)
const JETON_UN_CLIC = `${'c'.repeat(32)}.${SIGNATURE_UN_CLIC}`
const ID = 'cabinet-exemple'

/** Réponse de D-P1 simulée (la lecture du lien), et rien d'autre. */
function stubLecture(type: 'page' | 'un_clic'): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    etat: 'valide', type, langue: 'fr', cabinet: 'Cabinet Exemple', copropriete: 'Résidence Exemple',
    ...(type === 'page' ? { emailMasque: 'ma***@exemple.test', levable: false } : {}), oppose: false,
  }), { status: 200, headers: { 'content-type': 'application/json' } })))
}

async function sentry() {
  await import('@/instrumentation-client')
  return import('@sentry/browser')
}

/** Ouvre la page avec ce jeton dans le fragment, attend l'effacement du fragment et la lecture du lien. */
async function ouvrirPage(jeton: string, type: 'page' | 'un_clic'): Promise<void> {
  window.history.replaceState(null, '', `/${ID}/desinscription/#${jeton}`)
  stubLecture(type)
  await sentry()
  const { default: Page } = await import('@/components/vitfixsignal/DesinscriptionDiffusionQr')
  render(<Page identifiant={ID} cabinet={{ langue: 'fr', contact: null }} />)
  await waitFor(() => expect(window.location.hash).toBe(''))
  await waitFor(() => expect(document.body.textContent).toContain('Résidence Exemple'))
}

beforeEach(() => {
  enveloppes.length = 0
  vi.unstubAllGlobals()
})

describe('Sentry du navigateur : jamais un jeton de désinscription dans un envoi', () => {
  it('jeton de PAGE : erreur capturée APRÈS l’effacement du fragment (fil d’Ariane de la navigation) → aucun envoi ne porte le jeton', async () => {
    await ouvrirPage(JETON_PAGE, 'page')
    const Sentry = await sentry()
    Sentry.captureException(new Error('ChunkLoadError: Loading chunk 123 failed.'))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('ChunkLoadError')                 // l'événement est bien parti (transport local)
    expect(tout).toContain('"category":"navigation"')         // le fil d'Ariane de l'effacement est là…
    expect(tout).toContain(`/${ID}/desinscription/`)          // …avec son chemin (utile au diagnostic)…
    expect(tout).not.toContain(SIGNATURE_PAGE)               // …mais jamais le jeton
    expect(tout).not.toContain(JETON_PAGE.slice(0, 32))
  })

  it('jeton UN CLIC (page ouverte par la redirection D-P5b, jeton dans le fragment) : aucun envoi ne le porte', async () => {
    await ouvrirPage(JETON_UN_CLIC, 'un_clic')
    const Sentry = await sentry()
    Sentry.captureException(new Error('erreur de rendu'))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('erreur de rendu')
    expect(tout).not.toContain(SIGNATURE_UN_CLIC)
  })

  it('erreur capturée AVANT l’effacement du fragment (adresse de la page avec le jeton) : request.url sans le jeton', async () => {
    window.history.replaceState(null, '', `/${ID}/desinscription/#${JETON_PAGE}`)
    const Sentry = await sentry()
    Sentry.captureException(new Error('erreur avant l’hydratation'))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('erreur avant l’hydratation')
    expect(tout).toContain('"request":{"url":')
    expect(tout).not.toContain(SIGNATURE_PAGE)
    window.history.replaceState(null, '', `/${ID}/desinscription/`)
  })

  it('transaction (pageload, 5 % des pages) : beforeSendTransaction efface le jeton de toute chaîne', async () => {
    const Sentry = await sentry()
    const options = Sentry.getClient()?.getOptions()
    expect(options?.beforeSendTransaction).toEqual(expect.any(Function))
    const transaction = {
      type: 'transaction' as const,
      transaction: `/${ID}/desinscription/`,
      request: { url: `https://vitfix.io/${ID}/desinscription/#${JETON_PAGE}` },
      breadcrumbs: [{ category: 'navigation', data: { from: `/${ID}/desinscription/#${JETON_PAGE}`, to: `/${ID}/desinscription/` } }],
      spans: [{ description: `/${ID}/desinscription/#${JETON_UN_CLIC}`, data: { 'url.full': `https://vitfix.io/${ID}/desinscription/#${JETON_PAGE}` } }],
    }
    const rendu = await options!.beforeSendTransaction!(transaction as never, {})
    const texte = JSON.stringify(rendu)
    expect(texte).not.toContain(SIGNATURE_PAGE)
    expect(texte).not.toContain(SIGNATURE_UN_CLIC)
    expect(texte).toContain(`/${ID}/desinscription/`)
  })

  // Une vraie transaction porte des objets internes du SDK (portées, client), en partie en lecture seule : l'effacement
  // échouait dessus, et aucune transaction du navigateur n'arrivait chez Sentry (relecture du 26/12/2026).
  it('vraie transaction (chargement d’une page de suivi) : elle part, jeton effacé', async () => {
    const Sentry = await sentry()
    Sentry.continueTrace({ sentryTrace: `${'1'.repeat(32)}-${'2'.repeat(16)}-1`, baggage: undefined }, () => {
      Sentry.startSpan({ name: `/fr/tracking/TRK-${'e'.repeat(32)}/`, op: 'pageload', forceTransaction: true }, () => undefined)
    })
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('"type":"transaction"')
    expect(tout).toContain('/fr/tracking/[jeton]/')
    expect(tout).not.toContain('e'.repeat(32))
  })

  // Le SDK envoie la mesure d'une interaction (INP) seule, chemin de la page compris : ni beforeSend ni
  // beforeSendTransaction ne la voient. Même fonction publique et même attribut que lui (relecture du 26/12/2026).
  it('mesure d’interaction (envoyée seule, hors transaction) : jeton d’une offre ou d’un suivi effacé du chemin', async () => {
    const Sentry = await sentry()
    const jeton = 'e'.repeat(64)
    Sentry.continueTrace({ sentryTrace: `${'1'.repeat(32)}-${'2'.repeat(16)}-1`, baggage: undefined }, () => {
      for (const chemin of [`/pt/rfq/repondre/${jeton}/`, `/fr/tracking/TRK-${'e'.repeat(32)}/`]) {
        Sentry.startInactiveSpan({ name: 'main > button', op: 'ui.interaction.click', attributes: { transaction: chemin }, experimental: { standalone: true } }).end()
      }
    })
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('"type":"span"')
    expect(tout).toContain('/pt/rfq/repondre/[jeton]/')
    expect(tout).toContain('/fr/tracking/[jeton]/')
    expect(tout).not.toContain('e'.repeat(32))
  })

  it('réglages du projet inchangés (échantillonnage, Replay coupé) et caviardage des adresses e-mail toujours actif', async () => {
    const Sentry = await sentry()
    // Options telles que passées par instrumentation-client.ts (les clés de Replay ne sont pas dans le type du client).
    const options = Sentry.getClient()?.getOptions() as Record<string, unknown> | undefined
    expect(options?.tracesSampleRate).toBe(0.05)
    expect(options?.replaysSessionSampleRate).toBe(0)
    expect(options?.replaysOnErrorSampleRate).toBe(0)
    Sentry.captureException(new Error('échec pour marie.dupont@exemple.test'))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('[EMAIL]')
    expect(tout).not.toContain('marie.dupont@exemple.test')
  })

  // Constat Signal'Eau (plan du 09/12/2026, tâche 5, correction du tour 1) : le jeton d'un lien du constat est dans le
  // CHEMIN de la page de l'invité et des routes qu'elle appelle. Jeton aux longues suites de chiffres : effacé avant le
  // caviardage des téléphones, sans quoi des morceaux (« fedcba ») resteraient.
  it('constat : page de l’invité (jeton dans le chemin) et appel de la route du lien → aucun envoi ne porte le jeton', async () => {
    const jeton = 'fedcba9876543210'.repeat(4)
    window.history.replaceState(null, '', `/${ID}/constat/${jeton}/`)
    const Sentry = await sentry()
    Sentry.addBreadcrumb({
      category: 'fetch', type: 'http', data: { method: 'POST', url: `/api/vitfixsignal/constat/liens/${jeton}/reponse/`, status_code: 500 },
    })
    Sentry.captureException(new Error(`échec de /api/vitfixsignal/constat/liens/${jeton}/reponse/`))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain(`/${ID}/constat/[jeton]/`)                          // adresse de la page : chemin lisible
    expect(tout).toContain('/api/vitfixsignal/constat/liens/[jeton]/reponse/')  // fil d'Ariane et exception
    expect(tout).not.toContain(jeton)
    expect(tout).not.toContain('fedcba')
    window.history.replaceState(null, '', `/${ID}/desinscription/`)
  })

  // Vague de correction du lot 1 (10/12/2026) : le jeton est dans le FRAGMENT de l'adresse de la page de l'invité, que le
  // SDK joint à request.url, et dans le corps de ses appels (jamais dans leur adresse).
  it('constat : page de l’invité (jeton dans le fragment) et appels sans jeton dans l’adresse → aucun envoi ne porte le jeton', async () => {
    const jeton = 'fedcba9876543210'.repeat(4)
    window.history.replaceState(null, '', `/${ID}/constat/#${jeton}`)
    const Sentry = await sentry()
    Sentry.addBreadcrumb({ category: 'fetch', type: 'http', data: { method: 'POST', url: '/api/vitfixsignal/constat/liens/lire', status_code: 500 } })
    Sentry.addBreadcrumb({ category: 'navigation', data: { from: `/${ID}/constat/#${jeton}`, to: `/${ID}/constat/` } })
    Sentry.captureException(new Error('échec de /api/vitfixsignal/constat/liens/lire'))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain(`/${ID}/constat/#[jeton]`)
    expect(tout).toContain('/api/vitfixsignal/constat/liens/lire')
    expect(tout).not.toContain(jeton)
    expect(tout).not.toContain('fedcba')
    window.history.replaceState(null, '', `/${ID}/desinscription/`)
  })
})

// Pages communes du site : /pro/invite, /syndic/invite et /coproprietaire/invite reçoivent leur jeton dans la requête de
// l'adresse (« ?token= »). Il suffit à ouvrir le compte de l'invité (autres adresses : tests/securite/secrets-adresse.test.ts).
describe('Sentry du navigateur : jamais le jeton d’une invitation dans un envoi', () => {
  it('page, lecture de l’invitation, provenance et navigation : aucun envoi ne le porte', async () => {
    const jeton = 'Zq3-essai_'.repeat(4)
    window.history.replaceState(null, '', `/fr/pro/invite?token=${jeton}`)
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(window.location.href)
    const Sentry = await sentry()
    Sentry.addBreadcrumb({ category: 'fetch', type: 'http', data: { method: 'GET', url: `/api/pro/invite?token=${jeton}`, status_code: 500 } })
    Sentry.addBreadcrumb({ category: 'navigation', data: { from: `/fr/pro/invite?token=${jeton}`, to: '/fr/pro/dashboard/' } })
    Sentry.captureException(new Error('écran d’invitation en échec'))
    await Sentry.flush(2000)
    const tout = enveloppes.join('\n')
    expect(tout).toContain('écran d’invitation en échec')
    expect(tout).toContain('/fr/pro/invite?token=[jeton]')
    expect(tout).toContain('/api/pro/invite?token=[jeton]')
    expect(tout).not.toContain(jeton)
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })
})
