import {
  ajouterJours,
  ajouterMois,
  composerDateIso,
  decomposerDateIso,
  estAnneeImprobable,
  estDateIsoValide,
  joursDansMois,
  verifierAujourdhui,
} from '@/lib/administrateur-judiciaire/domain/dates'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import {
  CATEGORIES_ELEMENT,
  QUALIFICATIONS_ELEMENT,
  categorieDe,
  estFacturable,
  htParCategorie,
  montantFixePour,
  qualificationDe,
  totalElement,
  type CategorieElement,
  type ElementAFacturer,
  type FactureHonoraires,
  type QualificationElement,
  type TotauxElement,
} from '@/lib/administrateur-judiciaire/domain/honoraires-facturation'
import {
  CADRES_REMUNERATION_SINISTRE,
  type CadreRemunerationSinistre,
  type SoldeHonorairesSinistre,
} from '@/lib/administrateur-judiciaire/domain/honoraires-sinistre'
import {
  SEUIL_LOTS_REMUNERATION_PAR_LE_JUGE,
  droitsTaxes,
  montantsFixesPar,
  verifierNombreDeLots,
  type MandatRemunere,
  type MontantsFixes,
  type OrdonnanceRemuneration,
  type TypeOrdonnanceRemuneration,
} from '@/lib/administrateur-judiciaire/domain/ordonnances-remuneration'
import { lireStatutMandat } from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { portefeuille, ROLES_MANDAT, type AffectationMandat } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'
import type { StatutMandat } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Tableau des honoraires (point 67 du bilan 2) : état des éléments d'honoraires d'une période, regroupés par mandat ou
 * par responsable du mandat, cumulés par qualification et, pour les facturables, par étape du cycle, par catégorie
 * (rémunération ou frais) et par destinataire.
 * Fonctions pures, montants en CENTIMES ENTIERS (totalElement), dates ISO, sans écran ni table.
 *
 * Sources Gestéam :
 * - 🟢 Tranche 43 § 13 : entrée « 8 - Tableau des honoraires », écran de paramètres d'une édition, fermé sans rien
 *   exécuter. Paramètres : Source · Cabinet · Compte du / au · Libellé · « Pas de mandat exclu » · Collaborateur ·
 *   Période (mois précédent par défaut) · Regroupement Mandat / Responsable · « Liste de contrôle » · « Produire une
 *   liste de … » · Titre · Test. 🔵 C'est l'état de contrôle mensuel des honoraires. ⚪ Les colonnes du résultat n'ont
 *   pas été observées : celles d'ici sont déduites des deux axes de l'élément (🔵).
 * - 🟢 Tranche 43 § 13 : Statut d'un élément (À facturer · Non facturé · Facturé · Imputé · Non imputé) et Traitement
 *   (Facturable · Offert · Contrôle coûts). 🔵 D'où trois étapes disjointes du cycle : « A facturer », « Facturé, non
 *   imputé » et « Imputé » ; un élément est imputé quand sa facture l'est (cycle de la facture, tranche 27).
 * - 🟢 Tranche 27 : l'entrée 8 est sous Syndic → Finances → Honoraires → 1 Honoraires de GESTION ; la recherche des
 *   éléments a un critère « Collaborateur + Portefeuille ». 🔵 Le filtre Collaborateur retient les mandats de son
 *   portefeuille (les trois rôles de RolesMandat, suivi-a-faire.ts) ; le regroupement Responsable lit le responsable
 *   du mandat. Un mandat sans responsable, ou absent des affectations, forme la ligne « null », en dernier.
 * - 🔵 Les offerts et le contrôle des coûts sont valorisés au prix de l'élément, à part des facturables ; seuls les
 *   facturables ont une étape du cycle, une catégorie et un destinataire.
 * - 🟢 Tranche 27 : la facture d'honoraires a un Type, « Facture » ou « Remboursement de frais » ; le plan observé lie
 *   62111 ↔ 901 « HONORAIRES ADMINSTRATEUR PROV » et 62120 ↔ 951 « DEBOURS ». 🔵 Gestéam sépare donc la rémunération
 *   et les frais : d'où les facturables par catégorie (categorieDe, honoraires-facturation.ts), rémunération (Vacations,
 *   Honoraires, Prestations) et frais (timbre, AR, copie, envois, diffuseurs) à part.
 *
 * Droit (relevé sur Légifrance) :
 * - Aucun texte lu n'impose un état mensuel des honoraires, ni un regroupement par responsable. Administration
 *   provisoire : le président du tribunal judiciaire fixe chaque année les acomptes « sur justification des diligences
 *   accomplies et au vu d'un compte provisoire détaillé des émoluments » (D. 1967 art. 61-1-5, II), et arrête la
 *   rémunération en fin de mission (III), le cas échéant « en considération des frais engagés, des prestations
 *   effectuées et de leur efficacité » (III, al. 2, qui ne joue que lorsque les droits proportionnels des art. 11 à 13
 *   de l'arrêté du 8 octobre 2015 dépassent 75 000 € HT : arrêté, art. 15 ; correction de J67, R5). 🔵 La période est
 *   libre (du / au), pour qu'un tableau puisse couvrir
 *   l'année de ce compte ; le mois précédent n'est que le défaut Gestéam. 🔵 Le tableau n'est pas ce compte : le texte
 *   parle d'émoluments, et un timbre ou un AR n'en est pas un. Les facturables par catégorie (facturablesParCategorie)
 *   séparent la rémunération des frais ; le compte ne reprend que les émoluments, les frais vont en annexe (J67, R5,
 *   ci-dessous).
 * - 🟢 L'administrateur provisoire exécute personnellement sa mission ; un tiers qui l'assiste est rétribué sur sa
 *   rémunération (L. 1965 art. 29-1, I, al. 2). 🔵 Le regroupement par responsable est un contrôle interne.
 * - 🟢 Règles professionnelles des AJ (arrêté du 18 juillet 2018, règle 810.4) : « un tableau de contrôle des
 *   émoluments » par affaire. 🔵 C'est le regroupement par mandat.
 * - 🟢 Les frais et honoraires du syndic afférents aux prestations faites au profit d'un copropriétaire sont à sa seule
 *   charge (L. 1965 art. 10-1, b ; contrat type, point 9). D'où le cumul des facturables par destinataire.
 * - 🟢 La désignation d'un AP met fin de plein droit au contrat de syndic (contrat type, point 10). 🔵 Par mandat, une
 *   ligne relève d'un seul régime ; par responsable, une ligne peut mêler syndic et administration provisoire.
 *
 * Décision du 17/11/2026 (registre des décisions juridiques, J67 : recommandations validées en bloc) :
 * - J67, R4 : par prudence, les règles 810.4, 900.2 et 900.3 valent en administration provisoire. Elles « régissent
 *   l'activité de tous » les AJ et leurs missions de C. com. L. 811-1 ; la loi impose à l'administrateur provisoire non
 *   AJ « les mêmes obligations que celles qui s'imposent aux administrateurs judiciaires » (L. 1965 art. 29-1, III,
 *   dernier al.) ; le décret appelle « émoluments » sa rémunération (D. 1967 art. 61-1-5, II) et prévoit un compte rendu
 *   de fin de mission (art. 62-11, I, al. 2). suiviDesEmoluments tient, par mandat et par catégorie, les émoluments
 *   taxés (ordonnances d'acompte, de provision ou de fin de mission : ordonnances-remuneration.ts), le droit fixe, le
 *   perçu (factures imputées) et le restant à percevoir ; etatDeFinDeMission sort la synthèse par catégorie, les
 *   rétributions versées aux tiers (le tiers désigné par le juge pour assister l'administrateur, L. 1965 art. 29-1, I,
 *   al. 2) avec les ordonnances qui les ont fixées (règle 900.2), et le restant à percevoir (règle 900.3). Limites : les
 *   règles 900.x emploient le vocabulaire des procédures collectives, et l'arrêté n'a été lu qu'en version initiale.
 *   🔵 Les catégories sont celles du code (rémunération, frais), pas les droits du tarif (fixe, gestion courante,
 *   proportionnels, hors tarif), que les éléments ne portent pas. Enregistrement des ordonnances et des rétributions :
 *   à brancher (écrans : Frédéric).
 * - J67, R5 (recommandation L1-09) : administration provisoire, les frais (natures Timbre, AR, Copie, envois,
 *   diffuseurs) ne sont pas remboursés automatiquement au cabinet : le tarif ne parle que de droits fixes, de droits
 *   proportionnels et d'actes hors tarif (D. 1967 art. 61-1-5, I ; arrêté du 8 octobre 2015), et ne cite les frais que
 *   comme critère de fixation par le juge (arrêté, art. 3 et 8, III, dernier al. ; art. 15 et D. 1967 art. 61-1-5, III,
 *   al. 2, pour les seuls droits proportionnels au-delà de 75 000 € HT). Choix actuel confirmé : le tableau les cumule à
 *   part de la rémunération (facturablesParCategorie), sans rien en déduire. Ils ne sont jamais facturés sans une
 *   ordonnance qui les couvre (preparerFacture, J67, R3). Ils ne vont pas au compte provisoire détaillé des émoluments
 *   (61-1-5, II, qui ne vise que les émoluments) : ils iront dans son annexe « frais et débours exposés », demandés au
 *   juge avec la rémunération (Cass. 3e civ., 21 mai 2026, n° 24-20.377 ; Cass. 2e civ., 3 mars 2016, n° 15-12.129).
 *   L'annexe viendra avec le compte provisoire, qui n'existe pas encore dans le code. J72 (décision du
 *   18/11/2026) : (a) l'envoi de la mise en demeure ou d'une relance d'un copropriétaire en retard est une dépense du
 *   syndicat, payée sur la pièce du prestataire postal et imputée au copropriétaire (L. 1965 art. 10-1, a ; R6) : pas
 *   un élément facturable du cabinet ; sa trace éventuelle, en Contrôle coûts (etapes-courrier.ts), reste hors des
 *   facturables ; (b) les autres envois sont des frais du cabinet, comme ci-dessus : annexe « frais et débours »,
 *   payés en vertu de l'ordonnance (C. com. R. 814-27 ; R5), signalés « à présenter au juge » dans honoraires-sinistre.ts.
 *   Le tableau ne change pas.
 *
 * Partie C des questions ouvertes du code (pratique du cabinet ; recommandations acceptées le 20/11/2026) :
 * - Décision du 20/11/2026 (partie C, F3) : le compte provisoire détaillé des émoluments présenté au juge couvre, par
 *   défaut, l'année de mission, comptée depuis la date de désignation enregistrée sur le mandat, avec une période
 *   modifiable : periodeAnneeDeMission (année n, du / au) et anneeDeMissionAu (rang de l'année qui contient une date) ;
 *   toute autre période reste possible (du / au libres). Le tableau mensuel reste un contrôle interne
 *   (MENTION_TABLEAU_HONORAIRES) : periodeMoisPrecedent reste son défaut. Si le tribunal pratique l'année civile, on
 *   change le défaut. Fondements : aucun texte ne fixe la période ; le président fixe les acomptes « chaque année »
 *   (D. 1967 art. 61-1-5, II) ; l'administrateur rend compte « au moins une fois par an », le décret comptant « la
 *   première année de la mission » (art. 62-11, I) ; le tarif ne parle d'« année de gestion » que pour 2 à 15 lots
 *   (arrêté du 8 octobre 2015, art. 5, al. 2) ; aucun texte n'impose un état mensuel (la seule assiette mensuelle du
 *   tarif est le droit fixe de gestion courante, art. 5). Anniversaires comptés depuis la désignation (dates.ajouterMois) :
 *   une désignation du 29 février a son anniversaire le 28 février des années non bissextiles, comme le devis de la
 *   décision du 17/11/2026 (Q3). La date de désignation est la date de l'ordonnance enregistrée sur le mandat
 *   (MandatEnregistre.ordonnance ; dateOrdonnance du moteur de délais, construireContexteMandat), passée par l'appelant
 *   en ISO : jamais la date de création de la copropriété, que la vue prend à défaut de mandat (fusionnerCoproMandat).
 *   Désignation d'une année improbable (dates.estAnneeImprobable, faute de frappe) : aucune année de mission (null),
 *   comme les repères des sinistres. Le compte provisoire lui-même n'existe pas encore dans le code.
 *
 * Questions ouvertes :
 * - 🔴 (Frédéric) Sur quoi porte le tableau : la date de l'élément (choix actuel), celle de la facture ou celle de
 *   l'imputation ? Et sa source : les éléments (choix actuel), les factures, ou les comptes (critère « Compte du / au ») ?
 * - 🔴 (Frédéric ou le référent métier) Le regroupement « Responsable » vise-t-il le responsable du mandat (choix actuel, RolesMandat)
 *   ou le Collaborateur de la fiche élément (tranche 27) ? Est-il réservé au contrôle interne, sans jamais être présenté
 *   au juge (L. 1965 art. 29-1, I, al. 2) ? Faut-il y séparer syndic et administration provisoire ?
 * - 🔴 (Frédéric) Sens de « Pas de mandat exclu », « Liste de contrôle », « Produire une liste de … », Source, Cabinet
 *   et Libellé : non modélisés.
 * - Décision du 30/11/2026 (questions produit, F1) : statut du mandat (point 55, statut-mandat.ts). Le tableau garde
 *   tous les mandats, comme avant, avec ou sans filtre Collaborateur (portefeuille en portée « tous »), et le statut du
 *   mandat figure sur chaque ligne du regroupement Mandat (statutMandat, lu par statut-mandat.lireStatutMandat dans les
 *   affectations ; null : statut non transmis ou hors référentiel, ou regroupement Responsable). Un mandat « Archivé »
 *   reste sans alerte : ses honoraires datés de la période restent à contrôler, et en administration provisoire la
 *   rémunération est arrêtée « à l'issue de la mission » (D. 1967 art. 61-1-5, III). Un élément sur un mandat
 *   « Prospect » est signalé « à vérifier », sans blocage (signalements), avec le message : « Élément sur un mandat
 *   Prospect : vérifier que la désignation est reçue, puis passer le mandat En gestion. » Ce n'est pas forcément une
 *   erreur : l'administrateur provisoire perçoit le droit fixe « dès que la décision le désignant est portée à sa
 *   connaissance » (art. 61-1-5, I ; version en vigueur depuis le 01/01/2020, relu sur Légifrance le 02/12/2026).
 *   Aucun texte ne définit ces statuts (règle de gestion). Le sens de « Pas de mandat exclu » reste à relever
 *   (question précédente).
 * - Décision du 30/11/2026 (questions produit, F2) : le contrôle des coûts reste chiffré au prix de l'élément, dans un
 *   cumul à part (parQualification), jamais ajouté aux montants facturables. À l'écran, ce cumul porte le libellé
 *   « valeur indicative, non facturée » (LIBELLE_CUMUL_CONTROLE_COUTS ; aucun écran ne lit ce module à ce jour).
 * - 🔴 (Frédéric) Les échéances du scénario de gestion courante (echeancesScenario) entrent-elles dans le tableau ?
 *   Choix actuel : non, seuls les éléments.
 * - Décision du 30/11/2026 (questions produit, F4) : les déductions figurent au tableau dans des colonnes à part (brut,
 *   déductions par type, net : deductions), jamais en baissant un montant sans le dire, et seulement quand le fait qui
 *   fonde la déduction est enregistré ; les montants bruts ne changent pas. (a) Réduction de 25 % : arrêté du 8 octobre
 *   2015, art. 2 (version en vigueur depuis le 01/01/2020, relu sur Légifrance le 02/12/2026) : « en cas de succession de
 *   missions par le même professionnel », la rémunération HT du mandat ad hoc est réduite de 25 % ; si elle a déjà été
 *   arrêtée par ordonnance, la réduction « viendra en déduction de la rémunération à percevoir au titre de la mission
 *   d'administration provisoire ». D'où, sur le mandat, la donnée « mandat ad hoc précédent : oui / non » et son montant
 *   HT arrêté (MandatAdHocPrecedent, passée par l'appelant ; enregistrement : à brancher) : oui avec un montant arrêté,
 *   25 % de ce montant sont déduits ; oui sans montant arrêté, rien n'est déduit ici (la réduction porte alors sur la
 *   rémunération du mandat ad hoc elle-même) et le cas est signalé. 🔴 À confirmer par le référent métier : l'art. 2 vise
 *   la rémunération due « en application des dispositions de l'article 1er » (forfait de 2 à 499 lots) ; à 500 lots et
 *   plus, où l'ordonnance de désignation fixe les conditions de la rémunération du mandataire ad hoc (D. 1967
 *   art. 61-1-4, al. 2), la réduction est calculée comme la décision le dit et signalée « à confirmer ». (b) Sommes de
 *   l'assureur : déjà calculées par sinistre (honoraires-sinistre.soldeHonorairesSinistre : deductionCentimes sur le TTC,
 *   deductionHtEquivalentCentimes ; J67, R8), reportées par mandat ; sans équivalent HT (plusieurs taux de TVA), le net
 *   HT n'est pas calculé. Les soldes viennent avec le cadre dans lequel ils ont été calculés (cadreSinistres) : à 500
 *   lots et plus (cadre « rémunération fixée par le juge »), l'art. 14 de l'arrêté ne s'applique pas (art. 3) et la
 *   déduction est calculée et présentée au juge, sans être imposée (deduction_assureur_presentee_au_juge ; J67, R8) :
 *   elle reste retirée du net HT, à titre indicatif, et elle est signalée. (c) Les pénalités du contrat type (points
 *   6.1 et 6.2) : sans objet en administration provisoire (le contrat a pris fin, point 10) et pour le cabinet (F6 :
 *   pas de mandat de syndic ordinaire). (d) Signalée, jamais
 *   déduite : la mise à la charge du syndic, par ordonnance, de tout ou partie des frais de l'administration provisoire
 *   (L. 1965 art. 29-1, II, al. 2, version en vigueur depuis le 11/04/2024, relu le 02/12/2026). 🔵 Choix de codage, à
 *   valider : les déductions sont des faits du mandat, non datés ; elles sont reportées telles quelles sur la ligne du
 *   mandat quelle que soit la période (un net peut donc être négatif sur une période courte), et un mandat sans élément
 *   dans la période n'a pas de ligne ; brut = rémunération facturable de la ligne (les frais n'en sont pas) ; 25 %
 *   arrondis au centime, demi au-dessus. Conséquence (relecture du 02/12/2026) : le brut ne couvre que la période, la
 *   déduction vaut pour toute la mission ; le net d'un tableau ne se cumule pas avec celui d'une autre période (la même
 *   déduction y serait comptée de nouveau, et elle disparaît des périodes où le mandat n'a pas d'élément). Tant que
 *   la question n'est pas tranchée (dater chaque fait et ne le reporter que dans sa période, ou ne calculer les
 *   déductions que sur toute la mission), chaque mandat qui porte une déduction chiffrée reçoit le signalement
 *   « deductions_non_datees », sauf si l'appelant donne la période de la mission (periodeMission), que la mission est
 *   terminée et que la période du tableau la couvre en entier.
 *
 * Branchements à faire plus tard (fichiers hors de ce point) : etats-comptables.ts, « Tableau des honoraires » passe à
 * calcule: true (et son test) ; db/schema.ts, champ qualification de la future table des éléments ; écrans des
 * paramètres et du rendu (Frédéric).
 */

