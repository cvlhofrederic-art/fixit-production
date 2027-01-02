import { describe, expect, it } from 'vitest'
import {
  construirePromptAnalyseDevis,
  construirePromptRedactionPv,
  construirePromptSaisieFacture,
} from '@/lib/administrateur-judiciaire/ia/prompts-outils'

/**
 * Consigne des pseudonymes dans les prompts des outils (décision du 18/12/2026) : les trois formes posées par le
 * navigateur (« Copropriétaire N », « Prestataire N », « Personne N ») sont citées partout où un texte remplacé entre
 * dans le prompt. Le workflow ai-eval.yml ne lit pas ces prompts : ce test tient la phrase.
 */
const FORMES = '(« Copropriétaire 1 », « Prestataire 2 », « Personne 3 »…)'

describe('prompts des outils — consigne des pseudonymes', () => {
  it('devis et procès-verbal : les trois formes', () => {
    expect(construirePromptAnalyseDevis('2026-06-04')).toContain(FORMES)
    expect(construirePromptRedactionPv('{}', '2026-06-04')).toContain(FORMES)
  })

  it('facture : le nom du fichier porte les trois formes, et non la seule « personne citée avec sa civilité »', () => {
    const prompt = construirePromptSaisieFacture('[]')
    expect(prompt).toContain(`Dans le nom du fichier, les noms des personnes et des entreprises sont remplacés par des pseudonymes ${FORMES}`)
    expect(prompt).not.toContain('personne citée avec sa civilité')
    // La pièce elle-même n'est pas remplacée : la consigne ne dit pas que tous les noms le sont.
    expect(prompt).not.toContain('Les noms des personnes et des entreprises sont remplacés')
  })
})
