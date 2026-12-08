import { describe, expect, it } from 'vitest'
import {
  CHAMPS_CONSTAT_DDE, ETAPES_CONSTAT_DDE, champVisibleConstatDde, dateFrConstatDde, libelleQuestionConstatDde,
  nettoyerValeursConstatDde, valeursInitialesConstatDde,
} from '@/lib/vitfixsignal/constat-dde/formulaire'

// Neutralité (relecture juridique du 07/12/2026) : rien n'est pré-rempli ni pré-coché sur la cause, l'origine, la nature
// de la fuite ou la qualité des parties ; le cabinet n'est jamais partie A ou B ; seules l'adresse de l'immeuble, la case
// « immeuble en copropriété » et la rubrique du syndic sont pré-remplies.

const PRE = { adresseImmeuble: ' 12 rue des Tilleuls, 75000 Paris ', cabinetNom: 'Cabinet Exemple', cabinetAdresse: '1 place Fictive, 75000 Paris' }

describe('constat dégât des eaux : questions', () => {
  it('chaque clé de champ est unique et chaque condition renvoie à un champ à choix placé avant', () => {
    const cles = CHAMPS_CONSTAT_DDE.map((c) => c.cle)
    expect(new Set(cles).size).toBe(cles.length)
    for (const champ of CHAMPS_CONSTAT_DDE) {
      if (!champ.si) continue
      const parent = CHAMPS_CONSTAT_DDE.find((c) => c.cle === champ.si?.cle)
      expect(parent, champ.cle).toBeDefined()
      expect(cles.indexOf(champ.si.cle)).toBeLessThan(cles.indexOf(champ.cle))
      if (parent && (parent.type === 'choix' || parent.type === 'cases')) {
        expect(parent.options.map((o) => o.valeur)).toContain(champ.si.vaut)
      } else {
        throw new Error(`le champ ${champ.si.cle} n’est pas à choix`)
      }
    }
  })

  it('ni mode « déclaration », ni mode « contestation », ni bloc de devis, ni photos', () => {
    const texte = JSON.stringify(ETAPES_CONSTAT_DDE).toLowerCase()
    for (const interdit of ['devis', 'partenaire', 'contest', 'photo', 'irsi', '5 jours']) expect(texte).not.toContain(interdit)
    expect(ETAPES_CONSTAT_DDE.map((e) => e.id)).toEqual([
      'sinistre', 'syndic', 'A-identite', 'A-assurance', 'A-situation', 'B-identite', 'B-assurance', 'B-situation',
      'cause', 'nature', 'tiers', 'signatures',
    ])
  })

  it('canalisation « commune / privative » : ordre du modèle', () => {
    const canal = CHAMPS_CONSTAT_DDE.find((c) => c.cle === 'canal1')
    expect(canal && 'options' in canal ? canal.options.map((o) => o.valeur) : []).toEqual(['commune', 'privative'])
  })
})

describe('constat dégât des eaux : réponses de départ', () => {
  it('seules trois rubriques sont pré-remplies', () => {
    expect(valeursInitialesConstatDde(PRE)).toEqual({
      type: 'copro', adresse: '12 rue des Tilleuls, 75000 Paris', syndic: 'Cabinet Exemple, 1 place Fictive, 75000 Paris',
    })
  })

  it('rien sur la cause, l’origine, la nature de la fuite ni la qualité des parties ; le cabinet n’est ni A ni B', () => {
    const valeurs = valeursInitialesConstatDde(PRE)
    const neutres = ['rech', 'ident', 'repar', 'orig', 'origprec', 'nat', 'canal1', 'canal2', 'canal3', 'infil', 'autretxt', 'entr', 'A_qual', 'B_qual', 'A_dom', 'B_dom']
    for (const cle of neutres) expect(valeurs[cle], cle).toBeUndefined()
    expect(Object.keys(valeurs).filter((cle) => /^[AB]_/.test(cle))).toEqual([])
    expect(valeurs.le).toBeUndefined()
  })

  it('copropriété sans adresse, cabinet sans adresse : rien d’inventé', () => {
    expect(valeursInitialesConstatDde({ adresseImmeuble: '', cabinetNom: 'Cabinet Exemple', cabinetAdresse: '' })).toEqual({ type: 'copro', syndic: 'Cabinet Exemple' })
    expect(valeursInitialesConstatDde({ adresseImmeuble: ' ', cabinetNom: ' ', cabinetAdresse: ' ' })).toEqual({ type: 'copro' })
  })
})

describe('constat dégât des eaux : affichage conditionnel et relecture', () => {
  const champ = (cle: string) => {
    const c = CHAMPS_CONSTAT_DDE.find((x) => x.cle === cle)
    if (!c) throw new Error(cle)
    return c
  }

  it('un champ conditionnel suit la réponse dont il dépend (choix ou cases)', () => {
    expect(champVisibleConstatDde(champ('adresse'), {})).toBe(true)
    expect(champVisibleConstatDde(champ('A_proprio'), {})).toBe(false)
    expect(champVisibleConstatDde(champ('A_proprio'), { A_qual: 'loc' })).toBe(true)
    expect(champVisibleConstatDde(champ('A_proprio'), { B_qual: 'loc' })).toBe(false)
    expect(champVisibleConstatDde(champ('canal1'), { nat: ['gel'] })).toBe(false)
    expect(champVisibleConstatDde(champ('canal1'), { nat: ['gel', 'canal'] })).toBe(true)
  })

  it('relecture : clés inconnues, options inconnues, genres faux et dates mal formées sont écartés ; textes bornés', () => {
    const relu = nettoyerValeursConstatDde({
      adresse: 'x'.repeat(500), A_qual: 'loc', B_qual: 'inconnu', nat: ['autre', 'canal', 'pirate'], infil: 'toiture', orig: ['A'],
      date: '2026-12-01', le: '01/12/2026', __proto__x: 'a', inconnu: 'b', A_nom: '', rech: 3,
    })
    expect(relu).toEqual({ adresse: 'x'.repeat(300), A_qual: 'loc', nat: ['canal', 'autre'], date: '2026-12-01' })
    expect(nettoyerValeursConstatDde(null)).toEqual({})
    expect(nettoyerValeursConstatDde(['a'])).toEqual({})
    expect(nettoyerValeursConstatDde('texte')).toEqual({})
  })

  it('date en jj/mm/aaaa', () => {
    expect(dateFrConstatDde('2026-12-07')).toBe('07/12/2026')
    expect(dateFrConstatDde('7/12/2026')).toBe('')
  })

  it('nom d’une question pour l’écran : son étape et son libellé (les parties A et B ont les mêmes libellés)', () => {
    expect(libelleQuestionConstatDde('A_assureur')).toBe('Partie A — assurance : Assureur')
    expect(libelleQuestionConstatDde('B_assureur')).toBe('Partie B — assurance : Assureur')
    expect(libelleQuestionConstatDde('rechqui')).toBe('Cause du dégât des eaux : Par qui ?')
    expect(libelleQuestionConstatDde('inconnue')).toBe('')
  })
})
