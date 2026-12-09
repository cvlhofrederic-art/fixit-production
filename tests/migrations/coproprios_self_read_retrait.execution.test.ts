// @vitest-environment node
// tests/migrations/coproprios_self_read_retrait.execution.test.ts
//
// EXÉCUTION RÉELLE de la migration 20261207_syndic_coproprios_self_read_retrait.sql sur un vrai PostgreSQL
// (PGlite, en mémoire ; aucun service, aucune base distante), avec les policies de syndic_coproprios du dépôt
// (migration 004, forme réécrite par 20260610_rls_initplan_wrap) :
//   - avant elle, toute lecture de la table par une session (rôle authenticated) échoue : la condition de
//     coproprios_self_read lit auth.users, que ce rôle n'a pas le droit de lire ; le service role lit tout ;
//   - après elle, jouée DEUX fois (rejouabilité), le cabinet lit ses fiches, un membre actif de son équipe aussi
//     (et peut les modifier), un autre compte ou une session anonyme ne lit rien, le service role lit tout ;
//   - les trois autres policies sont intactes et aucune ligne n'est modifiée ni supprimée.
// Comptes et fiches fictifs ; aucune donnée réelle.

import { afterEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { join } from 'path'
import { readFileSync } from 'fs'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg } from '../helpers/pglite-signalements'

const FICHIER = '20261207_syndic_coproprios_self_read_retrait.sql'

const CABINET_A = '11111111-1111-4111-8111-111111111111'
const CABINET_B = '22222222-2222-4222-8222-222222222222'
const MEMBRE_A = '33333333-3333-4333-8333-333333333333'
const COPRO = '44444444-4444-4444-8444-444444444444'

/** Ce que la migration suppose de Supabase et du schéma : auth.uid(), l'équipe, les fiches et leurs policies. */
const SCHEMA_COPROPRIOS_SQL = `
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE TABLE public.syndic_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cabinet_id uuid NOT NULL,
  user_id uuid,
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.syndic_coproprios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cabinet_id uuid NOT NULL,
  nom_proprietaire text NOT NULL,
  email_proprietaire text,
  email_locataire text
);
ALTER TABLE public.syndic_coproprios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "coproprios_owner_all" ON public.syndic_coproprios
  FOR ALL USING (cabinet_id = (select auth.uid())) WITH CHECK (cabinet_id = (select auth.uid()));
CREATE POLICY "coproprios_team_select" ON public.syndic_coproprios
  FOR SELECT USING (EXISTS (SELECT 1 FROM syndic_team_members
    WHERE syndic_team_members.cabinet_id = syndic_coproprios.cabinet_id
      AND syndic_team_members.user_id = (select auth.uid())
      AND syndic_team_members.is_active = true));
CREATE POLICY "coproprios_team_update" ON public.syndic_coproprios
  FOR UPDATE USING (EXISTS (SELECT 1 FROM syndic_team_members
    WHERE syndic_team_members.cabinet_id = syndic_coproprios.cabinet_id
      AND syndic_team_members.user_id = (select auth.uid())
      AND syndic_team_members.is_active = true));
CREATE POLICY "coproprios_self_read" ON public.syndic_coproprios
  FOR SELECT USING (
    email_proprietaire = (SELECT users.email FROM auth.users WHERE users.id = (select auth.uid()))
    OR email_locataire = (SELECT users.email FROM auth.users WHERE users.id = (select auth.uid())));
INSERT INTO auth.users (id, email) VALUES
  ('${CABINET_A}', 'cabinet-a@exemple.test'), ('${CABINET_B}', 'cabinet-b@exemple.test'),
  ('${MEMBRE_A}', 'membre-a@exemple.test'), ('${COPRO}', 'copro@exemple.test');
INSERT INTO public.syndic_team_members (cabinet_id, user_id, is_active) VALUES ('${CABINET_A}', '${MEMBRE_A}', true);
INSERT INTO public.syndic_coproprios (cabinet_id, nom_proprietaire, email_proprietaire, email_locataire) VALUES
  ('${CABINET_A}', 'Lot 1', 'copro@exemple.test', NULL),
  ('${CABINET_A}', 'Lot 2', 'autre@exemple.test', 'copro@exemple.test'),
  ('${CABINET_B}', 'Lot 9', 'voisin@exemple.test', NULL);
`

function lireMigration(): string {
  let texte = readFileSync(join(process.cwd(), 'supabase/migrations', FICHIER), 'utf-8')
  if (texte.charCodeAt(0) === 0xfeff) texte = texte.slice(1)
  return texte.replace(/\r\n/g, '\n')
}

let db: PGlite | null = null
afterEach(async () => {
  if (db) await db.close()
  db = null
})

async function creerBase(): Promise<PGlite> {
  const base = await PGlite.create()
  await base.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await base.exec(SCHEMA_COPROPRIOS_SQL)
  return base
}

