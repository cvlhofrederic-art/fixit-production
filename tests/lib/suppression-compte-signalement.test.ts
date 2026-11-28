// @vitest-environment node
// tests/lib/suppression-compte-signalement.test.ts
//
// Signalement au support d'une suppression de compte incomplète (lib/suppression-compte-signalement.ts), relectures
// adverses du 28/11/2026 : l'alerte Sentry de la réponse 207 ne part pas du Worker, et la page publique promet pourtant
// que l'équipe efface à la main, dans les 30 jours, ce qui reste. Vérifié ici :
// - le canal marche avec le Worker tel que wrangler.toml le configure : node:https et node:http sont ceux que wrangler
//   4.149 y met (unenv defineEnv et preset Cloudflare, avec la date et les drapeaux de compatibilité lus dans
//   wrangler.toml : aujourd'hui le module de remplacement d'unenv, dont request lève) ; le VRAI lib/email.ts et le VRAI
//   client Resend envoient alors le signalement par fetch (simulé, aucune requête réseau) ; ce Worker est bien celui du
//   déploiement : unenv et @cloudflare/unenv-preset aux versions que déclare wrangler, et le wrangler de l'étape de
//   déploiement (wranglerVersion de deploy-cloudflare.yml) celui de package.json ;
// - contre-épreuve : avec ces mêmes modules, le transport serveur de Sentry (makeNodeTransport de @sentry/node, celui
//   de sentry.server.config.ts) ne peut rien envoyer : l'enveloppe est perdue ;
// - le message : identifiants, échéance des 30 jours, chaque reste avec ce qu'il faut en faire, jamais rien d'autre ;
// - un envoi refusé, sans clé ou trop long rend false (la route le journalise), sans jamais faire attendre la réponse
//   plus que le délai.
// Données fictives.

import https from 'node:https'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))

const {
  DELAI_EFFACEMENT_JOURS,
  dateJour,
  echeanceEffacement,
  messageSignalement,
  signalerSuppressionIncomplete,
} = await import('@/lib/suppression-compte-signalement')
type Signalement = Parameters<typeof messageSignalement>[0]

// ── Le Worker tel que wrangler.toml le configure ──
const toml = readFileSync(join(process.cwd(), 'wrangler.toml'), 'utf8')
const compatibilite = {
  compatibilityDate: /^compatibility_date\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? '',
  compatibilityFlags: JSON.parse(/^compatibility_flags\s*=\s*(\[[^\]]*\])/m.exec(toml)?.[1] ?? '[]') as string[],
}
const { defineEnv } = await import('unenv')
const { getCloudflarePreset } = await import('@cloudflare/unenv-preset')
// Même composition que wrangler 4.149 (plugin hybrid-nodejs_compat) : le module que le Worker reçoit pour chaque nom.
const { alias } = defineEnv({ presets: [getCloudflarePreset(compatibilite)], npmShims: true }).env
type ModuleHttp = Pick<typeof https, 'request' | 'get'>
const charger = async (nom: string): Promise<ModuleHttp> => {
  const charge = await import(/* @vite-ignore */ alias[nom] ?? nom) as ModuleHttp & { default?: ModuleHttp }
  return charge.default ?? charge
}
const httpsDuWorker = await charger('node:https')
const httpDuWorker = await charger('node:http')
/** node:https du Worker natif (date ≥ 2025-08-15 ou drapeau enable_nodejs_http_modules) : rien à remplacer. */
const httpsNatif = httpsDuWorker.request === https.request

/**
 * Remplace request et get de node:https et node:http par ceux du Worker, pour tout le processus : modules CommonJS, et
 * liaisons des modules ES (import * as https, comme le SDK de Sentry) par syncBuiltinESMExports.
 */
function simulerLeWorker(): void {
  for (const [natif, duWorker] of [[https, httpsDuWorker], [http, httpDuWorker]] as const) {
    for (const methode of ['request', 'get'] as const) {
      if (duWorker[methode] !== natif[methode]) vi.spyOn(natif, methode).mockImplementation(duWorker[methode] as never)
    }
  }
  syncBuiltinESMExports()
}

