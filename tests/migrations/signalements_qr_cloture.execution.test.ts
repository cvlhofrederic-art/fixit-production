// @vitest-environment node
// tests/migrations/signalements_qr_cloture.execution.test.ts
//
// EXÉCUTION RÉELLE de la migration 20261207_signalements_qr_cloture.sql (e-mail de clôture au déclarant, décision du
// 07/12/2026) sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ; aucun service, aucune base distante) :
//   - ordres d'application possibles, chacun joué DEUX fois (rejouabilité, même schéma après chaque passe) : après la
//     chaîne complète (ordre de la production ; le renommage 20261126b, qui ne touche que des commentaires et
//     auth.users, a son propre essai), et juste après la migration d'origine (elle ne dépend que de signalements_qr) ;
//   - contraintes : commentaire de 1 à 1 000 caractères (comptés comme la route, émojis compris), erreur de 1 à 500,
//     e-mail envoyé OU en erreur ; toutes validées ;
//   - le changement de statut conditionné par le statut lu ne réussit qu'une fois (base de l'envoi unique) ;
//   - droits inchangés : anon et authenticated ne lisent ni n'écrivent les colonnes nouvelles, service_role oui.
// Aucune donnée réelle : copropriété et déclarant d'exemple.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { COLONNES_CLOTURE_QR, COMMENTAIRE_CLOTURE_MAX_QR } from '@/lib/vitfixsignal/cloture'
import { MIGRATIONS_SIGNALEMENTS_QR, creerBaseSignalementsQr, empreinteSchemaQr, erreurPg, type ErreurPg } from '../helpers/pglite-signalements'

const CLOTURE = '20261207_signalements_qr_cloture.sql'
const CONTRAINTES = [
  'signalements_qr_cloture_commentaire_longueur', 'signalements_qr_cloture_email_erreur_longueur', 'signalements_qr_cloture_email_etat',
]

async function colonnesCloture(db: PGlite): Promise<Array<{ attname: string; type: string; attnotnull: boolean }>> {
  const { rows } = await db.query<{ attname: string; type: string; attnotnull: boolean }>(
    `SELECT attname, format_type(atttypid, atttypmod) AS type, attnotnull FROM pg_attribute
      WHERE attrelid = 'signalements_qr'::regclass AND attname LIKE 'cloture_%' AND NOT attisdropped ORDER BY attnum`)
  return rows
}

describe('ordres d’application, chacun joué deux fois', () => {
  const ORDRES: Array<{ nom: string; migrations: string[] }> = [
    { nom: 'chaîne complète puis clôture (ordre de la production)', migrations: [...MIGRATIONS_SIGNALEMENTS_QR, CLOTURE] },
    { nom: 'juste après la migration d’origine (elle ne dépend que de signalements_qr)', migrations: ['20261104_signalements_qr.sql', CLOTURE] },
  ]

  it.each(ORDRES)('$nom : aucune erreur, même schéma après chaque passe, colonnes et contraintes attendues', async ({ migrations }) => {
    let premiere = new Map<string, string>()
    const db = await creerBaseSignalementsQr({ passes: 2, migrations, apresPremierePasse: async (base) => { premiere = await empreinteSchemaQr(base) } })
    try {
      const seconde = await empreinteSchemaQr(db)
      expect(premiere.size).toBeGreaterThan(0)
      expect(Object.fromEntries(seconde)).toEqual(Object.fromEntries(premiere))
      expect(await colonnesCloture(db)).toEqual([
        { attname: 'cloture_commentaire', type: 'text', attnotnull: false },
        { attname: 'cloture_email_envoye_le', type: 'timestamp with time zone', attnotnull: false },
        { attname: 'cloture_email_erreur', type: 'text', attnotnull: false },
      ])
      expect((await colonnesCloture(db)).map((c) => c.attname)).toEqual([...COLONNES_CLOTURE_QR])
      for (const contrainte of CONTRAINTES) {
        const definition = premiere.get(`contrainte signalements_qr.${contrainte}`)
        expect(definition, contrainte).toBeDefined()
        expect(definition, contrainte).not.toContain('NON VALIDÉE')
      }
    } finally {
      await db.close()
    }
  }, 120_000)
})

// ── Règles, sur la chaîne complète ──────────────────────────────────────────────────────────────────────────────────

let db: PGlite
let signalement = ''

beforeAll(async () => {
  db = await creerBaseSignalementsQr({ migrations: [...MIGRATIONS_SIGNALEMENTS_QR, CLOTURE] })
}, 120_000)
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec('BEGIN')
  const copro = await db.query<{ id: string }>(
    `INSERT INTO signalements_qr_coproprietes (nom, adresse, jeton) VALUES ('Résidence Exemple', '', replace(gen_random_uuid()::text, '-', '')) RETURNING id`)
  const cree = await db.query<{ id: string }>(
    `INSERT INTO signalements_qr (copropriete_id, prenom, nom, telephone, email, etage, num_lot, type_intervention, description)
     VALUES ($1, 'Prénom', 'Déclarant', '0600000000', 'declarant@exemple.test', '1', '7', 'Plomberie', 'Fuite d’eau au plafond') RETURNING id`,
    [copro.rows[0].id])
  signalement = cree.rows[0].id
})
afterEach(async () => { await db.exec('ROLLBACK') })

