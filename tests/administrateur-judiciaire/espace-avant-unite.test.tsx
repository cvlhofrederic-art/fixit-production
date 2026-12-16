import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { analyserReleve } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { lignesRelevesImportes } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import type { ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { extraitsDuCode, espaces, preparerBaseDemo, rendre } from './aide-espaces'

/**
 * Espace insécable avant l'unité (« € », « k€ », « EUR »), réponses du référent métier du 09/12/2026, #990 · c3, choix B :
 * « une espace insécable aussi avant l'unité, partout où elle manque ». #990 n'avait rendu insécable que l'espace des
 * milliers : l'espace entre le nombre et son unité restait ordinaire (sécable) dans les montants écrits en dur, ceux des
 * relevés lus, le budget pluriannuel du DTG et les anomalies d'une facture lue. La ligne pouvait se couper juste avant
 * « € » : « (+1 800 » en fin de ligne, « € sur l'immeuble) » au début de la suivante (brouillon d'Alfredo, fenêtre de
 * 1 216 px), « 185 000 » puis « € » (DTG sur tablette). Espace attendue : U+00A0, celle que formatEuros met déjà avant
 * « € ». Les montants mis en forme par formatEuros et formatEurosCentimes l'avaient déjà : inchangés.
 */

/** Chiffre suivi d'une espace ordinaire ou fine, puis d'une unité monétaire (ou « k » et « € » séparés, comme au tableau de bord) : la ligne peut se couper avant l'unité. */
const UNITE_SECABLE = /\d[ \u202f](?:€|k€|EUR\b)|(?<=\bk)[ \u202f]€/g
/** Morceau de texte qui suit une valeur calculée (« ${montant} € », « + ' €' ») et commence par une espace sécable et une unité. */
const DEBUT_UNITE_SECABLE = /^[ \u202f](?:€|k€|EUR\b)/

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
    expect(unitesSecables('65 k € · 65k€ · 65\u00a0k\u00a0€').map(espaces)).toEqual(['·€'])
    expect(debutsSecables(' €')).toEqual([' €'])
    expect(debutsSecables(' k€')).toEqual([' k€'])
    expect(debutsSecables(' €/h')).toEqual([' €/h'])
    expect(debutsSecables('\u00a0€')).toEqual([])
    expect(debutsSecables(' € ')).toEqual([' € '])
  })

  it('aucun nombre n’est séparé de son unité par une espace sécable (montants écrits en dur, exemples de saisie)', () => {
    expect(extraitsDuCode(unitesSecables)).toEqual([])
  })

  it('aucune unité n’est accolée à un montant calculé par une espace sécable (« ${montant} € », « + \' €\' »)', () => {
    expect(extraitsDuCode(debutsSecables)).toEqual([])
  })
})

describe('montants calculés par le module avec leur propre unité', () => {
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

})

preparerBaseDemo()

describe('écran de la démonstration (capture 990-7)', () => {
  it('brouillon d’Alfredo : « 340 € » et « (+1 800 € sur l’immeuble) », le montant et « € » restent ensemble', async () => {
    await act(async () => {
      rendre(<AlfredoCourriersModule />)
    })
    const brouillon = espaces(screen.getByText((_, element) => element?.className === 'alf-draft').textContent)
    expect(brouillon).toContain('régularisation·de·340⍽€·correspond')
    expect(brouillon).toContain('(+1⍽800⍽€·sur·l')
  })
})
