// tests/lib/vitfixsignal-sentry-constat.test.ts
//
// Vitfix Signal, constat Signal'Eau (plan du 09/12/2026, tâche 5, correction du tour 1) : le jeton d'un lien du constat
// ouvre, sans compte, la lecture des réponses du résident et l'envoi de la partie invitée. Il est dans le CHEMIN des
// routes (/api/vitfixsignal/constat/liens/<jeton>/ et …/<jeton>/reponse/) et de la page de l'invité
// (/<identifiant>/constat/<jeton>/) : il ne part jamais chez Sentry, ni du serveur (sentry.server.config.ts,
// sentry.edge.config.ts : beforeSend et beforeSendTransaction) ni du navigateur (instrumentation-client.ts : éprouvé
// avec le vrai SDK dans tests/securite/sentry-navigateur-desinscription.test.tsx). Le segment de 64 hexadécimaux qui suit
// « /constat/liens/ » ou « /constat/ » devient « [jeton] » ; le reste du chemin reste lisible.
// Vague de correction du lot 1 (10/12/2026) : le jeton a quitté les chemins. La page de l'invité le lit dans le FRAGMENT
// de son adresse (/<identifiant>/constat/#<jeton>) et l'envoie dans le CORPS des routes …/constat/liens/lire et
// …/constat/liens/reponse. L'effacement des chemins est gardé (défense en profondeur) ; s'y ajoutent le fragment, que le
// SDK du navigateur joint à l'adresse de la page, et le corps des deux nouvelles routes, retiré comme celui des autres.

import * as sdk from '@sentry/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const optionsInit = vi.hoisted(() => [] as Array<Record<string, unknown>>)
vi.mock('@sentry/nextjs', () => ({ init: (options: Record<string, unknown>) => { optionsInit.push(options) } }))

const {
  effacerJetonsConstatQr, effacerJetonsNavigateurSentryQr, effacerJetonsServeurSentryQr,
} = await import('@/lib/vitfixsignal/sentry-desinscription')
const { ANCIEN_PREFIXE_API_QR } = await import('@/lib/vitfixsignal/ancien-nom')

// Jeton aux longues suites de chiffres : le caviardage des numéros de téléphone le couperait en morceaux que la forme
// fixe (64 hexadécimaux) ne reconnaîtrait plus. Il doit donc être effacé AVANT ce caviardage.
const JETON = '0123456789abcdef'.repeat(4)
const API = `/api/vitfixsignal/constat/liens/${JETON}/`
const API_EFFACEE = '/api/vitfixsignal/constat/liens/[jeton]/'
const REPONSE = `/api/vitfixsignal/constat/liens/${JETON}/reponse/`
const REPONSE_EFFACEE = '/api/vitfixsignal/constat/liens/[jeton]/reponse/'
const PAGE = `/cabinet-exemple/constat/${JETON}/`
const PAGE_EFFACEE = '/cabinet-exemple/constat/[jeton]/'
const FRAGMENT = `/cabinet-exemple/constat/#${JETON}`
const FRAGMENT_EFFACE = '/cabinet-exemple/constat/#[jeton]'
const LIRE = '/api/vitfixsignal/constat/liens/lire'
const REPONDRE = '/api/vitfixsignal/constat/liens/reponse'
const JETON_DIFFUSION = `${'a1'.repeat(16)}.${'b2'.repeat(32)}`
const UN_CLIC = `/api/vitfixsignal/desinscription/un-clic/${JETON_DIFFUSION}`

/** Chemins sans jeton : gardés tels quels (route de création, routes paramétrées, réglage du cabinet, autres hexadécimaux). */
const TEMOINS = [
  '/api/vitfixsignal/constat/liens', 'POST /api/vitfixsignal/constat/liens/', 'GET /api/vitfixsignal/constat/liens/[jeton]',
  'POST /api/vitfixsignal/constat/liens/[jeton]/reponse', '/cabinet-exemple/constat/', '/cabinet-exemple/constat/nouveau/',
  LIRE, `POST ${REPONDRE}`, '/cabinet-exemple/constat/#haut', '/cabinet-exemple/constat/#',
  '/api/vitfixsignal/cabinets/ca000000-0000-4000-8000-000000000001/constat-dde', `empreinte ${'f'.repeat(64)}`, 'rien à voir', '',
]

