// tests/lib/procedure-suppression-manuelle.test.ts
//
// Procédure du support (docs/conformite/sentry-alerts.md, alerte 8 et « Suppression faite à la main ») et politique
// interne de conservation (docs/data-retention-policy.md), relectures adverses du 28/11/2026 : la page publique promet
// que le support efface à la main, dans les 30 jours, les données et les fichiers d'un compte (demande par e-mail, refus
// en ligne, restes d'une réponse 207). Vérifié ici, contre le code :
// - la requête 3 (écriture) efface les mêmes tables que la phase 3 de la route, par les mêmes colonnes, dans son ordre,
//   détachement des filleuls compris (tables des syndics exceptées : leurs comptes sont hors de la procédure, C16) ;
// - la requête 0 compte tout ce que la route compte comme documents, et les tables à conserver en ON DELETE RESTRICT ;
// - l'alerte 8 décrit le signalement tel que lib/suppression-compte-signalement.ts l'envoie (destinataire, objet), la
//   suppression non confirmée et la suppression interrompue (début de la phase 3 au journal) ;
// - la politique interne ne dit plus 6 ans pour les factures françaises, ni des sauvegardes de 7 jours que l'offre FREE
//   n'a pas, ni une date de correctif qui n'est pas celle de la mise en production (documents ET code).
// Quatrième passe, relevé de la production du 28/11/2026 (tests/helpers/cles-suppression-compte.ts) :
// - cas B : ni la fiche ni le compte ne sont supprimés ; la requête 3 s'y lance sans ses lignes « sauf cas B » ; aucune
//   ligne qu'une table conservée désigne en restrict ou sans action (relevé, migrations 20260612000001 et 20260612000002,
//   clés des chantiers et des séries des migrations 040, 060 et 061) n'est effacée ;
// - requête 4 bis (clés vers la fiche) et relevé des clés qui retiennent une fiche ou un compte, recopié dans la
//   procédure ; cas A, étape 1 : avis laissé, rapports de chantier, message d'un salarié ;
// - relevé unique : seconde requête, fichiers des comptes et fiches disparus (exécutée : procedure-suppression-manuelle
//   .execution.test.ts) ;
// - tâches pg_cron réelles (section 3.1), purge du journal de sécurité à appliquer (migration 20261128), registre RGPD,
//   journal d'authentification de Supabase.
// Relectures adverses du 28/11/2026, reprise de la quatrième passe :
// - requête 3 : chaque écriture désigne la cible de sa clé dans le relevé (disponibilités par la fiche, notifications par
//   le compte), et chaque table existe (relevé, ou écrite par le code) ; cas A : la requête 3 avant « Delete user »
//   (clés de la fiche et de la fiche de particulier vers le compte, absentes du relevé) ; la requête 3 bis efface chaque
//   table que le cas A dit effacer d'abord, pointages et DC4 compris ;
// - cas B : requêtes 5 (écriture), 6 (inventaire, lecture seule) et 7 (fiche et chantiers gardés), fermeture du compte
//   avec ses identités de connexion ; requêtes 0 et 5 : les préfixes des documents de la route ;
// - relevé unique : jamais les racines des cabinets de syndic ;
// - politique interne : aucune suppression à expiration (migration 083), identité de l'émetteur nommée comme sur la
//   page, dans la politique et dans MOBILE_GUIDE.md.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  CLES_COMPTE_A_RELEVER, CLES_MIGRATIONS_A_RELEVER, CLES_PRODUCTION_28_11_2026, NOMBRE_CLES_COMPTE_28_11_2026, retient,
} from '../helpers/cles-suppression-compte'
import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from '../helpers/colonnes-profiles-artisan'
import { DOSSIERS_RACINE, estRacineSyndic } from '@/lib/storage/dossiers-depot'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8').replace(/\r\n/g, '\n')
const route = lire('app/api/user/delete-account/route.ts')
const procedure = lire('docs/conformite/sentry-alerts.md')
const politique = lire('docs/data-retention-policy.md')
const registre = lire('docs/conformite/registre-rgpd.md')
const guide = lire('MOBILE_GUIDE.md')

/** Bloc SQL qui suit le titre donné dans la procédure. */
function blocSql(titre: string): string {
  const debut = procedure.indexOf(titre)
  expect(debut, titre).toBeGreaterThan(-1)
  const ouverture = procedure.indexOf('```sql', debut)
  return procedure.slice(ouverture + '```sql'.length, procedure.indexOf('```', ouverture + 1))
}

/** Texte de la procédure entre deux repères, lignes du Markdown remises bout à bout. */
function passage(debut: string, fin: string): string {
  const i = procedure.indexOf(debut)
  expect(i, debut).toBeGreaterThan(-1)
  const j = procedure.indexOf(fin, i + debut.length)
  expect(j, fin).toBeGreaterThan(i)
  return procedure.slice(i, j).replace(/\s+/g, ' ')
}

