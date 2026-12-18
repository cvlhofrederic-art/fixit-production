// @vitest-environment node
// tests/migrations/profiles_artisan_user_id_set_null.execution.test.ts
//
// Migration supabase/migrations/20261128b_profiles_artisan_user_id_set_null.sql, relevé de la production du 28/11/2026 :
// la clé profiles_artisan.user_id vers auth.users est en ON DELETE CASCADE, si bien que la suppression du compte d'un
// professionnel qui a une réservation (ou un avis, une déclaration sociale, un filleul…) est refusée par la base.
// EXÉCUTÉE sur un vrai PostgreSQL (PGlite, en mémoire ; aucune base distante), en un seul envoi comme l'éditeur SQL, sur
// un schéma construit depuis les clés de la production (tests/helpers/cles-suppression-compte.ts), la fiche avec ses 90
// colonnes de la production, le déclencheur de garde des colonnes de la fiche (20261023_garde_profiles_artisan.sql)
// chargé tel quel :
// - avant la migration : supprimer le compte d'un professionnel qui a une réservation est refusé (23503), rien n'est
//   effacé ;
// - après : la suppression passe (sous le rôle de l'auth de Supabase), la fiche reste, user_id vide, dépubliée (active à
//   false) par le déclencheur de la migration ; le déclencheur de garde est appelé par l'action SET NULL (un déclencheur
//   témoin, nommé après lui, l'enregistre, sous le rôle propriétaire de la table) et ne la bloque pas ; puis la requête 3
//   de la procédure du support (les écritures de la phase 3 de la route, dans son ordre) efface tout : fiche,
//   réservations, services, avis, déclarations, journal et parrainages, le crédit du filleul gardé sans son lien ;
// - relecture adverse de la cinquième passe (28/11/2026) : toute suppression qui ne passe pas par la phase 3 de la route
//   de la branche laissait la fiche active, sans compte, donc affichée par la recherche comme une fiche d'annuaire, avec
//   son téléphone. Avec le déclencheur, aucune ne la laisse publique : « Delete user » d'un professionnel que rien ne
//   retient (avant la migration, sa fiche partait avec le compte), route de main après un retour arrière (sa phase 3
//   refusée sur la fiche) ; une fiche d'annuaire, une fiche passée à un autre compte ou une autre mise à jour ne sont pas
//   touchées ;
// - la migration fait exactement ce changement (les clés lues après elle sont CLES_APRES_MIGRATION_20261128B) et pose le
//   déclencheur, garde le nom de la contrainte, son action à la mise à jour, son report et son état de validation ;
//   rejouée, elle ne change rien (même contrainte, même déclencheur, même fonction) ; déjà en SET NULL sans déclencheur,
//   elle le pose ; sans table, sans colonne ou sans clé, rien ne se passe, sans erreur ; sans colonne active, la clé
//   change mais le déclencheur n'est pas posé ;
// - CI (code-quality.yml) : avec le stub des schémas Supabase du workflow, lu tel quel, et la baseline 052 (user_id NOT
//   NULL, en cascade), elle passe, deux fois, et retire le NOT NULL ;
// - l'en-tête dit qui l'applique, quand (une fois le déploiement de la branche terminé et vérifié, jamais avant),
//   comment revenir en arrière, pourquoi, ce qui change, ce qui s'ajoute et ce qui ne change pas, et ce que devient une
//   suppression faite hors de la route.
// Comptes fictifs (UUID aléatoires) ; aucune donnée réelle.

import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lireMigrationQr } from '../helpers/pglite-signalements'
import {
  CLES_APRES_MIGRATION_20261128B, CLES_PRODUCTION_28_11_2026, CLE_FICHE_VERS_COMPTE, type CleEtrangere,
} from '../helpers/cles-suppression-compte'
import {
  LECTURE_CLES_SQL, blocSql, colonnesDuSchema, formeLue, pour, schemaReduit,
} from '../helpers/schema-suppression-compte'

