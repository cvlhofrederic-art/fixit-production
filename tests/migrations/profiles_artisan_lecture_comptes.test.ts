/**
 * Constat F1 du test d'intrusion simulé du 18/12/2026. Après la migration 20261219_profiles_artisan_lecture_comptes.sql,
 * un compte connecté (rôle authenticated) ne lit plus que 57 colonnes de profiles_artisan (COLONNES_COMPTES_20261219) ;
 * une migration plus récente peut en ouvrir d'autres (« grant select (colonnes) on public.profiles_artisan to
 * authenticated »). Une requête qui demande une autre colonne ou « * » (sélection vide après une écriture comprise), ou
 * qui filtre ou trie sur une autre colonne, échoue alors en entier (42501).
 *
 * Portée : le code qui interroge la base avec la session de l'utilisateur, c'est-à-dire les fichiers de app (hors
 * app/api), components, hooks et lib qui importent le client `supabase` de @/lib/supabase (import statique ou
 * dynamique), et ceux qui le reçoivent en paramètre (RECOIVENT_LE_CLIENT). Chaque fichier est lu par le compilateur
 * TypeScript : pour chaque chaîne `.from('profiles_artisan')…`, les colonnes de `.select`, des filtres et des tris ; dans
 * toute sélection, les colonnes d'une ressource imbriquée profiles_artisan (ou jointe par artisan_id). Une table reçue
 * en paramètre compte dès que son type annonce 'profiles_artisan' (lib/agenda/ecriture-verifiee.ts). Une méthode
 * inconnue, une sélection non littérale ou une requête continuée dans une autre instruction font échouer le test.
 * Hors portée, relevés le 19/12/2026 : les routes serveur (clé service), les fonctions appelées par rpc() et les
 * politiques des autres tables (aucune ne lit une colonne retirée avec les droits de l'appelant).
 * Exécution réelle de la migration : profiles_artisan_lecture_comptes.execution.test.ts.
 */
import { readdirSync, readFileSync } from 'fs'
import { join, posix } from 'path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import * as fichePublique from '@/lib/fiche-publique'
import {
  COLONNES_COMPTES_20261219,
  COLONNES_PROFILES_ARTISAN_PRIVEES,
  COLONNES_PROFILES_ARTISAN_PRODUCTION,
} from '../helpers/colonnes-profiles-artisan'
import { lireMigration } from '../helpers/pglite-profiles-artisan'

const RACINE = process.cwd()
const MIGRATION_DU_19_12 = '20261219_profiles_artisan_lecture_comptes.sql'
/** Colonnes privées que les écrans du compte lisent encore (réponse automatique, assurance et activité des devis). */
const GARDEES = ['auto_reply_message', 'insurance_number', 'type_activite']

