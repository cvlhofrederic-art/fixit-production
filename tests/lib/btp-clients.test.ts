// tests/lib/btp-clients.test.ts
//
// Calculs de la Base clients d'une société BTP (lib/btp/clients.ts) : ce qui se rattache au nom de chaque client, et le
// contrôle de son numéro fiscal.

import { describe, expect, it } from 'vitest'
import { caParClient, chiffresAttendus, rangerParClient } from '@/lib/btp/clients'
import { facturationDuPainel, somme } from '@/lib/btp/painel'
import { acompte, avoir, devis, facture } from '../helpers/documents-btp'

describe('rangerParClient', () => {
  it('le même nom, aux majuscules et aux espaces du bord près ; un élément sans client n’est à personne', () => {
    const obras = [{ id: 'o1', client: 'Cliente A' }, { id: 'o2', client: ' CLIENTE a ' }, { id: 'o3', client: 'Cliente B' }, { id: 'o4', client: '' }, { id: 'o5' }]
    const ranges = rangerParClient<{ id: string; client?: string }>(obras, ({ client }) => client)
    expect([...ranges].map(([client, siennes]) => [client, siennes.map(({ id }) => id)])).toEqual([['cliente a', ['o1', 'o2']], ['cliente b', ['o3']]])
  })
})

describe('caParClient', () => {
  const documents = [
    facture('FT-1', 1000, { status: 'paid' }), avoir('NC-1', 250, 'FT-1'), acompte('AD-1', 300, 'FT-1'),
    facture('FT-2', 99.99, { clientName: ' cliente a ' }), acompte('AD-2', 400, 'ORC-1', { clientName: 'Cliente B' }),
    devis('ORC-1', 5000), facture('', 800, { status: 'brouillon' }), facture('BR-1', 700),
    facture('FT-3', 600, { status: 'annule' }), facture('FT-4', 500, { status: 'rembourse' }), facture('FT-5', 50, { clientName: '' }), null,
  ]

  it('factures émises hors taxe, avoirs déduits ; ni devis, ni brouillon, ni annulée, ni remboursée ; un acompte sur facture ne s’ajoute pas', () => {
    expect([...caParClient(documents)]).toEqual([['cliente a', 849.99], ['cliente b', 400]])
  })

  it('avec les factures sans client, on retrouve le « facturé » du tableau de bord', () => {
    expect(somme([...caParClient(documents).values(), 50])).toBe(facturationDuPainel(documents).facture)
  })

  it('un client dont tout est rendu par un avoir reste à zéro', () => {
    expect(caParClient([facture('FT-1', 1000), avoir('NC-1', 1000, 'FT-1')]).get('cliente a')).toBe(0)
  })
})

describe('chiffresAttendus', () => {
  it.each([
    ['société portugaise : neuf chiffres', '500 000 001', 'PT', 'Portugal', undefined],
    ['société portugaise : huit, il en manque un', '50000000', 'PT', 'Portugal', [9]],
    ['société française : un SIRET', '100.000.001 00012', 'FR', 'France', undefined],
    ['société française : un SIREN', '100000001', 'FR', 'France', undefined],
    ['société française : ni l’un ni l’autre', '1000000010', 'FR', 'France', [9, 14]],
    ['client français d’une société portugaise : son SIRET passe', '10000000100012', 'PT', 'France', undefined],
    ['numéro étranger, avec des lettres', 'LU12345678', 'PT', 'Portugal', undefined],
    ['pays dont l’écriture n’est pas connue ici', '0123456789', 'PT', 'Belgique', undefined],
    ['aucun numéro', ' ', 'FR', 'France', undefined],
  ] as const)('%s', (_cas, numero, societe, pays, attendus) => {
    expect(chiffresAttendus(numero, societe, pays)).toEqual(attendus)
  })
})
