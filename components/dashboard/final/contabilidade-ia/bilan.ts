import { coutMensuelDuGerant, totalMensuelDesAnciensFrais } from '@/lib/btp/compta-btp'
import type { FacturePainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { Country } from '@/lib/config/companyTypes'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { estManque, type Manque } from '../commun/manque'
import { tauxDeStructure, totalDesCharges, type LigneDeCharge } from './charges'
import { anneeEntiere, chargesDuMois, estimerLImpot, moisDActivite, taxeAPayer } from './fiscalite'
import { nombreSur, totauxDes, type LigneCompta } from './lignes'

type Lues<T extends readonly unknown[]> = { [K in keyof T]: Exclude<T[K], Manque> }

/** Le calcul si tout est lu, sinon le premier manque dans l'ordre donné : ce qui dépend d'une donnée absente manque avec elle. */
export function siTout<T extends readonly unknown[], R>(donnees: readonly [...T], calculer: (...lues: Lues<T>) => R): R | Manque {
  return donnees.find(estManque) ?? calculer(...(donnees as unknown as Lues<T>))
}

export interface EntreeDuBilan {
  /** Tous les chantiers de la société, hors annulés ; une liste coupée ne donne pas de total. */
  lignes: readonly LigneCompta[] | Manque
  documents: readonly FacturePainel[] | Manque
  depenses: readonly DepenseObra[] | Manque
  /** Celles que le serveur a rendues d'une liste coupée : les plus récentes. */
  depensesRecentes: readonly DepenseObra[]
  charges: readonly LigneDeCharge[] | Manque
  reglages: BTPSettings | Manque
  /** Faux : la société n'a encore rien enregistré, `reglages` ne porte que les valeurs de l'application. */
  reglagesEnregistres: boolean
  pays: Country
  aujourdhui: Date
}

/** Ce que la société a réglé pour son gérant ; `null` : pas d'objectif. */
function reglagesDuGerant(reglages: BTPSettings, enregistres: boolean) {
  if (!enregistres) return { salaire: 0, cout: 0, amortissements: 0, objectif: null }
  const objectif: number | null | undefined = reglages.objectif_marge_pct
  return {
    salaire: nombreSur(reglages.salaire_patron_mensuel), cout: coutMensuelDuGerant(reglages, { zeroEstUnReglage: true }), amortissements: nombreSur(reglages.amortissements_mensuels),
    objectif: objectif === null || objectif === undefined ? null : nombreSur(objectif),
  }
}

/** Charges de l'onglet ; l'ancienne liste des réglages, reprise dans la nouvelle, ne compte que si celle-ci est vide. */
const fixesParMois = (charges: readonly LigneDeCharge[], { frais_fixes_mensuels: anciennes }: BTPSettings): number =>
  (charges.length > 0 ? totalDesCharges(charges) : totalMensuelDesAnciensFrais(anciennes))

/** Tout ce que la société a produit, dépensé et doit, ou pourquoi on ne le sait pas. */
export function bilanDeLaSociete(entree: EntreeDuBilan) {
  const { lignes, documents, depensesRecentes, charges, reglages, pays, aujourdhui } = entree
  const annee = aujourdhui.getFullYear()
  const totaux = siTout([lignes, documents], (toutes) => totauxDes(toutes.filter(({ chiffre }) => chiffre)))
  // Une dépense qui manque rendrait la marge et l'impôt trop beaux.
  const resultat = siTout([totaux, entree.depenses], (lus) => lus)
  const gerant = siTout([reglages], (lus) => reglagesDuGerant(lus, entree.reglagesEnregistres))
  const parMois = siTout([gerant, charges, reglages], ({ cout, amortissements }, saisies, lus) => chargesDuMois(cout, fixesParMois(saisies, lus), amortissements))
  const mois = siTout([totaux], ({ lignes: comptees }) => moisDActivite(comptees.map(({ depuis }) => depuis), aujourdhui))
  const impot = siTout([resultat, parMois, mois, gerant], ({ marge }, { total }, duree, { salaire }) =>
    estimerLImpot({ pays, marge, parMois: total, mois: duree, annee, salaireDuGerant: salaire }))
  const depenses = entree.depenses === 'incomplète' && anneeEntiere(depensesRecentes, annee) ? depensesRecentes : entree.depenses
  // En franchise, aucune taxe n'est facturée ni récupérée : null.
  const taxe = siTout([documents, depenses, reglages], (factures, achats, { regime_tva: regime }) =>
    (regime === 'franchise' ? null : taxeAPayer({ documents: factures, depenses: achats, annee, pays })))
  const structure = siTout([charges, lignes, documents], (saisies, toutes) => tauxDeStructure(totalDesCharges(saisies), toutes, aujourdhui))
  return { annee, totaux, resultat, objectif: siTout([gerant], ({ objectif }) => objectif), parMois, mois, impot, taxe, structure }
}

export type Bilan = ReturnType<typeof bilanDeLaSociete>