/** Colonnes ouvertes aux comptes connectés par un texte de migration (« grant select (…) on … to authenticated »). */
function colonnesOuvertes(sql: string): string[] {
  const grants = sql.matchAll(/grant\s+select\s*\(([^)]*)\)\s*on\s+(?:table\s+)?(?:public\.)?profiles_artisan\s+to\s+[^;]*\bauthenticated\b/gi)
  return [...grants].flatMap((m) => m[1].split(',').map((c) => c.trim().replace(/"/g, '')))
}

const OUVERTES_PLUS_TARD = readdirSync(join(RACINE, 'supabase/migrations'))
  .filter((f) => f.endsWith('.sql') && f > MIGRATION_DU_19_12)
  .flatMap((f) => colonnesOuvertes(lireMigration(f)))
const LISIBLES = new Set([...COLONNES_COMPTES_20261219, ...OUVERTES_PLUS_TARD])

// Lecture déjà en échec en production avant la migration : elle demande referral_notifications_enabled, colonne absente
// de la table (42703), dans un composant que plus aucun écran ne monte. La faire passer par /api/referral/stats est un
// correctif à part.
const LECTURES_DEJA_EN_ECHEC = [
  'components/dashboard/SettingsSection.tsx : select(referral_code, credit_mois_gratuits, total_parrainages_reussis, referral_notifications_enabled)',
]

const CLIENT_DE_SESSION = /import\s*\{[^}]*\bsupabase\b[^}]*\}\s*from\s*['"]@\/lib\/supabase['"]|import\(\s*['"]@\/lib\/supabase['"]\s*\)/
/** Modules appelés par les pages publiques avec le client de session (fiche artisan, recherche). */
const RECOIVENT_LE_CLIENT = ['lib/conditions-intervention-lecture.ts']

function fichiersDuNavigateur(): string[] {
  const fichiers: string[] = []
  const parcourir = (dossier: string) => {
    for (const entree of readdirSync(join(RACINE, dossier), { withFileTypes: true })) {
      const chemin = posix.join(dossier, entree.name)
      if (entree.isDirectory()) {
        if (chemin !== 'app/api') parcourir(chemin)
      } else if (/\.tsx?$/.test(entree.name)) {
        fichiers.push(chemin)
      }
    }
  }
  for (const dossier of ['app', 'components', 'hooks', 'lib']) parcourir(dossier)
  return fichiers.filter((f) => RECOIVENT_LE_CLIENT.includes(f) || CLIENT_DE_SESSION.test(readFileSync(join(RACINE, f), 'utf8')))
}

/** Éléments de premier niveau d'une sélection PostgREST (virgules hors parenthèses). */
function elements(selection: string): string[] {
  const liste: string[] = []
  let profondeur = 0
  let courant = ''
  for (const car of selection) {
    if (car === ',' && profondeur === 0) {
      liste.push(courant.trim())
      courant = ''
      continue
    }
    if (car === '(') profondeur++
    if (car === ')') profondeur--
    courant += car
  }
  liste.push(courant.trim())
  return liste.filter(Boolean)
}

/** Colonne citée : alias (`nom:colonne`), conversion (`::text`) et chemin JSON (`->`, `->>`) retirés. */
const colonneDe = (texte: string) => texte.trim().replace(/^\w+:(?!:)/, '').split('::')[0].split('->')[0].trim()

/** Colonnes d'une sélection sur la table elle-même ; les ressources imbriquées (`table(…)`) relèvent d'une autre table. */
const colonnesDeSelection = (selection: string) => selection.trim() === '*'
  ? ['*']
  : elements(selection).filter((e) => !e.includes('(')).map(colonneDe)

/** Contenu des ressources imbriquées de profiles_artisan d'une sélection, sous toutes leurs formes. */
function imbriquees(selection: string): string[] {
  const contenus: string[] = []
  for (const m of selection.matchAll(/(?:\bprofiles_artisan(?:![\w]+|:[\w]+)*|\bartisan_id(?:![\w]+)*)\s*\(/g)) {
    const debut = (m.index ?? 0) + m[0].length
    let fin = debut
    for (let profondeur = 1; fin < selection.length && profondeur > 0; fin++) {
      if (selection[fin] === '(') profondeur++
      else if (selection[fin] === ')') profondeur--
    }
    contenus.push(selection.slice(debut, fin - 1))
  }
  return contenus
}

/** Filtres et tri dont le premier argument est une colonne. */
const FILTRES = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'likeAllOf', 'likeAnyOf', 'ilikeAllOf',
  'ilikeAnyOf', 'is', 'in', 'contains', 'containedBy', 'overlaps', 'rangeGt', 'rangeGte', 'rangeLt', 'rangeLte',
  'rangeAdjacent', 'textSearch', 'filter', 'not', 'order'])
/** Méthodes sans colonne lue : bornes du résultat et écritures (écrire ne demande pas le droit de lecture). */
const SANS_LECTURE = new Set(['single', 'maybeSingle', 'limit', 'range', 'update', 'insert', 'delete', 'abortSignal',
  'returns', 'throwOnError'])

type Lecture = { lieu: string; colonnes: string[] }

