import { enregistrerCompteBancaire, type SaisieCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { millisecondeSuivante } from './milliseconde-suivante'

/**
 * Montage commun des tests de comptes repris de l'écran « Banque et recouvrement » (cloture-compte-repris-ecran et
 * rappel-compte-repris-ecran) : comptes de test et remise à zéro de la base de démonstration. Fichier d'aide, aucun test :
 * retour SonarCloud de la PR 959 (duplication).
 */

// IBAN de test publiés (exemples déjà utilisés par les tests D-BANQUE) : clés valides, aucun compte réel.
export const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'
export const IBAN_B = 'FR14 2004 1010 0505 0001 3M02 606'

/** Compte créé dans une milliseconde à lui : le tableau des comptes suit l'ordre de création (milliseconde-suivante.ts). */
export const ajouter = async (saisie: Partial<SaisieCompteBancaire> = {}) => {
  await millisecondeSuivante()
  return enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_A, bic: null, etablissement: null, ...saisie })
}
export const ajouterRepris = (montant: string | null, saisie: Partial<SaisieCompteBancaire> = {}) =>
  ajouter({
    nature: 'repris_ancien_gestionnaire',
    libelle: 'Ancien compte',
    iban: IBAN_B,
    ...(montant === null ? {} : { soldeOuverture: { montant, au: '2026-05-01' } }),
    ...saisie,
  })

export async function chargerStore() {
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

/** Corps du beforeEach : base de démonstration remise à zéro, store rechargé, aucun dossier sélectionné. */
export async function preparerBase() {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  await chargerStore()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
}
