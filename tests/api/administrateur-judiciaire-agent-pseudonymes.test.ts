// @vitest-environment node
// tests/api/administrateur-judiciaire-agent-pseudonymes.test.ts
//
// Route des agents IA de la succursale Administrateur judiciaire, chemin réel (lib/claude non simulé, seul `fetch` est
// remplacé). Décision du 18/12/2026 : les pseudonymes sont posés dans le navigateur ; le serveur ne pseudonymise plus
// et ne rétablit aucun nom. Il contrôle : marqueur de protocole obligatoire, champs de nom du contexte au format d'un
// pseudonyme ; sinon 400, sans appel au modèle ni trace. Son masquage (téléphones, IBAN, adresses, e-mails) reste.
// Tous les noms sont inventés pour ce test. Clés factices seulement.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { installerFetchIA, poserCles, reponseClaude, versClaude, type AppelIA } from '../helpers/faux-fournisseurs-ia'
import { ANTHROPIC_API_URL } from '@/lib/constants'
import { CAB } from './acces-aj-cas'

const h = vi.hoisted(() => ({
  traces: [] as Array<Record<string, unknown>>,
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
const { POST } = await import('@/app/api/administrateur-judiciaire/agent/route')

/** Contexte tel que le navigateur l'envoie : pseudonymes posés, numéro de téléphone encore en clair. */
const CONTEXTE = {
  dateDuJour: '2026-06-04',
  coproprieteSelectionnee: "Les Jardins d'Ondine",
  coproprietes: [{ code: 'JO', nom: "Les Jardins d'Ondine", lots: 40 }],
  coproprietairesDebiteurs: [
    { nom: 'Copropriétaire 1', lot: '12', copropriete: "Les Jardins d'Ondine", solde: -4200, statut: 'Mise en demeure' },
    { nom: 'Copropriétaire 2', lot: '14', copropriete: "Les Jardins d'Ondine", solde: -1800, statut: 'Relance' },
    { nom: 'Copropriétaire 3', lot: '3', copropriete: "Les Jardins d'Ondine", solde: -950, statut: 'Relance' },
  ],
  dossiersImpayes: [{ debiteur: 'Copropriétaire 1', montant: 4200, statut: 'Action en justice' }, { debiteur: null, montant: 10, statut: 'Amiable' }],
  prestataires: [{ nom: 'Prestataire 1', metier: 'Couvreur', ville: 'Rocheville', note: 4 }],
  contrats: [{ copropriete: "Les Jardins d'Ondine", prestataire: 'Prestataire 1', type: 'Entretien toiture' }, { copropriete: null, prestataire: '—' }],
  ecransDemonstration: { ordresDeService: [{ presta: 'Prestataire 2', objet: 'Fuite' }] },
  notificationsRecentes: [{ titre: 'Appel', description: 'Appel de Personne 1 (occupante du lot 3), joignable au 06 12 34 56 78' }],
}

const CORPS = {
  pseudonymes: 1,
  agent: 'lea',
  message: 'Où en est le recouvrement de Copropriétaire 3 ? Et celui de M. Copropriétaire 1 ou Copropriétaire 2 ?',
  historique: [
    { role: 'user', content: 'Qui doit le plus ?' },
    { role: 'assistant', content: 'Copropriétaire 1 (lot 12) : 4 200 €. Prestataire 1 intervient jeudi.' },
  ],
  contexte: CONTEXTE,
}

/** Réponse du modèle : il ne connaît que les pseudonymes, et recopie le jeton du téléphone. */
const reponseModele = (jeton: string) => `**Copropriétaire 3** doit 950 € (relance). Personne 1 est joignable au ${jeton}.`

const requete = (corps: unknown) =>
  new NextRequest('http://localhost/api/administrateur-judiciaire/agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  })

const journal = () => [logger.error, logger.warn, logger.info].flatMap((espion) => vi.mocked(espion).mock.calls)

let remettreCles: () => void
let appels: AppelIA[]

beforeEach(() => {
  h.traces = []
  vi.mocked(logger.error).mockClear()
  vi.mocked(logger.warn).mockClear()
  vi.mocked(logger.info).mockClear()
  remettreCles = poserCles()
  // Liste fermée simulée (lue par getSecret, réel ici : process.env d'abord).
  vi.stubEnv('AJ_CABINETS_AUTORISES', CAB)
  vi.stubEnv('AJ_CABINETS_IA_TEXTE', CAB)
  appels = installerFetchIA((url, corps) => {
    if (url !== ANTHROPIC_API_URL) throw new Error(`fetch inattendu : ${url}`)
    return reponseClaude(reponseModele(/<phone:[0-9a-f]{8}>/.exec(JSON.stringify(corps))?.[0] ?? 'jeton absent'))
  })
})

afterEach(() => {
  remettreCles()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('/api/administrateur-judiciaire/agent — le serveur contrôle, il ne pseudonymise plus', () => {
  it('sans le marqueur de protocole (page ancienne restée ouverte) : 400, aucun appel au modèle, aucune trace', async () => {
    const { pseudonymes: _marqueur, ...sansMarqueur } = CORPS
    for (const corps of [sansMarqueur, { ...sansMarqueur, pseudonymes: 0 }, { ...sansMarqueur, pseudonymes: true }, { ...sansMarqueur, pseudonymes: '1' }]) {
      const res = await POST(requete(corps))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'pseudonymes_absents' })
    }
    expect(appels).toEqual([])
    expect(h.traces).toEqual([])
  })

  it('champ de nom du contexte en clair : 400, aucun appel au modèle, et le journal ne recopie pas la valeur', async () => {
    const enClair: Array<Record<string, unknown>> = [
      { coproprietairesDebiteurs: [{ nom: 'Ondine Kervaliec', solde: -4200 }] },
      { dossiersImpayes: [{ debiteur: 'Kervaliec' }] },
      { prestataires: [{ nom: 'Atelier Brumaire SARL' }] },
      { contrats: [{ prestataire: 'Atelier Brumaire SARL' }] },
      { ecransDemonstration: { ordresDeService: [{ presta: 'Atelier Brumaire SARL' }] } },
      // Un pseudonyme suivi d'un nom, ou un rôle sans numéro, n'est pas au format.
      { coproprietairesDebiteurs: [{ nom: 'Copropriétaire 1 Kervaliec' }] },
      { coproprietairesDebiteurs: [{ nom: 'Copropriétaire' }] },
      { coproprietairesDebiteurs: [{ nom: 'Copropriétaire 1' }, { nom: 'Mme Kervaliec' }] },
    ]
    for (const contexte of enClair) {
      const res = await POST(requete({ ...CORPS, contexte }))
      expect(res.status, JSON.stringify(Object.keys(contexte))).toBe(400)
      expect(await res.json()).toEqual({ error: 'noms_en_clair' })
    }
    expect(appels).toEqual([])
    expect(h.traces).toEqual([])
    expect(journal().length).toBeGreaterThan(0)
    expect(JSON.stringify(journal())).not.toMatch(/kervaliec|brumaire/i)
  })

  it('champ de nom nul, sans lettre, pseudonyme ou « A ou B » : accepté', async () => {
    const contexte = {
      coproprietairesDebiteurs: [{ nom: 'Copropriétaire 3' }, { nom: 'Copropriétaire 1 ou Copropriétaire 2' }, { nom: null }, { nom: '—' }, { nom: '' }, {}],
      dossiersImpayes: [{ debiteur: 'Personne 12' }],
      prestataires: [{ nom: 'Prestataire 2' }],
      contrats: 'pas une liste',
    }
    expect((await POST(requete({ ...CORPS, contexte }))).status).toBe(200)
    expect((await POST(requete({ pseudonymes: 1, agent: 'fixy', message: 'Bonjour' }))).status).toBe(200)
  })

  it('corps déjà pseudonymisé : transmis tel quel au modèle ; la réponse garde ses pseudonymes, les jetons du serveur sont rétablis', async () => {
    const res = await POST(requete(CORPS))
    expect(res.status).toBe(200)
    // Le serveur ne rétablit aucun nom (il n'en connaît aucun) : le navigateur s'en charge.
    expect((await res.json()).text).toBe('**Copropriétaire 3** doit 950 € (relance). Personne 1 est joignable au 06 12 34 56 78.')

    const [envoi] = versClaude(appels)
    expect(envoi).toBeDefined()
    expect(JSON.stringify(envoi.corps)).not.toContain('06 12 34 56 78')
    const systeme = (envoi.corps.system as Array<{ text: string }>).map((bloc) => bloc.text).join('\n')
    expect(systeme).toContain('"nom": "Copropriétaire 3"')
    expect(systeme).toContain('"prestataire": "Prestataire 1"')
    expect(systeme).toContain('Appel de Personne 1 (occupante du lot 3)')
    expect(systeme).toContain("Les Jardins d'Ondine")
    expect(systeme).toMatch(/pseudonymes/)
    expect(systeme).not.toContain('"pseudonymes": 1')

    // « M. Copropriétaire 1 » passe tel quel : la règle « civilité + nom » ne tourne plus sur le serveur.
    const messages = envoi.corps.messages as Array<{ role: string; content: string }>
    expect(messages.map((m) => m.content)).toEqual([CORPS.historique[0].content, CORPS.historique[1].content, CORPS.message])
  })

  it('jeton d’e-mail posé par le navigateur : inconnu du serveur, transmis et rendu tel quel', async () => {
    appels = installerFetchIA(() => reponseClaude('Écrire à <email:0a1b2c3d>.'))
    const res = await POST(requete({ ...CORPS, message: 'Comment joindre <email:0a1b2c3d> ?' }))
    expect((await res.json()).text).toBe('Écrire à <email:0a1b2c3d>.')
    const messages = versClaude(appels)[0].corps.messages as Array<{ content: string }>
    expect(messages.at(-1)?.content).toBe('Comment joindre <email:0a1b2c3d> ?')
  })

  it('trace Langfuse : des métadonnées seulement, aucun texte', async () => {
    await POST(requete(CORPS))
    expect(h.traces).toHaveLength(1)
    expect(h.traces[0].prompt).toBeUndefined()
    expect(h.traces[0].metadonneesSeules).toBe(true)
    expect(JSON.stringify(h.traces)).not.toMatch(/Copropriétaire \d|Jardins|06 12/)
  })
})
