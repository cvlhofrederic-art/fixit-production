/**
 * Base clients d'une société BTP (design final) : ce qui se rattache à chaque client, et le contrôle de son numéro fiscal.
 * Logique pure : ni React, ni lecture, ni texte affiché.
 *
 * Un chantier, un devis ou une facture ne porte pas l'identifiant d'une fiche client, seulement un nom : c'est par ce nom,
 * comparé comme dans lib/rentabilite/ca-chantier.ts, que tout se rattache.
 */

import type { Country } from '@/lib/config/companyTypes'
import { estDocumentEmis, facturesDuChiffreAffaires } from '@/lib/documents/liste-effective'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { clientDe, somme, statutLisible, type FacturePainel } from './painel'

/** Éléments de chaque client, par nom normalisé. Un élément sans nom de client n'est à personne. */
export function rangerParClient<T>(elements: readonly T[], nomDuClient: (element: T) => string | null | undefined): Map<string, T[]> {
  const parClient = new Map<string, T[]>()
  for (const element of elements) {
    const client = nomNormalise(nomDuClient(element))
    if (client === '') continue
    const deja = parClient.get(client)
    if (deja) deja.push(element)
    else parClient.set(client, [element])
  }
  return parClient
}

/**
 * Facturé à chaque client, hors taxe, par nom normalisé : factures émises, avoirs déduits, ni brouillon, ni annulée, ni
 * remboursée. C'est la règle de « facturé » (`facturationDuPainel`) et du CA d'un chantier (`caParChantier`) : une facture
 * et les acomptes émis sur elle ne comptent qu'une fois.
 */
export function caParClient(documents: ReadonlyArray<FacturePainel | null | undefined>): Map<string, number> {
  const emis = documents.filter((doc): doc is FacturePainel => estDocumentEmis(doc)).map(statutLisible)
  const parClient = rangerParClient(facturesDuChiffreAffaires(emis), clientDe)
  return new Map([...parClient].map(([client, factures]) => [client, somme(factures.map((facture) => docRevenueHT(facture)))]))
}

/** Nombre de chiffres d'un numéro fiscal : NIF ou NIPC portugais ; SIREN ou SIRET français. */
const CHIFFRES_DU_NUMERO: Readonly<Record<Country, readonly number[]>> = { PT: [9], FR: [9, 14] }
/** Pays d'une fiche client dont l'écriture du numéro est connue ici. */
const PAYS_CONTROLES: ReadonlyMap<string, Country> = new Map([['Portugal', 'PT'], ['France', 'FR']])

/**
 * Longueurs admises pour ce numéro fiscal s'il est mal écrit ; rien s'il convient. Seul un numéro fait de chiffres se
 * contrôle (espaces et points mis à part), selon le pays de la société ou celui du client : un numéro étranger passe.
 */
export function chiffresAttendus(numero: string, paysSociete: Country, paysClient: string): readonly number[] | undefined {
  const ecrit = numero.replaceAll(/[\s.]/g, '')
  const pays = PAYS_CONTROLES.get(paysClient)
  if (!pays || !/^\d+$/.test(ecrit)) return undefined
  const admis = [...new Set([...CHIFFRES_DU_NUMERO[paysSociete], ...CHIFFRES_DU_NUMERO[pays]])]
  return admis.includes(ecrit.length) ? undefined : admis
}
