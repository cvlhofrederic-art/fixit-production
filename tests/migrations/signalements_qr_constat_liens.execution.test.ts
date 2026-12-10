// @vitest-environment node
// tests/migrations/signalements_qr_constat_liens.execution.test.ts
//
// EXÉCUTION RÉELLE de la migration 20261209_signalements_qr_constat_liens.sql (Vitfix Signal, constat amiable dégât des
// eaux, conception validée le 09/12/2026 : lien d'invitation de l'autre partie, couleurs du cabinet) sur un vrai
// PostgreSQL (PGlite, WebAssembly, en mémoire ; aucun service, aucune base distante) :
//   - ordres d'application possibles, chacun joué DEUX fois (rejouabilité, même schéma après chaque passe) : ordre de la
//     production (après la clôture 20261207 et le constat 20261207d), avant ces deux migrations (sans lien avec elles),
//     et juste après la 20261111 (cabinets, journal : sa seule dépendance avec la 20261104) ;
//   - table des liens : colonnes, durée de 30 jours au plus, listes fermées, tailles en octets, empreinte unique,
//     suppression en cascade avec le signalement ou la copropriété ;
//   - couleurs du cabinet : « #rrggbb » en minuscules seulement ;
//   - purge : liens expirés supprimés, eux seuls (un lien annulé ou repris reste jusqu'à son expiration, vidé par le
//     serveur, pour rester compté dans les plafonds), rien de plus relancée ;
//   - réglage : date du lien posée puis gardée, couleurs vides = défaut, journal cabinet.modifie sans valeur ;
//   - droits : anon et authenticated n'ont rien sur la table ni sur les fonctions, service_role oui.
// Aucune donnée réelle : copropriété, cabinet et personnes d'exemple.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createHash, randomUUID } from 'node:crypto'
import { MIGRATIONS_SIGNALEMENTS_QR, creerBaseSignalementsQr, empreinteSchemaQr, erreurPg, type ErreurPg } from '../helpers/pglite-signalements'

const LIENS = '20261209_signalements_qr_constat_liens.sql'
const CLOTURE = '20261207_signalements_qr_cloture.sql'
const CONSTAT_DDE = '20261207d_signalements_qr_constat_dde.sql'
const JUSQU_A_1111 = [
  '20261104_signalements_qr.sql', '20261106_signalements_qr_confirmation.sql', '20261106_signalements_qr_geoloc_qualite.sql',
  '20261111_signalements_qr_gestionnaires.sql',
]
const TABLE = 'signalements_qr_constat_liens'
const PURGE = 'signalements_qr_constat_liens_purger()'
const REGLAGE = 'signalements_qr_regler_constat_signaleau_cabinet(uuid,text,text,boolean,uuid)'

/** Colonnes attendues de la table des liens : type, NOT NULL et défaut (forme de empreinteSchemaQr). */
const COLONNES_LIENS: Record<string, string> = {
  id: 'uuid NOT NULL DEFAULT gen_random_uuid()',
  jeton_empreinte: 'text NOT NULL',
  suivi_empreinte: 'text NOT NULL',
  signalement_id: 'uuid NOT NULL',
  copropriete_id: 'uuid NOT NULL',
  role: 'text NOT NULL',
  partie: 'text NOT NULL',
  createur_nom: 'text NOT NULL',
  instantane: 'jsonb NOT NULL',
  reponse: 'jsonb',
  cree_le: 'timestamp with time zone NOT NULL DEFAULT now()',
  expire_le: 'timestamp with time zone NOT NULL',
  annule_le: 'timestamp with time zone',
  repondu_le: 'timestamp with time zone',
  repris_le: 'timestamp with time zone',
}

/** Partie d'une empreinte de schéma qui porte sur un préfixe (« colonne signalements_qr_constat_liens. », …). */
function filtrer(empreinte: Map<string, string>, prefixe: string): Record<string, string> {
  return Object.fromEntries([...empreinte].filter(([cle]) => cle.startsWith(prefixe)).map(([cle, def]) => [cle.slice(prefixe.length), def]))
}