export const REGROUPEMENTS_TABLEAU_HONORAIRES = ['Mandat', 'Responsable'] as const
export type RegroupementTableauHonoraires = (typeof REGROUPEMENTS_TABLEAU_HONORAIRES)[number]
const REGROUPEMENTS_CONNUS: ReadonlySet<string> = new Set(REGROUPEMENTS_TABLEAU_HONORAIRES)

/** 🔵 Étapes disjointes du cycle d'un élément (statuts de la tranche 43 § 13). */
export const ETAPES_CYCLE_ELEMENT = ['A facturer', 'Facturé, non imputé', 'Imputé'] as const
export type EtapeCycleElement = (typeof ETAPES_CYCLE_ELEMENT)[number]

export interface CumulHonoraires {
  nombre: number
  htCentimes: number
  tvaCentimes: number
  ttcCentimes: number
}

export interface CumulDestinataire {
  destinataire: string
  cumul: CumulHonoraires
}

/**
 * Décision du 30/11/2026 (questions produit, F2) : libellé du cumul « Contrôle coûts » à l'écran (parQualification) :
 * la valeur du travail fait sans être facturé, chiffrée au prix de l'élément, jamais ajoutée aux montants facturables.
 */
export const LIBELLE_CUMUL_CONTROLE_COUTS = 'valeur indicative, non facturée'

