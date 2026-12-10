import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { DtgPlanPluriannuelModule } from '@/components/administrateur-judiciaire/modules/technique/DtgPlanPluriannuelModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Espace des milliers des montants écrits en dur dans le module (démonstration, exemples de saisie), décision du
 * 02/12/2026, #909 · 5, choix A : l'espace des milliers « reste insécable (un montant ne se coupe jamais en fin de
 * ligne) » dans tous les montants affichés. Ces montants gardaient une espace ordinaire (U+0020), sécable : « 185 000 € »
 * du plan pluriannuel du DTG passait sur deux lignes à 320, 375 et 768 px, « +1 800 € » du courriel de démonstration
 * d'Alfredo même à 1 440 px (mesures dans Chrome). Séparateur attendu : U+00A0, celui de formatEuros. L'espace avant
 * l'unité, d'abord laissée telle quelle, est insécable elle aussi depuis les réponses du référent métier du 09/12/2026
 * (#990 · c3, choix B : espace-avant-unite.test.tsx).
 */

const RACINE = resolve(__dirname, '../..')
const DOSSIERS = ['components/administrateur-judiciaire', 'lib/administrateur-judiciaire']

/** Rend visibles les espaces d'un texte : « ⍽ » pour U+00A0, « ⎵ » pour U+202F, « · » pour l'espace ordinaire. */
const espaces = (texte: string | null | undefined) =>
  (texte ?? '').replaceAll('\u00a0', '⍽').replaceAll('\u202f', '⎵').replaceAll(' ', '·')

/**
 * Montant dont les milliers sont séparés par une espace ordinaire (sécable) : suivi d'une unité monétaire (« € »,
 * « k€ », « EUR », « euros »), ou donné en exemple de saisie (« ex. 1 234,56 »). Les autres nombres groupés (tantièmes,
 * SIRET, IBAN, n° d'immatriculation) ne sont pas des montants.
 */
const MONTANT_SECABLE =
  /(?<!\d)[-+]?\d{1,3}(?: \d{3})+(?:,\d+)?(?=[ \u00a0]?(?:€|k€|EUR\b|euros?\b))|(?<=\bex\. )-?\d{1,3}(?: \d{3})+(?:,\d+)?/g
/** Espace fine insécable U+202F entre deux chiffres : séparateur d'Intl d'avant la décision. */
const FINE_ENTRE_CHIFFRES = /\d\u202f\d/g

function fichiersDuModule(dossier: string, trouves: string[] = []): string[] {
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) fichiersDuModule(chemin, trouves)
    else if (/\.tsx?$/.test(entree.name)) trouves.push(chemin)
  }
  return trouves
}

/** Textes affichables du code (chaînes, gabarits, texte JSX), commentaires exclus, avec leur ligne. */
function textesDuCode(chemin: string): { ligne: number; texte: string }[] {
  const source = ts.createSourceFile(
    chemin,
    readFileSync(chemin, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    chemin.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const textes: { ligne: number; texte: string }[] = []
  const visiter = (noeud: ts.Node) => {
    if (
      ts.isStringLiteral(noeud) ||
      ts.isNoSubstitutionTemplateLiteral(noeud) ||
      ts.isTemplateHead(noeud) ||
      ts.isTemplateMiddle(noeud) ||
      ts.isTemplateTail(noeud) ||
      ts.isJsxText(noeud)
    )
      textes.push({ ligne: source.getLineAndCharacterOfPosition(noeud.getStart(source)).line + 1, texte: noeud.text })
    ts.forEachChild(noeud, visiter)
  }
  visiter(source)
  return textes
}

/** « fichier:ligne « montant » » de chaque montant du code qui correspond au motif. */
function montantsDuCode(motif: RegExp): string[] {
  const trouves: string[] = []
  for (const dossier of DOSSIERS)
    for (const chemin of fichiersDuModule(join(RACINE, dossier)))
      for (const { ligne, texte } of textesDuCode(chemin))
        for (const montant of texte.matchAll(motif))
          trouves.push(`${relative(RACINE, chemin).split('\\').join('/')}:${ligne} « ${espaces(montant[0])} »`)
  return trouves
}

describe('montants écrits en dur dans le code du module', () => {
  it('le motif reconnaît un montant sécable et laisse les autres nombres groupés', () => {
    const correspondances = (texte: string) => Array.from(texte.matchAll(MONTANT_SECABLE), (m) => espaces(m[0]))
    expect(correspondances('Le Méridien 14 200 €, Total 54 000 €.')).toEqual(['14·200', '54·000'])
    expect(correspondances('+1 800 € · -1 240 € · 18 400 € HT · 1 250 k€ · 1 234,56 EUR · 3 000 euros')).toEqual([
      '+1·800',
      '-1·240',
      '18·400',
      '1·250',
      '1·234,56',
      '3·000',
    ])
    expect(correspondances('montant en euros attendu (ex. 1 234,56 ; négatif pour un découvert)')).toEqual(['1·234,56'])
    expect(correspondances('10 000 tantièmes · SIRET 492 118 332 00027 · FR76 3000 6000 0112 · AC1 234 567')).toEqual([])
    expect(correspondances('185\u00a0000 € · -1\u00a0840,00\u00a0€ · ex. 1\u00a0234,56')).toEqual([])
  })

  it('aucun montant n’a d’espace ordinaire (sécable) entre ses milliers', () => {
    expect(montantsDuCode(MONTANT_SECABLE)).toEqual([])
  })

  it('aucun nombre n’a l’espace fine U+202F entre ses chiffres', () => {
    expect(montantsDuCode(FINE_ENTRE_CHIFFRES)).toEqual([])
  })
})

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

function rendre(element: ReactElement) {
  render(
    <ToastContext.Provider value={{ push: vi.fn<ToastApi['push']>(() => undefined), dismiss: vi.fn() }}>
      {element}
    </ToastContext.Provider>,
  )
}

describe('écrans de la démonstration', () => {
  it('plan pluriannuel du DTG : « 185 000 € », « 240 000 € », « 95 000 € » au séparateur U+00A0', () => {
    rendre(<DtgPlanPluriannuelModule />)
    const budgets = Array.from(document.querySelectorAll('td .mono'), (cellule) => espaces(cellule.textContent))
    expect(budgets).toEqual(['185⍽000⍽€', '240⍽000⍽€', '—', '95⍽000⍽€'])
  })

  it('courriel de démonstration d’Alfredo : « +1 800 € sur l’immeuble » au séparateur U+00A0', async () => {
    await act(async () => {
      rendre(<AlfredoCourriersModule />)
    })
    const brouillon = screen.getByText((_, element) => element?.className === 'alf-draft')
    expect(espaces(brouillon.textContent)).toContain('(+1⍽800⍽€·sur·l')
  })
})