describe('ordres d’application, chacun joué deux fois', () => {
  const ORDRES: Array<{ nom: string; migrations: string[] }> = [
    { nom: 'après la clôture et le constat (ordre de la production)', migrations: [...MIGRATIONS_SIGNALEMENTS_QR, CLOTURE, CONSTAT_DDE, LIENS] },
    { nom: 'avant la clôture et le constat (sans lien avec elles)', migrations: [...MIGRATIONS_SIGNALEMENTS_QR, LIENS, CLOTURE, CONSTAT_DDE] },
    { nom: 'juste après la 20261111 (cabinets, journal)', migrations: [...JUSQU_A_1111, LIENS] },
  ]

  it.each(ORDRES)('$nom : aucune erreur, même schéma après chaque passe, table, colonnes, droits attendus', async ({ migrations }) => {
    let premiere = new Map<string, string>()
    const db = await creerBaseSignalementsQr({ passes: 2, migrations, apresPremierePasse: async (base) => { premiere = await empreinteSchemaQr(base) } })
    try {
      const seconde = await empreinteSchemaQr(db)
      expect(premiere.size).toBeGreaterThan(0)
      expect(Object.fromEntries(seconde)).toEqual(Object.fromEntries(premiere))

      expect(filtrer(premiere, `colonne ${TABLE}.`)).toEqual(COLONNES_LIENS)
      expect(filtrer(premiere, 'colonne signalements_qr_cabinets.constat_dde_')).toMatchObject({
        couleur_principale: 'text', couleur_accent: 'text', lien_active_le: 'timestamp with time zone',
      })

      // Contraintes : toutes validées ; clés étrangères en cascade, empreinte du jeton unique.
      const contraintes = Object.values(filtrer(premiere, `contrainte ${TABLE}.`))
      expect(contraintes.length).toBeGreaterThan(5)
      expect(contraintes.filter((c) => c.includes('NON VALIDÉE'))).toEqual([])
      expect(contraintes).toContain('FOREIGN KEY (signalement_id) REFERENCES signalements_qr(id) ON DELETE CASCADE')
      expect(contraintes).toContain('FOREIGN KEY (copropriete_id) REFERENCES signalements_qr_coproprietes(id) ON DELETE CASCADE')
      expect(contraintes).toContain('UNIQUE (jeton_empreinte)')
      const couleurs = premiere.get('contrainte signalements_qr_cabinets.signalements_qr_cabinets_constat_dde_couleurs')
      expect(couleurs).toBeDefined()
      expect(couleurs).not.toContain('NON VALIDÉE')

      // Index : signalement, copropriété (clé étrangère), expiration ; unique et partiel : une invitation du syndic par
      // signalement (tour 2 du lot 1).
      const index = Object.values(filtrer(premiere, 'index idx_signalements_qr_constat_liens_'))
      const uniques = index.filter((i) => i.startsWith('CREATE UNIQUE INDEX '))
      expect(index.filter((i) => !uniques.includes(i)).map((i) => /\((\w+)\)$/.exec(i)?.[1]).sort((a, b) => String(a).localeCompare(String(b))))
        .toEqual(['copropriete_id', 'expire_le', 'signalement_id'])
      expect(uniques).toHaveLength(1)
      expect(uniques[0]).toContain('CREATE UNIQUE INDEX idx_signalements_qr_constat_liens_syndic_unique ON ')
      expect(uniques[0]).toContain("(signalement_id) WHERE (role = 'syndic'::text)")

      // RLS activée ; ni anon ni authenticated (ni PUBLIC) dans les droits de la table, service_role oui.
      const table = premiere.get(`table ${TABLE}`) ?? ''
      expect(table).toMatch(/^rls=true /)
      expect(table).toMatch(/service_role=/)
      expect(table).not.toMatch(/(^|[{,])(anon|authenticated)?=/)
      expect(premiere.get('table signalements_qr_cabinets')).not.toMatch(/(anon|authenticated)=/)

      // Fonctions : présentes, EXECUTE à service_role seul.
      for (const fonction of [PURGE, REGLAGE]) {
        const definition = premiere.get(`fonction ${fonction}`)
        expect(definition, fonction).toBeDefined()
        expect(definition, fonction).toMatch(/service_role=X/)
        expect(definition, fonction).not.toMatch(/(^|[{,])(anon|authenticated)?=X/)
      }
    } finally {
      await db.close()
    }
  }, 180_000)
})

// ── Règles, sur la chaîne complète (ordre de la production) ─────────────────────────────────────────────────────────

let db: PGlite
let copropriete = ''
let signalement = ''
let cabinet = ''
const SUPER_ADMIN = randomUUID()

beforeAll(async () => {
  db = await creerBaseSignalementsQr({ migrations: [...MIGRATIONS_SIGNALEMENTS_QR, CLOTURE, CONSTAT_DDE, LIENS] })
}, 120_000)
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec('BEGIN')
  const copro = await db.query<{ id: string }>(
    `INSERT INTO signalements_qr_coproprietes (nom, adresse, jeton) VALUES ('Résidence Exemple', '', replace(gen_random_uuid()::text, '-', '')) RETURNING id`)
  copropriete = copro.rows[0].id
  const cree = await db.query<{ id: string }>(
    `INSERT INTO signalements_qr (copropriete_id, prenom, nom, telephone, email, etage, num_lot, type_intervention, description)
     VALUES ($1, 'Prénom', 'Déclarant', '0600000000', 'declarant@exemple.test', '1', '7', 'Plomberie', 'Fuite d’eau au plafond') RETURNING id`,
    [copropriete])
  signalement = cree.rows[0].id
  const cab = await db.query<{ id: string }>(
    `INSERT INTO signalements_qr_cabinets (nom, identifiant) VALUES ('Cabinet exemple', 'cabinet-exemple') RETURNING id`)
  cabinet = cab.rows[0].id
})
afterEach(async () => { await db.exec('ROLLBACK') })

