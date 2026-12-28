import Dexie, { type Table, type Transaction } from 'dexie'
import { nomBaseActive } from '@/lib/administrateur-judiciaire/db/base-active'
import type { Tantiemes } from '@/lib/administrateur-judiciaire/domain/format'
import type { ModeTenueComptes, NatureCompteBancaire } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import type { ModeNotification } from '@/lib/administrateur-judiciaire/domain/courriers'
import type { PlanComptable } from '@/lib/administrateur-judiciaire/domain/plan-comptable'
import type {
  FamilleModeleCourrier,
  FormeEnvoiCourrier,
  NatureAssemblee,
  StatutAssemblee,
  StatutContrat,
  StatutCourrier,
  TypeContrat,
  TypeLot,
} from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Base locale IndexedDB de la succursale (Dexie) : schéma, types des entités et instance unique.
 * Une base par compte et par mode (décision du 16/12/2026) : son nom est fixé par db/base-active.ts avant le chargement
 * de ce fichier. L'ancienne base commune « vitfix-administrateur-judiciaire » n'est plus ouverte, ni copiée, ni supprimée.
 *
 * Dates : les dates métier (ordonnance, échéance, date, due, dateCreation) sont des objets Date locaux ;
 * les horodatages posés par le repository (createdAt, updatedAt) sont des chaînes ISO.
 */

/** Champs posés par le repository à la création, puis à chaque modification (updatedAt, updatedBy). */
export interface ChampsSuivi {
  createdAt: string
  updatedAt: string
  createdBy: string | null
  updatedBy: string | null
}

/** Entité enregistrée par un repository : identifiant et champs de suivi. */
export interface EntiteEnregistree extends ChampsSuivi {
  id: string
}

// ─── Entités lues et écrites par l'application ─────────────────────────────────────────────

export interface Copropriete extends EntiteEnregistree {
  code: string
  nom: string
  adresse: string
  nbLots: number
  budget: number
  depense: number
  impayes: number
  fondsTravaux: number
  /**
   * Fiche détaillée sur le modèle de la fiche Mandat de Gestéam (voir domain/fiche-copropriete). Optionnelle et non
   * indexée : aucun changement de version de la base.
   */
  fiche?: import('@/lib/administrateur-judiciaire/domain/fiche-copropriete').FicheCopropriete
}

export interface Mandat extends EntiteEnregistree {
  coproprieteId: string
  fondement: string
  motif: string
  tribunal: string
  rg: string
  ordonnance: Date
  dureeMois: number
  echeance: Date
  /**
   * Statut du mandat : une des cinq valeurs Gestéam (STATUT_MANDAT), « En gestion » à la création (décision du 30/11/2026,
   * questions produit, F30). Valeur libre en base : toute autre valeur est signalée inconnue (domain/statut-mandat.ts).
   */
  statut: string
  pill: string
  notifOrdonnance: string
  /**
   * Date (locale) de la demande de prorogation de la mission ; null ou absente : aucune demande enregistrée. Fonde
   * l'indicateur « Prorogation demandée », calculé et jamais écrit dans le statut (décision du 30/11/2026, questions
   * produit, F30). Champ facultatif, non indexé : aucune version de base.
   * Décision du 08/12/2026, vérification de droit : c'est la date de DÉPÔT AU GREFFE de la requête en prorogation (saisie
   * « Requête en prorogation déposée au greffe le »), vidée quand l'échéance change (domain/saisie-mandat.ts).
   */
  prorogationDemandeeLe?: Date | null
  /** Mode de tenue des comptes propre au mandat (D-BANQUE) ; null ou absent = mode par défaut du cabinet. */
  modeComptesBancaires?: ModeTenueComptes | null
  /** Volet « Administration judiciaire » de la fiche mandat Gestéam (D1 : côté mandat) ; voir domain/mandat-judiciaire. */
  voletJudiciaire?: import('@/lib/administrateur-judiciaire/domain/mandat-judiciaire').VoletJudiciaire
  /** Responsable, comptable et assistant du mandat (Gestéam, tranche 38) : portefeuille du suivi « à faire ». */
  roles?: import('@/lib/administrateur-judiciaire/domain/suivi-a-faire').RolesMandat
}

export interface Lot extends EntiteEnregistree {
  coproprieteId: string
  numero: string
  tantiemes: Tantiemes
  /**
   * Type de lot (TYPE_LOT, Gestéam 5.4.22 — un seul référentiel pour lots privatifs, locaux communs et droits de
   * jouissance exclusive). Optionnel : les lots créés avant l'intégration n'en ont pas.
   * Non observés comme champs dans Gestéam (critères de recherche seulement) : étage, bâtiment, escalier, rattachement
   * cave / parking — non modélisés.
   */
  type?: TypeLot
  /**
   * Décision du 30/11/2026 (questions produit, F63) — usage du lot tel qu'il ressort de l'état descriptif de division ou
   * du règlement de copropriété (habitation, professionnel, commercial, mixte, inconnu), saisi par le cabinet : une donnée
   * de l'immeuble, pas un avis fiscal (voir domain/travaux-retenue-garantie, part déductible des bailleurs). Facultatif et
   * non indexé : aucun changement de version de la base ; absent : « inconnu ».
   */
  usageEtatDescriptif?: import('@/lib/administrateur-judiciaire/domain/travaux-retenue-garantie').UsageLotFiscal
}

/** Copropriétaire (solde négatif = dette). */
export interface Coproprietaire extends EntiteEnregistree {
  lotId: string
  nom: string
  tel: string
  mail: string
  solde: number
  statut: string
}

