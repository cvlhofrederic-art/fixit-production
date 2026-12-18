// tests/lib/btp-agents-action-fixy.test.ts
//
// Seule action de Fixy BTP : créer un chantier, proposée par la balise ##ACTION## et exécutée après « Confirmer ».
// Une balise d'un autre type, sans titre ou mal formée ne donne aucune carte ; les champs invalides sont écartés.

import { describe, expect, it } from 'vitest'
import { confirmationChantierCree, decrireActionFixyBtp, normaliserActionFixyBtp } from '@/lib/btp/agents/actions-fixy'
import { extraireAction } from '@/lib/btp/agents/reponse'
import { sanitizeContextForLLM } from '@/lib/ai/sanitize-context'

describe('normaliserActionFixyBtp', () => {
  it('garde une création de chantier complète, aux noms du formulaire de l’écran Chantiers', () => {
    expect(normaliserActionFixyBtp({
      type: 'create_chantier', titre: ' Villa Dupont ', client: 'M. Dupont', adresse: '3 rue des Lilas', ville: 'Lyon',
      code_postal: '69003', date_debut: '2026-12-01', date_fin: '2026-12-20', budget: '12 500,50', description: 'Extension',
    })).toEqual({
      type: 'create_chantier',
      chantier: {
        titre: 'Villa Dupont', client: 'M. Dupont', adresse: '3 rue des Lilas', ville: 'Lyon', codePostal: '69003',
        dateDebut: '2026-12-01', dateFin: '2026-12-20', budget: 12500.5, description: 'Extension',
      },
    })
  })

  it('refuse un autre type, un titre absent, une valeur qui n’est pas un objet', () => {
    expect(normaliserActionFixyBtp({ type: 'delete_chantier', titre: 'X' })).toBeNull()
    expect(normaliserActionFixyBtp({ type: 'create_chantier', titre: '   ' })).toBeNull()
    expect(normaliserActionFixyBtp({ type: 'create_chantier' })).toBeNull()
    expect(normaliserActionFixyBtp('create_chantier')).toBeNull()
    expect(normaliserActionFixyBtp(null)).toBeNull()
  })

  it('écarte les dates impossibles, un budget négatif ou illisible, une fin avant le début', () => {
    const action = normaliserActionFixyBtp({
      type: 'create_chantier', titre: 'Garage', date_debut: '2026-02-30', date_fin: '2026-13-01', budget: -50,
    })
    expect(action?.chantier).toEqual({ titre: 'Garage' })
    expect(normaliserActionFixyBtp({ type: 'create_chantier', titre: 'G', budget: 'beaucoup' })?.chantier).toEqual({ titre: 'G' })
    expect(normaliserActionFixyBtp({ type: 'create_chantier', titre: 'G', date_debut: '2026-12-10', date_fin: '2026-12-01' })?.chantier)
      .toEqual({ titre: 'G', dateDebut: '2026-12-10' })
  })

  it('budget écrit à la portugaise : les points séparent les milliers (« 12.500 » = 12 500 €)', () => {
    const budget = (valeur: string) => normaliserActionFixyBtp({ type: 'create_chantier', titre: 'G', budget: valeur })?.chantier.budget
    expect(budget('12.500')).toBe(12500)
    expect(budget('1.250.000,50')).toBe(1250000.5)
    expect(budget('12,5')).toBe(12.5)
    expect(budget('1.5')).toBe(1.5)
    expect(budget('8 000 €')).toBe(8000)
  })

  it('relit une action déjà normalisée (champs du formulaire), comme le fait le navigateur', () => {
    const action = normaliserActionFixyBtp({ type: 'create_chantier', titre: 'Garage', codePostal: '1000-001', dateDebut: '2026-12-01', budget: 800 })
    expect(action?.chantier).toEqual({ titre: 'Garage', codePostal: '1000-001', dateDebut: '2026-12-01', budget: 800 })
  })
})

describe('carte de confirmation', () => {
  it('libellés et détails en français et en portugais', () => {
    const action = normaliserActionFixyBtp({ type: 'create_chantier', titre: 'Villa', ville: 'Porto', budget: 12500 })!
    const fr = decrireActionFixyBtp(action, 'fr')
    expect(fr.libelle).toBe('Créer un chantier')
    expect(fr.details[0]).toBe('Chantier : Villa')
    expect(fr.details[1]).toBe('Ville : Porto')
    expect(fr.details[2]).toMatch(/^Budget : 12\s500,00\s€$/)
    const pt = decrireActionFixyBtp(action, 'pt')
    expect(pt.libelle).toBe('Criar uma obra')
    expect(pt.details).toContain('Localidade : Porto')
    expect(confirmationChantierCree('Villa', 'pt')).toContain('Pendente')
    expect(confirmationChantierCree('Villa', 'fr')).toContain('En attente')
    // Fixy ne place pas le chantier sur la carte : le message renvoie à la fiche pour le GPS.
    expect(confirmationChantierCree('Villa', 'fr')).toContain('position GPS')
    expect(confirmationChantierCree('Villa', 'pt')).toContain('localização GPS')
  })
})

describe('extraireAction (réponse de l’agent)', () => {
  const vide = new Map<string, string>()

  it('retire la balise du texte et rend l’action quand elle est autorisée', () => {
    const reponse = 'Je prépare le chantier.\n##ACTION##{"type":"create_chantier","titre":"Villa","ville":"Lyon"}##'
    const { texte, action } = extraireAction(reponse, true, vide)
    expect(texte).toBe('Je prépare le chantier.')
    expect(action).toEqual({ type: 'create_chantier', chantier: { titre: 'Villa', ville: 'Lyon' } })
  })

  it('compte sans droit de création (ou autre agent) : balise retirée, aucune action', () => {
    const { texte, action } = extraireAction('Voilà.\n##ACTION##{"type":"create_chantier","titre":"Villa"}##', false, vide)
    expect(texte).toBe('Voilà.')
    expect(action).toBeNull()
  })

  it('balise mal formée : ignorée sans erreur ; balises ##TOOL## retirées aussi', () => {
    const { texte, action } = extraireAction('Texte ##ACTION##{pas du json## et ##TOOL##{"name":"x"}## fin', true, vide)
    expect(action).toBeNull()
    expect(texte).not.toContain('##')
  })

  it('une adresse masquée recopiée par l’agent est remise en clair dans la carte', () => {
    const { sanitized, tokenMap } = sanitizeContextForLLM({ message: 'au 12 rue de la République à Lyon' })
    const jeton = sanitized.message.match(/<address:[a-f0-9]{8}>/)?.[0]
    expect(jeton).toBeDefined()
    const { action } = extraireAction(`##ACTION##{"type":"create_chantier","titre":"Villa","adresse":"${jeton}"}##`, true, tokenMap)
    expect(action?.chantier.adresse).toContain('12 rue de la République')
  })
})
