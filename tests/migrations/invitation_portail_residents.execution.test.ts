// @vitest-environment node
// tests/migrations/invitation_portail_residents.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261223_invitation_portail_residents.sql sur un vrai PostgreSQL (PGlite, en mémoire ; aucune base
// distante), en un seul exec comme l'éditeur SQL de Supabase. Données fictives.

import { expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { lireMigrationQr } from '../helpers/pglite-signalements'

it('ajoute deux colonnes vides sans toucher aux fiches ; rejouée, une invitation en attente le reste', async () => {
  const db = await PGlite.create()
  try {
    const migration = lireMigrationQr('20261223_invitation_portail_residents.sql')
    await db.exec(`
      CREATE TABLE public.syndic_coproprios (nom_proprietaire text, acces_portail boolean);
      INSERT INTO public.syndic_coproprios VALUES ('Martin', true), ('Dubois', false);
    `)
    await db.exec(migration)
    expect((await db.query('SELECT * FROM public.syndic_coproprios ORDER BY 1 DESC')).rows).toEqual([
      { nom_proprietaire: 'Martin', acces_portail: true, invitation_portail_expire_le: null, invitation_portail_locataire_expire_le: null },
      { nom_proprietaire: 'Dubois', acces_portail: false, invitation_portail_expire_le: null, invitation_portail_locataire_expire_le: null },
    ])

    await db.exec("UPDATE public.syndic_coproprios SET invitation_portail_expire_le = '2026-12-30T12:00:00Z' WHERE nom_proprietaire = 'Dubois'")
    await db.exec(migration)
    expect((await db.query("SELECT invitation_portail_expire_le AS fin FROM public.syndic_coproprios WHERE nom_proprietaire = 'Dubois'")).rows)
      .toEqual([{ fin: new Date('2026-12-30T12:00:00Z') }])
  } finally {
    await db.close()
  }
})
