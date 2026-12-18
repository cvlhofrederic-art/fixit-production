import type { AlerteMandataireAdHoc, CadreAlerte291A } from '@/lib/administrateur-judiciaire/domain/alerte-mandataire-ad-hoc'
import {
  controlesAssurancesPno,
  REGLAGES_PNO_CABINET_PAR_DEFAUT,
  type LotAssurancePno,
  type MotifControlePno,
  type ReglagesPnoCabinet,
} from '@/lib/administrateur-judiciaire/domain/assurance-pno-lots'
import {
  CONSIGNE_ECHEANCIER_IMPAYE,
  echeanceImpayeeASignaler,
  etapeRecouvrementContentieux,
  relancesGeleesParSurendettement,
  type DossierContentieux,
} from '@/lib/administrateur-judiciaire/domain/contentieux'
import { dateLimiteResiliation, factureEnRetard, type FacturationContrat } from '@/lib/administrateur-judiciaire/domain/contrats-facturation'
import {
  ajouterJours,
  ajouterMois,
  dateIsoVersFr,
  dateVersIso,
  ecartJours,
  estDateIsoValide,
  jourSemaine,
} from '@/lib/administrateur-judiciaire/domain/dates'
import type { SuiviEcheancier } from '@/lib/administrateur-judiciaire/domain/decompte-contentieux'
import type { EcheanceCalculee } from '@/lib/administrateur-judiciaire/domain/delais-legaux'
import type { TypeDemande } from '@/lib/administrateur-judiciaire/domain/demandes'
import { estEcheanceAccomplieOuRevolue } from '@/lib/administrateur-judiciaire/domain/echeances-affichage'
import { relancesOsDues } from '@/lib/administrateur-judiciaire/domain/envoi-ordre-service'
import {
  echeancesEquipement,
  type FicheEquipement,
  type TypeEcheanceEquipement,
} from '@/lib/administrateur-judiciaire/domain/equipements'
import { etatEtape, type Etape } from '@/lib/administrateur-judiciaire/domain/etapes'
import {
  JOURS_SUIVI_ETAPE_AUTOMATIQUE,
  relanceEtapeAutomatique,
  verifierJoursSuiviEtape,
  type EtapeDossier,
  type OrigineEtape,
} from '@/lib/administrateur-judiciaire/domain/etapes-dossier'
import type { Exercice } from '@/lib/administrateur-judiciaire/domain/exercices-budgets'
import { echeanceReglement } from '@/lib/administrateur-judiciaire/domain/facture-ventilee'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { echeancesDiagnostics, type Diagnostic } from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'
import {
  alertesChargeEntreprises,
  demandesUniques,
  libelleChargeEntreprise,
  libelleRelanceDemande,
  relancesDemandesDues,
  type DemandeSuivie,
  type EntrepriseRelance,
} from '@/lib/administrateur-judiciaire/domain/relance-demandes'
import {
  DELAIS_ASSURANCE_SINISTRE,
  etapeSuiviSinistre,
  phaseApresDeclaration,
  reperesDelaisSinistre,
  statutSinistre,
  type FicheSinistre,
  type ReperesDelaisSinistre,
} from '@/lib/administrateur-judiciaire/domain/sinistres'
import {
  bilanStatutsMandats,
  demandesDesMandatsSuivis,
  mandatHorsSuivi,
  mentionArchivesExclus,
  type PorteeStatuts,
  type StatutDeMandat,
} from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import {
  echeancesTravaux,
  etatPartFondsTravaux,
  refusAppelOuOrdreDeServiceOperation,
  type OperationTravaux,
} from '@/lib/administrateur-judiciaire/domain/travaux-operations'
import { echeancesLiberationGarantie, type SuiviRetenueMarche } from '@/lib/administrateur-judiciaire/domain/travaux-retenue-garantie'
import { verificationVigilanceDue, type MarcheEnExecution } from '@/lib/administrateur-judiciaire/domain/vigilance-entreprises'
import type { StatutAssemblee, StatutContrat, TypeContrat } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Suivi « à faire » transversal (cartographie Gestéam, tranche 38 : Gestion → Suivi). Fonctions pures, dates AAAA-MM-JJ,
 * sans écran. Chaque module fournit ses éléments datés par un adaptateur `depuis…`, qui reprend la règle du module sans la
 * recalculer ; le collaborateur règle ce qu'il suit ; le résultat se range par jour de la semaine.
 *
 * Gestéam — onglet Réglage : un bloc par famille (Dem. interv. et Demandes devis, réunis ici en famille « demandes »,
 * Courriers, Documents, Mémos, Étapes, Évènements, Agenda, Tickets appel, Sinistres, Équipements, Travaux, Assemblées,
 * Contrats, Contentieux, Baux…), un bouton « de mon portefeuille », des critères à cocher, chacun avec un horizon
 * (« Maintenant » ou un nombre et une unité) ; Copier /
 * Coller d'un collaborateur à l'autre. Onglet Suivi : colonnes Avant · lundi … vendredi. Suivi des éléments en cours :
 * dossiers ouverts par collaborateur (responsable, comptable ou assistant du mandat, ou responsable de la fiche), en quatre
 * tranches d'ancienneté selon la périodicité (sur 30 jours, mensuelle, trimestre, année), sous-total par cabinet, total.
 *
 * 🔵 Déduits : le portefeuille réunit les trois rôles du mandat ; un élément désigné à un collaborateur le suit hors de son
 * portefeuille ; un élément du week-end revient au vendredi qui précède (mieux vaut le traiter avant) ; les tranches des
 * périodicités autres que mensuelle (seule la mensuelle a été observée) ; un âge de trois périodes exactement tombe dans
 * la dernière tranche ; unités d'horizon jours / semaines / mois (listes non ouvertes dans Gestéam).
 * 🔴 Signalés `aConfirmer` : échéances légales dont la certitude n'est pas TEXTE ; déclaration d'un sinistre de type
 * « Vandalisme » ou « Bris de glace » (un vol a pu y être rangé) ; déclaration d'un sinistre « Charges Impayées »,
 * « Loyers Impayés » (assurance crédit possible, L. 111-1 : prescription aussi) ou « Catastrophes naturelles » (délai
 * propre) tant que la date de publication de l'arrêté n'est pas saisie, avec sa raison (sinistres.REGIMES_A_CONFIRMER) ;
 * les dommages-ouvrage n'y sont plus : règle propre, sans marque (J67, R52). Les 21 jours francs de convocation
 * (décompte de votes-ag.ts) sont confirmés (J5).
 * Sinistres (J67, R49) : déclaration « au plus tard », prescription « au plus tôt », échéances du suivi sans marque
 * (sinistres.reperesDelaisSinistre, C. assur. art. L. 113-2, 4°, L. 114-1 et L. 114-2) ; le contrat peut allonger le
 * délai de déclaration, jamais modifier la durée de la prescription (L. 114-3). Catastrophe naturelle (décision du
 * 30/11/2026, partie C, F54) : la date de publication de l'arrêté, champ facultatif de la fiche, donne l'échéance
 * « publication + 30 jours » (C. assur. art. L. 125-2 et D. 125-6), sans marque ; vide, l'élément « à déclarer » reste
 * daté de la connaissance + cinq jours ouvrés, « à confirmer », libellé « catastrophe naturelle : déclarer dès la
 * connaissance (D. 125-6) ; date de l'arrêté à saisir ».
 * 🔵 Contentieux (réglage Gestéam : « Commandement depuis n », « Non réglés depuis n », « Soldés ») : les n jours sont des
 * réglages de GESTION du cabinet (DELAIS_SUIVI_CONTENTIEUX, modifiables), jamais des délais légaux ; les délais des voies
 * d'exécution relèvent du moteur de délais. Relances « non réglé » et « soldé, à clore » et échéancier impayé : dossiers
 * de recouvrement seulement (contentieux.etapeRecouvrementContentieux). Exercices : en rouge dans Gestéam (tranche 43 § 9),
 * l'exercice passé qui n'est pas « Réparti » ; l'exclusion de « Non géré » (exercice hors mission) est 🔵 déduite.
 * Alerte de l'art. 29-1 A (alerte-mandataire-ad-hoc.ts) : famille Exercices ; par syndicat, un élément (critères à traiter,
 * ou repère du délai sans vote qui court) et, dans le cadre de l'obligation du syndic, la copie de la requête à adresser
 * (D. 1967 art. 61-5) ; selon le cadre de l'alerte (J67, R30), l'élément de l'administrateur de l'art. 29-1 est un constat
 * à porter au prochain compte rendu au juge, celui de l'administrateur de l'art. 47 un signalement au juge, requête
 * possible ; sous administrateur provisoire (art. 29-1 ou D. 1967 art. 47 ; J67, R30 : lecture déduite des textes, à
 * confirmer) : signalée `aConfirmer` ; le syndic désigné par le président du tribunal judiciaire (D. 1967 art. 46) ne
 * l'est pas ; les arriérés comptés ne la rendent plus « à confirmer » (J67, R31).
 * 🔵 Étapes (point 48, etapes-dossier.ts) : « à faire le » compte parmi les dates d'une étape à faire ; une étape
 * automatique encore à faire remonte à sa date de relance, N jours après sa création (tranche 43 § 1), avec l'horizon et
 * la règle du week-end comme les autres natures ; N (JOURS_SUIVI_ETAPE_AUTOMATIQUE) est un réglage de GESTION du
 * cabinet, jamais un délai légal ; le critère Gestéam « Relance d'étape » en est rapproché sans certitude. Une étape à
 * faire sans aucune date (ni « à faire le », ni alerte, ni limite ; J76) remonte au suivi, marquée « sans délai », jamais
 * en retard (proposition du 19/11/2026, à valider par Frédéric) ; 🔵 choix de codage, à valider aussi : chaque
 * jour à la date de référence, jamais avant sa création ; une étape automatique sans date n'y remonte que par sa relance
 * (pas de doublon) (modeles-etapes.ts, question n° 6).
 * 🔵 Demandes (point 46, relance-demandes.ts ; Gestéam tranche 38, blocs « Dem. interv. » et « Demandes devis », critère
 * « À relancer » ; tranche 39, réglages de relance de l'entreprise par service) : relance d'une demande de devis ou
 * d'intervention au délai de relance de l'entreprise ; date de relance saisie sur l'OS (relancesOsDues, point 44) ;
 * demandes en cours au-delà du seuil d'alerte ou au maximum de l'entreprise. Délais et seuils : réglages de GESTION,
 * aucun texte de la loi de 1965 ni du décret de 1967 (relevé du 03/11/2026). Critère « En cours » des deux blocs : non
 * codé (🔴 date et demandes visées à préciser par le référent métier).
 * Décision du 20/11/2026 (partie C, F90) : pendant l'exécution d'un marché d'au moins 5 000 € HT, un élément « à faire »
 * tous les six mois depuis la conclusion pour demander l'attestation de vigilance à jour (famille « demandes », nature
 * « vigilance_semestrielle », depuisVigilanceMarches, qui rend vigilance-entreprises.verificationVigilanceDue sans la
 * recalculer ; C. trav. art. L. 8222-1, D. 8222-5 : échéance légale certaine, aConfirmer faux).
 * Sans source dans VitFix à ce jour, donc sans adaptateur : courriers à relancer, mouvement crédit d'un contentieux,
 * mémos, tickets d'appel, agenda.
 * 🔵 Travaux (point 32, travaux-retenue-garantie.ts) : libération de la garantie (retenue ou caution) à l'expiration du
 * délai d'un an depuis la réception (loi n° 71-584, art. 2) ; adaptateur depuisRetenuesGarantie, qui rend
 * echeancesLiberationGarantie sans la recalculer ; échéance au même quantième un an après la réception (J67, R63 ; code
 * gardé) ; aConfirmer gardé, comme R63 le demande.
 * Source disponible, adaptateur à écrire : factures en attente de bon à payer (statuts-facture.ts).
 * 🔵 Statut du mandat (point 55, statut-mandat.ts ; Gestéam tranche 41) : un mandat Prospect ou Archivé sort du
 * portefeuille, du suivi « à faire » (même désigné ou suivi sur tout le cabinet), des demandes en cours d'une entreprise
 * (depuisDemandes) et de la balance âgée ; « En clôture » et « En gestion, en clôture » restent suivis ; une valeur
 * inconnue garde le mandat, l'anomalie se lit par bilanStatutsMandats(affectations) ; un « Prospect » dont l'ordonnance
 * est datée (ordonnanceLe) reste suivi, avec une anomalie (décision du 20/11/2026, partie C, F32). Le statut COURANT
 * s'applique au suivi du jour ; une balance âgée datée du passé compte un mandat archivé après sa date de référence
 * quand la date d'archivage est donnée (archiveLe), et sinon l'écarte avec la mention « mandats archivés depuis :
 * exclus » (décision du 20/11/2026, partie C, F33). Aucun texte ne règle ce statut (relevé du 03/11/2026) : règle de
 * GESTION.
 * 🔵 Lots (point 71, assurance-pno-lots.ts ; Gestéam tranche 43 § 17, statut PNO des lots avec échéance) : famille
 * AJOUTÉE par VitFix — aucun bloc PNO dans le réglage Gestéam du syndic (tranche 38 ; seul le bloc « Baux », en
 * gérance, suit des « Attestations Assurance »). Attestation PNO à renouveler à son échéance, même dépassée ; à obtenir
 * (échéance absente, illisible, ou PNO « Extérieure + sans contrat ») à la date du jour ; « Pas de PNO » ne produit
 * rien. Relance 30 jours avant l'échéance, puis rappel à l'échéance (décision du 20/11/2026, partie C, F57) : l'horizon
 * du cabinet (HORIZONS_CABINET_PAR_DEFAUT, réglable, paramètre de selectionnerAFaire) remplace « Maintenant », horizon
 * par défaut de tout collaborateur ; un horizon choisi par le collaborateur reste prioritaire.
 * L. 1965 art. 9-1 oblige le copropriétaire et le syndicat à s'assurer, sans charger le syndic ni l'administrateur
 * provisoire d'un contrôle (relevé du 04/11/2026) : règle de GESTION, échéances de contrats. PNO : `aConfirmer` reste
 * faux (aucun repère juridique) ; une lecture non confirmée du statut (« Sans échéance », « Extérieure + sans contrat »)
 * est dite dans le libellé. L'équipe de l'immeuble (equipe-immeuble.ts) n'entre pas dans le portefeuille : il reste
 * fondé sur les trois rôles du mandat.
 */

