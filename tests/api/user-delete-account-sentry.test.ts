// @vitest-environment node
// tests/api/user-delete-account-sentry.test.ts
//
// Alerte « Suppression de compte RGPD incomplète » de DELETE /api/user/delete-account (réponse 207) telle que Sentry la
// GARDERAIT s'il la recevait. Ce test prouve la FORME de l'événement, pas sa livraison : depuis le Worker, le SDK serveur
// de Sentry ne peut rien envoyer (node:https d'unenv, wrangler.toml), et le support apprend la suppression incomplète
// par l'e-mail de lib/suppression-compte-signalement.ts (tests/lib/suppression-compte-signalement.test.ts ; relectures
// adverses du 28/11/2026). Contrôle final du 27/11/2026 : le contexte imbriqué de la première passe
// (fichiers.aVerifierAvantEffacement[{ chemin, colonnes }], fichiers.nomsRefuses.dossiers) arrivait en « [Object] » et
// « [Array] ».
// Éprouvé avec la VRAIE route, le VRAI journal (lib/logger.ts : contexte passé à scope.setExtras), le VRAI fichier
// sentry.server.config.ts (son beforeSend) et le VRAI SDK : @sentry/core 10, celui qu'emporte @sentry/nextjs, dont
// prepareEvent normalise event.extra à la profondeur normalizeDepth (3 par défaut, que la configuration ne change pas).
// Seul le client change : le client serveur de @sentry/core, avec un transport local (enveloppes gardées en mémoire,
// aucune requête réseau). Vérifié ici :
// - contre-épreuve : un objet sous une liste, à la profondeur 3 de extra, devient « [Object] » (la profondeur réelle) ;
// - chaque liste de restes (fichiers « seau/chemin », colonnes, dossiers, sessions de suivi) est gardée entière et
//   lisible : les données complémentaires de l'événement sont exactement le contexte que la route a donné au journal ;
// - chaque donnée complémentaire reste sous la limite de Sentry (16 ko chacune, 256 ko en tout :
//   https://develop.sentry.dev/sdk/data-model/event-payloads/, « Variable Size »), une liste longue coupée et la coupure
//   dite ;
// - ni l'adresse e-mail ni le nom du compte.
// Données fictives : @exemple.test.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const enveloppes = vi.hoisted(() => [] as Array<string | Uint8Array>)

vi.mock('@sentry/nextjs', async () => {
  const core = await vi.importActual<typeof import('@sentry/core')>('@sentry/core')
  return {
    ...core,
    // Sentry.init de sentry.server.config.ts : ses options telles quelles, un client serveur de @sentry/core, un DSN
    // d'exemple et un transport local.
    init: (options: Record<string, unknown>) => core.initAndBind(core.ServerRuntimeClient, {
      ...options,
      dsn: 'https://0123456789abcdef0123456789abcdef@o0.ingest.sentry.io/0',
      integrations: [],
      stackParser: core.createStackParser(core.nodeStackLineParser()),
      transport: (o: Parameters<typeof core.createTransport>[0]) => core.createTransport(o, async (requete) => {
        enveloppes.push(requete.body)
        return { statusCode: 200 }
      }),
    } as never),
  }
})
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-invitation')).clientInvitationQr }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
// lib/logger.ts n'est pas simulé : c'est lui qui passe le contexte à Sentry.

await import('@/sentry.server.config')
const Sentry = await import('@sentry/nextjs')
const { parseEnvelope } = await vi.importActual<typeof import('@sentry/core')>('@sentry/core')
const { logger } = await import('@/lib/logger')
const { baseQr } = await import('../helpers/vitfixsignal-base')
const { reinitialiserSimulQr, requeteQr, simulQr } = await import('../helpers/vitfixsignal-routes')
const { authQr, reinitialiserAuthQr } = await import('../helpers/vitfixsignal-invitation')
const { poserObjetQr, reinitialiserStockageQr, stockageQr } = await import('../helpers/stockage-simule')
const A = await import('../helpers/vitfixsignal-acces')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { DELETE } = await import('@/app/api/user/delete-account/route')

const ARTISAN = { id: '0a000000-0000-4000-8000-000000000001', email: 'artisan@exemple.test', app_metadata: { role: 'artisan' } }
const FICHE = '0a000000-0000-4000-8000-0000000000f1'
const FICHE_AUTRE = '0b000000-0000-4000-8000-0000000000f1'
const NOM = 'Artisan Exemple'
const PROJET = 'https://projet-exemple.supabase.co'
const AD = 'artisan-documents'
const PP = 'profile-photos'
const AP = 'artisan-photos'
const SUIVI = 'tracking'
/** Jeton de suivi au format émis (lib/security/tracking-token.ts) : « TRK- » puis 32 caractères hexadécimaux. */
const jetonSuivi = (n: number) => `TRK-${String(n).padStart(32, '0')}`
const MESSAGE_ALERTE = 'Compte supprimé, données restantes non effacées'
const octets = (valeur: unknown) => new TextEncoder().encode(JSON.stringify(valeur)).length