/** Le texte n'a plus aucun morceau du jeton (ni entier, ni coupé par un caviardage). */
function expectSansJeton(texte: string): void {
  expect(texte).not.toContain(JETON)
  expect(texte).not.toContain('abcdef')
}

describe('effacement du jeton d’un lien du constat (texte)', () => {
  it('routes de l’invité, page de l’invité, adresse complète, requête, majuscules : le jeton devient [jeton]', () => {
    expect(effacerJetonsConstatQr(`GET ${API}`)).toBe(`GET ${API_EFFACEE}`)
    expect(effacerJetonsConstatQr(`POST https://vitfix.io${REPONSE}?_rsc=1`)).toBe(`POST https://vitfix.io${REPONSE_EFFACEE}?_rsc=1`)
    expect(effacerJetonsConstatQr(`https://vitfix.io${PAGE}#haut`)).toBe(`https://vitfix.io${PAGE_EFFACEE}#haut`)
    expect(effacerJetonsConstatQr(PAGE.toUpperCase())).toBe('/CABINET-EXEMPLE/CONSTAT/[jeton]/')
    expect(effacerJetonsConstatQr(`${API} puis ${PAGE}`)).toBe(`${API_EFFACEE} puis ${PAGE_EFFACEE}`)
    // Ancienne adresse de l'API (réécrite vers la même route : l'événement porte l'adresse d'origine).
    expect(effacerJetonsConstatQr(`${ANCIEN_PREFIXE_API_QR}/constat/liens/${JETON}`)).toBe(`${ANCIEN_PREFIXE_API_QR}/constat/liens/[jeton]`)
  })

  it('page de l’invité, jeton dans le fragment de l’adresse (/<identifiant>/constat/#<jeton>) : le jeton devient [jeton]', () => {
    expect(effacerJetonsConstatQr(`https://vitfix.io${FRAGMENT}`)).toBe(`https://vitfix.io${FRAGMENT_EFFACE}`)
    expect(effacerJetonsConstatQr(FRAGMENT.toUpperCase())).toBe('/CABINET-EXEMPLE/CONSTAT/#[jeton]')
    expect(effacerJetonsConstatQr(`de ${FRAGMENT} vers ${PAGE}`)).toBe(`de ${FRAGMENT_EFFACE} vers ${PAGE_EFFACEE}`)
  })

  it.each(TEMOINS)('chemin sans jeton gardé tel quel : « %s »', (texte) => {
    expect(effacerJetonsConstatQr(texte)).toBe(texte)
  })
})

describe('événement Sentry du serveur : jeton du constat et jeton un clic effacés', () => {
  it('adresse de la requête, nom de la transaction, fils d’Ariane, spans, contextes, message et exception', () => {
    const evenement = {
      message: `échec ${REPONSE}`,
      transaction: `POST ${REPONSE}`,
      request: { url: `https://vitfix.io${REPONSE}`, headers: { referer: `https://vitfix.io${PAGE}` } },
      breadcrumbs: [{ category: 'fetch', message: `GET ${API}`, data: { url: API, status_code: 410 } }],
      spans: [{ description: `GET ${API}`, data: { 'url.full': `https://vitfix.io${API}`, 'http.target': UN_CLIC } }],
      contexts: { trace: { data: { 'http.target': REPONSE } } },
      exception: { values: [{ type: 'Error', value: `introuvable : ${API}` }] },
      tags: { route: '/api/vitfixsignal/constat/liens' },
      extra: { creation: 'POST /api/vitfixsignal/constat/liens' },
    }
    const rendu = effacerJetonsServeurSentryQr(evenement)
    expectSansJeton(JSON.stringify(rendu))
    expect(JSON.stringify(rendu)).not.toContain(JETON_DIFFUSION)
    expect(rendu.request.url).toBe(`https://vitfix.io${REPONSE_EFFACEE}`)
    expect(rendu.transaction).toBe(`POST ${REPONSE_EFFACEE}`)
    expect(rendu.breadcrumbs[0]).toEqual({ category: 'fetch', message: `GET ${API_EFFACEE}`, data: { url: API_EFFACEE, status_code: 410 } })
    expect(rendu.exception.values[0].value).toBe(`introuvable : ${API_EFFACEE}`)
    expect(rendu.spans[0].data['http.target']).toBe('/api/vitfixsignal/desinscription/un-clic/[jeton]')
    // Témoins : un chemin sans jeton reste lisible.
    expect(rendu.tags).toEqual({ route: '/api/vitfixsignal/constat/liens' })
    expect(rendu.extra).toEqual({ creation: 'POST /api/vitfixsignal/constat/liens' })
  })
})

