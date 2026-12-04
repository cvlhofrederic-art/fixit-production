'use client'

import { repoCoproprietes, repoImmeubles } from '@/lib/administrateur-judiciaire/db/repositories'
import type { OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import type { Immeuble } from '@/lib/administrateur-judiciaire/db/schema'
import {
  creerDonneesFondsTravauxImmeuble,
  lireDonneesFondsTravauxImmeuble,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'
import { DATE_DU_JOUR_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Données de l'immeuble lues par l'obligation du fonds de travaux (décision du 30/11/2026, validation de l'écran de
 * trésorerie, point 6 de la PR 758) : destination, date de réception des travaux de construction, lots de bureaux ; et
 * décision du 02/12/2026 (#920 · 2, choix A) : année de construction, lots de logements, lots de commerces.
 * - table locale existante « immeubles » (jamais alimentée jusqu'ici), champ non indexé Immeuble.donneesFondsTravaux :
 *   aucun changement de schéma ni de version de la base ;
 * - une ligne par copropriété : la plus ancienne ligne de la copropriété porte ces données, créée à la première saisie.
 *   Plusieurs immeubles pour un même syndicat (réceptions distinctes) : non géré ici, choix gardé (décision du
 *   02/12/2026, #920 · 5, choix A) ;
 * - hors du store (sa forme est figée par l'oracle de la base locale), comme db/comptes-bancaires.ts ;
 * - rien n'est écrit ailleurs et rien n'est déduit : ni case « fonds constitué », ni lecture d'un compte bancaire.
 * Les règles sont celles du domaine (immeuble-juridique.ts), qui lève l'erreur affichée : rien n'est écrit quand il refuse.
 */

export interface OptionsDonneesFondsTravaux extends OptionsEcriture {
  /** Jour courant (AAAA-MM-JJ) : ni réception ni construction ne lui sont postérieures. Par défaut, le jour du mode actif. */
  aujourdhui?: string
}

/** Ligne « immeubles » qui porte les données de la copropriété : la plus ancienne ; null si aucune. */
async function immeubleDeLaCopropriete(coproprieteId: string): Promise<Immeuble | null> {
  const immeubles = await repoImmeubles.list({ coproprieteId })
  immeubles.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return immeubles[0] ?? null
}

/** Données saisies pour la copropriété ; non renseignées (null) sans ligne, sans saisie, ou pour un champ illisible. */
export async function lireDonneesFondsTravauxDeLaCopropriete(coproprieteId: string): Promise<DonneesFondsTravauxImmeuble> {
  return lireDonneesFondsTravauxImmeuble((await immeubleDeLaCopropriete(coproprieteId))?.donneesFondsTravaux, DATE_DU_JOUR_ISO)
}

/**
 * Enregistre les six données (elles remplacent les précédentes) sur l'immeuble de la copropriété, créé s'il n'existe
 * pas. Refusé, sans écriture, pour une copropriété introuvable ou une saisie que le domaine refuse.
 */
export async function enregistrerDonneesFondsTravauxImmeuble(
  coproprieteId: string,
  saisie: DonneesFondsTravauxImmeuble,
  options: OptionsDonneesFondsTravaux = {},
): Promise<Immeuble> {
  if (!(await repoCoproprietes.get(coproprieteId))) throw new Error(`Copropriété introuvable (id=${coproprieteId}).`)
  const donneesFondsTravaux = creerDonneesFondsTravauxImmeuble(saisie, options.aujourdhui ?? DATE_DU_JOUR_ISO)
  const ecriture = { actor: options.actor ?? null }
  const existant = await immeubleDeLaCopropriete(coproprieteId)
  return existant
    ? repoImmeubles.update(existant.id, { donneesFondsTravaux }, ecriture)
    : repoImmeubles.create({ coproprieteId, donneesFondsTravaux }, ecriture)
}
