// @vitest-environment node
// tests/migrations/signalements_qr_cloture.execution.test.ts
//
// EXÉCUTION RÉELLE de la migration 20261207_signalements_qr_cloture.sql (e-mail de clôture au déclarant, décision du
// 07/12/2026) sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ; aucun service, aucune base distante) :
//   - ordres d'application possibles, chacun joué DEUX fois (rejouabilité, même schéma après chaque passe) : après la
//     chaîne complète (ordre de la production ; le renommage 20261126b, qui ne touche que des commentaires et
//     auth.users, a son propre essai), et juste après la migration d'origine (elle ne dépend que de signalements_qr) ;
//   - contraintes : commentaire de 1 à 1 000 caractères (comptés comme la route, émojis compris), erreur de 1 à 500,
//     e-mail envoyé OU en erreur, rien de la clôture sans sa date ; toutes validées ;
//   - le changement de statut conditionné par le statut lu ne réussit qu'une fois (base de l'envoi unique) ;
//   - conservation : la purge efface le commentaire et la raison d'échec des clôtures de plus de 12 mois, garde le
//     signalement, son statut et ses dates, ne touche pas les clôtures plus récentes, et ne trouve plus rien relancée ;
//   - droits : anon et authenticated ne lisent ni n'écrivent les colonnes nouvelles et ne lancent pas la purge,
//     service_role oui.
// Aucune donnée réelle : copropriété et déclarant d'exemple.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { COLONNES_CLOTURE_QR, COMMENTAIRE_CLOTURE_MAX_QR } from '@/lib/vitfixsignal/cloture'
import { MIGRATIONS_SIGNALEMENTS_QR, creerBaseSignalementsQr, empreinteSchemaQr, erreurPg, type ErreurPg } from '../helpers/pglite-signalements'

const CLOTURE = '20261207_signalements_qr_cloture.sql'
const CONTRAINTES = [
  'signalements_qr_cloture_commentaire_longueur', 'signalements_qr_cloture_email_erreur_longueur', 'signalements_qr_cloture_email_etat',
  'signalements_qr_cloture_datee',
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
        { attname: 'cloture_le', type: 'timestamp with time zone', attnotnull: false },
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
      // L'index partiel de la purge.
      expect(premiere.get('index idx_signalements_qr_cloture_le')).toMatch(/USING btree \(cloture_le\) WHERE \(cloture_le IS NOT NULL\)/)
      // La purge : présente, avec ses droits (service_role seul), identique après la seconde passe.
      const purge = premiere.get('fonction signalements_qr_cloture_purger()')
      expect(purge).toBeDefined()
      expect(purge).toMatch(/service_role=X/)
      expect(purge).not.toMatch(/(^|[{,])(anon|authenticated)?=X/)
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

/** Lecture dans un point de sauvegarde, sous un rôle : les lignes lues, ou l'erreur de PostgreSQL (jamais avalée). */
async function lire(sql: string, role: 'anon' | 'authenticated'): Promise<{ lignes: number; erreur: ErreurPg | null }> {
  await db.exec('SAVEPOINT lecture')
  try {
    await db.exec(`SET LOCAL ROLE ${role}`)
    const r = await db.query(sql)
    return { lignes: r.rows.length, erreur: null }
  } catch (e) {
    return { lignes: 0, erreur: erreurPg(e) }
  } finally {
    await db.exec('ROLLBACK TO SAVEPOINT lecture')
    await db.exec('RELEASE SAVEPOINT lecture')
  }
}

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
  it('signalement déjà reçu : les quatre colonnes à NULL', async () => {
    const { rows } = await db.query(`SELECT cloture_le, cloture_commentaire, cloture_email_envoye_le, cloture_email_erreur FROM signalements_qr WHERE id = $1`, [signalement])
    expect(rows).toEqual([{ cloture_le: null, cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null }])
  })

  it('rien de la clôture sans sa date : commentaire, date d’envoi ou raison d’échec refusés tant que cloture_le est NULL (23514)', async () => {
    for (const [colonne, valeur] of [['cloture_commentaire', 'Réparé.'], ['cloture_email_envoye_le', '2026-12-07T09:00:00Z'], ['cloture_email_erreur', 'refus du service']]) {
      expect((await ecrire(`UPDATE signalements_qr SET ${colonne} = $2 WHERE id = $1`, [signalement, valeur])).erreur?.code, colonne).toBe('23514')
    }
    expect((await ecrire(`UPDATE signalements_qr SET cloture_le = now(), cloture_commentaire = 'Réparé.' WHERE id = $1`, [signalement])).erreur).toBeNull()
    // La date seule est permise : clôture sans e-mail demandé.
    expect((await ecrire(`UPDATE signalements_qr SET cloture_commentaire = NULL WHERE id = $1`, [signalement])).erreur).toBeNull()
  })

  it('commentaire : 1 000 caractères acceptés, émojis comptés pour un ; 1 001 et la chaîne vide refusés (23514)', async () => {
    await db.query(`UPDATE signalements_qr SET cloture_le = now() WHERE id = $1`, [signalement])
    const maj = `UPDATE signalements_qr SET cloture_commentaire = $2 WHERE id = $1`
    expect((await ecrire(maj, [signalement, 'a'.repeat(COMMENTAIRE_CLOTURE_MAX_QR)])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, '🙂'.repeat(COMMENTAIRE_CLOTURE_MAX_QR)])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, 'a'.repeat(COMMENTAIRE_CLOTURE_MAX_QR + 1)])).erreur?.code).toBe('23514')
    expect((await ecrire(maj, [signalement, ''])).erreur?.code).toBe('23514')
    expect((await ecrire(maj, [signalement, null])).erreur).toBeNull()
  })

  it('erreur d’envoi : 500 caractères au plus, jamais vide', async () => {
    await db.query(`UPDATE signalements_qr SET cloture_le = now() WHERE id = $1`, [signalement])
    const maj = `UPDATE signalements_qr SET cloture_email_erreur = $2 WHERE id = $1`
    expect((await ecrire(maj, [signalement, 'x'.repeat(500)])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, 'x'.repeat(501)])).erreur?.code).toBe('23514')
    expect((await ecrire(maj, [signalement, ''])).erreur?.code).toBe('23514')
  })

  it('e-mail envoyé OU en erreur, jamais les deux', async () => {
    await db.query(`UPDATE signalements_qr SET cloture_le = now() WHERE id = $1`, [signalement])
    const maj = `UPDATE signalements_qr SET cloture_email_envoye_le = $2, cloture_email_erreur = $3 WHERE id = $1`
    expect((await ecrire(maj, [signalement, '2026-12-07T09:00:00Z', null])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, null, 'refus du service'])).erreur).toBeNull()
    expect((await ecrire(maj, [signalement, '2026-12-07T09:00:00Z', 'refus du service'])).erreur?.code).toBe('23514')
  })
})