/** Décision du 30/11/2026 (questions produit, F1) : message du signalement d'un élément sur un mandat « Prospect ». */
export const MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT =
  'Élément sur un mandat Prospect : vérifier que la désignation est reçue, puis passer le mandat En gestion.'

/**
 * F4, relecture du 02/12/2026 : message du signalement « deductions_non_datees ». Les faits qui fondent une déduction
 * ne sont pas datés : le tableau les reporte en entier, quelle que soit sa période.
 */
export const MESSAGE_DEDUCTIONS_NON_DATEES =
  "Déductions du mandat non datées : elles sont reportées en entier sur ce tableau, dont la période ne couvre pas toute la mission (ou dont la mission n'est pas précisée). " +
  "Ne pas cumuler ce net avec celui d'une autre période : la même déduction y serait comptée de nouveau."

/** Décision du 30/11/2026 (questions produit, F4) : types de déduction montrés au tableau, chacun dans sa colonne. */
export const TYPES_DEDUCTION_HONORAIRES = ['mandat_ad_hoc_precedent', 'assureur'] as const
export type TypeDeductionHonoraires = (typeof TYPES_DEDUCTION_HONORAIRES)[number]

/** Réduction en cas de succession de missions par le même professionnel (arrêté du 8 octobre 2015, art. 2). */
export const TAUX_REDUCTION_MANDAT_AD_HOC_PCT = 25

export const LIBELLES_DEDUCTIONS_HONORAIRES: Readonly<Record<TypeDeductionHonoraires, string>> = {
  mandat_ad_hoc_precedent: `Réduction de ${TAUX_REDUCTION_MANDAT_AD_HOC_PCT} % après un mandat ad hoc (arrêté du 8 octobre 2015, art. 2)`,
  assureur: "Sommes versées par l'assureur au titre des diligences d'un sinistre",
}

/**
 * Champ du mandat « mandat ad hoc précédent : oui / non » et son montant HT arrêté (F4). « Oui » : le même professionnel
 * a été mandataire ad hoc puis administrateur provisoire de la même copropriété. Donnée passée par l'appelant :
 * aucune table ne l'enregistre à ce jour.
 */
export type MandatAdHocPrecedent =
  | { precedent: false }
  | {
      precedent: true
      /** Rémunération HT du mandat ad hoc arrêtée par ordonnance du président, en centimes ; null : pas encore arrêtée. */
      montantHtArreteCentimes: number | null
      /** Lots définis au règlement de copropriété ou à l'état descriptif de division (comme le seuil de l'art. 3). */
      nbLots: number
    }

