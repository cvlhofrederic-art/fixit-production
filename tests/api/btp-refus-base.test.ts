// @vitest-environment node
// tests/api/btp-refus-base.test.ts — POST /api/btp quand la base refuse l'écriture (constats donnees-btp-12,
// base-de-donnees-13 et api-coeur-15 pour la partie /api/btp, 15/11/2026).
//
// Avant : tout refus de la base devenait « Erreur serveur ». Supprimer un chantier auquel une situation, une retenue,
// un sous-traitant, un devis ou une facture est rattaché échouait sans que l'on sache pourquoi.
// Maintenant : le refus est traduit en message clair (409 pour une suppression bloquée par une fiche rattachée,
// 404 pour une fiche introuvable, 400 pour une valeur refusée). Le détail brut de la base, qui peut contenir les
// valeurs de la ligne, ne part jamais vers le navigateur.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; app_metadata?: Record<string, unknown> },
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})

const { POST } = await import('@/app/api/btp/route')
const { nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const CHANTIER = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const MEMBRE = 'd4d4d4d4-0000-4000-8000-000000000001'

const poster = async (corps: Record<string, unknown>) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/btp', {
    method: 'POST',
    headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  const texte = await res.text()
  return { status: res.status, texte, json: JSON.parse(texte) as Record<string, unknown> }
}

/** Refus de suppression tel que PostgreSQL le formule (clé étrangère sans règle de suppression). */
const refusCleEtrangere = (supprimee: string, rattachee: string) => ({
  code: '23503',
  message: `update or delete on table "${supprimee}" violates foreign key constraint "${rattachee}_chantier_id_fkey" on table "${rattachee}"`,
  details: `Key (id)=(${CHANTIER}) is still referenced from table "${rattachee}".`,
})

beforeEach(() => {
  h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe' } }
  h.base = nouvelleBase({
    chantiers_btp: [{ id: CHANTIER, owner_id: SOCIETE, titre: 'Rénovation cuisine' }],
    membres_btp: [{ id: MEMBRE, owner_id: SOCIETE, prenom: 'Paul', nom: 'Durand' }],
  })
})

describe('POST /api/btp — suppression d’un chantier refusée par la base', () => {
  const CAS: Array<[string, string]> = [
    ['situations_btp', 'une situation de travaux y est rattachée'],
    ['retenues_btp', 'une retenue de garantie y est rattachée'],
    ['dc4_btp', 'un sous-traitant (DC4) y est rattaché'],
    ['devis', 'un devis y est rattaché'],
    ['factures', 'une facture y est rattachée'],
  ]

  for (const [rattachee, raison] of CAS) {
    it(`${rattachee} rattaché : 409 « Ce chantier ne peut pas être supprimé : ${raison}. »`, async () => {
      h.base.erreurs.push({ table: 'chantiers_btp', operation: 'delete', erreur: refusCleEtrangere('chantiers_btp', rattachee) })

      const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

      expect(res.status).toBe(409)
      expect(res.json).toEqual({ error: `Ce chantier ne peut pas être supprimé : ${raison}.` })
      expect(h.base.lignes.chantiers_btp).toHaveLength(1)
    })
  }

  it('fiche rattachée non reconnue dans le message : refus clair quand même', async () => {
    h.base.erreurs.push({ table: 'chantiers_btp', operation: 'delete', erreur: { code: '23503', message: 'foreign key violation' } })
    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })
    expect(res.status).toBe(409)
    expect(res.json.error).toBe('Ce chantier ne peut pas être supprimé : d\'autres données y sont rattachées.')
  })

  it('membre de l’équipe encore cité par un pointage : 409 avec le bon sujet', async () => {
    h.base.erreurs.push({
      table: 'membres_btp', operation: 'delete',
      erreur: { code: '23503', message: 'update or delete on table "membres_btp" violates foreign key constraint "pointages_btp_membre_id_fkey" on table "pointages_btp"' },
    })
    const res = await poster({ table: 'membres_btp', action: 'delete', id: MEMBRE })
    expect(res.status).toBe(409)
    expect(res.json.error).toBe('Ce membre de l\'équipe ne peut pas être supprimé : un pointage y est rattaché.')
  })
})