export const FAMILLES_SUIVI = [
  'mandat',
  'assemblees',
  'etapes',
  'taches',
  'demandes',
  'travaux',
  'contrats',
  'factures',
  'sinistres',
  'equipements',
  'diagnostics',
  'lots',
  'contentieux',
  'exercices',
] as const
export type FamilleSuivi = (typeof FAMILLES_SUIVI)[number]

/** Critères de chaque famille (les cases à cocher d'un bloc du réglage Gestéam). */
export const NATURES_SUIVI = {
  mandat: ['echeance_legale'],
  assemblees: ['convocation_a_presenter', 'pv_a_signer'],
  etapes: ['a_faire', 'a_valider', 'automatique_non_realisee'],
  taches: ['tache'],
  demandes: ['devis_a_relancer', 'intervention_a_relancer', 'relance_os', 'plafond_demandes', 'vigilance_semestrielle'],
  travaux: ['fonds_a_appeler', 'liberation_garantie'],
  contrats: ['limite_resiliation', 'a_resilier', 'mise_en_concurrence', 'facture_attendue'],
  factures: ['reglement'],
  sinistres: ['a_declarer', 'prescription', 'indemnite_differee'],
  equipements: ['a_reviser', 'a_remplacer', 'fin_garantie'],
  diagnostics: ['a_renouveler'],
  lots: ['pno_a_renouveler', 'pno_a_obtenir'],
  contentieux: ['suite_commandement', 'echeancier_impaye', 'non_regle', 'a_clore'],
  exercices: ['repartition_en_retard', 'alerte_29_1_a'],
} as const satisfies Record<FamilleSuivi, readonly string[]>
export type NatureSuivi = (typeof NATURES_SUIVI)[FamilleSuivi][number]

export const LIBELLES_FAMILLES_SUIVI: Record<FamilleSuivi, string> = {
  mandat: 'Échéances du mandat',
  assemblees: 'Assemblées',
  etapes: 'Étapes',
  taches: 'Tâches',
  demandes: 'Demandes (devis et interventions)',
  travaux: 'Travaux',
  contrats: 'Contrats',
  factures: 'Factures fournisseurs',
  sinistres: 'Sinistres',
  equipements: 'Équipements',
  diagnostics: 'Diagnostics',
  lots: 'Lots (assurance PNO)',
  contentieux: 'Contentieux',
  exercices: 'Exercices',
}

export const LIBELLES_NATURES_SUIVI: Record<NatureSuivi, string> = {
  echeance_legale: 'Échéance légale',
  convocation_a_presenter: 'Convocation à présenter',
  pv_a_signer: 'PV à signer',
  a_faire: 'À faire',
  a_valider: 'À valider',
  automatique_non_realisee: 'Étape automatique non réalisée',
  tache: 'Tâche',
  devis_a_relancer: 'Demande de devis à relancer',
  intervention_a_relancer: "Demande d'intervention à relancer",
  relance_os: "Relance datée de l'ordre de service",
  plafond_demandes: "Demandes en cours au-delà du seuil de l'entreprise",
  vigilance_semestrielle: 'Attestation de vigilance à jour à demander (marché en cours)',
  fonds_a_appeler: 'Fonds à appeler',
  liberation_garantie: 'Libération de la garantie',
  limite_resiliation: 'Limite de résiliation',
  a_resilier: 'À résilier',
  mise_en_concurrence: 'Mise en concurrence',
  facture_attendue: 'Facture attendue',
  reglement: 'Règlement',
  a_declarer: 'À déclarer',
  prescription: 'Prescription',
  indemnite_differee: 'Indemnité différée',
  suite_commandement: 'Suite au commandement',
  echeancier_impaye: 'Échéancier impayé',
  non_regle: 'Non réglé',
  a_clore: 'Soldé, à clore',
  repartition_en_retard: 'Répartition en retard',
  alerte_29_1_a: 'Alerte art. 29-1 A (mandataire ad hoc)',
  a_reviser: 'À réviser',
  a_remplacer: 'À remplacer',
  fin_garantie: 'Fin de garantie',
  a_renouveler: 'À renouveler',
  pno_a_renouveler: 'Attestation PNO à renouveler',
  pno_a_obtenir: 'Attestation PNO à obtenir',
}

export interface ElementAFaire {
  /** Clé stable « famille:… » : deux éléments de même id n'en font qu'un. */
  id: string
  famille: FamilleSuivi
  nature: NatureSuivi
  libelle: string
  /** Date à laquelle l'élément est dû. */
  date: string
  /** Mandat du portefeuille ; null : élément du cabinet, rattaché à aucun mandat. */
  mandatId: string | null
  /** Fiche d'origine (contrat, sinistre, étape…) ; null quand la source n'a pas d'identifiant. */
  objetId: string | null
  /** Collaborateur désigné (réalisateur ou validateur d'une étape, tâche assignée) : l'élément le suit hors portefeuille. */
  assigneId: string | null
  /** Repère juridique non confirmé (🔴) : à afficher comme tel, jamais comme un délai certain. */
  aConfirmer: boolean
}

// ─── Portefeuille ───────────────────────────────────────────────────────────────────────────

export const ROLES_MANDAT = ['responsable', 'comptable', 'assistant'] as const
export type RoleMandat = (typeof ROLES_MANDAT)[number]

/** Titulaires des trois rôles Gestéam sur un mandat (identifiants de collaborateurs ; null : rôle non pourvu). */
export interface RolesMandat {
  responsableId: string | null
  comptableId: string | null
  assistantId: string | null
}

export interface AffectationMandat extends RolesMandat {
  mandatId: string
  cabinetId: string | null
  /**
   * Valeur libre de `Mandat.statut`, lue par statut-mandat.lireStatutMandat (point 55) : Prospect ou Archivé sortent le
   * mandat du portefeuille, du suivi et de la balance âgée ; absente ou inconnue, le mandat reste suivi.
   */
  statut?: string | null
  /** Date ISO de l'ordonnance qui a désigné le cabinet : un « Prospect » qui la porte reste suivi (statut-mandat.ts, F32). */
  ordonnanceLe?: string | null
  /** Date ISO d'archivage : une balance âgée datée d'avant elle compte encore le mandat (statut-mandat.ts, F33). */
  archiveLe?: string | null
}

const CHAMP_ROLE: Record<RoleMandat, keyof RolesMandat> = {
  responsable: 'responsableId',
  comptable: 'comptableId',
  assistant: 'assistantId',
}

/** Portée du statut (point 55, statut-mandat.ts) : « suivis » sans Prospect ni Archivé, « tous » quel que soit le statut. */
export type { PorteeStatuts }

/**
 * Mandats du collaborateur : ceux où il tient l'un des rôles demandés (les trois par défaut), hors mandats Prospect et
 * Archivé sauf portée « tous ».
 */
export function portefeuille(
  collaborateurId: string,
  affectations: AffectationMandat[],
  roles: readonly RoleMandat[] = ROLES_MANDAT,
  portee: PorteeStatuts = 'suivis',
): Set<string> {
  const horsSuivi = portee === 'tous' ? new Set<string>() : bilanStatutsMandats(affectations).horsSuivi
  return new Set(
    affectations
      .filter((a) => !horsSuivi.has(a.mandatId) && roles.some((role) => a[CHAMP_ROLE[role]] === collaborateurId))
      .map((a) => a.mandatId),
  )
}

