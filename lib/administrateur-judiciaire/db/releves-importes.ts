import { genererId } from '@/lib/administrateur-judiciaire/db/ids'
import { creerRepository, type OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import { ajDb, type ImportGardeEnregistre } from '@/lib/administrateur-judiciaire/db/schema'
import { compteBanque } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { empreinteReleve, reconnaitreReleve, type EmpreinteReleve } from '@/lib/administrateur-judiciaire/domain/import/doublons-releves'
import type { LigneReleve } from '@/lib/administrateur-judiciaire/domain/import/releve-bancaire'
import { designationReleve } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import {
  estReleveAnnule,
  importCsvGarde,
  origineCsv,
  origineDuMouvement,
  releveImporte,
  relevesStructures,
  type AnnulationReleve,
  type FichierCsv,
  type OrigineImport,
  type OrigineReleve,
  type ReleveRepris,
} from '@/lib/administrateur-judiciaire/domain/import/releves-importes'

/**
 * Table locale « relevesImportes » (base en version 5 ; décision du 26/11/2026 du référent métier, PR 799, points 10 B
 * et 11 B) : un relevé gardé par relevé CFONB 120 ou camt.053 importé sur un compte bancaire (ce qui est gardé :
 * domain/import/releves-importes.ts). Volontairement hors du store (sa forme est figée par l'oracle de la base locale),
 * comme db/rapprochements.ts : la table est lue ici, à l'affichage (use-releves-importes.ts).
 * - Écriture : dans la transaction des lignes du relevé seulement (importerReleve du store), jamais seule. Tout est écrit
 *   ou rien : un relevé gardé sans ses lignes ferait refuser son import, des lignes sans leur relevé seraient comptées
 *   deux fois à l'import suivant.
 * - Un relevé déjà gardé (même relevé, même identifiant avec un autre contenu, ou, sans identifiant commun, même
 *   période avec d'autres soldes — réponse du 28/11/2026, point #858 · 2 A : reconnaitreReleve) est refusé à
 *   l'écriture, sans rien écrire : l'analyse de l'écran l'écarte déjà, ce contrôle couvre une analyse périmée (import
 *   fait entre-temps dans un autre onglet, double clic). Retour de la relecture du 27/11/2026 : il est comparé à tous
 *   les relevés gardés de la copropriété, et non à ceux de la seule fiche de compte. Deux fiches peuvent porter le même
 *   IBAN (fiche clôturée puis recréée, saisie en double ; domain/comptes-bancaires.ts : « deux fiches d'un même IBAN
 *   sont un seul compte ») : le même relevé écrit sur les deux serait compté deux fois dans la trésorerie du syndicat.
 *   La comparaison porte sur le compte en banque du relevé (IBAN ou RIB) : un relevé d'un autre compte en banque n'est
 *   jamais confondu. 🔴 Non traité : un même IBAN sous deux copropriétés (compte partagé entre mandats).
 * - Chaque création est tracée au journal d'activité, comme toute écriture de la base. Un relevé gardé ne se corrige
 *   pas et ne se supprime pas ; importé par erreur, il s'annule (décision du 28/11/2026 du référent métier, point
 *   #858 · 9, choix A ; db/annulation-releve.ts) : il reste dans la table, marqué `annulation`, et n'est plus un relevé
 *   connu à l'écriture. Le même relevé peut alors être importé de nouveau, sur la même fiche ou sur une autre.
 * - `importId` : le même identifiant pour tous les relevés gardés d'un même import (champ non indexé).
 * Décision du 02/12/2026 du référent métier (point #913 · 5, choix A) : un import CSV fait depuis l'écran est gardé dans
 * la même table (enregistrerImportCsv), aux mêmes conditions : dans la transaction de ses lignes, tout ou rien, tracé au
 * journal d'activité, jamais supprimé, seule modification son annulation. Il n'est jamais comparé à un relevé à garder
 * (il n'a pas d'empreinte), et rien ne le fait refuser : le dédoublonnage d'un CSV reste celui de l'analyse. Sans la
 * marque CSV (appel avec des lignes seules), rien n'est gardé, comme avant.
 */

/**
 * Repository des relevés gardés, PRIVÉ (retour de la relecture du 01/12/2026) : exporté, il offrait une modification de
 * tout champ et une suppression, alors qu'un relevé gardé ne se supprime jamais et n'a qu'une modification permise, son
 * annulation. Ce module n'en sort que la création, à l'import, et marquerReleveAnnule.
 */
const repoRelevesImportes = creerRepository(ajDb.relevesImportes, 'relevesImportes')

/**
 * Marque un relevé gardé « Annulé » : la seule modification permise, et le seul champ posé. À appeler DANS la
 * transaction des écritures contraires (db/annulation-releve.ts ; tables « relevesImportes » et « activityLog »). Tracée
 * au journal d'activité avec l'état d'avant et d'après. Refus : relevé inconnu, relevé déjà annulé (une annulation ne
 * se remplace pas).
 */
export async function marquerReleveAnnule(id: string, annulation: AnnulationReleve, options: OptionsEcriture = {}): Promise<ImportGardeEnregistre> {
  const garde = await ajDb.relevesImportes.get(id)
  if (garde && estReleveAnnule(garde)) throw new Error('Relevé déjà annulé : son annulation ne se remplace pas.')
  return repoRelevesImportes.update(id, { annulation }, options)
}

/** Relevés d'un import : compte bancaire, jour de l'import, et chaque relevé avec ses mouvements repris. */
export interface RelevesDeLImport {
  banqueId: string
  /** AAAA-MM-JJ (jour courant de l'application). */
  dateImport: string
  releves: readonly ReleveRepris[]
}

/** Relevé déjà gardé pour la copropriété, ou gardé plus haut dans l'import en cours : son empreinte et sa fiche de compte. */
type ReleveConnu = EmpreinteReleve & { banqueId: string }

/** Import CSV à garder : compte bancaire, jour de l'import et nom du fichier (décision du 02/12/2026, point #913 · 5 A). */
export interface ImportCsvAGarder extends FichierCsv {
  banqueId: string
  /** AAAA-MM-JJ (jour courant de l'application). */
  dateImport: string
}

/** Ce qu'un import garde avec ses lignes : ses relevés structurés, ou l'import CSV. */
export type ImportAGarder = RelevesDeLImport | ImportCsvAGarder

/** Ordre d'enregistrement : instant de l'écriture, puis rang dans le fichier pour les relevés d'un même import. */
const parEnregistrement = (a: ImportGardeEnregistre, b: ImportGardeEnregistre): number =>
  a.createdAt.localeCompare(b.createdAt) || a.rang - b.rang

/**
 * Relevés et imports CSV gardés d'une copropriété (tous ses comptes bancaires), dans l'ordre de leur enregistrement. Les
 * fonctions du domaine écartent elles-mêmes les imports CSV là où ils ne comptent pas (empreintes, solde proposé).
 */
export async function listerRelevesImportes(coproprieteId: string): Promise<ImportGardeEnregistre[]> {
  const lus = await ajDb.relevesImportes.where('coproprieteId').equals(coproprieteId).toArray()
  return lus.sort(parEnregistrement)
}

/**
 * Garde les relevés d'un import et rend, pour chaque ligne à écrire, les informations de son mouvement (à poser sur
 * l'écriture). À appeler DANS la transaction des lignes (tables « relevesImportes » et « activityLog » comprises).
 * Refus, par une erreur qui annule la transaction : lignes hors du sous-compte 512 du compte bancaire, relevés et lignes
 * qui ne se correspondent pas (chaque ligne écrite doit être un mouvement repris, et l'inverse), relevé déjà gardé sur
 * ce compte ou sur un autre compte de la copropriété, ou présent deux fois dans l'import.
 */
export async function enregistrerRelevesImportes(
  coproprieteId: string,
  compte: string,
  { banqueId, dateImport, releves }: RelevesDeLImport,
  lignes: readonly LigneReleve[],
): Promise<Map<LigneReleve, OrigineReleve>> {
  if (compte !== compteBanque(banqueId))
    throw new Error(`Relevés à garder : lignes attendues au sous-compte 512 du compte bancaire du relevé (reçu : « ${compte} »).`)
  const repris = releves.flatMap((releve) => releve.repris),
    aEcrire = new Set<LigneReleve>(lignes)
  if (repris.length !== lignes.length || new Set(repris).size !== repris.length || repris.some((mouvement) => !aEcrire.has(mouvement)))
    throw new Error('Relevés et lignes de l’import ne correspondent pas : analyser le fichier à nouveau.')
  // Un relevé annulé n'est plus un relevé connu : il peut être importé de nouveau.
  const gardes = await ajDb.relevesImportes.where('coproprieteId').equals(coproprieteId).toArray(),
    connus: ReleveConnu[] = relevesStructures(gardes).filter((garde) => !estReleveAnnule(garde)),
    origines = new Map<LigneReleve, OrigineReleve>(),
    importId = genererId()
  for (const aGarder of releves) {
    const { releve } = aGarder,
      empreinte = empreinteReleve(releve),
      reconnu = reconnaitreReleve(empreinte, connus)
    if (reconnu) {
      const ou = reconnu.connu.banqueId === banqueId ? 'sur ce compte' : 'sur un autre compte de la copropriété'
      throw new Error(
        `${designationReleve(releve.rang, releve.compte, releve.dateOuverture, releve.dateCloture)} : déjà importé ${ou}. Analyser le fichier à nouveau.`,
      )
    }
    const { id, ...champs } = releveImporte(aGarder, { id: genererId(), coproprieteId, banqueId, dateImport, importId })
    await repoRelevesImportes.create(champs, { id })
    connus.push({ ...empreinte, banqueId })
    for (const mouvement of aGarder.repris) origines.set(mouvement, origineDuMouvement(id, mouvement))
  }
  return origines
}

/**
 * Garde un import CSV (décision du 02/12/2026, point #913 · 5 A) et rend, pour chaque ligne à écrire, l'origine à poser
 * sur son écriture : le même import pour toutes. À appeler DANS la transaction des lignes (tables « relevesImportes » et
 * « activityLog » comprises). Refus, par une erreur qui annule la transaction : lignes hors du sous-compte 512 du compte
 * bancaire, import sans ligne, date de ligne illisible (domain/import/releves-importes.ts, importCsvGarde).
 */
export async function enregistrerImportCsv(
  coproprieteId: string,
  compte: string,
  { banqueId, dateImport, nomFichier }: ImportCsvAGarder,
  lignes: readonly LigneReleve[],
): Promise<Map<LigneReleve, OrigineImport>> {
  if (compte !== compteBanque(banqueId))
    throw new Error(`Import CSV à garder : lignes attendues au sous-compte 512 du compte bancaire choisi (reçu : « ${compte} »).`)
  const { id, ...champs } = importCsvGarde({ id: genererId(), coproprieteId, banqueId, dateImport, importId: genererId(), nomFichier }, lignes)
  await repoRelevesImportes.create(champs, { id })
  const origine = origineCsv(id)
  return new Map(lignes.map((ligne) => [ligne, origine]))
}

/** Garde ce qu'un import garde avec ses lignes : ses relevés structurés, ou l'import CSV (voir les deux fonctions). */
export async function enregistrerImport(
  coproprieteId: string,
  compte: string,
  aGarder: ImportAGarder,
  lignes: readonly LigneReleve[],
): Promise<Map<LigneReleve, OrigineImport>> {
  if ('releves' in aGarder) return enregistrerRelevesImportes(coproprieteId, compte, aGarder, lignes)
  return enregistrerImportCsv(coproprieteId, compte, aGarder, lignes)
}