// Corps de la requête (ajout du tour 1) : ni sendDefaultPii ni la taille de corps capturée ne sont fixés ; selon la
// version du SDK, un événement du serveur peut emporter request.data. Celui des routes du constat porte les réponses,
// les noms et la signature : il est retiré ; les autres routes gardent le leur. Les cookies sont retirés partout.

/** Corps d'une réponse d'invité tel que Sentry pourrait le joindre : noms et signature. */
const CORPS_REPONSE = { valeurs: { b_nom: 'Voisin Exemple', a_nom: 'Résident Exemple' }, signature: 'data:image/png;base64,AAAA' }
const COOKIES = { 'sb-session': 'valeur-de-session' }

function expectSansCorps(rendu: unknown): void {
  const texte = JSON.stringify(rendu)
  for (const fragment of ['Voisin Exemple', 'Résident Exemple', 'data:image/png', 'valeur-de-session']) expect(texte).not.toContain(fragment)
}

describe('corps des requêtes du constat retiré des événements du serveur', () => {
  it.each([
    ['réponse de l’invité, corps en texte', `https://vitfix.io${REPONSE}`, JSON.stringify(CORPS_REPONSE)],
    ['réponse de l’invité, corps en objet', `https://vitfix.io${REPONSE}`, CORPS_REPONSE],
    ['lecture par l’invité', `https://vitfix.io${API}`, CORPS_REPONSE],
    ['création du lien', 'https://vitfix.io/api/vitfixsignal/constat/liens', { createurNom: 'Résident Exemple' }],
    ['ancienne adresse de l’API', `https://vitfix.io${ANCIEN_PREFIXE_API_QR}/constat/liens/${JETON}/reponse/`, CORPS_REPONSE],
    // Vague de correction du lot 1 : le jeton est dans le corps des deux routes de l'invité.
    ['lecture par l’invité, jeton dans le corps (texte)', `https://vitfix.io${LIRE}`, JSON.stringify({ jeton: JETON })],
    ['lecture par l’invité, jeton dans le corps (objet)', `https://vitfix.io${LIRE}/`, { jeton: JETON }],
    ['réponse de l’invité, jeton dans le corps', `https://vitfix.io${REPONDRE}`, { jeton: JETON, reponse: CORPS_REPONSE }],
    ['ancienne adresse de l’API, jeton dans le corps', `https://vitfix.io${ANCIEN_PREFIXE_API_QR}/constat/liens/lire`, { jeton: JETON }],
  ])('%s : request.data et request.cookies retirés, le reste de la requête gardé', (_cas, url, data) => {
    const rendu = effacerJetonsServeurSentryQr({
      request: { url, method: 'POST', data, cookies: COOKIES, headers: { 'content-type': 'application/json' } },
    })
    expect(rendu.request).not.toHaveProperty('data')
    expect(rendu.request).not.toHaveProperty('cookies')
    expect(rendu.request).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } })
    expectSansCorps(rendu)
    expectSansJeton(JSON.stringify(rendu))
  })

  it('transaction de la route de réponse sans adresse de requête : corps retiré aussi (nom de la transaction)', () => {
    const rendu = effacerJetonsServeurSentryQr({
      transaction: 'POST /api/vitfixsignal/constat/liens/[jeton]/reponse', request: { method: 'POST', data: CORPS_REPONSE },
    })
    expect(rendu.request).toEqual({ method: 'POST' })
  })

  it.each([LIRE, REPONDRE])('transaction de %s sans adresse de requête : corps (jeton compris) retiré aussi', (route) => {
    const rendu = effacerJetonsServeurSentryQr({ transaction: `POST ${route}`, request: { method: 'POST', data: { jeton: JETON, reponse: CORPS_REPONSE } } })
    expect(rendu.request).toEqual({ method: 'POST' })
    expect(rendu.transaction).toBe(`POST ${route}`)
  })

  // Tâche 6 : la route de suivi du résident reçoit dans son corps l'identifiant du lien et la clé de suivi, qui ouvrent la
  // réponse de l'invité ; elle est sous /api/vitfixsignal/constat/ : son corps est retiré comme celui des autres.
  const SUIVI: ReadonlyArray<readonly [string, { url?: string; transaction?: string }]> = [
    ['adresse de la requête', { url: 'https://vitfix.io/api/vitfixsignal/constat/suivi' }],
    ['nom de la transaction, sans adresse', { transaction: 'POST /api/vitfixsignal/constat/suivi' }],
  ]
  it.each(SUIVI)('suivi du lien par le résident (%s) : identifiant et clé de suivi retirés avec le corps et les cookies', (_cas, { url, transaction }) => {
    const cle = 'f0'.repeat(32)
    const corps = { id: 'd1000000-0000-4000-8000-000000000001', suivi: cle, action: 'lire' }
    const rendu = effacerJetonsServeurSentryQr({ transaction, request: { url, method: 'POST', data: JSON.stringify(corps), cookies: COOKIES } })
    expect(rendu.request).not.toHaveProperty('data')
    expect(rendu.request).not.toHaveProperty('cookies')
    expect(rendu.request.method).toBe('POST')
    const texte = JSON.stringify(rendu)
    expect(texte).not.toContain(cle)
    expect(texte).not.toContain(corps.id)
    expectSansCorps(rendu)
  })

  it.each([
    ['dépôt d’un signalement', 'https://vitfix.io/api/vitfixsignal/signalements'],
    ['réglage du constat du cabinet', 'https://vitfix.io/api/vitfixsignal/cabinets/ca000000-0000-4000-8000-000000000001/constat-dde'],
    ['autre route du site', 'https://vitfix.io/api/devis/send-email'],
  ])('témoin, %s : request.data gardé tel quel, cookies retirés', (_cas, url) => {
    const requete = { url, method: 'POST', data: { description: 'fuite sous l’évier' } }
    const rendu = effacerJetonsServeurSentryQr({ request: { ...structuredClone(requete), cookies: COOKIES } })
    expect(rendu.request).toEqual(requete)
  })

  it('événement sans requête, ou valeur qui n’est pas un objet : rendu tel quel, sans exception', () => {
    expect(effacerJetonsServeurSentryQr({ message: 'rien' })).toEqual({ message: 'rien' })
    expect(effacerJetonsServeurSentryQr({ request: null })).toEqual({ request: null })
    expect(effacerJetonsServeurSentryQr(null)).toBeNull()
  })
})