// Décision de Frédéric du 29/11/2026 : depuis qu'une obra créée par import est rattachée à son devis (#876), elle ne
// pouvait plus être supprimée (devis.chantier_id sans règle de suppression, migration 060). Supprimer une obra délie
// désormais ses devis ; si autre chose la retient, rien ne change (devis rattachés de nouveau, refus clair).
describe('POST /api/btp — obra retenue par ses devis', () => {
  const DEVIS_A = 'c0c0c0c0-0000-4000-8000-0000000000a1'
  const DEVIS_SALARIE = 'c0c0c0c0-0000-4000-8000-0000000000a2'
  const DEVIS_AUTRE_OBRA = 'c0c0c0c0-0000-4000-8000-0000000000a3'
  const DEVIS_LIBRE = 'c0c0c0c0-0000-4000-8000-0000000000a4'
  const AUTRE_OBRA = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c99'
  const retenueUneFois = (rattachee: string) =>
    ({ table: 'chantiers_btp', operation: 'delete' as const, erreur: refusCleEtrangere('chantiers_btp', rattachee), fois: 1 })
  const chantierDu = (id: string) => h.base.lignes.devis.find(d => d.id === id)?.chantier_id

  beforeEach(() => {
    h.base.lignes.devis = [
      { id: DEVIS_A, artisan_user_id: SOCIETE, numero: 'ORC-2026-014', chantier_id: CHANTIER },
      // Devis d'un salarié invité enregistré sous son propre compte (avant le 25/11/2026) : il retient aussi l'obra.
      { id: DEVIS_SALARIE, artisan_user_id: 'e9e9e9e9-0000-4000-8000-000000000001', numero: 'ORC-2026-009', chantier_id: CHANTIER },
      { id: DEVIS_AUTRE_OBRA, artisan_user_id: SOCIETE, numero: 'ORC-2026-020', chantier_id: AUTRE_OBRA },
      // Devis libre : ni délié ni rattaché par erreur au retour.
      { id: DEVIS_LIBRE, artisan_user_id: SOCIETE, numero: 'ORC-2026-021', chantier_id: null },
    ]
  })

  it('seuls des devis la retiennent : ils sont déliés (et restent), puis l’obra est supprimée', async () => {
    h.base.erreurs.push(retenueUneFois('devis'))

    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

    expect(res.status).toBe(200)
    expect(res.json).toEqual({ deleted: true, devisDelies: 2 })
    expect(h.base.lignes.chantiers_btp).toHaveLength(0)
    expect(h.base.lignes.devis).toHaveLength(4)
    expect([chantierDu(DEVIS_A), chantierDu(DEVIS_SALARIE)]).toEqual([null, null])
    // Le devis d'une autre obra et le devis libre ne sont pas touchés.
    expect([chantierDu(DEVIS_AUTRE_OBRA), chantierDu(DEVIS_LIBRE)]).toEqual([AUTRE_OBRA, null])
  })

  it('une facture la retient aussi : les devis sont rattachés de nouveau, l’obra reste, le refus nomme la facture', async () => {
    h.base.erreurs.push(retenueUneFois('devis'), retenueUneFois('factures'))

    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

    expect(res.status).toBe(409)
    expect(res.json).toEqual({ error: 'Ce chantier ne peut pas être supprimé : une facture y est rattachée.' })
    expect(h.base.lignes.chantiers_btp).toHaveLength(1)
    // Seuls les devis déliés reviennent : le devis libre reste libre.
    expect([chantierDu(DEVIS_A), chantierDu(DEVIS_SALARIE), chantierDu(DEVIS_AUTRE_OBRA), chantierDu(DEVIS_LIBRE)])
      .toEqual([CHANTIER, CHANTIER, AUTRE_OBRA, null])
  })

  it('devis rattaché à une autre obra pendant la suppression : le retour ne l’écrase pas', async () => {
    h.base.erreurs.push(retenueUneFois('devis'), retenueUneFois('factures'))
    // Le second refus arrive après qu'un enregistrement venu d'un autre onglet a rattaché DEVIS_A à AUTRE_OBRA.
    const original = h.base.erreurs[1]
    h.base.erreurs[1] = {
      ...original,
      get erreur() { h.base.lignes.devis.find(d => d.id === DEVIS_A)!.chantier_id = AUTRE_OBRA; return original.erreur },
    }

    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

    expect(res.status).toBe(409)
    expect([chantierDu(DEVIS_A), chantierDu(DEVIS_SALARIE)]).toEqual([AUTRE_OBRA, CHANTIER])
  })

  it('le retour échoue (panne) : le refus d’origine part quand même', async () => {
    h.base.erreurs.push(retenueUneFois('devis'), retenueUneFois('factures'))
    // Au second refus (déliement déjà fait), la prochaine écriture de devis, le retour, tombe en panne.
    const original = h.base.erreurs[1]
    h.base.erreurs[1] = {
      ...original,
      get erreur() {
        h.base.erreurs.push({ table: 'devis', operation: 'update', erreur: { code: '57014', message: 'canceling statement due to statement timeout' }, fois: 1 })
        return original.erreur
      },
    }

    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

    expect(res.status).toBe(409)
    expect(res.json.error).toBe('Ce chantier ne peut pas être supprimé : une facture y est rattachée.')
    expect(h.base.lignes.chantiers_btp).toHaveLength(1)
    expect(requetes(h.base, 'devis', 'update')).toHaveLength(2)
  })

  it('retenue par autre chose qu’un devis : aucun devis n’est touché', async () => {
    h.base.erreurs.push(retenueUneFois('pointages_btp'))

    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

    expect(res.status).toBe(409)
    expect(res.json.error).toBe('Ce chantier ne peut pas être supprimé : un pointage y est rattaché.')
    expect(requetes(h.base, 'devis', 'update')).toHaveLength(0)
    expect(chantierDu(DEVIS_A)).toBe(CHANTIER)
  })

  it('les devis ne peuvent pas être déliés (panne) : l’obra reste, sans seconde suppression', async () => {
    h.base.erreurs.push(retenueUneFois('devis'), { table: 'devis', operation: 'update', erreur: { code: '57014', message: 'canceling statement due to statement timeout' }, fois: 1 })

    const res = await poster({ table: 'chantiers_btp', action: 'delete', id: CHANTIER })

    expect(res.status).toBe(500)
    expect(res.json).toEqual({ error: 'Erreur serveur' })
    expect(h.base.lignes.chantiers_btp).toHaveLength(1)
    expect(requetes(h.base, 'chantiers_btp', 'delete')).toHaveLength(1)
    expect(chantierDu(DEVIS_A)).toBe(CHANTIER)
  })

  it('une autre fiche retenue par une table nommée « devis » n’est pas concernée (seule une obra délie ses devis)', async () => {
    h.base.erreurs.push({
      table: 'membres_btp', operation: 'delete', fois: 1,
      erreur: { code: '23503', message: 'update or delete on table "membres_btp" violates foreign key constraint "devis_membre_id_fkey" on table "devis"' },
    })
    const res = await poster({ table: 'membres_btp', action: 'delete', id: MEMBRE })
    expect(res.status).toBe(409)
    expect(requetes(h.base, 'devis', 'update')).toHaveLength(0)
  })
})