export interface Prestataire extends EntiteEnregistree {
  nom: string
  metier: string
  ville: string
  siret: string
  decennale: boolean
  note: number
  interventions: number
  statut: string
  pill: string
  /**
   * Assurances de l'entreprise suivies par Gestéam (T15) : pour chacune, « nécessaire » et date d'échéance de
   * l'attestation (AAAA-MM-JJ). Optionnels : absents des prestataires créés avant l'intégration.
   * Distincts de `decennale` (indicateur d'affichage hérité de la maquette, sans échéance).
   */
  rcDecennaleNecessaire?: boolean
  rcDecennaleEcheance?: string | null
  rcpNecessaire?: boolean
  rcpEcheance?: string | null
  /**
   * Fiche détaillée sur le modèle de la fiche Entreprise de Gestéam (voir domain/fiche-entreprise). Optionnelle et
   * non indexée : aucun changement de version de la base.
   */
  fiche?: import('@/lib/administrateur-judiciaire/domain/fiche-entreprise').FicheEntreprise
}

/** Contrat (jamais écrit par l'application : lu pour la fiche 360). */
export interface Contrat extends EntiteEnregistree {
  prestataireId: string
  coproprieteId: string
  /** TYPE_CONTRAT (10 valeurs, Gestéam 5.4.22). */
  type?: TypeContrat
  /** STATUT_CONTRAT : En cours · Résilié · Plus géré. */
  statut?: StatutContrat
  /** Fenêtre de TACITE RECONDUCTION (AAAA-MM-JJ). Ne pas confondre avec la fenêtre de mise en concurrence. */
  reconductionDu?: string | null
  reconductionAu?: string | null
  /** Fenêtre pendant laquelle le contrat peut être REMIS EN CONCURRENCE (AAAA-MM-JJ). */
  concurrenceDu?: string | null
  concurrenceAu?: string | null
  /** Contrôle Gestéam « facture en retard de N jours ». */
  retardFactureJours?: number | null
  /** Reconduction, prix, indice, périodicité des factures et codification par défaut (tranche 33) ; voir domain/contrats-facturation. */
  facturation?: import('@/lib/administrateur-judiciaire/domain/contrats-facturation').FacturationContrat
}

/**
 * Sinistre : écrit par l'écran Sinistres en mode données réelles (db/sinistres.ts, enregistrerSinistre) ; lu par
 * l'écran Sinistres et la fiche 360. Champs de la fiche Gestéam (tranches 28, 42, 43) optionnels et non indexés (voir
 * domain/sinistres.ts) : leur ajout n'a demandé aucun changement de version de la base. Le statut n'est pas stocké
 * (statutSinistre : « Terminé » dès que « Clos le » est daté).
 */
export interface Sinistre
  extends EntiteEnregistree,
    Partial<Omit<import('@/lib/administrateur-judiciaire/domain/sinistres').FicheSinistre, 'coproprieteId'>> {
  coproprieteId: string
}

/** Journal de banque d'une copropriété (créé à la volée au premier import de relevé). */
export interface Journal extends EntiteEnregistree {
  coproprieteId: string
}

export type SensEcriture = 'debit' | 'credit'

/** Écriture comptable (512 banque, 471 à ventiler, 450-<id copropriétaire>). */
export interface Ecriture extends EntiteEnregistree {
  journalId: string
  date: Date
  compte: string
  libelle: string
  montant: number
  sens: SensEcriture
  /**
   * Ligne de banque importée d'un relevé CFONB 120 ou camt.053 (décision du 26/11/2026, PR 799, point 11 B) : le relevé
   * gardé dont elle vient et les informations de son mouvement (référence de la banque, date de valeur, payeur… :
   * domain/import/releves-importes.ts). Ligne d'un import CSV gardé (décision du 02/12/2026, point #913 · 5 A) : l'import
   * dont elle vient, seul (OrigineCsv, format « csv »). Non indexé : aucun index ne change. Absent d'une ligne importée
   * d'un CSV avant cette décision, d'une ligne importée avant la version 5 de la base, et de toute autre écriture (471, 450).
   */
  releve?: import('@/lib/administrateur-judiciaire/domain/import/releves-importes').OrigineImport
  /**
   * Écriture contraire passée par l'annulation d'un relevé importé par erreur (décision du 28/11/2026, point #858 · 9 A) :
   * le relevé annulé, l'écriture qu'elle annule et le jour de l'annulation, qui est aussi la date de l'écriture
   * contraire (domain/import/annulation-releve.ts). Non indexé. Elle ne porte jamais `releve` : elle n'est pas un
   * mouvement importé. L'écriture annulée n'est pas modifiée.
   */
  annulation?: import('@/lib/administrateur-judiciaire/domain/import/annulation-releve').AnnulationEcriture
}

/** Dossier d'impayé ; statut « étape:AAAA-MM-JJ » (voir domain/recouvrement). */
export interface Impaye extends EntiteEnregistree {
  coproprietaireId: string
  montant: number
  statut: string
}

/**
 * Pièce enregistrée : ordonnance source d'un mandat (entiteType « mandat », type « ordonnance » : proposée « Ordonnance
 * de désignation » et à confirmer par le gestionnaire, décision du 30/11/2026, F124 ; typologie-documents.ts) ou journal
 * des pièces de reprise (entiteType « reprise », type = clé de pièce ou « retrait:clé »).
 */
export interface DocumentLocal extends EntiteEnregistree {
  entiteType: string
  entiteId: string
  nom: string
  type: string
  dateCreation: Date
  /**
   * Statut de traitement du document (« À traiter », « Terminé »…) : décision du 30/11/2026 (questions produit, F125).
   * Facultatif, vide par défaut, NON indexé (aucune recherche rapide sur ce champ, aucune version de la base). Texte
   * libre en attendant la liste des statuts de Gestéam, puis liste fermée. Jamais tiré de la GED (le champ `type`),
   * jamais fusionné avec le statut du courrier.
   */
  statut?: string
}

