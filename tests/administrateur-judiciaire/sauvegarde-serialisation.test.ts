import { describe, expect, it } from 'vitest'
import {
  ErreurSerialisation,
  deserialiserTables,
  empreinteSha256,
  serialiserTables,
} from '@/lib/administrateur-judiciaire/domain/sauvegarde/serialisation'

/**
 * Sérialisation canonique de la base locale pour la sauvegarde (décision du 16/12/2026 du responsable du projet).
 * Règle : null, booléen, chaîne, nombre, tableau, objet simple, Date et undefined font l'aller-retour à l'identique ; tout
 * autre type est refusé avec un message qui le situe, jamais perdu en silence. Données fictives.
 */

const allerRetour = (tables: Record<string, unknown[]>) => deserialiserTables(JSON.parse(serialiserTables(tables)))

describe('aller-retour', () => {
  it('dates (valides et invalides), undefined, nombres non finis, objets imbriqués : identiques', () => {
    const tables = {
      mandats: [
        {
          id: 'M1',
          ordonnance: new Date('2026-03-02T00:00:00.000Z'),
          echeance: new Date(Number.NaN),
          motifCorrection: undefined,
          montant: 1234.56,
          zero: -0,
          ratio: Number.NaN,
          plafond: Number.POSITIVE_INFINITY,
          plancher: Number.NEGATIVE_INFINITY,
          actif: true,
          note: null,
          fiche: { adresse: { ville: 'Ville fictive', lignes: ['1 rue Fictive', undefined] }, vide: {} },
          liste: [],
        },
      ],
      lots: [],
    }
    const relu = allerRetour(tables)
    expect(relu).toStrictEqual(tables)
    const mandat = relu.mandats[0] as { ordonnance: Date; echeance: Date; motifCorrection?: unknown }
    expect(mandat.ordonnance).toBeInstanceOf(Date)
    expect(Number.isNaN(mandat.echeance.getTime())).toBe(true)
    expect('motifCorrection' in mandat).toBe(true)
  })

  it('une clé composée et des lignes sans « id » passent', () => {
    const tables = { echeancesAppel: [{ coproprieteId: 'C1', id: 'E1', exigibilite: new Date('2026-04-01T00:00:00.000Z') }] }
    expect(allerRetour(tables)).toStrictEqual(tables)
  })
})

describe('forme canonique', () => {
  it('même texte quel que soit l’ordre des tables, des lignes et des clés', () => {
    const a = { lots: [{ id: 'L1', n: 1 }, { id: 'L2', n: 2 }], cabinets: [{ id: 'K', nom: 'Cabinet fictif' }] }
    const b = { cabinets: [{ nom: 'Cabinet fictif', id: 'K' }], lots: [{ n: 2, id: 'L2' }, { n: 1, id: 'L1' }] }
    expect(serialiserTables(a)).toBe(serialiserTables(b))
  })

  it('une valeur différente change le texte ; l’ordre d’un tableau de valeurs compte', () => {
    expect(serialiserTables({ lots: [{ id: 'L1', n: 1 }] })).not.toBe(serialiserTables({ lots: [{ id: 'L1', n: 2 }] }))
    expect(serialiserTables({ lots: [{ id: 'L1', t: [1, 2] }] })).not.toBe(serialiserTables({ lots: [{ id: 'L1', t: [2, 1] }] }))
  })

  it('empreinte SHA-256 : 64 caractères hexadécimaux, valeur connue', async () => {
    expect(await empreinteSha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('types refusés', () => {
  it.each([
    ['Map', new Map([['a', 1]])],
    ['Set', new Set([1])],
    ['Uint8Array', new Uint8Array([1, 2])],
    ['fonction', () => 1],
    ['bigint', BigInt(1)],
    ['symbole', Symbol('s')],
    ['instance de classe', new (class Fiche {})()],
  ])('%s : erreur qui nomme la table, la ligne et le champ, sans la valeur', (_nom, valeur) => {
    let erreur: unknown
    try {
      serialiserTables({ lots: [{ id: 'L7', fiche: { piece: valeur } }] })
    } catch (e) {
      erreur = e
    }
    expect(erreur).toBeInstanceOf(ErreurSerialisation)
    expect((erreur as Error).message).toContain('« lots »')
    expect((erreur as Error).message).toContain('« L7 »')
    expect((erreur as Error).message).toContain('fiche.piece')
  })

  it('un objet qui porte déjà la clé réservée « $type » est refusé à l’écriture', () => {
    expect(() => serialiserTables({ lots: [{ id: 'L1', x: { $type: 'date', v: 'x' } }] })).toThrow(ErreurSerialisation)
  })

  it('à la lecture : marqueur inconnu, table qui n’est pas un tableau ou contenu qui n’est pas un objet refusés', () => {
    expect(() => deserialiserTables({ lots: [{ id: 'L1', x: { $type: 'inconnu' } }] })).toThrow(ErreurSerialisation)
    expect(() => deserialiserTables({ lots: 'x' })).toThrow(ErreurSerialisation)
    expect(() => deserialiserTables([])).toThrow(ErreurSerialisation)
    expect(() => deserialiserTables(null)).toThrow(ErreurSerialisation)
  })
})
