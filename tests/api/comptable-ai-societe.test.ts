// @vitest-environment node
// tests/api/comptable-ai-societe.test.ts — le Comptable IA d'un salarié invité d'une société BTP (25/11/2026).
//
// Deux défauts se suivaient sur ce chemin, et le second se voyait encore moins que le premier :
//
//  1. la garde d'appartenance comparait `profiles_artisan.user_id` au compte CONNECTÉ. La fiche de la société d'un
//     salarié appartient au gérant : 403 avant la moindre lecture ;
//  2. l'enrichissement du contexte lisait `charges_fixes`, `membres_btp`, `pointages_btp`, `chantiers_btp`,
//     `v_rentabilite_chantier`, `devis` et `factures` sous `user.id`. Pour un salarié, tout était vide — et un
//     agent à qui l'on ne donne rien ne dit pas « je n'ai pas accès », il répond « vous n'avez aucune donnée »
//     avec aplomb. Une réponse fausse et sûre d'elle est pire qu'un refus.
//
// Et une garde qui manquait : le contexte financier d'une entreprise (marges, charges fixes, rentabilité par
// chantier) n'a rien à faire entre les mains d'un rôle qui n'a pas la comptabilité.

import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase } from '../helpers/faux-supabase-btp'
import { consoleErreurMuette, pannesDuPerimetre } from '../helpers/pannes-perimetre-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; app_metadata?: Record<string, unknown> },
  appelerIA: vi.fn(),
  iaDisponible: vi.fn(),
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})
vi.mock('@/lib/ai/relais', () => ({
  appelerIA: h.appelerIA,
  iaTexteDisponible: h.iaDisponible,
}))

const { POST } = await import('@/app/api/comptable-ai/route')
const { nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')
const { messageRefusDocuments } = await import('@/lib/documents/messages-refus')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const FICHE_SOCIETE = '7cfb1e10-0000-4000-8000-000000000001'
const FICHE_AILLEURS = '9bd1aaaa-0000-4000-8000-00000000000a'
const AUTRE_COMPTE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'

/**
 * `resolveCompanyId` garde la société d'un compte 60 s en mémoire et n'offre aucune purge (lib/auth-helpers.ts) :
 * chaque cas prend donc un compte NEUF, sinon un cas de refus lirait la résolution du cas précédent.
 */
let compteur = 0
const nouveauCompte = () => {
  compteur += 1
  return `00000000-0000-4000-7000-${String(compteur).padStart(12, '0')}`
}

const demander = async (corps: Record<string, unknown>) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/comptable-ai', {
    method: 'POST',
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, unknown>, retryAfter: res.headers.get('Retry-After') }
}

/**
 * Salarié invité : compte neuf, ligne d'équipe active au nom de la société, et la fiche de celle-ci.
 *
 * `niveaux` pose des dérogations du gérant (`pro_role_permissions`), ce qui rend le cas indépendant de la matrice
 * des rôles par défaut : celle-ci est une décision produit qui bouge, et ce banc porte sur la garde, pas sur elle.
 */
function salarieInvite(
  role: string,
  options: { sansLigneEquipe?: boolean; niveaux?: Record<string, string> } = {},
): string {
  const id = nouveauCompte()
  h.user = { id, app_metadata: { role: 'pro_societe', pro_team_role: role, company_id: SOCIETE } }
  if (!options.sansLigneEquipe) {
    h.base.lignes.pro_team_members = [{ id: `membre-${id}`, user_id: id, company_id: SOCIETE, is_active: true }]
  }
  if (options.niveaux) {
    // `company_id` est obligatoire depuis la migration 20261125b : les lectures ignorent toute autre société.
    h.base.lignes.pro_role_permissions = Object.entries(options.niveaux).map(([module_id, access_level]) => ({
      member_id: `membre-${id}`, company_id: SOCIETE, module_id, access_level,
    }))
  }
  h.base.lignes.profiles_artisan = [
    { id: FICHE_SOCIETE, user_id: SOCIETE, company_name: 'Société du Gérant' },
    { id: FICHE_AILLEURS, user_id: AUTRE_COMPTE, company_name: 'Une autre société' },
  ]
  return id
}

/** Filtres de la lecture d'une table, telle qu'elle est partie en base. */
const filtres = (table: string) => requetes(h.base, table, 'select').map(r => r.filtres)

beforeEach(() => {
  h.base = nouvelleBase()
  h.user = null
  h.appelerIA.mockReset()
  h.iaDisponible.mockReset()
  h.appelerIA.mockResolvedValue({ choices: [{ message: { content: 'Réponse de Léa' } }] })
  h.iaDisponible.mockResolvedValue(true)
})