/** Obligation suivie par le cabinet ; date null quand la date de démonstration n'est pas « JJ/MM/AAAA ». */
export interface EcheanceSuivi extends EntiteEnregistree {
  coproprieteId: string
  objet: string
  base: string
  date: Date | null
  statut: string
}

export interface NotificationLocale extends EntiteEnregistree {
  kind: string
  titre: string
  description: string
  date: Date
  lu: boolean
  coproprieteId: string | null
}

export interface Tache extends EntiteEnregistree {
  libelle: string
  due: Date
  assigneId: string | null
}

export interface Cabinet extends EntiteEnregistree {
  /**
   * Mode de tenue des comptes bancaires par défaut des mandats (D-BANQUE) ; absent = compte séparé au nom du syndicat.
   * Écrit par l'écran « Banque et recouvrement » (db/comptes-bancaires.ts), sur la seule ligne de la table.
   */
  modeComptesBancaires?: ModeTenueComptes
  /**
   * Plafond d'emploi du fonds de travaux par tranche, réglage du cabinet, en centimes (décision du 02/12/2026, #928 · 4 A) ;
   * absent ou null : aucun réglage. Sert à défaut de plafond fixé par l'acte sur l'opération de travaux (domain/avis-appel.ts).
   * Écrit par db/comptes-bancaires.ts, sur la même ligne que le mode ; aucun écran ne le saisit pour l'instant (décision du
   * 09/12/2026, #988 · c1 A : revient avec l'écran de l'opération de travaux). Champ non indexé : aucune version nouvelle
   * de la base.
   */
  plafondEmploiFondsTrancheCentimes?: number | null
}

/**
 * Compte bancaire d'une copropriété : plusieurs par copropriété, chacun avec sa nature (D-BANQUE). Champs non indexés.
 * Écrit par l'écran « Banque et recouvrement » (db/comptes-bancaires.ts).
 */
export interface Banque extends EntiteEnregistree {
  coproprieteId: string
  nature?: NatureCompteBancaire
  libelle?: string
  /**
   * Intitulé exact du compte, tel que la banque le porte (nom du bénéficiaire d'un virement ; décision du 26/11/2026,
   * #828 q3). Champ non indexé, optionnel : aucun changement de version de la base ; absent des comptes écrits avant lui.
   */
  intitule?: string | null
  iban?: string | null
  bic?: string | null
  etablissement?: string | null
  /** Compte clôturé = false ; absent = actif. */
  actif?: boolean
  /**
   * Marques du fonds de travaux (J71, domain/comptes-bancaires : MarquesFondsTravaux) : compte repris qui tenait le
   * fonds, placement réservé au fonds. Optionnelles et non indexées : aucun changement de version de la base ; absentes
   * des comptes écrits avant elles, lues comme false.
   */
  tenaitFondsTravaux?: boolean
  reserveAuFondsTravaux?: boolean
  /**
   * Solde d'ouverture du compte (décision du 26/11/2026, PR 799, point 2, choix A ; domain/solde-ouverture-compte.ts) :
   * solde à la fin du jour `soldeOuvertureAu` (AAAA-MM-JJ ; réponse du référent métier du 28/11/2026, PR 848, point 2,
   * choix B : solde de fin de journée), en centimes entiers signés (négatif : découvert). Les deux
   * champs vont ensemble ; absents ou à null : aucun solde d'ouverture (le compte part de zéro). Optionnels et non
   * indexés : aucun changement de version de la base. Aucune écriture au journal de banque : les calculs du sous-compte
   * 512 le lisent (db/sous-comptes-banque.ts).
   */
  soldeOuvertureCentimes?: number | null
  soldeOuvertureAu?: string | null
}

// ─── Tables déclarées mais jamais alimentées (seuls les champs indexés sont connus) ────────

export interface Societe extends EntiteEnregistree {
  cabinetId: string
}

export interface Utilisateur extends EntiteEnregistree {
  roleId: string
  email: string
  /** Réglage de son suivi « à faire » (Gestéam, tranche 38) ; absent = réglage par défaut. */
  reglageSuivi?: import('@/lib/administrateur-judiciaire/domain/suivi-a-faire').ReglageSuivi
}

export type Role = EntiteEnregistree

/** Immeuble ; volet juridique de la fiche Gestéam (tranche 28) en champs non indexés, optionnels. */
export interface Immeuble extends EntiteEnregistree {
  coproprieteId: string
  referencesJuridiques?: import('@/lib/administrateur-judiciaire/domain/immeuble-juridique').ReferencesJuridiques
  diagnostics?: import('@/lib/administrateur-judiciaire/domain/immeuble-juridique').Diagnostic[]
}

export interface Batiment extends EntiteEnregistree {
  immeubleId: string
}

export interface Cage extends EntiteEnregistree {
  batimentId: string
}

export interface Occupant extends EntiteEnregistree {
  lotId: string
}

export interface Assurance extends EntiteEnregistree {
  coproprieteId: string
}

export interface Compte extends EntiteEnregistree {
  coproprieteId: string
  numero: string
}

/** Exercice du syndicat (D1) ; champs de la fiche Gestéam optionnels, non indexés : voir domain/exercices-budgets. */
export interface Exercice
  extends EntiteEnregistree,
    Partial<Omit<import('@/lib/administrateur-judiciaire/domain/exercices-budgets').Exercice, 'coproprieteId'>> {
  coproprieteId: string
  annee: number
}

