/**
 * Entité légale de Vitfix au Portugal (décision du propriétaire, 06/12/2026) : VITFIX CONSTRUÇÕES, LDA,
 * société par quotas, NIPC 519 618 300. « VITFIX » reste le nom commercial. L'ancienne identité
 * (entrepreneur individuel, son NIF, « Vitfix SAS ») ne doit plus apparaître sur les pages publiques,
 * dans les fichiers lus par les moteurs d'IA ni dans le JSON-LD.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PT_NIF_EMPRESA } from '@/lib/constants'
import { validateNif } from '@/lib/nif-pt'
import {
  ADRESSE_PT_TEXTE, CAPITAL_SOCIAL_PT_TEXTE, CONSERVATORIA_PT_TEXTE, DATA_CONSTITUICAO_PT, ENTITE_PT, FORME_JURIDIQUE_PT,
  NIPC_PT_TEXTE, RAISON_SOCIALE_PT, SEDE_REGISTADA_PT_TEXTE,
} from '@/lib/seo/entite-pt'

const RACINE = process.cwd()
const lire = (...segments: string[]) => readFileSync(join(RACINE, ...segments), 'utf8')

/** Ancien NIF de l'entrepreneur individuel (avec et sans espaces). */
const ANCIEN_NIF = /276\s?873\s?297/
/** Ancien éditeur inexact (ni SAS ni France) qui traînait dans llms.txt et la feuille de style d'impression. */
const ANCIEN_EDITEUR = /Vitfix SAS/i

/**
 * Pages dont l'identité reste volontairement à l'ancienne valeur, en attendant la décision du propriétaire :
 * l'attestation d'éditeur FR est un document daté du 05/05/2026, signé à Aix-en-Provence, version 1.0 ;
 * changer l'éditeur sans changer la date, le signataire et la version reviendrait à antidater un document.
 * La société ne s'oblige que « com a intervenção de 2 gerentes » (certidão permanente) : la version 1.1 est une
 * déclaration que les deux gérants doivent faire eux-mêmes, pas un texte à rédiger à leur place.
 */
const A_TRANCHER_PAR_LE_PROPRIETAIRE = ['app/fr/attestation-editeur/page.tsx']

function sources(dossier: string, extensions: RegExp): string[] {
  return (readdirSync(join(RACINE, dossier), { recursive: true }) as string[])
    .filter((f) => extensions.test(f))
    .map((f) => `${dossier}/${f}`.replaceAll('\\', '/'))
    .filter((f) => statSync(join(RACINE, f)).isFile())
}