/** Écriture dans un point de sauvegarde : l'erreur est rendue et la transaction du test continue. */
async function ecrire(sql: string, params: unknown[] = [], role?: 'service_role' | 'anon' | 'authenticated'): Promise<{ lignes: number; erreur: ErreurPg | null }> {
  await db.exec('SAVEPOINT appel')
  try {
    if (role) await db.exec(`SET LOCAL ROLE ${role}`)
    const r = await db.query(sql, params)
    if (role) await db.exec('RESET ROLE')
    await db.exec('RELEASE SAVEPOINT appel')
    return { lignes: r.affectedRows ?? r.rows.length, erreur: null }
  } catch (e) {
    await db.exec('ROLLBACK TO SAVEPOINT appel')
    await db.exec('RELEASE SAVEPOINT appel')
    return { lignes: 0, erreur: erreurPg(e) }
  }
}

describe('contraintes des colonnes de clôture', () => {
  it('signalement déjà reçu : les trois colonnes à NULL', async () => {
    const { rows } = await db.query(`SELECT cloture_commentaire, cloture_email_envoye_le, cloture_email_erreur FROM signalements_qr WHERE id = $1`, [signalement])
    expect(rows).toEqual([{ cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null }])
  })

  it('commentaire : 1 000 caractères acceptés, émojis comptés pour un ; 1 001 et la chaîne vide refusés (23514)', async () => {
    const maj = `UPDATE signalements_qr SET cloture_commentaire = $2 WHERE id = $1`
    expect((await ecrire(maj, [signalement, 'a'.repeat(COMMENTAIRE_CLOTURE_MAX_QR)])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, '🙂'.repeat(COMMENTAIRE_CLOTURE_MAX_QR)])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, 'a'.repeat(COMMENTAIRE_CLOTURE_MAX_QR + 1)])).erreur?.code).toBe('23514')
    expect((await ecrire(maj, [signalement, ''])).erreur?.code).toBe('23514')
    expect((await ecrire(maj, [signalement, null])).erreur).toBeNull()
  })

  it('erreur d’envoi : 500 caractères au plus, jamais vide', async () => {
    const maj = `UPDATE signalements_qr SET cloture_email_erreur = $2 WHERE id = $1`
    expect((await ecrire(maj, [signalement, 'x'.repeat(500)])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, 'x'.repeat(501)])).erreur?.code).toBe('23514')
    expect((await ecrire(maj, [signalement, ''])).erreur?.code).toBe('23514')
  })

  it('e-mail envoyé OU en erreur, jamais les deux', async () => {
    const maj = `UPDATE signalements_qr SET cloture_email_envoye_le = $2, cloture_email_erreur = $3 WHERE id = $1`
    expect((await ecrire(maj, [signalement, '2026-12-07T09:00:00Z', null])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, null, 'refus du service'])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, '2026-12-07T09:00:00Z', 'refus du service'])).erreur?.code).toBe('23514')
  })
})

describe('envoi unique : le changement de statut conditionné par le statut lu ne réussit qu’une fois', () => {
  it('première écriture : une ligne ; la même demande rejouée : aucune', async () => {
    const cloturer = `UPDATE signalements_qr SET statut = 'terminee', cloture_commentaire = $2, cloture_email_envoye_le = NULL, cloture_email_erreur = NULL
                       WHERE id = $1 AND statut = 'en_attente'`
    expect((await ecrire(cloturer, [signalement, 'Réparé ce matin.'])).lignes).toBe(1)
    expect((await ecrire(cloturer, [signalement, 'Réparé ce matin.'])).lignes).toBe(0)
  })
})

describe('droits inchangés : clé service seulement', () => {
  it.each(['anon', 'authenticated'] as const)('%s : ne lit aucune ligne et n’écrit rien dans les colonnes de clôture', async (role) => {
    await db.exec('SAVEPOINT lecture')
    await db.exec(`SET LOCAL ROLE ${role}`)
    const lues = await db.query(`SELECT cloture_commentaire FROM signalements_qr`).then((r) => r.rows.length, () => 0)
    await db.exec('ROLLBACK TO SAVEPOINT lecture')
    await db.exec('RELEASE SAVEPOINT lecture')
    expect(lues).toBe(0)
    const ecrit = await ecrire(`UPDATE signalements_qr SET cloture_commentaire = 'x' WHERE id = $1`, [signalement], role)
    expect(ecrit.lignes).toBe(0)
    const { rows } = await db.query(`SELECT cloture_commentaire FROM signalements_qr WHERE id = $1`, [signalement])
    expect(rows).toEqual([{ cloture_commentaire: null }])
  })

  it('service_role : écrit et relit', async () => {
    const ecrit = await ecrire(`UPDATE signalements_qr SET cloture_commentaire = 'Réparé.' WHERE id = $1`, [signalement], 'service_role')
    expect(ecrit).toEqual({ lignes: 1, erreur: null })
  })
})