export interface Facture extends EntiteEnregistree {
  prestataireId: string
  coproprieteId: string
}

export interface Reglement extends EntiteEnregistree {
  factureId: string
  appelDeFondsId: string
}

/** Budget d'un exercice du syndicat (D1) ; lignes (clé, compte, rubrique) → prévu, non indexées. */
export interface Budget extends EntiteEnregistree {
  coproprieteId: string
  exerciceId: string
  lignes?: import('@/lib/administrateur-judiciaire/domain/exercices-budgets').LigneBudget[]
}

export interface AppelDeFonds extends EntiteEnregistree {
  coproprieteId: string
}

export interface FondsTravaux extends EntiteEnregistree {
  coproprieteId: string
}

/**
 * Arrêté de rapprochement d'un compte bancaire du syndicat ; champs non indexés : voir domain/rapprochement-bancaire.
 * Statut « Abandonné » en plus de ceux du domaine (décision du 26/11/2026, PR 799, rb-01 A) : l'arrêté abandonné reste
 * en base, lu à part (db/rapprochements.ts). Type seul : ni table, ni index, ni version de la base ne changent.
 */
export interface Rapprochement
  extends EntiteEnregistree,
    Partial<Omit<import('@/lib/administrateur-judiciaire/domain/rapprochement-bancaire').ArreteRapprochement, 'id' | 'banqueId' | 'statut'>> {
  bancaireId: string
  statut?:
    | import('@/lib/administrateur-judiciaire/domain/rapprochement-bancaire').StatutArrete
    | typeof import('@/lib/administrateur-judiciaire/domain/rapprochement-bancaire').STATUT_ARRETE_ABANDONNE
}

/**
 * Assemblée générale. Deux axes distincts (Règle 5, ne pas fusionner) relevés dans Gestéam 5.4.22 :
 * - `nature` : Annuelle · Spéciale · Judiciaire (NATURE_ASSEMBLEE) ;
 * - `statut` : Projet → Convoquée → PV signé → Notifiée (STATUT_ASSEMBLEE), cycle légal.
 * Le statut ne se modifie QUE par changerStatutAg (db/statut-assemblee.ts), qui l'historise dans
 * `changementsStatut` avec sa date d'effet ; le repository refuse toute autre écriture du statut.
 */
export interface Ag extends EntiteEnregistree {
  coproprieteId: string
  date: Date
  nature: NatureAssemblee
  statut: StatutAssemblee
}

/**
 * Modèle de courrier (T30) : porte la famille et la FORME D'ENVOI (dont « AR »). Libellés relevés dans Gestéam
 * (tranche 22) ; aucun modèle n'est amorcé en base.
 */
export interface ModeleCourrier extends EntiteEnregistree {
  famille: FamilleModeleCourrier
  libelle: string
  contexte: string | null
  formeEnvoi: FormeEnvoiCourrier
}

/**
 * Courrier (T30) : l'envoi comme objet suivi, support de la PREUVE de notification. Entité autonome — Courrier ≠
 * Document (Règle 5) : un document peut avoir un courrier d'origine et un courrier de suite, sans fusion.
 * `formeEnvoi` est FIGÉE à la création (copie de celle du modèle) : modifier le modèle ne réécrit pas l'histoire.
 * Dates AAAA-MM-JJ. Rattachements facultatifs (identifiants libres, en attendant D1 / D2).
 */
export interface Courrier extends EntiteEnregistree {
  modeleId: string
  formeEnvoi: FormeEnvoiCourrier
  statut: StatutCourrier
  objet: string
  coproprieteId: string | null
  mandatId: string | null
  personneId: string | null
  entrepriseId: string | null
  dateDepot: string | null
  /**
   * Mode de notification (décision J50 du 11/11/2026) : lrar, lre, prestataire_qualifie ; liste propre à VitFix
   * (domain/courriers.ts), pas une forme d'envoi Gestéam. Fixé à la création, puis figé : le dépôt refuse de le changer
   * (décision du 30/11/2026, questions produit, F12). Non indexé, absent sur les courriers écrits avant J50 : lu comme
   * null (la forme « AR » vaut alors LRAR).
   */
  modeNotification?: ModeNotification | null
  /**
   * Date de la PREMIÈRE présentation du pli par La Poste (décision J1 du 08/10/2026) : c'est elle qui fait courir le
   * délai de l'art. 42 al. 2, que le pli ait été retiré ou non. Ni la date de dépôt, ni celle du retrait.
   */
  datePremierePresentation: string | null
  /**
   * Date de transmission de l'avis électronique par le prestataire (décision J50 du 11/11/2026 ; D. 1967 art. 64,
   * dernier al.) : elle fait courir le délai d'une notification électronique, téléchargée ou non. Non indexée, absente
   * avant J50 : lue comme null.
   */
  dateAvisElectronique?: string | null
  /**
   * Pièce justificative de la date de l'avis électronique (décision du 30/11/2026, questions produit, F12) : justificatif
   * de transmission du prestataire qualifié (D. 1967 art. 64-5) ou, pour une LRE, preuve de l'information du destinataire
   * (CPCE art. R. 53-3, I). Identifiant du document, obligatoire avec la date, écrit par enregistrerAvisElectronique
   * (db/courriers.ts). Non indexé, absent avant F12 : lu comme null.
   */
  pieceAvisElectroniqueId?: string | null
  /**
   * Motif de la dernière correction de la date de l'avis vers une date plus tardive (controlerAvisElectronique), gardé
   * avec la date qu'il justifie : remis à null quand la date change ensuite sans correction avertie (les valeurs
   * remplacées restent dans le journal d'activité). Non indexé, absent sans correction : lu comme null.
   */
  motifCorrectionAvisElectronique?: string | null
  /** Date de signature de l'avis de réception (retrait du pli) : information de suivi, sans effet sur les délais. */
  dateAccuseReception: string | null
  referenceDiffusion: string | null
}

