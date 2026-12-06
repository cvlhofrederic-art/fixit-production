// Garde : une requête média à syntaxe d'intervalle (`width < 48rem`) porte aussi sa forme classique (`max-width: …`)
// dans la même liste, dans les feuilles (app/, components/, lib/, hooks/) comme dans les chaînes du code (matchMedia,
// constantes de requêtes). Safari et iOS antérieurs à 16.4 ne connaissent pas cette syntaxe : la requête y vaut
// « not all », et ce qu'elle garde est ignoré. Next 16 vise Safari 16.4 et plus
// (next/dist/shared/lib/modern-browserslist-target.js) : la construction laisse nos requêtes telles quelles, alors que
// Tailwind sert ses propres variantes (`md:`) en min-width. Défaut constaté le 06/12/2026 : sur ces téléphones, le menu
// Rétro (dashboard-v5.css, V5Sidebar.tsx) ne se réduisait plus, et son voile couvrait le menu ouvert. jsdom n'applique
// pas les requêtes média : ce défaut ne se voit qu'en lisant les sources.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'

const RACINE = resolve(__dirname, '../..')
/** Dossiers dont les feuilles et le code partent vers le navigateur. */
const SOURCES = ['app', 'components', 'lib', 'hooks']
const DIMENSION = String.raw`(?:(?:device-)?(?:width|height)|aspect-ratio|resolution)`
/** Condition à intervalle : `(width < 48rem)`, `(width>=900px)`, `(48rem <= width)`. */
const INTERVALLE = new RegExp(String.raw`\(\s*(?:${DIMENSION}\s*[<>]|[\d.]+[a-z%]*\s*[<>]=?\s*${DIMENSION}\b)`)
/** Condition classique : `(max-width: 47.99rem)`, `(min-width: 901px)`. */
const CLASSIQUE = /\(\s*(?:min|max)-[a-z-]+\s*:/

/** Vrai si la liste emploie la syntaxe d'intervalle sans forme classique : elle ne vaut rien sur ces Safari. */
const videPourAncienSafari = (liste: string) => INTERVALLE.test(liste) && !CLASSIQUE.test(liste)

/** Chaînes d'un fichier de code qui emploient la syntaxe d'intervalle (les comparaisons du code ne comptent pas). */
function chainesAIntervalle(chemin: string, texte: string): string[] {
  if (!INTERVALLE.test(texte)) return []
  const chaines: string[] = []
  const visiter = (noeud: ts.Node): void => {
    if ((ts.isStringLiteral(noeud) || ts.isNoSubstitutionTemplateLiteral(noeud)) && INTERVALLE.test(noeud.text)) {
      chaines.push(noeud.text)
    }
    ts.forEachChild(noeud, visiter)
  }
  visiter(ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest))
  return chaines
}

/** Listes de requêtes d'un fichier : `@media` d'une feuille, ou chaînes à intervalle d'un fichier de code. */
function requetesDuFichier(chemin: string, texte: string): string[] {
  if (!chemin.endsWith('.css')) return chainesAIntervalle(chemin, texte)
  return [...texte.matchAll(/@media\s+([^{;]+?)\s*\{/g)].map((m) => m[1].trim())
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
  it.each(['(width < 48rem)', '(width>=900px)', '(48rem <= width)', 'screen and (width >= 64rem)'])(
    'repère « %s », sans forme classique',
    (liste) => {
      expect(videPourAncienSafari(liste)).toBe(true)
    },
  )

  it.each([
    '(width < 48rem), (max-width: 47.99rem)',
    '(width > 900px), (min-width: 901px)',
    '(max-width: 768px)',
    '(prefers-reduced-motion: reduce)',
    'print',
  ])('laisse passer « %s »', (liste) => {
    expect(videPourAncienSafari(liste)).toBe(false)
  })

  it('lit les @media d’une feuille, et les chaînes du code, pas ses comparaisons', () => {
    expect(requetesDuFichier('a.css', '@media (width < 48rem), (max-width: 47.99rem) {\n  .a { color: red; }\n}')).toEqual([
      '(width < 48rem), (max-width: 47.99rem)',
    ])
    expect(requetesDuFichier('a.tsx', "const petitEcran = globalThis.matchMedia('(width < 48rem)')")).toEqual(['(width < 48rem)'])
    const constante = "export const REQUETE = '(width <= 900px), (max-width: 900px)'\nif (width < 768) cacher()"
    expect(requetesDuFichier('a.ts', constante)).toEqual(['(width <= 900px), (max-width: 900px)'])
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
