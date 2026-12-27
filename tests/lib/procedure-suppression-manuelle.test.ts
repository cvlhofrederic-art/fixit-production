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
// Relevé de la production du 28/11/2026 (suite) et contrôle final de la quatrième passe :
// - profiles_artisan.user_id en cascade, aucune clé sur profiles_client.id, aucune vers pt_fiscal_series, clés des
//   chantiers ; fermeture des cascades (115 tables, 104 après la migration 20261128b) et clés bloquantes, retrouvées
//   depuis les clés relevées ; migration 20261128b, son ordre d'application (après le déploiement de la branche),
//   dans la liste d'actions et dans MOBILE_GUIDE.md ;
// - requête 3 et phase 3 de la route : le lien des crédits d'un filleul vers les parrainages de la fiche retiré avant
//   elle ; la fiche dépubliée en tête de la phase 3 ;
// - toute colonne de profiles_artisan que nomme la procédure est une colonne de la production (jamais id_document_url),
//   notes retournées ; requête 7 : chaque colonne des chantiers gardés vidée, gardée ou technique ;
// - relevé unique, troisième requête : fichiers posés à la racine des seaux de dépôt.
// Relectures adverses de la cinquième passe (28/11/2026) :
// - migration 20261128b : une fois le déploiement terminé et vérifié (la fusion ne suffit pas), le retour arrière (clé
//   remise en cascade d'abord), le contrôle du déclencheur qui dépublie la fiche ; « Delete user » laisse la fiche
//   dépubliée mais pleine ;
// - requête 3 : favoris du particulier, séries fiscales du compte, journal de l'équipe d'une société ;
// - marche à suivre : la requête de départ (compte, fiche, société depuis l'adresse du demandeur) ; un refus de
//   « Delete user » se lit par la requête 6 ;
// - alerte 8 : la fiche d'une suppression non confirmée, dépubliée dès la demande ;
// - décisions de Frédéric, textes rendus vrais sans les trancher : cas B (avec son comptable) et journal anti-fraude du
//   parrainage, chacun dans les deux listes d'actions.
// Cinquième passe, décisions de Frédéric du 28/11/2026 :
// - journal anti-fraude du parrainage, effacer : la requête 3 et la phase 3 de la route vident ce que le code note de
//   l'inscription d'un filleul (lu dans le clic, l'inscription et le webhook Stripe), effacent son journal et retirent
//   sa fiche du crédit du parrain, avant elle ; nouvelles formes d'écriture lues des deux côtés (aucune ligne ignorée) ;
// - avis laissés, rapports et messages : migration 20261128c dans les deux listes d'actions, avec son contrôle et la
//   limite de la note des fiches ; 25 clés retiennent encore le compte après les deux migrations ; requêtes 3 bis et 5
//   alignées ; chantiers gardés au cas B parmi les points à valider avec le comptable.
// Constat du 19/12/2026 : la section « Dossiers du compte » nomme chaque seau que la route efface (dossiersDuCompte),
// documents des salariés et justificatifs des contas compris, avec « pas un salarié » pour ceux qu'elle n'efface jamais
// avec le compte d'un salarié.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  BLOQUANTES_APRES_MIGRATIONS_B_C, CLES_APRES_MIGRATION_20261128B, CLES_APRES_MIGRATIONS_20261128B_C, CLES_PRODUCTION_28_11_2026,
  COLONNES_CHANTIERS_BTP_PRODUCTION, FERMETURE_CASCADES_28_11_2026, NOMBRE_CLES_COMPTE_28_11_2026, clesBloquantes,
  fermetureCascade, nomCle, retient,
} from '../helpers/cles-suppression-compte'
import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from '../helpers/colonnes-profiles-artisan'
import { DOSSIERS_RACINE, SEAUX_DEPOT, estRacineSyndic } from '@/lib/storage/dossiers-depot'
import { LISTES_PAR_AGENT } from '@/lib/btp/agents/contexte'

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

/**
 * Écritures de la requête 3, une par ligne, sous une forme commune avec la phase 3 de la route (ecrituresPhase3) :
 * « effacer table.colonne = valeur », « détacher table.colonne = valeur » (la colonne remise à null est celle du filtre),
 * « vider table(colonnes) où colonne = valeur » et, pour les lignes qui désignent une ligne liée (un parrainage de la
 * fiche) : « détacher table.colonne ∈ tableLiee.colonneLiee = valeur », « effacer table.colonne ∈ … » et « modifier
 * table.colonneModifiee où colonne ∈ … ». Une ligne d'une autre forme fait échouer le test : rien n'est ignoré.
 */
function ecrituresRequete3(lignes: string): string[] {
  const valeur = `'(<compte>|<fiche>)'`
  const lien = `in \\(select id from public\\.([a-z_]+) where ([a-z_]+) = ${valeur}\\)`
  const formes: ReadonlyArray<[RegExp, (m: RegExpExecArray) => string]> = [
    [new RegExp(`^delete from public\\.([a-z_]+) where ([a-z_]+) = ${valeur};$`), (m) => `effacer ${m[1]}.${m[2]} = ${m[3]}`],
    [new RegExp(`^delete from public\\.([a-z_]+) where ([a-z_]+) ${lien};$`), (m) => `effacer ${m[1]}.${m[2]} ∈ ${m[3]}.${m[4]} = ${m[5]}`],
    [new RegExp(`^update public\\.([a-z_]+) set ([a-z_]+) = null where \\2 = ${valeur};$`), (m) => `détacher ${m[1]}.${m[2]} = ${m[3]}`],
    [new RegExp(`^update public\\.([a-z_]+) set ([a-z_]+) = null where \\2 ${lien};$`), (m) => `détacher ${m[1]}.${m[2]} ∈ ${m[3]}.${m[4]} = ${m[5]}`],
    [new RegExp(`^update public\\.([a-z_]+) set ((?:[a-z_]+ = null, )*[a-z_]+ = null) where ([a-z_]+) = ${valeur};$`),
      (m) => `vider ${m[1]}(${[...m[2].matchAll(/([a-z_]+) = null/g)].map((c) => c[1]).join(', ')}) où ${m[3]} = ${m[4]}`],
    [new RegExp(`^update public\\.([a-z_]+) set ([a-z_]+) = '[^']*' where ([a-z_]+) ${lien};$`),
      (m) => `modifier ${m[1]}.${m[2]} où ${m[3]} ∈ ${m[4]}.${m[5]} = ${m[6]}`],
  ]
  return lignes.split('\n').map((l) => l.replace(/\s*--.*$/, '').trim()).filter(Boolean).map((ligne) => {
    for (const [motif, forme] of formes) {
      const m = motif.exec(ligne)
      if (m) return forme(m)
    }
    throw new Error(`Écriture de la requête 3 de forme inconnue : ${ligne}`)
  })
}

