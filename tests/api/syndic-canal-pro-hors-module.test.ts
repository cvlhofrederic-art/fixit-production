// @vitest-environment node
// tests/api/syndic-canal-pro-hors-module.test.ts — GET /api/syndic/canal-pro : le Canal « Professionnels » de l'espace
// Syndic ne montre plus les ordres de service du module judiciaire ni leur fil (décision du 18/12/2026), dans une
// conversation que le cabinet partage avec le prestataire. Faux PostgREST : filtres, tri et fenêtre réellement appliqués.
// Données fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { COLONNES_PROFILES_ARTISAN, creerFauxPostgrest } from '../helpers/faux-postgrest'
import { CABINET, MARQUE } from '../helpers/jeu-ordres-module'

const h = vi.hoisted(() => ({ base: null as FauxPostgrest | null }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', () => ({
  getAuthUser: vi.fn(async () => ({ id: 'u-gestion', email: 'gestionnaire@example.com', app_metadata: { role: 'syndic' }, user_metadata: {} })),
  isSyndicRole: vi.fn(() => true),
  resolveCabinetId: vi.fn(async () => CABINET),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (table: string) => h.base?.from(table) } }))

const { GET } = await import('@/app/api/syndic/canal-pro/route')

const SYNDIC = 'u-gestion'
const P_MIXTE = 'b0000000-0000-4000-8000-000000000001'
const P_QUESTION = 'b0000000-0000-4000-8000-000000000002'
const P_MODULE_SEUL = 'b0000000-0000-4000-8000-000000000003'
const P_SANS_MARQUE = 'b0000000-0000-4000-8000-000000000004'
const C_MIXTE = 'conv-mixte'
const C_QUESTION = 'conv-question'
const C_MODULE_SEUL = 'conv-module-seul'
const C_SANS_MARQUE = 'conv-sans-marque'

type Ligne = Record<string, unknown>
interface ConversationRendue {
  id: string
  derniereActivite: string | null
  apercu: string
  ordre: { messageId: string; titre: string } | null
  messages: Array<{ id: string; contenu: string; cote: string }>
}

const base = () => h.base as FauxPostgrest
const conversation = (id: string, artisan_id: string, last_message_at: string | null, last_message_preview: string | null): Ligne =>
  ({ id, artisan_id, contact_id: CABINET, contact_type: 'pro', contact_name: 'Cabinet de démonstration', last_message_at, last_message_preview, created_at: '2026-11-01T08:00:00Z' })
const fiche = (artisan_user_id: string, nom: string): Ligne => ({ id: `fiche-${nom}`, cabinet_id: CABINET, artisan_user_id, nom, metier: 'Plombier' })

const message = (id: string, conversation_id: string, sender_id: string, type: string, content: string, metadata: Ligne | null, created_at: string, ordre_mission: Ligne | null = null): Ligne =>
  ({ id, conversation_id, sender_id, type, content, metadata, ordre_mission, created_at })
const ordre = (id: string, conv: string, titre: string, created_at: string, duModule: boolean): Ligne =>
  message(id, conv, SYNDIC, 'ordre_mission', titre,
    { cote: 'donneur_ordre', syndic_mission_id: `mission-${id}`, ...(duModule ? { origine: MARQUE, reference_aj: 'OS-2026-901' } : {}) }, created_at,
    { titre, adresse: 'Résidence Les Tilleuls', date_souhaitee: '2026-12-10', description: titre, urgence: 'normale', statut: 'accepte', syndic_mission_id: `mission-${id}` })
const suite = (id: string, conv: string, prestataire: string, ordreId: string, created_at: string): Ligne =>
  message(id, conv, prestataire, 'system', '✅ Mission acceptée', { cote: 'artisan', ordre_message_id: ordreId }, created_at)
const duPrestataire = (id: string, conv: string, prestataire: string, content: string, created_at: string, metadata: Ligne = { cote: 'artisan' }): Ligne =>
  message(id, conv, prestataire, 'text', content, metadata, created_at)
const duSyndic = (id: string, conv: string, content: string, created_at: string): Ligne =>
  message(id, conv, SYNDIC, 'text', content, { cote: 'donneur_ordre' }, created_at)
const duModule = (id: string, conv: string, content: string, created_at: string): Ligne =>
  message(id, conv, SYNDIC, 'text', content, { cote: 'donneur_ordre', syndic_mission_id: 'mission-j', origine: MARQUE }, created_at)

