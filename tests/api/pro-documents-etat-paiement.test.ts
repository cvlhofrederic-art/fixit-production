// @vitest-environment node
// tests/api/pro-documents-etat-paiement.test.ts — « Payée » avec son jour de paiement, POST /api/pro/documents/etat
// (fenêtre « Payée » de la liste des factures BTP, demande de Frédéric du 01/12/2026). Données fictives.
//
// Ce que chaque cas protège :
//   - le jour choisi est écrit dans le contenu du document (raw_data.paidAt), d'où l'écran le relit après un
//     rechargement (fetchDocumentsFromSupabase), et dans paid_at à midi UTC ; le reste du contenu reste tel quel ;
//   - sans jour (appel d'avant), rien ne change : statut seul ;
//   - un jour impossible ou futur, une facture annulée : refus avec un code que l'écran traduit, rien d'écrit ;
//   - le schéma de production diffère des migrations : sans colonne paid_at ou sans raw_data, le paiement passe quand même ;
//   - la facture d'une autre société reste hors d'atteinte.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; app_metadata?: Record<string, unknown> },
  /** Base vue par le client « au nom du compte » (son jeton) : ses écritures ont leur propre journal. */
  baseCompte: null as unknown as FauxBase,
  /** En-têtes Authorization des clients créés au nom du compte. */
  jetons: [] as string[],
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})
// Client au nom du compte (registre d'audit, 02/12/2026) : même lignes que la base, journal à part.
vi.mock('@supabase/supabase-js', async (io) => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return {
    ...(await io<typeof import('@supabase/supabase-js')>()),
    createClient: (_url: string, _cle: string, options: { global: { headers: { Authorization: string } } }) => {
      h.jetons.push(options.global.headers.Authorization)
      return fauxSupabase(h.baseCompte)
    },
  }
})
// Lecture du tableau de bord (rechargement) : session du navigateur simulée.
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'compte-navigateur' } } }) } },
}))

const { POST } = await import('@/app/api/pro/documents/etat/route')
const { nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')
const { fetchDocumentsFromSupabase } = await import('@/lib/document-sync')
const { dateDuJourLocale } = await import('@/lib/documents/date-paiement')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const AUTRE_SOCIETE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const ACOMPTE = '3d1a7e42-0000-4000-8000-0000000000a1'
const FACTURE_ANNULEE = '3d1a7e42-0000-4000-8000-0000000000a2'
const FACTURE_PAYEE = '3d1a7e42-0000-4000-8000-0000000000a3'
const FACTURE_AILLEURS = '3d1a7e42-0000-4000-8000-0000000000a4'

const CONTENU_ACOMPTE = {
  docType: 'facture', factureSubType: 'acompte', docNumber: 'AD-2026-011', parentInvoiceNumber: 'FT-2026-010',
  clientName: 'Cliente Exemplo', lines: [{ id: 1, description: 'Adiantamento', qty: 1, priceHT: 500, tvaRate: 23, totalHT: 500 }],
}

const payer = async (id: string, datePaiement?: string) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/pro/documents/etat', {
    method: 'POST',
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'marquer_payee', docType: 'facture', id, ...(datePaiement !== undefined ? { datePaiement } : {}) }),
  }))
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}

const ligne = (id: string) => (h.base.lignes.factures ?? []).find(l => l.id === id) as Record<string, unknown>

beforeEach(() => {
  h.base = nouvelleBase({
    factures: [
      { id: ACOMPTE, artisan_user_id: SOCIETE, numero: 'AD-2026-011', status: 'pending', created_at: '2026-11-20T10:00:00Z', raw_data: { ...CONTENU_ACOMPTE, status: 'envoye' } },
      { id: FACTURE_ANNULEE, artisan_user_id: SOCIETE, numero: 'FT-2026-009', status: 'cancelled', raw_data: { docNumber: 'FT-2026-009' } },
      { id: FACTURE_PAYEE, artisan_user_id: SOCIETE, numero: 'FT-2026-008', status: 'paid', paid_at: '2026-11-25T12:00:00.000Z', raw_data: { docNumber: 'FT-2026-008', paidAt: '2026-11-25' } },
      { id: FACTURE_AILLEURS, artisan_user_id: AUTRE_SOCIETE, numero: 'FT-2026-001', status: 'pending', raw_data: {} },
    ],
  })
  // Titulaire de la société : le gérant lui-même (aucune ligne d'équipe à résoudre).
  h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe' } }
  // Sans clé publique, la route écrit par la clé de service (cas d'origine) ; le bloc « auteur » la pose.
  h.baseCompte = { lignes: h.base.lignes, erreurs: [], journal: [] }
  h.jetons.length = 0
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '')
})

