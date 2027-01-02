import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Garde des textes et du style de l'écran « Encaissements », sur le modèle de la garde J75 du domaine
 * (contrats-a-resilier.test.ts) appliquée aux composants : hors commentaires, aucun rôle interne dans un
 * texte affiché ; aucune couleur écrite en dur ni feuille de style propre (l'écran reprend les classes du module, sans
 * rien y ajouter : il sera montré sur captures avant toute fusion).
 */

const FINANCES = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire', 'modules', 'finances')
const DOSSIER = join(FINANCES, 'encaissements')

const sansCommentaires = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/\s.*$/gm, '')

const fichiersDuDossier = readdirSync(DOSSIER, { recursive: true }).map(String)
const sources = [join(FINANCES, 'EncaissementsModule.tsx'), ...fichiersDuDossier.filter((f) => /\.tsx?$/.test(f)).map((f) => join(DOSSIER, f))]
const fautifs = (motif: RegExp): string[] => sources.filter((fichier) => motif.test(sansCommentaires(readFileSync(fichier, 'utf8'))))

describe('Encaissements — garde des textes affichés et du style', () => {
  it('l’écran et ses composants sont bien lus', () => {
    expect(sources.length).toBeGreaterThanOrEqual(4)
  })

  it('aucun rôle interne hors commentaires', () => {
    expect(fautifs(/[Rr]éférent métier|[Rr]esponsable du projet/)).toEqual([])
  })

  it('aucun rôle interne hors commentaires dans les refus de la couche de données, affichés mot pour mot', () => {
    const DB = join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'db')
    const lus = ['encaissements.ts', 'appels-de-fonds.ts'].map((f) => sansCommentaires(readFileSync(join(DB, f), 'utf8')))
    expect(lus.every((source) => source.length > 1000)).toBe(true)
    expect(lus.filter((source) => /[Rr]éférent métier|[Rr]esponsable du projet/.test(source))).toEqual([])
  })

  it('aucune couleur écrite en dur', () => {
    expect(fautifs(/#[0-9a-fA-F]{3,8}\b|rgba?\(/)).toEqual([])
  })

  it('aucune feuille de style propre à l’écran', () => {
    expect(fichiersDuDossier.filter((f) => f.endsWith('.css'))).toEqual([])
  })
})