describe('POST /api/btp — autres refus de la base', () => {
  it('modification d’une fiche introuvable (supprimée, ou d’un autre compte) : 404', async () => {
    const res = await poster({ table: 'chantiers_btp', action: 'update', id: 'f0f0f0f0-0000-4000-8000-000000000009', data: { statut: 'Terminé' } })
    expect(res.status).toBe(404)
    expect(res.json.error).toMatch(/Fiche introuvable/)
  })

  it('valeur refusée par une contrainte de la base : 400 qui nomme le champ', async () => {
    h.base.erreurs.push({
      table: 'chantiers_btp', operation: 'insert',
      erreur: { code: '23514', message: 'new row for relation "chantiers_btp" violates check constraint "chantiers_btp_statut_check"', details: 'Failing row contains (Rénovation, M. Martin, 06 00 00 00 00).' },
    })
    const res = await poster({ table: 'chantiers_btp', action: 'insert', data: { titre: 'Rénovation', statut: 'Archivé' } })
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('Enregistrement refusé : valeur non autorisée pour statut.')
    expect(res.texte).not.toMatch(/Failing row|06 00 00/)
  })

  it('champ obligatoire selon la base : 400 qui le nomme, sans les valeurs de la ligne', async () => {
    h.base.erreurs.push({
      table: 'pointages_btp', operation: 'insert',
      erreur: { code: '23502', message: 'null value in column "employe" of relation "pointages_btp" violates not-null constraint', details: 'Failing row contains (Paul Durand, 2026-11-15).' },
    })
    const res = await poster({ table: 'pointages_btp', action: 'insert', data: { employe: 'Paul Durand', date: '2026-11-15', heure_arrivee: '08:00' } })
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('Enregistrement refusé : champ obligatoire manquant (employe).')
    expect(res.texte).not.toMatch(/Failing row/)
  })

  it('valeur au mauvais format selon la base (date impossible) : 400', async () => {
    h.base.erreurs.push({ table: 'chantiers_btp', operation: 'insert', erreur: { code: '22008', message: 'date/time field value out of range: "2026-02-31"' } })
    const res = await poster({ table: 'chantiers_btp', action: 'insert', data: { titre: 'Toiture', date_debut: '2026-02-31' } })
    expect(res.status).toBe(400)
    expect(res.json.error).toMatch(/bon format/)
    expect(res.texte).not.toMatch(/2026-02-31/)
  })

  it('fiche déjà existante (unicité) : 409', async () => {
    h.base.erreurs.push({ table: 'charges_fixes', operation: 'insert', erreur: { code: '23505', message: 'duplicate key value violates unique constraint "charges_fixes_pkey"' } })
    const res = await poster({ table: 'charges_fixes', action: 'insert', data: { label: 'Loyer', montant: 900, frequence: 'mensuel', categorie: 'loyer' } })
    expect(res.status).toBe(409)
    expect(res.json.error).toMatch(/existe déjà/)
  })

  it('témoin : panne quelconque, toujours « Erreur serveur », sans détail interne', async () => {
    h.base.erreurs.push({ table: 'chantiers_btp', operation: 'insert', erreur: { code: '57014', message: 'canceling statement due to statement timeout' } })
    const res = await poster({ table: 'chantiers_btp', action: 'insert', data: { titre: 'Toiture' } })
    expect(res.status).toBe(500)
    expect(res.json).toEqual({ error: 'Erreur serveur' })
  })
})