const MIGRATION = lireMigrationQr('20261128b_profiles_artisan_user_id_set_null.sql')
const GARDE = lireMigrationQr('20261023_garde_profiles_artisan.sql')
const REQUETE_3 = blocSql('Requête 3 —')

/** Contrainte de la fiche vers le compte : nom, actions, report, validation, et la nullité de la colonne. */
const LECTURE_CLE_FICHE = `
select c.oid::int as oid, c.conname, c.confdeltype::text as suppression, c.confupdtype::text as mise_a_jour,
       c.condeferrable as reportable, c.condeferred as reportee, c.convalidated as validee,
       (select a.attnotnull from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'user_id') as non_nulle
from pg_constraint c
where c.conrelid = 'public.profiles_artisan'::regclass and c.contype = 'f' and c.confrelid = 'auth.users'::regclass`

/** Déclencheur de dépublication de la migration, et sa fonction : oid, nom, événement (BEFORE UPDATE OF user_id). */
const LECTURE_DECLENCHEUR = `
select t.oid::int as oid, t.tgname, t.tgfoid::int as fonction, p.proname, p.proconfig as reglages, p.prosecdef as definer,
       pg_get_triggerdef(t.oid) as definition
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
where t.tgrelid = 'public.profiles_artisan'::regclass and not t.tgisinternal and t.tgname = 'ab_depublier_fiche_sans_compte'`

/** Ce que la recherche publique lit d'une fiche (app/fr/recherche/page.tsx : active = true ; téléphone si user_id vide). */
const visibleDansLaRecherche = async (db: PGlite, fiche: string) => (await db.query<{ telephone: string | null }>(
  'SELECT CASE WHEN user_id IS NULL THEN phone END AS telephone FROM public.profiles_artisan WHERE id = $1 AND active = true', [fiche])).rows

/** Déclencheur témoin : nommé après le garde (aa_…), il n'est appelé que si le garde a laissé passer la ligne. */
const TEMOIN = `
CREATE TABLE public.temoin_mises_a_jour (role text, operation text, user_id uuid);
CREATE FUNCTION public.temoin_mises_a_jour() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.temoin_mises_a_jour VALUES (current_user, tg_op, NEW.user_id);
  RETURN NEW;
END $$;
CREATE TRIGGER ab_temoin_mises_a_jour BEFORE UPDATE ON public.profiles_artisan FOR EACH ROW EXECUTE FUNCTION public.temoin_mises_a_jour();
`

/** Rôle sous lequel l'auth de Supabase supprime un compte (GoTrue), avec le seul droit qu'il lui faut ici. */
const ROLE_AUTH = `
CREATE ROLE supabase_auth_admin NOLOGIN;
GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
GRANT SELECT, DELETE ON auth.users TO supabase_auth_admin;
`

/** Base au schéma de la production (clés données), garde et témoin chargés. */
async function baseDeProduction(clesDuSchema: readonly CleEtrangere[] = CLES_PRODUCTION_28_11_2026): Promise<PGlite> {
  const db = await PGlite.create()
  await db.exec(schemaReduit(colonnesDuSchema(clesDuSchema, [REQUETE_3]), clesDuSchema))
  await db.exec(GARDE)
  await db.exec(TEMOIN)
  await db.exec(ROLE_AUTH)
  return db
}

async function avecBase<T>(fabrique: () => Promise<PGlite>, essai: (db: PGlite) => Promise<T>): Promise<T> {
  const db = await fabrique()
  try {
    return await essai(db)
  } finally {
    await db.close()
  }
}

/** Applique la migration ; rend ses avis (RAISE NOTICE). */
async function appliquer(db: PGlite): Promise<string[]> {
  const avis: string[] = []
  await db.exec(MIGRATION, { onNotice: (n) => { avis.push(n.message ?? '') } })
  return avis
}

