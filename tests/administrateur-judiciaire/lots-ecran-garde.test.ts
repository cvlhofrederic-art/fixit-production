import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { espaces, textesDuCode } from './aide-espaces'

/**
 * Garde des textes de l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026), hors commentaires :
 * aucun nom de rôle interne dans un texte affiché (garde J75), aucune couleur en dur, aucune feuille de style dans le
 * dossier de l'écran, et toute phrase qui cite un article finit, dans le même texte, par « Ce n’est pas un avis
 * juridique ». Dernier essai : espaces insécables dans les guillemets et avant les signes doubles (décision du 22/12/2026,
 * point Q45).
 */

const RACINE = process.cwd()
const DOSSIER_ECRAN = 'components/administrateur-judiciaire/modules/patrimoine/lots'
const FICHIERS_ECRAN = [
  ...readdirSync(join(RACINE, DOSSIER_ECRAN)).map((nom) => `${DOSSIER_ECRAN}/${nom}`),
  'components/administrateur-judiciaire/modules/finances/appels/RepriseFiches.tsx',
  'components/administrateur-judiciaire/modules/finances/appels/reprise-fiches.ts',
]
const FICHIERS_DOMAINE = [
  'lib/administrateur-judiciaire/domain/saisie-lots.ts',
  'lib/administrateur-judiciaire/domain/saisie-cles.ts',
  'lib/administrateur-judiciaire/domain/rattachement-lot.ts',
  'lib/administrateur-judiciaire/domain/annulation-rattachement.ts',
  'lib/administrateur-judiciaire/db/lots.ts',
]

/** Source sans ses commentaires (blocs, lignes, commentaires JSX). */
const sansCommentaires = (source: string): string =>
  source
    .replaceAll(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replaceAll(/\/\*[\s\S]*?\*\//g, '')
    .replaceAll(/^\s*\/\/.*$/gm, '')

const lire = (chemin: string): string => sansCommentaires(readFileSync(join(RACINE, chemin), 'utf-8'))

/** Textes entre apostrophes, guillemets ou accents graves, et textes JSX, d'une source sans commentaires. */
const textesDe = (source: string): string[] => [
  ...[...source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? ''),
  ...[...source.matchAll(/>([^<>{}]+)</g)].map((m) => m[1]),
]

describe('garde des textes de l’écran Lots', () => {
  it('chaque fichier gardé est bien lu', () => {
    expect(FICHIERS_ECRAN.length).toBeGreaterThanOrEqual(9)
    for (const chemin of [...FICHIERS_ECRAN, ...FICHIERS_DOMAINE]) expect(lire(chemin).length, chemin).toBeGreaterThan(400)
  })

  it('aucune feuille de style dans le dossier de l’écran', () => {
    expect(readdirSync(join(RACINE, DOSSIER_ECRAN)).filter((nom) => /\.(css|scss)$/.test(nom))).toEqual([])
  })

  it.each([...FICHIERS_ECRAN, ...FICHIERS_DOMAINE])('%s : aucun nom de rôle interne, aucune couleur en dur', (chemin) => {
    const source = lire(chemin)
    expect(source).not.toMatch(/r[ée]f[ée]rent\s+m[ée]tier/i)
    expect(source).not.toMatch(/responsable\s+du\s+projet/i)
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(source).not.toMatch(/\brgba?\(/i)
  })

  it.each([...FICHIERS_ECRAN, ...FICHIERS_DOMAINE])('%s : un texte qui cite un article finit par la réserve', (chemin) => {
    for (const texte of textesDe(lire(chemin)))
      if (/\bart\.|\barticle\b/i.test(texte)) expect(texte.trimEnd(), `${chemin} : ${texte}`).toMatch(/Ce n’est pas un avis juridique\.?$/)
  })

  // Les deux fichiers de la reprise des fiches gardent leurs textes d'origine, repris tels quels de l'écran des appels.
  it.each([...FICHIERS_ECRAN.filter((chemin) => chemin.startsWith(DOSSIER_ECRAN)), ...FICHIERS_DOMAINE])(
    '%s : espaces insécables dans les guillemets et avant les signes doubles',
    (chemin) => {
      const secables = textesDuCode(join(RACINE, chemin)).filter(({ texte }) => /« | [:;?!»]/.test(texte))
      expect(secables.map(({ ligne, texte }) => `${ligne} ${espaces(texte)}`)).toEqual([])
    },
  )
})