/** Faits enregistrés qui fondent les déductions d'un mandat (F4) ; sans fait, aucune déduction. */
export interface FaitsDeductionsMandat {
  mandatId: string
  mandatAdHocPrecedent?: MandatAdHocPrecedent
  /** Soldes des sinistres du mandat (honoraires-sinistre.soldeHonorairesSinistre) : la déduction de l'assureur y est déjà calculée. */
  soldesSinistres?: readonly Pick<SoldeHonorairesSinistre, 'deductionCentimes' | 'deductionHtEquivalentCentimes'>[]
  /**
   * Cadre de rémunération dans lequel ces soldes ont été calculés (celui passé à soldeHonorairesSinistre), attendu dès
   * qu'un solde est donné. « Rémunération fixée par le juge » (500 lots et plus) : la déduction de l'assureur est
   * calculée et présentée au juge, sans être imposée (J67, R8) ; elle est signalée.
   */
  cadreSinistres?: CadreRemunerationSinistre
  /**
   * Période de la mission : du jour de la désignation à la fin de la mission (null : mission en cours). Sert au seul
   * signalement « deductions_non_datees » : absente, ou mission que la période du tableau ne couvre pas en entier, le
   * signalement est fait.
   */
  periodeMission?: { du: string; au: string | null }
  /**
   * Ordonnance qui met à la charge du syndic tout ou partie des frais de l'administration provisoire (L. 1965
   * art. 29-1, II, al. 2) : signalée, jamais déduite. `montantCentimes` null : montant non précisé.
   */
  fraisImputesAuSyndic?: { ordonnance: string; montantCentimes: number | null } | null
}

/** Montant d'une déduction ; null : non calculé dans cette unité. */
export interface MontantDeduction {
  /** HT ; null pour l'assureur quand l'équivalent HT n'est pas calculable (plusieurs taux de TVA, J67, R8). */
  htCentimes: number | null
  /** TTC ; null pour la réduction de 25 %, que l'arrêté exprime hors taxe. */
  ttcCentimes: number | null
}

/** Décision du 30/11/2026 (questions produit, F4) : brut, déductions par type, net, dans des colonnes à part. */
export interface DeductionsHonoraires {
  /** Rémunération facturable de la ligne (facturablesParCategorie, « Rémunération »), inchangée ; les frais n'en sont pas. */
  brut: { htCentimes: number; ttcCentimes: number }
  parType: Record<TypeDeductionHonoraires, MontantDeduction>
  /** Somme HT des déductions ; null si l'une d'elles n'a pas d'équivalent HT. */
  totalHtCentimes: number | null
  /**
   * Brut HT moins les déductions HT ; null avec le total ; peut être négatif sur une période courte (faits du mandat,
   * non datés). Ne se cumule pas d'une période à l'autre : voir le signalement « deductions_non_datees ».
   */
  netHtCentimes: number | null
}

export const NATURES_SIGNALEMENT_TABLEAU_HONORAIRES = [
  'element_sur_mandat_prospect',
  'mandat_ad_hoc_sans_montant_arrete',
  'reduction_mandat_ad_hoc_a_confirmer',
  'deduction_assureur_presentee_au_juge',
  'frais_imputes_au_syndic',
  'deductions_non_datees',
] as const
export type NatureSignalementTableauHonoraires = (typeof NATURES_SIGNALEMENT_TABLEAU_HONORAIRES)[number]

/** Signalement du tableau : jamais bloquant (F1, F4). */
export interface SignalementTableauHonoraires {
  nature: NatureSignalementTableauHonoraires
  niveau: 'a_verifier' | 'a_confirmer' | 'a_signaler'
  mandatId: string
  /** L'élément visé (F1) ; null pour un signalement qui porte sur le mandat (F4). */
  elementId: string | null
  message: string
}

export interface CumulsHonoraires {
  /**
   * Tous les éléments, par qualification : les offerts et le contrôle des coûts sont valorisés à part (F2 : au prix de
   * l'élément, jamais ajoutés aux facturables ; libellé du cumul « Contrôle coûts » : LIBELLE_CUMUL_CONTROLE_COUTS).
   */
  parQualification: Record<QualificationElement, CumulHonoraires>
  /** Éléments facturables seulement, par étape du cycle. */
  facturablesParEtape: Record<EtapeCycleElement, CumulHonoraires>
  /** Éléments facturables seulement, rémunération (émoluments, honoraires) et frais à part (categorieDe). */
  facturablesParCategorie: Record<CategorieElement, CumulHonoraires>
  /** Éléments facturables seulement, par destinataire (L. 1965 art. 10-1, b), dans l'ordre alphabétique. */
  facturablesParDestinataire: CumulDestinataire[]
  /** F4 : brut, déductions par type et net, à part ; les cumuls ci-dessus ne sont jamais diminués. */
  deductions: DeductionsHonoraires
}

export interface LigneTableauHonoraires extends CumulsHonoraires {
  /** Le mandat, ou le responsable du mandat ; null : mandat sans responsable ou sans affectation. */
  cle: string | null
  mandatIds: string[]
  /**
   * F1 : statut du mandat de la ligne (regroupement Mandat), lu dans les affectations ; null : statut non transmis ou
   * hors référentiel, ou regroupement Responsable (la ligne réunit plusieurs mandats).
   */
  statutMandat: StatutMandat | null
  /** Signalements non bloquants de la ligne (F1 : élément sur un mandat « Prospect » ; F4 : déductions). */
  signalements: SignalementTableauHonoraires[]
}

export interface ParametresTableauHonoraires {
  /** Bornes incluses, sur la date de l'élément (🔴 question). */
  du: string
  au: string
  regroupement: RegroupementTableauHonoraires
  /** Seuls les mandats de son portefeuille (les trois rôles) ; tous les mandats si absent. */
  collaborateurId?: string
}

/** Compléments facultatifs du tableau (décision du 30/11/2026, F4). */
export interface ComplementsTableauHonoraires {
  /** Faits enregistrés qui fondent des déductions, un par mandat au plus. */
  deductions?: readonly FaitsDeductionsMandat[]
}

export interface TableauHonoraires {
  du: string
  au: string
  regroupement: RegroupementTableauHonoraires
  collaborateurId: string | null
  lignes: LigneTableauHonoraires[]
  /** Somme des lignes. */
  total: CumulsHonoraires
  /** Tous les signalements des lignes, dans leur ordre : à afficher, jamais bloquants. */
  signalements: SignalementTableauHonoraires[]
}

/** 🟢 Période par défaut du tableau : le mois précédent, du premier au dernier jour. */
export function periodeMoisPrecedent(aujourdhui: string): { du: string; au: string } {
  verifierAujourdhui(aujourdhui)
  const { a, m } = decomposerDateIso(aujourdhui)
  const precedent = decomposerDateIso(ajouterMois(composerDateIso(a, m, 1), -1))
  return {
    du: composerDateIso(precedent.a, precedent.m, 1),
    au: composerDateIso(precedent.a, precedent.m, joursDansMois(precedent.a, precedent.m)),
  }
}

/**
 * Décision du 20/11/2026 (partie C, F3) : le tableau mensuel reste un contrôle interne ; le compte provisoire présenté
 * au juge couvre par défaut l'année de mission. Mention à afficher avec l'écran du tableau.
 */
export const MENTION_TABLEAU_HONORAIRES =
  "Tableau de contrôle interne du cabinet : ce n'est pas le compte provisoire détaillé des émoluments présenté au juge " +
  "(D. 1967 art. 61-1-5, II), qui couvre par défaut l'année de mission, comptée depuis la date de désignation."

function verifierDateDesignation(dateDesignation: string): void {
  if (!estDateIsoValide(dateDesignation)) throw new Error(`Date de désignation invalide (${dateDesignation}) : AAAA-MM-JJ attendu.`)
}

/**
 * Année de mission n (décision du 20/11/2026, partie C, F3), période par défaut du compte provisoire : du (n − 1)-ième
 * anniversaire de la désignation (la désignation elle-même pour n = 1) à la veille du n-ième. Chaque anniversaire est
 * compté depuis la désignation (dates.ajouterMois) : les années se suivent sans trou ni chevauchement. Null : désignation
 * d'une année improbable (dates.estAnneeImprobable, faute de frappe), aucune période n'en part (depuis le 01/06/9999, le
 * premier anniversaire tombait en l'an 10000, hors du calendrier ISO) ; la date est à corriger.
 */
export function periodeAnneeDeMission(dateDesignation: string, n: number): { du: string; au: string } | null {
  verifierDateDesignation(dateDesignation)
  if (!Number.isInteger(n) || n < 1) throw new Error(`Année de mission invalide (${n}) : entier à partir de 1 attendu.`)
  if (estAnneeImprobable(dateDesignation)) return null
  return { du: ajouterMois(dateDesignation, 12 * (n - 1)), au: ajouterJours(ajouterMois(dateDesignation, 12 * n), -1) }
}