/** Entités dont le statut est historisé (seule l'AG à ce stade). */
export type EntiteAStatutHistorise = 'ag'

/**
 * Changement de statut historisé (décision du 08/10/2026 : historiser, pas seulement stocker le statut courant).
 * `dateEffet` (AAAA-MM-JJ) est la date de l'ACTE ; `createdAt` celle de la SAISIE : elles diffèrent en pratique, et
 * le moteur de délais lit `dateEffet`. `courrierId` reliera le changement au courrier AR qui le prouve (T30) : null
 * tant que l'entité Courrier n'existe pas.
 */
export interface ChangementStatut extends EntiteEnregistree {
  entiteType: EntiteAStatutHistorise
  entiteId: string
  statutAncien: string | null
  statutNouveau: string
  dateEffet: string
  courrierId: string | null
  /**
   * Saut d'étape en avant (décision J2 du 08/10/2026) : permis, mais marqué hors séquence avec un motif obligatoire.
   * Absent sur les lignes écrites avant J2 : lu comme `false` / `null`.
   */
  horsSequence?: boolean
  motif?: string | null
  /**
   * Ligne de correction (décision du 30/11/2026, questions produit, F18) : identifiant de la ligne dont elle corrige la
   * date d'effet (la ligne « PV signé », ou sa dernière correction). La ligne d'origine n'est jamais modifiée ni effacée ;
   * `dateEffet` porte la date corrigée, `motif` le motif obligatoire, `createdBy` et `createdAt` l'auteur et la date.
   * Écrite par corrigerDateEffetStatutAg (db/statut-assemblee.ts). Non indexé, absent sur les lignes de statut.
   */
  corrigeLigneId?: string | null
  /** Ligne de correction (F18) : date d'effet que la correction remplace, gardée pour la trace. Non indexé. */
  dateEffetRemplacee?: string | null
}

export interface Resolution extends EntiteEnregistree {
  agId: string
}

export interface Procuration extends EntiteEnregistree {
  agId: string
  coproprietaireId: string
}

export interface Presence extends EntiteEnregistree {
  agId: string
  coproprietaireId: string
}

export interface Travaux extends EntiteEnregistree {
  coproprieteId: string
}

// ─── D1 et D2 (version 3) : identités, positions, comptes, clés, échéances, pièces de traitement ─────────────────────
// Objets du domaine rangés tels quels, avec les champs de suivi ; dates métier en AAAA-MM-JJ, montants en centimes.
// D1 : propriétaire = le syndicat (coproprieteId), auteur d'une opération = le mandat (mandatId, sur la pièce).

/**
 * Identité (D2) : la personne physique ou morale, saisie une fois pour tout le cabinet (aucun syndicat propriétaire).
 * La case « professionnel » et ses états datés (J78) ne s'écrivent que par enregistrerQualiteProfessionnelle
 * (db/identites.ts) ; repoIdentites les refuse.
 */
export interface IdentiteEnregistree
  extends EntiteEnregistree,
    Omit<import('@/lib/administrateur-judiciaire/domain/identites-positions').Identite, 'id'> {
  /** J78 : états datés de la case, dans l'ordre des saisies (non indexé) ; absent : jamais saisie. */
  historiqueProfessionnel?: import('@/lib/administrateur-judiciaire/domain/qualite-professionnelle').EtatQualiteProfessionnelle[]
}

/** Position (D2) : rôle d'une identité sur un lot ; le syndicat se lit par le lot (Lot.coproprieteId), sans copie. */
export interface PositionEnregistree
  extends EntiteEnregistree,
    Omit<import('@/lib/administrateur-judiciaire/domain/identites-positions').Position, 'id'> {
  /** Position née de la migration d'une ancienne fiche : origine de sa date d'entrée, à vérifier. Absente sinon. */
  reprise?: import('@/lib/administrateur-judiciaire/domain/migration-d2').ReprisePosition | null
  /**
   * Position née d'un rattachement à l'écran « Lots & copropriétaires » (décision du 22/12/2026, point 1043 · Q26) :
   * seule une position marquée s'annule à l'écran (annulation-rattachement.ts). Facultative et non indexée : aucun
   * changement de version de la base ; absente ou null : non annulable.
   */
  rattachement?: import('@/lib/administrateur-judiciaire/domain/annulation-rattachement').MarqueRattachement | null
}

/** Compte copropriétaire (D2) : le débiteur du syndicat, compte 450 à numéro de série (une série par syndicat). */
export interface CompteCoproprietaireEnregistre
  extends EntiteEnregistree,
    Omit<import('@/lib/administrateur-judiciaire/domain/identites-positions').CompteCoproprietaire, 'id'> {
  /** Compte né de la migration : solde et statut de l'ancienne fiche relevés ce jour-là, sans écriture. Absent sinon. */
  reprise?: import('@/lib/administrateur-judiciaire/domain/migration-d2').RepriseSoldeCompte | null
  /**
   * Règlement du compte (mode, mandat SEPA : avis-appel.ts), lu par l'écran « Appels de fonds » pour l'avis et le lot de
   * prélèvements. Saisie à brancher (mandats SEPA : plan des écrans, § 5.6). Non indexé : aucun changement de version ;
   * absent ou null : mode de règlement à renseigner.
   */
  reglement?: ReglementCompteEnregistre | null
}