function lectures(fichier: string): Lecture[] {
  const source = ts.createSourceFile(fichier, readFileSync(join(RACINE, fichier), 'utf8'), ts.ScriptTarget.Latest, true,
    fichier.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const trouvees: Lecture[] = []
  const texte = (noeud: ts.Expression | undefined): string => {
    if (noeud && ts.isStringLiteralLike(noeud)) return noeud.text
    const constante = noeud && ts.isIdentifier(noeud) ? (fichePublique as Record<string, unknown>)[noeud.text] : undefined
    if (typeof constante === 'string') return constante
    throw new Error(`${fichier} : argument non lu (${noeud?.getText() ?? 'absent'})`)
  }

  // Une chaîne from('profiles_artisan').select(…).eq(…)… lue de proche en proche jusqu'à son dernier appel.
  const chaine = (from: ts.CallExpression) => {
    let appel: ts.Expression = from
    while (ts.isPropertyAccessExpression(appel.parent) && appel.parent.expression === appel
      && ts.isCallExpression(appel.parent.parent) && appel.parent.parent.expression === appel.parent) {
      const methode = appel.parent.name.text
      const [premier] = appel.parent.parent.arguments
      appel = appel.parent.parent
      if (methode === 'then') break
      if (methode === 'select') {
        const selection = premier ? texte(premier) : '*'
        trouvees.push({ lieu: `${fichier} : select(${selection})`, colonnes: colonnesDeSelection(selection) })
      } else if (FILTRES.has(methode)) {
        trouvees.push({ lieu: `${fichier} : ${methode}(${texte(premier)})`, colonnes: [colonneDe(texte(premier))] })
      } else if (!SANS_LECTURE.has(methode)) {
        throw new Error(`${fichier} : méthode ${methode} non lue sur profiles_artisan`)
      }
    }
    // Requête rangée dans une variable puis complétée ailleurs (query = query.eq(…)) : hors de portée, à signaler.
    const declaration = appel.parent
    if (ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)) {
      const nom = declaration.name.text
      const continuee = (noeud: ts.Node): boolean => (ts.isPropertyAccessExpression(noeud) && ts.isIdentifier(noeud.expression)
        && noeud.expression.text === nom) || ts.forEachChild(noeud, continuee) === true
      if (continuee(declaration.parent.parent.parent)) throw new Error(`${fichier} : requête ${nom} continuée dans une autre instruction`)
    }
  }

  // Table reçue en paramètre : tout ce que son type annonce peut être lu.
  const typeAnnonce = (nom: string): string => {
    const types: string[] = []
    const chercher = (noeud: ts.Node): void => {
      if ((ts.isPropertySignature(noeud) || ts.isParameter(noeud)) && noeud.name.getText() === nom) types.push(noeud.type?.getText() ?? '')
      ts.forEachChild(noeud, chercher)
    }
    chercher(source)
    return types.join(' ')
  }
  const viseLesFiches = (table: ts.Expression | undefined): boolean => {
    if (!table) return false
    if (ts.isStringLiteralLike(table)) return table.text === 'profiles_artisan'
    return ts.isIdentifier(table) && typeAnnonce(table.text).includes("'profiles_artisan'")
  }

  const visiter = (noeud: ts.Node): void => {
    if (ts.isCallExpression(noeud) && ts.isPropertyAccessExpression(noeud.expression)) {
      const [premier] = noeud.arguments
      if (noeud.expression.name.text === 'from' && viseLesFiches(premier)) chaine(noeud)
      if (noeud.expression.name.text === 'select' && premier && ts.isStringLiteralLike(premier)) {
        for (const contenu of imbriquees(premier.text)) {
          trouvees.push({ lieu: `${fichier} : imbriquée (${contenu.trim()})`, colonnes: colonnesDeSelection(contenu) })
        }
      }
    }
    ts.forEachChild(noeud, visiter)
  }
  visiter(source)
  return trouvees
}

