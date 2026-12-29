import { describe, expect, it } from 'vitest'
import { noteArtisan } from '@/lib/note-artisan'

describe('note affichable d’un professionnel', () => {
  it.each([
    ['valeurs par défaut de la base', { rating_avg: 0, rating_count: 0 }],
    ['valeurs nulles', { rating_avg: null, rating_count: null }],
    ['valeurs absentes', {}],
    ['une note sans aucun avis', { rating_avg: 4.9, rating_count: 0 }],
    ['une note, nombre d’avis inconnu', { rating_avg: 4.9 }],
    ['des avis sans note', { rating_avg: null, rating_count: 3 }],
    ['des avis, note à 0', { rating_avg: 0, rating_count: 3 }],
    ['aucune fiche', null],
  ])('%s : aucune', (_cas, fiche) => {
    expect(noteArtisan(fiche)).toBeNull()
  })

  it('au moins un avis : la moyenne, telle quelle', () => {
    expect(noteArtisan({ rating_avg: 4.8, rating_count: 12 })).toBe(4.8)
    expect(noteArtisan({ rating_avg: 1, rating_count: 1 })).toBe(1)
  })
})