async function lire() {
  const res = await GET(new NextRequest('https://vitfix.test/api/syndic/canal-pro', { headers: { Authorization: 'Bearer jeton' } }))
  const json = await res.json() as { conversations?: ConversationRendue[]; error?: string }
  return { status: res.status, conversations: json.conversations ?? [], json }
}
const trouver = (conversations: ConversationRendue[], id: string) => conversations.find((c) => c.id === id)

beforeEach(() => {
  h.base = creerFauxPostgrest({
    conversations: new Set(['id', 'artisan_id', 'contact_id', 'contact_type', 'contact_name', 'last_message_at', 'last_message_preview', 'created_at', 'unread_count']),
    conversation_messages: new Set(['id', 'conversation_id', 'sender_id', 'type', 'content', 'metadata', 'ordre_mission', 'created_at']),
    syndic_artisans: new Set(['id', 'cabinet_id', 'artisan_user_id', 'nom', 'prenom', 'nom_famille', 'metier']),
    profiles_artisan: COLONNES_PROFILES_ARTISAN,
  })
  base().tables.syndic_artisans.push(
    fiche(P_MIXTE, 'Plomberie des Quais'), fiche(P_QUESTION, 'Serrurerie du Port'),
    fiche(P_MODULE_SEUL, 'Électricité du Canal'), fiche(P_SANS_MARQUE, 'Couverture des Halles'),
  )
  base().tables.conversations.push(
    // last_message_at et last_message_preview sont tenus par un déclencheur de la base : ils suivent le dernier message,
    // quel que soit son auteur.
    conversation(C_QUESTION, P_QUESTION, '2026-12-04T09:00:00Z', 'Oui, jeudi matin.'),
    conversation(C_MODULE_SEUL, P_MODULE_SEUL, '2026-12-03T10:00:00Z', '📄 Devis D-2026-080 — minuterie'),
    conversation(C_MIXTE, P_MIXTE, '2026-12-02T09:25:00Z', 'Bien noté pour la minuterie'),
    conversation(C_SANS_MARQUE, P_SANS_MARQUE, '2026-12-01T12:00:00Z', 'Aperçu tenu par la base'),
  )
  base().tables.conversation_messages.push(
    // Conversation mixte : un ordre du Syndic et son fil, puis un ordre du module et son fil.
    ordre('a1', C_MIXTE, 'Fuite en toiture', '2026-12-01T08:00:00Z', false),
    suite('a2', C_MIXTE, P_MIXTE, 'a1', '2026-12-01T08:05:00Z'),
    duPrestataire('a3', C_MIXTE, P_MIXTE, 'Je passe jeudi pour la toiture', '2026-12-01T08:10:00Z'),
    ordre('a4', C_MIXTE, 'Remplacement de la minuterie du hall', '2026-12-02T09:00:00Z', true),
    suite('a5', C_MIXTE, P_MIXTE, 'a4', '2026-12-02T09:05:00Z'),
    duPrestataire('a6', C_MIXTE, P_MIXTE, '📄 Devis D-2026-077 — minuterie', '2026-12-02T09:10:00Z', { cote: 'artisan', document: { type: 'devis', reference: 'D-2026-077', description: 'Minuterie', date: '2026-12-02' } }),
    duModule('a7', C_MIXTE, 'Devis de la minuterie accepté', '2026-12-02T09:20:00Z'),
    duPrestataire('a8', C_MIXTE, P_MIXTE, 'Bien noté pour la minuterie', '2026-12-02T09:25:00Z'),
    // Question du Syndic après un ordre du module, puis réponse du prestataire.
    ordre('b1', C_QUESTION, 'Remplacement de la minuterie du hall', '2026-12-03T08:00:00Z', true),
    duSyndic('b2', C_QUESTION, 'Pouvez-vous aussi regarder la porte du local vélos ?', '2026-12-04T08:00:00Z'),
    duPrestataire('b3', C_QUESTION, P_QUESTION, 'Oui, jeudi matin.', '2026-12-04T09:00:00Z'),
    // Conversation qui ne porte que des ordres du module et leurs suites.
    ordre('c1', C_MODULE_SEUL, 'Remplacement de la minuterie du hall', '2026-12-03T09:00:00Z', true),
    suite('c2', C_MODULE_SEUL, P_MODULE_SEUL, 'c1', '2026-12-03T09:30:00Z'),
    duPrestataire('c3', C_MODULE_SEUL, P_MODULE_SEUL, '📄 Devis D-2026-080 — minuterie', '2026-12-03T10:00:00Z'),
    // Conversation sans aucune marque (anciens messages sans cote).
    message('d1', C_SANS_MARQUE, P_SANS_MARQUE, 'text', 'Je passe demain', {}, '2026-12-01T11:00:00Z'),
    message('d2', C_SANS_MARQUE, SYNDIC, 'text', 'Parfait', null, '2026-12-01T12:00:00Z'),
  )
})