// ─── Réglage ────────────────────────────────────────────────────────────────────────────────

export type Horizon = { unite: 'maintenant' } | { nombre: number; unite: 'jours' | 'semaines' | 'mois' }
export type PerimetreSuivi = 'portefeuille' | 'cabinet'

export interface ReglageFamille {
  actif: boolean
  perimetre: PerimetreSuivi
  horizon: Horizon
  /** Natures suivies ; null : toutes celles de la famille. */
  natures: NatureSuivi[] | null
  /** Horizon propre à une nature (Gestéam : un horizon par critère) ; à défaut, celui de la famille. */
  horizonsParNature?: Partial<Record<NatureSuivi, Horizon>>
}

export interface ReglageSuivi {
  collaborateurId: string
  /** Une famille absente n'est pas suivie. */
  familles: Partial<Record<FamilleSuivi, ReglageFamille>>
}

const verifierDate = (date: string, quoi = 'Date de référence'): void => {
  if (!estDateIsoValide(date)) throw new Error(`${quoi} invalide (${date}) : AAAA-MM-JJ attendu.`)
}

/** Toutes les familles suivies, dans le portefeuille du collaborateur, à l'horizon « Maintenant ». */
export function reglageParDefaut(collaborateurId: string): ReglageSuivi {
  const familles: ReglageSuivi['familles'] = {}
  for (const famille of FAMILLES_SUIVI)
    familles[famille] = { actif: true, perimetre: 'portefeuille', horizon: { unite: 'maintenant' }, natures: null }
  return { collaborateurId, familles }
}

/** « Copier / Coller » : le même réglage pour un autre collaborateur, sans objet partagé avec l'original. */
export function copierReglage(reglage: ReglageSuivi, versCollaborateurId: string): ReglageSuivi {
  const familles: ReglageSuivi['familles'] = {}
  for (const famille of FAMILLES_SUIVI) {
    const source = reglage.familles[famille]
    if (!source) continue
    const copie: ReglageFamille = {
      actif: source.actif,
      perimetre: source.perimetre,
      horizon: { ...source.horizon },
      natures: source.natures ? [...source.natures] : null,
    }
    if (source.horizonsParNature) {
      const horizons: Partial<Record<NatureSuivi, Horizon>> = {}
      for (const [nature, horizon] of Object.entries(source.horizonsParNature) as [NatureSuivi, Horizon | undefined][])
        if (horizon) horizons[nature] = { ...horizon }
      copie.horizonsParNature = horizons
    }
    familles[famille] = copie
  }
  return { collaborateurId: versCollaborateurId, familles }
}

/** Dernier jour couvert par l'horizon (le mois est borné à sa fin, comme ajouterMois). */
export function limiteHorizon(aujourdhui: string, horizon: Horizon): string {
  verifierDate(aujourdhui)
  if (horizon.unite === 'maintenant') return aujourdhui
  if (!Number.isInteger(horizon.nombre) || horizon.nombre < 0)
    throw new Error(`Horizon invalide (${horizon.nombre} ${horizon.unite}) : nombre entier positif ou nul attendu.`)
  if (horizon.unite === 'jours') return ajouterJours(aujourdhui, horizon.nombre)
  if (horizon.unite === 'semaines') return ajouterJours(aujourdhui, 7 * horizon.nombre)
  return ajouterMois(aujourdhui, horizon.nombre)
}

const trier = (elements: ElementAFaire[]): ElementAFaire[] =>
  [...elements].sort((a, b) => a.date.localeCompare(b.date) || a.famille.localeCompare(b.famille) || a.id.localeCompare(b.id))

/** Jour où l'élément se traite : un samedi ou un dimanche revient au vendredi qui précède (🔵). */
const jourDeTraitement = (date: string): string => {
  const jour = jourSemaine(date)
  if (jour === 6) return ajouterJours(date, -1)
  if (jour === 0) return ajouterJours(date, -2)
  return date
}

/**
 * L'élément « à résilier » remplace la limite générique d'un contrat marqué : un réglage qui suit la « Limite de
 * résiliation » le suit aussi, avec l'horizon de cette nature s'il n'en a pas un propre.
 */
const natureCochee = (natures: readonly NatureSuivi[], nature: NatureSuivi): boolean =>
  natures.includes(nature) || (nature === 'a_resilier' && natures.includes('limite_resiliation'))

/** Horizon du cabinet, par nature (réglage du cabinet). */
export type HorizonsCabinet = Readonly<Partial<Record<NatureSuivi, Horizon>>>

/**
 * Horizon du cabinet tiré de son réglage PNO (F57 : relanceJoursAvantEcheance, 30 jours par défaut, réglable par le
 * cabinet), à passer à selectionnerAFaire. Lève une erreur si le nombre de jours n'est pas un entier positif ou nul.
 */
export function horizonsCabinetPno({
  relanceJoursAvantEcheance: nombre,
}: Pick<ReglagesPnoCabinet, 'relanceJoursAvantEcheance'>): HorizonsCabinet {
  if (!Number.isInteger(nombre) || nombre < 0)
    throw new Error(`Relance PNO invalide (${nombre} jours avant l'échéance) : nombre entier positif ou nul attendu.`)
  return Object.freeze({ pno_a_renouveler: Object.freeze({ nombre, unite: 'jours' as const }) })
}

/**
 * Décision du 20/11/2026 (partie C, F57) : l'attestation PNO à renouveler remonte 30 jours avant son échéance
 * (assurance-pno-lots.REGLAGES_PNO_CABINET_PAR_DEFAUT, valeur réglable par le cabinet : horizonsCabinetPno). Cet horizon
 * remplace « Maintenant », horizon par défaut de tout collaborateur (reglageParDefaut), quand le collaborateur n'a choisi
 * d'horizon ni pour la nature ni pour sa famille ; un horizon qu'il a choisi, même « Maintenant » pour la nature, reste
 * prioritaire. « Maintenant » sur la famille ne se distingue pas du défaut : pour le garder, le choisir pour la nature.
 */
export const HORIZONS_CABINET_PAR_DEFAUT: HorizonsCabinet = horizonsCabinetPno(REGLAGES_PNO_CABINET_PAR_DEFAUT)

const horizonDeNature = (regle: ReglageFamille, nature: NatureSuivi, horizonsCabinet: HorizonsCabinet): Horizon => {
  const propre = regle.horizonsParNature?.[nature] ?? (nature === 'a_resilier' ? regle.horizonsParNature?.limite_resiliation : undefined)
  if (propre) return propre
  return regle.horizon.unite === 'maintenant' ? (horizonsCabinet[nature] ?? regle.horizon) : regle.horizon
}

/** Tout le cabinet, ou le portefeuille du collaborateur et ce qui lui est désigné. */
const dansPerimetre = (
  element: ElementAFaire,
  regle: ReglageFamille,
  collaborateurId: string,
  mesMandats: ReadonlySet<string>,
): boolean =>
  regle.perimetre === 'cabinet' ||
  element.assigneId === collaborateurId ||
  (element.mandatId !== null && mesMandats.has(element.mandatId))

/**
 * Éléments que le réglage retient au jour donné : famille suivie, nature cochée, à traiter au plus tard à la fin de
 * l'horizon (un élément du week-end compte pour le vendredi), et dans le périmètre (tout le cabinet, ou le portefeuille du
 * collaborateur et ce qui lui est désigné). Tri par date. Un élément d'un mandat Prospect ou Archivé (point 55) n'est
 * jamais retenu, quels que soient le périmètre et la désignation. `horizonsCabinet` : horizon du cabinet par nature, sous
 * celui du collaborateur (F57 ; HORIZONS_CABINET_PAR_DEFAUT par défaut).
 */
export function selectionnerAFaire(
  elements: ElementAFaire[],
  reglage: ReglageSuivi,
  affectations: AffectationMandat[],
  aujourdhui: string,
  horizonsCabinet: HorizonsCabinet = HORIZONS_CABINET_PAR_DEFAUT,
): ElementAFaire[] {
  verifierDate(aujourdhui)
  const { horsSuivi } = bilanStatutsMandats(affectations)
  // Portée « tous » : les éléments hors suivi sont écartés avant le périmètre, le statut n'est lu qu'une fois.
  const mesMandats = portefeuille(reglage.collaborateurId, affectations, ROLES_MANDAT, 'tous')
  const retenus = new Map<string, ElementAFaire>()
  for (const element of elements) {
    verifierDate(element.date, `Date de l'élément ${element.id}`)
    const regle = reglage.familles[element.famille]
    if (!regle?.actif || retenus.has(element.id) || mandatHorsSuivi(element.mandatId, horsSuivi)) continue
    if (regle.natures && !natureCochee(regle.natures, element.nature)) continue
    const limite = limiteHorizon(aujourdhui, horizonDeNature(regle, element.nature, horizonsCabinet))
    if (jourDeTraitement(element.date) > limite) continue
    if (dansPerimetre(element, regle, reglage.collaborateurId, mesMandats)) retenus.set(element.id, element)
  }
  return trier([...retenus.values()])
}

// ─── Semaine ────────────────────────────────────────────────────────────────────────────────

export interface JourSuivi {
  date: string
  elements: ElementAFaire[]
}

export interface PlanSemaine {
  lundi: string
  /** Dû avant le lundi de la semaine affichée. */
  avant: ElementAFaire[]
  /** Du lundi au vendredi ; le samedi et le dimanche reviennent au vendredi. */
  jours: JourSuivi[]
}

/** Semaine qui contient `jourDeLaSemaine` (du lundi au dimanche) ; ce qui tombe après le dimanche n'y figure pas. */
export function planSemaine(elements: ElementAFaire[], jourDeLaSemaine: string): PlanSemaine {
  verifierDate(jourDeLaSemaine, 'Date de la semaine')
  const lundi = ajouterJours(jourDeLaSemaine, -((jourSemaine(jourDeLaSemaine) + 6) % 7))
  const dimanche = ajouterJours(lundi, 6)
  const jours: JourSuivi[] = [0, 1, 2, 3, 4].map((i) => ({ date: ajouterJours(lundi, i), elements: [] }))
  const avant: ElementAFaire[] = []
  for (const element of trier(elements)) {
    verifierDate(element.date, `Date de l'élément ${element.id}`)
    if (element.date < lundi) avant.push(element)
    else if (element.date <= dimanche) jours[ecartJours(lundi, jourDeTraitement(element.date))].elements.push(element)
  }
  return { lundi, avant, jours }
}

// ─── Sources ────────────────────────────────────────────────────────────────────────────────

interface ChampsElement {
  libelle: string
  date: string
  mandatId: string | null
  objetId: string | null
  assigneId?: string | null
  aConfirmer?: boolean
}