/**
 * Rang de l'année de mission qui contient `date` (décision du 20/11/2026, partie C, F3) ; avant la désignation : refus.
 * Null : désignation ou date d'une année improbable (dates.estAnneeImprobable, faute de frappe), aucun rang n'en part.
 */
export function anneeDeMissionAu(dateDesignation: string, date: string): number | null {
  verifierDateDesignation(dateDesignation)
  if (!estDateIsoValide(date)) throw new Error(`Date invalide (${date}) : AAAA-MM-JJ attendu.`)
  if (estAnneeImprobable(dateDesignation) || estAnneeImprobable(date)) return null
  if (date < dateDesignation) throw new Error(`Date ${date} antérieure à la désignation (${dateDesignation}) : hors de la mission.`)
  const ecartAnnees = decomposerDateIso(date).a - decomposerDateIso(dateDesignation).a
  return date >= ajouterMois(dateDesignation, 12 * ecartAnnees) ? ecartAnnees + 1 : ecartAnnees
}

/** Éléments des factures imputées. */
export function elementsImputes(factures: readonly FactureHonoraires[]): Set<string> {
  return new Set(factures.filter((f) => f.statut === 'Imputée').flatMap((f) => f.lignes.map((l) => l.elementId)))
}

export function etapeCycleElement(element: ElementAFacturer, imputes: ReadonlySet<string>): EtapeCycleElement {
  if (element.statut === 'A facturer') return 'A facturer'
  return imputes.has(element.id) ? 'Imputé' : 'Facturé, non imputé'
}

const cumulVide = (): CumulHonoraires => ({ nombre: 0, htCentimes: 0, tvaCentimes: 0, ttcCentimes: 0 })

const ajouterAuCumul = (cumul: CumulHonoraires, totaux: TotauxElement): CumulHonoraires => ({
  nombre: cumul.nombre + 1,
  htCentimes: cumul.htCentimes + totaux.htCentimes,
  tvaCentimes: cumul.tvaCentimes + totaux.tvaCentimes,
  ttcCentimes: cumul.ttcCentimes + totaux.ttcCentimes,
})

const cumulsVides = <C extends string>(cles: readonly C[]): Record<C, CumulHonoraires> =>
  Object.fromEntries(cles.map((cle) => [cle, cumulVide()])) as Record<C, CumulHonoraires>

/** Cumuls d'une ligne ou du total, propres au calcul (jamais rendus tels quels). */
interface Accumulateur {
  mandatIds: Set<string>
  /** Éléments accumulés, dans l'ordre reçu (F1 : signalement par élément). */
  elements: { id: string; mandatId: string }[]
  parQualification: Record<QualificationElement, CumulHonoraires>
  facturablesParEtape: Record<EtapeCycleElement, CumulHonoraires>
  facturablesParCategorie: Record<CategorieElement, CumulHonoraires>
  parDestinataire: Map<string, CumulHonoraires>
}

const accumulateurVide = (): Accumulateur => ({
  mandatIds: new Set(),
  elements: [],
  parQualification: cumulsVides(QUALIFICATIONS_ELEMENT),
  facturablesParEtape: cumulsVides(ETAPES_CYCLE_ELEMENT),
  facturablesParCategorie: cumulsVides(CATEGORIES_ELEMENT),
  parDestinataire: new Map(),
})

function accumuler(accumulateur: Accumulateur, element: ElementAFacturer, imputes: ReadonlySet<string>): void {
  const totaux = totalElement(element)
  const qualification = qualificationDe(element)
  accumulateur.mandatIds.add(element.mandatId)
  accumulateur.elements.push({ id: element.id, mandatId: element.mandatId })
  accumulateur.parQualification[qualification] = ajouterAuCumul(accumulateur.parQualification[qualification], totaux)
  if (!estFacturable(element)) return
  const etape = etapeCycleElement(element, imputes)
  accumulateur.facturablesParEtape[etape] = ajouterAuCumul(accumulateur.facturablesParEtape[etape], totaux)
  const categorie = categorieDe(element)
  accumulateur.facturablesParCategorie[categorie] = ajouterAuCumul(accumulateur.facturablesParCategorie[categorie], totaux)
  const parDestinataire = accumulateur.parDestinataire.get(element.destinataire) ?? cumulVide()
  accumulateur.parDestinataire.set(element.destinataire, ajouterAuCumul(parDestinataire, totaux))
}

const comparerTextes = (a: string, b: string): number => a.localeCompare(b, 'fr')

/** Clés croissantes, null en dernier. */
function comparerCles(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return comparerTextes(a, b)
}

function cumulsDe(accumulateur: Accumulateur, faits: ReadonlyMap<string, FaitsControles>): CumulsHonoraires {
  return {
    parQualification: accumulateur.parQualification,
    facturablesParEtape: accumulateur.facturablesParEtape,
    facturablesParCategorie: accumulateur.facturablesParCategorie,
    facturablesParDestinataire: [...accumulateur.parDestinataire.entries()]
      .sort(([a], [b]) => comparerTextes(a, b))
      .map(([destinataire, cumul]) => ({ destinataire, cumul })),
    deductions: deductionsDe(accumulateur, faits),
  }
}

// ─── Déductions (décision du 30/11/2026, questions produit, F4) ─────────────────────────────

/** Faits d'un mandat, contrôlés et chiffrés : ce que le tableau reporte, et ce qu'il signale. */
interface FaitsControles {
  /** 25 % du montant HT arrêté du mandat ad hoc ; 0 sans fait enregistré. */
  reductionAdHocHtCentimes: number
  assureurTtcCentimes: number
  /** null : l'un des soldes n'a pas d'équivalent HT. */
  assureurHtCentimes: number | null
  signalements: SignalementTableauHonoraires[]
}

const FONDEMENT_REDUCTION_AD_HOC = 'arrêté du 8 octobre 2015, art. 2'

function verifierCentimes(valeur: number, quoi: string): void {
  if (!Number.isSafeInteger(valeur) || valeur < 0) throw new Error(`${quoi} invalide (${valeur}) : centimes entiers positifs ou nuls attendus.`)
}

/** Réduction de 25 % et ses signalements, pour un mandat dont le champ « mandat ad hoc précédent » est renseigné. */
function reductionApresMandatAdHoc(mandatId: string, fait: MandatAdHocPrecedent | undefined): Pick<FaitsControles, 'reductionAdHocHtCentimes' | 'signalements'> {
  if (fait === undefined) return { reductionAdHocHtCentimes: 0, signalements: [] }
  if (!fait.precedent) {
    if ('montantHtArreteCentimes' in fait && fait.montantHtArreteCentimes != null)
      throw new Error(`Mandat ${mandatId} : mandat ad hoc précédent « non », mais un montant arrêté est donné ; corriger l'un ou l'autre.`)
    return { reductionAdHocHtCentimes: 0, signalements: [] }
  }
  verifierNombreDeLots(fait.nbLots)
  const signalement = (nature: NatureSignalementTableauHonoraires, niveau: SignalementTableauHonoraires['niveau'], message: string) => ({
    nature,
    niveau,
    mandatId,
    elementId: null,
    message,
  })
  if (fait.montantHtArreteCentimes === null)
    return {
      reductionAdHocHtCentimes: 0,
      signalements: [
        signalement(
          'mandat_ad_hoc_sans_montant_arrete',
          'a_verifier',
          'Mandat ad hoc précédent sans montant HT arrêté : aucune déduction calculée. Tant que la rémunération du mandat ad hoc ' +
            `n'est pas arrêtée par ordonnance, la réduction de ${TAUX_REDUCTION_MANDAT_AD_HOC_PCT} % porte sur cette rémunération elle-même ; une fois ` +
            `arrêtée, saisir son montant HT : la réduction se déduit alors de la rémunération d'administration provisoire (${FONDEMENT_REDUCTION_AD_HOC}).`,
        ),
      ],
    }
  verifierCentimes(fait.montantHtArreteCentimes, `Mandat ${mandatId} : montant HT arrêté du mandat ad hoc`)
  const reductionAdHocHtCentimes = Math.round((fait.montantHtArreteCentimes * TAUX_REDUCTION_MANDAT_AD_HOC_PCT) / 100)
  if (fait.nbLots < SEUIL_LOTS_REMUNERATION_PAR_LE_JUGE) return { reductionAdHocHtCentimes, signalements: [] }
  return {
    reductionAdHocHtCentimes,
    signalements: [
      signalement(
        'reduction_mandat_ad_hoc_a_confirmer',
        'a_confirmer',
        `Réduction de ${TAUX_REDUCTION_MANDAT_AD_HOC_PCT} % après un mandat ad hoc, copropriété de ${SEUIL_LOTS_REMUNERATION_PAR_LE_JUGE} lots et plus : à confirmer. ` +
          `Le texte vise la rémunération du mandat ad hoc due « en application des dispositions de l'article 1er » (forfait de 2 à 499 lots, ` +
          `${FONDEMENT_REDUCTION_AD_HOC}) ; au-delà, l'ordonnance de désignation en fixe les conditions (D. 1967 art. 61-1-4, al. 2).`,
      ),
    ],
  }
}

