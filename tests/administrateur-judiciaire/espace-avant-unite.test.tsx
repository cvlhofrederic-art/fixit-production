import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { analyserReleve } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { lignesRelevesImportes } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import {
  DtgPlanPluriannuelModule,
  budgetPluriannuel,
} from '@/components/administrateur-judiciaire/modules/technique/DtgPlanPluriannuelModule'
import type { DtgPptCoproprieteDemo } from '@/components/administrateur-judiciaire/data/dtg-ppt'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import {
  avertissementsContinuite,
  controlerSoldes,
  formaterMontantMineur,
  type ReleveCompte,
} from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import type { ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { controlerFacture, lireFacture } from '@/lib/administrateur-judiciaire/domain/imputation-facture'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Espace insécable avant l'unité (« € », « k€ », « EUR »), réponses du référent métier du 09/12/2026, #990 · c3, choix B :
 * « une espace insécable aussi avant l'unité, partout où elle manque ». #990 n'avait rendu insécable que l'espace des
 * milliers : l'espace entre le nombre et son unité restait ordinaire (sécable) dans les montants écrits en dur, ceux des
 * relevés lus, le budget pluriannuel du DTG et les anomalies d'une facture lue. La ligne pouvait se couper juste avant
 * « € » : « (+1 800 » en fin de ligne, « € sur l'immeuble) » au début de la suivante (brouillon d'Alfredo, fenêtre de
 * 1 216 px), « 185 000 » puis « € » (DTG sur tablette). Espace attendue : U+00A0, celle que formatEuros met déjà avant
 * « € ». Les montants mis en forme par formatEuros et formatEurosCentimes l'avaient déjà : inchangés.
 */

const RACINE = resolve(__dirname, '../..')
const DOSSIERS = ['components/administrateur-judiciaire', 'lib/administrateur-judiciaire']

/** Rend visibles les espaces d'un texte : « ⍽ » pour U+00A0, « ⎵ » pour U+202F, « · » pour l'espace ordinaire. */
const espaces = (texte: string | null | undefined) =>
  (texte ?? '').replaceAll('\u00a0', '⍽').replaceAll('\u202f', '⎵').replaceAll(' ', '·')

/** Chiffre suivi d'une espace ordinaire ou fine, puis d'une unité monétaire : la ligne peut se couper avant l'unité. */
const UNITE_SECABLE = /\d[ \u202f](?:€|k€|EUR\b)/g
/** Morceau de texte qui suit une valeur calculée (« ${montant} € », « + ' €' ») et commence par une espace sécable et une unité. */
const DEBUT_UNITE_SECABLE = /^[ \u202f](?:€|k€|EUR\b)/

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

/** « fichier:ligne « extrait » » de chaque texte du code du module retenu par `retenir`. */
function textesRetenus(retenir: (texte: string) => string[]): string[] {
  const trouves: string[] = []
  for (const dossier of DOSSIERS)
    for (const chemin of fichiersDuModule(join(RACINE, dossier)))
      for (const { ligne, texte } of textesDuCode(chemin))
        for (const extrait of retenir(texte))
          trouves.push(`${relative(RACINE, chemin).split('\\').join('/')}:${ligne} « ${espaces(extrait)} »`)
  return trouves
}

const unitesSecables = (texte: string) => Array.from(texte.matchAll(UNITE_SECABLE), (m) => m[0])
const debutsSecables = (texte: string) => (DEBUT_UNITE_SECABLE.test(texte) ? [texte.slice(0, 4)] : [])

describe('textes écrits dans le code du module', () => {
  it('les motifs reconnaissent une unité précédée d’une espace sécable, et elle seule', () => {
    expect(unitesSecables('18 400 € HT · 1 250 k€ · 1 234,56 EUR · 0 € · 90,00 € · 120 €/h').map(espaces)).toEqual([
      '0·€',
      '0·k€',
      '6·EUR',
      '0·€',
      '0·€',
      '0·€',
    ])
    expect(unitesSecables('185\u00a0000\u00a0€ · 1\u00a0250\u00a0k€ · 1\u00a0234,56\u00a0EUR · Montant (€) · EURO')).toEqual([])
    expect(debutsSecables(' €')).toEqual([' €'])
    expect(debutsSecables(' k€')).toEqual([' k€'])
    expect(debutsSecables(' €/h')).toEqual([' €/h'])
    expect(debutsSecables('\u00a0€')).toEqual([])
    expect(debutsSecables(' € ')).toEqual([' € '])
  })

  it('aucun nombre n’est séparé de son unité par une espace sécable (montants écrits en dur, exemples de saisie)', () => {
    expect(textesRetenus(unitesSecables)).toEqual([])
  })

  it('aucune unité n’est accolée à un montant calculé par une espace sécable (« ${montant} € », « + \' €\' »)', () => {
    expect(textesRetenus(debutsSecables)).toEqual([])
  })
})

describe('montants calculés par le module avec leur propre unité', () => {
  it('relevés lus (formaterMontantMineur) : « 1 234 567,89 EUR », « 175 000 XPF », insécable avant la devise', () => {
    expect(espaces(formaterMontantMineur(123_456_789, 2, 'EUR'))).toBe('1⍽234⍽567,89⍽EUR')
    expect(espaces(formaterMontantMineur(-5, 2, 'EUR'))).toBe('-0,05⍽EUR')
    expect(espaces(formaterMontantMineur(175_000, 0, 'XPF'))).toBe('175⍽000⍽XPF')
    expect(espaces(formaterMontantMineur(750_375, 3, 'TND'))).toBe('750,375⍽TND')
  })

  it('motif d’un relevé refusé et avertissement de continuité : insécable avant « EUR »', () => {
    const motif = controlerSoldes({
      soldeOuvertureMineur: 150_000,
      soldeClotureMineur: 400_000,
      devise: 'EUR',
      decimales: 2,
      mouvements: [{ montantMineur: 184_000 }],
    })
    expect(espaces(motif)).toBe(
      'ancien·solde·1⍽500,00⍽EUR·+·mouvements·1⍽840,00⍽EUR·=·3⍽340,00⍽EUR,·mais·nouveau·solde·annoncé·4⍽000,00⍽EUR·(écart·660,00⍽EUR).',
    )
    const releve = (rang: number, ouverture: number, cloture: number) =>
      ({
        rang,
        compte: { iban: 'FR7612345000100001234567849', rib: null, autreIdentifiant: null, titulaire: null },
        devise: 'EUR',
        decimales: 2,
        dateOuverture: '2026-10-01',
        dateCloture: '2026-10-31',
        soldeOuvertureMineur: ouverture,
        soldeClotureMineur: cloture,
      }) as unknown as ReleveCompte
    const [avertissement] = avertissementsContinuite([releve(1, 0, 150_000), releve(2, 120_000, 120_000)])
    expect(espaces(avertissement)).toContain('ancien·solde·1⍽200,00⍽EUR·différent·du·nouveau·solde·1⍽500,00⍽EUR·du·relevé')
  })

  it('« Relevés lus » de l’analyse d’un relevé : « 1 250,00 € », insécable avant « € »', () => {
    const cfonb = readFileSync(join(__dirname, 'fixtures', 'releves', 'releve-nominal.cfonb120.txt'), 'latin1')
      .replaceAll('\r\n', '\n')
      .split('\n')
      .filter((ligne) => !ligne.includes('00087654321'))
      .join('\n')
    const analyse = analyserReleve({
      texte: cfonb,
      compte: { id: 'B1', iban: 'FR7612345000100001234567849' },
      lignesBanque: [],
      personnes: [],
    })
    expect([analyse.releves[0].ancienSolde, analyse.releves[0].nouveauSolde].map(espaces)).toEqual(['1⍽250,00⍽€', '472,94⍽€'])
  })

  it('liste des relevés importés : « 1 000,00 € », « -25,50 € », insécable avant « € »', () => {
    const releve: ReleveImporte & { createdAt: string } = {
      id: 'R1',
      coproprieteId: 'C2',
      banqueId: 'B1',
      format: 'cfonb120',
      rang: 1,
      decimales: 2,
      nombreMouvements: 12,
      nombreMouvementsRepris: 12,
      dateImport: '2026-11-20',
      createdAt: '2026-11-20T10:00:00.000Z',
      compte: { iban: 'FR7612345000100001234567849', rib: null, autreIdentifiant: null, titulaire: null },
      devise: 'EUR',
      identifiant: null,
      numeroSequence: null,
      dateOuverture: '2026-10-01',
      dateCloture: '2026-10-31',
      soldeOuvertureMineur: 100_000,
      soldeClotureMineur: -2_550,
      totalCreditsMineur: 0,
      totalDebitsMineur: 0,
    }
    const [ligne] = lignesRelevesImportes([releve], [])
    expect([ligne.ancienSolde, ligne.nouveauSolde].map(espaces)).toEqual(['1⍽000,00⍽€', '-25,50⍽€'])
  })

  it('budget pluriannuel du DTG : « 520 k€ », « 1 250 k€ », insécable avant « k€ »', () => {
    const ligne = (budget: string): DtgPptCoproprieteDemo => ['Copro', 'Réalisé (2024)', '10 ans', budget, 'approuvé']
    expect(espaces(budgetPluriannuel([ligne('185 000 €'), ligne('240 000 €'), ligne('—'), ligne('95 000 €')]))).toBe('520⍽k€')
    expect(espaces(budgetPluriannuel([ligne('900 000 €'), ligne('349 600 €')]))).toBe('1⍽250⍽k€')
  })

  it('anomalies d’une facture lue : « HT 1 840,00 € + TVA 184,00 € ≠ TTC 2 100,00 €. », insécable avant « € »', () => {
    const lue = {
      ...lireFacture('Facture n° F-1 du 14/09/2026\nSIRET 123 456 789 00012'),
      htCentimes: 184_000,
      tauxTva: 20,
      tvaCentimes: 18_400,
      ttcCentimes: 210_000,
    }
    const messages = controlerFacture(lue).map((anomalie) => espaces(anomalie.message))
    expect(messages).toContain('HT·1⍽840,00⍽€·+·TVA·184,00⍽€·≠·TTC·2⍽100,00⍽€.')
    expect(messages).toContain('TVA·184,00⍽€·≠·20·%·de·1⍽840,00⍽€.')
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

describe('écrans de la démonstration (captures 990-6 et 990-7)', () => {
  it('plan pluriannuel du DTG : « 185 000 € », « 240 000 € », « 95 000 € », insécable avant « € »', () => {
    rendre(<DtgPlanPluriannuelModule />)
    const budgets = Array.from(document.querySelectorAll('td .mono'), (cellule) => espaces(cellule.textContent))
    expect(budgets).toEqual(['185⍽000⍽€', '240⍽000⍽€', '—', '95⍽000⍽€'])
  })

  it('brouillon d’Alfredo : « 340 € » et « (+1 800 € sur l’immeuble) », le montant et « € » restent ensemble', async () => {
    await act(async () => {
      rendre(<AlfredoCourriersModule />)
    })
    const brouillon = espaces(screen.getByText((_, element) => element?.className === 'alf-draft').textContent)
    expect(brouillon).toContain('régularisation·de·340⍽€·correspond')
    expect(brouillon).toContain('(+1⍽800⍽€·sur·l')
  })
})