describe('POST /api/comptable-ai — sous quel compte le contexte est lu', () => {
  it('lit le contexte de la SOCIÉTÉ pour un salarié invité', async () => {
    salarieInvite('SECRETAIRE', { niveaux: { comptabilite: 'FULL' } })
    h.base.lignes.devis = [{ id: 'd-1', artisan_user_id: SOCIETE, numero: 'ORC-2026-001' }]
    h.base.lignes.factures = [{ id: 'f-1', artisan_user_id: SOCIETE, numero: 'FT-2026-001' }]
    h.base.lignes.charges_fixes = [{ id: 'c-1', owner_id: SOCIETE, categorie: 'assurance' }]

    const { status } = await demander({ message: 'Quelle est ma marge ?' })

    expect(status).toBe(200)
    // Les sept lectures visent la société, et aucune le compte du salarié.
    expect(filtres('devis')).toEqual([{ artisan_user_id: SOCIETE }])
    expect(filtres('factures')).toEqual([{ artisan_user_id: SOCIETE }])
    for (const table of ['charges_fixes', 'membres_btp', 'pointages_btp', 'chantiers_btp', 'v_rentabilite_chantier']) {
      expect(filtres(table).map(f => f.owner_id), table).toEqual([SOCIETE])
    }
  })

  it('accepte la fiche de SA société dans le contexte annoncé', async () => {
    // C'est ce que le tableau de bord envoie : la fiche de la société, qui appartient au gérant. Comparée au
    // compte connecté, elle rendait 403 et l'écran restait muet.
    salarieInvite('SECRETAIRE', { niveaux: { comptabilite: 'FULL' } })

    const { status } = await demander({
      message: 'Et mes charges ?',
      financialContext: { artisan_id: FICHE_SOCIETE },
    })

    expect(status).toBe(200)
  })

  it('refuse la fiche d’une autre société', async () => {
    salarieInvite('SECRETAIRE', { niveaux: { comptabilite: 'FULL' } })

    const { status, json } = await demander({
      message: 'Et chez le voisin ?',
      financialContext: { artisan_id: FICHE_AILLEURS },
    })

    expect(status).toBe(403)
    expect(json.error).toMatch(/non autorisé/i)
    // Rien n'est lu : le refus tombe avant l'enrichissement.
    expect(requetes(h.base, 'devis', 'select')).toHaveLength(0)
  })

  it('lit sous son propre compte pour un artisan, sans aucune requête d’équipe', async () => {
    // Règle n° 1 : le côté artisan ne bouge pas, et il ne paie pas un appel de plus.
    const artisan = nouveauCompte()
    h.user = { id: artisan, app_metadata: { role: 'artisan' } }
    h.base.lignes.devis = [{ id: 'd-1', artisan_user_id: artisan }]

    const { status } = await demander({ message: 'Ma marge ?' })

    expect(status).toBe(200)
    expect(filtres('devis')).toEqual([{ artisan_user_id: artisan }])
    expect(requetes(h.base, 'pro_team_members')).toHaveLength(0)
  })

  it('lit sous son propre compte pour le gérant de la société', async () => {
    h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe', pro_team_role: 'GERANT' } }
    h.base.lignes.devis = [{ id: 'd-1', artisan_user_id: SOCIETE }]

    const { status } = await demander({ message: 'Ma marge ?' })

    expect(status).toBe(200)
    expect(filtres('devis')).toEqual([{ artisan_user_id: SOCIETE }])
    expect(requetes(h.base, 'pro_team_members')).toHaveLength(0)
  })
})