const elementSuivi = (famille: FamilleSuivi, nature: NatureSuivi, cle: string, champs: ChampsElement): ElementAFaire => ({
  id: `${famille}:${cle}`,
  famille,
  nature,
  libelle: champs.libelle,
  date: champs.date,
  mandatId: champs.mandatId,
  objetId: champs.objetId,
  assigneId: champs.assigneId ?? null,
  aConfirmer: champs.aConfirmer ?? false,
})

/** Échéances du moteur légal (delais-legaux) calculées, datées, ni accomplies ni révolues (echeances-affichage). */
export function depuisEcheancesLegales(items: { mandatId: string; echeance: EcheanceCalculee }[], aujourdhui: string): ElementAFaire[] {
  verifierDate(aujourdhui)
  return items.flatMap(({ mandatId, echeance }) =>
    echeance.statut !== 'CALCULEE' || !echeance.dateRetenue || estEcheanceAccomplieOuRevolue(echeance, aujourdhui)
      ? []
      : [
          elementSuivi('mandat', 'echeance_legale', `${mandatId}:${echeance.regleId}`, {
            libelle: echeance.libelle,
            date: echeance.dateRetenue,
            mandatId,
            objetId: echeance.regleId,
            aConfirmer: echeance.certitude !== 'TEXTE',
          }),
        ],
  )
}

/**
 * 21 jours francs entre la première présentation de la convocation et la réunion, au décompte de controlerConvocation
 * (votes-ag.ts) : présentation 22 jours avant la réunion au plus tard. Décompte confirmé le 30/10/2026 (J5).
 */
const JOURS_PRESENTATION_AVANT_AG = 22

export interface AssembleeSuivie {
  id: string
  mandatId: string
  libelle: string
  date: string
  statut: StatutAssemblee
}

/** En projet : dernier jour pour présenter la convocation ; convoquée (réunion tenue ou à tenir) : PV à signer. */
export function depuisAssemblees(ags: AssembleeSuivie[]): ElementAFaire[] {
  return ags.flatMap((ag) => {
    verifierDate(ag.date, `Date de l'assemblée ${ag.id}`)
    const champs = { libelle: ag.libelle, mandatId: ag.mandatId, objetId: ag.id }
    if (ag.statut === 'Projet')
      return [
        elementSuivi('assemblees', 'convocation_a_presenter', `${ag.id}:convocation_a_presenter`, {
          ...champs,
          date: ajouterJours(ag.date, -JOURS_PRESENTATION_AVANT_AG),
          aConfirmer: false,
        }),
      ]
    if (ag.statut === 'Convoquée') return [elementSuivi('assemblees', 'pv_a_signer', `${ag.id}:pv_a_signer`, { ...champs, date: ag.date })]
    return []
  })
}

/** La plus proche de « à faire le » (étape d'un dossier, etapes-dossier.ts), de l'alerte et de la limite ; null sans aucune. */
function dateEtapeAFaire(etape: Etape & { aFaireLe?: string | null }): string | null {
  const dates = [etape.aFaireLe, etape.alerteSecurite, etape.limite].filter((d): d is string => typeof d === 'string')
  if (dates.length === 0) return null
  for (const d of dates) verifierDate(d, `Date de l'étape ${etape.id}`)
  return dates.reduce((a, b) => (a < b ? a : b), dates[0])
}

/** Marque du libellé d'une étape à faire sans aucune date (J76, question n° 6 de modeles-etapes.ts). */
const MARQUE_SANS_DELAI = 'sans délai'

/**
 * Date d'une étape à faire sans aucune date (🔵 choix de codage, à valider par Frédéric ; modeles-etapes.ts, question
 * n° 6) : la date de référence, jamais avant la création de l'étape (une étape instanciée ou enchaînée à une date future
 * n'existe pas encore : sa réalisation serait refusée). Jamais antérieure à `aujourdhui` : jamais en retard.
 */
function dateEtapeSansDelai(etape: { id: string; creeeLe?: string }, aujourdhui: string): string {
  if (etape.creeeLe === undefined) return aujourdhui
  verifierDate(etape.creeeLe, `Date de création de l'étape ${etape.id}`)
  return etape.creeeLe > aujourdhui ? etape.creeeLe : aujourdhui
}

/**
 * Étape à faire : à la plus proche de « à faire le », de son alerte et de sa limite, pour son réalisateur. Sans aucune
 * de ces dates (J76 : aucun délai par défaut ; étape enchaînée ou instanciée sans délai saisi) : émise, libellé marqué
 * « sans délai », même nature « à faire » (les réglages qui la suivent l'affichent), jamais en retard (proposition
 * du 19/11/2026, à valider par Frédéric). 🔵 Choix de codage, à valider aussi : datée de la date de référence, due
 * le jour même, chaque jour, jamais avant sa création (dateEtapeSansDelai) ; l'élément se recalcule à chaque date de
 * référence. Une étape automatique sans date n'est pas émise ici : sa relance à N jours la suit déjà
 * (depuisEtapesAutomatiques ; J20, tranche 43), sans doublon. À valider : pour son validateur.
 */
export function depuisEtapes(
  items: {
    mandatId: string | null
    etape: Etape & { aFaireLe?: string | null; origine?: OrigineEtape; creeeLe?: string }
  }[],
  aujourdhui: string,
): ElementAFaire[] {
  verifierDate(aujourdhui)
  return items.flatMap(({ mandatId, etape }) => {
    const { statut } = etatEtape(etape, aujourdhui)
    const champs = { libelle: etape.titre, mandatId, objetId: etape.id }
    if (statut === 'a_faire') {
      const date = dateEtapeAFaire(etape)
      if (date) return [elementSuivi('etapes', 'a_faire', `${etape.id}:a_faire`, { ...champs, date, assigneId: etape.realisateurId })]
      if (etape.origine === 'automatique') return []
      return [
        elementSuivi('etapes', 'a_faire', `${etape.id}:a_faire`, {
          ...champs,
          libelle: `${etape.titre} — ${MARQUE_SANS_DELAI}`,
          date: dateEtapeSansDelai(etape, aujourdhui),
          assigneId: etape.realisateurId,
        }),
      ]
    }
    if (statut === 'a_valider' && etape.faitLe)
      return [elementSuivi('etapes', 'a_valider', `${etape.id}:a_valider`, { ...champs, date: etape.faitLe, assigneId: etape.validateurId })]
    return []
  })
}

/**
 * Étape automatique encore à faire : à relancer N jours après sa création (etapes-dossier.relanceEtapeAutomatique), pour
 * son réalisateur, même sans limite ni alerte (tranche 43 § 1 : une telle étape est restée ouverte des années). Émise à
 * sa date de relance, même future, comme « Non réglés depuis n » : selectionnerAFaire y applique l'horizon (de la famille
 * ou de la nature) et la règle du week-end. N : réglage de GESTION du cabinet, jamais un délai légal (aConfirmer reste
 * faux : ce n'est pas un repère juridique).
 */
export function depuisEtapesAutomatiques(
  items: { mandatId: string | null; etape: EtapeDossier }[],
  aujourdhui: string,
  jours: number = JOURS_SUIVI_ETAPE_AUTOMATIQUE,
): ElementAFaire[] {
  verifierDate(aujourdhui)
  verifierJoursSuiviEtape(jours)
  return items.flatMap(({ mandatId, etape }) => {
    const relanceLe = relanceEtapeAutomatique(etape, aujourdhui, jours)
    if (!relanceLe) return []
    return [
      elementSuivi('etapes', 'automatique_non_realisee', `${etape.id}:automatique_non_realisee`, {
        libelle: `${etape.titre} — étape automatique ouverte depuis le ${dateIsoVersFr(etape.creeeLe)}`,
        date: relanceLe,
        mandatId,
        objetId: etape.id,
        assigneId: etape.realisateurId,
      }),
    ]
  })
}

export interface TacheSuivie {
  id: string
  libelle: string
  /** Date locale (table Dexie) ou AAAA-MM-JJ. */
  due: Date | string
  assigneId: string | null
  mandatId?: string | null
}

export function depuisTaches(taches: TacheSuivie[]): ElementAFaire[] {
  return taches.map((tache) => {
    const date = typeof tache.due === 'string' ? tache.due : dateVersIso(tache.due)
    if (!date || !estDateIsoValide(date)) throw new Error(`Date due invalide pour la tâche ${tache.id} : date ou AAAA-MM-JJ attendue.`)
    return elementSuivi('taches', 'tache', tache.id, {
      libelle: tache.libelle,
      date,
      mandatId: tache.mandatId ?? null,
      objetId: tache.id,
      assigneId: tache.assigneId,
    })
  })
}

const NATURE_RELANCE_DEMANDE: Readonly<Record<TypeDemande, NatureSuivi>> = {
  devis: 'devis_a_relancer',
  intervention: 'intervention_a_relancer',
}

/**
 * Demandes (point 46, relance-demandes.ts) : relance due d'une demande de devis ou d'intervention en cours qui attend
 * l'entreprise, au délai de relance de sa fiche (service et type), émise même future (l'horizon s'y applique) et assignée
 * au collaborateur du premier envoi ; date de relance saisie sur la sortie de l'OS (envoi-ordre-service.relancesOsDues) :
 * elle seule compte, nature « relance_os » ; demandes en cours d'une entreprise au-delà de son seuil d'alerte ou à son
 * maximum : un élément du cabinet (aucun mandat : visible au périmètre « cabinet »), daté du jour où le niveau a été
 * franchi. Délais et seuils : règles de GESTION du cabinet, aucun texte (aConfirmer reste faux). Une demande vue
 * plusieurs fois ne compte qu'une fois, quel que soit l'ordre : les mêmes occurrences (demandesUniques) servent aux trois
 * calculs, relance datée de l'OS comprise.
 * 🔵 Point 55 : `statutsMandats` (les affectations, ou { mandatId, statut } des mandats) écarte, après demandesUniques,
 * les demandes d'un mandat Prospect ou Archivé (statut-mandat.demandesDesMandatsSuivis) : ni relance, ni place dans les
 * demandes en cours de l'entreprise (sans quoi une demande restée ouverte d'un mandat archivé ferait franchir le seuil
 * d'un élément du cabinet, que selectionnerAFaire ne peut rattacher à aucun mandat). Sans ce paramètre, rien n'est
 * écarté. Branchement à faire : l'appelant de relance-demandes.controlerPlafondAvantAttribution applique le même filtre
 * à ses `items`, pour que l'attribution compte les demandes en cours comme ce suivi.
 */
