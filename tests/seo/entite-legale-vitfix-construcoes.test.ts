/**
 * Entité légale de Vitfix au Portugal (décision du propriétaire, 06/12/2026) : VITFIX CONSTRUÇÕES, LDA,
 * société par quotas, NIPC 519 618 300. « VITFIX » reste le nom commercial. L'ancienne identité
 * (entrepreneur individuel, son NIF) ne doit plus apparaître sur les pages publiques ni dans le JSON-LD.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PT_NIF_EMPRESA } from '@/lib/constants'
import { validateNif } from '@/lib/nif-pt'
import { ENTITE_PT, NIPC_PT_TEXTE, RAISON_SOCIALE_PT } from '@/lib/seo/entite-pt'

const RACINE = process.cwd()
const lire = (...segments: string[]) => readFileSync(join(RACINE, ...segments), 'utf8')

/** Anciens identifiants de l'entrepreneur individuel (avec et sans espaces). */
const ANCIEN_NIF = /276\s?873\s?297/

function sources(dossier: string): string[] {
  return (readdirSync(join(RACINE, dossier), { recursive: true }) as string[])
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => join(dossier, f))
}

describe('entité légale : VITFIX CONSTRUÇÕES, LDA', () => {
  it('la source unique porte la raison sociale et le NIPC, et le NIPC est un NIF portugais valide', () => {
    expect(RAISON_SOCIALE_PT).toBe('VITFIX CONSTRUÇÕES, LDA')
    expect(PT_NIF_EMPRESA).toBe('519618300')
    expect(NIPC_PT_TEXTE).toBe('519 618 300')
    expect(validateNif(PT_NIF_EMPRESA)).toBe(true)
    expect(ENTITE_PT.legalName).toBe(RAISON_SOCIALE_PT)
    expect(ENTITE_PT.nome).toBe('VITFIX')
    expect(ENTITE_PT.taxID).toBe('PT519618300')
  })

  it('le nœud #business de la coquille racine lit la source unique (plus de valeur en dur)', () => {
    const coquille = lire('components', 'common', 'CoquilleRacine.tsx')
    expect(coquille).toContain('legalName: ENTITE_PT.legalName')
    expect(coquille).toContain('taxID: ENTITE_PT.taxID')
    expect(coquille).not.toMatch(ANCIEN_NIF)
    expect(coquille).not.toContain('Nome Individual')
  })

  it.each([
    ['PT', 'app/pt/avisos-legais/page.tsx'],
    ['PT', 'app/pt/termos/page.tsx'],
    ['FR', 'app/fr/mentions-legales/page.tsx'],
    ['FR', 'app/fr/cgu/page.tsx'],
    ['FR', 'app/fr/attestation-editeur/page.tsx'],
    ['EN', 'app/en/legal-notices/page.tsx'],
    ['EN', 'app/en/terms/page.tsx'],
  ])('%s %s : raison sociale et NIPC lus dans la source unique, pas de NIF ni de forme d\'entrepreneur individuel', (_langue, fichier) => {
    const page = readFileSync(join(RACINE, fichier), 'utf8')
    expect(page).toContain('RAISON_SOCIALE_PT')
    expect(page).toContain('NIPC_PT_TEXTE')
    expect(page).toContain("from '@/lib/seo/entite-pt'")
    expect(page).not.toMatch(ANCIEN_NIF)
    expect(page).not.toContain('Nome Individual')
    expect(page).not.toMatch(/entrepreneur individuel|sole trader/i)
  })

  it('les avis légaux PT indiquent la forme société par quotas et le NIPC', () => {
    const page = lire('app', 'pt', 'avisos-legais', 'page.tsx')
    expect(page).toContain('Sociedade por Quotas (Lda.)')
    expect(page).toContain('<strong>NIPC :</strong>')
    expect(page).toContain('(nome comercial : VITFIX)')
  })

  it('le pied de page PT affiche le NIPC', () => {
    const pied = lire('components', 'common', 'Footer.tsx')
    expect(pied).toContain('NIPC {NIPC_PT_TEXTE}')
    expect(pied).not.toMatch(ANCIEN_NIF)
  })

  it('aucune page publique ni aucun module SEO ne publie l\'ancien NIF', () => {
    const dossiers = ['app/pt', 'app/fr', 'app/en', 'app/es', 'app/nl', 'components/common', 'components/seo', 'lib/seo', 'lib/schemas']
    const fautifs = dossiers
      .flatMap(sources)
      .filter((f) => ANCIEN_NIF.test(readFileSync(join(RACINE, f), 'utf8')))
    expect(fautifs).toEqual([])
    expect(lire('lib', 'constants.ts')).not.toMatch(ANCIEN_NIF)
  })
})