type Role = 'service_role' | 'anon' | 'authenticated'

/** Requête dans un point de sauvegarde, sous un rôle au besoin : lignes rendues ou touchées, ou l'erreur (jamais avalée). */
async function appel<T = Record<string, unknown>>(sql: string, params: unknown[] = [], role?: Role): Promise<{ lignes: T[]; n: number; erreur: ErreurPg | null }> {
  await db.exec('SAVEPOINT appel')
  try {
    if (role) await db.exec(`SET LOCAL ROLE ${role}`)
    const r = await db.query<T>(sql, params)
    if (role) await db.exec('RESET ROLE')
    await db.exec('RELEASE SAVEPOINT appel')
    return { lignes: r.rows, n: r.affectedRows ?? r.rows.length, erreur: null }
  } catch (e) {
    await db.exec('ROLLBACK TO SAVEPOINT appel')
    await db.exec('RELEASE SAVEPOINT appel')
    return { lignes: [], n: 0, erreur: erreurPg(e) }
  }
}

/** Empreinte SHA-256 (hexadécimal) d'une valeur tirée au hasard : la forme écrite par le serveur. */
const empreinte = () => createHash('sha256').update(randomUUID()).digest('hex')

interface OptionsLien {
  jeton?: string; suivi?: string; role?: string | null; partie?: string | null; createurNom?: string | null
  instantane?: string; reponse?: string | null
  /** Âge du lien (cree_le = now() - age) et durée de validité (expire_le = cree_le + duree). */
  age?: string; duree?: string
  annule?: boolean; repondu?: boolean; repris?: boolean
  signalementId?: string; coproprieteId?: string
}

/** Écrit un lien (clé service par défaut, comme les routes) ; rend l'identifiant ou l'erreur. */
async function lien(o: OptionsLien = {}, role?: Role): Promise<{ id: string | null; erreur: ErreurPg | null }> {
  const r = await appel<{ id: string }>(
    `INSERT INTO ${TABLE} (jeton_empreinte, suivi_empreinte, signalement_id, copropriete_id, role, partie, createur_nom, instantane,
                           reponse, cree_le, expire_le, annule_le, repondu_le, repris_le)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, now() - $10::interval, now() - $10::interval + $11::interval,
             CASE WHEN $12::boolean THEN now() END, CASE WHEN $13::boolean THEN now() END, CASE WHEN $14::boolean THEN now() END)
     RETURNING id`,
    [o.jeton ?? empreinte(), o.suivi ?? empreinte(), o.signalementId ?? signalement, o.coproprieteId ?? copropriete,
      o.role === undefined ? 'voisin' : o.role, o.partie === undefined ? 'B' : o.partie,
      o.createurNom === undefined ? 'Résident exemple' : o.createurNom, o.instantane ?? '{"origin": "voisin", "a_nom": "Résident exemple"}',
      o.reponse ?? null, o.age ?? '0 seconds', o.duree ?? '30 days', o.annule ?? false, o.repondu ?? false, o.repris ?? false],
    role)
  return { id: r.lignes[0]?.id ?? null, erreur: r.erreur }
}