export function depuisDemandes(
  items: readonly DemandeSuivie[],
  entreprises: readonly EntrepriseRelance[],
  aujourdhui: string,
  statutsMandats: readonly StatutDeMandat[] = [],
): ElementAFaire[] {
  verifierDate(aujourdhui)
  const uniques = demandesDesMandatsSuivis(demandesUniques(items), statutsMandats)
  const avecSortie = uniques.flatMap(({ demande, sortie }) => (sortie ? [{ demande, sortie }] : []))
  const relances = relancesDemandesDues(uniques, entreprises, aujourdhui).map((r) =>
    elementSuivi('demandes', NATURE_RELANCE_DEMANDE[r.type], `${NATURE_RELANCE_DEMANDE[r.type]}:${r.demandeId}`, {
      libelle: libelleRelanceDemande(r),
      date: r.date,
      mandatId: r.mandatId,
      objetId: r.demandeId,
      assigneId: r.assigneId,
    }),
  )
  const alertes = alertesChargeEntreprises(uniques, entreprises, aujourdhui).map((c) =>
    elementSuivi('demandes', 'plafond_demandes', `plafond_demandes:${c.prestataireId}:${c.service}:${c.type}`, {
      libelle: libelleChargeEntreprise(c),
      date: c.depuisLe ?? aujourdhui,
      mandatId: null,
      objetId: c.prestataireId,
    }),
  )
  return [...relancesOsDues(avecSortie), ...relances, ...alertes]
}

/**
 * Décision du 20/11/2026 (partie C, F90) : vérification semestrielle de la vigilance pendant l'exécution d'un marché
 * (vigilance-entreprises.verificationVigilanceDue, rendue sans être recalculée) ; aucun élément sous le seuil de
 * vigilance ou après la fin de l'exécution. Assignée au collaborateur qui suit le marché.
 */
export const depuisVigilanceMarches = (marches: readonly MarcheEnExecution[]): ElementAFaire[] =>
  marches.flatMap((m) => {
    const due = verificationVigilanceDue(m)
    if (due === null) return []
    return [
      elementSuivi('demandes', 'vigilance_semestrielle', `vigilance_semestrielle:${m.id}`, {
        libelle: `Demander à l'entreprise son attestation de vigilance à jour (marché ${m.id} en cours d'exécution, vérification n° ${due.rang})`,
        date: due.date,
        mandatId: due.mandatId,
        objetId: m.id,
        assigneId: due.assigneId,
      }),
    ]
  })

/**
 * Travaux votés : chaque appel de tranche pas encore lancé, à son exigibilité (travaux-operations) ; non votés : rien ;
 * « Rejeté » (décision tombée, la décision restant enregistrée) : rien, plus aucun appel (décision du 20/11/2026, partie
 * C, F67 : refusAppelOuOrdreDeServiceOperation). Part du fonds de travaux pas encore autorisée (décision d'affectation
 * ou ordonnance du juge attendue) : un seul élément, à la date du premier appel à lancer, qui dit ce qui bloque, sans
 * interrompre la liste des autres opérations.
 * `appelees` : ids d'appel (« 00042-T1 ») déjà lancés. Le n° d'opération n'est unique qu'au sein du syndicat (D1) : la clé
 * et la fiche d'origine portent la copropriété.
 */
export function depuisOperationsTravaux(
  items: { mandatId: string; operation: OperationTravaux; appelees: string[] }[],
): ElementAFaire[] {
  return items.flatMap(({ mandatId, operation, appelees }) => {
    if (!operation.decision || refusAppelOuOrdreDeServiceOperation(operation)) return []
    const objetId = `${operation.coproprieteId}:${operation.numero}`
    const etatFonds = etatPartFondsTravaux(operation)
    if (etatFonds && !etatFonds.autorise) {
      const premiere = operation.tranches.find((_, i) => !appelees.includes(`${operation.numero}-T${i + 1}`))
      return premiere
        ? [
            elementSuivi('travaux', 'fonds_a_appeler', `${objetId}:affectation_fonds`, {
              libelle: `${operation.libelle} — appels bloqués : ${etatFonds.motif}`,
              date: premiere.date,
              mandatId,
              objetId,
            }),
          ]
        : []
    }
    return echeancesTravaux(operation)
      .filter((appel) => !appelees.includes(appel.id))
      .map((appel) =>
        elementSuivi('travaux', 'fonds_a_appeler', `${operation.coproprieteId}:${appel.id}`, {
          libelle: appel.libelle,
          date: appel.exigibilite,
          mandatId,
          objetId,
        }),
      )
  })
}

/**
 * Libération de la garantie d'un marché de travaux (point 32, travaux-retenue-garantie.echeancesLiberationGarantie) : à
 * l'expiration du délai d'un an depuis la réception, une retenue tant qu'il en reste à restituer, une caution jusqu'à
 * l'expiration ; sous opposition, jusqu'à la mainlevée. Les éléments sont rendus tels que le module les calcule
 * (échéance au même quantième un an après la réception, J67, R63 ; `aConfirmer` gardé, comme R63 le demande).
 */
export const depuisRetenuesGarantie = (items: readonly { mandatId: string; suivi: SuiviRetenueMarche }[]): ElementAFaire[] =>
  echeancesLiberationGarantie(items)

export interface ContratSuivi {
  id: string
  mandatId: string
  libelle: string
  /** Absent : en cours (contrats saisis avant l'intégration, comme contrats.ts). */
  statut?: StatutContrat
  concurrenceDu?: string | null
  concurrenceAu?: string | null
  facturation?: FacturationContrat
  type?: TypeContrat
  /** Case « À résilier » : la limite générique cède la place à l'élément « à résilier » (contrats-a-resilier.ts). */
  aResilier?: boolean
}

/**
 * Contrat suivi par contrats-a-resilier.ts : marqué « à résilier », en cours, hors contrat de travail (un licenciement,
 * pas une résiliation). Seul un tel contrat voit sa limite générique remplacée par l'élément « à résilier ».
 */
export const contratMarqueAResilier = (contrat: { statut?: StatutContrat; type?: TypeContrat; aResilier?: boolean }): boolean =>
  Boolean(contrat.aResilier) && (contrat.statut ?? 'En cours') === 'En cours' && contrat.type !== 'Contrat de travail'

/**
 * Assurance dommages-ouvrage : aucune date de résiliation proposée, ni limite générique ici, ni date « à résilier » dans
 * contrats-a-resilier.ts. Une seule règle pour les deux modules (J67, R57, point 1 : la police fixe la durée et la
 * résiliation, C. assur. art. L. 113-12).
 */
export const sansDateDeResiliation = (contrat: { type?: TypeContrat }): boolean => contrat.type === 'Dommages Ouvrages'

/**
 * Contrat en cours : limite de résiliation s'il se reconduit tacitement (contrats-facturation), n'est pas marqué « à
 * résilier » et n'est pas une assurance dommages-ouvrage (sansDateDeResiliation, J67, R57) ; mise en concurrence à
 * l'ouverture de sa fenêtre, tant qu'elle n'est pas close ; facture attendue au premier jour de retard au-delà de la
 * tolérance du contrat.
 */
export function depuisContrats(contrats: ContratSuivi[], aujourdhui: string): ElementAFaire[] {
  verifierDate(aujourdhui)
  return contrats.flatMap((contrat) => {
    if ((contrat.statut ?? 'En cours') !== 'En cours') return []
    const champs = { libelle: contrat.libelle, mandatId: contrat.mandatId, objetId: contrat.id }
    const elements: ElementAFaire[] = []
    const { facturation } = contrat
    if (facturation?.tacite && !contratMarqueAResilier(contrat) && !sansDateDeResiliation(contrat))
      elements.push(
        elementSuivi('contrats', 'limite_resiliation', `${contrat.id}:limite_resiliation`, {
          ...champs,
          date: dateLimiteResiliation(facturation, aujourdhui),
        }),
      )
    if (contrat.concurrenceDu && contrat.concurrenceAu) {
      verifierDate(contrat.concurrenceDu, `Ouverture de la mise en concurrence du contrat ${contrat.id}`)
      verifierDate(contrat.concurrenceAu, `Clôture de la mise en concurrence du contrat ${contrat.id}`)
      if (aujourdhui <= contrat.concurrenceAu)
        elements.push(
          elementSuivi('contrats', 'mise_en_concurrence', `${contrat.id}:mise_en_concurrence`, { ...champs, date: contrat.concurrenceDu }),
        )
    }
    const retard = facturation ? factureEnRetard(facturation, aujourdhui) : null
    if (facturation && retard)
      elements.push(
        elementSuivi('contrats', 'facture_attendue', `${contrat.id}:facture_attendue`, {
          ...champs,
          date: ajouterJours(retard.attendueLe, Math.max(0, (facturation.retardFactureJours ?? 0) + 1)),
        }),
      )
    return elements
  })
}

export interface FactureSuivie {
  id: string
  mandatId: string
  libelle: string
  dateFacture: string
  joursEcheance: number
  totalTtcCentimes: number
  acomptesCentimes: number
}

/** Facture fournisseur : règlement à son échéance (facture-ventilee) tant qu'il reste dû. */
export function depuisFactures(factures: FactureSuivie[], aujourdhui: string): ElementAFaire[] {
  verifierDate(aujourdhui)
  return factures.flatMap((facture) => {
    const { echeance, resteDuCentimes } = echeanceReglement(facture, aujourdhui)
    return resteDuCentimes > 0
      ? [elementSuivi('factures', 'reglement', facture.id, { libelle: facture.libelle, date: echeance, mandatId: facture.mandatId, objetId: facture.id })]
      : []
  })
}

/** Dommages-ouvrage sans délai fixé par la police (J67, R52) : élément daté du jour de la connaissance. */
const A_DECLARER_DES_LA_CONNAISSANCE = 'à déclarer dès la connaissance (L. 113-2, 4°) ; aucun délai dans les clauses types'

/**
 * Sans délai (dommages-ouvrage sans délai de la police, J67, R52) : à déclarer dès la connaissance ; sinon date « au plus
 * tard » (J67, R49), ou repère à confirmer avec sa raison quand le minimum légal n'est pas sûr (relecture). Catastrophe
 * naturelle dont la fiche porte la date de publication de l'arrêté (décision du 30/11/2026, partie C, F54) : date « au
 * plus tard » trente jours après cette publication ; sans cette date, repère à confirmer, « date de l'arrêté à saisir ».
 * Un délai du contrat qui mène plus loin que ces trente jours n'est pas tu : même date, suivie de « à confirmer » et de
 * « le contrat peut accorder plus », mention que garde le droit commun (relecture du 01/12/2026).
 */
const delaiADeclarer = (reperes: ReperesDelaisSinistre): string => {
  if (reperes.desLaConnaissance) return A_DECLARER_DES_LA_CONNAISSANCE
  const date = dateIsoVersFr(reperes.declarationAuPlusTard)
  if (reperes.publicationArrete !== null) {
    const auPlusTard = `à déclarer au plus tard le ${date} (${DELAIS_ASSURANCE_SINISTRE.declarationCatastropheNaturelleJours} jours après la publication de l'arrêté du ${dateIsoVersFr(reperes.publicationArrete)} ; C. assur. art. L. 125-2 et D. 125-6)`
    return reperes.declarationAConfirmer === null ? auPlusTard : `${auPlusTard} — à confirmer, ${reperes.declarationAConfirmer}`
  }
  if (reperes.declarationAConfirmer !== null) return `repère de déclaration du ${date} à confirmer, ${reperes.declarationAConfirmer}`
  const delai = reperes.delaiDuContrat ? 'délai du contrat ; C. assur. art. L. 113-2, 4°' : 'minimum légal, C. assur. art. L. 113-2, 4° ; le contrat peut accorder plus'
  return `à déclarer au plus tard le ${date} (${delai})`
}

