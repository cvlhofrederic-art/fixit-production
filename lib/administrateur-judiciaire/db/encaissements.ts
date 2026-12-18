import { lireModeComptesDuMandat } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { genererId } from '@/lib/administrateur-judiciaire/db/ids'
import { journaliserActivite, type OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import {
  ajDb,
  type Banque,
  type CleRepartitionEnregistree,
  type CompteCoproprietaireEnregistre,
  type Copropriete,
  type EcheanceAppelEnregistree,
  type EncaissementCoproprietaireEnregistre,
  type IdentiteEnregistree,
  type Lot,
  type PieceTraitementEnregistree,
  type PositionEnregistree,
} from '@/lib/administrateur-judiciaire/db/schema'
import { enregistrerPieceTraitement, marquerPieceEncaissementsAnnulee } from '@/lib/administrateur-judiciaire/db/traitements'
import {
  avertissementsDeLaReimputation,
  statutRecouvrementIllisible,
  type DossierDeRecouvrementLu,
  type FaitsDuCompte,
} from '@/lib/administrateur-judiciaire/domain/avertissements-reimputation'
import { dateIsoVersFr, estAnneeImprobable, messagePlausibilite, plausibiliteDate, verifierAujourdhui } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ModeComptesLu } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { bornesDesExercices, exerciceDe, type BornesExercice } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import {
  annulerEncaissement,
  annulerPieceEncaissements,
  enregistrerEncaissement,
  FAMILLES_ENCAISSEMENT,
  MOTIFS_ERREUR_DE_SAISIE,
  traitementEncaissements,
  type EncaissementAContrePasser,
  type EncaissementEnregistre,
  type FamilleEncaissement,
  type JournalEncaissement,
  type MotifErreurDeSaisie,
  type ReclassementEcrit,
  type SaisiePieceEncaissement,
} from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { numeroCompteCoproprietaire } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import type { CleRapprochement } from '@/lib/administrateur-judiciaire/domain/import/releve-bancaire'
import {
  imputerEncaissements,
  type Encaissement,
  type PosteDette,
  type ResultatImputation,
} from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { CYCLES_PIECE, segmentComptableSyndicat, STATUT_PIECE_ANNULEE } from '@/lib/administrateur-judiciaire/domain/journal-traitements'
import { lireStatutRecouvrement } from '@/lib/administrateur-judiciaire/domain/recouvrement'
import {
  imputationDOrigine,
  lignesEcrites,
  postesDeLImputation,
  postesDesComptes,
  soldesDesComptes,
  type DonneesPostes,
  type EcartCompte,
  type ImputationEcrite,
  type ReimputationEcrite,
  type SoldeCompte,
} from '@/lib/administrateur-judiciaire/domain/postes-comptes'
import {
  mentionReimputation,
  mouvementsReclassement,
  ordreDesEncaissements,
  postesSansSuffixe,
  RefusDeReimputation,
  rejouerSuffixe,
  SUITE_REFUS_REIMPUTATION,
  traitementReclassement,
  verifierRejeuABlanc,
  type CauseMentionnee,
  type EncaissementARejouer,
  type Rejeu,
} from '@/lib/administrateur-judiciaire/domain/reimputation-encaissements'
import type { LigneMouvement } from '@/lib/administrateur-judiciaire/domain/traitements'
import { DATE_DU_JOUR_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Imputation des encaissements aux comptes copropriétaires D2 : lecture des postes d'un compte, écriture d'un encaissement
 * imputé, réimputation dans l'ordre des dates d'un encaissement saisi en retard, annulation (rejet de la banque, erreur de
 * saisie) avec la réimputation d'office des encaissements qui suivent l'encaissement annulé. Couche données, sans écran
 * (réponses du référent métier du 22/11/2026 sur l'écran « Appels de fonds », points ap-h02 et ap-02 : première PR de
 * suite, avant toute diffusion d'avis) ; lecture et hook de l'écran des encaissements prêts, à brancher
 * (lireDonneesEncaissements, use-encaissements.ts), avec les aperçus sans écriture. L'écran d'où viendront les
 * encaissements (Trésorerie, import du relevé) se branchera ensuite ; l'ancien circuit
 * (donnees-store.imputerEncaissement : ancienne fiche copropriétaire et table `impayes`) reste en place jusque-là.
 *
 * CONCEPTION
 * 1. D'où viennent les postes d'un compte : ils ne sont PAS dans une table. Le dû se relit de l'échéancier appelé
 *    (échéances « Appelé » par une pièce « Appel de fonds », réparties de nouveau sur leur clé, au compte redevable à
 *    l'exigibilité), recoupé appel par appel et compte par compte avec les débits 450 de la pièce d'appel ; le réglé est
 *    la somme des lignes d'imputation des encaissements non annulés (domain/postes-comptes.ts). Pourquoi pas une table des
 *    postes : le dû est déjà dans la pièce d'appel et le réglé dans les encaissements ; une table les recopierait, et un
 *    réglé tenu à jour à chaque encaissement et à chaque annulation pourrait s'écarter de ce qui est écrit. Le prix : une
 *    clé ou des positions modifiées après un appel rendent la répartition relue différente de l'écriture ; le recoupement
 *    le voit et met les SEULS comptes touchés en écart (EtatDesComptes.ecarts : série, appel, échéances, lots) : leurs
 *    postes ne sont pas rendus et leurs encaissements sont refusés ; les autres comptes du syndicat continuent.
 * 2. Ce qui est enregistré, dans UNE transaction (une erreur n'écrit rien) : la pièce du journal des traitements
 *    (enregistrerPieceTraitement : numéro de la séquence du cabinet, syndicat et mandat, D1) et, pour chaque encaissement,
 *    une ligne de la table `encaissements` (version 4) : l'encaissement du domaine (pièce, journal de banque, statut,
 *    traitement : encaissements-pieces.EncaissementEnregistre), son syndicat, son rang dans le lot et son imputation
 *    (lignes par poste, reliquat, signalements). La pièce de traitement ne peut pas porter ces données : elle ne dit ni le
 *    lot d'un poste (deux lots d'un même compte sur une même échéance), ni la pièce de banque, ni le statut « Rapproché »,
 *    ni l'annulation.
 * 3. Comment un encaissement est enregistré puis imputé (ecrireEncaissements) : contrôles (syndicat, compte du syndicat
 *    sans écart, compte bancaire du syndicat, solde repris, date), enregistrerEncaissement (pièce et journal), imputation
 *    sur les postes relus dans la transaction (imputation-encaissements.imputerEncaissements : désignation du débiteur,
 *    puis dettes échues de la plus ancienne à la plus récente, au prorata à ancienneté égale, C. civ. art. 1342-10 ;
 *    reliquat « à imputer » ; fonds de travaux non échu jamais servi d'office), chaque encaissement d'un même lot partant
 *    des soldes laissés par le précédent, puis écriture R7 et R8 (traitementEncaissements : débit du 512, crédit du 450,
 *    l'appel d'origine sur chaque crédit). Deux écritures successives s'enchaînent de la même façon : la seconde relit le
 *    réglé.
 * 4. Quel compte 450 est crédité : pour chaque poste, celui que SON appel a débité (PosteDette.planCompte, relu de la
 *    pièce d'appel) : le 45000, ou le 450-1 du budget si l'appel a été écrit avec les sous-comptes (J67, R104). Aucun
 *    réglage n'est passé ici : un 450-1 créé en cours d'année laisse les appels antérieurs au 45000, et un même
 *    encaissement peut créditer les deux sans compensation (arrêté du 14/03/2005, art. 9). Le reliquat va au 45000.
 * 5. Comment il est annulé : DEUX circuits, et eux seuls (l'annulation générique des pièces, db/traitements.ts, refuse les
 *    familles d'encaissement ; une pièce d'origine déjà « Annulé » interdit toute seconde écriture contraire).
 *    a. Rejet de la banque (annulerEncaissementEcrit, F110) : écriture contraire des seules lignes de l'encaissement,
 *       prises dans la pièce d'origine (encaissements-pieces.annulerEncaissement), d'après les lignes gardées sur
 *       l'encaissement (poste, montant, appel d'origine, compte crédité), SANS relire les postes : un chèque impayé
 *       s'annule même si le compte est en écart (la banque l'a déjà rejeté ; le compte reste en écart). Elle est
 *       enregistrée comme une pièce « Annulation d'encaissement », datée du débit de la banque ; l'encaissement passe
 *       « Annulé » et garde son imputation pour mémoire ; ses lignes ne comptent plus dans le réglé : les postes
 *       redeviennent dus à leur exigibilité d'origine. La pièce d'origine ne change pas (elle peut porter d'autres
 *       encaissements). Pour un encaissement réimputé : deux écritures, point 6. Les encaissements qui le suivent sur
 *       son compte sont réimputés d'office : point 8.
 *    b. Erreur de saisie (annulerPieceEncaissementsPourErreur) : point 7.
 * 6. Réimputation dans l'ordre des dates (ecrireEncaissements avec `reimputerDansLOrdreDesDates` ; fonctions pures et
 *    détail du rejeu : domain/reimputation-encaissements.ts).
 *    - Ce qui est stocké. `imputation` porte TOUJOURS l'imputation COURANTE de l'encaissement : les lecteurs (réglé,
 *      soldes, postes d'une annulation) ne changent pas de sens. Chaque réimputation s'AJOUTE à `reimputations` : pièce de
 *      reclassement (nulle sans pièce, voir plus bas), date, cause (paiement saisi en retard, rejet de la banque ou
 *      erreur de saisie, avec la pièce en cause), imputation d'avant copiée, lignes de cet encaissement dans la pièce de
 *      reclassement, mention. L'encaissement qui cause la réimputation garde `reclassementIds`. Propriétés non
 *      indexées : aucune version de la base. Le journal d'activité garde un « update » (avant, après) par encaissement
 *      réimputé. Aucune pièce comptable n'est jamais réécrite (arrêté du 14/03/2005, art. 5) : l'imputation gardée sur
 *      l'encaissement est une information d'affectation (lettrage), mise à jour avec son historique complet, ajouté,
 *      jamais effacé. `imputationDOrigine` ne sert qu'à retrouver les lignes dans la pièce d'origine.
 *    - Ordre des encaissements d'un compte : date, numéro de la pièce d'origine, rang dans le lot, identifiant ; jamais
 *      l'horodatage (deux lots du même jour peuvent s'écrire dans la même milliseconde).
 *    - Déclenchement pour un paiement saisi en retard : sur demande de l'appelant, jamais d'office (décision du
 *      30/11/2026, question 1). Sans la demande, le refus d'origine (verifierOrdreDesDates). Demandée sans encaissement
 *      postérieur : circuit ordinaire. Aucune fonction « réimputer un compte » : elle rouvrirait la réimputation du
 *      reliquat (F105), non décidée.
 *    - Périmètre : par compte crédité par le lot. Sont rejoués les encaissements NON annulés du compte, de date
 *      STRICTEMENT postérieure à celle du lot (le même jour, ils restent avant : l'ordre de saisie fait foi). Plusieurs
 *      paiements en retard d'un même compte dans le lot : imputés dans l'ordre reçu, puis les postérieurs rejoués une fois.
 *    - Garde du rejeu à blanc (décision du 30/11/2026, question 4 : refus gardé jusqu'à la décision F105), vrai rejeu,
 *      désignation du débiteur (décision du 30/11/2026, question 5 : la part du paiement qui ne trouve plus le poste
 *      désigné reste « à imputer », au crédit du compte) : voir le domaine. Tout refus n'écrit rien.
 *    - Pièce de reclassement : une par compte réimputé, aucune si rien ne change ; famille « Correction de mouvements »
 *      (décision du 30/11/2026, question 3), statut « Enregistré », sans renvoi d'annulation ; débit du 450 avec
 *      l'origine perdue, crédit avec l'origine gagnée, le compte copropriétaire en lien, AUCUNE ligne 512 : une écriture
 *      au journal, même sur un seul compte 450 (décision du 30/11/2026, question 2). Datée du jour du traitement
 *      (`aujourdhui`), jamais du jour du paiement en retard (décision du 30/11/2026, question 6, conforme à la décision
 *      du 17/11/2026, J67, R121 à R123, domain/verrou-saisie.ts : une erreur trouvée après la clôture se corrige par une
 *      écriture contraire datée dans la période ouverte). Ce jour n'est contrôlé que si une pièce est écrite, et sur les
 *      seuls encaissements dont l'imputation change : refus s'il est hors des exercices du syndicat ouverts dans VitFix
 *      (règle de la question 6 bis, appliquée ici par analogie), ou antérieur à l'une des pièces que le reclassement
 *      corrige (pièce d'origine de chaque encaissement réimputé, ses pièces de reclassement antérieures : arrêté du
 *      14/03/2005, art. 5, 🔵 déduit, journal-traitements.ts : l'écriture contraire annule une écriture passée, elle ne
 *      la précède pas). Un encaissement d'un exercice arrêté ou approuvé se corrige ainsi dans l'exercice ouvert, la
 *      mention portant les dates (décision du 30/11/2026, question 7).
 *    - Sans pièce (décision du 30/11/2026, question 18) : un rejeu qui ne déplace l'imputation qu'entre les lots d'un même
 *      appel (arrondi du prorata, ou désignation du poste d'un lot) ne change rien par compte 450 et par appel d'origine :
 *      il n'y a aucune ligne à écrire. L'imputation gardée est mise à jour SANS pièce, avec son entrée d'historique
 *      (`traitementId` nul, cause, imputation d'avant, mention) et son entrée « update » au journal d'activité ; le
 *      résultat la rend à part (`misesAJourSansPiece`). Si un autre encaissement du même compte a des lignes à écrire,
 *      la pièce du compte est écrite et les deux y sont rattachés.
 *    - Pièce justificative (arrêté, art. 4 ; décret n° 2005-240, art. 6) : la « mention », gardée sur chaque encaissement
 *      réimputé. Le journal des traitements n'a AUCUN champ de libellé : l'art. 4 n'est satisfait que par cette mention ;
 *      le libellé d'écriture reste à brancher (état préexistant, le même que pour F110).
 *    - Le paiement en retard : pièce « Encaissement » ordinaire, à sa date, débit du 512 et crédit du 450 sur son
 *      imputation chronologique (sa numérotation : voir les notes).
 *    - Pièce de reclassement absente ou « Annulé » : le compte passe en écart (postes-comptes.ts).
 *    - Rejet de la banque d'un encaissement réimputé : DEUX pièces. (a) « Annulation d'encaissement », datée du débit de
 *      la banque, qui contre-passe exactement ses lignes d'ORIGINE (512 et crédits d'origine) ; (b) « Correction de
 *      mouvements », datée du jour de la saisie de l'annulation, qui contre-passe le net de ses lignes de reclassement,
 *      retrouvées dans leurs pièces ; (b) n'est écrite, et son jour contrôlé, que si ces reclassements ne se compensent
 *      pas. Refus si (b) précéderait une pièce de reclassement, si son jour est hors des exercices ouverts, si une pièce
 *      de reclassement est absente ou annulée, ou si lignes d'origine et nets des reclassements ne redonnent pas
 *      l'imputation courante. Le net par appel d'origine est juste ; entre le reclassement et la correction (b), le grand
 *      livre garde un décalage par appel d'origine : c'est la réalité de la saisie.
 * 7. Annulation d'une pièce pour erreur de saisie (annulerPieceEncaissementsPourErreur), à part du rejet de la banque :
 *    pour les vraies erreurs seulement (montant, compte, doublon ; décision du 30/11/2026, question 16 : les autres
 *    motifs restent refusés jusqu'à l'écran des encaissements), JAMAIS pour remettre dans l'ordre un encaissement saisi
 *    dans le désordre des dates (c'est le point 6). Écriture contraire de TOUTE la pièce, 512 compris, dans une pièce
 *    « Annulation d'encaissement pour erreur de saisie » (décision du 30/11/2026, question 12 : famille propre à VitFix,
 *    domain/familles-traitement.ts, que le journal distingue du rejet de la banque), datée du jour de la correction,
 *    jamais avant la pièce, dans un exercice ouvert ; la pièce d'origine passe « Annulé »
 *    (db/traitements.marquerPieceEncaissementsAnnulee) ; chaque encaissement passe « Annulé », `nature: 'erreur-saisie'` :
 *    il n'a jamais été reçu, le rapprochement ne le pointe jamais. Les encaissements réimputés de la pièce : une
 *    « Correction de mouvements » du même jour contre-passe leurs reclassements (comme au point 6). Toujours la pièce
 *    entière : ni un seul encaissement d'un lot, ni une pièce dont un encaissement a déjà été rejeté par la banque
 *    (décision du 30/11/2026, question 13) ; jamais un encaissement pointé au rapprochement (question 14) ; pour une
 *    erreur de compte au montant bancaire exact, contre-passation totale puis ressaisie, pas de virement de 450 à 450
 *    (question 15). Les encaissements postérieurs des comptes de la pièce sont réimputés d'office : point 8. La
 *    ressaisie passe par ecrireEncaissements, sous de nouveaux identifiants ; si sa date précède le dernier
 *    encaissement du compte : point 6.
 * 8. Réimputation d'office après une annulation (décisions du 30/11/2026, questions 8, 9 et 10 : « réimputer d'office
 *    les encaissements postérieurs du compte, dans l'ordre des dates, comme pour un paiement en retard »). Un
 *    encaissement postérieur a été imputé sur les soldes laissés par l'encaissement annulé ; annuler celui-ci sans
 *    réimputer celui-là fausserait l'ordre des paiements (C. civ. art. 1342-10 ; arrêté du 14/03/2005, art. 9).
 *    - Périmètre : par compte d'un encaissement annulé, les encaissements NON annulés qui le suivent dans l'ordre du
 *      compte (date, numéro de pièce, rang : le même jour, un encaissement d'une pièce postérieure suit).
 *    - Cœur du point 6 : garde du rejeu à blanc (les suivants se rejouent d'abord à l'identique AVEC l'encaissement
 *      annulé), puis vrai rejeu SANS lui, chacun à sa date ; une pièce « Correction de mouvements » par compte dont une
 *      imputation change, datée du jour de la saisie de l'annulation (jamais du débit de la banque), contrôlée comme au
 *      point 6 ; sans pièce si seule la répartition entre les lots d'un même appel change ; la cause gardée nomme
 *      l'encaissement annulé, sa pièce d'origine et sa pièce d'annulation. Tout est préparé AVANT toute écriture.
 *    - Rejet de la banque (question 9) : `reimputations` et `misesAJourSansPiece` du résultat. Fondement du rejeu
 *      « comme s'il n'avait jamais été reçu » : un chèque ne paie que s'il est encaissé (voir les sources).
 *      🔵 Choix fait en codant : si les suivants ne peuvent pas être rejoués (compte en écart, garde du rejeu à blanc,
 *      désignation qui n'avait pas joué), le rejet de la banque est écrit QUAND MÊME, sans les réimputer, et le résultat
 *      le dit (`suivantsNonReimputes`, avec le motif) : le relevé porte ce débit, le refuser laisserait le 512 faux ; la
 *      garde du rejeu à blanc refuse ensuite toute réimputation de ce compte. Seuls ces refus attendus
 *      (reimputation-encaissements.RefusDeReimputation) sont rendus ainsi : toute autre erreur est une anomalie
 *      technique, relancée telle quelle, et rien n'est écrit. Un jour de saisie hors des exercices
 *      ouverts, ou antérieur à une pièce corrigée, refuse au contraire le rejet (il suffit de corriger le jour), comme
 *      pour la correction des reclassements de l'encaissement rejeté. 🔵 Limite de ce choix, à soumettre avec lui : le
 *      jour de la saisie ne se « corrige » pas quand aucun exercice ouvert dans VitFix ne le comprend (début janvier,
 *      exercice suivant pas encore ouvert : un chèque de décembre rejeté et suivi d'un virement ne peut pas être
 *      annulé, et aucun écran n'ouvre un exercice hors de l'écriture d'un appel) ; le 512 reste alors en désaccord avec
 *      le relevé, ce que le choix précédent voulait éviter.
 *    - Rejet de la banque du paiement en retard qui avait CAUSÉ une réimputation (question 10 : « contre-passer le
 *      reclassement et rendre au virement son imputation d'avant ») : c'est ce même rejeu sans lui. Dans le cas simple,
 *      la pièce écrite contre-passe le reclassement ligne pour ligne et chaque encaissement retrouve l'imputation de
 *      sa pièce d'origine ; l'entrée d'historique nomme les reclassements défaits (`defait`) et, par leur jour, les
 *      mises à jour sans pièce défaites (`misesAJourDefaites` : question 18), et la mention les cite. 🔵 Choix fait en codant :
 *      le rejeu, plutôt que la recopie de l'imputation d'avant, parce que d'autres encaissements ont pu être saisis
 *      depuis ; les deux donnent le même résultat tant qu'il n'y en a pas.
 *    - Erreur de saisie (question 8) : même rejeu, cause « erreur de saisie ». L'annulation pour erreur est une
 *      correction voulue, pas un fait de la banque : si les encaissements postérieurs ne peuvent pas être rejoués, elle
 *      est REFUSÉE, rien n'est écrit, et le refus dit pourquoi (🔵 choix fait en codant ; avant la décision, tout
 *      encaissement postérieur la refusait). Pour un doublon, l'une ou l'autre des deux pièces s'annule : annuler la
 *      première réimpute l'encaissement de la seconde.
 *    - Avertissements (décision du 30/11/2026, question 17) : sur chaque encaissement réimputé, quelle que soit la cause,
 *      l'entrée d'historique garde les faits que VitFix connaît sur le compte depuis l'encaissement en cause
 *      (`avertissements` : changement de propriétaire, dossier de recouvrement ouvert ; domain/avertissements-reimputation.ts),
 *      donc aussi l'entrée « update » du journal d'activité. Signalés, jamais bloquants.
 * 9. Aperçu sans écriture (apercuEncaissements, apercuRejetDeLaBanque, apercuAnnulationPourErreur) : l'écriture est
 *    lancée dans une transaction qui l'englobe, puis annulée ; même code, mêmes refus, même résultat, rien n'est
 *    enregistré (sansRienEcrire). Pour montrer l'imputation proposée et l'avant et l'après d'une réimputation avant de
 *    valider (décision du 24/11/2026, #825, question 12 ; décision du 30/11/2026, #829, question 1).
 *
 * DÉCIDÉ
 * - Décision du 24/11/2026 (question 6 de la page de validation, options 3 et 4, recommandation acceptée par le
 *   responsable du projet puis par le référent métier) : « refuser pour l'instant (codé) ; plus tard, la réimputation
 *   dans l'ordre des dates pour ce cas [par un reclassement interne au compte 450, sans toucher à la banque], et une
 *   annulation pour erreur de saisie, à part, pour les vraies erreurs (montant, compte, doublon) [écriture contraire de
 *   toute la pièce, puis ressaisie] ». Points 6 et 7.
 * - Décision du 24/11/2026 (question 6 bis) : un encaissement daté hors des exercices du syndicat ouverts dans VitFix est
 *   REFUSÉ (verifierDateDansUnExercice), comme la date comptable d'un appel (J67, R96).
 * - Décision du 17/11/2026 (J67, R121 à R123, domain/verrou-saisie.ts) : une erreur trouvée après la clôture se corrige
 *   par une écriture contraire datée dans la période ouverte (R121) ; la contre-passation est contrôlée sur SA date
 *   (R122) ; une opération qui se rapporte à une période close est enregistrée à la date du fait si elle est ouverte,
 *   sinon au premier jour ouvert (R123).
 * - Décisions du 30/11/2026 (page de validation de la réimputation des encaissements, questions 1 à 18 : chaque
 *   recommandation acceptée par le référent métier) :
 *    1. Déclenchement de la réimputation d'un paiement saisi en retard : sur demande de l'appelant, tant qu'aucun écran
 *       ne montre l'avant et l'après. Codé (point 6).
 *    2. Reclassement sur un même compte 450 : une écriture au journal, débit 450 / crédit 450 par appel d'origine, et non
 *       une simple pièce sans mouvement. Codé (point 6). Écart au rapport de droit : voir plus bas.
 *    3. Famille de la pièce de reclassement : « Correction de mouvements ». Codé.
 *    4. Garde du rejeu à blanc : refus quand le rejeu ne redonne pas l'imputation écrite, gardé jusqu'à la décision sur
 *       la réimputation du reliquat (F105). Codé (domaine).
 *    5. Désignation du débiteur devenue sans objet (poste désigné soldé ou entamé par le paiement en retard) : la part
 *       du paiement qui ne trouve plus l'appel désigné reste en reliquat « à imputer », au crédit du compte, comme le
 *       recommande le rapport de droit. Codé (domaine, rejouerLaDesignation ; ImputationEcrite.designation).
 *    6. Date des pièces de correction (reclassement, correction d'un reclassement, annulation pour erreur) : le jour du
 *       traitement. Codé.
 *    7. Encaissement réimputé, ou pièce annulée, d'un exercice arrêté ou approuvé (décret du 17/03/1967, art. 45-1) : la
 *       correction s'écrit dans l'exercice ouvert, avec la mention des dates. Codé (aucun statut « clos » n'est encore
 *       enregistré : rien ne le détecte). Écart au rapport de droit : voir plus bas.
 *    8. Annulation pour erreur de saisie quand le compte a des encaissements postérieurs : ils sont réimputés d'office,
 *       dans l'ordre des dates, comme pour un paiement en retard. Codé (points 7 et 8).
 *    9. Rejet de la banque d'un encaissement suivi d'autres : les suivants sont réimputés d'office, dans l'ordre des
 *       dates. Codé (points 5 et 8).
 *   10. Rejet de la banque du chèque qui a causé une réimputation : elle est défaite, le reclassement contre-passé et
 *       l'imputation d'avant rendue. Codé (point 8).
 *   11. Part du fonds de travaux à virer (F112) déplacée par une réimputation : suivre l'imputation courante et signaler
 *       l'écart à virer ; à trancher quand F112 sera branché. RIEN n'est codé ici (voir « encore ouvert »).
 *   12. Famille de l'annulation pour erreur de saisie : une famille propre, distincte du rejet de la banque, ajoutée au
 *       référentiel des familles. Codé (point 7 ; domain/familles-traitement.ts).
 *   13. Annulation pour erreur : toujours la pièce entière ; refus si l'un de ses encaissements a déjà été rejeté par la
 *       banque ; jamais un seul encaissement d'un lot. Codé.
 *   14. Encaissement pointé au rapprochement bancaire : annulation pour erreur refusée. Codé.
 *   15. Erreur de compte au montant bancaire exact : contre-passation totale puis ressaisie. Codé.
 *   16. Autres motifs (date, mode de règlement) : refusés jusqu'à l'écran des encaissements, qui choisira les motifs à
 *       ajouter. Codé (le refus) ; le choix des motifs : avec l'écran.
 *   17. Réimputation après un état daté, une vente ou un recouvrement : un avertissement tracé, avec l'écran. Codé (point 8,
 *       « Avertissements ») pour le changement de propriétaire et le dossier de recouvrement ouvert, choix à valider ;
 *       l'état daté : voir « encore ouvert ».
 *   18. Réimputation qui ne déplace l'imputation qu'entre les lots d'un même appel : mise à jour de l'imputation gardée,
 *       sans pièce, tracée au journal d'activité. Codé (point 6). Écart au rapport de droit : voir plus bas.
 * 🔵 Appliqué par analogie ou déduit, hors de ces décisions :
 * - la règle de la question 6 bis pour le jour d'une pièce de reclassement ou de correction (la décision du 24/11/2026 ne
 *   vise que la date de l'encaissement) ;
 * - une correction ne précède pas la pièce qu'elle corrige : arrêté du 14/03/2005, art. 5 (l'écriture contraire annule une
 *   écriture passée ; déduction faite dans journal-traitements.ts), et non J67.
 *
 * ÉCARTS AU RAPPORT DE DROIT DU 25/11/2026 (acceptés en connaissance de cause par les décisions du 30/11/2026)
 * - Question 2 : le rapport recommande des mouvements au grand livre seulement quand deux comptes distincts sont touchés
 *   (45000 et 450-1), avec une pièce tracée dans tous les cas. Décidé : garder l'écriture débit 450 / crédit 450 même
 *   sur un seul compte, parce que le modèle porte l'appel d'origine sur chaque crédit du 450 et que le rejet de la banque
 *   contre-passe par origine ; sans écriture, ces origines ne se liraient plus au grand livre. Conséquence : l'écriture
 *   gonfle les mouvements du compte sans changer son solde. Aucun texte ne règle le lettrage (🔴 non établi).
 * - Question 7 : le rapport recommande, par prudence, de refuser la correction qui touche un exercice arrêté ou approuvé.
 *   Décidé : l'écrire dans l'exercice ouvert, avec la mention des dates, parce que la décision du 17/11/2026 (J67, R121
 *   et R122) fait corriger une erreur trouvée après la clôture par une écriture datée dans la période ouverte, contrôlée
 *   sur sa date ; un refus bloquerait tout paiement en retard dont la réimputation touche un exercice arrêté.
 * - Question 18 : le rapport demande au moins une pièce datée pour chaque traitement. Décidé : aucune pièce quand seule
 *   la répartition entre les lots d'un même appel change ; la trace est l'entrée d'historique gardée sur l'encaissement
 *   (jour, cause, imputation d'avant, mention) et l'entrée datée du journal d'activité (avant, après). Aucune écriture
 *   du grand livre ne change : même compte 450, même appel d'origine (arrêté du 14/03/2005, art. 5 : aucun document
 *   comptable n'est altéré).
 * - Question 5 : aucun écart au rapport, la décision le suit. 🔵 Lecture contraire possible, à connaître : l'arrêté du
 *   14/03/2005, art. 9, affecte les versements, « à défaut d'indication contraire », à la dette la plus ancienne
 *   (C. civ. art. 1342-10, al. 2 : « à défaut d'indication par le débiteur »). On peut y lire la règle par défaut qui
 *   reprend quand la désignation ne trouve plus son objet : la part sans objet irait alors à la dette échue la plus
 *   ancienne, au lieu de rester « à imputer ». Aucun texte lu ne tranche entre les deux lectures (🔴 non établi) ; la
 *   décision du référent métier tient, le code ne change pas.
 *   Risque tant que la réimputation du reliquat (F105) n'est pas décidée : un compte peut porter à la fois un reste dû et
 *   un crédit « à imputer » (essai de la question 5 : 472,51 € restant dus et 100,00 € de crédit, le T1 2027 échu
 *   restant dû). Une relance, une mise en demeure ou un état daté fondés sur le seul reste dû (SoldeCompte.resteDuCentimes)
 *   demanderaient 100,00 € de trop : ils doivent partir du solde du compte (SoldeCompte.soldeCentimes : reste dû moins
 *   crédit à imputer). Aucun écran ni document (relance, état daté) ne lit encore ces soldes ; à signaler au référent
 *   métier avant le premier branchement.
 *
 * 🔵 CHOIX FAITS EN CODANT les décisions du 30/11/2026, à soumettre au référent métier (solution prudente codée)
 * - Question 5 : la somme désignée reste affectée aux postes désignés, dans leur ordre ; avec plusieurs postes désignés,
 *   ce qu'un poste ne peut plus recevoir va d'abord au poste désigné suivant, puis au reliquat. Une désignation qui
 *   n'avait PAS joué (paiement partiel non accepté, poste déjà soldé à la saisie) et dont l'effet changerait au rejeu
 *   reste refusée : la décision ne vise que la désignation qui a joué.
 * - Question 5, poste désigné redevenu PLUS dû qu'à la saisie (rejet de la banque ou annulation pour erreur d'un
 *   encaissement antérieur qui l'avait entamé : questions 8 à 10) : la somme désignée reste celle que la saisie a
 *   affectée, plafonnée par ce que le poste pouvait alors recevoir ; le rejeu ne l'augmente pas. Exemple : E1 règle
 *   40 € du poste B ; P (150 €) désigne B et en solde les 60 € restants ; E1 est rejeté : P ne porte toujours que 60 €
 *   sur B, les 90 € restants suivent la règle légale (au besoin vers une dette plus ancienne), et B reste dû de 40 €
 *   alors que le débiteur l'avait désigné. Le paiement partiel (C. civ. art. 1342-4) n'est pas recontrôlé au rejeu.
 *   Ce cas est hors de la lettre de la question 5 (poste « soldé ou entamé »). Autres choix : porter la désignation
 *   jusqu'au nouveau reste dû du poste, ou refuser ce rejeu jusqu'à une décision. Essai :
 *   reimputation-encaissements.test.ts.
 * - Question 9 : suivants qui ne se rejouent pas : le rejet de la banque est écrit sans les réimputer, le résultat le
 *   signale (point 8) ; l'autre choix serait de refuser le rejet.
 * - Question 9, jour de la saisie hors des exercices ouverts (ou antérieur à une pièce corrigée) alors qu'une pièce de
 *   reclassement des suivants est à écrire : le rejet de la banque est REFUSÉ (point 8, avec sa limite). Autre choix :
 *   écrire le rejet et rendre les suivants dans `suivantsNonReimputes` avec ce motif, comme pour un compte en écart.
 * - Question 8 : encaissements postérieurs qui ne se rejouent pas : l'annulation pour erreur est refusée (point 8).
 * - Question 10 : la réimputation causée est défaite par le rejeu des suivants sans le chèque, non par la recopie de
 *   l'imputation d'avant (point 8). La même règle s'applique à l'annulation pour erreur de saisie de la pièce d'un
 *   paiement en retard (question 8).
 * - Question 12 : le libellé « Annulation d'encaissement pour erreur de saisie » ; la famille est ajoutée à côté du
 *   référentiel relevé dans Gestéam (fichier généré, liste observée), sans le modifier. Les pièces écrites avant cette
 *   décision gardent la famille « Annulation d'encaissement » avec la nature « erreur de saisie » sur l'encaissement.
 *
 * ENCORE OUVERT après les décisions du 30/11/2026
 * - Question 11 : la part du fonds de travaux à virer suit l'imputation courante ; le signalement de l'écart à virer, et
 *   le choix définitif, viennent avec le branchement de F112. Une réimputation d'office (point 8) peut déplacer cette
 *   part d'un encaissement à un autre, comme celle du point 6.
 * - Question 16 : les motifs à ajouter (date, mode de règlement) se choisissent avec l'écran des encaissements.
 * - Question 17 : aucun état daté n'est enregistré dans VitFix, il n'est donc pas signalé (question posée au référent
 *   métier avec l'écran) ; confirmation de l'avertissement avant l'écriture : choix par défaut enc-24 B, ci-dessous.
 *   Aucun texte n'interdit la réimputation (🔴 non établi).
 * - Choix par défaut enc-24 B (décision du 17/12/2026 du responsable du projet, à confirmer par le référent métier) : une
 *   réimputation qui porte un avertissement n'est écrite que si l'appelant le confirme (`avertissementsConfirmes`) ;
 *   sinon refus, rien n'est écrit. La confirmation est gardée à côté de l'avertissement, sur l'historique de
 *   l'encaissement et au journal d'activité. Les aperçus rendent l'avertissement sans la demander.
 * - Réimputation du reliquat (F105) : non décidée ; la garde du rejeu à blanc (question 4) tient jusque-là.
 *
 * SOURCES (vérifiées le 25/11/2026 ; arrêté du 14/03/2005, art. 4, 5 et 9, relus sur Légifrance le 02/12/2026, version
 * en vigueur au 01/12/2026 ; l'art. 9 et C. civ. art. 1342-10 relus de nouveau le 02/12/2026, tous deux dans leur version
 * en vigueur depuis le 01/10/2016). Droit français seulement : le module ne se développe qu'en France (décision du
 * 28/11/2026) ; aucun texte de l'Union européenne ne règle l'imputation des paiements d'un copropriétaire.
 * - C. civ. art. 1342-10 : imputation des paiements ; l'indication du débiteur prime ; à défaut, dettes échues, puis
 *   intérêt du débiteur, puis la plus ancienne, puis au prorata.
 * - Arrêté du 14/03/2005 : art. 1 (partie double), art. 2 (journal chronologique, numéroté et daté), art. 4 (libellé qui
 *   identifie la pièce justificative), art. 5 (documents sans altération ; écriture erronée annulée par une écriture
 *   contraire), art. 9 (aucune compensation ; versements affectés, à défaut d'indication contraire, à la dette la plus
 *   ancienne, conformément à l'art. 1342-10), art. 10 (compte 450 et sous-comptes).
 * - Décret n° 2005-240 : art. 5 (exercice, comptes arrêtés à la clôture), art. 6 (pièces justificatives), art. 7
 *   (ventilation des sommes exigibles par rubrique).
 * - Décret du 17/03/1967, art. 45-1 : l'approbation des comptes du syndicat ne vaut pas approbation du compte individuel
 *   de chaque copropriétaire.
 * - PCG, art. 122-6 et 1031-4 (numérotation 2026), « par analogie » seulement : le PCG ne s'applique pas directement au
 *   syndicat.
 * - C. monét. fin. art. L. 131-67 (la remise d'un chèque en paiement n'emporte pas novation : la créance d'origine
 *   subsiste jusqu'à ce que le chèque soit payé), pour le rejeu des suivants « comme si le chèque n'avait jamais été
 *   reçu » (question 9). 🔵 Lu le 02/12/2026 dans des sources secondaires seulement (l'article n'a pas été ouvert sur
 *   Légifrance) : à relire avant de le citer ailleurs ; pour un virement retourné, le même raisonnement est une analogie.
 * 🔵 Déduit, à ne pas présenter comme sûr : le moment où s'apprécie le caractère échu des dettes (le jour du paiement) ;
 * toute jurisprudence sur ces points n'a été lue que dans des sources secondaires.
 *
 * NOTES
 * - La numérotation suit l'ordre de SAISIE (arrêté du 14/03/2005, art. 2 : journal chronologique) : un paiement en retard
 *   porte un numéro postérieur à celui de pièces datées après lui.
 * - Les débits 450 des pièces « Correction de mouvements », « Annulation d'encaissement » et « Annulation d'encaissement
 *   pour erreur de saisie » ne sont jamais de l'« appelé » : les annexes à venir ne doivent pas les compter comme tels.
 * - Part du fonds de travaux à virer (F112) : elle se lit sur l'imputation courante ; une réimputation peut la déplacer
 *   d'un encaissement à un autre. F112 n'est pas branché en base.
 * - Intérêts avant le capital (C. civ. art. 1343-1) : hors périmètre, non gérés (avec le contentieux).
 *
 * Hors de ce fichier, à brancher plus tard : écran (sa lecture et son hook sont prêts) ; remise de chèques (rattacherRemise) ; statut « Rapproché »
 * (rapprocherEncaissements, avec les arrêtés de rapprochement) ; part du fonds de travaux à virer (F112) ; recettes hors
 * copropriétaires ; verrou de saisie du syndicat (aucun n'est encore enregistré) ; réimputation du reliquat (F105) ;
 * contentieux porté par le compte D2 (ap-06) ; libellé d'écriture au journal des traitements (arrêté, art. 4) ;
 * « Ouvrir l'exercice » depuis l'écran des encaissements (modification d'écran, à l'accord du référent métier) : la
 * décision du 24/11/2026 (question 6 bis) suppose que « tout exercice concerné » soit ouvert dans VitFix ; ouvrirExercice
 * (db/appels-de-fonds.ts) contrôle déjà, avec son message, la date de l'encaissement ou le jour de la saisie (pièce
 * d'annulation, de correction ou de reclassement) que l'exercice doit comprendre.
 *
 * À VALIDER (référent métier ; solutions prudentes codées ici) — points antérieurs à la page de validation du 30/11/2026,
 * qui ne les portait pas :
 * - compte repris d'une ancienne fiche avec un solde dû : l'encaissement est REFUSÉ tant que ce solde n'a aucune écriture
 *   (verifierSoldeRepris) ;
 * - une date d'une année improbable ou postérieure au jour de la saisie est refusée, pour l'encaissement comme pour le
 *   débit de la banque qui l'annule (verifierDate) ;
 * - débit de la banque (annulation) daté hors des exercices du syndicat : REFUSÉ, comme la date de l'encaissement (choix
 *   par défaut enc-43 B, décision du 17/12/2026 du responsable du projet, contesté, à confirmer par le référent métier :
 *   la décision du 24/11/2026 ne vise que la date de l'encaissement ; avant ce choix, le débit n'était pas contrôlé) ;
 *   « Ouvrir l'exercice » le couvre (db/appels-de-fonds.ts, jour « debit ») ;
 * - numéro du compte 512 de chaque compte bancaire : donné par l'appelant (journal.compteEncaissement), aucun n'est
 *   attribué ici ;
 * - la pièce « Encaissement » reste « Enregistré » : son passage à « Imputé » n'est pas écrit.
 */

// ─── Lecture ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Solde de l'ancienne fiche relevé à la migration, sans écriture : rendu à part, jamais ajouté aux soldes des postes. */
export interface SoldeRepris {
  compteId: string
  /** Positif : dû. */
  soldeDuCentimes: number
  releveLe: string
}

export interface EtatDesComptes {
  /** Postes imputables des comptes sans écart, réglé à jour, dans l'ordre des séries puis des exigibilités. */
  postes: PosteDette[]
  /** Encaissements du syndicat, annulés compris, par date, numéro de la pièce d'origine, puis rang dans le lot. */
  encaissements: EncaissementCoproprietaireEnregistre[]
  /** Soldes des comptes sans écart. */
  soldes: SoldeCompte[]
  /** Comptes repris d'une ancienne fiche, dans l'ordre des séries (à valider : voir l'en-tête). */
  soldesRepris: SoldeRepris[]
  /** Comptes dont les postes ne se recoupent plus avec ce qui est écrit : ni postes, ni solde, ni encaissement. */
  ecarts: EcartCompte[]
}

interface DonneesSyndicat extends DonneesPostes {
  copropriete: Copropriete
  lots: Lot[]
  positions: PositionEnregistree[]
  comptes: CompteCoproprietaireEnregistre[]
  cles: CleRepartitionEnregistree[]
  echeances: EcheanceAppelEnregistree[]
  pieces: PieceTraitementEnregistree[]
  encaissements: EncaissementCoproprietaireEnregistre[]
}

const tablesLues = () => [
  ajDb.coproprietes,
  ajDb.lots,
  ajDb.positions,
  ajDb.comptesCoproprietaires,
  ajDb.clesRepartition,
  ajDb.echeancesAppel,
  ajDb.traitements,
  ajDb.encaissements,
]
const tablesEcrites = () => [...tablesLues(), ajDb.banques, ajDb.mandats, ajDb.exercices, ajDb.impayes, ajDb.activityLog]

/** Tables D2 du syndicat, ses pièces et ses encaissements. À appeler dans une transaction. */
async function lireDonnees(coproprieteId: string): Promise<DonneesSyndicat> {
  const copropriete = await ajDb.coproprietes.get(coproprieteId)
  if (!copropriete) throw new Error(`Copropriété introuvable (id=${coproprieteId}).`)
  const lots = await ajDb.lots.where('coproprieteId').equals(coproprieteId).toArray()
  const lotIds = lots.map((l) => l.id)
  const [positions, comptes, cles, echeances, pieces, encaissements] = await Promise.all([
    lotIds.length > 0 ? ajDb.positions.where('lotId').anyOf(lotIds).toArray() : Promise.resolve([]),
    ajDb.comptesCoproprietaires.where('coproprieteId').equals(coproprieteId).toArray(),
    ajDb.clesRepartition.where('coproprieteId').equals(coproprieteId).toArray(),
    ajDb.echeancesAppel.where('coproprieteId').equals(coproprieteId).toArray(),
    ajDb.traitements.where('coproprieteId').equals(coproprieteId).toArray(),
    ajDb.encaissements.where('coproprieteId').equals(coproprieteId).toArray(),
  ])
  return { copropriete, lots, positions, comptes, cles, echeances, pieces, encaissements }
}

/**
 * Ordre des encaissements du syndicat : date, numéro de la pièce d'origine (séquence unique du cabinet), rang dans le lot,
 * identifiant (reimputation-encaissements.ordreDesEncaissements). Jamais l'horodatage : deux lots du même jour peuvent
 * s'écrire dans la même milliseconde.
 */
const ordreDe = ({ pieces }: Pick<DonneesSyndicat, 'pieces'>) => ordreDesEncaissements(new Map(pieces.map((p) => [p.id, p.numero])))

function etatDe(donnees: DonneesSyndicat, { horsAppels = [] }: { horsAppels?: readonly string[] } = {}): EtatDesComptes {
  const { postes, ecarts } = postesDesComptes(donnees)
  return {
    postes,
    encaissements: [...donnees.encaissements].sort(ordreDe(donnees)),
    soldes: soldesDesComptes(postes, donnees, { horsAppels, comptesEnEcart: new Set(ecarts.map((e) => e.compteId)) }),
    soldesRepris: [...donnees.comptes]
      .sort((a, b) => a.serie.localeCompare(b.serie))
      .flatMap((c) => (c.reprise ? [{ compteId: c.id, soldeDuCentimes: c.reprise.soldeDuCentimes, releveLe: c.reprise.releveLe }] : [])),
    ecarts,
  }
}

/** Refuse un compte en écart : ses postes ne se recoupent plus avec ce qui est écrit (le message dit quoi). */
function verifierSansEcart(compteId: string, ecarts: readonly EcartCompte[]): void {
  const ecart = ecarts.find((e) => e.compteId === compteId)
  if (ecart) throw new Error(ecart.message)
}

/** État des comptes copropriétaires du syndicat : postes imputables, encaissements, soldes, comptes en écart. */
export function lireEtatDesComptes(coproprieteId: string): Promise<EtatDesComptes> {
  return ajDb.transaction('r', tablesLues(), async () => etatDe(await lireDonnees(coproprieteId)))
}

/**
 * Soldes antérieurs des comptes pour un avis d'appel (repartition-appels.avisDAppel, `soldesAnterieurs` : centimes par
 * compte, négatif pour un crédit) : le solde de chaque compte sur ses postes appelés, sans les échéances de l'avis
 * (`horsAppels`, quand elles sont déjà appelées). Un compte en écart n'a PAS de solde : `ecarts` les nomme, l'avis ne doit
 * pas leur afficher 0. Lecture seule ; l'avis ne la lit pas encore (branchement de l'écran « Appels de fonds » : PR de
 * suite, avant toute diffusion d'avis — point ap-02).
 * À valider (référent métier) : voir postes-comptes.soldesDesComptes (postes non échus comptés, solde repris non compté).
 */
export function lireSoldesAnterieurs(
  coproprieteId: string,
  options: { horsAppels?: readonly string[] } = {},
): Promise<{ soldes: Record<string, number>; ecarts: EcartCompte[] }> {
  return ajDb.transaction('r', tablesLues(), async () => {
    const { soldes, ecarts } = etatDe(await lireDonnees(coproprieteId), options)
    return { soldes: Object.fromEntries(soldes.map((s) => [s.compteId, s.soldeCentimes])), ecarts }
  })
}

/** D1 : le compte existe et appartient au syndicat. */
async function compteDuSyndicat(compteId: string, coproprieteId: string, objet: string): Promise<CompteCoproprietaireEnregistre> {
  const compte = await ajDb.comptesCoproprietaires.get(compteId)
  if (!compte) throw new Error(`Compte copropriétaire « ${compteId} » introuvable.`)
  if (compte.coproprieteId !== coproprieteId)
    throw new Error(`Compte copropriétaire « ${compteId} » d'un autre syndicat (${compte.coproprieteId}) que ${coproprieteId} : ${objet} (D1).`)
  return compte
}

/** Postes imputables d'un compte du syndicat, réglé à jour, par exigibilité. Refuse un compte en écart. */
export function lirePostesDuCompte(coproprieteId: string, compteId: string): Promise<PosteDette[]> {
  return ajDb.transaction('r', tablesLues(), async () => {
    await compteDuSyndicat(compteId, coproprieteId, 'ses postes ne se lisent que dans son syndicat')
    const { postes, ecarts } = etatDe(await lireDonnees(coproprieteId))
    verifierSansEcart(compteId, ecarts)
    return postes.filter((p) => p.compteId === compteId)
  })
}

/** Données lues pour l'écran des encaissements, à brancher : tables D2 du syndicat, sans copie dans le store. */
export interface DonneesEncaissementsLues {
  /** État des comptes (le même que lireEtatDesComptes) : postes, encaissements annulés compris, soldes, écarts. */
  etat: EtatDesComptes
  lots: Lot[]
  positions: PositionEnregistree[]
  /** Identités des positions du syndicat (noms des comptes). */
  identites: IdentiteEnregistree[]
  comptes: CompteCoproprietaireEnregistre[]
  /** Exercices du syndicat dont les bornes sont connues (date de l'encaissement, jour de la saisie). */
  exercices: BornesExercice[]
  /** Comptes bancaires du syndicat, clôturés compris (encaissements anciens). */
  banques: Banque[]
  /** Mode de tenue des comptes du mandat, ou l'erreur de lecture (ap-03 : lireModeComptesDuMandat). */
  modeComptes: ModeComptesLu
  /** Pièces du journal des traitements du syndicat (numéros, familles, statuts). */
  pieces: PieceTraitementEnregistree[]
  /** Dossiers de recouvrement par compte : ceux de l'ancienne fiche reprise (avertissements de la question 17). */
  dossiers: Record<string, DossierDeRecouvrementLu[]>
}

/**
 * Lecture de l'écran des encaissements (`mandatId` : celui de l'écran, vide sans mandat), en une transaction pour les
 * tables du syndicat. Aucun journal (code, compte 512) n'est lu ni attribué : l'écran le donne à l'écriture
 * (journal.compteEncaissement), en attendant la décision du référent métier sur la numérotation des comptes 512. Un mode
 * de tenue illisible ne fait pas échouer la lecture (comme lireDonneesAppels).
 */
export async function lireDonneesEncaissements(coproprieteId: string, mandatId: string | null): Promise<DonneesEncaissementsLues> {
  const [lues, modeComptes] = await Promise.all([
    ajDb.transaction('r', [...tablesLues(), ajDb.identites, ajDb.exercices, ajDb.banques, ajDb.impayes], async () => {
      const donnees = await lireDonnees(coproprieteId)
      const [identites, exercices, banques, dossiers] = await Promise.all([
        ajDb.identites.bulkGet([...new Set(donnees.positions.map((p) => p.identiteId))]).then((l) => l.filter((i) => i !== undefined)),
        ajDb.exercices.where('coproprieteId').equals(coproprieteId).toArray(),
        ajDb.banques.where('coproprieteId').equals(coproprieteId).toArray(),
        dossiersDeRecouvrement(donnees.comptes),
      ])
      return { donnees, identites, exercices, banques, dossiers }
    }),
    lireModeComptesDuMandat(coproprieteId, mandatId),
  ])
  const { donnees, identites, exercices, banques, dossiers } = lues
  return {
    etat: etatDe(donnees),
    lots: donnees.lots,
    positions: donnees.positions,
    identites,
    comptes: donnees.comptes,
    exercices: bornesDesExercices(exercices),
    banques,
    modeComptes,
    pieces: donnees.pieces,
    dossiers: Object.fromEntries(dossiers),
  }
}

// ─── Écriture d'encaissements imputés ─────────────────────────────────────────────────────────────────────────────

export interface SaisieEncaissement {
  /** Identifiant de l'encaissement ; absent : tiré au hasard. */
  id?: string
  /** Compte copropriétaire (450) crédité, du syndicat. */
  compteId: string
  montantCentimes: number
  /** Pièce de banque : mode, n° (exigé pour un chèque), banque émettrice, libellé. */
  piece: SaisiePieceEncaissement
  /** Postes que le débiteur désigne en payant, dans l'ordre (C. civ. art. 1342-10, al. 1). Seul le débiteur désigne. */
  postesDesignes?: string[]
  /** Le gestionnaire accepte une désignation qui ne solde pas les postes désignés (C. civ. art. 1342-4, al. 1). */
  designationPartielleAcceptee?: boolean
  /** Le débiteur demande l'imputation du reliquat sur ses appels à venir ; jamais un fonds de travaux non échu. */
  imputerSurAVenir?: boolean
  /** Payeur lu sur la pièce (il peut être un tiers). */
  payeur?: string | null
  /** Clé de rapprochement retenue à l'import du relevé. */
  cleRapprochement?: CleRapprochement | null
  /** Date de valeur du relevé : pour le rapprochement seulement (F111). */
  dateValeur?: string | null
}

export interface OptionsEncaissements {
  /** Jour de l'opération sur le relevé (F111), le même pour tous les encaissements de la pièce (C. com. R. 123-174). */
  date: string
  /** Mandat auteur de la pièce (D1), sur ce syndicat. */
  mandatId: string
  /** Journal de banque : compte bancaire du syndicat (D-BANQUE) et compte 512 débité, dans son segment (D1). */
  journal: JournalEncaissement
  /** Famille de la pièce ; « Encaissement » par défaut (tout mode). */
  famille?: FamilleEncaissement
  /**
   * Jour de la saisie (AAAA-MM-JJ), pour refuser une date à venir ; par défaut le jour courant de l'application. C'est
   * aussi la date d'une pièce de reclassement (réimputation dans l'ordre des dates).
   */
  aujourdhui?: string
  /**
   * Décision du 24/11/2026 (question 6, option 3) — encaissement daté avant le dernier encaissement non annulé de son
   * compte : faux ou absent, il est refusé ; vrai, il est écrit et les encaissements postérieurs du compte sont réimputés
   * dans l'ordre des dates, par un reclassement interne au compte 450, dans la même transaction (conception, point 6).
   * Sans encaissement postérieur, l'option ne change rien. Décision du 30/11/2026 (question 1) : sur demande de
   * l'appelant, jamais d'office, tant qu'aucun écran ne montre l'avant et l'après.
   */
  reimputerDansLOrdreDesDates?: boolean
  /**
   * Choix par défaut enc-24 B (décision du 17/12/2026 du responsable du projet, à confirmer par le référent métier) : une
   * réimputation qui porte un avertissement (question 17) ne s'écrit que si l'appelant dit que l'avertissement a été lu et
   * confirmé ; la confirmation est gardée avec lui (ReimputationEcrite.avertissementsConfirmes). Sans avertissement,
   * l'option ne change rien.
   */
  avertissementsConfirmes?: boolean
}

/** Réimputation d'un compte : sa pièce de reclassement et les encaissements réimputés, dans l'ordre du compte. */
export interface ReimputationDuCompte {
  compteId: string
  /** Pièce « Correction de mouvements ». */
  piece: PieceTraitementEnregistree
  /** Encaissements dont l'imputation a changé, après la réimputation. */
  encaissements: EncaissementCoproprietaireEnregistre[]
}

/**
 * Décision du 30/11/2026 (question 18) — réimputation d'un compte qui ne déplace l'imputation qu'entre les lots d'un même
 * appel : aucune ligne n'est à écrire au compte 450, donc aucune pièce ; l'imputation gardée de chaque encaissement est
 * mise à jour, avec son entrée d'historique (`reimputations`, `traitementId` nul) et son entrée au journal d'activité.
 */
export interface MiseAJourSansPiece {
  compteId: string
  /** Encaissements dont l'imputation a changé, après la mise à jour. */
  encaissements: EncaissementCoproprietaireEnregistre[]
}

export interface ResultatEncaissements {
  piece: PieceTraitementEnregistree
  /** Encaissements écrits, dans l'ordre reçu, chacun avec son imputation. */
  encaissements: EncaissementCoproprietaireEnregistre[]
  /** Postes imputables du syndicat après l'écriture, réimputation comprise. */
  postes: PosteDette[]
  /** Comptes réimputés dans l'ordre des dates (décision du 24/11/2026, question 6) ; vide sans réimputation. */
  reimputations: ReimputationDuCompte[]
  /** Comptes réimputés sans pièce de reclassement (décision du 30/11/2026, question 18) ; vide le plus souvent. */
  misesAJourSansPiece: MiseAJourSansPiece[]
}

/** D-BANQUE et D1 : le compte bancaire du journal existe, appartient au syndicat et n'est pas clôturé. */
async function verifierCompteBancaire(banqueId: string, coproprieteId: string): Promise<void> {
  const banque = await ajDb.banques.get(banqueId)
  if (!banque) throw new Error(`Compte bancaire « ${banqueId} » introuvable.`)
  if (banque.coproprieteId !== coproprieteId)
    throw new Error(`Compte bancaire « ${banqueId} » d'un autre syndicat (${banque.coproprieteId}) que ${coproprieteId} : un encaissement entre sur un compte de son syndicat (D1, D-BANQUE).`)
  if (banque.actif === false) throw new Error(`Compte bancaire « ${banqueId} » clôturé : aucun encaissement ne s'y enregistre.`)
}

/** Identifiants des encaissements du lot : donnés ou tirés, sans doublon, pas encore enregistrés. */
async function identifiants(saisies: readonly SaisieEncaissement[]): Promise<string[]> {
  const ids = saisies.map((s) => s.id?.trim() || `enc-${genererId()}`)
  const double = ids.find((id, i) => ids.indexOf(id) !== i)
  if (double) throw new Error(`Encaissement ${double} en double dans le lot.`)
  const pris = (await ajDb.encaissements.bulkGet(ids)).find((e) => e !== undefined)
  if (pris) throw new Error(`Encaissement ${pris.id} déjà enregistré (traitement ${pris.traitementId}).`)
  return ids
}

/**
 * À valider (référent métier) — date d'un fait accompli (encaissement, débit de la banque qui l'annule) : refusée si elle
 * n'est pas une date, si son année est improbable (faute de frappe : dates.estAnneeImprobable) ou si elle est postérieure
 * au jour de la saisie. `datee` porte l'accord du message (« Encaissement daté », « Débit de la banque daté »). Contrôlé
 * à part pour l'encaissement seul : une date hors des exercices du syndicat (verifierDateDansUnExercice). Non contrôlé :
 * une date antérieure à l'écriture de l'appel.
 */
function verifierDate(datee: string, date: string, aujourdhui: string, refus: string): void {
  const anomalie = plausibiliteDate(date, aujourdhui, { futurAdmis: false })
  if (anomalie) throw new Error(`${messagePlausibilite(datee, date, anomalie)} ${refus} : corriger la date.`)
}

/** Ce qu'une date hors des exercices refuse : le début du message, le refus, et le remède qui précède l'ouverture de l'exercice. */
interface ObjetDate {
  /** « Encaissement daté du 31/12/2025 ». */
  datee: string
  /** « Encaissement refusé ». */
  refus: string
  /** Avant « l'exercice qui la comprend doit d'abord être ouvert » : « corriger la date ; si elle est juste, », ou rien. */
  remede: string
}

const encaissementDate = (date: string): ObjetDate => ({ datee: `Encaissement daté du ${dateIsoVersFr(date)}`, refus: 'Encaissement refusé', remede: 'corriger la date ; si elle est juste, ' })

/**
 * Décision du 24/11/2026 (question 6 bis) — encaissement daté hors des exercices du syndicat ouverts dans VitFix : refusé,
 * avec la même règle que la date comptable d'un appel (echeancier-appels : bornesDesExercices, exerciceDe ; J67, R96).
 * Sans ce refus, un encaissement ancien mais plausible partait en crédit « à imputer », ou sur des postes à venir à la
 * demande du débiteur, hors de tout exercice. Un exercice compte dès qu'il existe dans VitFix avec ses bornes (nom,
 * ouverture, clôture), bornes comprises ; ceux d'un autre syndicat ne comptent pas (D1). Le message ne renvoie à aucun
 * écran : « Ouvrir l'exercice » (écran « Appels de fonds ») n'est proposé que pour une échéance exigible hors des
 * exercices (voir l'en-tête, « à brancher »). La même règle vaut pour le jour d'une pièce de reclassement ou de correction
 * (`objet` : son libellé propre ; par défaut celui de l'encaissement). À appeler dans une transaction qui comprend la
 * table des exercices.
 */
async function verifierDateDansUnExercice(date: string, coproprieteId: string, { datee, refus, remede }: ObjetDate = encaissementDate(date)): Promise<void> {
  const exercices = bornesDesExercices(await ajDb.exercices.where('coproprieteId').equals(coproprieteId).toArray()).sort((a, b) =>
    a.ouverture.localeCompare(b.ouverture),
  )
  if (exerciceDe(exercices, date)) return
  if (exercices.length === 0)
    throw new Error(`${datee} : aucun exercice du syndicat n'est ouvert dans VitFix. ${refus} : l'exercice qui comprend cette date doit d'abord être ouvert dans VitFix.`)
  const liste = exercices.map((x) => `${x.nom} (${dateIsoVersFr(x.ouverture)} – ${dateIsoVersFr(x.cloture)})`).join(', ')
  throw new Error(
    `${datee} : hors des exercices du syndicat ouverts dans VitFix : ${liste}. ${refus} : ${remede}l'exercice qui la comprend doit d'abord être ouvert dans VitFix.`,
  )
}

/**
 * Ordre des paiements d'un compte, refus par défaut : l'imputation se fait le jour du paiement, sur les dettes échues ce
 * jour-là (C. civ. art. 1342-10 ; arrêté du 14/03/2005, art. 9), et chaque encaissement part du réglé laissé par les
 * précédents. Un encaissement daté AVANT le dernier encaissement non annulé du même compte s'imputerait sur ce que les
 * paiements postérieurs ont laissé (un chèque de décembre saisi après un virement de janvier partirait en reliquat,
 * l'appel de janvier restant dû). Décision du 24/11/2026 (question 6) : il ne s'enregistre qu'avec la réimputation des
 * encaissements postérieurs dans l'ordre des dates, demandée à l'écriture (`reimputerDansLOrdreDesDates`) ; sans elle,
 * refus. Le message ne propose jamais d'annuler les encaissements postérieurs : l'annulation est celle d'un rejet de la
 * banque (un crédit du 512 absent du relevé fausserait le rapprochement) ou d'une vraie erreur de saisie (montant, compte,
 * doublon), jamais un moyen de remettre dans l'ordre un encaissement saisi dans le désordre des dates. Le même jour que le
 * dernier : admis, dans l'ordre de saisie.
 */
function verifierOrdreDesDates(compteId: string, date: string, donnees: Pick<DonneesSyndicat, 'encaissements' | 'pieces'>): void {
  const dernier = donnees.encaissements.filter((e) => e.compteId === compteId && !e.annulation).sort(ordreDe(donnees)).at(-1)
  if (dernier && date < dernier.date)
    throw new Error(
      `Encaissement du ${dateIsoVersFr(date)} sur le compte « ${compteId} » : antérieur au dernier encaissement de ce compte (${dernier.id} du ${dateIsoVersFr(dernier.date)}), déjà imputé ; l'imputation suit l'ordre des paiements (C. civ. art. 1342-10 ; arrêté du 14/03/2005, art. 9). Encaissement refusé tel quel : il ne s'enregistre qu'avec la réimputation, dans l'ordre des dates, des encaissements postérieurs de ce compte, par un reclassement interne au compte 450, sans mouvement de banque, demandée à l'écriture ; signaler cet encaissement pour qu'il soit traité ; ne pas annuler les encaissements postérieurs : l'annulation est réservée à un rejet de la banque ou à une vraie erreur de saisie (montant, compte, doublon).`,
    )
}

/**
 * À valider (référent métier) — compte repris d'une ancienne fiche avec un solde dû (migration-d2.RepriseSoldeCompte :
 * relevé « sans aucune écriture comptable ») : ce solde est une dette plus ancienne que les postes D2, que l'imputation ne
 * voit pas ; servir d'abord un appel récent irait contre l'ordre de l'art. 1342-10 du code civil. Solution prudente :
 * refuser, jusqu'à ce que la reprise des soldes ait son écriture (ou qu'il soit décidé de ne pas en tenir compte).
 */
function verifierSoldeRepris(compte: CompteCoproprietaireEnregistre): void {
  const du = compte.reprise?.soldeDuCentimes ?? 0
  if (du > 0)
    throw new Error(
      `Compte copropriétaire « ${compte.id} » : solde repris de ${formatEurosCentimes(du / 100)} dû sur l'ancienne fiche (relevé du ${compte.reprise?.releveLe}), sans aucune écriture au compte ; un encaissement s'imputerait sur des appels plus récents que cette dette (C. civ. art. 1342-10). Encaissement refusé tant que le solde repris n'est pas écrit.`,
    )
}

/** Encaissement du domaine tiré de la saisie : seuls les champs renseignés sont posés. */
function encaissementSaisi(id: string, saisie: SaisieEncaissement, date: string): Encaissement {
  return {
    id,
    compteId: saisie.compteId,
    date,
    montantCentimes: saisie.montantCentimes,
    ...(saisie.postesDesignes?.length ? { postesDesignes: [...saisie.postesDesignes] } : {}),
    ...(saisie.designationPartielleAcceptee ? { designationPartielleAcceptee: true } : {}),
    ...(saisie.payeur?.trim() ? { payeur: saisie.payeur.trim() } : {}),
    ...(saisie.cleRapprochement ? { cleRapprochement: saisie.cleRapprochement } : {}),
  }
}

/** Contrôles du compte crédité : du syndicat (D1), sans écart, sans solde repris dû. L'ordre des dates : à part. */
async function verifierCompteCredite(compteId: string, coproprieteId: string, ecarts: readonly EcartCompte[]): Promise<void> {
  const compte = await compteDuSyndicat(compteId, coproprieteId, 'un encaissement ne crédite que les comptes de son syndicat')
  verifierSansEcart(compteId, ecarts)
  verifierSoldeRepris(compte)
}

type LigneEncaissement = EncaissementCoproprietaireEnregistre
type EncaissementImputeALEcriture = { encaissement: EncaissementEnregistre; resultat: ResultatImputation; imputerSurAVenir: boolean }

const aRejouer = (e: LigneEncaissement): EncaissementARejouer => ({ encaissement: e, courante: e.imputation })

/**
 * Encaissements à rejouer, par compte crédité par le lot (conception, point 6) : les encaissements NON annulés du compte,
 * de date STRICTEMENT postérieure à celle du lot, dans l'ordre du compte. Les comptes sans encaissement postérieur n'y
 * sont pas.
 */
function suffixesDesComptes(saisies: readonly SaisieEncaissement[], date: string, donnees: DonneesSyndicat): Map<string, LigneEncaissement[]> {
  const ordre = ordreDe(donnees)
  const suffixes = new Map<string, LigneEncaissement[]>()
  for (const compteId of new Set(saisies.map((s) => s.compteId))) {
    const suffixe = donnees.encaissements.filter((e) => e.compteId === compteId && !e.annulation && e.date > date).sort(ordre)
    if (suffixe.length > 0) suffixes.set(compteId, suffixe)
  }
  return suffixes
}

/**
 * Décisions du 30/11/2026 (questions 8 à 10) — encaissements à rejouer après le retrait d'encaissements annulés (rejet de
 * la banque, erreur de saisie), par compte : les encaissements NON annulés du compte qui suivent, dans l'ordre du compte
 * (date, numéro de pièce, rang), le premier encaissement retiré, hors des retirés eux-mêmes. Le même jour, un encaissement
 * d'une pièce postérieure suit : il a été imputé sur les soldes laissés par l'encaissement retiré. Les comptes sans
 * encaissement postérieur n'y sont pas.
 */
function suffixesApresRetrait(retires: readonly LigneEncaissement[], donnees: DonneesSyndicat): Map<string, LigneEncaissement[]> {
  const ordre = ordreDe(donnees)
  const ids = new Set(retires.map((r) => r.id))
  const suffixes = new Map<string, LigneEncaissement[]>()
  for (const compteId of new Set(retires.map((r) => r.compteId))) {
    const [premier] = retires.filter((r) => r.compteId === compteId).sort(ordre)
    const suffixe = donnees.encaissements.filter((e) => e.compteId === compteId && !e.annulation && !ids.has(e.id) && ordre(e, premier) > 0).sort(ordre)
    if (suffixe.length > 0) suffixes.set(compteId, suffixe)
  }
  return suffixes
}

/**
 * Pièces qu'un reclassement corrige pour un encaissement : sa pièce d'origine, puis ses pièces de reclassement antérieures
 * (une réimputation sans pièce, décision du 30/11/2026, question 18, n'en a pas).
 */
const piecesCorrigees = (e: LigneEncaissement): string[] => [
  ...(e.traitementId === null ? [] : [e.traitementId]),
  ...(e.reimputations ?? []).flatMap((r) => (r.traitementId === null ? [] : [r.traitementId])),
]

/** Ce que dit le refus d'une pièce de reclassement : celui de la réimputation demandée, ou celui de l'annulation qui la cause. */
interface RefusDuReclassement {
  /** « Réimputation refusée ». */
  refus: string
  /** « Réimputation refusée, rien n'est écrit ». */
  suite: string
}
const REFUS_DE_LA_REIMPUTATION: RefusDuReclassement = { refus: 'Réimputation refusée', suite: SUITE_REFUS_REIMPUTATION }
const REFUS_DE_L_ANNULATION: RefusDuReclassement = { refus: 'Annulation refusée', suite: "Annulation refusée, rien n'est écrit" }

/**
 * Date de la pièce de reclassement : le jour du traitement, jamais celui du paiement en retard (décision du 30/11/2026,
 * question 6, conforme à la décision du 17/11/2026, J67, R121 à R123 : une erreur trouvée après la clôture se corrige par
 * une écriture contraire datée dans la période ouverte, contrôlée sur sa date). Contrôlée seulement pour une pièce qui
 * sera écrite, et sur les seuls encaissements qu'elle corrige (`reimputes` : ceux dont l'imputation change). Refus : ce
 * jour hors des exercices du syndicat ouverts dans VitFix (règle de la question 6 bis, appliquée ici par analogie), ou
 * antérieur à l'une des pièces que le reclassement corrige (arrêté du 14/03/2005, art. 5 ; 🔵 déduit,
 * journal-traitements.ts : l'écriture contraire annule une écriture passée, elle ne la précède pas) ; pièce corrigée
 * introuvable.
 */
async function verifierDateDuReclassement(
  aujourdhui: string,
  coproprieteId: string,
  reimputes: readonly LigneEncaissement[],
  pieces: readonly PieceTraitementEnregistree[],
  { refus, suite }: RefusDuReclassement,
): Promise<void> {
  const datee = `Pièce de reclassement datée du ${dateIsoVersFr(aujourdhui)}, jour du traitement`
  await verifierDateDansUnExercice(aujourdhui, coproprieteId, { datee, refus, remede: '' })
  for (const e of reimputes)
    for (const pieceId of piecesCorrigees(e)) {
      const piece = pieces.find((p) => p.id === pieceId)
      if (!piece)
        throw new Error(`Encaissement ${e.id} : pièce ${pieceId} introuvable au journal des traitements du syndicat ; la réimputation ne corrige que des pièces qu'elle retrouve. ${suite}.`)
      if (aujourdhui < piece.date)
        throw new Error(
          `${datee} : antérieure à la pièce n° ${piece.numero} du ${dateIsoVersFr(piece.date)} (encaissement ${e.id}) qu'elle corrige ; une correction ne précède pas l'écriture qu'elle corrige (arrêté du 14/03/2005, art. 5, déduit). ${suite}.`,
        )
    }
}

/**
 * Enregistre (pièce, journal) et impute les saisies du lot, dans l'ordre reçu, depuis `postes` : un encaissement à la
 * fois, chacun sur les soldes laissés par le précédent, avec sa propre demande d'imputation à venir.
 */
function imputerLesSaisies(
  saisies: readonly SaisieEncaissement[],
  ids: readonly string[],
  { date, journal, segmentSyndicat }: { date: string; journal: JournalEncaissement; segmentSyndicat: string },
  postes: PosteDette[],
): { imputes: EncaissementImputeALEcriture[]; postes: PosteDette[] } {
  let courants = postes
  const imputes = saisies.map((saisie, i): EncaissementImputeALEcriture => {
    const encaissement = enregistrerEncaissement(encaissementSaisi(ids[i], saisie, date), { piece: saisie.piece, journal, segmentSyndicat, dateValeur: saisie.dateValeur })
    const imputerSurAVenir = saisie.imputerSurAVenir === true
    const { resultats, postes: apres } = imputerEncaissements([encaissement], courants, { imputerSurAVenir })
    courants = apres
    return { encaissement, resultat: resultats[0], imputerSurAVenir }
  })
  return { imputes, postes: courants }
}

/** Imputation à garder sur l'encaissement : celle du résultat, avec l'appel et le compte 450 de chaque ligne. */
const imputationEcrite = ({ resultat, imputerSurAVenir }: EncaissementImputeALEcriture): ImputationEcrite => ({
  lignes: lignesEcrites(resultat.lignes, resultat.postes),
  resteAImputerCentimes: resultat.resteAImputerCentimes,
  designationsIgnorees: resultat.designationsIgnorees,
  designationPartielleRefusee: resultat.designationPartielleRefusee,
  imputerSurAVenir,
})

/**
 * Ce qui cause la réimputation des encaissements d'un compte, tel que ses reclassements le citent : le lot saisi en
 * retard, ou, depuis les décisions du 30/11/2026 (questions 8 à 10), l'encaissement rejeté par la banque ou la pièce
 * annulée pour erreur de saisie, avec la pièce d'annulation.
 */
type CauseDuRejeu = {
  /** Pièce d'origine des encaissements en cause. */
  piece: PieceTraitementEnregistree
  /** Leur date. */
  date: string
  /** Jour du traitement : la date des pièces de reclassement. */
  saisiLe: string
  /** Encaissements en cause sur chaque compte, dans l'ordre reçu. */
  idsParCompte: ReadonlyMap<string, string[]>
} & ({ type: 'encaissement-en-retard' } | { type: 'rejet-de-la-banque' | 'erreur-de-saisie'; annulation: PieceTraitementEnregistree })

interface ContexteReclassement {
  donnees: DonneesSyndicat
  coproprieteId: string
  mandatId: string
  cause: CauseDuRejeu
  actor: string | null
  /** Choix par défaut enc-24 B : l'avertissement de la réimputation a été lu et confirmé par l'appelant. */
  avertissementsConfirmes: boolean
}

/** Choix par défaut enc-24 B : refus d'une réimputation dont l'avertissement n'est pas confirmé. */
const REFUS_AVERTISSEMENT_NON_CONFIRME = "Réimputation avec avertissement, non confirmée : rien n'est écrit. Lire l'avertissement dans l'aperçu, puis le confirmer."

/** Réimputation d'un compte, prête à écrire : les encaissements dont l'imputation change, et leurs lignes au compte 450. */
interface ReclassementPrepare {
  compte: CompteCoproprietaireEnregistre
  /** Dans l'ordre du compte. */
  changes: { avant: LigneEncaissement; rejeu: Rejeu }[]
  /** Lignes de chaque encaissement dans la pièce de reclassement ; toutes vides : mise à jour sans pièce (question 18). */
  lignes: LigneMouvement[][]
}

const aUnePiece = ({ lignes }: ReclassementPrepare): boolean => lignes.some((l) => l.length > 0)

/**
 * Prépare la réimputation de chaque compte dont le rejeu change une imputation (conception, point 6) ; aucune pour les
 * autres. Fonction pure : rien n'est écrit, aucune date n'est contrôlée.
 */
function preparerLesReclassements(
  suffixes: ReadonlyMap<string, LigneEncaissement[]>,
  rejeuxParCompte: ReadonlyMap<string, Rejeu[]>,
  donnees: DonneesSyndicat,
  segmentSyndicat: string,
): ReclassementPrepare[] {
  const prepares: ReclassementPrepare[] = []
  for (const [compteId, suffixe] of suffixes) {
    const rejeux = rejeuxParCompte.get(compteId) ?? []
    const changes = suffixe.flatMap((avant) => {
      const rejeu = rejeux.find((r) => r.encaissementId === avant.id)
      return rejeu?.change ? [{ avant, rejeu }] : []
    })
    if (changes.length === 0) continue
    const compte = donnees.comptes.find((c) => c.id === compteId)
    if (!compte) throw new Error(`Compte copropriétaire « ${compteId} » introuvable.`)
    const comptes450 = {
      compteId,
      compteCoproprietaire: numeroCompteCoproprietaire(compte, segmentSyndicat),
      compteDuPlan: (planCode: string) => numeroCompteCoproprietaire(compte, segmentSyndicat, planCode),
    }
    prepares.push({ compte, changes, lignes: changes.map(({ rejeu }): LigneMouvement[] => mouvementsReclassement({ ...comptes450, avant: rejeu.avant, apres: rejeu.apres })) })
  }
  return prepares
}

/** Contrôle le jour du traitement pour chaque pièce de reclassement à écrire ; une mise à jour sans pièce n'en a pas. */
async function verifierLesDatesDesReclassements(
  prepares: readonly ReclassementPrepare[],
  saisiLe: string,
  coproprieteId: string,
  pieces: readonly PieceTraitementEnregistree[],
  refus: RefusDuReclassement,
): Promise<void> {
  for (const prepare of prepares)
    if (aUnePiece(prepare))
      await verifierDateDuReclassement(
        saisiLe,
        coproprieteId,
        prepare.changes.map((c) => c.avant),
        pieces,
        refus,
      )
}

/** Réimputations défaites par celle qui suit une annulation (question 10). */
interface ReimputationsDefaites {
  /** Leurs pièces de reclassement. */
  pieces: string[]
  /** Le jour de celles qui n'ont pas de pièce (question 18 : mise à jour sans pièce), pour que la trace les nomme aussi. */
  sansPiece: string[]
}

/**
 * Décision du 30/11/2026 (question 10) — réimputations que les encaissements annulés (`annules`) avaient causées pour cet
 * encaissement en étant saisis en retard : la réimputation qui suit leur annulation les défait. Une réimputation causée
 * aussi par un autre paiement en retard, non annulé, n'est pas comptée.
 */
function reimputationsDefaites(e: LigneEncaissement, annules: readonly string[]): ReimputationsDefaites {
  const causees = (e.reimputations ?? []).filter((r) => r.cause.type === 'encaissement-en-retard' && r.cause.encaissementIds.every((id) => annules.includes(id)))
  return { pieces: causees.flatMap((r) => (r.traitementId === null ? [] : [r.traitementId])), sansPiece: causees.flatMap((r) => (r.traitementId === null ? [r.le] : [])) }
}

/** La cause, telle que la mention de chaque encaissement réimputé la cite. */
function causeMentionnee(cause: CauseDuRejeu, ids: readonly string[]): CauseMentionnee {
  const commun = { ids, date: cause.date, numeroPiece: cause.piece.numero }
  return cause.type === 'encaissement-en-retard' ? { ...commun, type: cause.type } : { ...commun, type: cause.type, numeroAnnulation: cause.annulation.numero }
}

/**
 * Écrit la réimputation préparée d'un compte (conception, point 6) : la pièce « Correction de mouvements », puis, pour
 * chaque encaissement dont l'imputation change, sa nouvelle imputation courante et la réimputation ajoutée à son
 * historique. Décision du 30/11/2026 (question 18) : un rejeu qui ne déplace l'imputation qu'entre les lots d'un même
 * appel n'a aucune ligne à écrire au compte 450 ; l'imputation gardée est mise à jour SANS pièce (`piece` nul), avec la
 * même entrée d'historique et la même entrée au journal d'activité (avant, après). La date d'une pièce est contrôlée par
 * l'appelant, avant toute écriture (verifierLesDatesDesReclassements). Choix par défaut enc-24 B : avec un avertissement
 * (question 17), refus tant que l'appelant ne l'a pas confirmé ; la transaction de l'appelant annule alors tout.
 */
async function ecrireReclassement(
  { compte, changes, lignes }: ReclassementPrepare,
  { donnees, coproprieteId, mandatId, cause, actor, avertissementsConfirmes }: ContexteReclassement,
  dossiers: ReadonlyMap<string, DossierDeRecouvrementLu[]>,
): Promise<{ compteId: string; piece: PieceTraitementEnregistree | null; encaissements: LigneEncaissement[] }> {
  // Décision du 30/11/2026 (question 17) : les faits du compte depuis l'encaissement en cause, gardés avec la réimputation.
  const avertissements = avertissementsDeLaReimputation(cause.date, faitsDuCompte(compte.id, donnees, dossiers))
  if (avertissements.length > 0 && !avertissementsConfirmes) throw new Error(REFUS_AVERTISSEMENT_NON_CONFIRME)
  const piece = lignes.some((l) => l.length > 0)
    ? await enregistrerPieceTraitement({ traitement: traitementReclassement(lignes.flat(), { id: `reclassement-${genererId()}`, date: cause.saisiLe }), coproprieteId, mandatId }, { actor })
    : null
  const maintenant = new Date().toISOString()
  const enCause = cause.idsParCompte.get(compte.id) ?? []
  const numeroDe = (pieceId: string | null): number | null => donnees.pieces.find((p) => p.id === pieceId)?.numero ?? null
  const encaissements = changes.map(({ avant, rejeu }, i): LigneEncaissement => {
    const defaites: ReimputationsDefaites = cause.type === 'encaissement-en-retard' ? { pieces: [], sansPiece: [] } : reimputationsDefaites(avant, enCause)
    const reimputation: ReimputationEcrite = {
      traitementId: piece?.id ?? null,
      le: cause.saisiLe,
      cause: {
        type: cause.type,
        encaissementIds: [...enCause],
        traitementId: cause.piece.id,
        date: cause.date,
        ...(cause.type === 'encaissement-en-retard' ? {} : { annulationId: cause.annulation.id }),
      },
      avant: rejeu.avant,
      mouvements: lignes[i],
      mention: mentionReimputation({
        serie: compte.serie,
        cause: causeMentionnee(cause, enCause),
        saisiLe: cause.saisiLe,
        reimpute: { id: avant.id, date: avant.date, numeroPiece: numeroDe(avant.traitementId) },
        sansObjetCentimes: rejeu.apres.designation?.sansObjetCentimes ?? 0,
        defaits: defaites.pieces.flatMap((id) => numeroDe(id) ?? []),
        misesAJourDefaites: defaites.sansPiece,
        sansPiece: piece === null,
      }),
      ...(defaites.pieces.length > 0 ? { defait: defaites.pieces } : {}),
      ...(defaites.sansPiece.length > 0 ? { misesAJourDefaites: defaites.sansPiece } : {}),
      ...(avertissements.length > 0 ? { avertissements, avertissementsConfirmes: true as const } : {}),
    }
    return { ...avant, imputation: rejeu.apres, reimputations: [...(avant.reimputations ?? []), reimputation], updatedAt: maintenant, updatedBy: actor }
  })
  // Les encaissements réimputés ne dépendent pas les uns des autres : une seule écriture, puis leurs entrées au journal d'activité.
  await ajDb.encaissements.bulkPut(encaissements)
  await Promise.all(encaissements.map((apres, i) => journaliserActivite({ entite: 'encaissements', entiteId: apres.id, action: 'update', qui: actor, avant: changes[i].avant, apres })))
  return { compteId: compte.id, piece, encaissements }
}

/** Vrai rejeu, compte par compte : les encaissements postérieurs de chaque compte, depuis `depuis`. */
function rejouerLesSuffixes(suffixes: ReadonlyMap<string, LigneEncaissement[]>, depuis: PosteDette[]): { rejeuxParCompte: Map<string, Rejeu[]>; postes: PosteDette[] } {
  let postes = depuis
  const rejeuxParCompte = new Map<string, Rejeu[]>()
  for (const [compteId, suffixe] of suffixes) {
    const rejeu = rejouerSuffixe(suffixe.map(aRejouer), postes)
    rejeuxParCompte.set(compteId, rejeu.rejeux)
    postes = rejeu.postes
  }
  return { rejeuxParCompte, postes }
}

/** Encaissements du lot sur chaque compte, dans l'ordre reçu. */
function idsParCompte(encaissements: readonly { id: string; compteId: string }[]): Map<string, string[]> {
  const parCompte = new Map<string, string[]>()
  for (const { id, compteId } of encaissements) parCompte.set(compteId, [...(parCompte.get(compteId) ?? []), id])
  return parCompte
}

/** Ce que l'écriture des réimputations rend : les comptes qui ont reçu une pièce, et ceux mis à jour sans pièce. */
interface ReimputationsEcrites {
  reimputations: ReimputationDuCompte[]
  misesAJourSansPiece: MiseAJourSansPiece[]
}

/**
 * Dossiers de recouvrement rattachés à chaque compte, par compte : aujourd'hui ceux de l'ancienne fiche que le compte
 * reprend (table `impayes`, lien de la reprise), seule source enregistrée ; le recouvrement passera aux comptes D2 plus
 * tard (réponse du référent métier du 22/11/2026, point ap-06). Compte sans reprise : aucun dossier. Choix par défaut
 * enc-28 B : un statut vide ou d'une étape inconnue est marqué `illisible`. À appeler dans une transaction qui comprend la
 * table `impayes`.
 */
async function dossiersDeRecouvrement(comptes: readonly CompteCoproprietaireEnregistre[]): Promise<Map<string, DossierDeRecouvrementLu[]>> {
  const parFiche = new Map(comptes.flatMap((c) => (c.reprise ? [[c.reprise.coproprietaireId, c.id] as const] : [])))
  const dossiers = new Map<string, DossierDeRecouvrementLu[]>()
  if (parFiche.size === 0) return dossiers
  for (const impaye of await ajDb.impayes.where('coproprietaireId').anyOf([...parFiche.keys()]).toArray()) {
    const compteId = parFiche.get(impaye.coproprietaireId)
    if (!compteId) continue
    const lu: DossierDeRecouvrementLu = { ...lireStatutRecouvrement(impaye.statut), ...(statutRecouvrementIllisible(impaye.statut) ? { illisible: true as const } : {}) }
    dossiers.set(compteId, [...(dossiers.get(compteId) ?? []), lu])
  }
  return dossiers
}

/** Décision du 30/11/2026 (question 17) : ce que VitFix sait du compte réimputé, positions (avec le numéro du lot) et dossiers. */
function faitsDuCompte(compteId: string, { lots, positions }: Pick<DonneesSyndicat, 'lots' | 'positions'>, dossiers: ReadonlyMap<string, DossierDeRecouvrementLu[]>): FaitsDuCompte {
  const numeros = new Map(lots.map((l) => [l.id, l.numero]))
  return {
    positions: positions
      .filter((p) => p.compteId === compteId)
      .map((p) => ({ lot: numeros.get(p.lotId) ?? p.lotId, dateEntree: p.dateEntree, dateSortie: p.dateSortie, natureMutation: p.natureMutation })),
    dossiers: dossiers.get(compteId) ?? [],
  }
}

/** Écrit chaque réimputation préparée : une pièce de reclassement par compte qui a des lignes, une mise à jour sans pièce sinon. */
async function ecrireLesReclassements(prepares: readonly ReclassementPrepare[], contexte: ContexteReclassement): Promise<ReimputationsEcrites> {
  const ecrites: ReimputationsEcrites = { reimputations: [], misesAJourSansPiece: [] }
  const dossiers = prepares.length > 0 ? await dossiersDeRecouvrement(prepares.map((p) => p.compte)) : new Map<string, DossierDeRecouvrementLu[]>()
  for (const prepare of prepares) {
    const { compteId, piece, encaissements } = await ecrireReclassement(prepare, contexte, dossiers)
    if (piece) ecrites.reimputations.push({ compteId, piece, encaissements })
    else ecrites.misesAJourSansPiece.push({ compteId, encaissements })
  }
  return ecrites
}

/**
 * Sur un encaissement qui cause une réimputation (paiement saisi en retard, encaissement annulé) : la pièce de
 * reclassement que son compte a reçue, ajoutée à celles qu'il avait déjà causées. Rien sans pièce.
 */
function renvoiAuReclassement(compteId: string, reimputations: readonly ReimputationDuCompte[], deja: readonly string[] = []): { reclassementIds?: string[] } {
  const reclassement = reimputations.find((r) => r.compteId === compteId)
  return reclassement ? { reclassementIds: [...deja, reclassement.piece.id] } : {}
}

/**
 * Enregistre, impute et écrit des encaissements de copropriétaires d'un même jour, dans une seule pièce et une seule
 * transaction qui relit les postes : voir la conception en tête. Chaque poste est crédité au compte 450 que son appel a
 * débité. Décision du 24/11/2026 (question 6, option 3) : avec `reimputerDansLOrdreDesDates`, un encaissement daté avant
 * le dernier encaissement non annulé de son compte est écrit, et les encaissements postérieurs de ce compte sont
 * réimputés dans l'ordre des dates (une pièce « Correction de mouvements » par compte réimputé, `reimputations` ;
 * décision du 30/11/2026, question 18 : aucune pièce quand seule la répartition entre les lots d'un même appel change,
 * `misesAJourSansPiece`).
 * Refus, rien n'est écrit (un seul encaissement refusé refuse tout le lot) : syndicat, compte ou compte bancaire
 * introuvable ou d'un autre syndicat (D1), compte bancaire clôturé, mandat d'un autre syndicat, compte en écart avec
 * l'écriture de ses appels, compte repris avec un solde dû (à valider), date invalide, d'une année improbable, à venir,
 * hors des exercices du syndicat ouverts dans VitFix (décision du 24/11/2026, question 6 bis), ou antérieure au dernier
 * encaissement non annulé du compte sans la réimputation demandée, aucun encaissement, identifiant en double ou déjà
 * pris, montant qui n'est pas un nombre entier de centimes positif, pièce ou journal refusés par le domaine (chèque sans
 * numéro, espèces, 512 d'un autre syndicat, mode étranger à la famille), poste désigné inconnu ou d'un autre compte ;
 * avec la réimputation : imputation d'un encaissement postérieur qui ne se rejoue pas à l'identique (garde du rejeu à
 * blanc, décision du 30/11/2026, question 4), désignation du débiteur qui n'avait pas joué et dont le signalement
 * changerait (hors de la question 5), et, quand une pièce de reclassement est à écrire, jour du traitement hors des
 * exercices ouverts ou antérieur à une pièce qu'elle corrige.
 */
export function ecrireEncaissements(
  coproprieteId: string,
  saisies: readonly SaisieEncaissement[],
  { date, mandatId, journal, famille = 'Encaissement', aujourdhui = DATE_DU_JOUR_ISO, reimputerDansLOrdreDesDates = false, avertissementsConfirmes = false }: OptionsEncaissements,
  { actor = null }: OptionsEcriture = {},
): Promise<ResultatEncaissements> {
  return ajDb.transaction('rw', tablesEcrites(), async () => {
    const donnees = await lireDonnees(coproprieteId)
    if (saisies.length === 0) throw new Error('Aucun encaissement à écrire.')
    verifierDate('Encaissement daté', date, aujourdhui, 'Encaissement refusé')
    await verifierDateDansUnExercice(date, coproprieteId)
    await verifierCompteBancaire(journal.banqueId, coproprieteId)
    const ids = await identifiants(saisies)
    const segmentSyndicat = segmentComptableSyndicat(donnees.copropriete.code)
    const etat = etatDe(donnees)
    for (const saisie of saisies) {
      await verifierCompteCredite(saisie.compteId, coproprieteId, etat.ecarts)
      if (!reimputerDansLOrdreDesDates) verifierOrdreDesDates(saisie.compteId, date, donnees)
    }

    // Réimputation dans l'ordre des dates : les encaissements postérieurs de chaque compte du lot sont retirés des postes,
    // rejoués à blanc (garde), puis rejoués après les paiements en retard. Sans encaissement postérieur : circuit ordinaire.
    // La date d'une pièce de reclassement n'est contrôlée que si elle est écrite : un rejeu qui ne change rien, ou qui ne
    // déplace l'imputation qu'entre les lots d'un même appel, n'écrit aucune pièce et ne refuse donc rien pour ce jour.
    const suffixes = suffixesDesComptes(saisies, date, donnees)
    const rejoues = [...suffixes.values()].flat()
    const sansSuffixe = postesSansSuffixe(rejoues.map(aRejouer), etat.postes)
    for (const suffixe of suffixes.values()) verifierRejeuABlanc(suffixe.map(aRejouer), sansSuffixe)
    const { imputes, postes: apresLeLot } = imputerLesSaisies(saisies, ids, { date, journal, segmentSyndicat }, sansSuffixe)
    const { rejeuxParCompte, postes } = rejouerLesSuffixes(suffixes, apresLeLot)
    const prepares = preparerLesReclassements(suffixes, rejeuxParCompte, donnees, segmentSyndicat)
    await verifierLesDatesDesReclassements(prepares, aujourdhui, coproprieteId, donnees.pieces, REFUS_DE_LA_REIMPUTATION)

    // Aucun réglage des sous-comptes : chaque poste porte le compte que son appel a débité (planCompte).
    const ecrit = traitementEncaissements({ encaissements: imputes }, { id: `encaissement-${genererId()}`, date, famille, segmentSyndicat, comptes: donnees.comptes })
    const piece = await enregistrerPieceTraitement({ traitement: ecrit.traitement, coproprieteId, mandatId }, { actor })

    const cause: CauseDuRejeu = { type: 'encaissement-en-retard', piece, date, saisiLe: aujourdhui, idsParCompte: idsParCompte(saisies.map((s, i) => ({ id: ids[i], compteId: s.compteId }))) }
    const { reimputations, misesAJourSansPiece } = await ecrireLesReclassements(prepares, { donnees, coproprieteId, mandatId, cause, actor, avertissementsConfirmes })

    const maintenant = new Date().toISOString()
    const lignes = ecrit.encaissements.map((encaissement, i): LigneEncaissement => {
      return {
        ...encaissement,
        coproprieteId,
        imputation: imputationEcrite(imputes[i]),
        rang: i,
        ...renvoiAuReclassement(encaissement.compteId, reimputations),
        createdAt: maintenant,
        updatedAt: maintenant,
        createdBy: actor,
        updatedBy: actor,
      }
    })
    await ajDb.encaissements.bulkAdd(lignes)
    for (const ligne of lignes) await journaliserActivite({ entite: 'encaissements', entiteId: ligne.id, action: 'create', qui: actor, avant: null, apres: ligne })
    return { piece, encaissements: lignes, postes, reimputations, misesAJourSansPiece }
  })
}

// ─── Réimputation d'office après une annulation (décisions du 30/11/2026, questions 8 à 10) ──────────────────────

/**
 * Décisions du 30/11/2026 (questions 8 et 9 : « réimputer d'office les encaissements postérieurs du compte, dans l'ordre
 * des dates, comme pour un paiement en retard ») — prépare la réimputation des encaissements qui suivent des
 * encaissements annulés (`retires` : rejeté par la banque, ou ceux d'une pièce annulée pour erreur de saisie), avec le
 * cœur de la conception, point 6 : garde du rejeu à blanc (les suivants se rejouent d'abord à l'identique AVEC les
 * encaissements retirés), puis vrai rejeu SANS eux, chacun à sa date. Fonction pure, à appeler avant toute écriture, sur
 * les données lues avant l'annulation. Refus attendus, levés comme des RefusDeReimputation : un compte suivi est en
 * écart (ses postes ne se relisent pas), un suivant ne se rejoue pas à l'identique, ou une désignation qui n'avait pas
 * joué changerait d'effet. Toute autre erreur est une anomalie technique : les appelants la relancent telle quelle.
 * Question 10 : quand l'encaissement annulé est un paiement saisi en retard qui avait causé une réimputation, ce rejeu la
 * défait : les suivants retrouvent l'imputation qu'ils auraient sans lui, et la pièce écrite contre-passe le reclassement.
 */
function preparerLaReimputationDesSuivants(retires: readonly LigneEncaissement[], donnees: DonneesSyndicat, segmentSyndicat: string): ReclassementPrepare[] {
  const suffixes = suffixesApresRetrait(retires, donnees)
  if (suffixes.size === 0) return []
  const etat = etatDe(donnees)
  for (const compteId of suffixes.keys()) {
    const ecart = etat.ecarts.find((e) => e.compteId === compteId)
    if (ecart) throw new RefusDeReimputation(ecart.message)
  }
  const sansSuffixe = postesSansSuffixe([...suffixes.values()].flat().map(aRejouer), etat.postes)
  for (const suffixe of suffixes.values()) verifierRejeuABlanc(suffixe.map(aRejouer), sansSuffixe)
  const sansLesRetires = postesSansSuffixe(retires.filter((r) => suffixes.has(r.compteId)).map(aRejouer), sansSuffixe)
  const { rejeuxParCompte } = rejouerLesSuffixes(suffixes, sansLesRetires)
  return preparerLesReclassements(suffixes, rejeuxParCompte, donnees, segmentSyndicat)
}

/** Encaissements et pièces du syndicat après une annulation et les réimputations qu'elle a causées. */
function apresLesReimputations(
  donnees: DonneesSyndicat,
  annules: readonly LigneEncaissement[],
  nouvellesPieces: readonly PieceTraitementEnregistree[],
  { reimputations, misesAJourSansPiece }: ReimputationsEcrites,
): Pick<DonneesSyndicat, 'pieces' | 'encaissements'> {
  const modifies = new Map([...annules, ...[...reimputations, ...misesAJourSansPiece].flatMap((r) => r.encaissements)].map((e) => [e.id, e]))
  const remplacees = new Map(nouvellesPieces.map((p) => [p.id, p]))
  return {
    pieces: [...donnees.pieces.map((p) => remplacees.get(p.id) ?? p), ...nouvellesPieces.filter((p) => !donnees.pieces.some((d) => d.id === p.id)), ...reimputations.map((r) => r.piece)],
    encaissements: donnees.encaissements.map((e) => modifies.get(e.id) ?? e),
  }
}

// ─── Annulation : rejet de la banque (F110) ───────────────────────────────────────────────────────────────────────

/** Débit de la banque qui annule l'encaissement : chèque impayé, virement reçu retourné. */
export interface SaisieAnnulationEncaissementEcrit {
  /** Jour où la banque débite le compte (AAAA-MM-JJ). */
  date: string
  /** Motif donné par la banque. */
  motif: string
  /** Référence de l'avis de la banque (arrêté du 14 mars 2005, art. 4). */
  piece: string
  /** Mandat qui annule (D1), sur le même syndicat ; par défaut celui de la pièce d'origine. */
  mandatId?: string
  /**
   * Jour de la saisie (AAAA-MM-JJ), pour refuser un débit à venir ; par défaut le jour courant de l'application. C'est
   * aussi la date de la pièce qui contre-passe les reclassements d'un encaissement réimputé, et celle de la pièce de
   * reclassement des encaissements qui le suivent (décision du 30/11/2026, question 9).
   */
  aujourdhui?: string
  /**
   * Choix par défaut enc-24 B (décision du 17/12/2026 du responsable du projet, à confirmer par le référent métier) : une
   * réimputation qui porte un avertissement (question 17) ne s'écrit que si l'appelant dit que l'avertissement a été lu et
   * confirmé ; la confirmation est gardée avec lui (ReimputationEcrite.avertissementsConfirmes). Sans avertissement,
   * l'option ne change rien.
   */
  avertissementsConfirmes?: boolean
}

/**
 * Décision du 30/11/2026 (question 9) — encaissements qui suivent l'encaissement rejeté par la banque et qui n'ont PAS pu
 * être réimputés d'office : compte en écart (ses postes ne se relisent pas), imputation qui ne se rejoue pas à l'identique
 * (garde du rejeu à blanc, question 4), désignation qui n'avait pas joué (hors de la question 5). Le rejet de la banque est
 * écrit quand même : le relevé porte ce débit. Ces encaissements gardent leur imputation, comme avant la décision.
 */
export interface SuivantsNonReimputes {
  compteId: string
  /** Dans l'ordre du compte. */
  encaissementIds: string[]
  /** Ce qui empêche la réimputation, en clair. */
  motif: string
}

export interface ResultatAnnulationEncaissement {
  /** Pièce « Annulation d'encaissement » : l'écriture contraire des lignes d'origine. */
  piece: PieceTraitementEnregistree
  /**
   * Encaissement réimputé dans l'ordre des dates : pièce « Correction de mouvements » qui contre-passe ses lignes de
   * reclassement, datée du jour de la saisie ; null sinon (ou si ses reclassements se compensent).
   */
  correction: PieceTraitementEnregistree | null
  encaissement: EncaissementCoproprietaireEnregistre
  /**
   * Postes imputables du syndicat après l'annulation et la réimputation des encaissements suivants : ceux que
   * l'encaissement avait réglés sont de nouveau dus. Ceux d'un compte en écart ne sont pas rendus (l'annulation ne lève
   * pas l'écart).
   */
  postes: PosteDette[]
  /**
   * Décisions du 30/11/2026 (questions 9 et 10) — encaissements qui suivaient l'encaissement rejeté, réimputés d'office
   * dans l'ordre des dates : la pièce « Correction de mouvements » du compte, datée du jour de la saisie. Vide : aucun
   * encaissement ne le suivait, ou leur imputation ne change pas. Si l'encaissement rejeté était un paiement saisi en
   * retard, cette réimputation défait celle qu'il avait causée (`defait` sur chaque encaissement réimputé).
   */
  reimputations: ReimputationDuCompte[]
  /** Décision du 30/11/2026 (question 18) : suivants dont seule la répartition entre les lots d'un même appel change. */
  misesAJourSansPiece: MiseAJourSansPiece[]
  /** Suivants qui n'ont pas pu être réimputés d'office ; absent : tous l'ont été, ou aucun ne suivait. */
  suivantsNonReimputes?: SuivantsNonReimputes
}

/** Pièce d'origine de l'encaissement : présente au journal du syndicat, et jamais annulée par un autre circuit. */
function pieceDOrigine(encaissement: EncaissementCoproprietaireEnregistre, pieces: readonly PieceTraitementEnregistree[]): PieceTraitementEnregistree {
  const origine = pieces.find((p) => p.id === encaissement.traitementId)
  if (!origine) throw new Error(`Encaissement ${encaissement.id} : pièce d'origine ${encaissement.traitementId} introuvable au journal des traitements du syndicat.`)
  if (origine.statut === STATUT_PIECE_ANNULEE || origine.annuleePar !== undefined)
    throw new Error(
      `Encaissement ${encaissement.id} : sa pièce n° ${origine.numero} est déjà annulée (écriture contraire ${origine.annuleePar ?? 'inconnue'}) ; aucune seconde écriture contraire n'est passée.`,
    )
  return origine
}

/**
 * Résultat d'imputation d'un encaissement pour l'une de ses imputations gardées (courante ou d'origine) : ses lignes, et
 * les postes tels que ces lignes les décrivent (postes-comptes.postesDeLImputation), sans relire l'échéancier : un compte
 * en écart s'annule aussi.
 */
function resultatGarde(encaissement: LigneEncaissement, imputation: ImputationEcrite): ResultatImputation {
  return {
    encaissementId: encaissement.id,
    lignes: imputation.lignes.map(({ posteId, montantCentimes }) => ({ posteId, montantCentimes })),
    resteAImputerCentimes: imputation.resteAImputerCentimes,
    designationsIgnorees: imputation.designationsIgnorees,
    designationPartielleRefusee: imputation.designationPartielleRefusee,
    postes: postesDeLImputation({ ...encaissement, imputation }),
  }
}

/**
 * Pièces de reclassement d'un encaissement réimputé, lues au journal du syndicat : présentes, et jamais annulées. Une
 * réimputation sans pièce (décision du 30/11/2026, question 18) n'a rien à contre-passer : elle n'y est pas.
 */
function reclassementsEcrits(encaissement: LigneEncaissement, pieces: readonly PieceTraitementEnregistree[]): ReclassementEcrit[] {
  return (encaissement.reimputations ?? []).flatMap((reimputation): ReclassementEcrit[] => {
    if (reimputation.traitementId === null) return []
    const piece = pieces.find((p) => p.id === reimputation.traitementId)
    if (!piece)
      throw new Error(
        `Encaissement ${encaissement.id} : sa pièce de reclassement ${reimputation.traitementId} est introuvable au journal des traitements du syndicat ; l'écriture contraire ne contre-passe que ce qui a été écrit.`,
      )
    if (piece.statut === STATUT_PIECE_ANNULEE)
      throw new Error(`Encaissement ${encaissement.id} : sa pièce de reclassement n° ${piece.numero} est annulée, hors du circuit des encaissements ; l'écriture contraire ne contre-passe que ce qui a été écrit.`)
    return [{ ecriture: piece.traitement, numero: piece.numero, mouvements: reimputation.mouvements }]
  })
}

/**
 * Ce qu'il faut au domaine pour contre-passer un encaissement (rejet de la banque, erreur de saisie) : son imputation
 * d'origine, et, s'il a été réimputé, son imputation courante et ses reclassements, lus dans leurs pièces (aucun pour
 * une réimputation sans pièce : seule l'imputation courante diffère alors de celle d'origine, entre les lots d'un appel).
 */
function aContrePasser(encaissement: LigneEncaissement, pieces: readonly PieceTraitementEnregistree[]): EncaissementAContrePasser {
  const resultat = resultatGarde(encaissement, imputationDOrigine(encaissement))
  if ((encaissement.reimputations ?? []).length === 0) return { encaissement, resultat }
  return { encaissement, resultat, reimputation: { courante: resultatGarde(encaissement, encaissement.imputation), reclassements: reclassementsEcrits(encaissement, pieces) } }
}

/**
 * Jour de la pièce « Correction de mouvements » qui contre-passe les reclassements d'un encaissement rejeté par la banque :
 * le jour de la saisie, dans un exercice du syndicat ouvert dans VitFix (règle de la question 6 bis, appliquée ici par
 * analogie). À n'appeler que si cette pièce est écrite : des reclassements qui se compensent n'en demandent aucune. Qu'elle
 * ne précède aucune pièce de reclassement est contrôlé par le domaine (encaissements-pieces : arrêté du 14/03/2005, art. 5,
 * 🔵 déduit).
 */
function verifierJourDeLaCorrectionDesReclassements(aujourdhui: string, coproprieteId: string): Promise<void> {
  const datee = `Correction du reclassement datée du ${dateIsoVersFr(aujourdhui)}, jour de la saisie`
  return verifierDateDansUnExercice(aujourdhui, coproprieteId, { datee, refus: 'Annulation refusée', remede: '' })
}

/**
 * Décision du 30/11/2026 (question 9) — réimputation d'office des encaissements qui suivent l'encaissement rejeté par la
 * banque, préparée avant toute écriture. Le rejet de la banque est un fait du relevé : s'ils ne peuvent pas être rejoués
 * (compte en écart, garde du rejeu à blanc, désignation qui n'avait pas joué), le rejet s'écrit quand même, sans les
 * réimputer, et le résultat le dit (`nonReimputes`, avec le motif). 🔵 Choix fait en codant, à soumettre au référent
 * métier : refuser le rejet laisserait le compte 512 en désaccord avec le relevé. Seuls ces refus attendus
 * (RefusDeReimputation) sont rendus ainsi : toute autre erreur est une anomalie technique, relancée telle quelle ; la
 * transaction s'arrête, rien n'est écrit, et l'appelant la reçoit au lieu d'un faux refus métier.
 */
function suivantsDuRejet(rejete: LigneEncaissement, donnees: DonneesSyndicat, segmentSyndicat: string): { prepares: ReclassementPrepare[]; nonReimputes?: SuivantsNonReimputes } {
  const suffixe = suffixesApresRetrait([rejete], donnees).get(rejete.compteId) ?? []
  if (suffixe.length === 0) return { prepares: [] }
  try {
    return { prepares: preparerLaReimputationDesSuivants([rejete], donnees, segmentSyndicat) }
  } catch (erreur) {
    if (!(erreur instanceof RefusDeReimputation)) throw erreur
    return { prepares: [], nonReimputes: { compteId: rejete.compteId, encaissementIds: suffixe.map((e) => e.id), motif: erreur.message } }
  }
}

/**
 * Annule un encaissement écrit (décision du 20/11/2026, partie C, F110) : voir la conception en tête, point 5. Un compte
 * en écart n'empêche pas l'annulation : la banque a déjà rejeté le paiement, et l'écriture contraire se lit dans les
 * lignes gardées sur l'encaissement. Encaissement réimputé dans l'ordre des dates (décision du 24/11/2026, question 6) :
 * deux pièces, l'annulation de ses lignes d'origine au jour du débit et la correction de ses reclassements au jour de la
 * saisie (conception, point 6).
 * Décisions du 30/11/2026 (questions 9 et 10) : les encaissements NON annulés qui le suivent sur son compte sont réimputés
 * d'office, dans l'ordre des dates, comme s'il n'avait jamais été reçu (une pièce « Correction de mouvements » datée du
 * jour de la saisie, `reimputations` ; question 18 : mise à jour sans pièce quand seule la répartition entre les lots
 * d'un même appel change) ; s'il était un paiement saisi en retard qui avait causé une réimputation, elle est défaite : le
 * reclassement est contre-passé et chaque encaissement retrouve l'imputation qu'il aurait sans lui. Suivants qui ne
 * peuvent pas être rejoués : le rejet s'écrit quand même, `suivantsNonReimputes` le dit.
 * Refus, rien n'est écrit : encaissement introuvable ou d'un autre syndicat (D1), déjà annulé, pièce d'origine absente ou
 * déjà annulée par un autre circuit, débit de la banque antérieur à l'écriture, d'une année improbable ou postérieur au
 * jour de la saisie (à valider), sans motif ou sans pièce, date invalide, mandat d'un autre syndicat, écriture d'origine
 * qui ne porte pas ses lignes ; pour un encaissement réimputé : pièce de reclassement absente ou annulée, pièces qui ne
 * redonnent pas l'imputation courante, et, quand une correction est à écrire, jour de la saisie hors des exercices
 * ouverts ou antérieur à une pièce de reclassement ; quand une pièce de reclassement des suivants est à écrire : jour de
 * la saisie hors des exercices ouverts ou antérieur à une pièce qu'elle corrige.
 */
export function annulerEncaissementEcrit(
  coproprieteId: string,
  encaissementId: string,
  { date, motif, piece: avis, mandatId, aujourdhui = DATE_DU_JOUR_ISO, avertissementsConfirmes = false }: SaisieAnnulationEncaissementEcrit,
  { actor = null }: OptionsEcriture = {},
): Promise<ResultatAnnulationEncaissement> {
  return ajDb.transaction('rw', tablesEcrites(), async () => {
    verifierDate('Débit de la banque daté', date, aujourdhui, 'Annulation refusée')
    const avant = await ajDb.encaissements.get(encaissementId)
    if (!avant) throw new Error(`Encaissement introuvable (id=${encaissementId}).`)
    if (avant.coproprieteId !== coproprieteId)
      throw new Error(`Encaissement ${encaissementId} d'un autre syndicat (${avant.coproprieteId}) que ${coproprieteId} (D1).`)
    // Après D1 : les exercices lus sont ceux du syndicat de l'encaissement.
    // Choix par défaut enc-43 B : le débit de la banque date la pièce d'annulation, contrôlée sur les exercices comme l'encaissement.
    await verifierDateDansUnExercice(date, coproprieteId, { datee: `Débit de la banque daté du ${dateIsoVersFr(date)}`, refus: 'Annulation refusée', remede: 'corriger la date ; si elle est juste, ' })
    const donnees = await lireDonnees(coproprieteId)
    const origine = pieceDOrigine(avant, donnees.pieces)
    const segmentSyndicat = segmentComptableSyndicat(donnees.copropriete.code)
    // Les postes de l'écriture contraire se lisent dans les lignes gardées sur l'encaissement, pas dans l'échéancier relu :
    // un compte en écart s'annule aussi.
    const { resultat, reimputation } = aContrePasser(avant, donnees.pieces)
    const annule = annulerEncaissement(
      avant,
      {
        ecriture: origine.traitement,
        resultat,
        postes: (reimputation?.courante ?? resultat).postes,
        comptes: donnees.comptes,
        segmentSyndicat,
        ...(reimputation ? { reimputation: { ...reimputation, correction: { id: `correction-${genererId()}`, date: aujourdhui } } } : {}),
      },
      { id: `annulation-encaissement-${genererId()}`, date, motif, piece: avis },
    )
    if (annule.correction) await verifierJourDeLaCorrectionDesReclassements(aujourdhui, coproprieteId)
    // Décision du 30/11/2026 (question 9) : réimputation des encaissements suivants, préparée avant toute écriture.
    const suivants = suivantsDuRejet(avant, donnees, segmentSyndicat)
    await verifierLesDatesDesReclassements(suivants.prepares, aujourdhui, coproprieteId, donnees.pieces, REFUS_DE_L_ANNULATION)
    const mandat = mandatId ?? origine.mandatId
    const piece = await enregistrerPieceTraitement({ traitement: annule.traitement, coproprieteId, mandatId: mandat }, { actor })
    const correction = annule.correction ? await enregistrerPieceTraitement({ traitement: annule.correction, coproprieteId, mandatId: mandat }, { actor }) : null
    const cause: CauseDuRejeu = { type: 'rejet-de-la-banque', piece: origine, date: avant.date, saisiLe: aujourdhui, idsParCompte: idsParCompte([avant]), annulation: piece }
    const ecrites = await ecrireLesReclassements(suivants.prepares, { donnees, coproprieteId, mandatId: mandat, cause, actor, avertissementsConfirmes })
    const apres: EncaissementCoproprietaireEnregistre = {
      ...avant,
      statut: annule.encaissement.statut,
      annulation: annule.encaissement.annulation,
      ...renvoiAuReclassement(avant.compteId, ecrites.reimputations, avant.reclassementIds),
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    }
    await ajDb.encaissements.put(apres)
    await journaliserActivite({ entite: 'encaissements', entiteId: apres.id, action: 'update', qui: actor, avant, apres })
    const { postes } = etatDe({ ...donnees, ...apresLesReimputations(donnees, [apres], [piece, ...(correction ? [correction] : [])], ecrites) })
    return { piece, correction, encaissement: apres, postes, ...ecrites, ...(suivants.nonReimputes ? { suivantsNonReimputes: suivants.nonReimputes } : {}) }
  })
}

// ─── Annulation : erreur de saisie (décision du 24/11/2026, question 6, option 4) ─────────────────────────────────

export { MOTIFS_ERREUR_DE_SAISIE }

/** Correction d'une pièce d'encaissement saisie par erreur. */
export interface SaisieAnnulationPourErreur {
  /**
   * Nature de l'erreur : montant, compte ou doublon (décision du 24/11/2026), rien d'autre. Décision du 30/11/2026
   * (question 16) : les autres motifs (date, mode de règlement) restent refusés jusqu'à l'écran des encaissements.
   */
  motif: MotifErreurDeSaisie
  /** Ce qui est faux, en clair : elle fait la note de correction (arrêté du 14 mars 2005, art. 4). */
  explication: string
  /** Mandat qui annule (D1), sur le même syndicat ; par défaut celui de la pièce d'origine. */
  mandatId?: string
  /**
   * Jour de la correction (AAAA-MM-JJ) : date des écritures contraires, et de la pièce de reclassement des encaissements
   * postérieurs (décision du 30/11/2026, question 8) ; par défaut le jour courant de l'application.
   */
  aujourdhui?: string
  /**
   * Choix par défaut enc-24 B (décision du 17/12/2026 du responsable du projet, à confirmer par le référent métier) : une
   * réimputation qui porte un avertissement (question 17) ne s'écrit que si l'appelant dit que l'avertissement a été lu et
   * confirmé ; la confirmation est gardée avec lui (ReimputationEcrite.avertissementsConfirmes). Sans avertissement,
   * l'option ne change rien.
   */
  avertissementsConfirmes?: boolean
}

export interface ResultatAnnulationPourErreur {
  /** Pièce d'origine, passée « Annulé ». */
  piece: PieceTraitementEnregistree
  /** Pièce « Annulation d'encaissement pour erreur de saisie » (décision du 30/11/2026, question 12) : l'écriture contraire de toute la pièce. */
  annulation: PieceTraitementEnregistree
  /** Pièce « Correction de mouvements » qui contre-passe les reclassements des encaissements réimputés de la pièce ; null sinon. */
  correction: PieceTraitementEnregistree | null
  /** Encaissements de la pièce, tous « Annulé », dans l'ordre du lot. */
  encaissements: EncaissementCoproprietaireEnregistre[]
  /** Postes imputables du syndicat après l'annulation et la réimputation des encaissements postérieurs. */
  postes: PosteDette[]
  /**
   * Décision du 30/11/2026 (question 8) — encaissements postérieurs des comptes de la pièce, réimputés d'office dans
   * l'ordre des dates : une pièce « Correction de mouvements » par compte, datée du jour de la correction. Vide : aucun
   * encaissement postérieur, ou leur imputation ne change pas.
   */
  reimputations: ReimputationDuCompte[]
  /** Décision du 30/11/2026 (question 18) : postérieurs dont seule la répartition entre les lots d'un même appel change. */
  misesAJourSansPiece: MiseAJourSansPiece[]
}

/** Pièce à annuler pour erreur de saisie : du syndicat (D1), d'une famille d'encaissement, « Enregistré ». */
async function pieceAAnnulerPourErreur(pieceId: string, coproprieteId: string): Promise<PieceTraitementEnregistree> {
  const piece = await ajDb.traitements.get(pieceId)
  if (!piece) throw new Error(`Pièce introuvable (id=${pieceId}).`)
  if (piece.coproprieteId !== coproprieteId) throw new Error(`Pièce n° ${piece.numero} d'un autre syndicat (${piece.coproprieteId}) que ${coproprieteId} (D1).`)
  if (!(FAMILLES_ENCAISSEMENT as readonly string[]).includes(piece.famille))
    throw new Error(`Pièce n° ${piece.numero} (« ${piece.famille} ») : seule une pièce d'encaissement s'annule pour erreur de saisie.`)
  if (piece.statut === STATUT_PIECE_ANNULEE || piece.annuleePar !== undefined)
    throw new Error(`Pièce n° ${piece.numero} déjà annulée (écriture contraire ${piece.annuleePar ?? 'inconnue'}) ; aucune seconde écriture contraire n'est passée.`)
  if (piece.statut !== CYCLES_PIECE.comptable[0])
    throw new Error(`Pièce n° ${piece.numero} au statut « ${piece.statut} » : seule une pièce « ${CYCLES_PIECE.comptable[0]} » s'annule (une pièce imputée ne s'annule plus).`)
  return piece
}

/** Jour de la correction : une date, d'une année plausible, dans un exercice ouvert, jamais avant la pièce qu'elle annule. */
async function verifierJourDeLaCorrection(aujourdhui: string, origine: PieceTraitementEnregistree, coproprieteId: string): Promise<void> {
  verifierAujourdhui(aujourdhui)
  if (estAnneeImprobable(aujourdhui)) throw new Error(`${messagePlausibilite('Correction datée', aujourdhui, 'annee_improbable')} Annulation refusée.`)
  const datee = `Correction datée du ${dateIsoVersFr(aujourdhui)}`
  await verifierDateDansUnExercice(aujourdhui, coproprieteId, { datee: `${datee}, jour de la saisie`, refus: 'Annulation refusée', remede: '' })
  if (aujourdhui < origine.date)
    throw new Error(
      `${datee}, antérieure à la pièce n° ${origine.numero} du ${dateIsoVersFr(origine.date)} : l'écriture contraire annule une écriture passée, elle ne la précède pas. Annulation refusée.`,
    )
}

/**
 * Décision du 30/11/2026 (question 8) — réimputation d'office des encaissements NON annulés postérieurs à ceux de la
 * pièce, hors d'elle, sur ses comptes : ils ont été imputés sur les soldes qu'elle a laissés ; l'annuler sans les
 * réimputer fausserait l'ordre des paiements (C. civ. art. 1342-10). Préparée avant toute écriture. L'annulation pour
 * erreur de saisie est une correction voulue, pas un fait de la banque : si ces encaissements ne peuvent pas être rejoués
 * (compte en écart, garde du rejeu à blanc, désignation qui n'avait pas joué), elle est REFUSÉE, rien n'est écrit, et le
 * refus dit pourquoi. Seuls ces refus attendus (RefusDeReimputation) sont habillés ainsi : toute autre erreur est une
 * anomalie technique, relancée telle quelle.
 */
function suivantsDeLaPiece(origine: PieceTraitementEnregistree, duLot: readonly LigneEncaissement[], donnees: DonneesSyndicat, segmentSyndicat: string): ReclassementPrepare[] {
  try {
    return preparerLaReimputationDesSuivants(duLot, donnees, segmentSyndicat)
  } catch (erreur) {
    if (!(erreur instanceof RefusDeReimputation)) throw erreur
    const motif = erreur.message.replace(/\.$/, '')
    throw new Error(
      `Pièce n° ${origine.numero} : les encaissements postérieurs de ses comptes ne peuvent pas être réimputés d'office dans l'ordre des dates (${motif}). Annulation refusée, rien n'est écrit : une pièce suivie d'autres encaissements ne s'annule pour erreur de saisie qu'avec leur réimputation (décision du 30/11/2026, question 8) ; signaler cette pièce pour qu'elle soit traitée.`,
      { cause: erreur },
    )
  }
}

/**
 * Annule une pièce d'encaissement saisie par erreur (décision du 24/11/2026, question 6, option 4) : voir la conception en
 * tête, point 7. Pour les vraies erreurs seulement (montant, compte, doublon) ; jamais pour remettre dans l'ordre un
 * encaissement saisi dans le désordre des dates (ecrireEncaissements, `reimputerDansLOrdreDesDates`). Un compte en écart
 * n'empêche pas l'annulation tant qu'aucun encaissement ne suit la pièce sur ce compte.
 * Décisions du 30/11/2026 : l'écriture contraire est de la famille « Annulation d'encaissement pour erreur de saisie »
 * (question 12) ; les encaissements NON annulés postérieurs, hors de la pièce, sur ses comptes sont réimputés d'office dans
 * l'ordre des dates, comme pour un paiement en retard (question 8 : `reimputations`, `misesAJourSansPiece`) ; toujours la
 * pièce entière, jamais un seul encaissement d'un lot, ni une pièce dont un encaissement a déjà été rejeté par la banque
 * (question 13) ; jamais un encaissement pointé au rapprochement (question 14) ; contre-passation totale puis ressaisie,
 * même pour une erreur de compte au montant bancaire exact (question 15) ; motifs : montant, compte, doublon (question 16).
 * Refus, rien n'est écrit : pièce introuvable, d'un autre syndicat (D1), d'une autre famille que celles des encaissements,
 * déjà « Annulé », « Imputé » ; un encaissement de la pièce déjà annulé par un rejet de la banque, pointé au
 * rapprochement, ou chèque d'une remise ; motif hors liste ; explication vide ; jour de la correction invalide, d'une
 * année improbable, hors des exercices ouverts, antérieur à la pièce d'origine, à une pièce de reclassement à
 * contre-passer ou à une pièce que la réimputation des postérieurs corrige ; mandat d'un autre syndicat ; des
 * encaissements postérieurs qui ne peuvent pas être réimputés d'office ; une pièce qui porte autre chose que ses
 * encaissements.
 */
export function annulerPieceEncaissementsPourErreur(
  coproprieteId: string,
  pieceId: string,
  { motif, explication, mandatId, aujourdhui = DATE_DU_JOUR_ISO, avertissementsConfirmes = false }: SaisieAnnulationPourErreur,
  { actor = null }: OptionsEcriture = {},
): Promise<ResultatAnnulationPourErreur> {
  return ajDb.transaction('rw', tablesEcrites(), async () => {
    const donnees = await lireDonnees(coproprieteId)
    const origine = await pieceAAnnulerPourErreur(pieceId, coproprieteId)
    await verifierJourDeLaCorrection(aujourdhui, origine, coproprieteId)
    const duLot = donnees.encaissements.filter((e) => e.traitementId === origine.id).sort((a, b) => a.rang - b.rang)
    const segmentSyndicat = segmentComptableSyndicat(donnees.copropriete.code)
    // Un encaissement déjà annulé est refusé par le domaine, avant toute lecture de ses pièces de reclassement. Le jour de
    // la correction est déjà contrôlé (verifierJourDeLaCorrection) ; qu'il ne précède aucune pièce de reclassement à
    // contre-passer l'est par le domaine, et seulement si une « Correction de mouvements » est écrite.
    const entrees = duLot.map((e): EncaissementAContrePasser => (e.annulation ? { encaissement: e, resultat: resultatGarde(e, imputationDOrigine(e)) } : aContrePasser(e, donnees.pieces)))
    const annule = annulerPieceEncaissements(
      entrees,
      { ecriture: origine.traitement, comptes: donnees.comptes, segmentSyndicat },
      { id: `annulation-encaissement-${genererId()}`, date: aujourdhui, motif, explication, numeroPiece: origine.numero, correctionId: `correction-${genererId()}` },
    )
    // Décision du 30/11/2026 (question 8) : réimputation des encaissements postérieurs, préparée avant toute écriture.
    const prepares = suivantsDeLaPiece(origine, duLot, donnees, segmentSyndicat)
    await verifierLesDatesDesReclassements(prepares, aujourdhui, coproprieteId, donnees.pieces, REFUS_DE_L_ANNULATION)
    const mandat = mandatId ?? origine.mandatId
    const annulation = await enregistrerPieceTraitement({ traitement: annule.traitement, coproprieteId, mandatId: mandat }, { actor })
    const correction = annule.correction ? await enregistrerPieceTraitement({ traitement: annule.correction, coproprieteId, mandatId: mandat }, { actor }) : null
    const piece = await marquerPieceEncaissementsAnnulee(origine.id, annulation.id, { actor })
    const cause: CauseDuRejeu = { type: 'erreur-de-saisie', piece: origine, date: origine.date, saisiLe: aujourdhui, idsParCompte: idsParCompte(duLot), annulation }
    const ecrites = await ecrireLesReclassements(prepares, { donnees, coproprieteId, mandatId: mandat, cause, actor, avertissementsConfirmes })
    const maintenant = new Date().toISOString()
    const annules = duLot.map(
      (avant, i): LigneEncaissement => ({
        ...avant,
        statut: annule.encaissements[i].statut,
        annulation: annule.encaissements[i].annulation,
        ...renvoiAuReclassement(avant.compteId, ecrites.reimputations, avant.reclassementIds),
        updatedAt: maintenant,
        updatedBy: actor,
      }),
    )
    await ajDb.encaissements.bulkPut(annules)
    await Promise.all(annules.map((apres, i) => journaliserActivite({ entite: 'encaissements', entiteId: apres.id, action: 'update', qui: actor, avant: duLot[i], apres })))
    const { postes } = etatDe({ ...donnees, ...apresLesReimputations(donnees, annules, [piece, annulation, ...(correction ? [correction] : [])], ecrites) })
    return { piece, annulation, correction, encaissements: annules, postes, ...ecrites }
  })
}

// ─── Aperçu sans écriture (#825, question 12 ; #829, question 1) ─────────────────────────────────────────────────

/** Porte le résultat d'une écriture menée jusqu'au bout : la lever annule sa transaction. Jamais rendue à l'appelant. */
class ResultatDeLApercu extends Error {
  constructor(readonly resultat: unknown) {
    super("Aperçu d'une écriture : sa transaction est annulée, rien n'est enregistré.")
    this.name = 'ResultatDeLApercu'
  }
}

/**
 * Lance l'écriture dans une transaction qui l'englobe, puis annule celle-ci : rien n'est enregistré (pièces, numéros de
 * la séquence, encaissements, journal d'activité). L'aperçu passe donc par le même code que l'écriture : mêmes contrôles,
 * mêmes refus mot pour mot (ceux de l'enregistrement de la pièce compris, mandat d'un autre syndicat par exemple), même
 * résultat. Pourquoi pas une préparation extraite des trois circuits : une partie des refus n'est levée qu'à
 * l'enregistrement (db/traitements.ts : mandat, pièce du domaine, pièce entière contre-passée), les postes rendus après
 * une annulation se relisent sur les pièces écrites, et la mention cite le numéro d'une pièce qui n'existe qu'une fois
 * enregistrée ; une préparation à part pourrait s'écarter de l'écriture sans que rien ne le voie.
 * Limite : « rien n'est enregistré » repose sur l'annulation de la transaction englobante, vérifiée sous fake-indexeddb
 * seulement (essais de db/encaissements) ; un essai dans un vrai navigateur (build de production) est à faire avec
 * l'écran : aperçu, puis relecture de la base et des numéros de pièce.
 */
async function sansRienEcrire<T>(ecrire: () => Promise<T>): Promise<T> {
  const fin: unknown = await ajDb
    .transaction('rw', tablesEcrites(), async () => {
      throw new ResultatDeLApercu(await ecrire())
    })
    .catch((erreur: unknown) => erreur)
  if (fin instanceof ResultatDeLApercu) return fin.resultat as T
  throw fin
}

/*
 * Aperçus des trois circuits, sans écriture : ce que l'écriture rendrait avec les mêmes entrées, ou son refus, mot pour
 * mot. Ils servent à montrer, avant de valider, l'imputation proposée (décision du 24/11/2026, #825, question 12 : poste
 * désigné déjà soldé, à afficher avant validation) et l'avant et l'après d'une réimputation (décision du 30/11/2026, #829,
 * question 1 : la réimputation d'un paiement en retard reste « sur demande » tant qu'aucun écran ne les montre ; elle
 * le reste ici, rien ne change à son déclenchement). Ils prennent les mêmes options d'écriture (`actor`) : l'auteur
 * rendu (createdBy, updatedBy, « qui » du journal d'activité) est celui de l'écriture. Choix par défaut enc-24 B : un
 * aperçu ne demande pas la confirmation d'un avertissement (il sert à le montrer) ; sur ce seul point, il ne refuse pas
 * comme l'écriture non confirmée, et rend ce que l'écriture CONFIRMÉE rendrait. Les numéros de pièce rendus sont
 * ceux que l'écriture prendrait si rien d'autre ne s'écrit entre-temps ; les identifiants tirés au hasard (pièces,
 * encaissements sans identifiant donné) changent à l'écriture, comme l'horodatage.
 */

/** Aperçu de ecrireEncaissements (saisie d'encaissements, réimputation demandée comprise). */
export function apercuEncaissements(
  coproprieteId: string,
  saisies: readonly SaisieEncaissement[],
  options: OptionsEncaissements,
  ecriture: OptionsEcriture = {},
): Promise<ResultatEncaissements> {
  return sansRienEcrire(() => ecrireEncaissements(coproprieteId, saisies, { ...options, avertissementsConfirmes: true }, ecriture))
}

/** Aperçu de annulerEncaissementEcrit (rejet de la banque, réimputation d'office des suivants comprise). */
export function apercuRejetDeLaBanque(
  coproprieteId: string,
  encaissementId: string,
  saisie: SaisieAnnulationEncaissementEcrit,
  ecriture: OptionsEcriture = {},
): Promise<ResultatAnnulationEncaissement> {
  return sansRienEcrire(() => annulerEncaissementEcrit(coproprieteId, encaissementId, { ...saisie, avertissementsConfirmes: true }, ecriture))
}

/** Aperçu de annulerPieceEncaissementsPourErreur (annulation pour erreur de saisie, réimputation des postérieurs comprise). */
export function apercuAnnulationPourErreur(
  coproprieteId: string,
  pieceId: string,
  saisie: SaisieAnnulationPourErreur,
  ecriture: OptionsEcriture = {},
): Promise<ResultatAnnulationPourErreur> {
  return sansRienEcrire(() => annulerPieceEncaissementsPourErreur(coproprieteId, pieceId, { ...saisie, avertissementsConfirmes: true }, ecriture))
}