describe('POST /api/comptable-ai — contas d’obra dans la rentabilité (06/12/2026)', () => {
  const OBRA = 'aaaaaaaa-0000-4000-8000-000000000001'
  const vue = {
    owner_id: SOCIETE, chantier_id: OBRA, titre: 'Moradia Gaia', client: 'Cliente', budget: 10000, ca_reel: 10000,
    cout_main_oeuvre_total: 2000, total_materiaux: 1000, total_autres: 50, total_depenses: 1050, cout_total: 3050, benefice_net: 6950,
  }
  const conta = {
    id: 'c0ffee00-0000-4000-8000-000000000001', owner_id: SOCIETE, chantier_id: OBRA, categorie: 'materiaux', valeur: 123,
    date_depense: '2026-12-03', fournisseur: 'Leroy Merlin', description: null, nom_employe: 'João Silva', created_at: '2026-12-03T10:00:00Z',
  }
  const prompt = () => String((h.appelerIA.mock.calls[0][0] as { messages: Array<{ content: string }> }).messages[0].content)

  // Le réglage de la Contabilidade IA, que l'écran Contabilidade ne lit pas : il envoie toujours `factureLaTva: true`.
  it.each([['franchise', 'Abaixo do limite'], ['reel_normal', 'regime normal de IVA, com declaração periódica']])('société portugaise en régime « %s » : Léa le sait', async (regime_tva, attendu) => {
    h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe', pro_team_role: 'GERANT' } }
    h.base.lignes.profiles_artisan = [{ id: FICHE_SOCIETE, user_id: SOCIETE, language: 'pt' }]
    h.base.lignes.settings_btp = [{ owner_id: SOCIETE, regime_tva }]
    await demander({ message: 'IVA?', locale: 'pt', financialContext: { orgRole: 'pro_societe', legalForm: 'Lda', annualCAHT: 10_000, factureLaTva: true } })
    expect(prompt()).toContain(attendu)
  })

  it('société BTP : Léa dit les mêmes chiffres que la Contabilidade IA (matériaux et bénéfice avec les contas)', async () => {
    h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe', pro_team_role: 'GERANT' } }
    h.base.lignes.profiles_artisan = [{ id: FICHE_SOCIETE, user_id: SOCIETE, language: 'pt' }]
    h.base.lignes.v_rentabilite_chantier = [vue]
    h.base.lignes.contas_btp = [conta]
    expect((await demander({ message: 'Ma marge ?' })).status).toBe(200)
    // 123 € payés, 23 % d'IVA récupérable : 100 € de matériaux en plus, 100 € de bénéfice en moins.
    // Fiche portugaise : les libellés du contexte sont ceux du Portugal, même sans langue envoyée (24/12/2026).
    expect(prompt()).toMatch(/Moradia Gaia .*Mat: 1\s100,00\s€ .*Lucro: 6\s850,00\s€/)
    expect(prompt()).not.toMatch(/João|Leroy/)
  })

  it('contas illisibles : aucune rentabilité dans le contexte plutôt qu’un bénéfice surestimé', async () => {
    h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe', pro_team_role: 'GERANT' } }
    h.base.lignes.v_rentabilite_chantier = [vue]
    h.base.erreurs.push({ table: 'contas_btp', operation: 'select', erreur: { code: '57014', message: 'timeout' } })
    expect((await demander({ message: 'Ma marge ?' })).status).toBe(200)
    expect(prompt()).not.toContain('Moradia Gaia')
  })

  it('artisan : la vue seule, aucune lecture des contas (règle n° 1)', async () => {
    const artisan = nouveauCompte()
    h.user = { id: artisan, app_metadata: { role: 'artisan' } }
    h.base.lignes.v_rentabilite_chantier = [{ ...vue, owner_id: artisan }]
    expect((await demander({ message: 'Ma marge ?' })).status).toBe(200)
    expect(requetes(h.base, 'contas_btp')).toHaveLength(0)
    expect(prompt()).toMatch(/Moradia Gaia .*Mat: 1\s000,00\s€/)
  })
})