describe('GET /api/syndic/canal-pro — conversation partagée avec le module judiciaire', () => {
  it('conversation mixte : ni l’ordre du module, ni sa réponse, ni l’acceptation liée, ni le devis qui suit ; l’échange du Syndic intact', async () => {
    const { status, conversations } = await lire()
    expect(status).toBe(200)
    const mixte = trouver(conversations, C_MIXTE)
    expect(mixte?.messages.map((m) => m.id)).toEqual(['a1', 'a2', 'a3'])
    expect(mixte?.ordre).toMatchObject({ messageId: 'a1', titre: 'Fuite en toiture' })
    expect(mixte?.apercu).toBe('Je passe jeudi pour la toiture')
    expect(mixte?.derniereActivite).toBe('2026-12-01T08:10:00Z')
    expect(JSON.stringify(mixte)).not.toMatch(/minuterie|OS-2026-901|D-2026-077/i)
  })

  it('question du Syndic après un ordre du module : la question et la réponse du prestataire restent visibles', async () => {
    const { conversations } = await lire()
    const question = trouver(conversations, C_QUESTION)
    expect(question?.messages.map((m) => [m.id, m.cote])).toEqual([['b2', 'donneur_ordre'], ['b3', 'artisan']])
    expect(question?.ordre).toBeNull()
    expect(question?.apercu).toBe('Oui, jeudi matin.')
    expect(question?.derniereActivite).toBe('2026-12-04T09:00:00Z')
  })

  it('conversation qui ne porte que des ordres du module et leurs suites : absente de la liste', async () => {
    const { conversations } = await lire()
    expect(conversations.map((c) => c.id)).not.toContain(C_MODULE_SEUL)
    expect(JSON.stringify(conversations)).not.toMatch(/minuterie|D-2026-080/i)
  })

  it('conversation sans aucune marque : réponse inchangée (activité et aperçu de la base)', async () => {
    const { conversations } = await lire()
    expect(trouver(conversations, C_SANS_MARQUE)).toEqual({
      id: C_SANS_MARQUE,
      artisanUserId: P_SANS_MARQUE,
      prestataire: { nom: 'Couverture des Halles', metier: 'Plombier' },
      derniereActivite: '2026-12-01T12:00:00Z',
      apercu: 'Aperçu tenu par la base',
      ordre: null,
      messages: [
        { id: 'd1', type: 'text', contenu: 'Je passe demain', creeLe: '2026-12-01T11:00:00Z', cote: 'artisan', ordreMission: null, document: null },
        { id: 'd2', type: 'text', contenu: 'Parfait', creeLe: '2026-12-01T12:00:00Z', cote: 'donneur_ordre', ordreMission: null, document: null },
      ],
    })
  })

  it('tri : l’activité du module ne remonte plus une conversation', async () => {
    const { conversations } = await lire()
    // Sur l'activité de la base, l'ordre serait : question, mixte, sans marque.
    expect(conversations.map((c) => c.id)).toEqual([C_QUESTION, C_SANS_MARQUE, C_MIXTE])
  })

  it('les messages marqués sont écartés à la requête, avec la constante mot pour mot', async () => {
    await lire()
    const lectures = base().requetes.filter((r) => r.table === 'conversation_messages')
    expect(lectures.map((r) => r.erreur)).toEqual([null, null])
    expect(lectures.filter((r) => r.ou.length > 0).map((r) => r.ou)).toEqual([[`metadata->>origine.is.null,metadata->>origine.neq.${MARQUE}`]])
    expect(lectures.filter((r) => r.filtres.includes('metadata->>origine'))).toHaveLength(1)
  })

  it('lecture des marques en erreur : 500, jamais d’affichage sans filtre', async () => {
    base().panneSi = (r) => (r.table === 'conversation_messages' && r.filtres.includes('metadata->>origine')
      ? { code: '57014', message: 'canceling statement due to statement timeout' } : null)
    const { status, json } = await lire()
    expect(status).toBe(500)
    expect(json.conversations).toBeUndefined()
  })
})

