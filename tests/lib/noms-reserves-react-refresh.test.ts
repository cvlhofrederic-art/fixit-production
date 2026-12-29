// Garde : aucun fichier qui peut partir vers le navigateur (app/, components/, lib/, hooks/) ne déclare, dans la portée
// du module, un nom que lit le code ajouté par `next dev --webpack`. Webpack enveloppe chaque module dans une fonction
// dont le premier argument s'appelle `module`, et React Refresh ajoute à la fin de chaque module un code qui lit
// `module.exports`, `module.hot.data` et `self.$RefreshHelpers$`. Une déclaration de même nom, hissée dans cette
// enveloppe, masque ces noms et le module plante à son évaluation : écran Pointage du BTP le 06/12/2026, avec
// `function module()` dans components/dashboard/btp/pointage/arrierePlan.ts (« Cannot read properties of undefined
// (reading 'data') »). La production n'est pas touchée (pas de React Refresh), le développement et le banc local si.
// Ni webpack ni React Refresh ne tournent sous Vitest : ce défaut ne se voit qu'en lisant les sources.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'

const RACINE = resolve(__dirname, '../..')
/** Dossiers dont le code peut être servi au navigateur. */
const DOSSIERS = ['app', 'components', 'lib', 'hooks']
/** Noms que le code ajouté par React Refresh lit dans la portée du module. */
const NOMS_LUS = new Set(['module', 'self'])
const CODE = /\.[cm]?[jt]sx?$/
/** Premier tri avant l'analyse syntaxique : le nom doit au moins figurer dans le texte. */
const MENTION = /\b(?:module|self)\b/

interface Declaration {
  nom: string
  ligne: number
}

/** Déclaration ambiante (`declare`) : elle n'existe pas à l'exécution. */
const estAmbiante = (noeud: ts.Node): boolean =>
  ts.canHaveModifiers(noeud) && (ts.getModifiers(noeud) ?? []).some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)

/** Noms d'une liaison, déstructuration comprise. */
function nomsDeLiaison(liaison: ts.BindingName): string[] {
  if (ts.isIdentifier(liaison)) return [liaison.text]
  return liaison.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : nomsDeLiaison(e.name)))
}

/**
 * Noms que déclare une instruction de premier niveau. Les imports ne comptent pas : webpack remplace chaque usage
 * d'un nom importé par un accès au module importé, aucune liaison de ce nom ne reste dans l'enveloppe.
 */
function nomsDePremierNiveau(instruction: ts.Statement): string[] {
  if (estAmbiante(instruction)) return []
  if (ts.isVariableStatement(instruction)) return instruction.declarationList.declarations.flatMap((d) => nomsDeLiaison(d.name))
  if (ts.isFunctionDeclaration(instruction) || ts.isClassDeclaration(instruction)) return instruction.name ? [instruction.name.text] : []
  if (ts.isEnumDeclaration(instruction)) return [instruction.name.text]
  if (ts.isModuleDeclaration(instruction) && ts.isIdentifier(instruction.name)) return [instruction.name.text]
  if (ts.isImportEqualsDeclaration(instruction) && !instruction.isTypeOnly) return [instruction.name.text]
  return []
}

/**
 * `var` d'un bloc de premier niveau (if, for, try…), hissé dans la portée du module ; une fonction, une classe ou un
 * namespace garde les siens.
 */
function varsHisses(noeud: ts.Node, noms: string[] = []): string[] {
  if (ts.isFunctionLike(noeud) || ts.isClassLike(noeud) || ts.isModuleDeclaration(noeud)) return noms
  if (ts.isVariableDeclarationList(noeud) && (noeud.flags & ts.NodeFlags.BlockScoped) === 0) {
    noms.push(...noeud.declarations.flatMap((d) => nomsDeLiaison(d.name)))
  }
  ts.forEachChild(noeud, (enfant) => {
    varsHisses(enfant, noms)
  })
  return noms
}

/** Déclarations de la portée du module qui portent un nom lu par React Refresh (ligne de l'instruction de premier niveau). */
function declarationsMasquantes(nomFichier: string, texte: string): Declaration[] {
  const source = ts.createSourceFile(nomFichier, texte, ts.ScriptTarget.Latest)
  return source.statements.flatMap((instruction) => {
    const noms = ts.isVariableStatement(instruction)
      ? nomsDePremierNiveau(instruction)
      : [...nomsDePremierNiveau(instruction), ...varsHisses(instruction)]
    const ligne = source.getLineAndCharacterOfPosition(instruction.getStart(source)).line + 1
    return noms.filter((nom) => NOMS_LUS.has(nom)).map((nom) => ({ nom, ligne }))
  })
}

/** Fichiers de code des dossiers servis au navigateur (les .d.ts n'existent pas à l'exécution). */
function fichiersDeCode(): string[] {
  return DOSSIERS.flatMap((dossier) =>
    readdirSync(join(RACINE, dossier), { encoding: 'utf8', recursive: true })
      .filter((chemin) => CODE.test(chemin) && !chemin.endsWith('.d.ts'))
      .map((chemin) => join(dossier, chemin)),
  )
}

describe('noms lus par React Refresh dans la portée du module (next dev --webpack)', () => {
  it.each([
    ['function module() {}', 'module'],
    ['export function self() {}', 'self'],
    ['export default class module {}', 'module'],
    ['const module = 1', 'module'],
    ['export let { a: self } = objet', 'self'],
    ['var [, module] = liste', 'module'],
    ['enum module { A }', 'module'],
    ['namespace self { export const a = 1 }', 'self'],
    ["import module = require('x')", 'module'],
    ['if (actif) { var module = 1 }', 'module'],
    ['for (var self of liste) {}', 'self'],
  ])('repère « %s »', (source, nom) => {
    expect(declarationsMasquantes('controle.ts', source).map((d) => d.nom)).toEqual([nom])
  })

  it.each([
    'declare const module: unknown',
    'declare function self(): void',
    "import module from 'x'",
    "import * as self from 'x'",
    "import type { module } from 'x'",
    'function f(module: unknown) { const self = module; return self }',
    'const f = () => { var module = 1; return module }',
    'if (actif) { const module = 1 }',
    'const objet = { module: 1, self: 2 }',
    'class A { module = 1; self() {} }',
    'export { valeur as module }',
    'namespace A { var module = 1 }',
  ])('laisse passer « %s »', (source) => {
    expect(declarationsMasquantes('controle.ts', source)).toEqual([])
  })

  it('aucun fichier de app/, components/, lib/ ni hooks/ ne déclare module ou self dans la portée du module', () => {
    const fichiers = fichiersDeCode()
    expect(fichiers.length).toBeGreaterThan(1000) // la recherche n'a pas tourné à vide
    const trouvees = fichiers.flatMap((fichier) => {
      const texte = readFileSync(join(RACINE, fichier), 'utf8')
      if (!MENTION.test(texte)) return []
      return declarationsMasquantes(fichier, texte).map((d) => `${fichier.split('\\').join('/')}:${d.ligne} ${d.nom}`)
    })
    expect(trouvees).toEqual([])
  }, 60_000)
})