/** Cadre des soldes de sinistres du mandat, contrôlé ; null sans solde. Refus : soldes sans cadre, cadre inconnu. */
function cadreDesSoldes(mandatId: string, fait: FaitsDeductionsMandat): CadreRemunerationSinistre | null {
  const cadre = fait.cadreSinistres
  if (cadre !== undefined && !(CADRES_REMUNERATION_SINISTRE as readonly string[]).includes(cadre))
    throw new Error(`Mandat ${mandatId} : cadre de rémunération des sinistres inconnu : « ${cadre} ».`)
  if ((fait.soldesSinistres ?? []).length === 0) return null
  if (cadre === undefined)
    throw new Error(
      `Mandat ${mandatId} : cadre de rémunération des sinistres attendu avec les soldes (celui passé à soldeHonorairesSinistre) : ` +
        "à 500 lots et plus, la déduction de l'assureur est présentée au juge, sans être imposée (J67, R8).",
    )
  return cadre
}

/** F4 (b), J67, R8 : à 500 lots et plus, la déduction de l'assureur est calculée et présentée au juge, sans être imposée. */
function signalementAssureurPresenteAuJuge(mandatId: string): SignalementTableauHonoraires {
  return {
    nature: 'deduction_assureur_presentee_au_juge',
    niveau: 'a_signaler',
    mandatId,
    elementId: null,
    message:
      `Sommes de l'assureur, copropriété de ${SEUIL_LOTS_REMUNERATION_PAR_LE_JUGE} lots et plus : la déduction est calculée et présentée au juge, sans être imposée ` +
      "(arrêté du 8 octobre 2015, art. 3 : l'art. 14 ne s'applique pas ; J67, R8). Le net HT de ce tableau la retire à titre indicatif.",
  }
}

/** La période du tableau couvre-t-elle toute la mission ? Non sans période de mission, ou si la mission est en cours. */
function couvreTouteLaMission(mandatId: string, mission: FaitsDeductionsMandat['periodeMission'], periode: { du: string; au: string }): boolean {
  if (mission === undefined) return false
  if (!estDateIsoValide(mission.du)) throw new Error(`Mandat ${mandatId} : début de la mission invalide (${mission.du}) : AAAA-MM-JJ attendu.`)
  if (mission.au === null) return false
  if (!estDateIsoValide(mission.au)) throw new Error(`Mandat ${mandatId} : fin de la mission invalide (${mission.au}) : AAAA-MM-JJ attendu.`)
  if (mission.au < mission.du) throw new Error(`Mandat ${mandatId} : période de la mission invalide : du ${mission.du} au ${mission.au}.`)
  return periode.du <= mission.du && periode.au >= mission.au
}

/** Refus : montant de déduction de l'assureur ou équivalent HT invalide. */
function verifierSoldesSinistres(mandatId: string, soldes: NonNullable<FaitsDeductionsMandat['soldesSinistres']>): void {
  for (const solde of soldes) {
    verifierCentimes(solde.deductionCentimes, `Mandat ${mandatId} : déduction de l'assureur`)
    if (solde.deductionHtEquivalentCentimes !== null)
      verifierCentimes(solde.deductionHtEquivalentCentimes, `Mandat ${mandatId} : équivalent HT de la déduction de l'assureur`)
  }
}

/** Refus : ordonnance qui impute les frais au syndic sans référence, ou montant invalide. */
function verifierFraisImputes(mandatId: string, frais: { ordonnance: string; montantCentimes: number | null }): void {
  if (!frais.ordonnance.trim()) throw new Error(`Mandat ${mandatId} : référence de l'ordonnance qui impute les frais au syndic attendue.`)
  if (frais.montantCentimes !== null) verifierCentimes(frais.montantCentimes, `Mandat ${mandatId} : frais imputés au syndic`)
}

/** Total TTC des déductions de l'assureur, et total HT (null dès qu'un solde n'a pas d'équivalent HT). */
function totauxAssureur(soldes: NonNullable<FaitsDeductionsMandat['soldesSinistres']>): { assureurTtcCentimes: number; assureurHtCentimes: number | null } {
  const equivalents = soldes.map((solde) => solde.deductionHtEquivalentCentimes)
  return {
    assureurTtcCentimes: soldes.reduce((s, solde) => s + solde.deductionCentimes, 0),
    assureurHtCentimes: equivalents.every((ht): ht is number => ht !== null) ? equivalents.reduce((s, ht) => s + ht, 0) : null,
  }
}

/**
 * Faits contrôlés, par mandat, pour un tableau de la période donnée. Refus : mandat vide ou cité deux fois, montant ou
 * nombre de lots invalides, soldes de sinistres sans leur cadre, période de mission invalide. Signalements, dans
 * l'ordre : réduction après un mandat ad hoc, assureur à 500 lots et plus, frais imputés au syndic, déductions non datées.
 */
function faitsParMandat(faits: readonly FaitsDeductionsMandat[], periode: { du: string; au: string }): Map<string, FaitsControles> {
  const parMandat = new Map<string, FaitsControles>()
  for (const fait of faits) {
    const mandatId = fait.mandatId.trim()
    if (!mandatId) throw new Error('Déductions : identifiant du mandat attendu.')
    if (parMandat.has(mandatId)) throw new Error(`Déductions : mandat ${mandatId} cité deux fois.`)
    const { reductionAdHocHtCentimes, signalements } = reductionApresMandatAdHoc(mandatId, fait.mandatAdHocPrecedent)
    const soldes = fait.soldesSinistres ?? []
    verifierSoldesSinistres(mandatId, soldes)
    const cadre = cadreDesSoldes(mandatId, fait)
    const { assureurTtcCentimes, assureurHtCentimes } = totauxAssureur(soldes)
    const frais = fait.fraisImputesAuSyndic ?? null
    if (frais !== null) verifierFraisImputes(mandatId, frais)
    const couverte = couvreTouteLaMission(mandatId, fait.periodeMission, periode)
    const deductionChiffree = reductionAdHocHtCentimes > 0 || assureurTtcCentimes > 0
    parMandat.set(mandatId, {
      reductionAdHocHtCentimes,
      assureurTtcCentimes,
      assureurHtCentimes,
      signalements: [
        ...signalements,
        ...(cadre === 'remuneration_fixee_par_le_juge' && assureurTtcCentimes > 0 ? [signalementAssureurPresenteAuJuge(mandatId)] : []),
        ...(frais === null ? [] : [signalementFraisImputesAuSyndic(mandatId, frais)]),
        ...(deductionChiffree && !couverte ? [signalementDeductionsNonDatees(mandatId)] : []),
      ],
    })
  }
  return parMandat
}

/**
 * F4, relecture du 02/12/2026 : les déductions d'un mandat ne sont pas datées ; reportées en entier sur un tableau qui
 * ne couvre pas toute la mission, elles seraient comptées de nouveau en cumulant les nets de plusieurs périodes.
 */
