// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Gardes de sources de l'envoi à l'IA (décision du 18/12/2026 : pseudonymes posés dans le navigateur, le serveur ne
 * voit plus les noms). Elles lisent les fichiers du dépôt :
 * 1. un seul fichier du module appelle les routes d'IA : ia/envoi-ia.ts, qui pose les pseudonymes avant tout envoi ;
 * 2. deux fichiers seulement importent `posterIA`, ceux qui contrôlent d'abord le niveau d'IA du cabinet ;
 * 3. aucune route du module n'importe le module des pseudonymes ni la lecture des noms de la base ;
 * 4. la couche d'envoi n'importe ni journal ni Sentry (rien de ce qu'elle manipule ne doit y partir).
 */

const RACINE = process.cwd()
const ENVOI = 'lib/administrateur-judiciaire/ia/envoi-ia.ts'

function fichiers(dossier: string): string[] {
  return readdirSync(path.join(RACINE, dossier), { withFileTypes: true }).flatMap((entree) => {
    const chemin = `${dossier}/${entree.name}`
    if (entree.isDirectory()) return fichiers(chemin)
    return /\.tsx?$/.test(entree.name) ? [chemin] : []
  })
}

const lire = (chemin: string) => readFileSync(path.join(RACINE, chemin), 'utf8')

/** Adresse d'une route d'IA du module écrite comme une chaîne (un commentaire qui cite le dossier `app/api/…` n'en est pas une). */
const appelleUneRouteIA = (source: string) => /['"`]\/api\/administrateur-judiciaire\/(?:agent|outils)\b/.test(source)

/** Import de `posterIA` : par son nom (renommé ou non), par `* as`, réexport ou import dynamique ; un import de types n'en est pas un. */
const importePosterIA = (source: string) =>
  /(?:import|export)\s+(?:\{[^}]*\bposterIA\b[^}]*\}|\*(?:\s+as\s+\w+)?)\s+from\s+['"][^'"]*\/envoi-ia['"]/.test(source) ||
  /import\(\s*['"][^'"]*\/envoi-ia['"]/.test(source)

/** Import (statique ou dynamique) d'un module dont le chemin finit par l'un de ces noms. */
const importe = (source: string, modules: readonly string[]) =>
  [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].some(([, chemin]) => modules.some((nom) => chemin === nom || chemin.endsWith(`/${nom}`)))

describe('garde d’envoi à l’IA', () => {
  it('les détecteurs reconnaissent une infraction (sinon les gardes ne prouveraient rien)', () => {
    expect(appelleUneRouteIA("await fetch('/api/administrateur-judiciaire/agent', {})")).toBe(true)
    expect(appelleUneRouteIA('const url = `/api/administrateur-judiciaire/outils`')).toBe(true)
    expect(appelleUneRouteIA(' * (Claude, via app/api/administrateur-judiciaire/agent). Le contexte')).toBe(false)
    expect(appelleUneRouteIA("fetch('/api/administrateur-judiciaire/agenda')")).toBe(false)
    expect(importe("import { pseudonymiserNoms } from '@/lib/administrateur-judiciaire/ia/pseudonymes'", ['ia/pseudonymes'])).toBe(true)
    expect(importe("const m = await import('../../../../lib/administrateur-judiciaire/db/noms-connus')", ['db/noms-connus'])).toBe(true)
    expect(importe("import { porteLeMarqueur } from '@/lib/administrateur-judiciaire/ia/format-pseudonymes'", ['ia/pseudonymes'])).toBe(false)
    expect(importe("import * as Sentry from '@sentry/nextjs'", ['@sentry/nextjs', 'lib/logger'])).toBe(true)
    expect(importePosterIA("import { EnvoiAnnule, posterIA as envoyer } from '@/lib/administrateur-judiciaire/ia/envoi-ia'")).toBe(true)
    expect(importePosterIA("import {\n  type Confirmer,\n  posterIA,\n} from '../ia/envoi-ia'")).toBe(true)
    expect(importePosterIA("import * as envoi from './envoi-ia'")).toBe(true)
    expect(importePosterIA("export { posterIA } from './envoi-ia'")).toBe(true)
    expect(importePosterIA("const { posterIA } = await import('@/lib/administrateur-judiciaire/ia/envoi-ia')")).toBe(true)
    expect(importePosterIA("import { EnvoiAnnule, type Confirmer } from '@/lib/administrateur-judiciaire/ia/envoi-ia'")).toBe(false)
  })

  it('seule la couche d’envoi appelle les routes d’IA du module', () => {
    const sources = [...fichiers('components/administrateur-judiciaire'), ...fichiers('lib/administrateur-judiciaire')]
    expect(sources).toContain(ENVOI)
    expect(sources.filter((chemin) => appelleUneRouteIA(lire(chemin)))).toEqual([ENVOI])
  })

  it('posterIA n’est importé que par useAgentIA.ts et appelOutilIA.ts, qui contrôlent d’abord le niveau d’IA du cabinet', () => {
    const sources = ['app', 'components', 'hooks', 'lib'].flatMap(fichiers)
    expect(sources.filter((chemin) => importePosterIA(lire(chemin))).sort()).toEqual([
      'components/administrateur-judiciaire/modules/agents-ia/useAgentIA.ts',
      'components/administrateur-judiciaire/modules/outils-ia/appelOutilIA.ts',
    ])
  })

  it('aucune route du module n’importe les pseudonymes ni la lecture des noms de la base', () => {
    const routes = fichiers('app/api/administrateur-judiciaire')
    expect(routes).toEqual(expect.arrayContaining(['app/api/administrateur-judiciaire/agent/route.ts', 'app/api/administrateur-judiciaire/outils/route.ts']))
    expect(routes.filter((chemin) => importe(lire(chemin), ['ia/pseudonymes', 'db/noms-connus', 'ia/envoi-ia']))).toEqual([])
  })

  it('la couche d’envoi n’importe ni journal ni Sentry, et n’écrit rien dans la console', () => {
    const source = lire(ENVOI)
    expect(importe(source, ['lib/logger', '@sentry/nextjs', '@sentry/browser', '@sentry/react'])).toBe(false)
    expect(source).not.toMatch(/\bconsole\s*\.\s*\w/)
  })
})