type Role = 'anon' | 'authenticated' | 'service_role'

/** Exécute une requête sous un rôle (et, pour une session, l'identifiant de son compte). */
async function sous<T>(base: PGlite, role: Role, compte: string, requete: (b: PGlite) => Promise<T>): Promise<T> {
  await base.exec(`SELECT set_config('request.jwt.claim.sub', '${compte}', false); SET ROLE ${role};`)
  try {
    return await requete(base)
  } finally {
    await base.exec('RESET ROLE;')
  }
}

/** Noms des lots visibles par un rôle. */
function lotsVus(base: PGlite, role: Role, compte = ''): Promise<string[]> {
  return sous(base, role, compte, async (b) => {
    const { rows } = await b.query<{ nom_proprietaire: string }>(
      'SELECT nom_proprietaire FROM public.syndic_coproprios ORDER BY nom_proprietaire')
    return rows.map((r) => r.nom_proprietaire)
  })
}

async function politiques(base: PGlite): Promise<Array<{ policyname: string; cmd: string; qual: string | null }>> {
  const { rows } = await base.query<{ policyname: string; cmd: string; qual: string | null }>(
    `SELECT policyname, cmd, qual FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'syndic_coproprios' ORDER BY policyname`)
  return rows
}

async function toutesLesLignes(base: PGlite): Promise<unknown[]> {
  const { rows } = await base.query('SELECT * FROM public.syndic_coproprios ORDER BY nom_proprietaire')
  return rows
}

const TOUS = ['Lot 1', 'Lot 2', 'Lot 9']
const CABINET_A_LOTS = ['Lot 1', 'Lot 2']

describe(`Migration ${FICHIER} — exécution`, () => {
  it('avant : toute lecture par une session échoue sur auth.users ; le service role lit tout', async () => {
    db = await creerBase()
    for (const compte of [CABINET_A, MEMBRE_A, COPRO]) {
      const erreur = await lotsVus(db, 'authenticated', compte).then(() => null, erreurPg)
      expect(erreur, compte).toEqual({ code: '42501', message: 'permission denied for table users' })
    }
    expect(await lotsVus(db, 'service_role')).toEqual(TOUS)
  })

  it('après deux passes : cabinet et équipe lisent leurs fiches, personne d’autre, le service role tout', async () => {
    db = await creerBase()
    const avant = await toutesLesLignes(db)
    const migration = lireMigration()
    await db.exec(migration)
    const apresUnePasse = await politiques(db)
    await db.exec(migration)
    expect(await politiques(db)).toEqual(apresUnePasse)

    expect(apresUnePasse.map((p) => `${p.policyname}:${p.cmd}`)).toEqual([
      'coproprios_owner_all:ALL',
      'coproprios_team_select:SELECT',
      'coproprios_team_update:UPDATE',
    ])
    expect(apresUnePasse.some((p) => /auth\.users/i.test(p.qual ?? ''))).toBe(false)

    expect(await lotsVus(db, 'authenticated', CABINET_A)).toEqual(CABINET_A_LOTS)
    expect(await lotsVus(db, 'authenticated', MEMBRE_A)).toEqual(CABINET_A_LOTS)
    expect(await lotsVus(db, 'authenticated', CABINET_B)).toEqual(['Lot 9'])
    // Le copropriétaire ne lit plus rien avec sa session : le portail passe par le service role.
    expect(await lotsVus(db, 'authenticated', COPRO)).toEqual([])
    expect(await lotsVus(db, 'anon')).toEqual([])
    expect(await lotsVus(db, 'service_role')).toEqual(TOUS)

    expect(await toutesLesLignes(db)).toEqual(avant)
  })

  it('après : un membre actif de l’équipe modifie toujours les fiches de son cabinet, pas celles d’un autre', async () => {
    db = await creerBase()
    await db.exec(lireMigration())
    const modifiees = await sous(db, 'authenticated', MEMBRE_A, async (b) => {
      const { affectedRows } = await b.query(
        `UPDATE public.syndic_coproprios SET email_locataire = 'nouveau@exemple.test' WHERE email_locataire IS NULL`)
      return affectedRows
    })
    expect(modifiees).toBe(1)
    const { rows } = await db.query<{ nom_proprietaire: string; email_locataire: string | null }>(
      'SELECT nom_proprietaire, email_locataire FROM public.syndic_coproprios ORDER BY nom_proprietaire')
    expect(rows).toEqual([
      { nom_proprietaire: 'Lot 1', email_locataire: 'nouveau@exemple.test' },
      { nom_proprietaire: 'Lot 2', email_locataire: 'copro@exemple.test' },
      { nom_proprietaire: 'Lot 9', email_locataire: null },
    ])
  })
})
