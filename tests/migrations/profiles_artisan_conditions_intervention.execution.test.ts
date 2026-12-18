// @vitest-environment node
// tests/migrations/profiles_artisan_conditions_intervention.execution.test.ts
//
// EXÉCUTION RÉELLE de la migration 20261128q_profiles_artisan_conditions_intervention.sql (à lancer par Frédéric) sur
// un vrai PostgreSQL (PGlite, en mémoire, aucune base distante), sur la table profiles_artisan telle qu'en production
// avant elle (colonnes du relevé, sans conditions_intervention), rôles et droits par défaut de Supabase. Vérifié :
//   - deux passes sans erreur : colonne jsonb vide, contrainte validée, aucune ligne modifiée ;
//   - la contrainte refuse une liste, un texte et un objet de plus de 2 Ko, accepte null et un objet ;
//   - la colonne se lit sans compte et connecté, que la migration 20261115 (lecture anonyme limitée) soit lancée avant
//     ou après celle-ci ; les colonnes privées restent fermées.
// Aucune donnée réelle : une fiche d'exemple.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'
import { join } from 'path'
import { SELECT_CONDITIONS_PUBLIQUES } from '@/lib/fiche-publique'
import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from '../helpers/colonnes-profiles-artisan'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg } from '../helpers/pglite-signalements'

const lire = (fichier: string) => {
  let texte = readFileSync(join(process.cwd(), 'supabase/migrations', fichier), 'utf-8')
  if (texte.charCodeAt(0) === 0xfeff) texte = texte.slice(1)
  return texte.replace(/\r\n/g, '\n')
}
const MIGRATION = lire('20261128q_profiles_artisan_conditions_intervention.sql')
const LECTURE_ANONYME = lire('20261115_profiles_artisan_lecture_anonyme.sql')

const TYPES: Record<string, string> = {
  id: 'uuid PRIMARY KEY', user_id: 'uuid', active: 'boolean', verified: 'boolean', categories: 'text[]',
  intervention_zones: 'jsonb', paiement_modes: 'jsonb', kyc_checks: 'jsonb',
}
const FICHE = '4f0b7c1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b'

// La table d'avant la migration : les colonnes de production, sans celle qu'elle crée.
const TABLE_AVANT_SQL = `
CREATE TABLE public.profiles_artisan (
  ${COLONNES_PROFILES_ARTISAN_PRODUCTION.filter((c) => c !== 'conditions_intervention').map((c) => `${c} ${TYPES[c] ?? 'text'}`).join(',\n  ')}
);
ALTER TABLE public.profiles_artisan ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view active artisan profiles" ON public.profiles_artisan FOR SELECT USING (active = true);
INSERT INTO public.profiles_artisan (id, user_id, active, slug, company_name, kbis_url)
VALUES ('${FICHE}', '550e8400-e29b-41d4-a716-446655440000', true, 'renovation-exemple', 'RENOVATION EXEMPLE', 'exemple/kbis.pdf');
`

let db: PGlite

beforeEach(async () => {
  db = await PGlite.create()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(TABLE_AVANT_SQL)
}, 60_000)

afterEach(async () => {
  await db.close()
})

async function lireEnTantQue(role: string, sql: string) {
  await db.exec(`SET ROLE ${role}`)
  try {
    return await db.query<Record<string, unknown>>(sql)
  } finally {
    await db.exec('RESET ROLE')
  }
}

const ecrire = (valeur: string) => db.exec(
  `UPDATE public.profiles_artisan SET conditions_intervention = ${valeur} WHERE id = '${FICHE}'`,
).then(() => null, erreurPg)

describe('migration 20261128q : colonne conditions_intervention', () => {
  it('deux passes sans erreur : colonne jsonb vide, contrainte validée, fiche inchangée', async () => {
    await db.exec(MIGRATION)
    await db.exec(MIGRATION)

    const { rows: colonne } = await db.query<{ data_type: string; is_nullable: string }>(
      `SELECT data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles_artisan' AND column_name = 'conditions_intervention'`)
    expect(colonne).toEqual([{ data_type: 'jsonb', is_nullable: 'YES' }])
    const { rows: contrainte } = await db.query<{ convalidated: boolean }>(
      `SELECT convalidated FROM pg_constraint WHERE conname = 'profiles_artisan_conditions_intervention_objet'`)
    expect(contrainte).toEqual([{ convalidated: true }])
    const { rows: fiche } = await db.query(`SELECT company_name, conditions_intervention FROM public.profiles_artisan`)
    expect(fiche).toEqual([{ company_name: 'RENOVATION EXEMPLE', conditions_intervention: null }])
  })

  it('contrainte : un objet de 2 Ko au plus, ou null', async () => {
    await db.exec(MIGRATION)

    expect(await ecrire(`'{"visite":"gratuite","rapport_assurance":true}'::jsonb`)).toBeNull()
    expect(await ecrire('null')).toBeNull()
    for (const refuse of [`'[1,2]'::jsonb`, `'"Visite sous 48 h"'::jsonb`, `jsonb_build_object('x', repeat('a', 3000))`]) {
      expect((await ecrire(refuse))?.code).toBe('23514')
    }
  })

  it('lisible sans compte et connecté, sur la table aux droits par défaut', async () => {
    await db.exec(MIGRATION)
    await ecrire(`'{"visite":"gratuite"}'::jsonb`)

    for (const role of ['anon', 'authenticated']) {
      const { rows } = await lireEnTantQue(role, `SELECT ${SELECT_CONDITIONS_PUBLIQUES} FROM public.profiles_artisan`)
      expect(rows).toEqual([{ id: FICHE, conditions_intervention: { visite: 'gratuite' } }])
    }
  })

  it.each([
    ['lecture anonyme limitée lancée avant', [LECTURE_ANONYME, MIGRATION]],
    ['lecture anonyme limitée lancée après', [MIGRATION, LECTURE_ANONYME]],
  ])('%s : la colonne reste lisible sans compte, les colonnes privées non', async (_cas, ordre) => {
    for (const script of ordre) await db.exec(script)
    await ecrire(`'{"rapport_assurance":true}'::jsonb`)

    const { rows } = await lireEnTantQue('anon', `SELECT ${SELECT_CONDITIONS_PUBLIQUES} FROM public.profiles_artisan`)
    expect(rows).toEqual([{ id: FICHE, conditions_intervention: { rapport_assurance: true } }])
    const refus = await lireEnTantQue('anon', 'SELECT kbis_url FROM public.profiles_artisan').then(() => null, erreurPg)
    expect(refus?.code).toBe('42501')
  })
})