type Evenement = { extra?: Record<string, unknown>; user?: Record<string, unknown>; tags?: Record<string, unknown>; exception?: { values?: Array<{ value?: string }> } }

/** Événements partis vers Sentry (enveloppes du transport local), dans l'ordre. */
async function evenementsEnvoyes(): Promise<Evenement[]> {
  await Sentry.flush(2000)
  return enveloppes.flatMap((corps) => parseEnvelope(corps)[1]
    .filter(([entete]) => entete.type === 'event')
    .map(([, charge]) => (charge instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(charge)) : charge) as Evenement))
}

/** Espion de console.error (vi.spyOn) : ses appels. */
type Espion = { mock: { calls: unknown[][] } }

/** Contexte que la route a donné au journal pour l'alerte (ligne JSON écrite par lib/logger.ts). */
function contexteJournalise(espion: Espion): Record<string, unknown> {
  const ligne = espion.mock.calls.map((appel) => String(appel[0])).find((texte) => texte.includes(MESSAGE_ALERTE))
  expect(ligne, 'ligne du journal de l’alerte').toBeDefined()
  return (JSON.parse(ligne!) as { context: Record<string, unknown> }).context
}

let consoleErreur: Espion

beforeEach(() => {
  enveloppes.length = 0
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  reinitialiserAuthQr()
  baseQr.reinitialiser()
  reinitialiserStockageQr()
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
  vi.stubEnv('ADMIN_EMAIL', 'admin@exemple.test')
  A.poserJeuAccesQr()
  // Le vrai journal écrit sur la console : gardée, sans bruit.
  consoleErreur = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  for (const methode of ['log', 'warn', 'info'] as const) vi.spyOn(console, methode).mockImplementation(() => undefined)
  simulQr.user = ARTISAN
  authQr.comptes = [{ id: ARTISAN.id, email: ARTISAN.email, app_metadata: { role: 'artisan' }, user_metadata: { full_name: NOM } }]
  baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: ARTISAN.id, company_name: NOM }]
})

afterEach(() => {
  vi.restoreAllMocks()
})

const supprimer = () => DELETE(requeteQr('/api/user/delete-account', 'DELETE', { confirmation: 'DELETE_MY_ACCOUNT' }))