/** Règlement enregistré sur le compte copropriétaire : ReglementCompte du domaine, sans l'identifiant du compte. */
export type ReglementCompteEnregistre = Omit<import('@/lib/administrateur-judiciaire/domain/avis-appel').ReglementCompte, 'compteId'>

/**
 * Clé de répartition du syndicat (un code par syndicat). Décision du 18/12/2026 : `baseDeclaree`, la base de la clé telle
 * que l'état de répartition des charges la donne, saisie à l'écran « Lots & copropriétaires » et comparée au total des
 * lots (écart signalé, non bloquant). Facultative et non indexée : aucun changement de version de la base ; absente ou
 * null : non saisie.
 */
export type CleRepartitionEnregistree = EntiteEnregistree &
  import('@/lib/administrateur-judiciaire/domain/repartition-appels').CleRepartition & { baseDeclaree?: number | null }

/**
 * Échéance d'appel suivie (echeancier-appels.ts). Son identifiant n'est unique qu'au sein du syndicat (D1 ; ex.
 * « B-2026-001-1 » pour tout syndicat qui a un exercice « 2026 » et une clé « 001 ») : la table la range sous la clé
 * [coproprieteId+id], sans repository générique (db/echeances-appel.ts).
 */
export type EcheanceAppelEnregistree = ChampsSuivi & import('@/lib/administrateur-judiciaire/domain/echeancier-appels').EcheanceAppelSuivie

/** Pièce du journal des traitements (D1) : syndicat propriétaire, mandat auteur, numéro de la séquence du cabinet. */
export type PieceTraitementEnregistree = EntiteEnregistree & import('@/lib/administrateur-judiciaire/domain/journal-traitements').PieceTraitement

// ─── Encaissements des copropriétaires (version 4) ────────────────────────────────────────────────────────────────

/**
 * Encaissement d'un copropriétaire (encaissements-pieces.EncaissementEnregistre : pièce, journal de banque, statut,
 * traitement, annulation), rangé tel quel avec son syndicat (D1) et son imputation sur les postes de son compte D2
 * (postes-comptes.ImputationEcrite). Écrit par db/encaissements.ts seulement, avec sa pièce du journal des traitements ;
 * jamais supprimé : il s'annule par une écriture contraire (F110). Sans repository générique.
 */
export type EncaissementCoproprietaireEnregistre = ChampsSuivi & import('@/lib/administrateur-judiciaire/domain/postes-comptes').EncaissementImpute

// ─── Relevés importés (version 5) ─────────────────────────────────────────────────────────────────────────────────

/**
 * Relevé CFONB 120 ou camt.053 importé sur un compte bancaire (domain/import/releves-importes.ts : empreinte, solde de
 * clôture, compte bancaire, syndicat, date d'import), gardé pour être reconnu à l'import suivant et pour proposer le
 * solde banque d'un arrêté. Écrit par db/releves-importes.ts seulement, dans la transaction des lignes du relevé ; jamais
 * supprimé. Seule modification : son annulation (décision du 28/11/2026, point #858 · 9 A, db/annulation-releve.ts), qui
 * pose `annulation` sur le relevé dans la transaction des écritures contraires. Son repository générique reste privé
 * à db/releves-importes.ts, qui n'en sort que la création à l'import et marquerReleveAnnule : aucune autre modification,
 * aucune suppression.
 */
export type ReleveImporteEnregistre = ChampsSuivi & import('@/lib/administrateur-judiciaire/domain/import/releves-importes').ReleveImporte

/**
 * Import CSV gardé dans la même table (décision du 02/12/2026 du référent métier, point #913 · 5, choix A ;
 * domain/import/releves-importes.ts) : compte bancaire, syndicat, nom du fichier, jour de l'import, période et nombre de
 * ses lignes, sans empreinte ni solde. Mêmes règles d'écriture qu'un relevé gardé : écrit dans la transaction de ses
 * lignes, jamais supprimé, seule modification son annulation. Champs non indexés (`format`, `nomFichier`) : la table et
 * ses index ne changent pas, aucune version de la base.
 */
export type ImportCsvEnregistre = ChampsSuivi & import('@/lib/administrateur-judiciaire/domain/import/releves-importes').ImportCsvGarde

/** Ligne de la table « relevesImportes » : un relevé structuré gardé, ou un import CSV gardé (champ `format`). */
export type ImportGardeEnregistre = ReleveImporteEnregistre | ImportCsvEnregistre

// ─── Demandes (version 6) ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Demande d'intervention ou de devis (Décision du 30/11/2026, questions produit, F74) : l'objet du domaine
 * (demandes.Demande : un seul objet, où la Nature distingue les devis et les interventions), rangé tel quel avec les
 * champs de suivi. Remplace les tables « devis » et « interventions » de la version 1, jamais alimentées.
 */
export type DemandeEnregistree = EntiteEnregistree & import('@/lib/administrateur-judiciaire/domain/demandes').Demande

/** Tables de la version 1 retirées en version 6 (F74) : « devis » et « interventions », vides. */
export const TABLES_RETIREES_V6 = ['devis', 'interventions'] as const

/** Auteur des traces écrites au journal d'activité par la montée en version 6. */
export const AUTEUR_MONTEE_V6 = 'montee-version-6'

// ─── Journal d'activité ────────────────────────────────────────────────────────────────────

export type ActionJournal = 'create' | 'update' | 'remove'

/** Entrée du journal d'activité : une par écriture d'un repository, avec l'état avant et après. */
export interface EntreeJournalActivite {
  id: string
  /** Horodatage ISO. */
  quand: string
  entite: string
  entiteId: string
  action: ActionJournal
  qui: string | null
  avant: unknown
  apres: unknown
}