const SUPPRIME_LE = new Date('2026-11-28T10:15:00Z')
const COMPTE = '0a000000-0000-4000-8000-000000000001'
const FICHE = '0a000000-0000-4000-8000-0000000000f1'
const SOCIETE = '0d000000-0000-4000-8000-000000000001'

const signalement = (surcharge: Partial<Signalement> = {}): Signalement => ({
  compte: COMPTE,
  fiche: FICHE,
  tables: [],
  fichiers: { fichiersRestants: 1, fichiersEnEchec: [`artisan-photos/${FICHE}/chantier.jpg`] },
  supprimeLe: SUPPRIME_LE,
  ...surcharge,
})

/** Appels faits à fetch : adresse, méthode et corps JSON. */
const appelsFetch: Array<{ adresse: string; methode: string; corps: Record<string, unknown> }> = []
let reponseResend: () => Promise<Response> = async () => Response.json({ id: 'courriel-exemple' })

beforeEach(() => {
  appelsFetch.length = 0
  reponseResend = async () => Response.json({ id: 'courriel-exemple' })
  vi.stubEnv('RESEND_API_KEY', 're_cle_de_test')
  vi.stubGlobal('fetch', vi.fn(async (adresse: string | URL, init?: RequestInit) => {
    appelsFetch.push({ adresse: String(adresse), methode: init?.method ?? 'GET', corps: JSON.parse(String(init?.body ?? '{}')) })
    return reponseResend()
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('canal du signalement, avec le Worker de wrangler.toml', () => {
  it('le preset de wrangler est bien lu : date et drapeaux de wrangler.toml', () => {
    expect(compatibilite.compatibilityDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(compatibilite.compatibilityFlags).toContain('nodejs_compat')
    expect(typeof httpsDuWorker.request).toBe('function')
  })

  // Contrôle final du 28/11/2026 : ce test reconstruit le Worker avec unenv et @cloudflare/unenv-preset, que package.json
  // ne déclare pas (dépendances de wrangler). S'ils, ou le wrangler du déploiement, changeaient, il simulerait un autre
  // Worker que celui qui tourne, sans échouer.
  it('simule le Worker du déploiement : unenv et le preset aux versions de wrangler, wrangler du déploiement = celui du dépôt', () => {
    const json = (chemin: string) => JSON.parse(readFileSync(join(process.cwd(), chemin), 'utf8')) as {
      version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string>
    }
    const wrangler = json('node_modules/wrangler/package.json')
    for (const paquet of ['unenv', '@cloudflare/unenv-preset']) {
      const attendue = wrangler.dependencies?.[paquet]
      expect(attendue, paquet).toMatch(/^\d+\.\d+\.\d+/)
      expect(json(`node_modules/${paquet}/package.json`).version, paquet).toBe(attendue)
    }
    // wranglerVersion de l'étape de déploiement : la version de wrangler de package.json, celle qu'installe le dépôt.
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/deploy-cloudflare.yml'), 'utf8')
    const deploiement = /^\s*wranglerVersion:\s*"([^"]+)"/m.exec(workflow)?.[1]
    const declaree = json('package.json').devDependencies?.wrangler ?? json('package.json').dependencies?.wrangler
    expect(declaree).toMatch(/^\^?\d+\.\d+\.\d+$/)
    expect(deploiement).toBe(declaree?.replace(/^\^/, ''))
    expect(wrangler.version).toBe(deploiement)
  })

  it('le signalement part par fetch vers l’API de Resend, au support, avec son texte ; node:https et node:http jamais appelés', async () => {
    simulerLeWorker()
    expect(await signalerSuppressionIncomplete(signalement())).toBe(true)
    expect(appelsFetch).toHaveLength(1)
    const [appel] = appelsFetch
    expect(appel.adresse).toBe('https://api.resend.com/emails')
    expect(appel.methode).toBe('POST')
    expect(appel.corps.to).toEqual(['contact@vitfix.io'])
    expect(appel.corps.subject).toBe('[RGPD] Suppression de compte incomplète : à effacer au plus tard le 28/12/2026')
    expect(String(appel.corps.text)).toContain(`Compte : ${COMPTE}`)
    expect(String(appel.corps.text)).toContain(`- artisan-photos/${FICHE}/chantier.jpg`)
    expect(String(appel.corps.html)).toContain(`Compte : ${COMPTE}`)
    if (!httpsNatif) {
      for (const methode of ['request', 'get'] as const) {
        expect(vi.mocked(https[methode]), `https.${methode}`).not.toHaveBeenCalled()
        expect(vi.mocked(http[methode]), `http.${methode}`).not.toHaveBeenCalled()
      }
    }
  })

  it.skipIf(httpsNatif)('contre-épreuve : avec le même node:https, le transport serveur de Sentry ne peut rien envoyer', async () => {
    simulerLeWorker()
    const { makeNodeTransport } = await import('@sentry/node')
    const { createEnvelope } = await import('@sentry/core')
    const pertes: string[] = []
    // Adresse locale : même si la simulation ne prenait pas, aucune requête ne sortirait du poste.
    const transport = makeNodeTransport({
      url: 'https://127.0.0.1:9/api/0/envelope/?sentry_key=0123456789abcdef0123456789abcdef&sentry_version=7',
      recordDroppedEvent: (raison: string, categorie: string) => { pertes.push(`${raison}/${categorie}`) },
    } as Parameters<typeof makeNodeTransport>[0])
    const enveloppe = createEnvelope({ event_id: '0'.repeat(32), sent_at: SUPPRIME_LE.toISOString() }, [
      [{ type: 'event' }, { event_id: '0'.repeat(32), message: 'Suppression de compte RGPD incomplète' }],
    ] as never)
    await expect(transport.send(enveloppe)).rejects.toThrow('[unenv] https.request is not implemented yet!')
    expect(pertes).toEqual(['network_error/error'])
  })
})

describe('envoi : refusé, sans clé ou trop long → false, sans attendre plus que le délai', () => {
  it('service d’e-mail qui refuse (500) : false', async () => {
    reponseResend = async () => Response.json({ name: 'application_error', message: 'panne' }, { status: 500 })
    expect(await signalerSuppressionIncomplete(signalement())).toBe(false)
    expect(appelsFetch).toHaveLength(1)
  })

  it('clé du service d’e-mail absente : false, aucun appel', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    expect(await signalerSuppressionIncomplete(signalement())).toBe(false)
    expect(appelsFetch).toEqual([])
  })

  it('service d’e-mail qui ne répond pas : false au bout du délai', async () => {
    reponseResend = () => new Promise<Response>(() => undefined)
    const debut = Date.now()
    expect(await signalerSuppressionIncomplete(signalement(), 40)).toBe(false)
    expect(Date.now() - debut).toBeLessThan(2_000)
  })
})

describe('message au support', () => {
  it('objet et échéance : 30 jours après la suppression, en JJ/MM/AAAA', () => {
    expect(DELAI_EFFACEMENT_JOURS).toBe(30)
    expect(dateJour(echeanceEffacement(SUPPRIME_LE))).toBe('28/12/2026')
    expect(messageSignalement(signalement()).sujet).toBe('[RGPD] Suppression de compte incomplète : à effacer au plus tard le 28/12/2026')
  })

  it('identifiants, tables, chaque liste de restes sous ce qu’il faut en faire, et la consigne d’effacer le message', () => {
    const { texte } = messageSignalement(signalement({
      societe: SOCIETE,
      fiche: null,
      tables: ['services', 'bookings'],
      fichiers: {
        fichiersRestants: 9,
        fichiersEnEchec: ['artisan-documents/a.pdf'],
        fichiersHorsPlafond: ['artisan-photos/b.jpg'],
        fichiersAVerifier: ['profile-photos/logos/c.png (logo_url)'],
        fichiersDossiersNonParcourus: ['artisan-photos/d/'],
        fichiersNomsRefusesNombre: 2,
        fichiersNomsRefusesDossiers: ['artisan-photos/e/'],
        fichiersSessionsSuiviNonVerifiees: ['tracking/TRK-1.json'],
      },
    }))
    const lignes = texte.split('\n')
    for (const attendue of [
      `Compte : ${COMPTE}`, 'Fiche : aucune', `Société du salarié (compte du gérant) : ${SOCIETE}`,
      'Tables à vider pour ce compte : services, bookings', 'Fichiers restés dans le stockage : 9',
      'Objets au nom refusé par le contrôle des chemins : 2', 'Suppression du compte : 28/11/2026 à 10:15 (UTC)',
      '- artisan-documents/a.pdf', '- artisan-photos/b.jpg', '- profile-photos/logos/c.png (logo_url)', '- artisan-photos/d/',
      '- artisan-photos/e/', '- tracking/TRK-1.json',
      'Ce message porte les identifiants d’un compte supprimé : effacez-le une fois la suppression terminée.',
    ]) expect(lignes, attendue).toContain(attendue)
    // Chaque liste sous son titre : la consigne qui précède dit quoi faire de ces chemins.
    const titreDe = (entree: string) => lignes[lignes.indexOf(entree) - 1]
    expect(titreDe('- artisan-documents/a.pdf')).toMatch(/à effacer tels quels :$/)
    expect(titreDe('- profile-photos/logos/c.png (logo_url)')).toMatch(/ne jamais les effacer sans la vérification de la procédure :$/)
    expect(titreDe('- tracking/TRK-1.json')).toMatch(/n’effacer une session que si son champ artisan_user_id est le compte, puis son entrée :$/)
    expect(texte).not.toMatch(/undefined|null|\[object/)
    expect(texte).not.toContain('Erreur inattendue')
  })

  it('sans société, sans reste de fichier, avec une fiche : ni ligne de société, ni ligne de fichiers', () => {
    const { texte } = messageSignalement(signalement({ tables: ['services'], fichiers: undefined }))
    expect(texte).toContain(`Fiche : ${FICHE}`)
    expect(texte).toContain('Tables à vider pour ce compte : services')
    expect(texte).not.toContain('Société du salarié')
    expect(texte).not.toContain('Fichiers restés')
  })

  it('erreur inattendue : le message dit que ce qui reste n’est pas connu, et comment le retrouver', () => {
    const { texte } = messageSignalement(signalement({ fichiers: undefined, erreurInattendue: true }))
    expect(texte).toContain('Tables à vider pour ce compte : aucune')
    expect(texte).toContain('Erreur inattendue après la suppression du compte : ce qui reste n’est pas connu. Relancer la requête 1')
  })

  // Quatrième passe du 28/11/2026 : ni la réponse de la suppression du compte ni sa relecture ne sont arrivées ; le compte
  // a peut-être été supprimé, rien d'autre ne l'est. Le message ne dit jamais que le compte est supprimé.
  it('suppression non confirmée : vérifier d’abord si le compte existe encore, puis les requêtes 3 et 1 ; jamais « le compte est supprimé »', () => {
    const { sujet, texte } = messageSignalement(signalement({ fichiers: undefined, suppressionNonConfirmee: true }))
    expect(sujet).toBe('[RGPD] Suppression de compte incomplète : à effacer au plus tard le 28/12/2026')
    const lignes = texte.split('\n')
    expect(lignes[0]).toMatch(/^Suppression de compte RGPD non confirmée : /)
    expect(texte).not.toContain('le compte est supprimé')
    expect(lignes).toContain('Demande de suppression : 28/11/2026 à 10:15 (UTC)')
    expect(lignes).toContain(`Compte : ${COMPTE}`)
    expect(texte).toContain('Suppression non confirmée : vérifier d’abord si le compte existe encore (Supabase → Authentication → Users).')
    expect(texte).toContain('requête 3 (tables sans lien de cascade), requête 1 (fichiers restés sous les dossiers du compte)')
    // Le message par défaut, lui, reste celui d'un compte supprimé.
    expect(messageSignalement(signalement()).texte.split('\n')[0]).toMatch(/^Suppression de compte RGPD incomplète : le compte est supprimé/)
  })

  // Relecture adverse du 28/11/2026 (reprise de la quatrième passe) : l'e-mail d'une suppression non confirmée disait
  // « Tables à vider pour ce compte : aucune » puis demandait la requête 3, et ne portait pas le relevé des fichiers : un
  // fichier à vérifier que seules les métadonnées du compte désignaient n'était plus retrouvable si le compte était parti.
  it('suppression non confirmée : toutes les tables de la requête 3 à vider, aucun fichier effacé, et les restes que la requête 1 ne retrouve pas', () => {
    const { texte } = messageSignalement(signalement({
      tables: [],
      suppressionNonConfirmee: true,
      fichiers: {
        fichiersRestants: 3,
        fichiersAVerifier: ['profile-photos/clients/1771000000000_abc123.jpg (user_metadata.profile_photo_url)'],
        fichiersDossiersNonParcourus: ['artisan-photos/d/'],
        fichiersSessionsSuiviNonVerifiees: ['tracking/TRK-1.json'],
      },
    }))
    const lignes = texte.split('\n')
    expect(lignes).toContain('Tables à vider pour ce compte : toutes celles de la requête 3, si le compte n’existe plus')
    expect(lignes).toContain('Fichiers du compte : aucun n’a été effacé ; la requête 1 retrouve ceux de ses dossiers')
    expect(texte).not.toContain('Tables à vider pour ce compte : aucune')
    // Le nombre des restes ne compte pas les fichiers des dossiers du compte, tous restés : il n'est pas donné.
    expect(texte).not.toContain('Fichiers restés dans le stockage')
    const titreDe = (entree: string) => lignes[lignes.indexOf(entree) - 1]
    expect(titreDe('- profile-photos/clients/1771000000000_abc123.jpg (user_metadata.profile_photo_url)')).toMatch(/ne jamais les effacer sans la vérification de la procédure :$/)
    expect(lignes).toContain('- artisan-photos/d/')
    expect(lignes).toContain('- tracking/TRK-1.json')
    expect(texte).toContain('et les restes de fichiers listés ci-dessus, s’il y en a.')
  })

  // Relecture adverse du 28/11/2026, cinquième passe : une suppression non confirmée dont le compte existe encore laissait
  // la fiche publique, téléphone compris, jusqu'à l'intervention du support, et l'e-mail ne le disait pas. La route la
  // dépublie dès la demande ; l'e-mail dit si c'est fait, ou comment la dépublier sans attendre.
  it('suppression non confirmée : l’e-mail dit si la fiche est dépubliée, ou comment la dépublier sans attendre', () => {
    const depubliee = messageSignalement(signalement({ fichiers: undefined, suppressionNonConfirmee: true, ficheDepubliee: true })).texte.split('\n')
    expect(depubliee).toContain('Fiche dépubliée dès la demande (active à false) : la demande de suppression vaut retrait de la fiche, qui n’apparaît plus dans la recherche même si le compte existe encore ; si elle existe encore, elle reste à effacer (requête 3).')
    expect(depubliee.join('\n')).not.toContain('Fiche encore publique')
    const publique = messageSignalement(signalement({ fichiers: undefined, suppressionNonConfirmee: true, ficheDepubliee: false })).texte.split('\n')
    expect(publique).toContain(`Fiche encore publique : sa dépublication (active à false) a échoué ; si le compte existe encore, elle reste visible dans la recherche. La dépublier sans attendre (éditeur SQL, écriture) : update public.profiles_artisan set active = false where id = '${FICHE}';`)
    expect(publique.join('\n')).not.toContain('Fiche dépubliée dès la demande')
    // Sans fiche, ou suppression confirmée (la base dépublie ou efface la fiche) : aucune de ces lignes.
    for (const texte of [
      messageSignalement(signalement({ fiche: null, fichiers: undefined, suppressionNonConfirmee: true, ficheDepubliee: false })).texte,
      messageSignalement(signalement({ ficheDepubliee: false })).texte,
      messageSignalement(signalement({ fichiers: undefined, suppressionNonConfirmee: true })).texte,
    ]) {
      expect(texte).not.toMatch(/Fiche dépubliée dès la demande|Fiche encore publique/)
    }
  })
})