function signalementDeductionsNonDatees(mandatId: string): SignalementTableauHonoraires {
  return { nature: 'deductions_non_datees', niveau: 'a_verifier', mandatId, elementId: null, message: MESSAGE_DEDUCTIONS_NON_DATEES }
}

/** F4 (d) : imputation de frais au syndic par ordonnance : signalée, jamais déduite de la rémunération du cabinet. */
function signalementFraisImputesAuSyndic(mandatId: string, frais: { ordonnance: string; montantCentimes: number | null }): SignalementTableauHonoraires {
  const montant = frais.montantCentimes === null ? 'montant non précisé' : euros(frais.montantCentimes)
  return {
    nature: 'frais_imputes_au_syndic',
    niveau: 'a_signaler',
    mandatId,
    elementId: null,
    message:
      `${frais.ordonnance.trim()} : tout ou partie des frais de l'administration provisoire mis à la charge du syndic (${montant} ; ` +
      'L. 1965 art. 29-1, II, al. 2). À signaler ; rien n’est déduit de la rémunération dans ce tableau.',
  }
}

/** Brut, déductions par type et net des mandats de la ligne (ou du total) : seuls les faits enregistrés comptent. */
function deductionsDe(accumulateur: Accumulateur, faits: ReadonlyMap<string, FaitsControles>): DeductionsHonoraires {
  const remuneration = accumulateur.facturablesParCategorie['Rémunération']
  const duMandat = [...accumulateur.mandatIds].flatMap((mandatId) => faits.get(mandatId) ?? [])
  const reduction = duMandat.reduce((s, f) => s + f.reductionAdHocHtCentimes, 0)
  const assureurTtc = duMandat.reduce((s, f) => s + f.assureurTtcCentimes, 0)
  const assureurHt = duMandat.reduce<number | null>((s, f) => (s === null || f.assureurHtCentimes === null ? null : s + f.assureurHtCentimes), 0)
  const totalHtCentimes = assureurHt === null ? null : reduction + assureurHt
  return {
    brut: { htCentimes: remuneration.htCentimes, ttcCentimes: remuneration.ttcCentimes },
    parType: {
      mandat_ad_hoc_precedent: { htCentimes: reduction, ttcCentimes: null },
      assureur: { htCentimes: assureurHt, ttcCentimes: assureurTtc },
    },
    totalHtCentimes,
    netHtCentimes: totalHtCentimes === null ? null : remuneration.htCentimes - totalHtCentimes,
  }
}

// ─── Statut du mandat (décision du 30/11/2026, questions produit, F1) ───────────────────────

/** Statut de chaque mandat affecté, lu par statut-mandat.ts ; absent ou hors référentiel : pas d'entrée. */
function statutsParMandat(affectations: readonly AffectationMandat[]): Map<string, StatutMandat> {
  const statuts = new Map<string, StatutMandat>()
  for (const { mandatId, statut } of affectations) {
    const lecture = lireStatutMandat(statut)
    if (lecture.etat === 'connu') statuts.set(mandatId, lecture.statut)
  }
  return statuts
}

/** Signalements d'une ligne : éléments sur un mandat « Prospect » (F1), puis déductions de ses mandats (F4). */
function signalementsDe(
  accumulateur: Accumulateur,
  statuts: ReadonlyMap<string, StatutMandat>,
  faits: ReadonlyMap<string, FaitsControles>,
): SignalementTableauHonoraires[] {
  const prospects = accumulateur.elements
    .filter((element) => statuts.get(element.mandatId) === 'Prospect')
    .map(
      (element): SignalementTableauHonoraires => ({
        nature: 'element_sur_mandat_prospect',
        niveau: 'a_verifier',
        mandatId: element.mandatId,
        elementId: element.id,
        message: MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT,
      }),
    )
  const deductions = [...accumulateur.mandatIds].sort(comparerTextes).flatMap((mandatId) => faits.get(mandatId)?.signalements ?? [])
  return [...prospects, ...deductions]
}

function verifierParametres({ du, au, regroupement, collaborateurId }: ParametresTableauHonoraires): void {
  for (const date of [du, au]) if (!estDateIsoValide(date)) throw new Error(`Date invalide (${date}) : AAAA-MM-JJ attendu.`)
  if (du > au) throw new Error(`Période invalide : du ${du} au ${au}.`)
  if (!REGROUPEMENTS_CONNUS.has(regroupement)) throw new Error(`Regroupement inconnu : « ${regroupement} ».`)
  if (collaborateurId?.trim() === '') throw new Error('Collaborateur : identifiant vide.')
}

/** Responsable de chaque mandat affecté ; un mandat affecté deux fois est refusé. */
function responsablesParMandat(affectations: readonly AffectationMandat[]): Map<string, string | null> {
  const responsables = new Map<string, string | null>()
  for (const { mandatId, responsableId } of affectations) {
    if (responsables.has(mandatId)) throw new Error(`Mandat ${mandatId} : affecté deux fois.`)
    responsables.set(mandatId, responsableId)
  }
  return responsables
}

/**
 * Mandats retenus : le portefeuille du collaborateur (les trois rôles), ou tous s'il n'est pas donné. Quel que soit le
 * statut du mandat (portée « tous », point 55) : les honoraires d'un mandat archivé, datés de la période, restent à
 * contrôler. Décision du 30/11/2026 (questions produit, F1) : tous les mandats sont gardés ; un mandat « Archivé »
 * reste sans alerte, un élément sur un mandat « Prospect » est signalé sans être écarté (signalementsDe).
 */
function filtreDesMandats(collaborateurId: string | null, affectations: readonly AffectationMandat[]): (mandatId: string) => boolean {
  if (collaborateurId === null) return () => true
  const mandats = portefeuille(collaborateurId, [...affectations], ROLES_MANDAT, 'tous')
  return (mandatId) => mandats.has(mandatId)
}

/**
 * Tableau des honoraires de la période : éléments datés du `du` au `au` inclus (et du portefeuille du collaborateur
 * s'il est donné), une ligne par mandat ou par responsable du mandat. `factures` sert à reconnaître les éléments
 * imputés ; sans elle, un élément facturé est « Facturé, non imputé ». Décisions du 30/11/2026 : chaque ligne du
 * regroupement Mandat porte le statut de son mandat, et un élément sur un mandat « Prospect » est signalé sans être
 * écarté (F1) ; `complements.deductions` donne les faits enregistrés qui fondent des déductions, montrées à part, sans
 * changer les montants bruts (F4). Ces faits ne sont pas datés : le net d'un tableau ne se cumule pas avec celui d'une
 * autre période (signalement « deductions_non_datees »).
 */
export function tableauDesHonoraires(
  elements: readonly ElementAFacturer[],
  affectations: readonly AffectationMandat[],
  parametres: ParametresTableauHonoraires,
  factures: readonly FactureHonoraires[] = [],
  complements: ComplementsTableauHonoraires = {},
): TableauHonoraires {
  verifierParametres(parametres)
  const { du, au, regroupement } = parametres
  const collaborateurId = parametres.collaborateurId ?? null
  const responsables = responsablesParMandat(affectations)
  const statuts = statutsParMandat(affectations)
  const faits = faitsParMandat(complements.deductions ?? [], { du, au })
  const mandatRetenu = filtreDesMandats(collaborateurId, affectations)
  const cleDe = (mandatId: string): string | null => (regroupement === 'Mandat' ? mandatId : (responsables.get(mandatId) ?? null))
  const imputes = elementsImputes(factures)
  const lignes = new Map<string | null, Accumulateur>()
  const total = accumulateurVide()
  for (const element of elements.filter((e) => e.date >= du && e.date <= au && mandatRetenu(e.mandatId))) {
    const cle = cleDe(element.mandatId)
    const ligne = lignes.get(cle) ?? accumulateurVide()
    lignes.set(cle, ligne)
    accumuler(ligne, element, imputes)
    accumuler(total, element, imputes)
  }
  const lignesTriees = [...lignes.entries()]
    .sort(([a], [b]) => comparerCles(a, b))
    .map(
      ([cle, accumulateur]): LigneTableauHonoraires => ({
        cle,
        mandatIds: [...accumulateur.mandatIds].sort(comparerTextes),
        statutMandat: regroupement === 'Mandat' && cle !== null ? (statuts.get(cle) ?? null) : null,
        signalements: signalementsDe(accumulateur, statuts, faits),
        ...cumulsDe(accumulateur, faits),
      }),
    )
  return {
    du,
    au,
    regroupement,
    collaborateurId,
    lignes: lignesTriees,
    total: cumulsDe(total, faits),
    signalements: lignesTriees.flatMap((ligne) => ligne.signalements),
  }
}