// ─── Base ──────────────────────────────────────────────────────────────────────────────────

export class AdministrateurJudiciaireDb extends Dexie {
  declare cabinets: Table<Cabinet, string>
  declare societes: Table<Societe, string>
  declare utilisateurs: Table<Utilisateur, string>
  declare roles: Table<Role, string>
  declare mandats: Table<Mandat, string>
  declare coproprietes: Table<Copropriete, string>
  declare immeubles: Table<Immeuble, string>
  declare batiments: Table<Batiment, string>
  declare cages: Table<Cage, string>
  declare lots: Table<Lot, string>
  declare coproprietaires: Table<Coproprietaire, string>
  declare occupants: Table<Occupant, string>
  declare prestataires: Table<Prestataire, string>
  declare contrats: Table<Contrat, string>
  declare assurances: Table<Assurance, string>
  declare comptes: Table<Compte, string>
  declare exercices: Table<Exercice, string>
  declare journaux: Table<Journal, string>
  declare ecritures: Table<Ecriture, string>
  declare factures: Table<Facture, string>
  declare reglements: Table<Reglement, string>
  declare budgets: Table<Budget, string>
  declare appelsDeFonds: Table<AppelDeFonds, string>
  declare impayes: Table<Impaye, string>
  declare fondsTravaux: Table<FondsTravaux, string>
  declare banques: Table<Banque, string>
  declare rapprochements: Table<Rapprochement, string>
  declare ags: Table<Ag, string>
  declare resolutions: Table<Resolution, string>
  declare procurations: Table<Procuration, string>
  declare presences: Table<Presence, string>
  declare travaux: Table<Travaux, string>
  declare sinistres: Table<Sinistre, string>
  declare documents: Table<DocumentLocal, string>
  declare taches: Table<Tache, string>
  declare echeances: Table<EcheanceSuivi, string>
  declare notifications: Table<NotificationLocale, string>
  declare activityLog: Table<EntreeJournalActivite, string>
  declare changementsStatut: Table<ChangementStatut, string>
  declare planComptable: Table<PlanComptable, string>
  declare modelesCourrier: Table<ModeleCourrier, string>
  declare courriers: Table<Courrier, string>
  declare identites: Table<IdentiteEnregistree, string>
  declare positions: Table<PositionEnregistree, string>
  declare comptesCoproprietaires: Table<CompteCoproprietaireEnregistre, string>
  declare clesRepartition: Table<CleRepartitionEnregistree, string>
  declare echeancesAppel: Table<EcheanceAppelEnregistree, [string, string]>
  declare traitements: Table<PieceTraitementEnregistree, string>
  declare encaissements: Table<EncaissementCoproprietaireEnregistre, string>
  declare relevesImportes: Table<ImportGardeEnregistre, string>
  declare demandes: Table<DemandeEnregistree, string>