/** Colonnes d'une constante de la route (`const NOM = [...] as const`). */
const constanteDeLaRoute = (nom: string): string[] =>
  [...(new RegExp(`const ${nom} = \\[([\\s\\S]*?)\\] as const`).exec(route)?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map(([, c]) => c)

/** Écritures de la phase 3 de la route, dans son ordre, sous la forme d'ecrituresRequete3 (tables des syndics exceptées). */
function ecrituresPhase3(): string[] {
  const phase3 = route.slice(route.indexOf('// ── Phase 3'), route.indexOf('// ── Phase 4'))
  const valeur = (v: string) => (v === 'userId' ? '<compte>' : '<fiche>')
  const appel = new RegExp([
    `safe(Delete|Detacher)\\('([a-z_]+)', '([a-z_]+)', (userId|artisanId)(?:, tableOuColonneAbsente)?\\)`,
    `safe(DetacherParLien|EffacerParLien)\\('([a-z_]+)', '([a-z_]+)', '([a-z_]+)', '([a-z_]+)', (userId|artisanId)\\)`,
    `safeViderColonnes\\('([a-z_]+)', '([a-z_]+)', (userId|artisanId), ([A-Z_]+)\\)`,
    `safeModifierParLien\\('([a-z_]+)', '([a-z_]+)', '([a-z_]+)', '([a-z_]+)', (userId|artisanId), \\{ ([a-z_]+): [A-Z_]+ \\}\\)`,
  ].join('|'), 'g')
  return [...phase3.matchAll(appel)].flatMap((m) => {
    if (m[1]) return m[2].startsWith('syndic_') ? [] : [`${m[1] === 'Delete' ? 'effacer' : 'détacher'} ${m[2]}.${m[3]} = ${valeur(m[4])}`]
    if (m[5]) return [`${m[5] === 'DetacherParLien' ? 'détacher' : 'effacer'} ${m[6]}.${m[7]} ∈ ${m[8]}.${m[9]} = ${valeur(m[10])}`]
    if (m[11]) return [`vider ${m[11]}(${constanteDeLaRoute(m[14]).join(', ')}) où ${m[12]} = ${valeur(m[13])}`]
    return [`modifier ${m[15]}.${m[20]} où ${m[16]} ∈ ${m[17]}.${m[18]} = ${valeur(m[19])}`]
  })
}

/**
 * Colonnes de public.profiles_artisan que nomment les requêtes de la procédure : par l'alias de la table
 * (« public.profiles_artisan f » puis « f.colonne »), dans ses écritures (set, where) et dans la vérification d'un
 * fichier (concat_ws sans alias).
 */
function colonnesDeLaFicheNommees(): Set<string> {
  const noms = new Set<string>()
  const instructions = [...procedure.matchAll(/```sql\n([\s\S]*?)```/g)].flatMap(([, sql]) => sql.split(';'))
  for (const instruction of instructions) {
    for (const [, alias] of instruction.matchAll(/public\.profiles_artisan (?!where\b|set\b)([a-z])\b/g)) {
      for (const [, colonne] of instruction.matchAll(new RegExp(`\\b${alias}\\.([a-z_]+)`, 'g'))) noms.add(colonne)
    }
    const ecriture = /update public\.profiles_artisan set ([\s\S]*?)\swhere ([a-z_]+)/.exec(instruction)
    if (ecriture) {
      for (const [, colonne] of ecriture[1].matchAll(/([a-z_]+) = /g)) noms.add(colonne)
      noms.add(ecriture[2])
    }
    const effacement = /delete from public\.profiles_artisan where ([a-z_]+)/.exec(instruction)
    if (effacement) noms.add(effacement[1])
    for (const [, liste] of instruction.matchAll(/from public\.profiles_artisan\s+where concat_ws\(' ', ([a-z_, ]+)\)/g)) {
      for (const colonne of liste.split(',')) noms.add(colonne.trim())
    }
  }
  return noms
}

describe('procédure du support : données et compte', () => {
  it('requête 3 : les écritures de la phase 3 de la route, mêmes colonnes, même ordre (syndics exceptés), détachement des filleuls et des crédits de leurs parrainages compris', () => {
    const attendues = ecrituresPhase3()
    expect(attendues.length).toBeGreaterThanOrEqual(26)
    expect(attendues).toContain('détacher profiles_artisan.referral_parrain_id = <fiche>')
    // Relevé du 28/11/2026 : credits_log.referral_id (sans action) retiendrait les parrainages, que la fiche efface en
    // cascade ; le lien est retiré avant la fiche.
    const fiche = attendues.indexOf('effacer profiles_artisan.id = <fiche>')
    const credits = attendues.indexOf('détacher credits_log.referral_id ∈ referrals.parrain_id = <fiche>')
    expect(credits).toBeGreaterThan(-1)
    expect(credits).toBeLessThan(fiche)
    // Décision de Frédéric du 28/11/2026 : le parrainage par lequel la fiche s'est inscrite (referrals.filleul_id, en set
    // null) est effacé de ce qui la concerne AVANT elle : ensuite, plus rien ne le relierait à elle.
    for (const ecriture of [
      'effacer referral_risk_log.referral_id ∈ referrals.filleul_id = <fiche>',
      `vider referrals(${constanteDeLaRoute('TRACES_FILLEUL_PARRAINAGE').join(', ')}) où filleul_id = <fiche>`,
      'modifier credits_log.description où referral_id ∈ referrals.filleul_id = <fiche>',
    ]) {
      const rang = attendues.indexOf(ecriture)
      expect(rang, ecriture).toBeGreaterThan(-1)
      expect(rang, ecriture).toBeLessThan(fiche)
    }
    expect(ecrituresRequete3(blocSql('Requête 3 —'))).toEqual(attendues)
    // Même description dans la route et dans la requête 3.
    const description = /const DESCRIPTION_CREDIT_PARRAIN = '([^']*)'/.exec(route)?.[1]
    expect(description).toBe('Parrainage validé')
    expect(blocSql('Requête 3 —')).toContain(`update public.credits_log set description = '${description}' where referral_id in`)
    // La fiche n'est effacée que si ce parrainage a pu l'être (sinon le support la retrouve par elle).
    expect(route).toContain("if (parrainageEfface) await safeDelete('profiles_artisan', 'id', artisanId)")
  })

  // Point 6 de la quatrième passe : une fois la migration 20261128b appliquée, la fiche reste après la suppression du
  // compte ; la route la dépublie en tête de la phase 3, avant toute autre écriture (la requête 3, elle, l'efface).
  it('phase 3 de la route : la fiche dépubliée (active à false) en tête, avant toute autre écriture', () => {
    const phase3 = route.slice(route.indexOf('// ── Phase 3'), route.indexOf('// ── Phase 4'))
    const depublication = phase3.indexOf('if (artisanId) await depublierFiche(artisanId)')
    expect(depublication).toBeGreaterThan(-1)
    expect(depublication).toBeLessThan(phase3.indexOf('await safe'))
    expect(route).toMatch(/const depublierFiche = async \(ficheId: string\) => \{\s*try \{\s*const \{ error \} = await supabaseAdmin\.from\('profiles_artisan'\)\.update\(\{ active: false \}\)\.eq\('id', ficheId\)/)
  })

  // Relecture adverse de la cinquième passe : favoris (client_favorites, client_id = le compte), séries fiscales que crée
  // /api/portugal-fiscal/series (artisan_id = le compte) et journal de l'équipe d'une société (pro_team_audit_log,
  // company_id = le compte) n'étaient effacés ni par la route ni par la requête 3.
  it('requête 3 et phase 3 : favoris du particulier, séries fiscales du compte (gardées au cas B), journal de l’équipe d’une société', () => {
    const ecritures = ecrituresRequete3(blocSql('Requête 3 —'))
    for (const ecriture of [
      'effacer client_favorites.client_id = <compte>', 'effacer pt_fiscal_series.artisan_id = <compte>',
      'effacer pt_fiscal_series.artisan_id = <fiche>', 'effacer pro_team_audit_log.company_id = <compte>',
    ]) {
      expect(ecritures, ecriture).toContain(ecriture)
    }
    expect(blocSql('Requête 3 —')).toContain("delete from public.pt_fiscal_series where artisan_id = '<compte>'; -- sauf cas B")
    // Les valeurs qu'écrit le code : le compte.
    expect(lire('app/api/favorites/route.ts')).toMatch(/\.upsert\(\{ client_id: user\.id, artisan_id:/)
    expect(lire('app/api/portugal-fiscal/series/route.ts')).toMatch(/\.insert\(\{\s*artisan_id: user\.id,/)
    expect(lire('app/api/pro/team/route.ts')).toMatch(/from\('pro_team_audit_log'\)\.insert\(\{\s*company_id:/)
  })

  // 26/12/2026 : la fiche d'un lot est au syndic et reste ; l'accès du résident est refermé, en ligne comme à la main.
  it('requête 3 ter : l’accès d’un copropriétaire ou d’un locataire refermé par son adresse, comme dans la phase 3 de la route', () => {
    expect(route).toContain('await fermerAccesDuCompteSupprime(supabaseAdmin, role, user.email)')
    const sql = blocSql('Requête 3 ter —')
    expect(sql).toContain("set acces_portail = false where lower(trim(email_proprietaire)) = lower('<adresse>');")
    expect(sql).toContain("set acces_portail_locataire = false where lower(trim(email_locataire)) = lower('<adresse>');")
    expect(passage('- `tables` : tables restées en échec', '- `fichiersRestants`')).toContain('`syndic_coproprios.acces_portail`')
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
    expect(ecritures.length).toBeGreaterThanOrEqual(23)
    const cibleDe = (valeur: string) => (valeur === '<compte>' ? 'auth.users' : 'profiles_artisan')
    for (const ecriture of ecritures) {
      const lien = /^détacher ([a-z_]+)\.([a-z_]+) ∈ ([a-z_]+)\.([a-z_]+) = (<compte>|<fiche>)$/.exec(ecriture)
      if (lien) {
        // La colonne détachée désigne la table liée, qui désigne la fiche (ou le compte) en cascade.
        const [, table, colonne, tableLiee, colonneLiee, valeur] = lien
        expect(CLES_PRODUCTION_28_11_2026, ecriture).toContainEqual(expect.objectContaining({ table, colonne, cible: tableLiee, action: 'aucune action' }))
        expect(CLES_PRODUCTION_28_11_2026, ecriture).toContainEqual(expect.objectContaining({ table: tableLiee, colonne: colonneLiee, cible: cibleDe(valeur), action: 'cascade' }))
        continue
      }
      // Le parrainage par lequel la fiche s'est inscrite : la table liée la désigne en set null (effacer la fiche l'en
      // détacherait sans rien effacer) ; la ligne écrite désigne la table liée.
      const parLien = /^(?:effacer ([a-z_]+)\.([a-z_]+)|modifier ([a-z_]+)\.[a-z_]+ où ([a-z_]+)) ∈ ([a-z_]+)\.([a-z_]+) = (<compte>|<fiche>)$/.exec(ecriture)
      if (parLien) {
        const [, table1, colonne1, table2, colonne2, tableLiee, colonneLiee, valeur] = parLien
        expect(CLES_PRODUCTION_28_11_2026, ecriture).toContainEqual(expect.objectContaining({ table: table1 ?? table2, colonne: colonne1 ?? colonne2, cible: tableLiee }))
        expect(CLES_PRODUCTION_28_11_2026, ecriture).toContainEqual(expect.objectContaining({ table: tableLiee, colonne: colonneLiee, cible: cibleDe(valeur), action: 'set null' }))
        continue
      }
      const vider = /^vider ([a-z_]+)\([a-z_, ]+\) où ([a-z_]+) = (<compte>|<fiche>)$/.exec(ecriture)
      if (vider) {
        const [, table, colonne, valeur] = vider
        expect(CLES_PRODUCTION_28_11_2026, ecriture).toContainEqual(expect.objectContaining({ table, colonne, cible: cibleDe(valeur), action: 'set null' }))
        continue
      }
      const [, table, colonne, valeur] = /^(?:effacer|détacher) ([a-z_]+)\.([a-z_]+) = (<compte>|<fiche>)$/.exec(ecriture) ?? []
      expect(table, ecriture).toBeDefined()
      const cles = CLES_PRODUCTION_28_11_2026.filter((c) => c.table === table && c.colonne === colonne && ['auth.users', 'profiles_artisan'].includes(c.cible))
      for (const cle of cles) expect(cle.cible, ecriture).toBe(cibleDe(valeur))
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

  // Relecture adverse de la cinquième passe : la fiche d'une suppression non confirmée restait publique, et l'e-mail ne le
  // disait pas. L'alerte 8 cite les deux lignes que le module écrit.
  it('alerte 8 : la fiche d’une suppression non confirmée, dépubliée dès la demande, et les deux lignes de l’e-mail qui le disent', async () => {
    const { messageSignalement } = await import('@/lib/suppression-compte-signalement')
    const alerte8 = passage('### 8.', '### Suppression faite à la main')
    const base = { compte: 'c', fiche: 'f', tables: [], supprimeLe: new Date('2026-11-28T00:00:00Z'), suppressionNonConfirmee: true }
    for (const [ficheDepubliee, debut, ligne] of [
      [true, 'Fiche dépubliée dès la demande', 'Fiche dépubliée dès la demande (active à false) :'],
      [false, 'Fiche encore publique', 'Fiche encore publique :'],
    ] as const) {
      expect(messageSignalement({ ...base, ficheDepubliee }).texte, debut).toContain(ligne)
      expect(alerte8, debut).toContain(`« ${debut} »`)
    }
    expect(alerte8).toContain('la route dépublie la fiche (`active` à false) dès la demande, avant l\'e-mail')
    expect(alerte8).toContain('déclencheur `ab_depublier_fiche_sans_compte`')
    expect(route).toContain('const ficheDepubliee = artisanId ? await depublierFiche(artisanId) : undefined')
  })

  // Constat du 19/12/2026 : la section disait suivre les règles de dossiersDuCompte sans les seaux documents-salaries ni
  // contas-btp, que la requête 1 oubliait aussi (procedure-suppression-manuelle.execution.test.ts).
  it('dossiers du compte : la section nomme chaque seau que la route efface (dossiersDuCompte), « pas un salarié » pour ceux qu’elle n’efface jamais avec un salarié', async () => {
    const { dossiersDuCompte } = await import('@/lib/suppression-compte-fichiers')
    const section = passage('**Dossiers du compte**', '**Marche à suivre**')
    const seauxDe = (sousCompteSociete: boolean) => new Set(dossiersDuCompte({
      userId: '0a000000-0000-4000-8000-000000000001', ficheId: '0a000000-0000-4000-8000-0000000000f1', sousCompteSociete,
    }).map((d) => d.seau))
    const duSalarie = seauxDe(true)
    const puces = section.split(' - ')
    for (const seau of seauxDe(false)) {
      expect(section, seau).toContain(`\`${seau}`)
      if (!duSalarie.has(seau)) expect(puces.find((p) => p.includes(`\`${seau}/`)), seau).toContain('(pas un salarié)')
    }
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

  // Relevé de la production du 28/11/2026 (suite) : profiles_artisan.user_id est en cascade (la seule clé de la fiche vers
  // le compte), et aucune clé ne porte sur profiles_client.id. « Delete user » d'abord est refusé dès que la fiche a une
  // réservation ; une fois la migration 20261128b appliquée, il laisserait la fiche, user_id vide
  // (procedure-suppression-manuelle.execution.test.ts) : la requête 3 passe avant.
  it('cas A : la requête 3 avant « Delete user » ; le relevé donne la clé de la fiche (en cascade, puis set null) et aucune sur profiles_client.id', () => {
    const casA = casAProcedure()
    const requete3 = casA.indexOf('1. requête 3 (écriture)')
    expect(requete3).toBeGreaterThan(-1)
    expect(requete3).toBeLessThan(casA.indexOf('Delete user'))
    expect(casA.indexOf('2. supprimer le compte')).toBeGreaterThan(requete3)
    expect(casA).toContain('« Delete user » laisserait la fiche, `user_id` vide, dépubliée par la base mais avec ses données et ce qui la désigne')
    expect(procedure).not.toMatch(/toujours\s+publique/)
    expect(casA).toContain('`20261128b_profiles_artisan_user_id_set_null.sql`')
    // Le relevé, recopié dans la procédure : plus aucune clé « absente du relevé », ni « à relever ».
    const releve = releveProcedure()
    expect(procedure).not.toMatch(/absentes? du relevé du 28\/11\/2026|à relever en production par la requête 4 bis/)
    expect(CLES_PRODUCTION_28_11_2026.filter((c) => c.table === 'profiles_artisan' && c.cible === 'auth.users'))
      .toEqual([{ table: 'profiles_artisan', colonne: 'user_id', cible: 'auth.users', action: 'cascade', nonNulle: false }])
    expect(CLES_PRODUCTION_28_11_2026.filter((c) => c.table === 'profiles_client' && c.cible === 'auth.users').map(nomCle)).toEqual(['profiles_client.user_id'])
    expect(releve).toContain('`profiles_artisan.user_id`, la seule clé de la fiche vers le compte, en cascade (colonne nullable) jusqu\'à la migration `20261128b_profiles_artisan_user_id_set_null.sql`, qui la passe en `set null`')
    expect(releve).toContain('aucune clé sur `profiles_client.id`')
    expect(releve).toContain('Aucune clé ne désigne `pt_fiscal_series`')
    expect(releve).toContain('D\'où, au cas A, la requête 3 avant « Delete user »')
    // La migration 052 déclare bien la clé de la fiche en cascade, comme la production.
    expect(lire('supabase/migrations/052_baseline_missing_tables.sql')).toMatch(/user_id\s+UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/)
  })

  // Relevé du 28/11/2026 : fermeture des cascades depuis auth.users (115 tables, 104 après la migration 20261128b) et
  // clés bloquantes. Le relevé ne nomme qu'une partie des 82 clés en cascade vers le compte : les clés nommées suffisent à
  // retrouver chaque liste, sauf la chaîne des signalements de syndic, dont la clé de syndic_cabinets vers le compte n'est
  // pas nommée.
  it('fermeture des cascades : les clés bloquantes avant et après la migration 20261128b sont celles que donnent les clés relevées', () => {
    const { tablesEffaceesEnCascade, bloquantesApres, bloquantesAvantSeulement } = FERMETURE_CASCADES_28_11_2026
    expect(bloquantesApres).toHaveLength(29)
    expect(bloquantesAvantSeulement).toHaveLength(9)
    expect(tablesEffaceesEnCascade).toEqual({ avant: 115, apres: 104, apresMigrationC: 106 })
    const bloquantes = (cles: typeof CLES_PRODUCTION_28_11_2026) => clesBloquantes(cles).map(nomCle).sort((a, b) => a.localeCompare(b))
    const tri = (liste: readonly { table: string; colonne: string }[]) => liste.map(nomCle).sort((a, b) => a.localeCompare(b))
    // Avant la migration 20261128c, la même règle que « sans action ou en restrict, vers une table effacée en cascade ».
    for (const cles of [CLES_PRODUCTION_28_11_2026, CLES_APRES_MIGRATION_20261128B]) {
      const effacees = fermetureCascade(cles, 'auth.users')
      expect(bloquantes(cles)).toEqual(cles.filter((c) => retient(c) && effacees.has(c.cible)).map(nomCle).sort((a, b) => a.localeCompare(b)))
    }
    // Migration 20261128c : avis laissés, rapports et messages ne retiennent plus le compte (25 clés) ; les avis et les
    // rapports partent en cascade avec lui (106 tables).
    expect(BLOQUANTES_APRES_MIGRATIONS_B_C).toHaveLength(25)
    expect(bloquantes(CLES_APRES_MIGRATIONS_20261128B_C)).toEqual(tri(BLOQUANTES_APRES_MIGRATIONS_B_C).filter((nom) => nom !== 'syndic_missions.signalement_id'))
    const ajoutees = [...fermetureCascade(CLES_APRES_MIGRATIONS_20261128B_C, 'auth.users')]
      .filter((t) => !fermetureCascade(CLES_APRES_MIGRATION_20261128B, 'auth.users').has(t)).sort((a, b) => a.localeCompare(b))
    expect(ajoutees).toEqual(['booking_reviews', 'rapports_btp'])
    expect(tablesEffaceesEnCascade.apresMigrationC).toBe(tablesEffaceesEnCascade.apres + ajoutees.length)
    const syndic = ['syndic_missions.signalement_id']
    expect(bloquantes(CLES_APRES_MIGRATION_20261128B)).toEqual(tri(bloquantesApres).filter((nom) => !syndic.includes(nom)))
    expect(bloquantes(CLES_PRODUCTION_28_11_2026)).toEqual([...tri(bloquantesApres), ...tri(bloquantesAvantSeulement)]
      .filter((nom) => !syndic.includes(nom)).sort((a, b) => a.localeCompare(b)))
    // Les tables que la migration retire de la cascade : la fiche et ce qu'elle emporte (au moins celles-ci, des 11).
    const avant = fermetureCascade(CLES_PRODUCTION_28_11_2026, 'auth.users')
    const apres = fermetureCascade(CLES_APRES_MIGRATION_20261128B, 'auth.users')
    const retirees = [...avant].filter((t) => !apres.has(t)).sort((a, b) => a.localeCompare(b))
    expect(retirees).toEqual([
      'availability', 'credits_log', 'marches_candidatures', 'photos', 'profiles_artisan', 'referral_risk_log', 'referrals', 'service_etapes', 'services',
    ].sort((a, b) => a.localeCompare(b)))
    expect(retirees.length).toBeLessThanOrEqual(tablesEffaceesEnCascade.avant - tablesEffaceesEnCascade.apres)
    // La procédure en recopie les nombres et chaque clé bloquante (relevé, sous la requête 4 bis).
    const releve = releveProcedure()
    expect(releve).toContain('efface en cascade 115 tables, et 104 une fois la migration 20261128b appliquée')
    expect(releve).toContain('106 après la migration 20261128c')
    expect(releve).toContain('(29 clés)')
    expect(releve).toContain('après la migration 20261128c, 25')
    const cites = new Set(nomsCites(releve))
    for (const nom of [...tri(bloquantesApres), ...tri(bloquantesAvantSeulement)]) expect([...cites], nom).toContain(nom)
  })

  // Constat 1 du contrôle final de la quatrième passe : les requêtes 1 et 2 et la vérification d'un fichier lisaient
  // profiles_artisan.id_document_url, absente de la production (PostgreSQL refuse toute la requête).
  it('colonnes de la fiche nommées par la procédure : toutes dans le schéma de la production (jamais id_document_url)', () => {
    const noms = colonnesDeLaFicheNommees()
    // L'extraction trouve bien les colonnes des requêtes 1, 2, 3, 7 et de la vérification.
    for (const colonne of ['id', 'user_id', 'referral_parrain_id', 'active', 'logo_url', 'profile_photo_url', 'kbis_url', 'insurance_url', 'id_document_verso_url']) {
      expect([...noms], colonne).toContain(colonne)
    }
    expect(noms.size).toBeGreaterThan(60)
    expect([...noms].filter((c) => !COLONNES_PROFILES_ARTISAN_PRODUCTION.includes(c))).toEqual([])
    // Les notes retournées : id_document_url et portfolio_photos, à n'ajouter que si elles existent.
    for (const titre of ['**Vérification d\'un fichier à vérifier**', 'Requête 1 —', 'Requête 2 —']) {
      const apres = procedure.slice(procedure.indexOf(titre))
      const note = apres.slice(apres.indexOf('```', apres.indexOf('```sql') + 6) + 3, apres.indexOf('```', apres.indexOf('```sql') + 6) + 400).replace(/\s+/g, ' ')
      expect(note, titre).toMatch(/Ajouter `id_document_url` et `portfolio_photos::text` .*si ces colonnes existent : des migrations, elles sont absentes de la production/)
    }
  })

  // Point 1 de la quatrième passe, puis relectures adverses de la cinquième : la migration 20261128b s'applique une fois
  // le déploiement de la branche terminé et vérifié (la fusion ne suffit pas : la route de main répond jusqu'à la fin du
  // déploiement), jamais avant ; avant tout retour arrière, la clé est remise en cascade ; elle figure dans la liste
  // d'actions et dans MOBILE_GUIDE.md, avec ses contrôles (clé et déclencheur).
  it('migration 20261128b : son ordre d’application, son retour arrière et ses contrôles, dans la liste d’actions de la procédure et dans MOBILE_GUIDE.md', () => {
    const actions = procedure.slice(procedure.indexOf('## Action pour FR-V3')).replace(/\s+/g, ' ')
    const guideAplati = guide.replace(/\s+/g, ' ').replace(/\*\*/g, '')
    for (const [nom, texte] of [['sentry-alerts.md', actions], ['MOBILE_GUIDE.md', guideAplati]] as const) {
      expect(texte, nom).toContain('`supabase/migrations/20261128b_profiles_artisan_user_id_set_null.sql`')
      expect(texte, nom).toContain('Une fois le déploiement de la branche feat/stores-android-v1 terminé et vérifié, jamais avant')
      expect(texte, nom).toMatch(/GitHub → Actions → (« )?Deploy to Cloudflare Workers( »)?, le run du commit de fusion est vert/)
      expect(texte, nom).toContain('jamais « Delete user » avant la requête 3')
      expect(texte, nom).toContain('jamais de retour du site à une version antérieure à cette branche')
      expect(texte, nom).toContain('`alter table public.profiles_artisan drop constraint <nom>, add constraint <nom> foreign key (user_id) references auth.users (id) on delete cascade;`')
      expect(texte, nom).toContain("`select tgname from pg_trigger where tgrelid = 'public.profiles_artisan'::regclass and tgname = 'ab_depublier_fiche_sans_compte';` rend une ligne")
      expect(texte, nom).not.toMatch(/jamais avant sa fusion|toujours publique/)
    }
    // Le workflow de déploiement porte bien ce nom, et se lance sur main.
    expect(lire('.github/workflows/deploy-cloudflare.yml')).toMatch(/^name: Deploy to Cloudflare Workers\n\non:\n {2}push:\n {4}branches: \[main\]/)
    expect(politique.replace(/\s+/g, ' ')).toContain('une fois terminé et vérifié le déploiement de la route qui efface la fiche (étape 5), jamais avant')
    expect(actions).toContain("select conname, confdeltype, convalidated from pg_constraint where conrelid = 'public.profiles_artisan'::regclass and contype = 'f' and confrelid = 'auth.users'::regclass;")
    expect(guide).not.toMatch(/relever \(lecture seule, requête 4 de\s+docs\/conformite\/sentry-alerts\.md\) l'action de `profiles_artisan\.user_id`/)
    expect(procedure).not.toMatch(/relever \(lecture seule, requête 4 de la procédure\)\s+l'action de `profiles_artisan\.user_id`/)
  })

  // Cinquième passe (décision de Frédéric du 28/11/2026 : ouvrir la suppression en ligne aux comptes qui ont laissé un
  // avis, écrit un rapport ou envoyé un message) : la migration 20261128c, à appliquer avant de donner la page à Google
  // Play, figure dans les deux listes d'actions avec son contrôle ; la requête 3 bis ne garde ses lignes que pour
  // l'avant ; la requête 5 garde les messages d'une autre partie, sans expéditeur, comme la suppression.
  it('migration 20261128c : dans la liste d’actions de la procédure et dans MOBILE_GUIDE.md, avec son contrôle ; requêtes 3 bis et 5 alignées', () => {
    const actions = procedure.slice(procedure.indexOf('## Action pour FR-V3')).replace(/\s+/g, ' ')
    const guideAplati = guide.replace(/\s+/g, ' ').replace(/\*\*/g, '')
    for (const [nom, texte] of [['sentry-alerts.md', actions], ['MOBILE_GUIDE.md', guideAplati]] as const) {
      expect(texte, nom).toContain('`supabase/migrations/20261128c_suppression_compte_avis_rapports_messages.sql`')
      expect(texte, nom).toContain('juste après la 20261128b')
      expect(texte, nom).toContain('`conversation_messages sender_id n true false`')
      // Relectures adverses du 28/11/2026 : la note des fiches, non corrigée tant que les écritures directes de
      // booking_reviews restent ouvertes (déclencheur écarté), est dite ; les chantiers gardés au cas B figurent parmi les
      // points à valider avec le comptable.
      expect(texte, nom).toContain('écritures directes de `booking_reviews`')
      expect(texte, nom).not.toContain('retirer_avis_de_la_note O true')
      expect(texte, nom).toContain('colonnes gardées des chantiers que désignent les documents conservés')
    }
    const r3bis = blocSql('Requête 3 bis —').split('\n')
    for (const table of ['booking_reviews', 'rapports_btp', 'conversation_messages']) {
      const lignes = r3bis.filter((l) => l.includes(`public.${table} `))
      expect(lignes.length, table).toBeGreaterThan(0)
      for (const ligne of lignes) expect(ligne, table).toContain('-- avant la migration 20261128c')
    }
    const r5 = blocSql('Requête 5 —')
    expect(r5).not.toContain('delete from public.conversation_messages')
    expect(r5.indexOf("delete from public.conversations where artisan_id = '<compte>' or contact_id = '<compte>';"))
      .toBeLessThan(r5.indexOf("update public.conversation_messages set sender_id = null where sender_id = '<compte>';"))
    expect(r5).toContain("update public.conversation_messages set sender_id = null where sender_id = '<compte>';")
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
    for (const cle of [...parMigration1, ...parMigration2]) expect(CLES_PRODUCTION_28_11_2026, `${cle.table}.${cle.colonne}`).toContainEqual(expect.objectContaining(cle))
    // Lignes que désigne une table conservée (restrict ou aucune action, relevé du 28/11/2026), et celles que le cas B dit
    // garder : en plus, les séries, qu'aucune clé ne protège en production (pt_fiscal_documents.series_id n'en a pas) mais
    // qui portent la numérotation des documents conservés.
    const designees = new Set(CLES_PRODUCTION_28_11_2026.filter((c) => conservees.includes(c.table) && retient(c)).map((c) => c.cible))
    expect([...designees].sort()).toEqual(['auth.users', 'chantiers_btp', 'profiles_artisan'])
    expect(CLES_PRODUCTION_28_11_2026.filter((c) => c.cible === 'pt_fiscal_series')).toEqual([])
    designees.add('pt_fiscal_series')
    const gardees = nomsCites(/Lignes qu'une table conservée désigne, jamais effacées dans ce cas : (.*?)\. 1\./.exec(casB)?.[1] ?? '')
    for (const table of designees) expect(gardees, table).toContain(table)
    expect(casB).toContain('que `pt_fiscal_documents.series_id` désigne sans clé en production')
    expect(casB).toContain('et de `depenses_btp`, en `set null`')
    // Requête 3 du cas B : sans ses lignes « sauf cas B », elle n'efface aucune table désignée ni aucune table conservée.
    const requete3 = blocSql('Requête 3 —').split('\n')
    const marquees = requete3.filter((l) => l.includes('-- sauf cas B'))
    // Les séries, par la fiche et par le compte (qu'utilise /api/portugal-fiscal/series), et la fiche.
    expect(marquees.map((l) => /public\.([a-z_]+)/.exec(l)?.[1])).toEqual(['pt_fiscal_series', 'profiles_artisan', 'pt_fiscal_series'])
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
    expect(casB).toContain('« Profil professionnel d\'un compte dont les devis, les factures ou leur numérotation sont conservés »')
    // Les cas que la requête 0 mène au cas B sans devis ni facture, à trancher avec le comptable.
    expect(casB).toContain('y compris quand elle ne compte que la numérotation, `doc_sequences`, ou que des brouillons, `fixit_drafts_*`')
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
    const designantes = CLES_PRODUCTION_28_11_2026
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

  // Documents tenus pour une société BTP, décision de Frédéric du 19/12/2026 (effacer avec le compte de la société, au cas
  // A comme au cas B, jamais avec celui d'un salarié) : en ligne, leurs lignes partent avec le compte (owner_id en
  // cascade) ; au cas B, la requête 5 les efface, les documents des salariés avant les fiches des employés que membre_id
  // désigne sans action (ordre éprouvé en base : procedure-suppression-manuelle.execution.test.ts). La décision est
  // cochée dans la liste d'actions ; la politique et le registre RGPD (Vitfix sous-traitant, art. 30.2) les décrivent.
  it('documents tenus pour une société BTP : effacés avec elle en ligne (cascade) et au cas B (requête 5) ; décision cochée, politique et registre', () => {
    const migrations: Record<string, string> = {
      documents_salaries_btp: '20261204_documents_salaries_btp.sql', contas_btp: '20261204c_btp_contas.sql',
      contas_btp_fichiers: '20261204c_btp_contas.sql', documents_obra_btp: '20261218_documents_obra_btp.sql',
    }
    for (const [table, fichier] of Object.entries(migrations)) {
      const creation = new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table} \\(([\\s\\S]*?)\\n\\);`).exec(lire(`supabase/migrations/${fichier}`))?.[1] ?? ''
      expect(creation, table).toMatch(/\n\s*owner_id\s+UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE,/)
    }
    expect(lire('supabase/migrations/20261204_documents_salaries_btp.sql')).toMatch(/membre_id\s+UUID REFERENCES public\.membres_btp\(id\) ON DELETE NO ACTION/)
    const r5 = blocSql('Requête 5 —')
    for (const table of ['documents_salaries_btp', 'contas_btp', 'documents_obra_btp']) {
      expect(r5, table).toContain(`delete from public.${table} where owner_id = '<compte>';`)
    }
    const casB = casBProcedure()
    for (const table of [...Object.keys(migrations), 'membres_btp']) expect(casB, table).toContain(`\`${table}\``)
    expect(casB).toContain('la requête 5 efface les documents des salariés avant les fiches des employés')
    const actions = procedure.slice(procedure.indexOf('## Action pour FR-V3')).replace(/\s+/g, ' ')
    expect(actions).toContain('- [x] Documents tenus pour une société BTP, décidé le 19/12/2026 (Frédéric : effacer avec le compte de la société, au cas A comme au cas B, jamais avec celui d\'un salarié)')
    expect(actions).toContain('À confirmer avec le comptable en même temps que le cas B')
    // La question elle-même est posée dans la case ouverte du cas B, celle que l'on montrera au comptable.
    const aTrancher = /À trancher : (.*?) La page annonce l'état d'aujourd'hui/.exec(actions)?.[1] ?? ''
    expect(aTrancher).toContain('l\'effacement des notes de frais et de leurs justificatifs')
    // Une société qui a des devis ou des factures passe par le support : il lui fait tout télécharger d'abord. Les
    // relevés qui choisissent entre les cas A et B (étape 2) viennent après, son compte étant resté ouvert.
    const avant = passage('1. Vérifier que la demande vient', '2. **Avant toute suppression**')
    expect(avant).toContain('répondre de télécharger d\'abord, sur vitfix.io')
    for (const ecran of ['Équipes', 'Notes de frais', 'Chantiers']) expect(avant, ecran).toContain(`écran ${ecran}`)
    expect(avant).toContain('Attendre sa réponse, sans dépasser les 30 jours')
    expect(avant).toContain('Les relevés de l\'étape 2 viennent après')
    const ligne = politique.split('\n').find((l) => l.startsWith('| Documents tenus pour une société BTP')) ?? ''
    for (const table of Object.keys(migrations)) expect(ligne, table).toContain(`\`${table}\``)
    expect(ligne).toContain('jamais avec celui d\'un salarié (décision de Frédéric du 19/12/2026)')
    const debut = registre.indexOf('## Traitements effectués pour le compte des sociétés BTP (Vitfix sous-traitant, art. 30.2)')
    expect(debut).toBeGreaterThan(-1)
    const section = registre.slice(debut, registre.indexOf('\n## ', debut + 1))
    const fiches: ReadonlyArray<[string, string[]]> = [
      ['BTP-1', ['documents_salaries_btp']], ['BTP-2', ['contas_btp', 'contas_btp_fichiers']], ['BTP-3', ['documents_obra_btp']],
    ]
    for (const [fiche, tables] of fiches) {
      const i = section.indexOf(`### Traitement ${fiche} —`)
      expect(i, fiche).toBeGreaterThan(-1)
      const duree = section.slice(i).split('\n').find((l) => l.startsWith('| Durée de conservation')) ?? ''
      for (const table of tables) expect(duree, table).toContain(`\`${table}\``)
      expect(duree, fiche).toContain('jamais avec le compte d\'un salarié')
    }
    // Une note de frais rattachée à un chantier compte dans les dépenses que lisent des agents IA
    // (lib/btp/contas-obra.ts, lib/btp/agents/contexte.ts) : le registre nomme ces agents et leurs fournisseurs
    // (lib/ai/relais.ts).
    const notesDeFrais = section.slice(section.indexOf('### Traitement BTP-2 —'), section.indexOf('### Traitement BTP-3 —')).split('\n')
    const destinataires = notesDeFrais.find((l) => l.startsWith('| Destinataires')) ?? ''
    const agents = Object.entries(LISTES_PAR_AGENT).filter(([, listes]) => listes.includes('depenses')).map(([agent]) => agent)
    expect(agents).toEqual(['fixy', 'lea'])
    for (const nom of ['Fixy', 'Léa', 'Groq', 'Cloudflare Workers AI']) expect(destinataires, nom).toContain(nom)
    expect(notesDeFrais.find((l) => l.startsWith('| Transferts hors UE')) ?? '').toContain('Groq (USA)')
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
    // Chantiers gardés (colonnes de la production, relevé du 28/11/2026) : vidés de leur client, de leur adresse (ville et
    // code postal compris), de leur description et de leurs sous-tâches, de leur équipe et des employés affectés, de leur
    // position ; chaque colonne est vidée, gardée (ce que lisent les documents conservés et la comptabilité) ou technique.
    const chantiers = /update public\.chantiers_btp set ([\s\S]*?)\nwhere owner_id = '<compte>';/.exec(r7)?.[1] ?? ''
    const chantiersVides = [...chantiers.matchAll(/([a-z_]+) = default/g)].map(([, colonne]) => colonne)
    expect(chantiersVides).toEqual([
      'client', 'adresse', 'ville', 'code_postal', 'description', 'sous_taches', 'equipe', 'membres_ids', 'equipe_par_jour',
      'jours_travail', 'latitude', 'longitude', 'alerte_meteo',
    ])
    expect(chantiers.replace(/[a-z_]+ = default/g, '').replace(/[,\s]/g, '')).toBe('')
    const noteChantiers = note.slice(note.indexOf('Chantiers gardés'))
    const chantiersGardes = nomsCites(/gardées, celles que les documents conservés et la comptabilité lisent : (.*?) ; techniques/.exec(noteChantiers)?.[1] ?? '')
    const chantiersTechniques = nomsCites(/techniques : (.*?)\.\)/.exec(noteChantiers)?.[1] ?? '')
    expect(chantiersTechniques).toEqual(['id', 'owner_id', 'created_at', 'updated_at'])
    const partition = [...chantiersVides, ...chantiersGardes, ...chantiersTechniques]
    expect(new Set(partition).size).toBe(partition.length)
    expect([...partition].sort()).toEqual([...COLONNES_CHANTIERS_BTP_PRODUCTION].sort())
    for (const colonne of ['ville', 'code_postal', 'membres_ids', 'sous_taches', 'equipe_par_jour', 'jours_travail', 'alerte_meteo']) {
      expect(noteChantiers, colonne).toContain(`\`${colonne}\``)
    }
  })

  // Relecture adverse du 28/11/2026 : la règle générale d'une suppression faite par le support reprend tout ce que la page
  // dit conservé, chantiers gardés au cas B et journal de sécurité compris.
  it('suppression faite à la main : la règle générale garde ce que la page dit conservé, chantiers et journal compris', () => {
    const regle = passage('sauf ce que la page dit conservé', 'Un compte syndic ou').replace(/\s+/g, ' ')
    for (const mot of [
      'devis et factures', 'numérotation', 'brouillons', 'profil professionnel', 'pièces comptables',
      'chantiers auxquels ces documents se rattachent', 'requête 7', 'journal de sécurité',
    ]) {
      expect(regle, mot).toContain(mot)
    }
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

  it('trois requêtes de lecture : images remplacées à la racine, fichiers des comptes et fiches disparus, fichiers posés à la racine des seaux de dépôt', () => {
    const blocs = [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql)
    expect(blocs).toHaveLength(3)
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

  // Constat 3 du contrôle final de la quatrième passe : le relevé ne cherchait les fichiers que plus rien ne désigne qu'à
  // la racine de profile-photos/profiles/ et logos/ ; les pièces et dépôts d'avant le 28/10/2026 rangés à la racine des
  // seaux de dépôt (kbis/…, identity/…) restaient hors de tout relevé. Exécutée :
  // procedure-suppression-manuelle.execution.test.ts.
  it('troisième requête : les trois seaux de dépôt, un seul niveau sous une racine, jamais les cabinets de syndic, ni un dossier de compte, ni la première requête ; rien de ce qu’une fiche, un compte, une sauvegarde ou un message désigne', () => {
    const [, , troisieme] = [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql)
    const seaux = [.../o\.bucket_id in \(([^)]*)\)/.exec(troisieme)?.[1].matchAll(/'([a-z-]+)'/g) ?? []].map(([, s]) => s)
    expect(seaux).toEqual([...SEAUX_DEPOT])
    expect(troisieme).toContain("split_part(o.name, '/', 2) <> '' and split_part(o.name, '/', 3) = ''")
    // Racines des cabinets : celles que lib/storage/dossiers-depot.ts dit être des cabinets (préfixe syndic-).
    expect(troisieme).toContain("split_part(o.name, '/', 1) not like 'syndic-%'")
    expect(DOSSIERS_RACINE.filter(estRacineSyndic).every((r) => r.startsWith('syndic-'))).toBe(true)
    expect(troisieme).toContain("not (o.bucket_id = 'profile-photos' and split_part(o.name, '/', 1) in ('profiles', 'logos'))")
    for (const exclusion of [
      'from public.profiles_artisan p where position(o.name in p::text) > 0',
      "from auth.users u where position(o.name in coalesce(u.raw_user_meta_data::text, '')) > 0",
      "from public.user_storage s where position(o.name in coalesce(s.value::text, '')) > 0",
      "from public.booking_messages m where position(o.name in coalesce(m.attachment_url, '')) > 0",
    ]) {
      expect(troisieme, exclusion).toContain(`not exists (select 1 ${exclusion})`)
    }
    const texte = section.replace(/\s+/g, ' ')
    expect(texte).toContain('Troisième requête du même relevé (lecture seule) : les fichiers rangés directement sous une racine des trois seaux de dépôt')
    expect(texte).toContain('Chaque ligne passe la « Vérification d\'un fichier à vérifier » de l\'alerte 8 avant d\'être effacée')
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
  // nommer l'identité de l'émetteur gardée que par la page publique, que ce test lit. Cinquième passe : ce que garde la
  // requête 7 (forme juridique, capital, et les mentions d'assurance et du médiateur qu'elle ne touche pas).
  it('mentions de l’émetteur gardées (cas B) : nommées comme sur la page publique, dans la politique et dans MOBILE_GUIDE.md', () => {
    const page = lire('components/legal/SuppressionCompte.tsx')
    expect(page).toContain('le nom, la forme juridique, le capital, l’adresse et les identifiants légaux de l’émetteur, et les mentions de son assurance professionnelle et de son médiateur, qui figurent sur ces documents')
    const comptesSupprimes = politique.split('\n').find((l) => l.startsWith('| Comptes supprimés')) ?? ''
    expect(comptesSupprimes).toContain('les mentions de l\'émetteur dans sa fiche (nom, forme juridique, capital, adresse, identifiants légaux, assurance et médiateur')
    expect(guide.replace(/\s+/g, ' ')).toContain('réduit aux mentions de l\'émetteur que portent ces documents (nom, forme juridique, capital, adresse, identifiants légaux, assurance et médiateur)')
    // La requête 7 garde bien la forme juridique et le capital, et ne touche ni l'assurance ni le médiateur.
    const r7 = blocSql('Requête 7 —')
    for (const colonne of ['legal_form', 'share_capital', 'insurance_name', 'insurance_number', 'insurance_coverage', 'mediator_name', 'mediator_url']) {
      expect(r7, colonne).not.toMatch(new RegExp(`\\b${colonne} = `))
    }
  })

  // Décisions de Frédéric : le cas B, à valider avec son comptable, dans les deux listes d'actions ; le journal anti-fraude
  // du parrainage, décidé le 28/11/2026 (effacer), coché dans la procédure et dit fait dans MOBILE_GUIDE.md.
  it('décisions de Frédéric : cas B avec le comptable dans les deux listes d’actions ; journal anti-fraude du parrainage décidé (effacer)', () => {
    const actions = procedure.slice(procedure.indexOf('## Action pour FR-V3')).replace(/\s+/g, ' ')
    const guideAplati = guide.replace(/\s+/g, ' ').replace(/\*\*/g, '')
    expect(actions).toContain('valider le cas B avec le comptable')
    expect(guideAplati).toContain('valider le cas B de la procédure du support avec le comptable')
    for (const texte of [actions, guideAplati]) {
      expect(texte).toMatch(/Avant de donner l'adresse de la page (publique )?à Google Play : valider le cas B/)
      expect(texte).not.toContain('décider du journal anti-fraude du parrainage')
      expect(texte).toContain('Journal anti-fraude du parrainage, décidé le 28/11/2026')
    }
    expect(actions).toContain('- [x] Journal anti-fraude du parrainage, décidé le 28/11/2026 (Frédéric : effacer)')
    for (const point of ['que la requête 7 ne touche pas', '`doc_sequences`', '`fixit_drafts_*`', 'la forme de la fermeture du compte']) {
      expect(actions, point).toContain(point)
    }
    for (const colonne of constanteDeLaRoute('TRACES_FILLEUL_PARRAINAGE')) expect(actions, colonne).toContain(`\`${colonne}\``)
  })

  // Journal anti-fraude du parrainage, décision de Frédéric du 28/11/2026 (effacer) : tout ce que le code note de
  // l'inscription d'un filleul dans le parrainage de son parrain est vidé par la route et par la requête 3, son journal
  // effacé, sa fiche retirée du crédit du parrain ; la page dit effacés « vos parrainages ».
  it('journal anti-fraude du parrainage : ce que le code note de l’inscription d’un filleul est vidé par la route et la requête 3 ; la page dit effacés « vos parrainages »', () => {
    const traces = constanteDeLaRoute('TRACES_FILLEUL_PARRAINAGE')
    expect(traces).toEqual(['ip_clic', 'ip_inscription', 'date_clic', 'date_inscription', 'stripe_customer_id_filleul', 'stripe_payment_method_filleul'])
    // Colonnes du parrainage qu'écrivent le clic, l'inscription du filleul et son premier paiement : chacune de ses
    // adresses IP, de ses identifiants de paiement et des dates de son clic et de son inscription est vidée.
    const ecrites = new Set<string>()
    for (const chemin of ['app/api/referral/click/route.ts', 'lib/referral-signup.ts', 'app/api/stripe/webhook/route.ts']) {
      for (const [, corps] of lire(chemin).matchAll(/from\('referrals'\)\s*\.(?:insert|update)\(\{([\s\S]*?)\}\)/g)) {
        for (const [, colonne] of corps.matchAll(/^\s*([a-z_]+):/gm)) ecrites.add(colonne)
      }
    }
    const personnelles = [...ecrites].filter((c) => /^(ip_|stripe_)|^date_(clic|inscription)$/.test(c)).sort((a, b) => a.localeCompare(b))
    expect(personnelles).toEqual(['date_clic', 'date_inscription', 'ip_clic', 'ip_inscription', 'stripe_customer_id_filleul'])
    for (const colonne of personnelles) expect(traces, colonne).toContain(colonne)
    const requete3 = blocSql('Requête 3 —')
    expect(requete3).toContain(`update public.referrals set ${traces.map((c) => `${c} = null`).join(', ')} where filleul_id = '<fiche>';`)
    // Le journal, écrit aussi au nom du parrain (clic : adresse IP, navigateur, page d'origine), effacé par le parrainage.
    expect(lire('app/api/referral/click/route.ts')).toMatch(/from\('referral_risk_log'\)\.insert\(\{[\s\S]*?artisan_id: parrain\.id,/)
    expect(requete3).toContain("delete from public.referral_risk_log where referral_id in (select id from public.referrals where filleul_id = '<fiche>');")
    // Le crédit du parrain, où lib/referral.ts nomme la fiche du filleul.
    expect(lire('lib/referral.ts')).toContain('description: `Parrainage validé — filleul ${ref.filleul_id}`')
    // Textes : la page dit effacés « vos parrainages » ; la politique et la procédure, le parrainage resté au parrain.
    const page = lire('components/legal/SuppressionCompte.tsx')
    expect(page).toContain('déclarations sociales et vos parrainages.')
    expect(page).toContain('as suas referenciações no programa de recomendação.')
    expect(page).not.toMatch(/parrainages que vous avez faits|referenciações que fez/)
    const comptesSupprimes = politique.split('\n').find((l) => l.startsWith('| Comptes supprimés')) ?? ''
    expect(comptesSupprimes).toContain('Le parrainage par lequel un professionnel s\'est inscrit reste à son parrain, sans rien qui le désigne')
    expect(comptesSupprimes).not.toContain('décision de Frédéric à prendre')
    expect(passage('Requête 5 —', 'Requête 6 —')).toContain('Le parrainage par lequel la fiche s\'est inscrite reste à son parrain, sans elle (`filleul_id` vidé) ni rien qui la désigne')
    expect(procedure).not.toMatch(/sans que la page le dise encore/)
    expect(guide).not.toMatch(/sans que la page le dise encore/)
  })

  // Relecture adverse de la cinquième passe : aucune requête ne donnait compte, fiche et société depuis l'adresse du
  // demandeur, et le cas A renvoyait, après un refus de « Delete user », à la requête 4, qui ne compte rien.
  it('marche à suivre : la requête de départ donne compte, fiche et société depuis l’adresse du demandeur ; au cas A, un refus se lit par la requête 6', () => {
    const depart = blocSql('Requête de départ —')
    expect(depart).not.toMatch(/\b(delete|update|insert|alter|drop)\b/i)
    expect(depart).toContain("where lower(u.email) = lower('<adresse>')")
    expect(depart).toContain('left join public.profiles_artisan f on f.user_id = u.id')
    // societe : la règle de la route (sousCompteSociete) : rôle pro_societe et company_id rempli, différent du compte.
    expect(depart).toContain("u.raw_app_meta_data->>'role' = 'pro_societe'")
    expect(depart).toContain("coalesce(u.raw_app_meta_data->>'company_id', '') not in ('', u.id::text)")
    expect(route).toMatch(/const sousCompteSociete = user\.app_metadata\?\.role === 'pro_societe'\s*&& typeof rattachement === 'string' && rattachement !== '' && rattachement !== userId/)
    expect(passage('1. Vérifier que la demande vient', '2. **Avant toute suppression**')).toContain('requête de départ ci-dessous (lecture seule), avec cette adresse')
    const casA = passage('3. **Cas A', '4. **Cas B')
    expect(casA).toContain('la requête 6 (lecture) donne, clé par clé, les lignes qui désignent encore le compte ou la fiche')
    expect(casA).not.toContain('la requête 4 (lecture) donne')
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