describe('Sentry du navigateur : jeton du constat et jeton de diffusion effacés', () => {
  it('fil d’Ariane « navigation » de la page de l’invité et fil « fetch » de sa réponse', () => {
    expect(effacerJetonsNavigateurSentryQr({ category: 'navigation', data: { from: PAGE, to: '/cabinet-exemple/constat/' } }))
      .toEqual({ category: 'navigation', data: { from: PAGE_EFFACEE, to: '/cabinet-exemple/constat/' } })
    expect(effacerJetonsNavigateurSentryQr({ category: 'fetch', data: { method: 'POST', url: REPONSE, status_code: 201 } }))
      .toEqual({ category: 'fetch', data: { method: 'POST', url: REPONSE_EFFACEE, status_code: 201 } })
  })

  it('jeton dans le fragment : adresse de la page (request.url), fil « navigation » de son effacement, exception', () => {
    const rendu = effacerJetonsNavigateurSentryQr({
      request: { url: `https://vitfix.io${FRAGMENT}`, headers: { Referer: `https://vitfix.io${FRAGMENT}` } },
      exception: { values: [{ value: `échec sur ${FRAGMENT}` }] },
      breadcrumbs: [{ category: 'navigation', data: { from: FRAGMENT, to: '/cabinet-exemple/constat/' } }],
    })
    expectSansJeton(JSON.stringify(rendu))
    expect(rendu.request.url).toBe(`https://vitfix.io${FRAGMENT_EFFACE}`)
    expect(rendu.breadcrumbs[0].data).toEqual({ from: FRAGMENT_EFFACE, to: '/cabinet-exemple/constat/' })
  })

  it('erreur : adresse de la page, exception ; le jeton de diffusion (fragment) reste effacé', () => {
    const rendu = effacerJetonsNavigateurSentryQr({
      request: { url: `https://vitfix.io${PAGE}` },
      exception: { values: [{ value: `échec ${REPONSE}` }] },
      breadcrumbs: [{ category: 'navigation', data: { from: `/cabinet-exemple/desinscription/#${JETON_DIFFUSION}` } }],
    })
    expectSansJeton(JSON.stringify(rendu))
    expect(JSON.stringify(rendu)).not.toContain(JETON_DIFFUSION)
    expect(rendu.request.url).toBe(`https://vitfix.io${PAGE_EFFACEE}`)
  })
})