/**
 * Libellé « à déclarer » (J67, R49) : date au plus tard, délai du contrat ou minimum légal ; sans délai (dommages-ouvrage
 * sans délai de la police, J67, R52) : à déclarer dès la connaissance ; « 2 jours ouvrés s'il y a eu vol »
 * (DELAIS_ASSURANCE_SINISTRE) pour un type sous lequel un vol a pu être rangé ; repère à confirmer, avec sa raison, pour
 * un type au délai propre ou non établi (relecture) ; sans date de suivi, une phase saisie qui suit la déclaration
 * (phaseApresDeclaration) : à vérifier.
 */
const libelleADeclarer = (libelle: string, fiche: FicheSinistre, reperes: ReperesDelaisSinistre): string => {
  const phase = phaseApresDeclaration(fiche)
  return [
    `${libelle} — ${delaiADeclarer(reperes)}`,
    reperes.volPossible ? `${DELAIS_ASSURANCE_SINISTRE.declarationVolJoursOuvres} jours ouvrés s'il y a eu vol` : null,
    phase === null ? null : `déclaration non datée (phase « ${phase} ») : à vérifier`,
  ]
    .filter((partie): partie is string => partie !== null)
    .join(' — ')
}

/** Libellé « prescription au plus tôt » (J67, R49), suivi de la raison s'il reste à confirmer (garantie impayés). */
const libellePrescription = (libelle: string, reperes: ReperesDelaisSinistre): string =>
  `${libelle} — prescription au plus tôt le ${dateIsoVersFr(reperes.prescription)} (C. assur. art. L. 114-1 ; peut être repoussée par une interruption, L. 114-2)` +
  (reperes.prescriptionAConfirmer === null ? '' : ` — à confirmer, ${reperes.prescriptionAConfirmer}`)

/**
 * Sinistre en cours : déclaration au plus tard tant qu'il n'est pas déclaré, et prescription au plus tôt (sinistres.ts) —
 * deux échéances (J67, R49) : le contrat peut allonger le délai de déclaration, jamais la durée de la prescription
 * (C. assur. art. L. 114-3). Restent `aConfirmer` : la déclaration d'un type sous lequel un vol a pu être rangé (J67, R49) ;
 * relecture de R49, celle d'un type au délai propre ou non établi (garantie impayés, catastrophe naturelle sans date de
 * publication de l'arrêté) et la prescription de la garantie impayés (sinistres.REGIMES_A_CONFIRMER). Catastrophe
 * naturelle dont la fiche porte cette date (F54) : échéance « publication + 30 jours », sans marque, sauf un délai du
 * contrat qui mène plus loin (même échéance, « à confirmer » : le contrat peut accorder plus). Dommages-ouvrage,
 * règle propre (J67, R52), sans marque : sans délai de la police, élément « à déclarer » daté du jour de la
 * connaissance, sans repère de cinq jours ouvrés ; avec un délai de la police, ce délai.
 * Indemnité différée non réglée : à réclamer depuis le règlement de l'indemnité immédiate (à défaut le rapport, la
 * déclaration, la survenance) ; c'est un suivi de gestion, pas un repère légal. Sans date de suivi, une phase saisie qui
 * suit la déclaration garde l'élément « à déclarer » (même critère du réglage), libellé « déclaration non datée … : à
 * vérifier » (declaration-sinistre.ts). Survenance ou connaissance d'une année improbable (faute de frappe, bloquante
 * sur la fiche) : ni déclaration ni prescription datées, aucun repère n'en part (reperesDelaisSinistre).
 */
export function depuisSinistres(
  items: { id: string; mandatId: string; libelle: string; fiche: FicheSinistre; delaiContratJoursOuvres?: number }[],
): ElementAFaire[] {
  return items.flatMap(({ id, mandatId, libelle, fiche, delaiContratJoursOuvres }) => {
    if (statutSinistre(fiche) !== 'En cours') return []
    const reperes = reperesDelaisSinistre(fiche, { delaiContratJoursOuvres })
    const champs = { mandatId, objetId: id }
    const elements: ElementAFaire[] = []
    if (reperes !== null && etapeSuiviSinistre(fiche) === 'a_declarer')
      elements.push(
        elementSuivi('sinistres', 'a_declarer', `${id}:a_declarer`, {
          ...champs,
          libelle: libelleADeclarer(libelle, fiche, reperes),
          date: reperes.declarationAuPlusTard,
          aConfirmer: reperes.volPossible || reperes.declarationAConfirmer !== null,
        }),
      )
    if (reperes !== null)
      elements.push(
        elementSuivi('sinistres', 'prescription', `${id}:prescription`, {
          ...champs,
          libelle: libellePrescription(libelle, reperes),
          date: reperes.prescription,
          aConfirmer: reperes.prescriptionAConfirmer !== null,
        }),
      )
    if (fiche.indemniteDiffereeCentimes > 0 && !fiche.indemniteDiffereeReglee)
      elements.push(
        elementSuivi('sinistres', 'indemnite_differee', `${id}:indemnite_differee`, {
          libelle: `${libelle} — ${fiche.reparationsFaites ? 'indemnité différée à réclamer (réparations faites)' : 'indemnité différée en attente des réparations'}`,
          date: fiche.dateReglement ?? fiche.dateRapport ?? fiche.dateDeclaration ?? fiche.dateSurvenance,
          mandatId,
          objetId: id,
        }),
      )
    return elements
  })
}

/** Réglages de gestion du suivi des contentieux (Gestéam : « Commandement depuis n », « Non réglés depuis n »). */
export interface DelaisSuiviContentieux {
  joursApresCommandement: number
  joursSansReglement: number
  /** Décision du 30/11/2026 (F44) : tolérance avant l'alerte « échéancier impayé » ; absente : 0 jour. Pas un délai légal. */
  joursToleranceEcheancier?: number
}

/** 🔵 Valeurs par défaut de GESTION, modifiables par le cabinet ; aucune n'est un délai légal. */
export const DELAIS_SUIVI_CONTENTIEUX: DelaisSuiviContentieux = { joursApresCommandement: 30, joursSansReglement: 60 }

export interface ContentieuxSuivi {
  id: string
  mandatId: string
  libelle: string
  dossier: DossierContentieux
  /** Date du dernier règlement du débiteur ; absente : aucun règlement. Postérieure à aujourd'hui : ignorée. */
  dernierReglementLe?: string | null
  /**
   * Solde dû par le débiteur (decompte-contentieux.calculerDecompte) ; négatif : excédent à imputer sur son compte.
   * Absent : le montant demandé fait foi s'il est positif, sinon le solde est inconnu.
   */
  soldeDuCentimes?: number | null
  /** Suivi de l'échéancier du débiteur (decompte-contentieux.suivreEcheancier), s'il y en a un. */
  echeancier?: SuiviEcheancier | null
}

/**
 * Contentieux ouvert : suite à donner n jours après le commandement, sauf dossier soldé. Dossier de recouvrement :
 * échéancier du débiteur impayé, à la première échéance échue non soldée (contentieux.echeanceImpayeeASignaler : après
 * le délai de tolérance du cabinet, sauf échéancier dénoncé ou relances gelées par le surendettement ; décisions du
 * 30/11/2026, F44 et F46) ; soldé (solde connu ≤ 0) mais non clos : à
 * clore ; sinon relance n jours après le dernier règlement (ou l'ouverture), sauf échéancier en cours et respecté. Solde
 * inconnu : ni relance ni clôture. Un dossier clos ne donne rien. F46 : tant que court la suspension née de la
 * recevabilité du surendettement (contentieux.relancesGeleesParSurendettement), ni suite au commandement ni relance
 * « aucun règlement depuis » : les dettes gelées ne sont plus relancées ; un dossier soldé reste à clore.
 */
export function depuisContentieux(
  items: ContentieuxSuivi[],
  aujourdhui: string,
  delais: DelaisSuiviContentieux = DELAIS_SUIVI_CONTENTIEUX,
): ElementAFaire[] {
  verifierDate(aujourdhui)
  for (const jours of [delais.joursApresCommandement, delais.joursSansReglement])
    if (!Number.isInteger(jours) || jours < 0) throw new Error(`Délai de suivi invalide (${jours}) : nombre entier de jours positif ou nul attendu.`)
  return items.flatMap(({ id, mandatId, libelle, dossier, dernierReglementLe, soldeDuCentimes, echeancier }) => {
    if (dernierReglementLe != null) verifierDate(dernierReglementLe, `Date du dernier règlement du contentieux ${id}`)
    if (soldeDuCentimes != null && !Number.isInteger(soldeDuCentimes))
      throw new Error(`Solde dû invalide pour le contentieux ${id} (${soldeDuCentimes}) : centimes entiers attendus.`)
    if (dossier.dateCloture) return []
    const champs = { mandatId, objetId: id }
    const elements: ElementAFaire[] = []
    const solde = soldeDuCentimes ?? (dossier.montantDemandeCentimes > 0 ? dossier.montantDemandeCentimes : null)
    const solde0 = solde !== null && solde <= 0
    const { commandement } = dossier.jalons
    const gele = relancesGeleesParSurendettement(dossier, aujourdhui)
    if (commandement && !solde0 && !gele)
      elements.push(
        elementSuivi('contentieux', 'suite_commandement', `${id}:suite_commandement`, {
          ...champs,
          libelle: `${libelle} — suite au commandement du ${dateIsoVersFr(commandement)}`,
          date: ajouterJours(commandement, delais.joursApresCommandement),
        }),
      )
    if (etapeRecouvrementContentieux(dossier) === null) return elements
    const impayee = echeanceImpayeeASignaler(dossier, echeancier, aujourdhui, delais.joursToleranceEcheancier)
    if (impayee)
      elements.push(
        elementSuivi('contentieux', 'echeancier_impaye', `${id}:echeancier_impaye`, {
          ...champs,
          libelle: `${libelle} — échéancier impayé depuis le ${dateIsoVersFr(impayee.date)} : ${CONSIGNE_ECHEANCIER_IMPAYE}`,
          date: impayee.date,
        }),
      )
    if (solde === null) return elements
    const depuis = dernierReglementLe && dernierReglementLe <= aujourdhui ? dernierReglementLe : dossier.dateOuverture
    if (solde0)
      elements.push(
        elementSuivi('contentieux', 'a_clore', `${id}:a_clore`, {
          ...champs,
          libelle: `${libelle} — soldé${solde < 0 ? ` (excédent de ${formatEurosCentimes(-solde / 100)} à imputer sur le compte)` : ''}, à clore`,
          date: depuis,
        }),
      )
    else if (!gele && !(echeancier?.respecte === true && echeancier.prochaine !== null))
      elements.push(
        elementSuivi('contentieux', 'non_regle', `${id}:non_regle`, {
          ...champs,
          libelle: `${libelle} — aucun règlement depuis le ${dateIsoVersFr(depuis)}`,
          date: ajouterJours(depuis, delais.joursSansReglement),
        }),
      )
    return elements
  })
}

