// @vitest-environment node
// tests/api/administrateur-judiciaire-outils-pseudonymes.test.ts
//
// Route des outils IA de la succursale Administrateur judiciaire, chemin réel (lib/claude non simulé, seul `fetch` est
// remplacé). Décision du 18/12/2026 : les pseudonymes sont posés dans le navigateur ; le serveur ne pseudonymise plus
// et ne rétablit aucun nom. Il exige le marqueur de protocole (sinon 400, sans appel au modèle ni trace) ; son masquage
// (e-mails, téléphones, IBAN) reste. Ni la trace Langfuse ni le journal ne reçoivent de texte.
// Tous les noms sont inventés pour ce test. Clés factices seulement.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { installerFetchIA, poserCles, reponseClaude, versClaude, type AppelIA } from '../helpers/faux-fournisseurs-ia'
import { ANTHROPIC_API_URL } from '@/lib/constants'
import { CAB } from './acces-aj-cas'

const h = vi.hoisted(() => ({
  traces: [] as Array<Record<string, unknown>>,
  reponse: '',
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/env', async () => (await import('../helpers/faux-fournisseurs-ia')).envAvecWorkersAI())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
// Titulaire du cabinet fictif CAB, inscrit dans la liste AJ_CABINETS_AUTORISES posée avant chaque essai (accès réservé
// au cabinet, lib/administrateur-judiciaire/acces-cabinet-serveur.ts).
vi.mock('@/lib/supabase-server-component', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: CAB, email: 'titulaire@example.com', app_metadata: { role: 'syndic' } } } }) },
  })),
}))
vi.mock('@/lib/langfuse', () => ({
  traceAgent: (parametres: Record<string, unknown>, appel: () => Promise<unknown>) => {
    h.traces.push(parametres)
    return appel()
  },
}))

const { logger } = await import('@/lib/logger')
const { POST } = await import('@/app/api/administrateur-judiciaire/outils/route')

const requete = (corps: unknown) =>
  new NextRequest('http://localhost/api/administrateur-judiciaire/outils', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  })

/** Système et messages envoyés à Anthropic, en un seul texte. */
const envoye = (appels: AppelIA[]) => {
  const [envoi] = versClaude(appels)
  expect(envoi).toBeDefined()
  const systeme = (envoi.corps.system as Array<{ text: string }>).map((bloc) => bloc.text).join('\n')
  return { systeme, corps: envoi.corps, texte: `${systeme}\n${JSON.stringify(envoi.corps.messages)}` }
}

const journal = () => [logger.error, logger.warn, logger.info].flatMap((espion) => vi.mocked(espion).mock.calls)

let remettreCles: () => void
let appels: AppelIA[]

beforeEach(() => {
  h.traces = []
  h.reponse = ''
  vi.mocked(logger.error).mockClear()
  vi.mocked(logger.warn).mockClear()
  vi.mocked(logger.info).mockClear()
  remettreCles = poserCles()
  // Liste fermée simulée (lue par getSecret, réel ici : process.env d'abord).
  vi.stubEnv('AJ_CABINETS_AUTORISES', CAB)
  vi.stubEnv('AJ_CABINETS_IA_TEXTE', CAB)
  vi.stubEnv('AJ_CABINETS_IA_PIECES', CAB)
  appels = installerFetchIA((url) => {
    if (url === ANTHROPIC_API_URL) return reponseClaude(h.reponse)
    throw new Error(`fetch inattendu : ${url}`)
  })
})

