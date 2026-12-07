// Garde : une liste de requêtes média qui emploie la syntaxe d'intervalle (`width < 48rem`) garde, à côté, une requête
// classique sur une dimension (`max-width: …`), dans les feuilles (app/, components/, lib/, hooks/) comme dans les
// chaînes du code (matchMedia, constantes de requêtes, CSS d'une balise <style>). Safari et iOS antérieurs à 16.4 ne
// connaissent pas cette syntaxe : une requête qui l'emploie y vaut « not all » en entier, même liée par `and` à une
// condition classique. Next 16 vise Safari 16.4 et plus (next/dist/shared/lib/modern-browserslist-target.js) : rien
// n'assure que la construction convertisse nos feuilles, et une chaîne passée à matchMedia ne l'est jamais. Défaut
// relevé à la lecture le 06/12/2026, venu de #949 : sur ces téléphones, le menu Rétro (dashboard-v5.css, V5Sidebar.tsx)
// ne se réduisait plus, et son voile couvrait le menu ouvert. jsdom n'applique pas les requêtes média : ce défaut ne se
// voit qu'en lisant les sources. La garde vérifie la présence d'une requête classique, pas qu'elle vaille la même limite.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'

const RACINE = resolve(__dirname, '../..')
/** Dossiers dont les feuilles et le code partent vers le navigateur. */
const SOURCES = ['app', 'components', 'lib', 'hooks']
const DIMENSION = String.raw`(?:(?:device-)?(?:width|height)|aspect-ratio|resolution)`
/** Condition à intervalle : `(width < 48rem)`, `(width>=900px)`, `(48rem <= width)`, `(width = 600px)`. */
const INTERVALLE = new RegExp(String.raw`\(\s*(?:${DIMENSION}\s*[<>=]|[\d.]+[a-z%]*\s*(?:[<>]=?|=)\s*${DIMENSION}\b)`, 'i')
/** Condition classique sur une dimension : `(max-width: 47.99rem)`, `(min-width: 901px)`. */
const CLASSIQUE = new RegExp(String.raw`\(\s*(?:min|max)-${DIMENSION}\s*:`, 'i')
/** Parenthèse ouverte sur une substitution de gabarit : `(${seuil}px <= width)` ne se lit qu'une fois analysé. */
const PARENTHESE_SUBSTITUEE = /\(\s*\$\{/

/**
 * Vrai si la liste a une requête à intervalle et aucune requête classique à côté : sur ces Safari, elle ne vaut rien.
 * Chaque requête de la liste compte à part : `(min-width: 40rem) and (width < 64rem)` y vaut « not all » en entier.
 */
function videPourAncienSafari(liste: string): boolean {
  const requetes = liste.split(',')
  const classiques = requetes.filter((requete) => !INTERVALLE.test(requete))
  return classiques.length < requetes.length && !classiques.some((requete) => CLASSIQUE.test(requete))
}

/** Listes de requêtes des `@media` d'une feuille, ou du CSS d'une chaîne (`@media(…)` sans espace compris). */
const listesMedia = (css: string) => [...css.matchAll(/@media([^{;]*)\{/gi)].map((m) => m[1].trim())

/** Texte d'une chaîne du code ; dans un gabarit, chaque `${…}` devient 0, pour que `(width < ${seuil}px)` soit lu. */
function texteDeChaine(noeud: ts.Node): string | undefined {
  if (ts.isStringLiteral(noeud) || ts.isNoSubstitutionTemplateLiteral(noeud)) return noeud.text
  if (!ts.isTemplateExpression(noeud)) return undefined
  return noeud.head.text + noeud.templateSpans.map((morceau) => '0' + morceau.literal.text).join('')
}

/** Chaînes d'un fichier de code qui emploient la syntaxe d'intervalle (les comparaisons du code ne comptent pas). */
function chainesAIntervalle(chemin: string, texte: string): string[] {
  if (!INTERVALLE.test(texte) && !PARENTHESE_SUBSTITUEE.test(texte)) return []
  const chaines: string[] = []
  const visiter = (noeud: ts.Node): void => {
    const chaine = texteDeChaine(noeud)
    if (chaine !== undefined && INTERVALLE.test(chaine)) chaines.push(chaine)
    ts.forEachChild(noeud, visiter)
  }
  visiter(ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest))
  return chaines
}

/** Listes de requêtes d'un fichier : `@media` d'une feuille, ou chaînes à intervalle d'un fichier de code. */
function requetesDuFichier(chemin: string, texte: string): string[] {
  if (chemin.endsWith('.css')) return listesMedia(texte)
  return chainesAIntervalle(chemin, texte).flatMap((chaine) => (/@media/i.test(chaine) ? listesMedia(chaine) : [chaine]))
}

/** Requêtes des feuilles et du code des dossiers servis au navigateur (les .d.ts n'existent pas à l'exécution). */
function requetesDesSources(): Array<{ fichier: string; liste: string }> {
  return SOURCES.flatMap((dossier) =>
    readdirSync(join(RACINE, dossier), { encoding: 'utf8', recursive: true })
      .filter((chemin) => /\.(?:css|[cm]?[jt]sx?)$/.test(chemin) && !chemin.endsWith('.d.ts'))
      .flatMap((chemin) => {
        const fichier = join(dossier, chemin).replaceAll('\\', '/')
        return requetesDuFichier(fichier, readFileSync(join(RACINE, fichier), 'utf8')).map((liste) => ({ fichier, liste }))
      }),
  )
}

describe('requêtes média lisibles par Safari et iOS antérieurs à 16.4', () => {
  it.each([
    '(width < 48rem)',
    '(width>=900px)',
    '(48rem <= width)',
    '(width = 600px)',
    '(WIDTH < 48rem)',
    'screen and (width >= 64rem)',
    '(min-width: 40rem) and (width < 64rem)',
    '(width < 48rem), (min-width: 40rem) and (width < 64rem)',
  ])('repère « %s », sans requête classique à côté', (liste) => {
    expect(videPourAncienSafari(liste)).toBe(true)
  })

  it.each([
    '(width < 48rem), (max-width: 47.99rem)',
    '(width > 900px), (min-width: 901px)',
    '(pointer: coarse) and (width > 900px), (pointer: coarse) and (min-width: 901px)',
    '(max-width: 768px)',
    '(prefers-reduced-motion: reduce)',
    'print',
  ])('laisse passer « %s »', (liste) => {
    expect(videPourAncienSafari(liste)).toBe(false)
  })

  it('lit les @media d’une feuille, les chaînes et les gabarits du code, pas ses comparaisons', () => {
    const feuille = '@media (width < 48rem), (max-width: 47.99rem) {\n  .a { color: red; }\n}\n@media(width<40rem){.b{color:red}}'
    expect(requetesDuFichier('a.css', feuille)).toEqual(['(width < 48rem), (max-width: 47.99rem)', '(width<40rem)'])
    expect(requetesDuFichier('a.tsx', "const petitEcran = globalThis.matchMedia('(width < 48rem)')")).toEqual(['(width < 48rem)'])
    const constante = "export const REQUETE = '(width <= 900px), (max-width: 900px)'\nif (width < 768) cacher()"
    expect(requetesDuFichier('a.ts', constante)).toEqual(['(width <= 900px), (max-width: 900px)'])
    const gabarits = `matchMedia(\`(width < \${seuil}px)\`)\nmatchMedia(\`(\${seuil}px <= width)\`)\nlog(\`(\${nom} = \${valeur})\`)`
    expect(requetesDuFichier('a.ts', gabarits)).toEqual(['(width < 0px)', '(0px <= width)'])
    const style = 'const css = `.a { font-family: a, b } @media (width < 48rem) { .a { color: red } }`'
    expect(requetesDuFichier('a.tsx', style)).toEqual(['(width < 48rem)'])
  })

  it('aucune feuille ni aucune chaîne des sources ne dépend de la seule syntaxe d’intervalle', () => {
    const requetes = requetesDesSources()
    // La garde lit bien les vrais fichiers : le menu Rétro (feuille, recherche du menu BTP) y figure.
    expect(requetes).toEqual(
      expect.arrayContaining([
        { fichier: 'app/(commun)/pro/dashboard/dashboard-v5.css', liste: '(width < 48rem), (max-width: 47.99rem)' },
        { fichier: 'components/dashboard/V5Sidebar.tsx', liste: '(width < 48rem), (max-width: 47.99rem)' },
      ]),
    )
    expect(requetes.filter(({ liste }) => videPourAncienSafari(liste))).toEqual([])
  })
})
