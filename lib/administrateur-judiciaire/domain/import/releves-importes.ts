import { estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  empreinteReleve,
  type DejaImporte,
  type EmpreinteMouvement,
  type EmpreinteReleve,
} from '@/lib/administrateur-judiciaire/domain/import/doublons-releves'
import type { LigneReleve } from '@/lib/administrateur-judiciaire/domain/import/releve-bancaire'
import type { FormatReleveStructure, MouvementReleve, ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'

/**
 * Relevés importés gardés (décision du 26/11/2026 du référent métier, PR 799) : ce qui est gardé d'un relevé structuré
 * (CFONB 120, camt.053) importé sur un compte bancaire et de chacun de ses mouvements, et ce qui en est relu. Fonctions
 * pures, montants en UNITÉS MINEURES ENTIÈRES de la devise du relevé (les centimes pour l'euro) ; l'écriture est dans
 * db/releves-importes.ts (table locale « relevesImportes », base en version 5).
 * - Point 10 B, « une table des relevés importés » : l'empreinte du relevé (doublons-releves.ts : compte, devise,
 *   identifiant, numéro de séquence, période, soldes d'ouverture et de clôture, totaux), son compte bancaire, sa
 *   copropriété, son format, son nombre de mouvements et sa date d'import. Relue à l'import suivant, elle fait
 *   reconnaître le relevé (dedoublonnerRelevesStructures), qui n'est alors plus compté deux fois.
 * - Point 11 B, « garder les informations du relevé » : sur chaque ligne importée, tout ce que le lecteur rend du
 *   mouvement en plus de la date, du libellé et du montant de la ligne (référence de la banque, date de valeur, payeur,
 *   bénéficiaire, référence de bout en bout, numéro d'écriture, code d'opération, motif de rejet, contre-passation,
 *   enregistrements complémentaires CFONB), et le relevé dont elle vient. Rien n'est choisi ni résumé : ce qui était
 *   perdu à l'enregistrement est gardé tel que lu.
 * - Point 3 C, « reprendre le solde banque du relevé » : le solde de clôture du dernier relevé importé du compte à la
 *   date d'un arrêté est proposé comme solde banque (soldeBanquePropose) ; la saisie à la main reste possible.
 * - Décision du 28/11/2026, #858 · 8, choix A : l'ancien solde du premier relevé importé du compte, avec sa date, sert
 *   à proposer le solde d'ouverture du compte (ancienSoldePremierReleve) ; l'écran le propose, l'utilisateur le confirme.
 * Le CSV n'a ni identifiant de relevé, ni solde, ni référence : rien n'en est gardé ici, son dédoublonnage reste celui de
 * releve-bancaire.ts.
 * 🔵 Choix déduits, à valider : « dernier relevé à la date » = le relevé clos au plus tard ce jour-là, à la date de
 * clôture la plus récente ; s'il est clos avant la date de l'arrêté, des mouvements ont pu passer depuis : le solde
 * reste proposé, et la réserve est dite (`anterieur`). Deux relevés clos le même jour : le dernier enregistré.
 * Décision du 28/11/2026 du référent métier (point #858 · 9, choix A) : un relevé importé par erreur s'annule
 * (annulation-releve.ts). Le relevé gardé reste, marqué `annulation` (jour, motif, précision, nombre d'écritures
 * annulées) ; il n'est jamais supprimé. Un relevé annulé ne compte plus : il n'est plus « déjà importé », ses lignes ne
 * donnent plus d'empreinte de mouvement (dejaImporteSurCompte), et il n'est jamais le dernier relevé du compte
 * (dernierReleveAu). Chaque fonction l'écarte elle-même : aucun appelant n'a à filtrer. `importId` relie les relevés
 * d'un même import (un fichier CFONB porte souvent un relevé par jour) : ordre de la liste, et annulation de tout
 * l'import (décision du 02/12/2026, point 913 · 4 A ; annulation-import.ts). Les deux champs sont facultatifs et non indexés : aucune version de la base.
 * 🔵 À valider (lien avec le point #858 · 2 A) : un relevé annulé n'est plus comparé non plus pour « même identifiant »
 * ni « même période » ; un relevé corrigé par la banque peut donc être importé après l'annulation du relevé gardé.
 *
 * Décision du 02/12/2026 du référent métier (point #913 · 5, choix A : « garder une trace de chaque import CSV pour
 * pouvoir l'annuler ») : un import CSV fait depuis l'écran est gardé lui aussi, dans la même table (ImportCsvGarde,
 * format « csv ») : compte bancaire, copropriété, nom du fichier, jour de l'import, période de ses lignes (première et
 * dernière date) et nombre de lignes écrites. Chacune de ses lignes de banque le cite (OrigineCsv, dans le champ
 * `releve` de l'écriture), comme une ligne d'un relevé cite son relevé : il s'annule donc par le même mécanisme et avec
 * les mêmes refus (annulation-releve.ts). Rien n'est inventé pour lui : un CSV n'a ni identifiant de relevé, ni compte
 * en banque lu, ni solde, ni référence de mouvement. Il ne fait donc jamais reconnaître un relevé (dejaImporteSurCompte,
 * reconnaissance à l'écriture), n'est jamais le dernier relevé d'un compte (dernierReleveAu), et ses lignes restent des
 * lignes sans relevé gardé pour l'analyse d'un relevé structuré (sansEmpreinte). Chaque fonction l'écarte elle-même. Le
 * dédoublonnage d'un CSV reste celui de releve-bancaire.ts. Les imports CSV faits avant cette décision n'ont pas de
 * trace, et aucune n'est reconstituée. Les champs `format` et `nomFichier` ne sont pas indexés : aucune version de la base.
 */

/** Motifs proposés pour l'annulation d'un relevé importé par erreur (les raisons citées par la décision, et « autre »). */
export const MOTIFS_ANNULATION_RELEVE = {
  mauvaise_fiche: 'Importé sur la mauvaise fiche de compte',
  mauvaise_copropriete: 'Importé dans la mauvaise copropriété',
  autre: 'Autre erreur',
} as const

export type MotifAnnulationReleve = keyof typeof MOTIFS_ANNULATION_RELEVE

/** Annulation d'un relevé gardé : ce qui en est dit sur le relevé (les écritures contraires sont au journal). */
export interface AnnulationReleve {
  /** Jour de l'annulation (AAAA-MM-JJ, jour courant de l'application). */
  le: string
  motif: MotifAnnulationReleve
  /** Précision libre ; obligatoire pour le motif « autre ». */
  precision: string | null
  /** Écritures de banque (512) annulées par une écriture contraire. */
  lignes: number
  /** Écritures d'attente (471) annulées de même. */
  aVentiler: number
}

/** Ce que le lecteur rend d'un mouvement en plus de la ligne (date, libellé, montant). */
export type InformationsMouvement = Omit<MouvementReleve, keyof LigneReleve>

/** Informations du mouvement gardées sur la ligne importée, avec le relevé gardé dont elle vient. */
export interface OrigineReleve extends InformationsMouvement {
  /** Identifiant du relevé gardé (table « relevesImportes »). */
  releveId: string
}

/** Relevé importé gardé : son empreinte, où et quand il a été importé. */
export interface ReleveImporte extends EmpreinteReleve {
  id: string
  /** Syndicat propriétaire du compte (D1). */
  coproprieteId: string
  /** Compte bancaire sur lequel le relevé a été importé. */
  banqueId: string
  format: FormatReleveStructure
  /** Rang du relevé dans son fichier, à partir de 1. */
  rang: number
  decimales: number
  /** Mouvements du relevé, et ceux repris à l'import (les autres : écartés comme déjà importés d'un autre relevé). */
  nombreMouvements: number
  nombreMouvementsRepris: number
  /** Jour de l'import (AAAA-MM-JJ, jour courant de l'application). */
  dateImport: string
  /** Import dont vient le relevé : le même pour tous les relevés d'un fichier. Absent d'un relevé gardé avant ce champ. */
  importId?: string
  /** Relevé annulé (importé par erreur) ; absent ou null : relevé en place. */
  annulation?: AnnulationReleve | null
}

/**
 * Import CSV gardé (décision du 02/12/2026, point #913 · 5 A ; voir l'en-tête). Mêmes champs de suivi qu'un relevé gardé
 * (compte bancaire, copropriété, jour de l'import, import, annulation, nombre de lignes, période), sans empreinte ni solde.
 */
export interface ImportCsvGarde {
  id: string
  coproprieteId: string
  banqueId: string
  format: 'csv'
  /** Nom du fichier choisi ; null : texte collé ou retouché à la main, dont aucun nom de fichier n'est sûr. */
  nomFichier: string | null
  /** Toujours 1 : un fichier CSV est un seul import gardé. */
  rang: 1
  /** Date de la première et de la dernière ligne écrite (AAAA-MM-JJ) : la période de l'import. */
  dateOuverture: string
  dateCloture: string
  /**
   * Lignes écrites. Les deux nombres sont égaux : un CSV n'est jamais repris en partie (ses doublons, écartés à
   * l'analyse, ne sont pas des lignes de l'import).
   */
  nombreMouvements: number
  nombreMouvementsRepris: number
  /** Jour de l'import (AAAA-MM-JJ, jour courant de l'application). */
  dateImport: string
  importId?: string
  /** Import annulé (importé par erreur) ; absent ou null : import en place. */
  annulation?: AnnulationReleve | null
}

/** Ce que garde la table des relevés importés : un relevé structuré, ou un import CSV. */
export type ImportGarde = ReleveImporte | ImportCsvGarde

/** Vrai pour un import CSV gardé. */
export const estImportCsv = (garde: ImportGarde): garde is ImportCsvGarde => garde.format === 'csv'

/** Relevés structurés parmi les imports gardés, dans l'ordre reçu (les imports CSV n'ont ni empreinte ni solde). */
export function relevesStructures<G extends ImportGarde>(gardes: readonly G[]): Extract<G, ReleveImporte>[] {
  return gardes.filter((garde): garde is Extract<G, ReleveImporte> => garde.format !== 'csv')
}

/** Ligne écrite par un import CSV gardé : l'import dont elle vient, rien d'autre (le CSV ne porte aucune information de mouvement). */
export interface OrigineCsv {
  /** Identifiant de l'import CSV gardé (table « relevesImportes ») : le même champ que pour un relevé. */
  releveId: string
  format: 'csv'
}

/** Origine d'une ligne de banque importée : un relevé gardé et son mouvement, ou un import CSV gardé. */
export type OrigineImport = OrigineReleve | OrigineCsv

export const origineCsv = (releveId: string): OrigineCsv => ({ releveId, format: 'csv' })

/** Vrai pour une ligne d'un import CSV gardé. */
export const estOrigineCsv = (origine: OrigineImport): origine is OrigineCsv => 'format' in origine && origine.format === 'csv'

/**
 * Vrai pour une ligne sans relevé gardé : sans origine (import CSV d'avant la décision du 02/12/2026, import antérieur
 * à la table), ou venue d'un import CSV gardé. Aucune empreinte de mouvement ne vient d'elle.
 */
export const sansEmpreinte = (origine: OrigineImport | null | undefined): boolean => !origine || estOrigineCsv(origine)

/** Marque d'un import CSV à garder, telle que l'écran la donne avec ses lignes : le nom du fichier choisi (null : aucun). */
export interface FichierCsv {
  format: 'csv'
  nomFichier: string | null
}

/** Ce que l'import CSV gardé reprend de l'import : où, quand, et le nom du fichier. */
export interface ContexteImportCsv {
  id: string
  coproprieteId: string
  banqueId: string
  dateImport: string
  importId?: string
  /** Nom du fichier choisi ; null ou vide : aucun. */
  nomFichier: string | null
}

/**
 * Import CSV à garder pour ces lignes écrites (dates AAAA-MM-JJ) : période de la première à la dernière date, nombre de
 * lignes, nom du fichier rogné (vide : null). Lève une erreur, rien n'étant inventé, pour un import sans ligne ou une date
 * illisible.
 */
export function importCsvGarde(contexte: ContexteImportCsv, lignes: readonly Pick<LigneReleve, 'date'>[]): ImportCsvGarde {
  if (lignes.length === 0) throw new Error('Import CSV sans ligne : rien à garder.')
  const illisible = lignes.find((ligne) => !estDateIsoValide(ligne.date))
  if (illisible) throw new Error(`Import CSV : date de ligne illisible (« ${illisible.date} »).`)
  const dates = lignes.map((ligne) => ligne.date).sort((a, b) => a.localeCompare(b)),
    nomFichier = contexte.nomFichier?.trim() || null
  return {
    ...contexte,
    format: 'csv',
    nomFichier,
    rang: 1,
    dateOuverture: dates[0],
    dateCloture: dates.at(-1) ?? dates[0],
    nombreMouvements: lignes.length,
    nombreMouvementsRepris: lignes.length,
  }
}

/** Vrai pour un relevé ou un import CSV annulé : il reste gardé, mais ne compte plus. */
export const estReleveAnnule = (releve: Pick<ImportGarde, 'annulation'>): boolean => releve.annulation != null

/** Relevé retenu à l'analyse, avec ceux de ses mouvements qui sont repris (lignes à écrire). */
export interface ReleveRepris {
  releve: ReleveCompte
  repris: readonly MouvementReleve[]
}

export interface ContexteImport {
  id: string
  coproprieteId: string
  banqueId: string
  dateImport: string
  /** Import dont vient le relevé (le même pour tous les relevés d'un fichier) ; absent : non gardé. */
  importId?: string
}

/** Relevé à garder pour un relevé repris à l'import. */
export function releveImporte({ releve, repris }: ReleveRepris, contexte: ContexteImport): ReleveImporte {
  return {
    ...contexte,
    format: releve.format,
    rang: releve.rang,
    decimales: releve.decimales,
    nombreMouvements: releve.mouvements.length,
    nombreMouvementsRepris: repris.length,
    ...empreinteReleve(releve),
  }
}

/** Informations à garder sur la ligne écrite pour ce mouvement. */
export function origineDuMouvement(releveId: string, mouvement: MouvementReleve): OrigineReleve {
  // La date, le libellé et le montant sont ceux de la ligne écrite : ils ne sont pas gardés une seconde fois.
  const { date: _date, libelle: _libelle, montant: _montant, ...informations } = mouvement
  return { releveId, ...informations }
}

/** Ligne de banque déjà enregistrée : sa date (AAAA-MM-JJ) et, si elle vient d'un relevé ou d'un import CSV gardé, son origine. */
export interface LigneImportee {
  date: string
  releve?: OrigineImport | null
}

/**
 * Ce qui a déjà été importé, relu de ce qui est gardé : les relevés gardés (rendus tels quels, pour que l'appelant les
 * retrouve) et les mouvements des lignes qui en viennent. Une ligne sans origine (CSV d'avant la décision du 02/12/2026,
 * import antérieur à la table), venue d'un import CSV gardé, ou dont le relevé n'est pas parmi les relevés reçus ne
 * donne aucune empreinte : rien n'est inventé pour elle. Les imports CSV gardés ne sont pas rendus (aucune empreinte).
 * Un relevé annulé (décision du 28/11/2026, point #858 · 9 A) n'est pas rendu, et ses lignes ne donnent aucune empreinte :
 * le relevé peut être importé de nouveau, sur la même fiche ou sur une autre.
 */
export function dejaImporteSurCompte<R extends ImportGarde>(
  releves: readonly R[],
  lignes: readonly LigneImportee[],
): DejaImporte & { releves: readonly Extract<R, ReleveImporte>[] } {
  const enPlace = relevesStructures(releves).filter((releve) => !estReleveAnnule(releve))
  const parId = new Map<string, ReleveImporte>(enPlace.map((releve) => [releve.id, releve]))
  const mouvements: EmpreinteMouvement[] = []
  for (const ligne of lignes) {
    const origine = ligne.releve
    if (!origine || estOrigineCsv(origine)) continue
    const releve = parId.get(origine.releveId)
    if (!releve) continue
    mouvements.push({
      compte: releve.compte,
      devise: releve.devise,
      date: ligne.date,
      montantMineur: origine.montantMineur,
      referenceBanque: origine.referenceBanque,
      numeroEcriture: origine.numeroEcriture,
    })
  }
  return { releves: enPlace, mouvements }
}

/** Devise et décimales de la comptabilité : seuls ces relevés donnent un solde en centimes d'euro. */
const DEVISE_COMPTABLE = 'EUR'
const DECIMALES_COMPTABLES = 2

/**
 * Dernier relevé importé du compte à une date (AAAA-MM-JJ, ce jour compris) : clos au plus tard ce jour-là, à la date de
 * clôture la plus récente ; à dates égales, le dernier de la liste (ordre d'enregistrement de la base). Null sans relevé,
 * ou si la date est illisible. Un relevé d'une autre devise, à la date ou au solde de clôture illisibles, est ignoré, comme
 * un relevé annulé (son solde de clôture n'est plus proposé) et comme un import CSV gardé (il n'a pas de solde).
 */
export function dernierReleveAu<R extends ImportGarde>(releves: readonly R[], banqueId: string, dateIso: string): Extract<R, ReleveImporte> | null {
  if (!estDateIsoValide(dateIso)) return null
  let dernier: Extract<R, ReleveImporte> | null = null
  for (const releve of relevesStructures(releves)) {
    if (releve.banqueId !== banqueId || estReleveAnnule(releve)) continue
    if (releve.devise !== DEVISE_COMPTABLE || releve.decimales !== DECIMALES_COMPTABLES) continue
    if (!estDateIsoValide(releve.dateCloture) || !Number.isSafeInteger(releve.soldeClotureMineur)) continue
    if (releve.dateCloture > dateIso) continue
    if (dernier === null || releve.dateCloture >= dernier.dateCloture) dernier = releve
  }
  return dernier
}

/** Solde banque proposé à l'ouverture d'un arrêté, et d'où il vient. */
export interface SoldeBanquePropose {
  /** Solde de clôture du relevé, en centimes entiers signés (négatif : découvert). */
  centimes: number
  /** Date de clôture du relevé (AAAA-MM-JJ) : la source dite à l'écran (« relevé du JJ/MM/AAAA »). */
  dateReleve: string
  /** Relevé clos avant la date de l'arrêté : des mouvements ont pu passer depuis, le solde est à vérifier. */
  anterieur: boolean
}

/** Solde banque proposé pour un arrêté du compte à cette date ; null : rien à proposer (voir dernierReleveAu). */
export function soldeBanquePropose(releves: readonly ImportGarde[], banqueId: string, dateArrete: string): SoldeBanquePropose | null {
  const releve = dernierReleveAu(releves, banqueId, dateArrete)
  if (!releve) return null
  return { centimes: releve.soldeClotureMineur, dateReleve: releve.dateCloture, anterieur: releve.dateCloture < dateArrete }
}

/** Ancien solde du premier relevé importé d'un compte, et ce relevé. */
export interface AncienSoldePremierReleve<R extends ReleveImporte = ReleveImporte> {
  /** Ancien solde du relevé, en centimes entiers signés (négatif : découvert). */
  centimes: number
  /** Date de l'ancien solde (AAAA-MM-JJ), telle que lue sur le relevé. */
  au: string
  releve: R
}

/** Ancien solde lisible en centimes d'euro : relevé en euros à deux décimales, montant entier. */
const ancienSoldeLisible = (releve: ReleveImporte): boolean =>
  releve.devise === DEVISE_COMPTABLE && releve.decimales === DECIMALES_COMPTABLES && Number.isSafeInteger(releve.soldeOuvertureMineur)

/**
 * Ancien solde du premier relevé importé du compte (décision du 28/11/2026 du référent métier, #858 · 8, choix A : le
 * solde d'ouverture du compte se propose à partir de lui) : montant et date tels que lus sur le relevé (#848 · 2, choix
 * B : le solde d'ouverture est un solde de fin de journée, recopié tel quel). Le premier relevé est celui dont l'ancien
 * solde est le plus ancien, quel que soit l'ordre des imports : c'est l'ancien solde qui manque au solde du compte, fait
 * des seules lignes importées. Un relevé annulé ne compte pas, ni un import CSV gardé (#913 · 5 A : il n'a pas d'ancien
 * solde, comme pour dernierReleveAu). Null, rien à proposer : aucun relevé en place sur le compte ; une date d'ancien
 * solde illisible sur l'un d'eux (le premier ne se reconnaît plus) ; premier relevé sans ancien solde lisible (autre
 * devise, autres décimales, montant illisible), sans passer au relevé suivant ; deux premiers relevés du même jour aux
 * anciens soldes différents. À anciens soldes égaux, le premier enregistré est rendu.
 */
export function ancienSoldePremierReleve<R extends ImportGarde>(
  releves: readonly R[],
  banqueId: string,
): AncienSoldePremierReleve<Extract<R, ReleveImporte>> | null {
  const duCompte = relevesStructures(releves).filter((releve) => releve.banqueId === banqueId && !estReleveAnnule(releve))
  if (duCompte.length === 0 || duCompte.some((releve) => !estDateIsoValide(releve.dateOuverture))) return null
  const jour = duCompte.reduce((min, releve) => (releve.dateOuverture < min ? releve.dateOuverture : min), duCompte[0].dateOuverture)
  const premiers = duCompte.filter((releve) => releve.dateOuverture === jour)
  const [premier] = premiers
  if (!premiers.every(ancienSoldeLisible) || premiers.some((releve) => releve.soldeOuvertureMineur !== premier.soldeOuvertureMineur)) return null
  return { centimes: premier.soldeOuvertureMineur, au: premier.dateOuverture, releve: premier }
}