async function poser(db: PGlite, table: string, ligne: Record<string, unknown>): Promise<string> {
  const id = (ligne.id as string | undefined) ?? randomUUID()
  const valeurs: Record<string, unknown> = { ...ligne, id }
  const noms = Object.keys(valeurs)
  await db.query(`INSERT INTO ${table} (${noms.join(', ')}) VALUES (${noms.map((_, i) => `$${i + 1}`).join(', ')})`, noms.map((n) => valeurs[n]))
  return id
}

const compter = async (db: PGlite, table: string, condition = 'true') =>
  Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${condition}`)).rows[0].n)

/** Suppression du compte comme l'auth de Supabase la fait : DELETE sur auth.users, sous son rôle. */
async function supprimerLeCompte(db: PGlite, compte: string): Promise<void> {
  await db.exec('SET ROLE supabase_auth_admin')
  try {
    await db.query('DELETE FROM auth.users WHERE id = $1', [compte])
  } finally {
    await db.exec('RESET ROLE')
  }
}

const clesLues = async (db: PGlite) => (await db.query<{ table_: string; colonne: string; cible: string; action: string }>(LECTURE_CLES_SQL))
  .rows.map((r) => `${r.table_}.${r.colonne} → ${r.cible} (${r.action})`).sort((a, b) => a.localeCompare(b))
const formes = (liste: readonly CleEtrangere[]) => liste.map(formeLue).sort((a, b) => a.localeCompare(b))

/** Un professionnel et tout ce qui désigne sa fiche sans action à la suppression ; un filleul crédité de son parrainage. */
async function poserProfessionnel(db: PGlite) {
  const compte = await poser(db, 'auth.users', {})
  const fiche = await poser(db, 'public.profiles_artisan', { user_id: compte, company_name: 'Artisan Exemple', phone: '0000000000', active: true })
  const compteFilleul = await poser(db, 'auth.users', {})
  const filleul = await poser(db, 'public.profiles_artisan', { user_id: compteFilleul, company_name: 'Filleul Exemple', referral_parrain_id: fiche })
  const compteClient = await poser(db, 'auth.users', {})
  const ficheClient = await poser(db, 'public.profiles_client', { id: compteClient })
  const service = await poser(db, 'public.services', { artisan_id: fiche })
  const reservation = await poser(db, 'public.bookings', { artisan_id: fiche, service_id: service, client_id: ficheClient })
  await poser(db, 'public.reviews', { artisan_id: fiche, client_id: ficheClient, booking_id: reservation })
  await poser(db, 'public.reviews', { artisan_id: fiche, client_id: ficheClient })
  await poser(db, 'public.declarations_sociales', { artisan_id: fiche })
  const parrainage = await poser(db, 'public.referrals', { parrain_id: fiche, filleul_id: filleul })
  await poser(db, 'public.referral_risk_log', { artisan_id: fiche, referral_id: parrainage })
  const creditFilleul = await poser(db, 'public.credits_log', { artisan_id: filleul, referral_id: parrainage })
  await poser(db, 'public.availability', { artisan_id: fiche })
  return { compte, fiche, filleul, compteFilleul, creditFilleul }
}

describe('migration 20261128b : profiles_artisan.user_id vers auth.users en ON DELETE SET NULL', () => {
  // Relecture adverse de la cinquième passe : « jamais avant sa fusion » se lisait comme si la fusion suffisait, alors que
  // la route de main répond jusqu'à la fin du déploiement ; et rien ne disait quoi faire avant un retour arrière.
  it('l’en-tête : qui l’applique et quand (déploiement de la branche terminé et vérifié, jamais avant), le retour arrière, pourquoi, ce qui change, ce qui s’ajoute, ce qui ne change pas, et « Delete user »', () => {
    const entete = MIGRATION.slice(0, MIGRATION.indexOf('set local lock_timeout')).replace(/\s*\n--\s*/g, ' ')
    for (const passage of [
      'À APPLIQUER PAR FRÉDÉRIC EN PRODUCTION',
      'UNE FOIS LE DÉPLOIEMENT de la branche feat/stores-android-v1 TERMINÉ ET VÉRIFIÉ, JAMAIS AVANT',
      'GitHub → Actions → « Deploy to Cloudflare Workers », le run du commit de fusion est vert',
      'RETOUR ARRIÈRE : tant que cette clé est en SET NULL, ne jamais remettre en ligne une version du site antérieure à cette branche',
      'alter table public.profiles_artisan drop constraint <nom>, add constraint <nom> foreign key (user_id) references auth.users (id) on delete cascade;',
      'Pourquoi : relevé de la production du 28/11/2026',
      'est en ON DELETE CASCADE, colonne nullable',
      'Réponse 500 suppression_impossible, rien n\'est effacé',
      'Ce qui change : l\'action de cette seule clé',
      'Ce qui s\'ajoute : le déclencheur ab_depublier_fiche_sans_compte',
      'Ce qui ne change pas : les lignes',
      'laisse désormais la fiche, user_id vide et dépubliée par le déclencheur, avec ses données',
      'lance donc la requête 3, qui efface la fiche et ce qui la désigne, AVANT « Delete user »',
      'NOT VALID puis VALIDATE',
      'lock_timeout',
      "select tgname from pg_trigger where tgrelid = 'public.profiles_artisan'::regclass and tgname = 'ab_depublier_fiche_sans_compte';",
    ]) {
      expect(entete, passage).toContain(passage)
    }
    expect(entete).not.toMatch(/JAMAIS AVANT sa fusion/)
    expect(MIGRATION).toMatch(/^set local lock_timeout = '5s';$/m)
    // Aucun DROP TRIGGER (fenêtre « destructive » de l'éditeur de Supabase) : le déclencheur n'est posé que s'il manque.
    expect(MIGRATION.slice(MIGRATION.indexOf('set local lock_timeout'))).not.toMatch(/drop trigger/i)
  })

  it('retour arrière : la requête de l’en-tête, lancée après la migration, remet la clé en CASCADE ; la fiche repart avec son compte', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      await appliquer(db)
      const [{ conname }] = (await db.query<{ conname: string }>(LECTURE_CLE_FICHE)).rows
      const entete = MIGRATION.slice(0, MIGRATION.indexOf('set local lock_timeout')).replace(/\s*\n--\s*/g, ' ')
      const retour = /(alter table public\.profiles_artisan drop constraint <nom>, add constraint <nom> [^;]*;)/.exec(entete)?.[1] ?? ''
      expect(retour).toContain('on delete cascade')
      await db.exec(retour.replaceAll('<nom>', conname))
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual([expect.objectContaining({ conname, suppression: 'c', validee: true })])
      const compte = await poser(db, 'auth.users', {})
      const fiche = await poser(db, 'public.profiles_artisan', { user_id: compte, active: true })
      await supprimerLeCompte(db, compte)
      expect(await compter(db, 'public.profiles_artisan', `id = '${fiche}'`)).toBe(0)
    })
  })

  it('avant la migration : supprimer le compte d’un professionnel qui a une réservation est refusé (23503), rien n’est effacé', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      const { compte, fiche } = await poserProfessionnel(db)
      await expect(supprimerLeCompte(db, compte)).rejects.toMatchObject({ code: '23503' })
      expect(await compter(db, 'auth.users', `id = '${compte}'`)).toBe(1)
      expect(await compter(db, 'public.profiles_artisan', `id = '${fiche}' AND user_id = '${compte}'`)).toBe(1)
      expect(await compter(db, 'public.bookings')).toBe(1)
    })
  })

  it('après : la suppression passe, la fiche reste avec user_id vide, dépubliée (le garde, appelé, ne bloque pas) ; puis la requête 3 de la procédure efface tout', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      const { compte, fiche, filleul, compteFilleul, creditFilleul } = await poserProfessionnel(db)
      await appliquer(db)
      await supprimerLeCompte(db, compte)
      expect(await compter(db, 'auth.users', `id = '${compte}'`)).toBe(0)
      // La fiche reste, sans compte, dépubliée par le déclencheur dans la même instruction ; ce qui la désigne reste aussi,
      // jusqu'à la phase 3.
      expect((await db.query('SELECT user_id, active FROM public.profiles_artisan WHERE id = $1', [fiche])).rows).toEqual([{ user_id: null, active: false }])
      expect(await visibleDansLaRecherche(db, fiche)).toEqual([])
      expect(await compter(db, 'public.bookings')).toBe(1)
      // Le garde (aa_…) a laissé passer l'action SET NULL : le témoin (ab_…), appelé après lui, l'a enregistrée, sous le
      // rôle propriétaire de la table (la base exécute l'action sous lui), non sous celui de l'auth.
      expect((await db.query('SELECT role, operation, user_id FROM public.temoin_mises_a_jour')).rows).toEqual([
        { role: 'postgres', operation: 'UPDATE', user_id: null },
      ])
      // Phase 3 de la route, dans son ordre : la requête 3 de la procédure.
      await db.exec(pour(REQUETE_3, { compte, fiche }))
      expect((await db.query('SELECT id, user_id, referral_parrain_id FROM public.profiles_artisan')).rows).toEqual([
        { id: filleul, user_id: compteFilleul, referral_parrain_id: null },
      ])
      for (const table of ['bookings', 'services', 'reviews', 'declarations_sociales', 'referral_risk_log', 'referrals', 'availability']) {
        expect(await compter(db, `public.${table}`), table).toBe(0)
      }
      // Le crédit du filleul reste au filleul, sans son lien vers le parrainage effacé.
      expect((await db.query('SELECT id, artisan_id, referral_id FROM public.credits_log')).rows).toEqual([
        { id: creditFilleul, artisan_id: filleul, referral_id: null },
      ])
    })
  })

  it('la migration fait exactement ce changement : les clés lues après elle sont celles du relevé, profiles_artisan.user_id en set null, et le déclencheur de dépublication est posé', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      expect(await clesLues(db)).toEqual(formes(CLES_PRODUCTION_28_11_2026))
      const [avant] = (await db.query<Record<string, unknown>>(LECTURE_CLE_FICHE)).rows
      expect((await db.query(LECTURE_DECLENCHEUR)).rows).toEqual([])
      expect(await appliquer(db)).toEqual([
        `Migration 20261128b : ${String(avant.conname)} passée de ON DELETE CASCADE à ON DELETE SET NULL.`,
        'Migration 20261128b : déclencheur ab_depublier_fiche_sans_compte posé.',
      ])
      // Fonction à search_path vide (rien de mutable), sans SECURITY DEFINER : elle ne touche que la ligne mise à jour.
      expect((await db.query<{ proname: string; definition: string }>(LECTURE_DECLENCHEUR)).rows).toEqual([expect.objectContaining({
        proname: 'depublier_fiche_sans_compte', reglages: ['search_path=""'], definer: false,
        definition: expect.stringMatching(/^CREATE TRIGGER ab_depublier_fiche_sans_compte BEFORE UPDATE OF user_id ON (public\.)?profiles_artisan FOR EACH ROW EXECUTE FUNCTION (public\.)?depublier_fiche_sans_compte\(\)$/),
      })])
      expect(await clesLues(db)).toEqual(formes(CLES_APRES_MIGRATION_20261128B))
      const changees = CLES_APRES_MIGRATION_20261128B.filter((c, rang) => c.action !== CLES_PRODUCTION_28_11_2026[rang].action)
      expect(changees).toEqual([{ ...CLE_FICHE_VERS_COMPTE, action: 'set null', nonNulle: false }])
      // Même nom, toujours validée ; la colonne était déjà nullable (comme en production).
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual([expect.objectContaining({
        conname: avant.conname, suppression: 'n', mise_a_jour: 'a', reportable: false, validee: true, non_nulle: false,
      })])
    })
  })

  it('rejouée, elle ne change rien (même contrainte, même déclencheur, même fonction) ; déjà en set null, rien à faire', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      await appliquer(db)
      const apres = (await db.query(LECTURE_CLE_FICHE)).rows
      const declencheur = (await db.query(LECTURE_DECLENCHEUR)).rows
      expect(declencheur).toHaveLength(1)
      const avis = await appliquer(db)
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual(apres)
      expect((await db.query(LECTURE_DECLENCHEUR)).rows).toEqual(declencheur)
      expect(avis).toEqual([`Migration 20261128b : ${String((apres[0] as { conname: string }).conname)} déjà en ON DELETE SET NULL, rien à faire.`])
      expect(await clesLues(db)).toEqual(formes(CLES_APRES_MIGRATION_20261128B))
    })
  })

  it('clé déjà en set null, sans déclencheur : la clé n’est pas touchée, le déclencheur est posé', async () => {
    await avecBase(() => baseDeProduction(CLES_APRES_MIGRATION_20261128B), async (db) => {
      const avant = (await db.query(LECTURE_CLE_FICHE)).rows
      const avis = await appliquer(db)
      expect(avis).toEqual([
        `Migration 20261128b : ${String((avant[0] as { conname: string }).conname)} déjà en ON DELETE SET NULL, rien à faire.`,
        'Migration 20261128b : déclencheur ab_depublier_fiche_sans_compte posé.',
      ])
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual(avant)
      expect((await db.query(LECTURE_DECLENCHEUR)).rows).toHaveLength(1)
    })
  })

  // Relecture adverse de la cinquième passe (essai fiche-orpheline) : sans déclencheur, chacun de ces chemins laissait la
  // fiche active, sans compte, donc affichée par la recherche comme une fiche d'annuaire, avec son téléphone.
  it('après la migration, aucune suppression faite hors de la phase 3 de la branche ne laisse la fiche publique : « Delete user » seul, route de main après un retour arrière', async () => {
    // Avant la migration (production d'aujourd'hui), « Delete user » d'un professionnel que rien ne retient : sa fiche
    // part avec le compte. C'est ce chemin que SET NULL seul aurait rendu pire.
    await avecBase(() => baseDeProduction(), async (db) => {
      const compte = await poser(db, 'auth.users', {})
      const fiche = await poser(db, 'public.profiles_artisan', { user_id: compte, phone: '0000000000', active: true })
      await supprimerLeCompte(db, compte)
      expect(await compter(db, 'public.profiles_artisan', `id = '${fiche}'`)).toBe(0)
    })
    await avecBase(() => baseDeProduction(), async (db) => {
      await appliquer(db)
      // « Delete user » du tableau de bord, rien ne retient la fiche : elle reste, sans compte, hors de vue.
      const compte = await poser(db, 'auth.users', {})
      const fiche = await poser(db, 'public.profiles_artisan', { user_id: compte, phone: '0000000000', active: true })
      await supprimerLeCompte(db, compte)
      expect((await db.query('SELECT user_id, active FROM public.profiles_artisan WHERE id = $1', [fiche])).rows).toEqual([{ user_id: null, active: false }])
      expect(await visibleDansLaRecherche(db, fiche)).toEqual([])
      // Route de main (origin/main) après un retour arrière : compte supprimé, puis sa phase 3, qui efface réservations et
      // services puis la fiche sans effacer d'abord ses avis : la base refuse la fiche, qui reste hors de vue.
      const compte2 = await poser(db, 'auth.users', {})
      const fiche2 = await poser(db, 'public.profiles_artisan', { user_id: compte2, phone: '0000000000', active: true })
      const client = await poser(db, 'public.profiles_client', { id: randomUUID() })
      await poser(db, 'public.reviews', { artisan_id: fiche2, client_id: client })
      await supprimerLeCompte(db, compte2)
      for (const table of ['bookings', 'services']) await db.query(`DELETE FROM public.${table} WHERE artisan_id = $1`, [fiche2])
      await expect(db.query('DELETE FROM public.profiles_artisan WHERE id = $1', [fiche2])).rejects.toMatchObject({ code: '23503' })
      expect(await visibleDansLaRecherche(db, fiche2)).toEqual([])
      // La requête 3 de la procédure efface ensuite les deux fiches et ce qui les désigne.
      await db.exec(pour(REQUETE_3, { compte, fiche }))
      await db.exec(pour(REQUETE_3, { compte: compte2, fiche: fiche2 }))
      expect(await compter(db, 'public.profiles_artisan', `id IN ('${fiche}', '${fiche2}')`)).toBe(0)
      expect(await compter(db, 'public.reviews')).toBe(0)
    })
  })

  it('déclencheur : seulement quand user_id passe d’un compte à vide ; ni une fiche d’annuaire, ni une fiche passée à un autre compte, ni une autre mise à jour', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      await appliquer(db)
      const actif = async (fiche: string) => (await db.query<{ active: boolean }>('SELECT active FROM public.profiles_artisan WHERE id = $1', [fiche])).rows[0].active
      // Fiche d'annuaire (user_id déjà vide) : une mise à jour la laisse publique.
      const annuaire = await poser(db, 'public.profiles_artisan', { phone: '0000000000', active: true })
      await db.query('UPDATE public.profiles_artisan SET phone = $2, user_id = NULL WHERE id = $1', [annuaire, '1111111111'])
      expect(await actif(annuaire)).toBe(true)
      expect(await visibleDansLaRecherche(db, annuaire)).toEqual([{ telephone: '1111111111' }])
      // Fiche passée à un autre compte : elle reste publique.
      const [ancien, nouveau] = [await poser(db, 'auth.users', {}), await poser(db, 'auth.users', {})]
      const transmise = await poser(db, 'public.profiles_artisan', { user_id: ancien, active: true })
      await db.query('UPDATE public.profiles_artisan SET user_id = $2 WHERE id = $1', [transmise, nouveau])
      expect(await actif(transmise)).toBe(true)
      // Une autre colonne mise à jour : rien ne change ; user_id vidé à la main : la fiche est dépubliée, comme par la clé.
      const fiche = await poser(db, 'public.profiles_artisan', { user_id: await poser(db, 'auth.users', {}), active: true })
      await db.query('UPDATE public.profiles_artisan SET phone = $2 WHERE id = $1', [fiche, '2222222222'])
      expect(await actif(fiche)).toBe(true)
      await db.query('UPDATE public.profiles_artisan SET user_id = NULL WHERE id = $1', [fiche])
      expect(await actif(fiche)).toBe(false)
    })
  })

  it('sans colonne active : la clé passe en set null, le déclencheur n’est pas posé (un avis)', async () => {
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec(`
        CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
        CREATE TABLE public.profiles_artisan (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
      `)
      return db
    }, async (db) => {
      const avis = await appliquer(db)
      expect(avis.at(-1)).toBe('Migration 20261128b : colonne profiles_artisan.active absente, déclencheur ab_depublier_fiche_sans_compte non posé.')
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual([expect.objectContaining({ suppression: 'n' })])
      expect((await db.query(LECTURE_DECLENCHEUR)).rows).toEqual([])
    })
  })

  it('sans la clé, sans la colonne ou sans la table : rien ne se passe, aucune erreur', async () => {
    // Sans la clé : ni contrainte créée, ni NOT NULL retiré.
    await avecBase(() => baseDeProduction(), async (db) => {
      const [{ conname }] = (await db.query<{ conname: string }>(LECTURE_CLE_FICHE)).rows
      await db.exec(`ALTER TABLE public.profiles_artisan DROP CONSTRAINT ${conname}; ALTER TABLE public.profiles_artisan ALTER COLUMN user_id SET NOT NULL;`)
      const avant = await clesLues(db)
      expect(await appliquer(db)).toEqual(['Migration 20261128b : aucune clé de profiles_artisan.user_id vers auth.users, rien à faire.'])
      expect(await clesLues(db)).toEqual(avant)
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual([])
      expect((await db.query<{ n: boolean }>("SELECT attnotnull AS n FROM pg_attribute WHERE attrelid = 'public.profiles_artisan'::regclass AND attname = 'user_id'")).rows[0].n).toBe(true)
    })
    // Sans la colonne, puis sans la table.
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec('CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY); CREATE TABLE public.profiles_artisan (id uuid PRIMARY KEY);')
      return db
    }, async (db) => {
      expect(await appliquer(db)).toEqual(['Migration 20261128b : colonne profiles_artisan.user_id absente, rien à faire.'])
      await db.exec('DROP TABLE public.profiles_artisan;')
      expect(await appliquer(db)).toEqual(['Migration 20261128b : public.profiles_artisan ou auth.users absente, rien à faire.'])
    })
  })

  it('ancienne clé NOT VALID, reportable, en cascade à la mise à jour : recréée telle, sans échec sur une ligne ancienne ; NOT NULL retiré', async () => {
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec(`
        CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
        CREATE TABLE public.profiles_artisan (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL);
        -- Une fiche ancienne dont le compte n'existe plus, d'avant la clé : NOT VALID ne la vérifie pas.
        INSERT INTO public.profiles_artisan (user_id) VALUES ('${randomUUID()}');
        ALTER TABLE public.profiles_artisan ADD CONSTRAINT lien_fiche_compte FOREIGN KEY (user_id) REFERENCES auth.users(id)
          ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED NOT VALID;
      `)
      return db
    }, async (db) => {
      await appliquer(db)
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual([expect.objectContaining({
        conname: 'lien_fiche_compte', suppression: 'n', mise_a_jour: 'c', reportable: true, reportee: true, validee: false, non_nulle: false,
      })])
      expect(await compter(db, 'public.profiles_artisan')).toBe(1)
    })
  })

  it('CI (code-quality.yml) : avec le stub des schémas Supabase du workflow et la baseline 052, elle passe, deux fois, et retire le NOT NULL', async () => {
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/code-quality.yml'), 'utf8').replace(/\r\n/g, '\n')
    const lignes = workflow.slice(workflow.indexOf('- name: Stub des schémas Supabase')).split('\n')
    const debut = lignes.findIndex((l) => l.includes("<<'SQL'"))
    const fin = lignes.findIndex((l, rang) => rang > debut && l.trim() === 'SQL')
    expect(debut).toBeGreaterThan(-1)
    const stub = lignes.slice(debut + 1, fin).map((l) => l.trim()).join('\n')
    expect(stub).toContain('CREATE TABLE IF NOT EXISTS auth.users (')
    const baseline = lireMigrationQr('052_baseline_missing_tables.sql')
    expect(baseline).toMatch(/user_id\s+UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/)
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec(stub)
      await db.exec(baseline)
      await db.exec(GARDE)
      return db
    }, async (db) => {
      await appliquer(db)
      await appliquer(db)
      expect((await db.query(LECTURE_CLE_FICHE)).rows).toEqual([expect.objectContaining({
        conname: 'profiles_artisan_user_id_fkey', suppression: 'n', validee: true, non_nulle: false,
      })])
      expect((await db.query(LECTURE_DECLENCHEUR)).rows).toHaveLength(1)
      const compte = await poser(db, 'auth.users', {})
      const fiche = await poser(db, 'public.profiles_artisan', { user_id: compte, active: true })
      await db.query('DELETE FROM auth.users WHERE id = $1', [compte])
      expect((await db.query('SELECT user_id, active FROM public.profiles_artisan WHERE id = $1', [fiche])).rows).toEqual([{ user_id: null, active: false }])
    })
  })

  it('garde des colonnes de la fiche : user_id n’est pas une colonne réservée au serveur', () => {
    const liste = /colonnes_serveur constant text\[\] := array\[([\s\S]*?)\];/.exec(GARDE)?.[1] ?? ''
    const colonnes = [...liste.matchAll(/'([a-z_]+)'/g)].map(([, c]) => c)
    expect(colonnes.length).toBeGreaterThan(30)
    expect(colonnes).not.toContain('user_id')
  })
})
