// tests/lib/procedure-suppression-manuelle.test.ts
//
// Procédure du support (docs/conformite/sentry-alerts.md, alerte 8 et « Suppression faite à la main ») et politique
// interne de conservation (docs/data-retention-policy.md), relectures adverses du 28/11/2026 : la page publique promet
// que le support efface à la main, dans les 30 jours, les données et les fichiers d'un compte (demande par e-mail, refus
// en ligne, restes d'une réponse 207). Vérifié ici, contre le code :
// - la requête 3 (écriture) efface les mêmes tables que la phase 3 de la route, par les mêmes colonnes, dans son ordre
//   (tables des syndics exceptées : leurs comptes sont hors de la procédure, décision C16) ;
// - la requête 0 compte tout ce que la route compte comme documents, et les tables à conserver en ON DELETE RESTRICT ;
// - l'alerte 8 décrit le signalement tel que lib/suppression-compte-signalement.ts l'envoie (destinataire, objet) ;
// - la politique interne ne dit plus 6 ans pour les factures françaises, ni des sauvegardes de 7 jours que l'offre FREE
//   n'a pas, ni une date de correctif qui n'est pas celle de la mise en production.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8')
const route = lire('app/api/user/delete-account/route.ts')
const procedure = lire('docs/conformite/sentry-alerts.md')
const politique = lire('docs/data-retention-policy.md')

/** Bloc SQL qui suit le titre donné dans la procédure. */
function blocSql(titre: string): string {
  const debut = procedure.indexOf(titre)
  expect(debut, titre).toBeGreaterThan(-1)
  const ouverture = procedure.indexOf('```sql', debut)
  return procedure.slice(ouverture + '```sql'.length, procedure.indexOf('```', ouverture + 1))
}

describe('procédure du support : données et compte', () => {
  it('requête 3 : les tables de la phase 3 de la route, mêmes colonnes, même ordre (syndics exceptés)', () => {
    const phase3 = route.slice(route.indexOf('// ── Phase 3'), route.indexOf('// ── Phase 4'))
    const attendues = [...phase3.matchAll(/safeDelete\('([a-z_]+)', '([a-z_]+)', (userId|artisanId)\)/g)]
      .filter(([, table]) => !table.startsWith('syndic_'))
      .map(([, table, colonne, valeur]) => `${table}.${colonne} = ${valeur === 'userId' ? '<compte>' : '<fiche>'}`)
    expect(attendues.length).toBeGreaterThanOrEqual(15)
    const ecrites = [...blocSql('Requête 3').matchAll(/delete from public\.([a-z_]+) where ([a-z_]+) = '(<compte>|<fiche>)';/g)]
      .map(([, table, colonne, valeur]) => `${table}.${colonne} = ${valeur}`)
    expect(ecrites).toEqual(attendues)
  })

  it('requête 0 : tout ce que la route compte comme documents, et les tables à conserver en ON DELETE RESTRICT', () => {
    const lues = [...route.matchAll(/from\('([a-z_]+)'\)\.select\('id'\)/g)].map(([, table]) => table)
    expect(lues).toEqual(['devis', 'factures', 'factures_recues', 'pt_fiscal_documents'])
    const comptees = new Set([...blocSql('Requête 0').matchAll(/from public\.([a-z_]+)/g)].map(([, table]) => table))
    for (const table of [...lues, 'user_storage', 'doc_sequences', 'situations_btp', 'retenues_btp', 'depenses_btp']) {
      expect([...comptees], table).toContain(table)
    }
  })

  it('alerte 8 : le signalement par e-mail, tel que le module l’envoie (destinataire, objet)', async () => {
    const { DESTINATAIRE_SIGNALEMENT, messageSignalement } = await import('@/lib/suppression-compte-signalement')
    const { sujet } = messageSignalement({ compte: 'c', fiche: null, tables: [], supprimeLe: new Date('2026-11-28T00:00:00Z') })
    // Texte de l'alerte 8, lignes du Markdown remises bout à bout.
    const alerte8 = procedure.slice(procedure.indexOf('### 8.'), procedure.indexOf('### Suppression faite à la main')).replace(/\s+/g, ' ')
    expect(alerte8).toContain(`\`${DESTINATAIRE_SIGNALEMENT}\``)
    expect(alerte8).toContain(`« ${sujet.replace('28/12/2026', 'JJ/MM/AAAA')} »`)
    expect(alerte8).toContain('`lib/suppression-compte-signalement.ts`')
  })
})

describe('politique interne de conservation', () => {
  it('factures et devis : 10 ans en France comme au Portugal', () => {
    const ligne = politique.split('\n').find((l) => l.startsWith('| Factures / Devis'))
    expect(ligne).toBeDefined()
    expect(ligne).toContain('10 ans (FR, Code de commerce L123-22')
    expect(ligne).not.toMatch(/\b6 ans\b/)
  })

  it('sauvegardes : celles de l’offre FREE (aucune sauvegarde quotidienne), pas les 7 jours de l’offre Pro', () => {
    const section = politique.slice(politique.indexOf('### 4.1'), politique.indexOf('### 4.2'))
    expect(section).toContain('offre FREE')
    expect(section).not.toMatch(/rétention de 7 jours \(plan Pro\)/)
    expect(politique).not.toMatch(/backups peuvent contenir ses données pendant un délai maximal de 7 jours/)
  })

  it('aucune date de correctif présentée comme celle de la mise en production', () => {
    for (const chemin of ['docs/data-retention-policy.md', 'MOBILE_GUIDE.md']) {
      expect(lire(chemin), chemin).not.toMatch(/correctif du 28\/11\/2026/)
    }
  })
})