describe('alerte de suppression incomplète : ce que Sentry garde', () => {
  it('contre-épreuve : à la profondeur 3 de extra, un objet devient « [Object] » et une liste « [Array] » (normalisation réelle du SDK)', async () => {
    logger.error(MESSAGE_ALERTE, {
      fichiers: { aVerifierAvantEffacement: [{ chemin: `${PP}/logos/1764000000001_ffffffff.png`, colonnes: ['logo_url'] }], nomsRefuses: { nombre: 1, dossiers: [`${AP}/${FICHE}/`] } },
    }, new Error('Suppression de compte RGPD incomplète'))
    const [evenement] = await evenementsEnvoyes()
    expect(evenement.extra?.fichiers).toEqual({ aVerifierAvantEffacement: ['[Object]'], nomsRefuses: { nombre: 1, dossiers: '[Array]' } })
  })

  it('207 de la route : chaque catégorie de restes arrive entière et lisible, exactement le contexte journalisé, sans adresse ni nom', async () => {
    // À vérifier : un ancien logo et une ancienne pièce, hors des dossiers du compte, que désignent ses colonnes.
    Object.assign(baseQr.etat.tables.profiles_artisan[0], {
      logo_url: `${PROJET}/storage/v1/object/public/${PP}/logos/1764000000001_ffffffff.png`,
      id_document_url: 'identity/1761000000000_abcd1234.jpg',
    })
    poserObjetQr(PP, 'logos/1764000000001_ffffffff.png')
    poserObjetQr(AD, 'identity/1761000000000_abcd1234.jpg')
    // Effacement refusé (photos de chantier), nom refusé (remontée), dossier trop profond, session de suivi illisible.
    for (const photo of ['chantier-1.jpg', 'chantier-2.jpg']) poserObjetQr(AP, `${FICHE}/${photo}`)
    poserObjetQr(AP, `${FICHE}/../${FICHE_AUTRE}/photo.jpg`)
    poserObjetQr(AP, `${FICHE}/n0/n1/n2/n3/n4/n5/photo.jpg`)
    poserObjetQr(SUIVI, `${jetonSuivi(1)}.json`, { contenu: '{pas du json' })
    poserObjetQr(SUIVI, `proprietaires/${ARTISAN.id}/${jetonSuivi(1)}`, { contenu: '{}' })
    stockageQr.echecs.push({ op: 'remove', seau: AP })

    const res = await supprimer()
    expect(res.status).toBe(207)

    const evenements = (await evenementsEnvoyes()).filter((e) => e.exception?.values?.[0]?.value === 'Suppression de compte RGPD incomplète')
    expect(evenements).toHaveLength(1)
    const [evenement] = evenements
    // Les données complémentaires sont le contexte journalisé, moins ce que lib/logger.ts en fait des étiquettes
    // (module) et l'utilisateur (userId, 8 caractères) : rien de perdu, rien de déformé.
    const { userId, module: moduleDuJournal, ...attendues } = contexteJournalise(consoleErreur)
    expect(evenement.extra).toEqual(attendues)
    expect(evenement.user).toMatchObject({ id: userId })
    expect(evenement.user).not.toHaveProperty('email')
    expect(evenement.tags).toMatchObject({ module: moduleDuJournal })
    // Chaque catégorie, en clair.
    expect(evenement.extra).toEqual({
      compte: ARTISAN.id,
      fiche: FICHE,
      tables: [],
      fichiersRestants: 8,
      fichiersEnEchec: [`${AP}/${FICHE}/chantier-1.jpg`, `${AP}/${FICHE}/chantier-2.jpg`],
      fichiersAVerifier: [`${AD}/identity/1761000000000_abcd1234.jpg (id_document_url)`, `${PP}/logos/1764000000001_ffffffff.png (logo_url)`],
      fichiersDossiersNonParcourus: [`${AP}/${FICHE}/n0/n1/n2/n3/n4/n5/`],
      fichiersNomsRefusesNombre: 1,
      fichiersNomsRefusesDossiers: [`${AP}/${FICHE}/`],
      fichiersSessionsSuiviNonVerifiees: [`${SUIVI}/${jetonSuivi(1)}.json`],
    })
    const envoye = enveloppes.map((corps) => (typeof corps === 'string' ? corps : new TextDecoder().decode(corps))).join('\n')
    expect(envoye).not.toMatch(/\[Object\]|\[Array\]/)
    expect(envoye).not.toContain(ARTISAN.email)
    expect(envoye).not.toContain(NOM)
  })

  it('restes nombreux : chaque donnée complémentaire sous 16 ko, l’ensemble sous 256 ko, les listes longues coupées et la coupure dite', async () => {
    // 150 photos de chantier dont l'effacement est refusé, 330 sessions de suivi (le plafond d'appels en laisse).
    for (let i = 0; i < 150; i += 1) poserObjetQr(AP, `${FICHE}/photo-${String(i).padStart(3, '0')}.jpg`)
    for (let i = 0; i < 330; i += 1) {
      const jeton = jetonSuivi(i)
      poserObjetQr(SUIVI, `${jeton}.json`, { contenu: JSON.stringify({ artisan_user_id: ARTISAN.id, artisan_nom: NOM }) })
      poserObjetQr(SUIVI, `proprietaires/${ARTISAN.id}/${jeton}`, { contenu: '{}' })
    }
    stockageQr.echecs.push({ op: 'remove', seau: AP })

    const res = await supprimer()
    expect(res.status).toBe(207)

    const [evenement] = (await evenementsEnvoyes()).filter((e) => e.exception?.values?.[0]?.value === 'Suppression de compte RGPD incomplète')
    const extra = evenement.extra ?? {}
    for (const [cle, valeur] of Object.entries(extra)) expect(octets(valeur), cle).toBeLessThan(16_000)
    expect(octets(extra)).toBeLessThan(256_000)
    const enEchec = extra.fichiersEnEchec as string[]
    expect(enEchec).toHaveLength(101)
    expect(enEchec[100]).toBe('… et 50 de plus, non listés')
    const sessions = extra.fichiersSessionsSuiviNonVerifiees as string[]
    expect(sessions).toHaveLength(101)
    expect(sessions[100]).toMatch(/^… et \d+ de plus, non listés$/)
    expect(sessions.slice(0, 100).every((s) => /^tracking\/TRK-\d{32}\.json$/.test(s))).toBe(true)
    const envoye = enveloppes.map((corps) => (typeof corps === 'string' ? corps : new TextDecoder().decode(corps))).join('\n')
    expect(envoye).not.toMatch(/\[Object\]|\[Array\]/)
    expect(envoye).not.toContain(NOM)
  })
})