describe('requêtes faites avec la session de l’utilisateur sur profiles_artisan, après la migration 20261219', () => {
  const toutes = fichiersDuNavigateur().flatMap(lectures)

  it('le parcours trouve les lectures connues (tableau de bord, mobile, formulaires, PDF, pages publiques, jointure)', () => {
    const fichiers = new Set(toutes.map((l) => l.lieu.split(' : ')[0]))
    for (const f of ['app/(commun)/pro/dashboard/page.tsx', 'app/(commun)/pro/mobile/page.tsx', 'components/DevisFactureForm.tsx',
      'lib/pdf/download-saved-devis.ts', 'lib/agenda/ecriture-verifiee.ts', 'app/fr/artisan/[id]/page.tsx',
      'lib/conditions-intervention-lecture.ts', 'app/(commun)/client/dashboard/page.tsx']) {
      expect(fichiers).toContain(f)
    }
    expect(toutes).toContainEqual({
      lieu: 'app/(commun)/pro/dashboard/page.tsx : select(' + fichePublique.SELECT_PROPRE_FICHE + ')',
      colonnes: [...fichePublique.COLONNES_PROPRE_FICHE],
    })
    expect(toutes).toContainEqual({ lieu: 'lib/agenda/ecriture-verifiee.ts : eq(id)', colonnes: ['id'] })
    expect(toutes.some((l) => l.lieu.startsWith('app/(commun)/client/dashboard/page.tsx : imbriquée'))).toBe(true)
  })

  it('aucune ne demande « * » ni ne lit, filtre ou trie une colonne fermée aux comptes connectés', () => {
    const fautives = toutes
      .filter((l) => !LECTURES_DEJA_EN_ECHEC.includes(l.lieu))
      .filter((l) => l.colonnes.some((c) => !LISIBLES.has(c)))
    expect(fautives.map((l) => l.lieu)).toEqual([])
  })

  it('la fiche du tableau de bord (SELECT_PROPRE_FICHE) ne demande que des colonnes ouvertes aux comptes connectés', () => {
    // Une colonne ajoutée ici exige une nouvelle migration « grant select (colonne) … to authenticated », jamais une
    // modification de la migration du 19/12 ni de COLONNES_COMPTES_20261219.
    expect(fichePublique.COLONNES_PROPRE_FICHE.filter((c) => !LISIBLES.has(c))).toEqual([])
  })

  it('l’exception connue échoue déjà en production : elle demande une colonne absente de la table', () => {
    for (const lieu of LECTURES_DEJA_EN_ECHEC) {
      const lecture = toutes.find((l) => l.lieu === lieu)
      expect(lecture).toBeDefined()
      expect(lecture?.colonnes.filter((c) => !COLONNES_PROFILES_ARTISAN_PRODUCTION.includes(c))).toEqual(['referral_notifications_enabled'])
    }
  })

  it('le RIB des PDF BTP passe par /api/artisan-payment-info, jamais par la fiche', () => {
    const source = readFileSync(join(RACINE, 'lib/pdf/download-saved-devis.ts'), 'utf8')
    expect(source).not.toMatch(/paiement_modes/)
    expect(source).toMatch(/chargerRibProfil\(genre\)/)
  })
})

describe('colonnes de production et droits des comptes connectés', () => {
  it('chaque colonne de production est ouverte aux comptes connectés ou classée privée', () => {
    // Colonne nouvelle : la classer privée (COLONNES_PROFILES_ARTISAN_PRIVEES) ou l'ouvrir par une nouvelle migration.
    const nonClassees = COLONNES_PROFILES_ARTISAN_PRODUCTION.filter((c) => !LISIBLES.has(c) && !COLONNES_PROFILES_ARTISAN_PRIVEES.includes(c))
    expect(nonClassees).toEqual([])
  })

  it('aucune colonne privée n’est ouverte, hormis les trois que les écrans du compte lisent', () => {
    expect(COLONNES_PROFILES_ARTISAN_PRIVEES.filter((c) => LISIBLES.has(c) && !GARDEES.includes(c))).toEqual([])
  })

  it('une migration postérieure ouvre une colonne par « grant select (…) on public.profiles_artisan to authenticated »', () => {
    expect(colonnesOuvertes('grant select (bio, "slug") on table public.profiles_artisan to authenticated;')).toEqual(['bio', 'slug'])
    expect(colonnesOuvertes('grant select (bio) on public.profiles_artisan to anon;')).toEqual([])
  })
})