/** Objet JSON dont le texte jsonb (« {"t": "…"} », espace après les deux-points) fait exactement `octets` octets. */
function jsonDe(octets: number, caractere = 'x'): string {
  const enveloppe = Buffer.byteLength('{"t": ""}')
  const unite = Buffer.byteLength(caractere)
  const reste = octets - enveloppe
  if (reste % unite !== 0) throw new Error(`taille ${octets} impossible avec « ${caractere} »`)
  return JSON.stringify({ t: caractere.repeat(reste / unite) })
}

describe('table des liens : règles', () => {
  it('lien de 30 jours accepté ; expire_le = cree_le + 31 jours refusé (23514)', async () => {
    expect((await lien({ duree: '30 days' })).erreur).toBeNull()
    expect((await lien({ duree: '31 days' })).erreur?.code).toBe('23514')
    expect((await lien({ duree: '30 days 1 second' })).erreur?.code).toBe('23514')
  })

  it('valeurs par défaut : identifiant tiré, date de création = maintenant ; aucune réponse ni état', async () => {
    const r = await appel<{ id: string; cree_le: Date; reponse: unknown; annule_le: unknown; repondu_le: unknown; repris_le: unknown; maintenant: Date }>(
      `INSERT INTO ${TABLE} (jeton_empreinte, suivi_empreinte, signalement_id, copropriete_id, role, partie, createur_nom, instantane, expire_le)
       VALUES ($1, $2, $3, $4, 'syndic', 'B', 'Résident exemple', '{}'::jsonb, now() + interval '30 days')
       RETURNING id, cree_le, reponse, annule_le, repondu_le, repris_le, now() AS maintenant`,
      [empreinte(), empreinte(), signalement, copropriete])
    expect(r.erreur).toBeNull()
    expect(r.lignes[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(r.lignes[0].cree_le.getTime()).toBe(r.lignes[0].maintenant.getTime())
    expect(r.lignes[0]).toMatchObject({ reponse: null, annule_le: null, repondu_le: null, repris_le: null })
  })

  it('rôle (voisin, syndic) et partie (A, B) : listes fermées, obligatoires', async () => {
    expect((await lien({ role: 'syndic', partie: 'A' })).erreur).toBeNull()
    expect((await lien({ role: 'expert' })).erreur?.code).toBe('23514')
    expect((await lien({ partie: 'C' })).erreur?.code).toBe('23514')
    expect((await lien({ partie: 'b' })).erreur?.code).toBe('23514')
    expect((await lien({ role: null })).erreur?.code).toBe('23502')
    expect((await lien({ partie: null })).erreur?.code).toBe('23502')
  })

  // Tour 2 du lot 1 (10/12/2026) : garantie par la base (index unique partiel), même pour deux créations simultanées.
  it('une seule invitation du syndic par signalement (23505, index nommé), annulée comprise ; les liens du voisin ne sont pas touchés', async () => {
    expect((await lien({ role: 'voisin' })).erreur).toBeNull()
    expect((await lien({ role: 'syndic', annule: true })).erreur).toBeNull()
    const seconde = await lien({ role: 'syndic' })
    expect(seconde.erreur?.code).toBe('23505')
    expect(seconde.erreur?.message).toContain('"idx_signalements_qr_constat_liens_syndic_unique"')
    expect((await lien({ role: 'voisin' })).erreur).toBeNull()
    expect((await lien({ role: 'voisin' })).erreur).toBeNull()
    // Un autre signalement de la même copropriété garde son invitation.
    const autre = await db.query<{ id: string }>(
      `INSERT INTO signalements_qr (copropriete_id, prenom, nom, telephone, email, etage, num_lot, type_intervention, description)
       VALUES ($1, 'Prénom', 'Déclarant', '0600000000', 'declarant@exemple.test', '2', '9', 'Plomberie', 'Fuite d’eau au plafond') RETURNING id`,
      [copropriete])
    expect((await lien({ role: 'syndic', signalementId: autre.rows[0].id })).erreur).toBeNull()
    expect((await lien({ role: 'syndic', signalementId: autre.rows[0].id })).erreur?.code).toBe('23505')
  })

  it('nom du créateur : 120 caractères au plus (émojis comptés pour un), obligatoire', async () => {
    expect((await lien({ createurNom: 'a'.repeat(120) })).erreur).toBeNull()
    expect((await lien({ createurNom: '🙂'.repeat(120) })).erreur).toBeNull()
    expect((await lien({ createurNom: 'a'.repeat(121) })).erreur?.code).toBe('23514')
    expect((await lien({ createurNom: null })).erreur?.code).toBe('23502')
  })

  it('empreintes : SHA-256 en hexadécimal minuscule ; celle du jeton est unique (23505)', async () => {
    const jeton = empreinte()
    expect((await lien({ jeton })).erreur).toBeNull()
    expect((await lien({ jeton })).erreur?.code).toBe('23505')
    expect((await lien({ jeton: empreinte().toUpperCase() })).erreur?.code).toBe('23514')
    expect((await lien({ suivi: empreinte().slice(1) })).erreur?.code).toBe('23514')
    expect((await lien({ suivi: '' })).erreur?.code).toBe('23514')
  })

  it('instantané : 20 000 octets du texte jsonb au plus (octets, pas caractères) ; obligatoire', async () => {
    expect((await lien({ instantane: jsonDe(20_000) })).erreur).toBeNull()
    expect((await lien({ instantane: jsonDe(20_001) })).erreur?.code).toBe('23514')
    // « é » fait deux octets : environ 10 000 caractères suffisent à dépasser la borne.
    expect((await lien({ instantane: jsonDe(19_999, 'é') })).erreur).toBeNull()
    expect((await lien({ instantane: jsonDe(20_001, 'é') })).erreur?.code).toBe('23514')
    const sansInstantane = await appel(
      `INSERT INTO ${TABLE} (jeton_empreinte, suivi_empreinte, signalement_id, copropriete_id, role, partie, createur_nom, expire_le)
       VALUES ($1, $2, $3, $4, 'voisin', 'B', 'Résident exemple', now() + interval '1 day')`, [empreinte(), empreinte(), signalement, copropriete])
    expect(sansInstantane.erreur?.code).toBe('23502')
  })

  it('réponse : 80 000 octets du texte jsonb au plus, NULL permis (avant la réponse, après la reprise)', async () => {
    expect((await lien({ reponse: jsonDe(80_000), repondu: true })).erreur).toBeNull()
    expect((await lien({ reponse: jsonDe(80_001), repondu: true })).erreur?.code).toBe('23514')
    expect((await lien({ reponse: null })).erreur).toBeNull()
  })

  it('le signalement ou la copropriété supprimés : leurs liens partent avec eux (cascade)', async () => {
    const autreCopro = (await db.query<{ id: string }>(
      `INSERT INTO signalements_qr_coproprietes (nom, adresse, jeton) VALUES ('Résidence Exemple 2', '', replace(gen_random_uuid()::text, '-', '')) RETURNING id`)).rows[0].id
    const autreSignalement = (await db.query<{ id: string }>(
      `INSERT INTO signalements_qr (copropriete_id, prenom, nom, telephone, email, etage, num_lot, type_intervention, description)
       VALUES ($1, 'Prénom', 'Déclarant', '0600000001', 'autre@exemple.test', '2', '8', 'Plomberie', 'Fuite d’eau en cave') RETURNING id`,
      [autreCopro])).rows[0].id
    expect((await lien()).erreur).toBeNull()
    expect((await lien({ signalementId: autreSignalement, coproprieteId: autreCopro })).erreur).toBeNull()
    await db.query('DELETE FROM signalements_qr WHERE id = $1', [signalement])
    expect((await db.query(`SELECT 1 FROM ${TABLE} WHERE signalement_id = $1`, [signalement])).rows).toHaveLength(0)
    await db.query('DELETE FROM signalements_qr_coproprietes WHERE id = $1', [autreCopro])
    expect((await db.query(`SELECT 1 FROM ${TABLE} WHERE copropriete_id = $1`, [autreCopro])).rows).toHaveLength(0)
  })

  it('signalement ou copropriété inconnus : refusés (23503)', async () => {
    expect((await lien({ signalementId: randomUUID() })).erreur?.code).toBe('23503')
    expect((await lien({ coproprieteId: randomUUID() })).erreur?.code).toBe('23503')
  })
})

describe('couleurs du cabinet', () => {
  const MAJ = `UPDATE signalements_qr_cabinets SET constat_dde_couleur_principale = $2, constat_dde_couleur_accent = $3 WHERE id = $1`

  it('« #rrggbb » en minuscules acceptées, NULL permis', async () => {
    expect((await appel(MAJ, [cabinet, '#1a3a5a', '#c05a00'])).erreur).toBeNull()
    expect((await appel(MAJ, [cabinet, null, null])).erreur).toBeNull()
  })

  it('une couleur en majuscules (#1A3A5A) est refusée (23514), de même toute autre forme', async () => {
    expect((await appel(MAJ, [cabinet, '#1A3A5A', null])).erreur?.code).toBe('23514')
    expect((await appel(MAJ, [cabinet, null, '#1A3A5A'])).erreur?.code).toBe('23514')
    for (const couleur of ['#abc', '1a3a5a', '#1a3a5a0', '#1a3a5g', '', ' #1a3a5a', 'red']) {
      expect((await appel(MAJ, [cabinet, couleur, null])).erreur?.code, couleur).toBe('23514')
    }
  })

  it('cabinet existant : couleurs et lien à NULL (défaut, lien inactif)', async () => {
    const { rows } = await db.query(
      'SELECT constat_dde_couleur_principale, constat_dde_couleur_accent, constat_dde_lien_active_le FROM signalements_qr_cabinets WHERE id = $1', [cabinet])
    expect(rows).toEqual([{ constat_dde_couleur_principale: null, constat_dde_couleur_accent: null, constat_dde_lien_active_le: null }])
  })
})

describe('purge des liens', () => {
  const purger = async (role?: Role) => {
    const r = await appel<{ n: number }>(`SELECT signalements_qr_constat_liens_purger() AS n`, [], role)
    if (r.erreur) throw new Error(`purge : [${r.erreur.code}] ${r.erreur.message}`)
    return r.lignes[0].n
  }
  const restants = async () => (await db.query<{ id: string }>(`SELECT id FROM ${TABLE} ORDER BY id`)).rows.map((r) => r.id)

  it('supprime le lien expiré, lui seul, et rend 1 ; un lien annulé, repris ou en cours reste ; relancée, rien', async () => {
    const expire = await lien({ age: '30 days 1 second', duree: '30 days' })
    const annule = await lien({ annule: true, instantane: '{}' })
    const repris = await lien({ repondu: true, repris: true, instantane: '{}' })
    const enCours = await lien({ reponse: '{"b_nom": "Voisin exemple"}', repondu: true })
    for (const r of [expire, annule, repris, enCours]) expect(r.erreur).toBeNull()
    expect(await purger()).toBe(1)
    expect(await restants()).toEqual([annule.id, repris.id, enCours.id].sort())
    expect(await purger()).toBe(0)
  })

  it('un lien annulé ou repris part à son expiration, comme les autres', async () => {
    const annule = await lien({ age: '30 days 1 second', duree: '30 days', annule: true, instantane: '{}' })
    const repris = await lien({ age: '31 days', duree: '30 days', repondu: true, repris: true, instantane: '{}' })
    for (const r of [annule, repris]) expect(r.erreur).toBeNull()
    expect(await purger()).toBe(2)
    expect(await restants()).toEqual([])
  })

  it('ligne vidée par le serveur à l’annulation ou à la reprise : instantané « {} » et nom du créateur vide admis par la table', async () => {
    const vide = await lien({ annule: true, instantane: '{}', createurNom: '' })
    expect(vide.erreur).toBeNull()
    const { rows } = await db.query<{ instantane: unknown; createur_nom: string }>(`SELECT instantane, createur_nom FROM ${TABLE} WHERE id = $1`, [vide.id])
    expect(rows).toEqual([{ instantane: {}, createur_nom: '' }])
  })

  it('un lien qui expire à l’instant même est expiré ; celui qui expire dans une seconde reste', async () => {
    const aLInstant = await lien({ age: '30 days', duree: '30 days' })
    const dansUneSeconde = await lien({ age: '29 days 23:59:59', duree: '30 days' })
    expect(aLInstant.erreur).toBeNull()
    expect(dansUneSeconde.erreur).toBeNull()
    expect(await purger()).toBe(1)
    expect(await restants()).toEqual([dansUneSeconde.id])
  })

  it('rend un integer', async () => {
    const { rows } = await db.query<{ type: string }>(`SELECT pg_typeof(signalements_qr_constat_liens_purger())::text AS type`)
    expect(rows).toEqual([{ type: 'integer' }])
  })
})

describe('réglage de l’outil du cabinet (service_role, comme la route du super admin)', () => {
  interface Rendu { couleur_principale: string | null; couleur_accent: string | null; lien_le: string | null }
  const regler = (cab: string | null, principale: string | null, accent: string | null, lienActif: boolean | null, acteur: string | null = SUPER_ADMIN) =>
    appel<{ r: Rendu }>(`SELECT signalements_qr_regler_constat_signaleau_cabinet($1, $2, $3, $4, $5) AS r`,
      [cab, principale, accent, lienActif, acteur], 'service_role')
  const ligne = async () => (await db.query<{ p: string | null; a: string | null; l: Date | null; active: Date | null }>(
    `SELECT constat_dde_couleur_principale AS p, constat_dde_couleur_accent AS a, constat_dde_lien_active_le AS l, constat_dde_active_le AS active
       FROM signalements_qr_cabinets WHERE id = $1`, [cabinet])).rows[0]
  const journal = async () => (await db.query<{ action: string; champs: string[]; details: Record<string, unknown>; acteur_id: string; acteur_profil: string }>(
    'SELECT action, champs, details, acteur_id, acteur_profil FROM signalements_qr_journal WHERE cabinet_id = $1 ORDER BY id', [cabinet])).rows

  it('lien activé : lien_le non nul, couleurs écrites, rendu { couleur_principale, couleur_accent, lien_le }, journal sans valeur', async () => {
    const r = await regler(cabinet, '#1a3a5a', '#c05a00', true)
    expect(r.erreur).toBeNull()
    const rendu = r.lignes[0].r
    expect(Object.keys(rendu).sort((a, b) => a.localeCompare(b))).toEqual(['couleur_accent', 'couleur_principale', 'lien_le'])
    expect(rendu).toMatchObject({ couleur_principale: '#1a3a5a', couleur_accent: '#c05a00' })
    expect(rendu.lien_le).not.toBeNull()
    const apres = await ligne()
    expect(apres).toMatchObject({ p: '#1a3a5a', a: '#c05a00', active: null })
    expect(new Date(String(rendu.lien_le)).getTime()).toBe(apres.l?.getTime())
    expect(await journal()).toEqual([{
      action: 'cabinet.modifie', champs: ['constat_dde_couleur_principale', 'constat_dde_couleur_accent', 'constat_dde_lien'],
      details: { constat_dde_lien: 'active' }, acteur_id: SUPER_ADMIN, acteur_profil: 'super_admin',
    }])
    expect(JSON.stringify(await journal())).not.toMatch(/#[0-9a-f]{6}/)
  })

  it('second appel, lien déjà actif : la même date est gardée ; rien de changé, ni écriture ni journal', async () => {
    expect((await regler(cabinet, '#1a3a5a', null, true)).erreur).toBeNull()
    // Date du premier réglage ramenée dans le passé : le second appel, dans la même transaction, la distinguerait de now().
    await db.query(`UPDATE signalements_qr_cabinets SET constat_dde_lien_active_le = '2026-12-01T08:00:00Z' WHERE id = $1`, [cabinet])
    const second = await regler(cabinet, '#1a3a5a', null, true)
    expect(second.erreur).toBeNull()
    expect(new Date(String(second.lignes[0].r.lien_le)).toISOString()).toBe('2026-12-01T08:00:00.000Z')
    expect((await ligne()).l?.toISOString()).toBe('2026-12-01T08:00:00.000Z')
    expect(await journal()).toHaveLength(1)
  })

  it('lien éteint : lien_le NULL, journal { constat_dde_lien: desactive } ; couleurs inchangées non journalisées', async () => {
    expect((await regler(cabinet, '#1a3a5a', '#c05a00', true)).erreur).toBeNull()
    const r = await regler(cabinet, '#1a3a5a', '#c05a00', false)
    expect(r.erreur).toBeNull()
    expect(r.lignes[0].r).toEqual({ couleur_principale: '#1a3a5a', couleur_accent: '#c05a00', lien_le: null })
    expect((await ligne()).l).toBeNull()
    expect((await journal()).at(-1)).toMatchObject({ champs: ['constat_dde_lien'], details: { constat_dde_lien: 'desactive' } })
  })

  it('couleurs vides ou NULL : couleurs par défaut (NULL) ; seule une couleur changée est journalisée', async () => {
    expect((await regler(cabinet, '#1a3a5a', '#c05a00', false)).erreur).toBeNull()
    const r = await regler(cabinet, '', null, false)
    expect(r.erreur).toBeNull()
    expect(r.lignes[0].r).toEqual({ couleur_principale: null, couleur_accent: null, lien_le: null })
    expect(await ligne()).toMatchObject({ p: null, a: null, l: null })
    expect((await journal()).at(-1)).toMatchObject({ champs: ['constat_dde_couleur_principale', 'constat_dde_couleur_accent'], details: {} })
  })

  it('couleur en majuscules : refusée (23514), rien écrit ni journalisé', async () => {
    const r = await regler(cabinet, '#1A3A5A', null, true)
    expect(r.erreur?.code).toBe('23514')
    expect(await ligne()).toMatchObject({ p: null, a: null, l: null })
    expect(await journal()).toEqual([])
  })

  it('cabinet introuvable : a_reverifier (P0001) ; paramètre manquant : parametre_invalide (22023)', async () => {
    expect((await regler(randomUUID(), null, null, true)).erreur).toMatchObject({ code: 'P0001', message: 'a_reverifier' })
    expect((await regler(null, null, null, true)).erreur).toMatchObject({ code: '22023', message: 'parametre_invalide' })
    expect((await regler(cabinet, null, null, null)).erreur).toMatchObject({ code: '22023', message: 'parametre_invalide' })
    expect((await regler(cabinet, null, null, true, null)).erreur).toMatchObject({ code: '22023', message: 'parametre_invalide' })
    expect(await journal()).toEqual([])
  })
})

describe('droits : clé service seulement', () => {
  it.each(['anon', 'authenticated'] as const)('%s : ni lecture, ni écriture de la table des liens (42501)', async (role) => {
    expect((await lien()).erreur).toBeNull()
    expect((await appel(`SELECT id FROM ${TABLE}`, [], role)).erreur?.code).toBe('42501')
    expect((await lien({}, role)).erreur?.code).toBe('42501')
    expect((await appel(`DELETE FROM ${TABLE}`, [], role)).erreur?.code).toBe('42501')
    expect((await db.query(`SELECT id FROM ${TABLE}`)).rows).toHaveLength(1)
  })

  it.each(['anon', 'authenticated'] as const)('%s : ne lance ni la purge ni le réglage (42501), ne lit pas les couleurs', async (role) => {
    expect((await appel(`SELECT signalements_qr_constat_liens_purger()`, [], role)).erreur?.code).toBe('42501')
    expect((await appel(`SELECT signalements_qr_regler_constat_signaleau_cabinet($1, null, null, true, $2)`, [cabinet, SUPER_ADMIN], role)).erreur?.code).toBe('42501')
    expect((await appel(`SELECT constat_dde_couleur_principale FROM signalements_qr_cabinets`, [], role)).erreur?.code).toBe('42501')
  })

  it('service_role : écrit, lit et purge les liens', async () => {
    const ecrit = await lien({ age: '30 days', duree: '30 days' }, 'service_role')
    expect(ecrit.erreur).toBeNull()
    expect((await appel(`SELECT id FROM ${TABLE}`, [], 'service_role')).lignes).toEqual([{ id: ecrit.id }])
    const purge = await appel<{ n: number }>(`SELECT signalements_qr_constat_liens_purger() AS n`, [], 'service_role')
    expect(purge.erreur).toBeNull()
    expect(purge.lignes[0].n).toBe(1)
  })
})