describe('configurations Sentry du serveur et de l’edge : beforeSend et beforeSendTransaction', () => {
  beforeEach(() => {
    optionsInit.length = 0
    vi.resetModules()
  })

  type Crochet = (evenement: Record<string, unknown>, indice: unknown) => Record<string, unknown> | null
  async function crochets(fichier: 'sentry.server.config' | 'sentry.edge.config'): Promise<{ erreur: Crochet; transaction: Crochet }> {
    if (fichier === 'sentry.server.config') await import('@/sentry.server.config')
    else await import('@/sentry.edge.config')
    expect(optionsInit).toHaveLength(1)
    return { erreur: optionsInit[0].beforeSend as Crochet, transaction: optionsInit[0].beforeSendTransaction as Crochet }
  }

  /** Ce que le vrai client du SDK envoie pour `agir`, avec les crochets de ce fichier (transport local, aucun envoi). */
  async function envoyer(fichier: 'sentry.server.config' | 'sentry.edge.config', agir: () => void): Promise<string> {
    const { erreur, transaction } = await crochets(fichier)
    const enveloppes: string[] = []
    const client = new sdk.ServerRuntimeClient({
      dsn: `https://${'1'.repeat(32)}@o0.ingest.sentry.io/0`,
      integrations: [sdk.requestDataIntegration()], stackParser: () => [], tracesSampleRate: 1,
      beforeSend: erreur as never, beforeSendTransaction: transaction as never,
      transport: (o) => sdk.createTransport(o, async ({ body }) => {
        enveloppes.push(typeof body === 'string' ? body : new TextDecoder().decode(body))
        return { statusCode: 200 }
      }),
    })
    sdk.setCurrentClient(client)
    client.init()
    agir()
    await client.flush(2000)
    return enveloppes.join('\n')
  }

  it.each(['sentry.server.config', 'sentry.edge.config'] as const)('%s : erreur et transaction sans jeton du constat', async (fichier) => {
    const { erreur, transaction } = await crochets(fichier)
    const rendu = erreur({
      message: `échec ${REPONSE}`,
      request: { url: `https://vitfix.io${REPONSE}` },
      exception: { values: [{ value: `introuvable : ${API}` }] },
      breadcrumbs: [{ category: 'http', data: { url: API } }],
    }, {}) as { message: string; request: { url: string }; exception: { values: Array<{ value: string }> } }
    expectSansJeton(JSON.stringify(rendu))
    expect(rendu.message).toBe(`échec ${REPONSE_EFFACEE}`)
    expect(rendu.request.url).toBe(`https://vitfix.io${REPONSE_EFFACEE}`)
    expect(rendu.exception.values[0].value).toBe(`introuvable : ${API_EFFACEE}`)

    const renduTransaction = transaction({
      type: 'transaction', transaction: `GET ${API}`, request: { url: `https://vitfix.io${API}` },
      spans: [{ description: `POST ${REPONSE}` }],
    }, {}) as { transaction: string }
    expectSansJeton(JSON.stringify(renduTransaction))
    expect(renduTransaction.transaction).toBe(`GET ${API_EFFACEE}`)
  })

  // Une vraie transaction porte des objets internes du SDK (portées, client), en partie en lecture seule : l'effacement
  // échouait dessus, et aucune transaction du serveur n'arrivait chez Sentry (relecture du 26/12/2026).
  it.each(['sentry.server.config', 'sentry.edge.config'] as const)('%s : une vraie transaction part, sans jeton, en-têtes de l’envoi compris', async (fichier) => {
    const tout = await envoyer(fichier, () => { sdk.startSpan({ name: `GET ${API}`, forceTransaction: true }, () => undefined) })
    expect(tout).toContain('"type":"transaction"')
    expect(tout).toContain(`GET ${API_EFFACEE}`)
    expectSansJeton(tout)
  })

  // Le SDK joint la requête à chaque événement du serveur, cookies et en-têtes en clair, et celui de Next recopie les
  // en-têtes dans les attributs de la trace (addHeadersAsAttributes). Aucun filtre du SDK ni des adresses ne reconnaît le
  // nom du cookie du nouveau mot de passe, vitfix_reinit_mdp (relectures du 26/12/2026).
  it.each(['sentry.server.config', 'sentry.edge.config'] as const)('%s : erreur et transaction sans cookie, session ni secret d’en-tête ; de quoi diagnostiquer gardé', async (fichier) => {
    const headers = {
      cookie: 'sb-projet-auth-token=secret-1; vitfix_reinit_mdp=secret-5', authorization: 'Bearer secret-2', 'x-cron-secret': 'secret-3', 'x-internal-secret': 'secret-4',
      'user-agent': 'Navigateur d’essai', referer: 'https://vitfix.io/fr/pro/dashboard/',
    }
    const attributes = sdk.httpHeadersToSpanAttributes(headers)
    expect(Object.values(attributes)).toContain('secret-5')         // témoin : le SDK ne le filtre pas
    const tout = await envoyer(fichier, () => sdk.withIsolationScope((portee) => {
      portee.setSDKProcessingMetadata({ normalizedRequest: { method: 'POST', url: 'https://vitfix.io/api/devis', headers } })
      sdk.captureException(new Error('échec d’essai'))
      sdk.startSpan({ name: 'POST /api/devis', forceTransaction: true, attributes }, () => undefined)
    }))
    expect(tout).toContain('échec d’essai')
    expect(tout).toContain('"type":"transaction"')
    expect(tout.split('Navigateur d’essai')).toHaveLength(3)        // l'erreur et la transaction
    expect(tout).toContain('https://vitfix.io/fr/pro/dashboard/')
    expect(tout).not.toMatch(/secret-\d/)
  })

  it.each(['sentry.server.config', 'sentry.edge.config'] as const)('%s : corps de la route de réponse retiré (erreur et transaction) ; témoin : celui d’une autre route gardé', async (fichier) => {
    const { erreur, transaction } = await crochets(fichier)
    for (const crochet of [erreur, transaction]) {
      const rendu = crochet({ request: { url: `https://vitfix.io${REPONSE}`, method: 'POST', data: JSON.stringify(CORPS_REPONSE), cookies: { ...COOKIES } } }, {}) as
        { request: Record<string, unknown> }
      expect(rendu.request).toEqual({ url: `https://vitfix.io${REPONSE_EFFACEE}`, method: 'POST' })
      expectSansCorps(rendu)

      const temoin = crochet({ request: { url: 'https://vitfix.io/api/vitfixsignal/signalements', method: 'POST', data: { description: 'fuite' } } }, {}) as
        { request: Record<string, unknown> }
      expect(temoin.request).toEqual({ url: 'https://vitfix.io/api/vitfixsignal/signalements', method: 'POST', data: { description: 'fuite' } })
    }
  })

  it('sentry.server.config : le caviardage des adresses e-mail et des numéros reste actif après l’effacement du jeton', async () => {
    const { erreur } = await crochets('sentry.server.config')
    const rendu = erreur({ message: `échec ${API} pour personne@exemple.test au 0611111111` }, {}) as { message: string }
    expect(rendu.message).toBe(`échec ${API_EFFACEE} pour [EMAIL] au [PHONE]`)
  })
})
