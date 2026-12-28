// Société fictive de la Comptabilité BTP : quatre chantiers, deux personnes, des charges fixes et des dépenses, tels que les
// rend GET /api/btp. Montants ronds, pour se vérifier de tête.

import type { LigneRentabilite } from '@/lib/btp/compta-btp'

export const ligneRentabilite = (lignes: Partial<LigneRentabilite> = {}): LigneRentabilite => ({
  chantier_id: 'c-1', titre: 'Chantier Alpha', client: 'Client A', budget: 10000, date_debut: '2030-01-07', date_fin: '2030-03-08',
  statut: 'En cours', marge_prevue_pct: 20, tva_taux: 20, montant_facture: 0, acompte_recu: 0, penalite_retard_jour: 0, jours_prevu: 60,
  total_heures: 80, nb_ouvriers: 2, nb_jours_pointes: 5, cout_main_oeuvre_brut: 1600, cout_charges_patronales: 720, cout_indemnites: 80,
  cout_main_oeuvre_total: 2400, total_materiaux: 1500, total_autres: 600, total_depenses: 2100, cout_total: 4500, ca_reel: 10000,
  benefice_net: 5500, benefice_par_homme_jour: 550, perte_par_jour_retard: 480, detail_ouvriers: [], ...lignes,
})

export const LIGNES: readonly LigneRentabilite[] = [
  ligneRentabilite(),
  // En perte, et plus de jours pointés que de jours prévus.
  ligneRentabilite({
    chantier_id: 'c-2', titre: 'Chantier Beta', statut: 'Terminé', date_debut: '2030-02-04', date_fin: '2030-02-08', budget: 3000, ca_reel: 3000,
    cout_total: 4500, benefice_net: -1500, benefice_par_homme_jour: -150, nb_jours_pointes: 6, perte_par_jour_retard: 400,
  }),
  // Pas commencé : hors des totaux, présent dans le tableau.
  ligneRentabilite({ chantier_id: 'c-3', titre: 'Chantier Gamma', statut: 'En attente', date_debut: '2030-05-06', ca_reel: 8000, cout_total: 0, benefice_net: 8000 }),
]

export const DEPENSES = [
  { id: 'd-1', chantier_id: 'c-1', category: 'materiaux', amount: 1500, date: '2030-01-10', label: 'Matériaux' },
  { id: 'd-2', chantier_id: 'c-1', category: 'carburant', amount: 150, date: '2030-01-11', label: 'Carburant' },
  { id: 'd-3', chantier_id: 'c-1', category: 'peage', amount: 50, date: '2030-01-12', label: 'Péage' },
  { id: 'd-4', chantier_id: 'c-1', category: 'location', amount: 400, date: '2030-01-13', label: 'Location' },
]

export const CHARGES = [
  { id: 'f-1', label: 'Local', montant: 900, frequence: 'mensuel', categorie: 'loyer' },
  { id: 'f-2', label: 'Comptable', montant: 300, frequence: 'trimestriel', categorie: 'comptabilite' },
  { id: 'f-3', label: 'Assurance', montant: 1200, frequence: 'annuel', categorie: 'rc_pro' },
]

export const MEMBRES = [
  { id: 'm-1', prenom: 'Alix', nom: 'Un', type_compte: 'ouvrier', type_contrat: 'cdi', cout_horaire: 20, charges_pct: 50, charges_patronales_pct: 30, panier_repas_jour: 10, indemnite_trajet_jour: 5, actif: true },
  // Sans coût sur la fiche : celui des réglages.
  { id: 'm-2', prenom: 'Bao', nom: 'Deux', type_compte: 'chef_chantier', type_contrat: 'cdd', actif: false },
]

export const REGLAGES = {
  cout_horaire_ouvrier: 25, charges_patronales_pct: 40, salaire_patron_mensuel: 2000, salaire_patron_type: 'net', taux_cotisations_patron: 45,
  statut_juridique: 'sarl', regime_tva: 'reel_normal', taux_is: 25, frais_fixes_mensuels: [{ label: 'Ancien', montant: 1200, frequence: 'annuel' }],
  objectif_marge_pct: 30, amortissements_mensuels: 100,
}