describe('envoi unique : le changement de statut conditionné par le statut lu ne réussit qu’une fois', () => {
  it('première écriture : une ligne ; la même demande rejouée : aucune', async () => {
    // L'écriture de la route : statut, date de la clôture, colonnes de l'envoi remises à NULL.
    const cloturer = `UPDATE signalements_qr SET statut = 'terminee', cloture_le = now(), cloture_commentaire = NULL, cloture_email_envoye_le = NULL, cloture_email_erreur = NULL
                       WHERE id = $1 AND statut = 'en_attente'`
    expect((await ecrire(cloturer, [signalement])).lignes).toBe(1)
    expect((await ecrire(cloturer, [signalement])).lignes).toBe(0)
  })
})

describe('conservation : purge 12 mois après la clôture', () => {
  const LIRE = `SELECT statut, cloture_le IS NOT NULL AS datee, cloture_commentaire, cloture_email_envoye_le IS NOT NULL AS envoye, cloture_email_erreur
                  FROM signalements_qr WHERE id = $1`
  const purger = async (): Promise<number> => Number((await db.query<{ n: string | number }>(`SELECT signalements_qr_cloture_purger() AS n`)).rows[0].n)

  /** Un second signalement de la même copropriété, pour comparer deux âges de clôture. */
  async function autreSignalement(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO signalements_qr (copropriete_id, prenom, nom, telephone, email, etage, num_lot, type_intervention, description)
       SELECT copropriete_id, 'Prénom', 'Déclarant', '0600000000', 'autre@exemple.test', '2', '8', 'Plomberie', 'Fuite d’eau en cave'
         FROM signalements_qr WHERE id = $1 RETURNING id`, [signalement])
    return rows[0].id
  }

  it('clôture de plus de 12 mois : commentaire et raison d’échec effacés ; le signalement, son statut et ses dates restent', async () => {
    const autre = await autreSignalement()
    await db.query(`UPDATE signalements_qr SET statut = 'terminee', cloture_le = now() - interval '12 months 1 day', cloture_commentaire = 'Réparé ce matin.',
                      cloture_email_envoye_le = now() - interval '12 months 1 day' WHERE id = $1`, [signalement])
    await db.query(`UPDATE signalements_qr SET statut = 'annulee', cloture_le = now() - interval '13 months', cloture_email_erreur = 'refus du service' WHERE id = $1`, [autre])
    expect(await purger()).toBe(2)
    expect((await db.query(LIRE, [signalement])).rows).toEqual([{ statut: 'terminee', datee: true, cloture_commentaire: null, envoye: true, cloture_email_erreur: null }])
    expect((await db.query(LIRE, [autre])).rows).toEqual([{ statut: 'annulee', datee: true, cloture_commentaire: null, envoye: false, cloture_email_erreur: null }])
    // Aucune ligne supprimée, et le reste du signalement est intact.
    const { rows } = await db.query(`SELECT email, description FROM signalements_qr WHERE id = $1`, [signalement])
    expect(rows).toEqual([{ email: 'declarant@exemple.test', description: 'Fuite d’eau au plafond' }])
  })

  it('clôture de moins de 12 mois : rien n’est effacé', async () => {
    await db.query(`UPDATE signalements_qr SET statut = 'terminee', cloture_le = now() - interval '12 months' + interval '1 day', cloture_commentaire = 'Réparé ce matin.' WHERE id = $1`, [signalement])
    expect(await purger()).toBe(0)
    expect((await db.query(LIRE, [signalement])).rows[0]).toMatchObject({ cloture_commentaire: 'Réparé ce matin.' })
  })

  it('rejouable : relancée, elle ne trouve plus rien ; une clôture ancienne sans texte n’est pas comptée', async () => {
    const autre = await autreSignalement()
    await db.query(`UPDATE signalements_qr SET statut = 'terminee', cloture_le = now() - interval '2 years', cloture_commentaire = 'Réparé.' WHERE id = $1`, [signalement])
    await db.query(`UPDATE signalements_qr SET statut = 'terminee', cloture_le = now() - interval '2 years', cloture_email_envoye_le = now() - interval '2 years' WHERE id = $1`, [autre])
    expect(await purger()).toBe(1)
    expect(await purger()).toBe(0)
  })

  it('signalement rouvert depuis : la durée court toujours de sa dernière clôture', async () => {
    await db.query(`UPDATE signalements_qr SET statut = 'en_cours', cloture_le = now() - interval '14 months', cloture_commentaire = 'Réparé.' WHERE id = $1`, [signalement])
    expect(await purger()).toBe(1)
    expect((await db.query(LIRE, [signalement])).rows[0]).toMatchObject({ statut: 'en_cours', cloture_commentaire: null })
  })
})

describe('droits inchangés : clé service seulement', () => {
  // RLS activée sans politique (20261104) : la lecture d'anon ou d'authenticated réussit et ne rend AUCUNE ligne.
  // Toute erreur (colonne inconnue, table absente…) ferait donc échouer le test au lieu de passer pour « rien lu ».
  const LECTURE_REFUSEE = { lignes: 0, erreur: null }

  it.each(['anon', 'authenticated'] as const)('%s : ne lit aucune ligne et n’écrit rien dans les colonnes de clôture', async (role) => {
    // La ligne existe bien (lue ici sans changer de rôle) : « aucune ligne » ci-dessous n'est pas une table vide.
    expect((await db.query(`SELECT id FROM signalements_qr WHERE id = $1`, [signalement])).rows).toHaveLength(1)
    const lues = await lire(`SELECT cloture_commentaire FROM signalements_qr`, role)
    expect(lues).toEqual(LECTURE_REFUSEE)
    const ecrit = await ecrire(`UPDATE signalements_qr SET cloture_le = now(), cloture_commentaire = 'x' WHERE id = $1`, [signalement], role)
    expect(ecrit.lignes).toBe(0)
    const { rows } = await db.query(`SELECT cloture_commentaire FROM signalements_qr WHERE id = $1`, [signalement])
    expect(rows).toEqual([{ cloture_commentaire: null }])
  })

  it('service_role : écrit et relit', async () => {
    const ecrit = await ecrire(`UPDATE signalements_qr SET cloture_le = now(), cloture_commentaire = 'Réparé.' WHERE id = $1`, [signalement], 'service_role')
    expect(ecrit).toEqual({ lignes: 1, erreur: null })
  })

  it.each(['anon', 'authenticated'] as const)('%s : ne peut pas lancer la purge (42501)', async (role) => {
    expect((await ecrire(`SELECT signalements_qr_cloture_purger()`, [], role)).erreur?.code).toBe('42501')
  })

  it('service_role : lance la purge', async () => {
    await db.query(`UPDATE signalements_qr SET cloture_le = now() - interval '2 years', cloture_commentaire = 'Réparé.' WHERE id = $1`, [signalement])
    expect((await ecrire(`SELECT signalements_qr_cloture_purger()`, [], 'service_role')).erreur).toBeNull()
    const { rows } = await db.query(`SELECT cloture_commentaire FROM signalements_qr WHERE id = $1`, [signalement])
    expect(rows).toEqual([{ cloture_commentaire: null }])
  })
})