describe('« Payée » avec son jour de paiement', () => {
  it('écrit le jour dans paid_at (midi UTC) et dans le contenu du document, sans toucher au reste', async () => {
    const { status, json } = await payer(ACOMPTE, '2026-11-28')

    expect(status).toBe(200)
    expect(json).toEqual({ ok: true, datePaiement: '2026-11-28' })
    const l = ligne(ACOMPTE)
    expect(l.status).toBe('paid')
    expect(l.paid_at).toBe('2026-11-28T12:00:00.000Z')
    expect(l.raw_data).toEqual({ ...CONTENU_ACOMPTE, status: 'envoye', paidAt: '2026-11-28' })
    // Bornée au propriétaire, à la lecture comme à l'écriture.
    for (const r of requetes(h.base, 'factures').filter(r => r.filtres.id === ACOMPTE)) {
      expect(r.filtres.artisan_user_id).toBe(SOCIETE)
    }
  })

  it('le jour survit au rechargement : la lecture du tableau de bord le rend sur le document', async () => {
    await payer(ACOMPTE, '2026-11-28')

    const [relu] = await fetchDocumentsFromSupabase({ devis: [], factures: [ligne(ACOMPTE)] })

    expect(relu).toMatchObject({ id: ACOMPTE, docNumber: 'AD-2026-011', status: 'paid', paidAt: '2026-11-28', factureSubType: 'acompte' })
  })

  it('aujourd’hui est accepté ; une facture déjà payée peut voir son jour corrigé', async () => {
    expect((await payer(ACOMPTE, dateDuJourLocale())).status).toBe(200)
    expect((await payer(FACTURE_PAYEE, '2026-11-24')).status).toBe(200)
    expect(ligne(FACTURE_PAYEE)).toMatchObject({ status: 'paid', paid_at: '2026-11-24T12:00:00.000Z', raw_data: { docNumber: 'FT-2026-008', paidAt: '2026-11-24' } })
  })

  it('sans jour : statut seul, comme avant le 01/12/2026', async () => {
    const { status } = await payer(ACOMPTE)

    expect(status).toBe(200)
    const ecritures = requetes(h.base, 'factures', 'update')
    expect(ecritures.map(e => e.valeur)).toEqual([{ status: 'paid' }])
    expect(ligne(ACOMPTE).raw_data).not.toHaveProperty('paidAt')
  })

  it.each([
    ['futur', '2999-01-01'],
    ['jour inexistant', '2026-02-30'],
    ['format français', '28/11/2026'],
    ['avec une heure', '2026-11-28T10:00'],
    ['vide', ''],
  ])('jour refusé (%s) : 400 date_paiement_invalide, rien d’écrit', async (_cas, jour) => {
    const { status, json } = await payer(ACOMPTE, jour)

    expect(status).toBe(400)
    expect(json.code).toBe('date_paiement_invalide')
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
    expect(ligne(ACOMPTE).status).toBe('pending')
  })

  it('facture annulée : 409 facture_non_payable, rien d’écrit', async () => {
    const { status, json } = await payer(FACTURE_ANNULEE, '2026-11-28')

    expect(status).toBe(409)
    expect(json.code).toBe('facture_non_payable')
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
  })

  it('facture d’une autre société : 404 document_introuvable (traduit par l’écran), rien d’écrit', async () => {
    const { status, json } = await payer(FACTURE_AILLEURS, '2026-11-28')

    expect(status).toBe(404)
    expect(json).toEqual({ error: 'Document introuvable dans votre entreprise.', code: 'document_introuvable' })
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
    expect(ligne(FACTURE_AILLEURS).status).toBe('pending')
  })

  it('base sans colonne paid_at : le paiement passe, le jour reste dans le contenu du document', async () => {
    h.base.erreurs.push({
      table: 'factures', operation: 'update', fois: 1,
      erreur: { code: 'PGRST204', message: "Could not find the 'paid_at' column of 'factures' in the schema cache" },
    })

    const { status } = await payer(ACOMPTE, '2026-11-28')

    expect(status).toBe(200)
    const ecritures = requetes(h.base, 'factures', 'update').map(e => e.valeur as Record<string, unknown>)
    expect(ecritures).toHaveLength(2)
    expect(ecritures[1]).not.toHaveProperty('paid_at')
    expect(ligne(ACOMPTE)).toMatchObject({ status: 'paid', raw_data: { paidAt: '2026-11-28' } })
  })

  it('base sans colonne raw_data : statut et paid_at seulement', async () => {
    h.base.erreurs.push({
      table: 'factures', operation: 'select', siColonne: 'raw_data',
      erreur: { code: '42703', message: 'column factures.raw_data does not exist' },
    })

    const { status } = await payer(ACOMPTE, '2026-11-28')

    expect(status).toBe(200)
    expect(requetes(h.base, 'factures', 'update').map(e => e.valeur)).toEqual([
      { status: 'paid', paid_at: '2026-11-28T12:00:00.000Z' },
    ])
  })

  it('échec d’écriture : 500 paiement_non_enregistre, que l’écran traduit', async () => {
    h.base.erreurs.push({ table: 'factures', operation: 'update', erreur: { code: '57014', message: 'canceling statement due to statement timeout' } })

    const { status, json } = await payer(ACOMPTE, '2026-11-28')

    expect(status).toBe(500)
    expect(json.code).toBe('paiement_non_enregistre')
  })

  it('salarié sans droit d’écriture sur les factures : 403 aucun_droit_modification, même texte qu’avant', async () => {
    const id = '00000000-0000-4000-9300-000000000002'
    h.user = { id, app_metadata: { role: 'pro_societe', pro_team_role: 'OUVRIER', company_id: SOCIETE } }
    h.base.lignes.pro_team_members = [{ id: `membre-${id}`, user_id: id, company_id: SOCIETE, is_active: true }]

    const { status, json } = await payer(ACOMPTE, '2026-11-28')

    expect(status).toBe(403)
    expect(json).toEqual({ error: "Votre rôle dans l'entreprise ne permet pas de modifier ce document.", code: 'aucun_droit_modification' })
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
  })

  it('artisan (02/12/2026) : ses propres factures seulement, comme la RLS de son navigateur', async () => {
    const ARTISAN = '00000000-0000-4000-9400-000000000001'
    const SA_FACTURE = '3d1a7e42-0000-4000-8000-0000000000b1'
    h.base.lignes.factures.push({ id: SA_FACTURE, artisan_user_id: ARTISAN, numero: 'FACT-2026-004', status: 'pending', raw_data: { docNumber: 'FACT-2026-004' } })
    h.user = { id: ARTISAN, app_metadata: { role: 'artisan' } }

    expect((await payer(SA_FACTURE, '2026-11-28')).status).toBe(200)
    expect(ligne(SA_FACTURE)).toMatchObject({ status: 'paid', paid_at: '2026-11-28T12:00:00.000Z', raw_data: { docNumber: 'FACT-2026-004', paidAt: '2026-11-28' } })
    // La facture d'une société, connue par son identifiant : hors d'atteinte.
    const { status, json } = await payer(ACOMPTE, '2026-11-28')
    expect(status).toBe(404)
    expect(json.code).toBe('document_introuvable')
    expect(ligne(ACOMPTE).status).toBe('pending')
  })

  it('compte ancien sans rôle (tableau de bord artisan par défaut) : « Payée » sur ses factures', async () => {
    const COMPTE = '00000000-0000-4000-9400-000000000002'
    const SA_FACTURE = '3d1a7e42-0000-4000-8000-0000000000b2'
    h.base.lignes.factures.push({ id: SA_FACTURE, artisan_user_id: COMPTE, numero: 'FACT-2026-001', status: 'pending', raw_data: {} })
    h.user = { id: COMPTE, app_metadata: {} }

    expect((await payer(SA_FACTURE, '2026-11-28')).status).toBe(200)
    expect(ligne(SA_FACTURE).status).toBe('paid')
  })

  it('artisan : la suppression d’un brouillon reste réservée aux sociétés', async () => {
    h.user = { id: '00000000-0000-4000-9400-000000000003', app_metadata: { role: 'artisan' } }
    const res = await POST(new NextRequest('https://vitfix.io/api/pro/documents/etat', {
      method: 'POST',
      headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'supprimer_brouillon', docType: 'facture', id: ACOMPTE }),
    }))
    expect(res.status).toBe(403)
    expect(requetes(h.base, 'factures')).toHaveLength(0)
  })

  // Corbeille d'un salarié invité sur un document que la base garde émis (liste périmée, devis « envoyé » sans numéro
  // écrit « sent ») : le refus porte son code, que l'écran traduit ; le texte français partait seul, même sur /pt.
  it('document émis : suppression refusée, 409 brouillon_deja_emis, rien d’écrit', async () => {
    const res = await POST(new NextRequest('https://vitfix.io/api/pro/documents/etat', {
      method: 'POST',
      headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'supprimer_brouillon', docType: 'facture', id: ACOMPTE }),
    }))
    expect(res.status).toBe(409)
    expect((await res.json() as Record<string, unknown>).code).toBe('brouillon_deja_emis')
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
    expect(ligne(ACOMPTE).deleted_at).toBeUndefined()
  })

  // Suppression d'un brouillon (corbeille d'un salarié invité, relecture du 19/12/2026) : bornée aux lignes encore
  // brouillon au moment d'écrire ; un échec porte son code, que l'écran traduit.
  const BROUILLON = '3d1a7e42-0000-4000-8000-0000000000a5'
  const supprimer = async (id: string) => {
    const res = await POST(new NextRequest('https://vitfix.io/api/pro/documents/etat', {
      method: 'POST',
      headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'supprimer_brouillon', docType: 'facture', id }),
    }))
    return { status: res.status, json: await res.json() as Record<string, unknown> }
  }
  const ajouterBrouillon = (champs: Record<string, unknown> = {}) =>
    h.base.lignes.factures.push({ id: BROUILLON, artisan_user_id: SOCIETE, numero: null, status: 'draft', raw_data: {}, ...champs })

  it('brouillon : supprimé, écriture bornée au propriétaire et aux brouillons', async () => {
    ajouterBrouillon()
    const { status, json } = await supprimer(BROUILLON)

    expect(status).toBe(200)
    expect(json).toEqual({ ok: true })
    expect(ligne(BROUILLON).deleted_at).toEqual(expect.any(String))
    expect(requetes(h.base, 'factures', 'update')[0].filtres).toEqual({ id: BROUILLON, artisan_user_id: SOCIETE, status: 'draft' })
    // Lignes écrites demandées : PostgREST ne les rend qu'avec select (la fausse base les rend toujours). Sans elles,
    // toute suppression répondrait 409 « déjà émis », et l'écran remettrait un document pourtant supprimé.
    expect(requetes(h.base, 'factures', 'update')[0].colonnes).toBe('id')
  })

  it('brouillon émis entre la lecture et l’écriture (autre onglet) : rien d’effacé, 409 brouillon_deja_emis', async () => {
    ajouterBrouillon()
    // Deuxième requête de la route sur la table, après la lecture du statut : l'écriture. Le document est émis juste avant.
    const journal = h.base.journal
    vi.spyOn(journal, 'push').mockImplementation((...entrees) => {
      const n = Array.prototype.push.apply(journal, entrees)
      if (journal.filter(e => e.table === 'factures').length === 2) Object.assign(ligne(BROUILLON), { status: 'pending', numero: 'FT-2026-012' })
      return n
    })
    const { status, json } = await supprimer(BROUILLON)

    expect(requetes(h.base, 'factures', 'update')).toHaveLength(1)
    expect(status).toBe(409)
    expect(json.code).toBe('brouillon_deja_emis')
    expect(ligne(BROUILLON).deleted_at).toBeUndefined()
  })

  it.each([
    ['brouillon', { deleted_at: '2026-12-01T10:00:00.000Z' }],
    ['émise', { status: 'pending', numero: 'FT-2026-012', deleted_at: '2026-12-01T10:00:00.000Z' }],
  ])('ligne %s déjà supprimée (autre onglet, ancienne corbeille) : rien à faire, ni refus ni écriture', async (_cas, champs) => {
    ajouterBrouillon(champs)
    const { status, json } = await supprimer(BROUILLON)

    expect(status).toBe(200)
    expect(json).toEqual({ ok: true })
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
  })

  it('écriture refusée par la base : 500 suppression_impossible, que l’écran traduit', async () => {
    ajouterBrouillon()
    h.base.erreurs.push({ table: 'factures', operation: 'update', erreur: { code: 'XX000', message: 'panne' } })
    const { status, json } = await supprimer(BROUILLON)

    expect(status).toBe(500)
    expect(json).toEqual({ error: 'La suppression a échoué. Réessayez.', code: 'suppression_impossible' })
    expect(ligne(BROUILLON).deleted_at).toBeUndefined()
  })

  it('salariée invitée (secrétaire, factures en écriture) : même écriture, sous la société', async () => {
    const id = '00000000-0000-4000-9300-000000000001'
    h.user = { id, app_metadata: { role: 'pro_societe', pro_team_role: 'SECRETAIRE', company_id: SOCIETE } }
    h.base.lignes.pro_team_members = [{ id: `membre-${id}`, user_id: id, company_id: SOCIETE, is_active: true }]

    const { status } = await payer(ACOMPTE, '2026-11-28')

    expect(status).toBe(200)
    expect(ligne(ACOMPTE)).toMatchObject({ status: 'paid', paid_at: '2026-11-28T12:00:00.000Z', raw_data: { paidAt: '2026-11-28' } })
  })
})

