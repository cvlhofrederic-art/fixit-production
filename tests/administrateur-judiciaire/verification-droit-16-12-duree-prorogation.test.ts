import './fuseau-paris'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { genererActeJuge } from '@/lib/administrateur-judiciaire/domain/actes/actes-juge'
import { proposerDocumentJuge } from '@/lib/administrateur-judiciaire/domain/actes/dossier-juge'
import { revivre, type CasOracle } from './oracle'

/**
 * Décision du 16/12/2026 (vérification de droit, textes relus sur Légifrance le 16/12/2026) :
 * - L. 1965 art. 29-1, I, al. 3 (en vigueur depuis le 11/04/2024) : « La décision désignant l'administrateur provisoire
 *   fixe la durée de sa mission, qui ne peut être inférieure à douze mois. » ; même alinéa : « Le président du tribunal
 *   judiciaire peut, à tout moment, modifier la mission de l'administrateur provisoire, la prolonger ou y mettre fin » ;
 * - D. 1967 art. 62-11, IV (01/01/2020) : procédure de cette dernière phrase, aucune durée ;
 * - D. 1967 art. 46 (01/01/2020) : « Cette durée peut être prorogée. » ; art. 47 (04/07/2020) : aucune durée.
 * Le minimum de douze mois vaut pour la désignation : aucun texte ne fixe de durée minimale à une prorogation.
 * Ce n'est pas un avis juridique. Données fictives.
 */

const casOracle = (id: string): CasOracle => {
  const fixtures = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'actes.json'), 'utf8')) as CasOracle[]
  const trouve = fixtures.find((c) => c.id === id)
  if (!trouve) throw new Error(`Cas introuvable : ${id}`)
  return trouve
}

const proposer = (id: string) =>
  proposerDocumentJuge(...(revivre(casOracle(id).args) as Parameters<typeof proposerDocumentJuge>))

describe('Décision du 16/12/2026 — le minimum de douze mois de l’art. 29-1 ne vaut pas pour une prorogation', () => {
  it('proposition en régime art. 29-1 : 12 mois proposés, sans « minimum légal »', () => {
    const proposition = proposer('proposerDocumentJuge#TL-2026-06-04-imp2')
    expect(proposition.dureeProrogation).toBe(12)
    expect(proposition.motifs).toContain('Durée proposée : 12 mois.')
    expect(proposition.motifs.join('\n')).not.toMatch(/minimum légal/)
  })

  it('non-régression, art. 47 : « Durée proposée : 6 mois. »', () => {
    const proposition = proposer('proposerDocumentJuge#AP47-2026-06-04-imp2')
    expect(proposition.dureeProrogation).toBe(6)
    expect(proposition.motifs).toContain('Durée proposée : 6 mois.')
  })

  it.each([['genererActeJuge#TL-P5-2026-06-04'], ['genererActeJuge#AP291R-P5-2026-06-04']])(
    'requête en prorogation de 6 mois en régime art. 29-1 (%s) : demande rédigée, aucun signalement sur la durée',
    (id) => {
      const acte = genererActeJuge(...(revivre(casOracle(id).args) as Parameters<typeof genererActeJuge>))
      expect(acte.texte).toContain('proroger la mission pour une durée de 6 mois')
      expect(acte.signalements.join('\n')).not.toMatch(/douze mois|durée de prorogation/)
    },
  )
})
