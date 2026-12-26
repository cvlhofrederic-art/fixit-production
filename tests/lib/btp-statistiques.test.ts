// tests/lib/btp-statistiques.test.ts
//
// Calculs de l'écran Statistiques final d'une société BTP (lib/btp/statistiques.ts) : devis signés, chantiers actifs mois
// par mois, derniers chantiers signés ; et montant signé par métier de l'écran Prestations.

import { describe, expect, it } from 'vitest'
import { chiffresDesDevis, derniersChantiersSignes, montantsSignesParFamille, obrasActivesParMois, type ObraDesStatistiques } from '@/lib/btp/statistiques'
import { devis, facture } from '../helpers/documents-btp'

/** Octobre, novembre et décembre 2026 ; décembre est le mois en cours. */
const MOIS = [9, 10, 11].map((m) => new Date(2026, m, 1))
const signe = (docNumber: string, montant: number, plus: Record<string, unknown> = {}) => devis(docNumber, montant, { status: 'signe', ...plus })
const obra = (id: string, plus: Partial<ObraDesStatistiques> = {}): ObraDesStatistiques => ({ id, titre: `Obra ${id}`, statut: 'En cours', ...plus })

describe('chiffresDesDevis', () => {
  it('émis et signés à la fin de chaque mois, taux et valeur moyenne', () => {
    const { nombre, parMois } = chiffresDesDevis([
      signe('ORC-1', 1000, { docDate: '2026-10-05' }), devis('ORC-2', 9000, { docDate: '2026-10-31' }),
      signe('ORC-3', 2000, { docDate: '2026-11-02' }), devis('ORC-4', 100, { docDate: '2026-12-20', status: 'refuse' }),
    ], MOIS)
    expect(nombre).toBe(4)
    expect(parMois.map(({ emis, signes, conversion, valeurMoyenne }) => [signes, emis, conversion && Math.round(conversion), valeurMoyenne]))
      .toEqual([[1, 2, 50, 1000], [2, 3, 67, 1500], [2, 4, 50, 1500]])
  })

  it('brouillons comptés dans la liste, pas dans le taux ; annulés et factures nulle part', () => {
    const { nombre, parMois } = chiffresDesDevis([
      null, devis('', 500, { status: 'brouillon' }), devis('BR-1', 500), signe('ORC-9', 700, { status: 'annule' }), facture('FT-1', 900, { status: 'paid' }), signe('ORC-1', 300),
    ], MOIS)
    expect(nombre).toBe(3)
    expect(parMois.at(-1)).toEqual({ emis: 1, signes: 1, conversion: 100, valeurMoyenne: 300 })
  })

  it('rien d’émis : aucun taux ; rien de signé : aucune valeur moyenne', () => {
    expect(chiffresDesDevis([], MOIS).parMois).toEqual(MOIS.map(() => ({ emis: 0, signes: 0, conversion: null, valeurMoyenne: null })))
    expect(chiffresDesDevis([devis('ORC-1', 300)], MOIS).parMois.at(-1)).toEqual({ emis: 1, signes: 0, conversion: 0, valeurMoyenne: null })
  })

  it('devis sans date ou daté d’après aujourd’hui : compté dans le mois en cours seulement', () => {
    const { parMois } = chiffresDesDevis([signe('ORC-1', 300, { docDate: '' }), devis('ORC-2', 300, { docDate: '2027-01-08' })], MOIS)
    expect(parMois.map((m) => m.emis)).toEqual([0, 0, 2])
  })
})