describe("registre d'audit : « payée » écrit au nom du titulaire (02/12/2026)", () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemple.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle-publique-de-test')
  })

  it('titulaire : écriture avec son jeton (auteur tracé par le déclencheur), rien par la clé de service', async () => {
    expect((await payer(ACOMPTE, '2026-11-28')).status).toBe(200)

    expect(h.jetons).toEqual(['Bearer jeton'])
    expect(requetes(h.baseCompte, 'factures', 'update')).toHaveLength(1)
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
    expect(ligne(ACOMPTE)).toMatchObject({ status: 'paid', paid_at: '2026-11-28T12:00:00.000Z', raw_data: { paidAt: '2026-11-28' } })
  })

  it('artisan : même écriture à son nom', async () => {
    const ARTISAN = '00000000-0000-4000-9400-000000000009'
    const SA_FACTURE = '3d1a7e42-0000-4000-8000-0000000000c9'
    h.base.lignes.factures.push({ id: SA_FACTURE, artisan_user_id: ARTISAN, numero: 'FACT-2026-009', status: 'pending', raw_data: {} })
    h.user = { id: ARTISAN, app_metadata: { role: 'artisan' } }

    expect((await payer(SA_FACTURE, '2026-11-28')).status).toBe(200)
    expect(requetes(h.baseCompte, 'factures', 'update')[0].filtres).toEqual({ id: SA_FACTURE, artisan_user_id: ARTISAN })
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
  })

  it('la RLS ne laisse rien passer (zéro ligne) : la clé de service enregistre quand même le paiement', async () => {
    h.baseCompte = nouvelleBase({ factures: [] })

    expect((await payer(ACOMPTE, '2026-11-28')).status).toBe(200)
    expect(requetes(h.baseCompte, 'factures', 'update')).toHaveLength(1)
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(1)
    expect(ligne(ACOMPTE)).toMatchObject({ status: 'paid', raw_data: { paidAt: '2026-11-28' } })
  })

  it('jeton refusé (erreur) : même repli par la clé de service', async () => {
    h.baseCompte.erreurs.push({ table: 'factures', operation: 'update', erreur: { code: 'PGRST301', message: 'JWT expired' } })

    expect((await payer(ACOMPTE, '2026-11-28')).status).toBe(200)
    expect(ligne(ACOMPTE).status).toBe('paid')
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(1)
  })

  it('colonne paid_at absente, vue par le client du compte : repli sans la colonne, toujours à son nom', async () => {
    h.baseCompte.erreurs.push({
      table: 'factures', operation: 'update', fois: 1,
      erreur: { code: 'PGRST204', message: "Could not find the 'paid_at' column of 'factures' in the schema cache" },
    })

    expect((await payer(ACOMPTE, '2026-11-28')).status).toBe(200)
    const ecritures = requetes(h.baseCompte, 'factures', 'update').map(e => e.valeur as Record<string, unknown>)
    expect(ecritures).toHaveLength(2)
    expect(ecritures[1]).not.toHaveProperty('paid_at')
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(0)
  })

  it('salariée invitée : clé de service (la RLS ne la laisse pas écrire), aucun client à son nom', async () => {
    const id = '00000000-0000-4000-9300-000000000019'
    h.user = { id, app_metadata: { role: 'pro_societe', pro_team_role: 'SECRETAIRE', company_id: SOCIETE } }
    h.base.lignes.pro_team_members = [{ id: 'membre-' + id, user_id: id, company_id: SOCIETE, is_active: true }]

    expect((await payer(ACOMPTE, '2026-11-28')).status).toBe(200)
    expect(h.jetons).toEqual([])
    expect(requetes(h.base, 'factures', 'update')).toHaveLength(1)
  })
})