afterEach(() => {
  remettreCles()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('facture')]).toString('base64')}`

/** Corps tels que le navigateur les envoie : pseudonymes posés, marqueur présent. */
const DEVIS = {
  pseudonymes: 1,
  tache: 'analyse-devis',
  texte: [
    'DEVIS n° D-2026-118 — Prestataire 1, SIRET 123 456 789 00012, gérant : M. Personne 1',
    'Client : Copropriétaire 1 ou Copropriétaire 2, occupante du lot 3, joignable au 06 12 34 56 78',
    'Réfection de la couverture : 120 m² × 95,00 € HT = 11 400,00 € HT',
  ].join('\n'),
}
const PV = {
  pseudonymes: 1,
  tache: 'redaction-pv',
  copropriete: 'Le Clos des Vignes',
  resolutions: ['Approbation des comptes 2025', 'Élection de Personne 2 comme président de séance'],
  contexte: { copropriete: { nom: 'Le Clos des Vignes', mandat: { motif: 'Requête de Copropriétaire 1, copropriétaire', tribunal: 'TJ Lyon' } } },
}
const FACTURE = { pseudonymes: 1, tache: 'saisie-facture', fichier: PNG, nomFichier: 'Facture fuite Copropriétaire 1.png', coproprietes: [{ nom: 'Le Clos des Vignes' }] }

describe('/api/administrateur-judiciaire/outils — le serveur contrôle, il ne pseudonymise plus', () => {
  it('sans le marqueur de protocole (page ancienne restée ouverte) : 400, aucun appel au modèle, aucune trace', async () => {
    for (const corps of [DEVIS, PV, FACTURE]) {
      const { pseudonymes: _marqueur, ...sansMarqueur } = corps
      for (const essai of [sansMarqueur, { ...sansMarqueur, pseudonymes: 0 }, { ...sansMarqueur, pseudonymes: '1' }]) {
        const res = await POST(requete(essai))
        expect(res.status).toBe(400)
        expect(await res.json()).toEqual({ error: 'pseudonymes_absents' })
      }
    }
    expect(appels).toEqual([])
    expect(h.traces).toEqual([])
  })

  it('analyse de devis : pseudonymes transmis tels quels, réponse rendue avec ses pseudonymes, téléphone masqué puis rétabli', async () => {
    appels = installerFetchIA((_url, corps) =>
      reponseClaude(`## Synthèse\nDevis de Prestataire 1 pour Copropriétaire 1 ; signé par M. Personne 1 (${/<phone:[0-9a-f]{8}>/.exec(JSON.stringify(corps))?.[0] ?? 'jeton absent'}).`),
    )
    const res = await POST(requete(DEVIS))
    expect(res.status).toBe(200)
    // Le serveur ne rétablit aucun nom (il n'en connaît aucun) : le navigateur s'en charge.
    expect((await res.json()).text).toBe('## Synthèse\nDevis de Prestataire 1 pour Copropriétaire 1 ; signé par M. Personne 1 (06 12 34 56 78).')

    const { systeme, texte: tout } = envoye(appels)
    expect(tout).not.toContain('06 12 34 56 78')
    // « M. Personne 1 » passe tel quel : la règle « civilité + nom » ne tourne plus sur le serveur.
    expect(tout).toContain('DEVIS n° D-2026-118 — Prestataire 1, SIRET 123 456 789 00012, gérant : M. Personne 1')
    expect(tout).toContain('Client : Copropriétaire 1 ou Copropriétaire 2, occupante du lot 3')
    expect(systeme).toMatch(/« Copropriétaire 1 », « Prestataire 2 », « Personne 3 »/)
    expect(tout).not.toContain('"pseudonymes"')
  })

  it('projet de PV : contexte et résolutions transmis tels quels, PV rendu avec ses pseudonymes', async () => {
    h.reponse = '## Bureau de séance\nPrésident : Personne 2 [À COMPLÉTER : confirmer]. Mandat sur requête de Copropriétaire 1.'
    const res = await POST(requete(PV))
    expect(res.status).toBe(200)
    expect((await res.json()).text).toBe(h.reponse)

    const { systeme, texte: tout } = envoye(appels)
    expect(systeme).toContain('Requête de Copropriétaire 1, copropriétaire')
    expect(tout).toContain('Élection de Personne 2 comme président de séance')
    expect(tout).toContain('Le Clos des Vignes')
    expect(systeme).toMatch(/pseudonymes/)
  })

  it('lecture de facture : nom du fichier transmis tel quel, champs lus rendus avec leurs pseudonymes', async () => {
    h.reponse = JSON.stringify({
      fournisseur: 'Plomberie Centrale',
      siret: '12345678900012',
      numero: 'FAC-2026-077',
      date: '2026-05-28',
      montant_ht: 1000,
      tva: 100,
      montant_ttc: 1100,
      copropriete_probable: 'Le Clos des Vignes',
      compte_charge_suggere: '615 — Entretien et petites réparations',
      libelle: 'Fuite chez Copropriétaire 1',
    })
    const res = await POST(requete(FACTURE))
    expect(res.status).toBe(200)
    expect((await res.json()).facture.libelle).toBe('Fuite chez Copropriétaire 1')
    expect(envoye(appels).texte).toContain('Facture fuite Copropriétaire 1.png')
  })

  it('jeton d’e-mail posé par le navigateur : inconnu du serveur, transmis et rendu tel quel', async () => {
    h.reponse = 'Écrire à <email:0a1b2c3d>.'
    const res = await POST(requete({ ...DEVIS, texte: 'Devis — contact : <email:0a1b2c3d>' }))
    expect((await res.json()).text).toBe('Écrire à <email:0a1b2c3d>.')
    expect(envoye(appels).texte).toContain('contact : <email:0a1b2c3d>')
  })

  it('un pseudonyme allonge le texte : marge au-delà des longueurs coupées par les écrans', async () => {
    h.reponse = 'Réponse.'
    expect((await POST(requete({ ...DEVIS, texte: 'x'.repeat(31_500) }))).status).toBe(200)
    expect((await POST(requete({ ...DEVIS, texte: 'x'.repeat(32_001) }))).status).toBe(400)
    expect((await POST(requete({ ...PV, resolutions: ['x'.repeat(380)] }))).status).toBe(200)
    expect((await POST(requete({ ...PV, resolutions: ['x'.repeat(401)] }))).status).toBe(400)
  })

  it('ni la trace Langfuse ni le journal ne reçoivent de texte', async () => {
    h.reponse = 'Réponse.'
    await POST(requete(DEVIS))
    await POST(requete(PV))
    expect(h.traces).toHaveLength(2)
    expect(h.traces.every((trace) => trace.metadonneesSeules === true && trace.prompt === undefined)).toBe(true)
    expect(JSON.stringify([h.traces, journal()])).not.toMatch(/Copropriétaire \d|Personne \d|Prestataire \d|Clos des Vignes|06 12/)
  })
})