describe('obrasActivesParMois', () => {
  it('le mois en cours est le compte d’aujourd’hui : ni terminés, ni annulés', () => {
    const obras = [obra('a'), obra('b', { statut: 'En attente' }), obra('c', { statut: 'Terminé' }), obra('d', { statut: 'Annulé', dateDebut: '2026-01-01' })]
    expect(obrasActivesParMois(obras, [], MOIS)).toEqual([0, 0, 2])
  })

  it('compte depuis son devis, sinon son début, sinon sa création', () => {
    const obras = [
      obra('a', { dateDebut: '2026-12-10', created_at: '2026-12-01T08:00:00Z' }), obra('b', { dateDebut: '2026-11-10', created_at: '2026-10-01T08:00:00Z' }),
      obra('c', { created_at: '2026-10-20T08:00:00Z' }),
    ]
    expect(obrasActivesParMois(obras, [], MOIS)).toEqual([1, 2, 3])
    // Le plus ancien des devis rattachés au premier chantier ; un brouillon n'a pas encore de date sûre.
    const documents = [devis('ORC-2', 10, { chantierId: 'a', docDate: '2026-11-30' }), devis('ORC-1', 10, { chantierId: 'a', docDate: '2026-10-02' }), devis('', 10, { chantierId: 'b', docDate: '2026-01-02', status: 'brouillon' })]
    expect(obrasActivesParMois(obras, documents, MOIS)).toEqual([2, 3, 3])
  })

  it('terminé depuis : il comptait encore les mois d’avant sa fin', () => {
    const termine = obra('a', { statut: 'Terminé', dateDebut: '2026-09-01', dateFin: '2026-11-15' })
    expect(obrasActivesParMois([termine], [], MOIS)).toEqual([1, 0, 0])
    expect(obrasActivesParMois([{ ...termine, dateFin: null }], [], MOIS)).toEqual([0, 0, 0])
  })
})

describe('derniersChantiersSignes', () => {
  const OBRAS = [obra('a', { titre: 'Telhado' }), obra('b', { titre: '' })]
  const lus = (documents: ReturnType<typeof devis>[], combien = 6) => derniersChantiersSignes(documents, OBRAS, combien).map(({ nom, montantHT }) => [nom, montantHT])

  it('le plus récent d’abord ; à la même date, dans l’ordre des numéros ; seulement les signés', () => {
    expect(lus([
      signe('ORC-2', 200, { docTitle: 'Muro' }), signe('ORC-10', 1000, { docTitle: 'Pátio' }), signe('ORC-30', 3000, { docDate: '2026-10-01', docTitle: 'Fachada' }),
      devis('ORC-40', 4000), signe('ORC-41', 4100, { status: 'annule' }), facture('FT-1', 5000, { status: 'paid' }),
    ])).toEqual([['Pátio · Cliente A', 1000], ['Muro · Cliente A', 200], ['Fachada · Cliente A', 3000]])
  })

  it('deux devis d’un même chantier : un seul, au total des deux, à la place du plus récent', () => {
    expect(lus([
      signe('ORC-1', 100.1, { chantierId: 'a', docDate: '2026-01-01' }), signe('ORC-2', 200.2, { chantierId: 'a', docDate: '2026-12-02' }), signe('ORC-3', 50, { docTitle: 'Muro' }),
    ])).toEqual([['Telhado', 300.3], ['Muro · Cliente A', 50]])
  })

  it('chantier sans titre ou inconnu : le titre et le client du devis ; sans eux, son numéro', () => {
    expect(lus([signe('ORC-1', 10, { chantierId: 'b', docTitle: 'Muro' }), signe('ORC-3', 30, { clientName: '' }), signe('ORC-2', 20, { chantierId: 'z' })]))
      .toEqual([['ORC-3', 30], ['Cliente A', 20], ['Muro · Cliente A', 10]])
  })

  it('au plus le nombre demandé', () => {
    expect(lus([1, 2, 3].map((n) => signe(`ORC-${n}`, n)), 2)).toEqual([['Cliente A', 3], ['Cliente A', 2]])
  })
})

describe('montantsSignesParFamille', () => {
  const premierMot = (travaux: string) => travaux.split(' ')[0]

  it('devis signés regroupés d’après leur titre, du plus gros montant au plus petit, au centime', () => {
    expect(montantsSignesParFamille([
      signe('ORC-1', 100.1, { docTitle: 'Muro norte' }), signe('ORC-2', 900, { docTitle: 'Telhado' }), signe('ORC-3', 200.2, { docTitle: 'Muro sul' }),
    ], premierMot)).toEqual([{ famille: 'Telhado', nombre: 1, montantHT: 900 }, { famille: 'Muro', nombre: 2, montantHT: 300.3 }])
  })

  it('ni brouillon, ni devis envoyé, refusé ou annulé, ni facture', () => {
    expect(montantsSignesParFamille([
      null, devis('', 1, { status: 'brouillon' }), devis('ORC-1', 2), devis('ORC-2', 3, { status: 'refuse' }), signe('ORC-3', 4, { status: 'annule' }),
      facture('FT-1', 5, { status: 'paid' }),
    ], premierMot)).toEqual([])
  })
})