  constructor(nom: string) {
    super(nom)
    this.version(1).stores({
      cabinets: 'id',
      societes: 'id, cabinetId',
      utilisateurs: 'id, roleId, email',
      roles: 'id',
      mandats: 'id, coproprieteId',
      coproprietes: 'id, code',
      immeubles: 'id, coproprieteId',
      batiments: 'id, immeubleId',
      cages: 'id, batimentId',
      lots: 'id, coproprieteId',
      coproprietaires: 'id, lotId',
      occupants: 'id, lotId',
      prestataires: 'id, nom',
      contrats: 'id, prestataireId, coproprieteId',
      assurances: 'id, coproprieteId',
      comptes: 'id, coproprieteId, numero',
      exercices: 'id, coproprieteId, annee',
      journaux: 'id, coproprieteId',
      ecritures: 'id, journalId, date',
      factures: 'id, prestataireId, coproprieteId',
      reglements: 'id, factureId, appelDeFondsId',
      budgets: 'id, coproprieteId, exerciceId',
      appelsDeFonds: 'id, coproprieteId',
      impayes: 'id, coproprietaireId',
      fondsTravaux: 'id, coproprieteId',
      banques: 'id, coproprieteId',
      rapprochements: 'id, bancaireId',
      ags: 'id, coproprieteId, date',
      resolutions: 'id, agId',
      procurations: 'id, agId, coproprietaireId',
      presences: 'id, agId, coproprietaireId',
      travaux: 'id, coproprieteId',
      devis: 'id, travauxId, prestataireId',
      interventions: 'id, coproprieteId, prestataireId',
      sinistres: 'id, coproprieteId',
      documents: 'id, entiteType, entiteId',
      taches: 'id, assigneId, due',
      echeances: 'id, coproprieteId, date',
      notifications: 'id, coproprieteId, date',
      activityLog: 'id, entite, entiteId, quand',
    })
    // Version 2 (intégration Gestéam, T12) : AJOUTE la table d'historique des statuts. Le bloc version(1) ci-dessus
    // n'est jamais modifié ; Dexie conserve les tables et les données existantes lors de la montée de version.
    // T20 : plan comptable (nomenclature qui génère les comptes ; ≠ `comptes`, les instances). Sans clé étrangère vers
    // la copropriété : praticable avant la décision D1.
    this.version(2).stores({
      changementsStatut: 'id, entiteType, entiteId, statutNouveau, dateEffet, courrierId, [entiteType+entiteId]',
      planComptable: 'id, code, source, nature, typeSru, horsService, [source+code]',
      // T30 : courrier, support de la preuve de notification, et son modèle (≠ documents).
      modelesCourrier: 'id, famille, libelle, contexte, formeEnvoi',
      courriers:
        'id, coproprieteId, mandatId, personneId, entrepriseId, modeleId, statut, formeEnvoi, dateDepot, dateAccuseReception, referenceDiffusion',
    })
    // Version 3 (D1, D2 ; plan des écrans, § 5.5) : AJOUTE six tables. Les blocs version(1) et version(2) ci-dessus ne
    // sont jamais modifiés ; aucune fonction upgrade : la montée de version crée des tables vides et ne touche à aucune
    // donnée. Les anciennes fiches `coproprietaires` restent ; leur migration est une fonction à part, relançable.
    // Index : les lectures de l'écran Appels (positions d'un lot ou d'une identité, lignes d'un syndicat, pièces d'un
    // mandat pour la reddition des comptes) ; uniques : une série et un code de clé par syndicat, un numéro de pièce par
    // cabinet. Échéances : clé composée, leur identifiant n'étant unique qu'au sein du syndicat (D1).
    this.version(3).stores({
      identites: 'id',
      positions: 'id, lotId, identiteId',
      comptesCoproprietaires: 'id, coproprieteId, &[coproprieteId+serie]',
      clesRepartition: 'id, coproprieteId, &[coproprieteId+code]',
      echeancesAppel: '[coproprieteId+id], coproprieteId',
      traitements: 'id, coproprieteId, mandatId, &numero',
    })
    // Version 4 (imputation des encaissements aux comptes D2) : AJOUTE une table, les encaissements des copropriétaires
    // (pièce, journal de banque, statut, imputation sur les postes du compte : db/encaissements.ts). Les blocs
    // version(1) à version(3) ci-dessus ne sont jamais modifiés ; aucune fonction upgrade : la montée de version crée
    // une table vide et ne touche à aucune donnée. Les postes des comptes n'ont pas de table : ils se relisent des
    // échéances appelées et de ces encaissements. Index : la lecture des encaissements d'un syndicat (D1).
    this.version(4).stores({
      encaissements: 'id, coproprieteId',
    })
    // Version 5 (décision du 26/11/2026 du référent métier, PR 799, point 10 B) : AJOUTE une table, les relevés importés
    // (empreinte et solde de clôture de chaque relevé CFONB 120 ou camt.053 importé : db/releves-importes.ts). Les blocs
    // version(1) à version(4) ci-dessus ne sont jamais modifiés ; aucune fonction upgrade : la montée de version crée une
    // table vide et ne touche à aucune donnée. Les relevés importés avant cette version n'ont pas d'empreinte, et aucune
    // n'est reconstituée : leurs lignes restent telles quelles, sans origine (l'écran le dit à l'analyse d'un relevé).
    // Les informations du mouvement gardées sur chaque ligne (Ecriture.releve) ne sont pas indexées : la table
    // « ecritures » ne change pas. Index : la lecture des relevés d'un syndicat (D1, écran « Banque et recouvrement ») et
    // celle des relevés d'un compte bancaire (contrôle à l'écriture : un relevé déjà gardé sur le compte est refusé).
    this.version(5).stores({
      relevesImportes: 'id, coproprieteId, banqueId',
    })
    // Version 6 (Décision du 30/11/2026, questions produit, F74) : AJOUTE la table « demandes » (un seul objet du domaine,
    // demandes.ts : la Nature distingue les devis et les interventions) et RETIRE, dans la même version, les tables
    // « devis » et « interventions » de la version 1, jamais alimentées (aucun écran ni les données de démonstration ne
    // les remplissaient). Les blocs version(1) à version(5) ci-dessus ne sont jamais modifiés. Les deux tables étant
    // vides, il n'y a rien à migrer : la montée ne touche à aucune autre donnée. Par prudence, la fonction upgrade recopie
    // au journal d'activité toute ligne qu'elle y trouverait (tracerLignesRetirees), avant le retrait : rien n'est supprimé
    // en silence ; tables vides, elle n'écrit rien. Index : les demandes d'un syndicat (D1), d'un mandat et d'une
    // entreprise (relances par entreprise : relance-demandes.ts).
    this.version(6)
      .stores({
        demandes: 'id, coproprieteId, mandatId, prestataireId',
        devis: null,
        interventions: null,
      })
      .upgrade((transaction) => tracerLignesRetirees(transaction, TABLES_RETIREES_V6))
  }
}

/**
 * Montée en version 6 (F74) : avant le retrait d'une table, recopie chacune de ses lignes au journal d'activité (action
 * « remove », état d'avant complet, auteur AUTEUR_MONTEE_V6). Les tables retirées sont encore lisibles dans la
 * transaction de montée ; vides, comme attendu, rien n'est écrit.
 */
async function tracerLignesRetirees(transaction: Transaction, tables: readonly string[]): Promise<void> {
  const quand = new Date().toISOString()
  for (const entite of tables) {
    const lignes: { id?: unknown }[] = await transaction.table(entite).toArray()
    if (lignes.length === 0) continue
    await transaction.table<EntreeJournalActivite, string>('activityLog').bulkAdd(
      lignes.map((ligne): EntreeJournalActivite => {
        const entiteId = String(ligne.id)
        return { id: `${AUTEUR_MONTEE_V6}:${entite}:${entiteId}`, quand, entite, entiteId, action: 'remove', qui: AUTEUR_MONTEE_V6, avant: ligne, apres: null }
      }),
    )
  }
}

/**
 * Instance unique, créée au chargement du module comme dans la maquette : Dexie n'ouvre IndexedDB qu'au premier
 * accès à une table, la construction ne touche donc pas au navigateur (import serveur ou test sans IndexedDB possible).
 */
export const ajDb = new AdministrateurJudiciaireDb(nomBaseActive())