const STATUTS_EXERCICE_TERMINES: readonly Exercice['statut'][] = ['Réparti', 'Non géré']

/**
 * Exercice clos (clôture passée) qui n'est pas « Réparti » (ni, 🔵, « Non géré ») : répartition en retard, dès le
 * lendemain. `id` : identifiant de l'enregistrement, à défaut la clé « syndicat:nom » (le nom doit alors être renseigné).
 */
export function depuisExercices(items: { id?: string; mandatId: string; exercice: Exercice }[], aujourdhui: string): ElementAFaire[] {
  verifierDate(aujourdhui)
  return items.flatMap(({ id, mandatId, exercice }) => {
    verifierDate(exercice.cloture, `Clôture de l'exercice ${exercice.nom}`)
    if (!id?.trim() && !exercice.nom.trim())
      throw new Error(`Exercice clos le ${exercice.cloture} sans identifiant ni nom : impossible de le suivre sans doublon.`)
    if (exercice.cloture >= aujourdhui || STATUTS_EXERCICE_TERMINES.includes(exercice.statut)) return []
    const cle = id?.trim() || `${exercice.coproprieteId}:${exercice.nom}`
    return [
      elementSuivi('exercices', 'repartition_en_retard', `${cle}:repartition_en_retard`, {
        libelle: `Exercice ${exercice.nom} clos le ${dateIsoVersFr(exercice.cloture)}, statut « ${exercice.statut} » : répartition en retard`,
        date: ajouterJours(exercice.cloture, 1),
        mandatId,
        objetId: cle,
      }),
    ]
  })
}

const TITRE_ALERTE_29_1_A = "Alerte de l'art. 29-1 A (mandataire ad hoc)"

/** Ce que l'élément propose selon le cadre de l'alerte (J67, R30) ; obligation du syndic : les seuls constats. */
const SUITE_SELON_CADRE: Readonly<Record<CadreAlerte291A, string>> = {
  obligation_du_syndic: '',
  compte_rendu_au_juge:
    " — constat à porter au prochain compte rendu au juge (D. 1967 art. 62-11) ; si le conseil syndical garde ses pouvoirs, lui adresser l'état des impayés avant répartition (D. 1967 art. 61-4) ; ni requête ni copie de la requête (J67, R30)",
  signalement_au_juge: ' — seuil atteint : à signaler au juge ; requête possible, après consultation du conseil syndical (D. 1967 art. 62-2)',
}

/**
 * Critères atteints que la requête ne couvre pas, à la date du plus tôt et avec leurs seuls constats, suivis de ce que le
 * cadre propose (à cette date : celle du constat, pas une échéance, hors obligation du syndic) ; à défaut, repère du délai
 * sans vote sur l'approbation des comptes qui court encore ; null : ni l'un ni l'autre. Réserve : celle de l'alerte, ou
 * celle du critère des comptes « atteint, à confirmer » quand il reste seul à traiter (impayés couverts, F35).
 */
function etapeAlerte291A(alerte: AlerteMandataireAdHoc): { libelle: string; date: string; aConfirmer: boolean } | null {
  if (alerte.aTraiterLe !== null) {
    const restants = [alerte.impayes, alerte.comptes].filter((c) => c.etat === 'atteint' && !c.traite)
    const constats = restants.map((c) => c.message)
    const seulsComptesAConfirmer = !restants.includes(alerte.impayes) && alerte.comptes.aConfirmer
    return {
      libelle: `${TITRE_ALERTE_29_1_A} : ${constats.join(' ')}${SUITE_SELON_CADRE[alerte.cadre]}`,
      date: alerte.aTraiterLe,
      aConfirmer: alerte.aConfirmer || seulsComptesAConfirmer,
    }
  }
  const { etat, atteintLe, message } = alerte.comptes
  if (etat !== 'non_atteint' || atteintLe === null) return null
  return { libelle: `${TITRE_ALERTE_29_1_A} à venir : ${message}`, date: atteintLe, aConfirmer: alerte.aConfirmer }
}

/**
 * Alerte de l'art. 29-1 A (alerte-mandataire-ad-hoc.alerteMandataireAdHoc), par syndicat :
 * - un élément : critères atteints que la requête au juge ne couvre pas (lecture critère par critère), à la date du plus
 *   tôt et avec leurs seuls constats ; à défaut, tant que le délai sans vote de l'assemblée sur l'approbation des comptes
 *   court encore, repère à la date où il sera atteint (pour la faire voter à temps), y compris après une requête qui
 *   couvre les impayés ; chaque critère atteint couvert et aucun délai qui court (délai atteint et couvert, ou aucun vote
 *   connu) : rien ;
 * - la copie de la requête au représentant de l'État, au maire et au président de l'EPCI (art. 29-1 A, dernier alinéa ;
 *   D. 1967 art. 61-5), à la date de la requête, tant qu'elle n'est pas adressée : seulement dans le cadre de
 *   l'obligation du syndic (l'alerte ne la rend pas sinon, J67, R30) ;
 * - décision du 20/11/2026 (partie C, F35) : tant qu'aucun vote sur l'approbation des comptes n'est connu, la tâche
 *   « saisir la date de la dernière assemblée qui s'est prononcée sur les comptes », sans réserve (une saisie, pas un
 *   repère juridique) ; 🔵 choix de codage, comme une étape sans délai (J76) : datée de la date de référence de
 *   l'alerte, due le jour même, jamais en retard. Le critère « atteint, à confirmer » depuis le début de la mission
 *   garde sa réserve sur l'élément de l'alerte quand il reste seul à traiter ; des impayés atteints et non couverts la
 *   rendent ferme, et la copie d'une requête déposée reste due sans réserve (D. 1967 art. 61-5).
 * Cadre de l'alerte (J67, R30) : administrateur de l'art. 29-1, constat à porter au prochain compte rendu au juge ;
 * administrateur de l'art. 47, signalement au juge, requête possible après consultation du conseil syndical.
 * `aConfirmer` reprend celui de l'alerte : sous administrateur provisoire (art. 29-1 ou D. 1967 art. 47 ; J67, R30 :
 * lecture déduite des textes, à confirmer) ; le syndic désigné par le président du tribunal judiciaire (D. 1967 art. 46)
 * ne l'est pas ; les arriérés comptés ne la rendent plus « à confirmer » (J67, R31).
 */
export function depuisAlertesMandataireAdHoc(items: { mandatId: string; alerte: AlerteMandataireAdHoc }[]): ElementAFaire[] {
  return items.flatMap(({ mandatId, alerte }) => {
    const cle = `${alerte.coproprieteId}:alerte_29_1_a`
    const champs = { mandatId, objetId: alerte.coproprieteId, aConfirmer: alerte.aConfirmer }
    const elements: ElementAFaire[] = []
    const etape = etapeAlerte291A(alerte)
    if (etape !== null) elements.push(elementSuivi('exercices', 'alerte_29_1_a', cle, { ...champs, ...etape }))
    const copieDueLe = alerte.copieRequeteDueLe
    if (copieDueLe !== null)
      elements.push(
        elementSuivi('exercices', 'alerte_29_1_a', `${cle}:copie_requete`, {
          ...champs,
          libelle: `${TITRE_ALERTE_29_1_A} : requête au juge du ${dateIsoVersFr(copieDueLe)}, copie à adresser au représentant de l'État dans le département, au maire de la commune de l'immeuble et au président de l'EPCI compétent en matière d'habitat (art. 29-1 A, dernier alinéa ; D. 1967 art. 61-5)`,
          date: copieDueLe,
          // Due dès la requête, dans le seul cadre de l'obligation du syndic (jamais à confirmer) ; la réserve du critère
          // des comptes (F35) ne la touche pas.
          aConfirmer: false,
        }),
      )
    const tache = alerte.comptes.tacheDernierVote
    if (tache !== null)
      elements.push(
        elementSuivi('exercices', 'alerte_29_1_a', `${cle}:dernier_vote`, {
          ...champs,
          libelle: `${TITRE_ALERTE_29_1_A} : ${tache}`,
          date: alerte.date,
          aConfirmer: false,
        }),
      )
    return elements
  })
}

const NATURE_ECHEANCE_EQUIPEMENT: Record<TypeEcheanceEquipement, NatureSuivi> = {
  entretien: 'a_reviser',
  remplacement: 'a_remplacer',
  garantie: 'fin_garantie',
}

/** Équipement : révision et remplacement, même dépassés ; fin de garantie seulement si elle est à venir (equipements). */
export function depuisEquipements(
  items: { id: string; mandatId: string; libelle: string; fiche: FicheEquipement }[],
  aujourdhui: string,
): ElementAFaire[] {
  return items.flatMap(({ id, mandatId, libelle, fiche }) =>
    echeancesEquipement(fiche, aujourdhui)
      .filter((echeance) => echeance.type !== 'garantie' || echeance.jours >= 0)
      .map((echeance) => {
        const nature = NATURE_ECHEANCE_EQUIPEMENT[echeance.type]
        return elementSuivi('equipements', nature, `${id}:${nature}`, { libelle, date: echeance.date, mandatId, objetId: id })
      }),
  )
}

/**
 * Diagnostic de l'immeuble : à renouveler à la fin de sa validité, même dépassée ; le plus récent par type compte
 * (immeuble-juridique). Un mandat peut couvrir plusieurs immeubles : la clé porte l'immeuble.
 */
export function depuisDiagnostics(
  items: { mandatId: string; immeubleId: string; diagnostics: Diagnostic[] }[],
  aujourdhui: string,
): ElementAFaire[] {
  verifierDate(aujourdhui)
  return items.flatMap(({ mandatId, immeubleId, diagnostics }) =>
    echeancesDiagnostics(diagnostics, aujourdhui).flatMap((echeance) =>
      echeance.validite === null
        ? []
        : [
            elementSuivi('diagnostics', 'a_renouveler', `${mandatId}:${immeubleId}:${echeance.famille}:${echeance.typeDocument}`, {
              libelle: echeance.typeDocument,
              date: echeance.validite,
              mandatId,
              objetId: immeubleId,
            }),
          ],
    ),
  )
}

const NATURE_CONTROLE_PNO: Readonly<Record<MotifControlePno, NatureSuivi>> = {
  a_renouveler: 'pno_a_renouveler',
  echeance_absente: 'pno_a_obtenir',
  echeance_illisible: 'pno_a_obtenir',
  attestation_absente: 'pno_a_obtenir',
}