describe('POST /api/comptable-ai — date des devis et des factures (25/12/2026)', () => {
  // Commencés en brouillon le 29/12/2026, émis le 01/01/2027 : la ligne garde sa date de création, et l'IA, qui trie par
  // période sur cette date, plaçait la facture de janvier en décembre. `doc_date` : colonne calculée rendue par PostgREST.
  const ligne = { created_at: '2026-12-29T10:00:00Z', client_name: 'Cliente Exemplo', status: 'sent', total_ht_cents: 120_000, items: [{}] }

  it.each([
    ['artisan en France', 'artisan', 'fr', 'DEVIS', 'FACTURE'],
    ['artisan au Portugal', 'artisan', 'pt', 'ORÇAMENTO', 'FATURA'],
    ['société BTP en France', 'pro_societe', 'fr', 'DEVIS', 'FACTURE'],
    ['société BTP au Portugal', 'pro_societe', 'pt', 'ORÇAMENTO', 'FATURA'],
  ])('%s : la date d’émission, à défaut celle de la création', async (_cas, role, locale, devis, facture) => {
    const compte = nouveauCompte()
    h.user = { id: compte, app_metadata: { role, ...(role === 'pro_societe' ? { pro_team_role: 'GERANT' } : {}) } }
    const lignes = (nature: string) => [
      { ...ligne, artisan_user_id: compte, numero: `${nature}-1`, doc_date: '2027-01-01' },
      { ...ligne, artisan_user_id: compte, numero: `${nature}-2`, doc_date: null },
    ]
    h.base.lignes.devis = lignes('D')
    h.base.lignes.factures = lignes('F')
    expect((await demander({ message: 'Janeiro?', locale, financialContext: { country: locale === 'pt' ? 'PT' : 'FR', locale } })).status).toBe(200)

    for (const table of ['devis', 'factures']) expect(requetes(h.base, table, 'select')[0].colonnes).toContain('doc_date:raw_data->>docDate')
    const invite = String((h.appelerIA.mock.calls[0][0] as { messages: Array<{ content: string }> }).messages[0].content)
    const dates = [...invite.matchAll(/^ {2}(\S+) ([DF]-\d) \|.*\| (\d{4}-\d\d-\d\d) \|/gm)].map(([, mot, numero, date]) => `${mot} ${numero} ${date}`)
    expect(dates).toEqual([`${devis} D-1 2027-01-01`, `${devis} D-2 2026-12-29`, `${facture} F-1 2027-01-01`, `${facture} F-2 2026-12-29`])
    // Les factures émises sont aussi dans les recettes de l'écran (27/12/2026) : ces totaux ne s'y ajoutent pas.
    expect(invite).toContain(locale === 'pt'
      ? 'Estes documentos, incluindo rascunhos e anulados, não se somam à faturação acima: as faturas emitidas já estão na lista das receitas.'
      : 'Ces documents, brouillons et annulés compris, ne s\'ajoutent pas au chiffre d\'affaires ci-dessus : les factures émises sont déjà dans la liste des recettes.')
  })
})

describe('POST /api/comptable-ai — réponse de secours en français', () => {
  it('cotisations de l’artisan : l’année en cours, celle des montants (25/12/2026)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) })
    onTestFinished(() => { vi.useRealTimers() })
    h.iaDisponible.mockResolvedValue(false)
    h.user = { id: nouveauCompte(), app_metadata: { role: 'artisan' } }
    const { json } = await demander({ message: 'Mes cotisations URSSAF ?', locale: 'fr', financialContext: { annualCAHT: 1000 } })
    expect(json).toMatchObject({ fallback: true, response: expect.stringMatching(/^💳 \*\*Cotisations URSSAF 2027\*\*/) })
  })
})