describe('GET /api/syndic/canal-pro — fenêtre de messages', () => {
  const garderSeulement = (convId: string, prestataire: string) => {
    base().tables.conversations.splice(0, Infinity, conversation(convId, prestataire, '2026-12-10T10:00:00Z', 'Dernier message'))
    base().tables.conversation_messages.splice(0, Infinity)
  }
  const minuteDe = (i: number) => `2026-12-10T${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00Z`

  it('fenêtre saturée par le module : la conversation reste listée avec les échanges du Syndic, plus anciens', async () => {
    garderSeulement(C_MIXTE, P_MIXTE)
    base().tables.conversation_messages.push(
      duSyndic('s1', C_MIXTE, 'Bonjour, où en est la toiture ?', '2026-12-01T08:00:00Z'),
      duPrestataire('s2', C_MIXTE, P_MIXTE, 'Terminée vendredi.', '2026-12-01T09:00:00Z'),
      ...Array.from({ length: 100 }, (_, i) => duModule(`j${i}`, C_MIXTE, `Message du module ${i}`, minuteDe(i))),
    )
    const { conversations } = await lire()
    expect(conversations).toHaveLength(1)
    expect(conversations[0].messages.map((m) => m.id)).toEqual(['s1', 's2'])
    expect(conversations[0].apercu).toBe('Terminée vendredi.')
    expect(conversations[0].derniereActivite).toBe('2026-12-01T09:00:00Z')
  })

  it('aucun message gardé mais fenêtre saturée : la conversation reste listée, vide', async () => {
    garderSeulement(C_MIXTE, P_MIXTE)
    base().tables.conversation_messages.push(
      // Hors fenêtre, plus ancien que l'ordre du module : il n'est pas lu, donc rien ne prouve que la conversation est vide.
      duSyndic('s1', C_MIXTE, 'Ancien échange du Syndic', '2026-11-02T08:00:00Z'),
      ordre('j1', C_MIXTE, 'Remplacement de la minuterie du hall', '2026-12-09T08:00:00Z', true),
      ...Array.from({ length: 80 }, (_, i) => duPrestataire(`p${i}`, C_MIXTE, P_MIXTE, `Suite ${i}`, minuteDe(i))),
    )
    const { conversations } = await lire()
    expect(conversations).toEqual([expect.objectContaining({ id: C_MIXTE, messages: [], apercu: '', ordre: null, derniereActivite: '2026-11-01T08:00:00Z' })])
  })

  it('aucun message gardé et lecture globale tronquée : la conversation reste listée, vide', async () => {
    garderSeulement(C_MIXTE, P_MIXTE)
    base().tables.conversations.push(conversation(C_SANS_MARQUE, P_SANS_MARQUE, '2026-12-11T10:00:00Z', 'Dernier message'))
    base().tables.conversation_messages.push(
      ordre('j1', C_MIXTE, 'Remplacement de la minuterie du hall', '2026-12-01T08:00:00Z', true),
      duPrestataire('p1', C_MIXTE, P_MIXTE, 'Suite de l’ordre du module', '2026-12-01T09:00:00Z'),
      // 200 messages plus récents d'une autre conversation : la lecture globale (2 × 80) ne descend pas jusqu'à p1.
      ...Array.from({ length: 200 }, (_, i) => duPrestataire(`d${i}`, C_SANS_MARQUE, P_SANS_MARQUE, `Message ${i}`, minuteDe(i))),
    )
    const { conversations } = await lire()
    expect(trouver(conversations, C_MIXTE)).toMatchObject({ messages: [], apercu: '', ordre: null })
    expect(trouver(conversations, C_SANS_MARQUE)?.messages).toHaveLength(80)
  })

  it('aucun message gardé, tout a été lu : la conversation est retirée', async () => {
    garderSeulement(C_MIXTE, P_MIXTE)
    base().tables.conversation_messages.push(
      ordre('j1', C_MIXTE, 'Remplacement de la minuterie du hall', '2026-12-01T08:00:00Z', true),
      duPrestataire('p1', C_MIXTE, P_MIXTE, 'Suite de l’ordre du module', '2026-12-01T09:00:00Z'),
    )
    expect((await lire()).conversations).toEqual([])
  })
})