/** Émoluments d'une catégorie d'un mandat (J67, R4 ; règles professionnelles 810.4 et 900.3). Montants HT en centimes. */
export interface SuiviCategorieEmoluments {
  /** Fixé par les ordonnances (acomptes, provisions ; ou fin de mission, qui arrête tout), décision sur recours comprise. */
  taxeHtCentimes: number
  /** Droit fixe de l'AP de l'art. 29-1 sous 500 lots, dû sans ordonnance ; 0 dès que la fin de mission est rendue (🔵). */
  droitFixeHtCentimes: number
  /** HT des factures imputées. */
  percuHtCentimes: number
  /** Taxé + droit fixe − perçu ; négatif : perçu au-delà du taxé, à vérifier. */
  resteAPercevoirHtCentimes: number
}

export interface SuiviEmolumentsMandat {
  mandatId: string
  parCategorie: Record<CategorieElement, SuiviCategorieEmoluments>
  /** Ordonnances retenues pour le taxé (la seule fin de mission, quand elle est rendue). */
  ordonnanceIds: string[]
}

/**
 * Émoluments taxés, perçus et restant à percevoir d'un mandat, par catégorie (J67, R4) : taxé par toutes les ordonnances
 * rendues (droitsTaxes), perçu par les factures imputées du mandat (honoraires-facturation.ts, htParCategorie).
 */
export function suiviDesEmoluments(
  mandatId: string,
  mandat: MandatRemunere,
  ordonnances: readonly OrdonnanceRemuneration[],
  factures: readonly FactureHonoraires[],
): SuiviEmolumentsMandat {
  const droits = droitsTaxes(mandatId, mandat, ordonnances)
  const percu = htParCategorie(factures.filter((f) => f.mandatId === mandatId && f.statut === 'Imputée'))
  const suivi = (categorie: CategorieElement): SuiviCategorieEmoluments => {
    const fixe = montantFixePour(categorie, droits)
    const droitFixeHtCentimes = categorie === 'Rémunération' ? droits.droitFixeHtCentimes : 0
    return {
      taxeHtCentimes: fixe - droitFixeHtCentimes,
      droitFixeHtCentimes,
      percuHtCentimes: percu[categorie],
      resteAPercevoirHtCentimes: fixe - percu[categorie],
    }
  }
  return {
    mandatId,
    parCategorie: Object.fromEntries(CATEGORIES_ELEMENT.map((c) => [c, suivi(c)])) as Record<CategorieElement, SuiviCategorieEmoluments>,
    ordonnanceIds: droits.ordonnanceIds,
  }
}

/**
 * Rétribution d'un tiers désigné par le juge pour assister l'administrateur provisoire, payée sur sa rémunération
 * (L. 1965 art. 29-1, I, al. 2 ; règle professionnelle 900.2). Enregistrement : à brancher.
 */
export interface RetributionTiers {
  id: string
  mandatId: string
  /** Qualité du tiers (sa fonction dans la mission). */
  tiers: string
  date: string
  montantHtCentimes: number
  /** Référence de l'ordonnance qui l'a fixée ; null : aucune enregistrée (signalée). */
  ordonnance: string | null
}

export interface OrdonnanceDeLEtat {
  id: string
  type: TypeOrdonnanceRemuneration
  date: string
  /** Montants fixés, ou ceux de la décision sur le recours. */
  montants: MontantsFixes
  /** Retenue pour le taxé (une fin de mission rendue écarte les acomptes et les provisions). */
  retenue: boolean
}

/** État de fin de mission (J67, R4 ; règles professionnelles 900.2 et 900.3). */
export interface EtatFinDeMission {
  mandatId: string
  /** Synthèse par catégorie : taxé, droit fixe, perçu, restant à percevoir. */
  emoluments: Record<CategorieElement, SuiviCategorieEmoluments>
  /** Toutes les ordonnances du mandat, dans l'ordre reçu. */
  ordonnances: OrdonnanceDeLEtat[]
  retributionsTiers: RetributionTiers[]
  totalRetributionsTiersHtCentimes: number
  /** Restant à percevoir, toutes catégories (règle 900.3). */
  resteAPercevoirHtCentimes: number
  /** Rétribution sans ordonnance, perçu au-delà du taxé. */
  signalements: string[]
}

const euros = (centimes: number): string => formatEurosCentimes(centimes / 100)

function verifierRetributions(mandatId: string, retributions: readonly RetributionTiers[]): void {
  const ids = new Set<string>()
  for (const r of retributions) {
    if (!r.id.trim()) throw new Error('Rétribution sans identifiant.')
    if (r.mandatId !== mandatId) throw new Error(`Rétribution ${r.id} : elle vise un autre mandat (${r.mandatId}).`)
    if (ids.has(r.id)) throw new Error(`Rétribution ${r.id} : fournie deux fois.`)
    ids.add(r.id)
    if (!r.tiers.trim()) throw new Error(`Rétribution ${r.id} : tiers non renseigné.`)
    // Une référence blanche passerait pour une ordonnance enregistrée et masquerait le signalement de la règle 900.2.
    if (r.ordonnance !== null && !r.ordonnance.trim())
      throw new Error(`Rétribution ${r.id} : référence d'ordonnance vide ; null attendu si aucune n'est enregistrée.`)
    if (!estDateIsoValide(r.date)) throw new Error(`Rétribution ${r.id} : date invalide (${r.date}), AAAA-MM-JJ attendu.`)
    if (!Number.isSafeInteger(r.montantHtCentimes) || r.montantHtCentimes < 0)
      throw new Error(`Rétribution ${r.id} : montant invalide (${r.montantHtCentimes}), centimes entiers positifs ou nuls attendus.`)
  }
}

/**
 * État de fin de mission d'un mandat (J67, R4) : émoluments par catégorie (taxés, perçus, restant à percevoir), toutes les
 * ordonnances, rétributions des tiers avec l'ordonnance qui les a fixées (règle 900.2), restant à percevoir (900.3).
 */
export function etatDeFinDeMission(
  mandatId: string,
  mandat: MandatRemunere,
  ordonnances: readonly OrdonnanceRemuneration[],
  factures: readonly FactureHonoraires[],
  retributions: readonly RetributionTiers[],
): EtatFinDeMission {
  verifierRetributions(mandatId, retributions)
  const { parCategorie, ordonnanceIds } = suiviDesEmoluments(mandatId, mandat, ordonnances, factures)
  const retenues = new Set(ordonnanceIds)
  const signalements = [
    ...retributions
      .filter((r) => r.ordonnance === null)
      .map((r) => `Rétribution ${r.id} (${r.tiers}) sans ordonnance enregistrée : la règle professionnelle 900.2 demande l'ordonnance qui l'a fixée.`),
    ...CATEGORIES_ELEMENT.filter((c) => parCategorie[c].resteAPercevoirHtCentimes < 0).map(
      (c) => `${c} : perçu au-delà du montant fixé, droit fixe et ordonnances compris (${euros(-parCategorie[c].resteAPercevoirHtCentimes)} HT), à vérifier.`,
    ),
  ]
  return {
    mandatId,
    emoluments: parCategorie,
    ordonnances: ordonnances.map((o) => ({ id: o.id, type: o.type, date: o.date, montants: montantsFixesPar(o), retenue: retenues.has(o.id) })),
    retributionsTiers: [...retributions],
    totalRetributionsTiersHtCentimes: retributions.reduce((s, r) => s + r.montantHtCentimes, 0),
    resteAPercevoirHtCentimes: CATEGORIES_ELEMENT.reduce((s, c) => s + parCategorie[c].resteAPercevoirHtCentimes, 0),
    signalements,
  }
}