/** Noms entre accents graves d'un passage (`table`, `table.colonne`). */
const nomsCites = (texte: string) => [...texte.matchAll(/`([a-z0-9_.]+)`/g)].map(([, nom]) => nom)

/** Écritures de la requête 3, chacune « effacer table.colonne = valeur » ou « détacher table.colonne = valeur ». */
function ecrituresRequete3(lignes: string): string[] {
  return [...lignes.matchAll(/(?:delete from public\.([a-z_]+) where ([a-z_]+) = '(<compte>|<fiche>)';|update public\.([a-z_]+) set ([a-z_]+) = null where ([a-z_]+) = '(<compte>|<fiche>)';)/g)]
    .map((m) => (m[1] ? `effacer ${m[1]}.${m[2]} = ${m[3]}` : `détacher ${m[4]}.${m[5]} = ${m[7]}`))
}

describe('procédure du support : données et compte', () => {
  it('requête 3 : les écritures de la phase 3 de la route, mêmes colonnes, même ordre (syndics exceptés), détachement des filleuls compris', () => {
    const phase3 = route.slice(route.indexOf('// ── Phase 3'), route.indexOf('// ── Phase 4'))
    const attendues = [...phase3.matchAll(/safe(Delete|Detacher)\('([a-z_]+)', '([a-z_]+)', (userId|artisanId)(?:, tableOuColonneAbsente)?\)/g)]
      .filter(([, , table]) => !table.startsWith('syndic_'))
      .map(([, verbe, table, colonne, valeur]) => `${verbe === 'Delete' ? 'effacer' : 'détacher'} ${table}.${colonne} = ${valeur === 'userId' ? '<compte>' : '<fiche>'}`)
    expect(attendues.length).toBeGreaterThanOrEqual(22)
    expect(attendues).toContain('détacher profiles_artisan.referral_parrain_id = <fiche>')
    expect(ecrituresRequete3(blocSql('Requête 3 —'))).toEqual(attendues)
  })

  // Relecture adverse du 28/11/2026 (reprise) : la requête 3, comme la phase 3, effaçait availability_services, que le
  // code n'écrit jamais (clé du stockage du navigateur), et les notifications par la fiche, quand leur clé désigne le
  // compte. En ligne, les cascades rattrapaient ces deux erreurs ; au cas B, rien ne les rattrapait.
  it('requête 3 : chaque écriture désigne la cible de sa clé dans le relevé, et chaque table existe (relevé, ou écrite par le code)', () => {
    const ecritures = ecrituresRequete3(blocSql('Requête 3 —'))
    const sources = ['app', 'lib'].flatMap((dossier) => (readdirSync(join(process.cwd(), dossier), { recursive: true }) as string[])
      .map((chemin) => `${dossier}/${chemin.replaceAll('\\', '/')}`)
      .filter((chemin) => /\.(ts|tsx)$/.test(chemin) && chemin !== 'app/api/user/delete-account/route.ts'))
      .map((chemin) => lire(chemin)).join('\n')
    expect(ecritures.length).toBeGreaterThanOrEqual(22)
    for (const ecriture of ecritures) {
      const [, table, colonne, valeur] = /^(?:effacer|détacher) ([a-z_]+)\.([a-z_]+) = (<compte>|<fiche>)$/.exec(ecriture) ?? []
      const cles = CLES_PRODUCTION_28_11_2026.filter((c) => c.table === table && c.colonne === colonne && ['auth.users', 'profiles_artisan'].includes(c.cible))
      for (const cle of cles) expect(cle.cible, ecriture).toBe(valeur === '<compte>' ? 'auth.users' : 'profiles_artisan')
      const connue = CLES_PRODUCTION_28_11_2026.some((c) => c.table === table) || sources.includes(`from('${table}')`)
      expect(connue, table).toBe(true)
    }
    expect(ecritures).toContain('effacer availability.artisan_id = <fiche>')
    expect(ecritures).toContain('effacer artisan_notifications.artisan_id = <compte>')
  })

  // Relecture adverse du 28/11/2026 (reprise) : les clés de documents de la sauvegarde du stockage du navigateur sont
  // celles de la route (brouillons compris), dans la requête 0 (compter) comme dans la requête 5 (garder, au cas B).
  it('requêtes 0 et 5 : les préfixes des documents de user_storage sont ceux de la route (PREFIXES_DOCUMENTS_STOCKAGE)', () => {
    const prefixes = [.../const PREFIXES_DOCUMENTS_STOCKAGE = \[([^\]]*)\]/.exec(route)?.[1].matchAll(/'([a-z_]+)'/g) ?? []].map(([, p]) => p)
    expect(prefixes).toEqual(['fixit_documents_', 'fixit_drafts_'])
    const motif = (p: string) => p.replaceAll('_', '\\_')
    const r0 = blocSql('Requête 0')
    const r5 = blocSql('Requête 5 —')
    for (const prefixe of prefixes) {
      expect(r0, prefixe).toContain(`u.key like '${motif(prefixe)}%'`)
      expect(r5, prefixe).toContain(`key not like '${motif(prefixe)}%'`)
    }
    expect([...r0.matchAll(/like 'fixit\\_[a-z\\_]+%'/g)]).toHaveLength(prefixes.length)
    expect([...r5.matchAll(/not like 'fixit\\_[a-z\\_]+%'/g)]).toHaveLength(prefixes.length)
  })

  it('requête 3 : la fiche de particulier par son identifiant (= le compte en production), après ses réservations et ses avis', () => {
    const ecritures = ecrituresRequete3(blocSql('Requête 3 —'))
    const fiche = ecritures.indexOf('effacer profiles_client.id = <compte>')
    expect(fiche).toBeGreaterThan(-1)
    expect(ecritures.indexOf('effacer bookings.client_id = <compte>')).toBeLessThan(fiche)
    expect(ecritures.indexOf('effacer reviews.client_id = <compte>')).toBeGreaterThan(-1)
    expect(ecritures.indexOf('effacer reviews.client_id = <compte>')).toBeLessThan(fiche)
    expect(ecritures).toContain('effacer profiles_client.user_id = <compte>')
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

  it('alerte 8 : la suppression non confirmée (500 suppression_non_confirmee) et la suppression interrompue (début de la phase 3 au journal)', () => {
    const alerte8 = passage('### 8.', '### Suppression faite à la main')
    expect(route).toContain("code: 'suppression_non_confirmee'")
    expect(alerte8).toContain('`suppression_non_confirmee`')
    expect(alerte8).toContain('vérifier d\'abord si le compte existe encore')
    // Le message journalisé par la route au début de la phase 3, cité tel quel.
    const debutPhase3 = /log\.info\('(Compte supprimé : effacement de ses données et de ses fichiers commencé)'/.exec(route)?.[1]
    expect(debutPhase3).toBeDefined()
    expect(alerte8).toContain(`« ${debutPhase3} »`)
    expect(alerte8).toContain('« Account deletion completed »')
    expect(route).toContain("log.info('Account deletion completed'")
    expect(alerte8).toContain('`after()`')
  })
})

describe('procédure du support : relevé de la production du 28/11/2026 (clés qui retiennent une fiche ou un compte)', () => {
  const casAProcedure = () => passage('3. **Cas A', '4. **Cas B')
  const casBProcedure = () => passage('4. **Cas B', '5. Effacer par l\'interface Storage')
  const releveProcedure = () => passage('Relevé de la production du 28/11/2026 (requêtes 4 et 4 bis', 'Requête 1 —')

  it('le relevé recopié dans le test a le nombre de clés vers le compte relevé en production', () => {
    const versCompte = CLES_PRODUCTION_28_11_2026.filter((c) => c.cible === 'auth.users')
    expect(versCompte.filter((c) => c.action === 'aucune action')).toHaveLength(NOMBRE_CLES_COMPTE_28_11_2026['aucune action'])
    expect(versCompte.filter((c) => c.action === 'restrict')).toHaveLength(NOMBRE_CLES_COMPTE_28_11_2026.restrict)
  })

  it('requête 4 bis : la requête 4 sur la fiche (public.profiles_artisan), en lecture seule', () => {
    const r4 = blocSql('Requête 4 —')
    const r4bis = blocSql('Requête 4 bis —')
    expect(r4).toContain("c.confrelid = 'auth.users'::regclass")
    expect(r4bis).toContain("c.confrelid = 'public.profiles_artisan'::regclass")
    expect(r4bis.replace("'public.profiles_artisan'", "'auth.users'")).toBe(r4)
    expect(r4bis).not.toMatch(/\b(delete|update|insert)\b/i)
  })

  it('la procédure consigne chaque clé qui retient une fiche, un compte ou ce qui part en cascade avec lui', () => {
    const retenantes = CLES_PRODUCTION_28_11_2026.filter(retient)
    expect(retenantes.length).toBeGreaterThanOrEqual(30)
    const cites = new Set(nomsCites(releveProcedure()))
    for (const cle of retenantes) expect([...cites], `${cle.table}.${cle.colonne}`).toContain(`${cle.table}.${cle.colonne}`)
  })

  it('cas A, étape 2 : chaque clé sans action ou en restrict vers le compte mène au cas B (document) ou s’efface d’abord', () => {
    const versCompte = CLES_PRODUCTION_28_11_2026.filter((c) => c.cible === 'auth.users' && retient(c))
    // Documents à conserver (cas B) : la requête 0 les compte. Pointages et DC4 d'une société s'effacent, eux (relecture
    // adverse du 28/11/2026, reprise : le cas A ne disait pas quoi en faire).
    const documents = ['devis', 'factures', 'doc_sequences', 'situations_btp', 'retenues_btp', 'depenses_btp']
    const comptesFermes = (table: string) => table.startsWith('syndic_') || table.startsWith('ref_taux')
    const cites = new Set(nomsCites(casAProcedure()))
    const effacables = versCompte.filter((c) => !documents.includes(c.table) && !comptesFermes(c.table))
    for (const cle of effacables) {
      expect([...cites], `${cle.table}.${cle.colonne}`).toContain(`${cle.table}.${cle.colonne}`)
    }
    expect(effacables.map((c) => c.table)).toEqual(expect.arrayContaining(['dc4_btp', 'pointages_btp', 'charges_fixes']))
    // Les rapports de chantier retiennent aussi par les chantiers, qui partent en cascade avec le compte.
    expect(cites).toContain('rapports_btp.chantier_id')
    expect(cites).toContain('chantiers_btp.owner_id')
    // Requête 3 bis : l'effacement (écriture), pour le compte, de chacune, sauf la Bourse aux Marchés (Table Editor, après
    // avoir vu ce qui en dépend).
    const r3bis = blocSql('Requête 3 bis —')
    for (const cle of effacables.filter((c) => !c.table.startsWith('marches'))) {
      const ligne = `delete from public.${cle.table} where ${cle.colonne} = '<compte>';`
      expect(r3bis, ligne).toContain(ligne)
    }
    expect(r3bis).toContain("delete from public.rapports_btp where chantier_id in (select id from public.chantiers_btp where owner_id = '<compte>');")
    expect(passage('Requête 3 bis —', 'Requête 5 —')).toContain('Offre ou candidature de la Bourse aux Marchés : à effacer après avoir vu ce qui en dépend')
  })

  // Relecture adverse du 28/11/2026 (reprise) : le relevé ne donne pas l'action de profiles_artisan.user_id (la migration
  // 052 la déclare en cascade) ni d'une clé de profiles_client.id vers le compte. En cascade, « Delete user » d'abord est
  // refusé dès que la fiche a une réservation (procedure-suppression-manuelle.execution.test.ts) : la requête 3 passe avant.
  it('cas A : la requête 3 avant « Delete user », et le relevé dit les clés de la fiche et de la fiche de particulier qu’il ne donne pas', () => {
    const casA = casAProcedure()
    const requete3 = casA.indexOf('1. requête 3 (écriture)')
    expect(requete3).toBeGreaterThan(-1)
    expect(requete3).toBeLessThan(casA.indexOf('Delete user'))
    expect(casA.indexOf('2. supprimer le compte')).toBeGreaterThan(requete3)
    const releve = releveProcedure()
    expect(releve).not.toMatch(/n'empêchent rien/)
    expect(CLES_COMPTE_A_RELEVER.map((c) => `${c.table}.${c.colonne} ${c.cible} ${c.action}`)).toEqual([
      'profiles_artisan.user_id auth.users cascade', 'profiles_client.id auth.users cascade',
    ])
    const cites = nomsCites(releve)
    for (const cle of CLES_COMPTE_A_RELEVER) expect(cites, `${cle.table}.${cle.colonne}`).toContain(`${cle.table}.${cle.colonne}`)
    expect(releve).toContain('d\'où, au cas A, la requête 3 avant « Delete user »')
    // La migration 052 déclare bien la clé de la fiche en cascade.
    expect(lire('supabase/migrations/052_baseline_missing_tables.sql')).toMatch(/user_id\s+UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/)
  })

  it('cas B : ni la fiche ni le compte supprimés ; la requête 3 s’y lance sans ses lignes « sauf cas B » ; aucune ligne qu’une table conservée désigne n’est effacée', () => {
    const casB = casBProcedure()
    // Tables conservées, nommées par la procédure.
    const conservees = nomsCites(/Tables conservées, jamais touchées dans ce cas : ([^.]*)\./.exec(casB)?.[1] ?? '')
    expect([...conservees].sort()).toEqual([
      'depenses_btp', 'devis', 'doc_sequences', 'factures', 'factures_recues', 'pt_fiscal_documents', 'pt_fiscal_series',
      'retenues_btp', 'situations_btp',
    ])
    // Clés des migrations 20260612000001 (devis et factures vers la fiche) et 20260612000002 (vers le compte), lues dans
    // les fichiers : toutes en restrict, toutes dans le relevé de la production.
    const integrite = lire('supabase/migrations/20260612000001_integrite_facturation.sql')
    const parMigration1 = [...integrite.matchAll(/ALTER TABLE public\.([a-z_]+)\s+ADD CONSTRAINT [a-z_]+\s+FOREIGN KEY \(([a-z_]+)\) REFERENCES public\.([a-z_]+)\(id\)\s+ON DELETE RESTRICT/g)]
      .map(([, table, colonne, cible]) => ({ table, colonne, cible, action: 'restrict' as const }))
    expect(parMigration1).toHaveLength(2)
    const cascade = lire('supabase/migrations/20260612000002_cascade_donnees_legales.sql')
    const valeurs = /FROM \(VALUES([\s\S]*?)\) AS t\(tbl, col\)/.exec(cascade)?.[1] ?? ''
    const parMigration2 = [...valeurs.matchAll(/\('([a-z0-9_]+)',\s*'([a-z0-9_]+)'\)/g)]
      .map(([, table, colonne]) => ({ table, colonne, cible: 'auth.users', action: 'restrict' as const }))
    expect(parMigration2).toHaveLength(6)
    for (const cle of [...parMigration1, ...parMigration2]) expect(CLES_PRODUCTION_28_11_2026, `${cle.table}.${cle.colonne}`).toContainEqual(cle)
    // Lignes que désigne une table conservée (restrict ou aucune action), et celles que le cas B dit garder.
    const cles = [...CLES_PRODUCTION_28_11_2026, ...parMigration1, ...parMigration2, ...CLES_MIGRATIONS_A_RELEVER]
    const designees = new Set(cles.filter((c) => conservees.includes(c.table) && retient(c)).map((c) => c.cible))
    expect([...designees].sort()).toEqual(['auth.users', 'chantiers_btp', 'profiles_artisan', 'pt_fiscal_series'])
    const gardees = nomsCites(/Lignes qu'une table conservée désigne, jamais effacées dans ce cas : (.*?)\. 1\./.exec(casB)?.[1] ?? '')
    for (const table of designees) expect(gardees, table).toContain(table)
    // Requête 3 du cas B : sans ses lignes « sauf cas B », elle n'efface aucune table désignée ni aucune table conservée.
    const requete3 = blocSql('Requête 3 —').split('\n')
    const marquees = requete3.filter((l) => l.includes('-- sauf cas B'))
    expect(marquees.map((l) => /public\.([a-z_]+)/.exec(l)?.[1])).toEqual(['pt_fiscal_series', 'profiles_artisan'])
    expect(casB).toContain('requête 3 (écriture), sans ses lignes marquées « sauf cas B » (`pt_fiscal_series`, `profiles_artisan`)')
    const effacees = requete3.filter((l) => !l.includes('-- sauf cas B'))
      .flatMap((l) => [.../delete from public\.([a-z_]+)/.exec(l) ?? []].slice(1))
    expect(effacees.length).toBeGreaterThan(10)
    for (const table of effacees) {
      expect(designees.has(table), table).toBe(false)
      expect(conservees, table).not.toContain(table)
    }
    // Le compte n'est pas supprimé, mais fermé ; la fiche reste, dépubliée, réduite à l'identité de l'émetteur.
    expect(casB).not.toMatch(/Delete user/)
    expect(casB).toContain('fermer le compte sans le supprimer')
    expect(casB).toContain('garder la fiche, dépubliée (`active` à false)')
    expect(casB).toContain('vider le reste')
    expect(casB).toContain('« Profil professionnel d\'un compte dont les devis et factures sont conservés »')
  })

  // Relecture adverse du 28/11/2026 (reprise) : le cas B n'avait aucune requête pour ce que la cascade du compte et de la
  // fiche aurait effacé, ni la liste des colonnes de la fiche à vider ; les chantiers gardés et les identités de
  // connexion (Google) restaient pleins, sans que la page l'annonce.
  it('cas B, requête 5 : ni table conservée, ni ligne qu’elle désigne ; les chantiers gardés sont ceux de chaque table conservée qui les désigne', () => {
    const casB = casBProcedure()
    const conservees = nomsCites(/Tables conservées, jamais touchées dans ce cas : ([^.]*)\./.exec(casB)?.[1] ?? '')
    const r5 = blocSql('Requête 5 —')
    const ecrites = [...r5.matchAll(/(?:delete from|update) public\.([a-z_]+)/g)].map(([, table]) => table)
    expect(ecrites.length).toBeGreaterThanOrEqual(15)
    for (const table of ecrites) expect(conservees, table).not.toContain(table)
    // Fiche, compte et séries jamais effacés ; un chantier, seulement si aucune table conservée ne le désigne.
    for (const table of ['profiles_artisan', 'pt_fiscal_series']) expect(ecrites, table).not.toContain(table)
    expect(r5).not.toMatch(/auth\./)
    const garde = /delete from public\.chantiers_btp where owner_id = '<compte>'([\s\S]*?);/.exec(r5)?.[1] ?? ''
    const designantes = [...CLES_PRODUCTION_28_11_2026, ...CLES_MIGRATIONS_A_RELEVER]
      .filter((c) => c.cible === 'chantiers_btp' && conservees.includes(c.table)).map((c) => c.table)
    expect([...designantes].sort()).toEqual(['depenses_btp', 'devis', 'factures', 'retenues_btp', 'situations_btp'])
    for (const table of designantes) expect(garde, table).toMatch(new RegExp(`not exists \\(select 1 from public\\.${table} [a-z] where [a-z]\\.chantier_id = chantiers_btp\\.id\\)`))
    for (const table of designantes) expect(casB, table).toContain(`\`${table}\``)
    // Étape 2 : la requête 5, qui garde les documents de la sauvegarde du stockage du navigateur, puis l'inventaire
    // (requête 6) pour le reste.
    expect(casB).toContain('requête 5 (écriture)')
    expect(casB).toContain('dans `user_storage`, elle garde seulement les clés `fixit_documents_*` et `fixit_drafts_*`')
    expect(casB).toContain('Puis la requête 6 (lecture)')
  })

  it('requête 6 : un inventaire en lecture seule de chaque clé vers le compte ou la fiche, avec son nombre de lignes', () => {
    const r6 = blocSql('Requête 6 —')
    expect(r6).not.toMatch(/\b(delete|update|insert|alter|drop|truncate)\b/i)
    expect(r6).toContain("c.confrelid in ('auth.users'::regclass, 'public.profiles_artisan'::regclass)")
    expect(r6).toContain('query_to_xml(format(\'select count(*) as n from %s where %I = %L\'')
  })

  it('cas B, requête 7 : la fiche garde l’identité de l’émetteur (et, à trancher, l’assurance et le médiateur) ; chaque autre colonne de la production reprend sa valeur par défaut', () => {
    const r7 = blocSql('Requête 7 —')
    const fiche = /update public\.profiles_artisan set ([\s\S]*?)\nwhere id = '<fiche>';/.exec(r7)?.[1] ?? ''
    const affectations = [...fiche.matchAll(/([a-z_]+) = ([a-z]+)/g)].map(([, colonne, valeur]) => ({ colonne, valeur }))
    expect(affectations[0]).toEqual({ colonne: 'active', valeur: 'false' })
    const videes = affectations.slice(1)
    for (const { colonne, valeur } of videes) expect(valeur, colonne).toBe('default')
    const apres = procedure.slice(procedure.indexOf('Requête 7 —'))
    const note = apres.slice(apres.indexOf('```', apres.indexOf('```sql') + 6)).replace(/\s+/g, ' ')
    const gardees = nomsCites(/Colonnes gardées : (.*?) ; techniques/.exec(note)?.[1] ?? '')
    const techniques = nomsCites(/techniques : (.*?)\. Une colonne/.exec(note)?.[1] ?? '')
    const aTrancher = ['insurance_name', 'insurance_number', 'insurance_coverage', 'mediator_name', 'mediator_url']
    expect(techniques).toEqual(['id', 'user_id', 'created_at', 'updated_at', 'language'])
    // Gardées : l'identité de l'émetteur que le cas B nomme, ni plus ni moins.
    const etape3 = passage('3. requête 7 (écriture)', '4. fermer le compte')
    const identite = nomsCites(/en garder l'identité de l'émetteur, que ces documents portent \((.*?)\), vider le reste/.exec(etape3)?.[1] ?? '')
    expect([...gardees].sort()).toEqual([...identite].sort())
    for (const colonne of aTrancher) expect(etape3, colonne).toContain(`\`${colonne}\``)
    // Partition des colonnes de la production : chacune gardée, technique, à trancher, dépubliée (active) ou vidée.
    const toutes = [...gardees, ...techniques, ...aTrancher, ...affectations.map((a) => a.colonne)]
    expect(new Set(toutes).size).toBe(toutes.length)
    expect([...toutes].sort()).toEqual([...COLONNES_PROFILES_ARTISAN_PRODUCTION].sort())
    // Chantiers gardés : vidés de leur client, adresse, description, équipe et position.
    expect(r7).toContain("update public.chantiers_btp set client = default, adresse = default, description = default, equipe = default,\n  latitude = default, longitude = default\nwhere owner_id = '<compte>';")
  })

  it('cas B, étape 4 : fermer le compte efface aussi ses identités de connexion (Google…), avec leur contrôle', () => {
    const etape4 = passage('4. fermer le compte sans le supprimer', '5. étape 5 ci-dessous')
    expect(etape4).toContain("`delete from auth.identities where user_id = '<compte>';` (écriture")
    expect(etape4).toContain("`select count(*) from auth.identities where user_id = '<compte>';` rend 0")
    expect(etape4).toContain('identity_data')
  })
})

describe('procédure du support : relevé unique après la mise en production', () => {
  const section = procedure.slice(procedure.indexOf('### Relevé unique'), procedure.indexOf('## Configuration recommandée'))

  it('deux requêtes de lecture : images remplacées à la racine, et fichiers des comptes et fiches disparus', () => {
    const blocs = [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql)
    expect(blocs).toHaveLength(2)
    for (const sql of blocs) expect(sql).not.toMatch(/\b(delete|update|insert)\b/i)
    const [, seconde] = blocs
    expect(seconde).toContain("o.bucket_id in ('artisan-documents', 'profile-photos', 'artisan-photos')")
    expect(seconde).toContain("o.bucket_id = 'tracking' and split_part(o.name, '/', 1) = 'proprietaires'")
    expect(seconde).toContain('from auth.users u where u.id::text = lower(c.dossier)')
    expect(seconde).toContain('from public.profiles_artisan p where p.id::text = lower(c.dossier)')
    expect(section.replace(/\s+/g, ' ')).toContain('Leurs lignes rejoignent la même liste que Frédéric efface à la main')
  })

  // Relecture adverse du 28/11/2026 (reprise) : la seconde requête relevait comme orphelins les documents des cabinets de
  // syndic (syndic-ged/, syndic-interventions/, syndic-logos/), que la procédure interdit d'effacer, et les sous-dossiers
  // d'un compte présent nommés comme un identifiant. Le deuxième dossier n'est lu que sous les racines des dépôts d'un
  // compte : celles de /api/upload (lib/storage/dossiers-depot.ts), hors des racines des cabinets.
  it('seconde requête : le deuxième dossier seulement sous les racines des dépôts d’un compte, jamais sous celles des cabinets de syndic', () => {
    const [, seconde] = [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql)
    const racines = [.../split_part\(o\.name, '\/', 1\) in \(([^)]*)\)\s*then split_part\(o\.name, '\/', 2\)/.exec(seconde)?.[1].matchAll(/'([a-z-]+)'/g) ?? []].map(([, r]) => r)
    expect([...racines].sort()).toEqual(DOSSIERS_RACINE.filter((r) => !estRacineSyndic(r)).sort())
    expect(DOSSIERS_RACINE.filter(estRacineSyndic)).toEqual(['syndic-ged', 'syndic-interventions', 'syndic-logos'])
    expect(section.replace(/\s+/g, ' ')).toContain('jamais sous celles des cabinets de syndic, `syndic-ged/`, `syndic-interventions/` et `syndic-logos/`')
  })
})

describe('politique interne de conservation', () => {
  it('factures et devis : 10 ans en France comme au Portugal', () => {
    const ligne = politique.split('\n').find((l) => l.startsWith('| Factures / Devis'))
    expect(ligne).toBeDefined()
    expect(ligne).toContain('10 ans (FR, Code de commerce L123-22')
    expect(ligne).not.toMatch(/\b6 ans\b/)
  })

  // Relecture adverse du 28/11/2026 (reprise) : la politique disait « Archivage séparé puis suppression à expiration »,
  // qu'aucun mécanisme n'applique. La migration 083, dont les deux tâches tournent en production (relevé du 28/11/2026),
  // anonymise le client à 11 ans et ne supprime jamais ; la durée annoncée par la page est à la décision de Frédéric.
  it('factures et devis : le mode de purge est celui de la migration 083 (anonymisation du client à 11 ans, aucune suppression)', () => {
    const migration = lire('supabase/migrations/083_documents_retention_pipeline.sql')
    expect(migration).toContain('Pas de DELETE physique')
    expect(migration).toContain("INTERVAL '11 years'")
    expect(migration).not.toMatch(/\bDELETE FROM\b/i)
    for (const tache of ['anonymize_old_devis_monthly', 'anonymize_old_factures_monthly']) expect(migration, tache).toContain(`'${tache}'`)
    const purge = politique.split('\n').find((l) => l.startsWith('| Factures / Devis'))?.split('|')[5] ?? ''
    expect(purge).not.toMatch(/Archivage séparé puis suppression à expiration/)
    expect(purge).toContain('Aucune suppression à expiration aujourd\'hui : la migration 083 anonymise, au bout de 11 ans, le client des devis et des factures en base')
    expect(purge).toContain('`anonymize_old_devis_monthly` et `anonymize_old_factures_monthly`')
    expect(purge).toContain('l\'identité de l\'émetteur, les documents de `user_storage` et les autres pièces comptables restent tels quels')
  })

  // Relecture adverse du 28/11/2026 (reprise) : la politique (« Comptes supprimés ») et MOBILE_GUIDE.md ne sont tenus de
  // nommer l'identité de l'émetteur gardée que par la page publique, que ce test lit.
  it('identité de l’émetteur gardée (cas B) : nommée comme sur la page publique, dans la politique et dans MOBILE_GUIDE.md', () => {
    const page = lire('components/legal/SuppressionCompte.tsx')
    expect(page).toContain('le nom, l’adresse et les identifiants légaux de l’émetteur, qui figurent sur ces documents')
    const comptesSupprimes = politique.split('\n').find((l) => l.startsWith('| Comptes supprimés')) ?? ''
    expect(comptesSupprimes).toContain('l\'identité de l\'émetteur dans sa fiche (nom, adresse, identifiants légaux')
    expect(guide.replace(/\s+/g, ' ')).toContain('réduit à l\'identité de l\'émetteur (nom, adresse, identifiants légaux)')
  })

  it('sauvegardes : celles de l’offre FREE (aucune sauvegarde quotidienne), pas les 7 jours de l’offre Pro', () => {
    const section = politique.slice(politique.indexOf('### 4.1'), politique.indexOf('### 4.2'))
    expect(section).toContain('offre FREE')
    expect(section).not.toMatch(/rétention de 7 jours \(plan Pro\)/)
    expect(politique).not.toMatch(/backups peuvent contenir ses données pendant un délai maximal de 7 jours/)
  })

  // Constat du dernier contrôle final : plusieurs commentaires du code donnaient la date du code (27/11, 28/11/2026)
  // pour celle de sa mise en production, que seule la fusion fixera.
  it('aucune date de correctif présentée comme celle de la mise en production (documents et code)', () => {
    for (const chemin of ['docs/data-retention-policy.md', 'MOBILE_GUIDE.md']) {
      expect(lire(chemin), chemin).not.toMatch(/correctif du 2[78]\/11\/2026|(depuis|avant|jusqu.au) le 2[78]\/11\/2026/)
    }
    // Commentaires du code de la suppression du compte : ni la date du code (26 au 28/11/2026), ni « correctif du … ».
    for (const chemin of [
      'lib/storage/images-artisan.ts', 'lib/suppression-compte-fichiers.ts', 'components/legal/SuppressionCompte.tsx',
      'lib/suppression-compte.ts', 'components/legal/MesDonneesRgpd.tsx',
    ]) {
      expect(lire(chemin), chemin).not.toMatch(/correctif du 2[6-8]\/11\/2026|(depuis|avant|jusqu.au) le 2[6-8]\/11\/2026|à tous ces comptes le 2[6-8]\/11\/2026/)
    }
  })

  // Relevé de la production du 28/11/2026 : pg_cron 1.6.4, quatre tâches actives, aucune ne purge audit_logs.
  it('section 3.1 : les tâches pg_cron réellement présentes en production, la purge du journal de sécurité à appliquer, l’anonymisation des réservations absente', () => {
    const section = politique.slice(politique.indexOf('### 3.1'), politique.indexOf('### 3.2'))
    for (const tache of ['analytics_events_cleanup', 'anonymize_old_devis_monthly', 'anonymize_old_factures_monthly', 'cleanup-idempotency']) {
      expect(section, tache).toContain(`\`${tache}\``)
    }
    // Plus aucune tâche donnée pour active alors qu'elle n'existe pas.
    expect(section).not.toMatch(/'cleanup-audit-logs'|'cleanup-analytics'|SELECT cron\.schedule/)
    expect(section).toContain('`supabase/migrations/20261128_audit_logs_cleanup.sql`')
    expect(section).toContain('avant le 19/03/2027')
    expect(section).toMatch(/`anonymize-old-bookings`[\s\S]*aucune tâche en production[\s\S]*Décision de Frédéric/)
    expect(politique.split('\n').find((l) => l.startsWith('| Audit logs'))).toContain('à appliquer en production')
    expect(politique.slice(politique.indexOf('### 3.3'), politique.indexOf('### 3.4'))).toContain('**Prévue, non planifiée**')
  })

  it('registre RGPD : la purge du journal de sécurité n’est plus dite active (migration 042), mais à appliquer (migration 20261128)', () => {
    const ligne = registre.split('\n').find((l) => l.startsWith('| Durée de conservation | 1 an'))
    expect(ligne).toBeDefined()
    expect(ligne).not.toMatch(/cleanup auto via cron `audit_logs_cleanup` migration 042/)
    expect(ligne).toContain('`20261128_audit_logs_cleanup.sql`, à appliquer en production')
  })

  it('l’action d’appliquer la migration 20261128 figure dans MOBILE_GUIDE.md et dans la liste des actions de sentry-alerts.md', () => {
    const actions = procedure.slice(procedure.indexOf('## Action pour FR-V3'))
    for (const [nom, texte] of [['MOBILE_GUIDE.md', guide], ['sentry-alerts.md', actions]] as const) {
      expect(texte, nom).toContain('`supabase/migrations/20261128_audit_logs_cleanup.sql`')
      expect(texte, nom).toContain('au plus tard avant le 19/03/2027')
    }
  })

  // Constat du dernier contrôle final, levé par le relevé du 28/11/2026 : auth.audit_log_entries était vide.
  it('journal d’authentification de Supabase : vide le 28/11/2026, et la page à revoir si son écriture en base était activée', () => {
    const section = politique.slice(politique.indexOf('### 4.4'), politique.indexOf('## 5.')).replace(/\s+/g, ' ')
    expect(section).toContain('`auth.audit_log_entries`')
    expect(section).toContain('Le 28/11/2026, cette table était vide')
    expect(section).toContain('il faudrait revoir la page publique de suppression du compte')
  })

  it('section 3.2 : les refus de la base nommés comme sur la page, la suppression non confirmée, la fin confiée à after()', () => {
    const section = politique.slice(politique.indexOf('### 3.2'), politique.indexOf('### 3.3')).replace(/\s+/g, ' ')
    for (const cle of ['booking_reviews.client_id', 'rapports_btp.owner_id', 'rapports_btp.chantier_id', 'conversation_messages.sender_id']) {
      expect(section, cle).toContain(`\`${cle}\``)
    }
    expect(section).toContain('`suppression_non_confirmee`')
    expect(section).toContain('`after()`')
  })
})