/**
 * Assurance PNO des lots (point 71, assurance-pno-lots.controlesAssurancesPno) : attestation à renouveler à son
 * échéance, même dépassée ; attestation ou échéance à obtenir à la date du jour. Chaque lot vient avec le mandat de
 * sa copropriété ; la fiche d'origine est le lot. Un lot passé deux fois donne deux fois la même clé : selectionnerAFaire
 * n'en retient qu'un. Règle de GESTION (échéance d'un contrat) : `aConfirmer` reste faux ; la lecture non confirmée
 * du statut est dite dans le libellé (controle.message). Contrôles faits au jour du calcul (décisions du 20/11/2026,
 * partie C) : rappel à l'échéance atteinte (F57), libellé du statut « Cabinet » (F58), « à obtenir depuis le … » (F59) ;
 * dates des éléments inchangées.
 */
export function depuisAssurancesPno(
  items: readonly { mandatId: string; lot: LotAssurancePno }[],
  aujourdhui: string,
): ElementAFaire[] {
  verifierDate(aujourdhui)
  return items.flatMap(({ mandatId, lot }) =>
    controlesAssurancesPno([lot], { aujourdhui }).map((controle) => {
      const nature = NATURE_CONTROLE_PNO[controle.motif]
      return elementSuivi('lots', nature, `${controle.lotId}:${nature}`, {
        libelle: controle.message,
        date: controle.date ?? aujourdhui,
        mandatId,
        objetId: controle.lotId,
      })
    }),
  )
}

// ─── Balance âgée des dossiers ouverts ─────────────────────────────────────────────────────

export const PERIODICITES_ANALYSE = ['trente_jours', 'mensuelle', 'trimestre', 'annee'] as const
export type PeriodiciteAnalyse = (typeof PERIODICITES_ANALYSE)[number]

/** Rattachement d'un dossier à un collaborateur : son rôle sur le mandat, ou responsable de la fiche elle-même. */
export const RATTACHEMENTS_ANALYSE = ['responsable', 'comptable', 'assistant', 'responsable_fiche'] as const
export type RattachementAnalyse = (typeof RATTACHEMENTS_ANALYSE)[number]

export type Tranches = [number, number, number, number]
export type LibellesTranches = [string, string, string, string]

export const LIBELLES_TRANCHES: Record<PeriodiciteAnalyse, LibellesTranches> = {
  trente_jours: ['< 30 jours', 'de 30 à 60 jours', 'de 60 à 90 jours', '> 90 jours'],
  mensuelle: ['< 1 mois', 'de 1 à 2 mois', 'de 2 à 3 mois', '> 3 mois'],
  trimestre: ['< 1 trimestre', 'de 1 à 2 trimestres', 'de 2 à 3 trimestres', '> 3 trimestres'],
  annee: ['< 1 an', 'de 1 à 2 ans', 'de 2 à 3 ans', '> 3 ans'],
}

/** Fiche suivie (demande, sinistre, contentieux, étape…) : ouverte le, close le (null : en cours). */
export interface DossierOuvert {
  id: string
  mandatId: string | null
  ouvertLe: string
  closLe: string | null
  responsableFicheId: string | null
}

export interface CompteurDossiers {
  /** Dossiers ouverts au plus tard à la date de référence, clos compris. */
  tous: number
  /** Dossiers encore ouverts à la date de référence. */
  enCours: number
  /** Les dossiers en cours, par ancienneté. */
  tranches: Tranches
}

export interface LigneBalanceAgee extends CompteurDossiers {
  cabinetId: string | null
  /** Null : rôle non pourvu, ligne « non affecté ». */
  collaborateurId: string | null
}

export interface BalanceAgee {
  libellesTranches: LibellesTranches
  lignes: LigneBalanceAgee[]
  sousTotaux: (CompteurDossiers & { cabinetId: string | null })[]
  total: CompteurDossiers
  /**
   * Mention à écrire sous la balance quand un dossier d'un mandat archivé sans date d'archivage en est écarté
   * (statut-mandat.mentionArchivesExclus, décision du 20/11/2026, partie C, F33) ; absente : aucune.
   */
  mention?: string
}

const MOIS_PAR_PERIODE: Record<Exclude<PeriodiciteAnalyse, 'trente_jours'>, number> = { mensuelle: 1, trimestre: 3, annee: 12 }

/** Périodes entières écoulées depuis l'ouverture (bornées à 3) ; les mois se comptent du jour d'ouverture, sans dérive. */
function periodesEcoulees(ouvertLe: string, reference: string, periodicite: PeriodiciteAnalyse): number {
  if (periodicite === 'trente_jours') return Math.min(3, Math.floor(ecartJours(ouvertLe, reference) / 30))
  const mois = MOIS_PAR_PERIODE[periodicite]
  let periodes = 0
  while (periodes < 3 && ajouterMois(ouvertLe, (periodes + 1) * mois) <= reference) periodes++
  return periodes
}

const compteurVide = (): CompteurDossiers => ({ tous: 0, enCours: 0, tranches: [0, 0, 0, 0] })

const cumuler = (cible: CompteurDossiers, source: CompteurDossiers): void => {
  cible.tous += source.tous
  cible.enCours += source.enCours
  source.tranches.forEach((n, i) => (cible.tranches[i] += n))
}

/** Tri des lignes : les valeurs absentes (cabinet ou collaborateur non renseigné) en dernier. */
const nullEnDernier = (a: string | null, b: string | null): number => {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a.localeCompare(b)
}

/** Dates du dossier valides ; une clôture ne peut précéder l'ouverture. */
function controlerDossier(dossier: DossierOuvert): void {
  verifierDate(dossier.ouvertLe, `Date d'ouverture du dossier ${dossier.id}`)
  if (dossier.closLe === null) return
  verifierDate(dossier.closLe, `Date de clôture du dossier ${dossier.id}`)
  if (dossier.closLe < dossier.ouvertLe)
    throw new Error(`Dossier ${dossier.id} : clôture (${dossier.closLe}) antérieure à l'ouverture (${dossier.ouvertLe}).`)
}

/** Collaborateur auquel le dossier est rattaché : titulaire du rôle sur le mandat, ou responsable de la fiche. */
const collaborateurRattache = (
  dossier: DossierOuvert,
  affectation: AffectationMandat | undefined,
  rattachement: RattachementAnalyse,
): string | null =>
  rattachement === 'responsable_fiche' ? dossier.responsableFicheId : (affectation?.[CHAMP_ROLE[rattachement]] ?? null)

/** Sous-totaux par cabinet (dans l'ordre des lignes) et total général. */
function totaliser(lignes: LigneBalanceAgee[]): Pick<BalanceAgee, 'sousTotaux' | 'total'> {
  const sousTotaux: BalanceAgee['sousTotaux'] = []
  const total = compteurVide()
  for (const ligne of lignes) {
    let sousTotal = sousTotaux.find((s) => s.cabinetId === ligne.cabinetId)
    if (!sousTotal) {
      sousTotal = { cabinetId: ligne.cabinetId, ...compteurVide() }
      sousTotaux.push(sousTotal)
    }
    cumuler(sousTotal, ligne)
    cumuler(total, ligne)
  }
  return { sousTotaux, total }
}

/**
 * Décision du 20/11/2026 (partie C, F33) : mention sous la balance quand un dossier ouvert à la date de référence, dans
 * les cabinets retenus, est écarté parce que son mandat est « Archivé » sans date d'archivage.
 */
function mentionDeLaBalance(
  dossiers: readonly DossierOuvert[],
  archivesSansDate: ReadonlySet<string>,
  parMandat: ReadonlyMap<string, AffectationMandat>,
  { dateReference, cabinets }: { dateReference: string; cabinets?: (string | null)[] },
): Pick<BalanceAgee, 'mention'> {
  const retenu = (mandatId: string): boolean => cabinets === undefined || cabinets.includes(parMandat.get(mandatId)?.cabinetId ?? null)
  const ecarte = dossiers.some((d) => d.mandatId !== null && d.ouvertLe <= dateReference && archivesSansDate.has(d.mandatId) && retenu(d.mandatId))
  return ecarte ? { mention: mentionArchivesExclus(dateReference) } : {}
}

/**
 * « Suivi des éléments en cours » : par cabinet et collaborateur, les dossiers ouverts à la date de référence, puis
 * ceux en cours par ancienneté ; sous-total par cabinet, total général. Un dossier ouvert après la date est ignoré, comme
 * celui d'un mandat Prospect ou Archivé (point 55) ; un mandat en clôture reste compté. F33 : un mandat archivé après la
 * date de référence (archiveLe) y est encore compté ; archivé sans date, il est écarté avec une mention.
 */
export function balanceAgee(
  dossiers: DossierOuvert[],
  affectations: AffectationMandat[],
  {
    rattachement,
    periodicite,
    dateReference,
    cabinets,
  }: { rattachement: RattachementAnalyse; periodicite: PeriodiciteAnalyse; dateReference: string; cabinets?: (string | null)[] },
): BalanceAgee {
  verifierDate(dateReference)
  const parMandat = new Map(affectations.map((a) => [a.mandatId, a]))
  const { horsSuivi, archivesSansDate } = bilanStatutsMandats(affectations, { dateReference })
  const cabinetsRetenus = cabinets ? new Set(cabinets) : null
  const lignes = new Map<string, LigneBalanceAgee>()
  for (const dossier of dossiers) {
    controlerDossier(dossier)
    if (dossier.ouvertLe > dateReference || mandatHorsSuivi(dossier.mandatId, horsSuivi)) continue
    const affectation = dossier.mandatId === null ? undefined : parMandat.get(dossier.mandatId)
    const cabinetId = affectation?.cabinetId ?? null
    if (cabinetsRetenus && !cabinetsRetenus.has(cabinetId)) continue
    const collaborateurId = collaborateurRattache(dossier, affectation, rattachement)
    const cle = JSON.stringify([cabinetId, collaborateurId])
    const ligne = lignes.get(cle) ?? { cabinetId, collaborateurId, ...compteurVide() }
    lignes.set(cle, ligne)
    ligne.tous++
    if (dossier.closLe !== null && dossier.closLe <= dateReference) continue
    ligne.enCours++
    ligne.tranches[periodesEcoulees(dossier.ouvertLe, dateReference, periodicite)]++
  }
  const triees = [...lignes.values()].sort(
    (a, b) => nullEnDernier(a.cabinetId, b.cabinetId) || nullEnDernier(a.collaborateurId, b.collaborateurId),
  )
  const [t1, t2, t3, t4] = LIBELLES_TRANCHES[periodicite]
  return {
    libellesTranches: [t1, t2, t3, t4],
    lignes: triees,
    ...totaliser(triees),
    ...mentionDeLaBalance(dossiers, archivesSansDate, parMandat, { dateReference, cabinets }),
  }
}