describe('POST /api/comptable-ai — qui a droit au contexte financier', () => {
  it('refuse un rôle sans accès à la comptabilité, sans rien lire', async () => {
    // Un ouvrier pointe ses heures ; les marges et les charges fixes de l'entreprise ne le concernent pas.
    salarieInvite('OUVRIER', { niveaux: { comptabilite: 'NONE', compta_btp: 'NONE' } })
    h.base.lignes.devis = [{ id: 'd-1', artisan_user_id: SOCIETE }]

    const { status, json } = await demander({ message: 'Quelle est la marge de la société ?' })

    expect(status).toBe(403)
    expect(json.code).toBe('aucun_droit_comptabilite')
    expect(requetes(h.base, 'devis', 'select')).toHaveLength(0)
    expect(requetes(h.base, 'charges_fixes', 'select')).toHaveLength(0)
    // Et surtout : aucun appel au modèle, donc aucune réponse inventée sur un contexte vide.
    expect(h.appelerIA).not.toHaveBeenCalled()
  })

  it('rend un motif PROPRE à la comptabilité, que l’écran peut traduire en portugais', async () => {
    // Deux défauts en un, trouvés par la relecture adverse. D'abord le code : `aucun_droit` existe déjà, mais
    // son texte parle « des devis et des factures » — l'afficher ici donnerait le mauvais motif. Ensuite la
    // langue : la route rend le français (une route n'a pas de langue) et c'est l'écran qui traduit. Deux
    // sociétés BTP portugaises sont en production ; leur salarié lisait une phrase française.
    salarieInvite('OUVRIER', { niveaux: { comptabilite: 'NONE', compta_btp: 'NONE' } })

    const { status, json } = await demander({ message: 'Qual é a margem da empresa?' })

    expect(status).toBe(403)
    expect(json.code).toBe('aucun_droit_comptabilite')
    expect(json.error).toContain('comptabilité')
    // Constante typée : le corps de la réponse arrive en `unknown`, et le contrôle des propriétés en excès de
    // TypeScript refuse un littéral inline face au type étroit de `messageRefusDocuments`.
    const refus = { message: String(json.error), code: String(json.code) }
    expect(messageRefusDocuments(refus, true)).toBe('A sua função na empresa não dá acesso à contabilidade.')
    expect(messageRefusDocuments(refus, false))
      .toBe("Votre rôle dans l'entreprise ne donne pas accès à la comptabilité.")
  })

  it('accepte un rôle à qui le gérant a donné la comptabilité', async () => {
    salarieInvite('COMPTABLE', { niveaux: { compta_btp: 'FULL' } })
    const { status } = await demander({ message: 'Quelle est la marge ?' })
    expect(status).toBe(200)
    expect(filtres('devis')).toEqual([{ artisan_user_id: SOCIETE }])
  })

  it('refuse la LECTURE SEULE : il n’y a pas de demi-accès à ce contexte', async () => {
    // Le contexte injecté contient `membres_btp` en entier — salaires et coûts horaires — et les listes
    // « membres » et « equipes » n'ont aucune vue restreinte : il faut FULL pour les voir (perimetre-compte.ts).
    // L'agent rend du texte, qu'aucune projection ne filtre après coup. READ obtiendrait donc par Léa ce que
    // /api/btp refuse.
    salarieInvite('CHEF_CHANTIER', { niveaux: { comptabilite: 'READ', compta_btp: 'READ' } })
    h.base.lignes.membres_btp = [{ id: 'm-1', owner_id: SOCIETE, nom: 'Dupont', cout_horaire: 42 }]

    const { status, json } = await demander({ message: 'Combien gagne Dupont ?' })

    expect(status).toBe(403)
    expect(json.code).toBe('aucun_droit_comptabilite')
    expect(requetes(h.base, 'membres_btp', 'select')).toHaveLength(0)
    expect(h.appelerIA).not.toHaveBeenCalled()
  })

  it('refuse en 409 un rattachement que la base ne confirme pas', async () => {
    salarieInvite('SECRETAIRE', { sansLigneEquipe: true, niveaux: { comptabilite: 'FULL' } })

    const { status, json } = await demander({ message: 'Ma marge ?' })

    expect(status).toBe(409)
    expect(json.code).toBe('societe_non_resolue')
    expect(requetes(h.base, 'devis', 'select')).toHaveLength(0)
    expect(h.appelerIA).not.toHaveBeenCalled()
  })

  it('refuse un compte sans session', async () => {
    const { status } = await demander({ message: 'Ma marge ?' })
    expect(status).toBe(401)
  })
})

describe('POST /api/comptable-ai — équipe ou droits du compte illisibles (panne PostgREST, 28/11/2026)', () => {
  // Avant : la ligne d'équipe illisible rendait 409 `societe_non_resolue` (« aucune société active »), et des
  // dérogations illisibles laissaient les défauts du rôle décider seuls de l'accès au contexte financier. Désormais :
  // 503 `perimetre_illisible`, à réessayer, sans contexte lu ni modèle appelé.
  const PANNES = pannesDuPerimetre(() => h.base)
  consoleErreurMuette()

  it.each(PANNES)('%s : 503 perimetre_illisible, ni contexte lu ni modèle appelé', async (_cas, programmerPanne) => {
    salarieInvite('SECRETAIRE', { niveaux: { comptabilite: 'FULL' } })
    h.base.lignes.devis = [{ id: 'd-1', artisan_user_id: SOCIETE }]
    programmerPanne()

    const { status, json, retryAfter } = await demander({ message: 'Quelle est la marge de la société ?' })

    expect(status).toBe(503)
    expect(json.code).toBe('perimetre_illisible')
    expect(retryAfter).toBe('5')
    expect(requetes(h.base, 'devis', 'select')).toHaveLength(0)
    expect(requetes(h.base, 'charges_fixes', 'select')).toHaveLength(0)
    expect(h.appelerIA).not.toHaveBeenCalled()
  })
})

describe('POST /api/comptable-ai — mode direct (agent copropriété), intouché', () => {
  it('répond sans lire aucun contexte d’entreprise', async () => {
    // Ce mode sert l'agent copropriété : il n'enrichit rien et ne doit pas se mettre à résoudre une société.
    h.user = { id: nouveauCompte(), app_metadata: { role: 'coproprietaire' } }

    const { status, json } = await demander({ messages: [{ role: 'user', content: 'Bonjour' }] })

    expect(status).toBe(200)
    expect(json.reply).toBe('Réponse de Léa')
    expect(requetes(h.base, 'devis', 'select')).toHaveLength(0)
    expect(requetes(h.base, 'charges_fixes', 'select')).toHaveLength(0)
  })
})