describe('entité légale : VITFIX CONSTRUÇÕES, LDA', () => {
  it('la source unique porte la raison sociale, la forme et le NIPC, et le NIPC est un NIF portugais valide', () => {
    expect(RAISON_SOCIALE_PT).toBe('VITFIX CONSTRUÇÕES, LDA')
    expect(FORME_JURIDIQUE_PT).toBe('Sociedade por Quotas')
    expect(PT_NIF_EMPRESA).toBe('519618300')
    expect(NIPC_PT_TEXTE).toBe('519 618 300')
    expect(validateNif(PT_NIF_EMPRESA)).toBe(true)
    expect(ENTITE_PT.legalName).toBe(RAISON_SOCIALE_PT)
    expect(ENTITE_PT.nome).toBe('VITFIX')
    expect(ENTITE_PT.taxID).toBe('PT519618300')
  })

  // Données de la certidão permanente (registo comercial, constituição du 08/09/2026).
  it('les mentions du registre commercial reprennent la certidão permanente', () => {
    expect(SEDE_REGISTADA_PT_TEXTE).toBe('Avenida Doutor Artur de Melo e Castro, 109, Bloco B, 6.º Dto. Frente, 4630-204 Marco de Canaveses')
    expect(CAPITAL_SOCIAL_PT_TEXTE).toBe('5.000,00 €')
    expect(CONSERVATORIA_PT_TEXTE).toBe('Conservatória do Registo Predial/Comercial de Odivelas')
    expect(DATA_CONSTITUICAO_PT).toBe('2026-09-08')
    expect(ENTITE_PT.foundingDate).toBe('2026-09-08')
    // L'adresse postale courte (JSON-LD, annuaires) n'est pas le siège inscrit : elle en est le préfixe de rue.
    expect(ADRESSE_PT_TEXTE).toBe('Av. Dr. Artur Melo e Castro 109, 4630-204 Marco de Canaveses')
    expect(SEDE_REGISTADA_PT_TEXTE).toContain('4630-204 Marco de Canaveses')
  })

  it('les CGU et termos nomment la société éditrice et portent la date de la mise à jour (plus le 1er janvier 2026)', () => {
    for (const [locale, ancienne] of [['fr', '1er janvier 2026'], ['pt', '1 de janeiro de 2026']] as const) {
      const cgu = (JSON.parse(lire('locales', `${locale}.json`)) as { cgu: { lastUpdate: string; preamble: { p1: string } } }).cgu
      expect(cgu.preamble.p1).toContain(RAISON_SOCIALE_PT)
      expect(cgu.lastUpdate).toContain('2026')
      expect(cgu.lastUpdate).not.toContain(ancienne)
    }
  })

  it('le nœud #business de la coquille racine lit la source unique (plus de valeur en dur)', () => {
    const coquille = lire('components', 'common', 'CoquilleRacine.tsx')
    expect(coquille).toContain('legalName: ENTITE_PT.legalName')
    expect(coquille).toContain('taxID: ENTITE_PT.taxID')
    // Le JSON-LD disait « 2024 » (création de l'entrepreneur individuel) ; la société date du 08/09/2026.
    expect(coquille).toContain('foundingDate: ENTITE_PT.foundingDate')
    expect(coquille).not.toContain("foundingDate: '2024'")
    expect(coquille).not.toMatch(ANCIEN_NIF)
    expect(coquille).not.toContain('Nome Individual')
  })

  // Les jetons JSX avec accolades : l'import seul ne suffit pas, la valeur doit être rendue dans la page.
  it.each([
    ['PT', 'app/pt/avisos-legais/page.tsx'],
    ['PT', 'app/pt/termos/page.tsx'],
    ['FR', 'app/fr/mentions-legales/page.tsx'],
    ['FR', 'app/fr/cgu/page.tsx'],
    ['EN', 'app/en/legal-notices/page.tsx'],
    ['EN', 'app/en/terms/page.tsx'],
  ])('%s %s : la raison sociale et le NIPC sont rendus depuis la source unique, sans ancienne identité', (_langue, fichier) => {
    const page = readFileSync(join(RACINE, fichier), 'utf8')
    expect(page).toContain('{RAISON_SOCIALE_PT}')
    expect(page).toContain('{NIPC_PT_TEXTE}')
    expect(page).toContain("from '@/lib/seo/entite-pt'")
    expect(page).not.toMatch(ANCIEN_NIF)
    expect(page).not.toContain('Nome Individual')
    expect(page).not.toMatch(/entrepreneur individuel|sole trader/i)
  })

  it.each([
    ['PT', 'app/pt/avisos-legais/page.tsx', '<strong>Sede :</strong> {SEDE_REGISTADA_PT_TEXTE}', '{FORME_JURIDIQUE_PT} (Lda.)'],
    ['FR', 'app/fr/mentions-legales/page.tsx', '<strong>Siège social :</strong> {SEDE_REGISTADA_PT_TEXTE}', '{FORME_JURIDIQUE_PT} (société à responsabilité limitée de droit portugais)'],
    ['EN', 'app/en/legal-notices/page.tsx', '<strong>Headquarters:</strong> {SEDE_REGISTADA_PT_TEXTE}', '{FORME_JURIDIQUE_PT} (Portuguese private limited company)'],
  ])('%s : les avis légaux donnent le siège inscrit (plus « Portugal » seul), le registre, le capital, la forme et le nom commercial', (_langue, fichier, siege, forme) => {
    const page = readFileSync(join(RACINE, fichier), 'utf8')
    expect(page).toContain(siege)
    expect(page).toContain(forme)
    expect(page).toContain('{CONSERVATORIA_PT_TEXTE}')
    expect(page).toContain('{CAPITAL_SOCIAL_PT_TEXTE}')
    expect(page).toMatch(/nome comercial : VITFIX|nom commercial : VITFIX|trade name: VITFIX/)
  })

  it('le pied de page PT affiche le NIPC', () => {
    const pied = lire('components', 'common', 'Footer.tsx')
    expect(pied).toContain('NIPC {NIPC_PT_TEXTE}')
    expect(pied).not.toMatch(ANCIEN_NIF)
  })

  it('llms.txt nomme le bon éditeur', () => {
    const llms = lire('public', 'llms.txt')
    expect(llms).toContain('Éditeur : VITFIX CONSTRUÇÕES, LDA (Portugal)')
    expect(llms).not.toMatch(ANCIEN_EDITEUR)
  })

  it('aucune surface publique (app, public, locales, composants et modules SEO) ne publie l\'ancien NIF ni l\'ancien éditeur', () => {
    const texte = /\.(ts|tsx|css|txt|md|json|xml|html)$/
    const fichiers = [
      ...sources('app', texte),
      ...sources('public', texte),
      ...sources('locales', texte),
      ...sources('components/common', texte),
      ...sources('components/seo', texte),
      ...sources('lib/seo', texte),
      ...sources('lib/schemas', texte),
      'lib/constants.ts',
    ].filter((f) => !A_TRANCHER_PAR_LE_PROPRIETAIRE.includes(f))

    const nif = fichiers.filter((f) => ANCIEN_NIF.test(readFileSync(join(RACINE, f), 'utf8')))
    const editeur = fichiers.filter((f) => ANCIEN_EDITEUR.test(readFileSync(join(RACINE, f), 'utf8')))
    expect({ nif, editeur }).toEqual({ nif: [], editeur: [] })
  })

  it('les pages laissées à la décision du propriétaire existent toujours (sinon retirer l\'exception)', () => {
    for (const f of A_TRANCHER_PAR_LE_PROPRIETAIRE) {
      expect(() => readFileSync(join(RACINE, f), 'utf8')).not.toThrow()
    }
  })
})
