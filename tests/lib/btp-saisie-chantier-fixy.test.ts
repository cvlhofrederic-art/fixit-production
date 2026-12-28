// Carte « Créer un chantier » de Fixy : un champ que le logiciel ne garderait pas est nommé, jamais écarté en silence.
import { describe, expect, it } from 'vitest'
import { estRefuse, relireSaisie, saisieDuChantier, type SaisieChantier } from '@/lib/btp/agents/saisie-chantier'

const saisie = (champs: Partial<SaisieChantier> = {}): SaisieChantier => ({ ...saisieDuChantier({ titre: 'Toiture' }), ...champs })

describe('proposition → champs', () => {
  it('reprend ce que l’agent a compris et laisse le reste vide : aucune date ni montant proposés', () => {
    expect(saisieDuChantier({ titre: 'Toiture', ville: 'Lyon', budget: 1200.5 })).toEqual({
      titre: 'Toiture', client: '', adresse: '', ville: 'Lyon', codePostal: '', dateDebut: '', dateFin: '', budget: '1200.5', description: '',
    })
  })
})

describe('champs → chantier', () => {
  it('seul le nom est obligatoire ; les champs vides ne partent pas', () => {
    expect(relireSaisie(saisie({ titre: '  Toiture  ', client: ' ' }))).toEqual({ titre: 'Toiture' })
    expect(relireSaisie(saisie({ titre: '  ' }))).toEqual({ champ: 'titre', motif: 'manque' })
  })

  it('un montant à zéro est un montant', () => {
    expect(relireSaisie(saisie({ budget: '0' }))).toEqual({ titre: 'Toiture', budget: 0 })
  })

  it.each([
    ['montant illisible', { budget: 'douze' }, 'budget', 'illisible'],
    ['montant négatif', { budget: '-5' }, 'budget', 'illisible'],
    ['jour qui n’existe pas', { dateDebut: '2030-02-30' }, 'dateDebut', 'illisible'],
    ['année à moitié tapée', { dateDebut: '0026-05-02' }, 'dateDebut', 'illisible'],
    ['année de fin à moitié tapée', { dateDebut: '2030-05-02', dateFin: '0030-05-03' }, 'dateFin', 'illisible'],
    ['fin avant le début', { dateDebut: '2030-05-02', dateFin: '2030-05-01' }, 'dateFin', 'ordre'],
    ['fin impossible, avec un début', { dateDebut: '2030-05-02', dateFin: '2030-13-01' }, 'dateFin', 'illisible'],
  ] as const)('%s : le champ est nommé', (_cas, champs, champ, motif) => {
    expect(relireSaisie(saisie(champs))).toEqual({ champ, motif })
  })

  it('fin le même jour que le début : acceptée', () => {
    const relue = relireSaisie(saisie({ dateDebut: '2030-05-02', dateFin: '2030-05-02' }))
    expect(estRefuse(relue)).toBe(false)
    expect(relue).toMatchObject({ dateFin: '2030-05-02' })
  })

  it('champ à moitié tapé, que le navigateur rend vide : refusé aussi, dans l’ordre de la carte', () => {
    expect(relireSaisie(saisie(), ['budget', 'dateFin'])).toEqual({ champ: 'dateFin', motif: 'illisible' })
  })
})
