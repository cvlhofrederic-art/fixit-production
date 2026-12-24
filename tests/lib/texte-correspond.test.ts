// tests/lib/texte-correspond.test.ts
//
// Filtre par saisie libre des champs « Rechercher… » du tableau de bord pro (lib/recherche/texte-correspond.ts),
// écrit le 06/12/2026 pour les recherches restées sans effet (Contas de utilizadores, Marketplace, conversations
// des agents IA).

import { describe, expect, it } from 'vitest'
import { motsDeLaSaisie, saisieVide, texteCorrespond } from '@/lib/recherche/texte-correspond'

describe('texteCorrespond', () => {
  it('une saisie vide ou faite de ponctuation ne filtre rien', () => {
    expect(texteCorrespond('', ['Jean Dupont'])).toBe(true)
    expect(texteCorrespond('   ', [])).toBe(true)
    expect(texteCorrespond(' - ; ', ['Jean Dupont'])).toBe(true)
    expect(saisieVide(' ,. ')).toBe(true)
    expect(saisieVide('a')).toBe(false)
  })

  it('sans tenir compte des accents ni de la casse, n’importe où dans le mot', () => {
    expect(texteCorrespond('JOÃO', ['joao silva'])).toBe(true)
    expect(texteCorrespond('pont', ['Jean Dupont'])).toBe(true)
    expect(texteCorrespond('élec', ['Électricien'])).toBe(true)
    expect(texteCorrespond('œuvre', ['Main d’oeuvre'])).toBe(true)
    expect(texteCorrespond('martin', ['Jean Dupont', 'jean@example.com'])).toBe(false)
  })

  it('chaque mot doit se trouver, dans le même texte ou dans un autre', () => {
    expect(texteCorrespond('jean chef', ['Jean Dupont', 'Chef de chantier'])).toBe(true)
    expect(texteCorrespond('jean martin', ['Jean Dupont', 'Chef de chantier'])).toBe(false)
  })

  it('un e-mail et un numéro se trouvent par morceaux, un numéro aussi sans les espaces du texte', () => {
    expect(texteCorrespond('dupont@exampl', ['jean.dupont@example.com'])).toBe(true)
    expect(texteCorrespond('912 345', ['+351 912 345 678'])).toBe(true)
    expect(texteCorrespond('912345', ['+351 912 345 678'])).toBe(true)
    expect(texteCorrespond('912346', ['+351 912 345 678'])).toBe(false)
  })

  it('un mot qui contient un chiffre se trouve aussi sans les espaces du texte ; un mot sans chiffre, non', () => {
    expect(texteCorrespond('350L', ['Mini-escavadora 350 L'])).toBe(true)
    expect(texteCorrespond('cat308', ['CAT 308 CR'])).toBe(true)
    // « aj » ne se lit pas à cheval sur « Maria José ».
    expect(texteCorrespond('aj', ['Maria José'])).toBe(false)
  })

  it('toutes les écritures comptent, et les lettres sans accent détachable se simplifient', () => {
    expect(texteCorrespond('Олена', ['Олена Коваль'])).toBe(true)
    expect(texteCorrespond('коваль', ['Олена Коваль'])).toBe(true)
    // Une saisie en cyrillique filtre : elle ne vaut pas saisie vide.
    expect(saisieVide('Олена')).toBe(false)
    expect(texteCorrespond('Олена', ['Jean Dupont'])).toBe(false)
    expect(texteCorrespond('lukasz', ['Łukasz Nowak'])).toBe(true)
    expect(texteCorrespond('strasse', ['Hauptstraße 5'])).toBe(true)
    expect(texteCorrespond('bjorn', ['Bjørn'])).toBe(true)
  })

  it('textes absents ignorés', () => {
    expect(texteCorrespond('jean', [null, undefined, 'Jean'])).toBe(true)
    expect(texteCorrespond('jean', [null, undefined])).toBe(false)
  })

  it('motsDeLaSaisie : mots normalisés', () => {
    expect(motsDeLaSaisie('  Céline,  DUPONT ')).toEqual(['celine', 'dupont'])
  })
})