// ── Retours de relecture du 19/12/2026 ──
describe('GET /api/syndic/canal-pro — retours de relecture', () => {
  const seule = (convId: string, prestataire: string) => {
    base().tables.conversations.splice(0, Infinity, conversation(convId, prestataire, '2026-12-18T16:06:00Z', 'Dernier message'))
    base().tables.conversation_messages.splice(0, Infinity)
  }

  it('chat de rendez-vous d’un ordre du module recopié sans marque : ni la recopie, ni la réponse, ni le devis qui suivent', async () => {
    seule(C_MODULE_SEUL, P_MODULE_SEUL)
    const ordreModule = ordre('j1', C_MODULE_SEUL, 'Remplacement de la minuterie du hall', '2026-12-10T09:00:00Z', true)
    ordreModule.ordre_mission = { ...(ordreModule.ordre_mission as Ligne), mission_id: 'rdv-901' }
    base().tables.conversation_messages.push(
      ordreModule,
      message('bm-1', C_MODULE_SEUL, SYNDIC, 'text', 'La clé de la minuterie est chez la gardienne', { booking_id: 'rdv-901', source: 'booking_message', original_type: 'text', cote: 'donneur_ordre' }, '2026-12-10T10:00:00Z'),
      duPrestataire('rep-1', C_MODULE_SEUL, P_MODULE_SEUL, 'Bien noté pour la minuterie', '2026-12-10T10:05:00Z'),
      duPrestataire('devis-1', C_MODULE_SEUL, P_MODULE_SEUL, '📄 Devis D-2026-081 — minuterie', '2026-12-10T10:10:00Z', { cote: 'artisan', document: { type: 'devis', reference: 'D-2026-081', description: 'Minuterie', date: '2026-12-10' } }),
    )
    const { status, conversations } = await lire()
    expect(status).toBe(200)
    expect(conversations).toEqual([])
  })

  it('facture et rapport d’une mission du Syndic, envoyés après sa fin et après un ordre du module : toujours visibles', async () => {
    seule(C_MIXTE, P_MIXTE)
    base().tables.conversation_messages.push(
      ordre('s1', C_MIXTE, 'Fuite en toiture', '2026-12-14T08:00:00Z', false),
      suite('s1-acceptee', C_MIXTE, P_MIXTE, 's1', '2026-12-14T09:00:00Z'),
      ordre('j1', C_MIXTE, 'Remplacement de la minuterie du hall', '2026-12-15T08:00:00Z', true),
      suite('s1-terminee', C_MIXTE, P_MIXTE, 's1', '2026-12-18T16:00:00Z'),
      duPrestataire('facture', C_MIXTE, P_MIXTE, '📄 Facture F-2026-120 — toiture', '2026-12-18T16:05:00Z', { cote: 'artisan', document: { type: 'facture', reference: 'F-2026-120', description: 'Toiture', date: '2026-12-18' } }),
      duPrestataire('rapport', C_MIXTE, P_MIXTE, '📄 Rapport R-2026-120 — toiture', '2026-12-18T16:06:00Z', { cote: 'artisan', document: { type: 'rapport', reference: 'R-2026-120', description: 'Toiture', date: '2026-12-18' } }),
    )
    const { conversations } = await lire()
    expect(conversations[0]?.messages.map((m) => m.id)).toEqual(['s1', 's1-acceptee', 's1-terminee', 'facture', 'rapport'])
    expect(conversations[0]?.apercu).toBe('📄 Rapport R-2026-120 — toiture')
  })

  it('plafond de lecture des marques atteint : une suite rattachée à un ancien ordre du module, non lu, n’est pas affichée', async () => {
    seule(C_MIXTE, P_MIXTE)
    base().tables.conversations.push(conversation(C_SANS_MARQUE, P_SANS_MARQUE, '2026-12-18T17:00:00Z', 'Message du module, aperçu tenu par la base'))
    const instant = (i: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString()
    base().tables.conversation_messages.push(
      // Conversation dont toutes les marques sont plus anciennes que les 5000 lues : aucune n'est connue de la route.
      message('ordre-module-ancien', C_SANS_MARQUE, SYNDIC, 'ordre_mission', 'Remplacement de la minuterie du hall', { cote: 'donneur_ordre', origine: MARQUE }, '2026-10-01T08:00:00Z', { titre: 'Remplacement de la minuterie du hall' }),
      suite('acc-1', C_SANS_MARQUE, P_SANS_MARQUE, 'ordre-module-ancien', '2026-12-18T16:00:00Z'),
      duPrestataire('libre-1', C_SANS_MARQUE, P_SANS_MARQUE, 'Je passe pour la minuterie', '2026-12-18T16:30:00Z'),
      // 5000 messages du module, plus récents, dans l'autre conversation, puis un échange du Syndic.
      ...Array.from({ length: 5000 }, (_, i) => duModule(`j${i}`, C_MIXTE, `Message du module ${i}`, instant(i))),
      ordre('s1', C_MIXTE, 'Fuite en toiture', '2026-12-17T08:00:00Z', false),
      suite('s1-acceptee', C_MIXTE, P_MIXTE, 's1', '2026-12-17T09:00:00Z'),
    )
    const { status, conversations } = await lire()
    expect(status).toBe(200)
    expect(JSON.stringify(conversations)).not.toMatch(/acc-1|libre-1|minuterie/i)
    expect(trouver(conversations, C_SANS_MARQUE)).toBeUndefined()
    expect(trouver(conversations, C_MIXTE)?.messages.map((m) => m.id)).toEqual(['s1', 's1-acceptee'])
  })
})
