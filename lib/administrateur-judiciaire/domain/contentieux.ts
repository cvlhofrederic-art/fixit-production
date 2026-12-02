import {
  estDateIsoValide,
  messagePlausibilite,
  plausibiliteDate,
  verifierAujourdhui,
  type PlausibiliteDate,
} from '@/lib/administrateur-judiciaire/domain/dates'
import {
  creerAssuranceImpayes,
  type AssuranceImpayesContentieux,
} from '@/lib/administrateur-judiciaire/domain/contentieux-assurance-impayes'
import {
  creerDecisionContentieux,
  creerVoiesExecution,
  executionEngagee,
  exigerAutorisationVente,
  suspensionSurendettement,
  type AutorisationJugeSurendettement,
  type SourceDecisionContentieux,
  type VoiesExecutionContentieux,
} from '@/lib/administrateur-judiciaire/domain/contentieux-voies-execution'
import {
  premiereEcheanceImpayee,
  type EcheanceSuivie,
  type SuiviEcheancier,
} from '@/lib/administrateur-judiciaire/domain/decompte-contentieux'
import type { EtapeRecouvrement } from '@/lib/administrateur-judiciaire/domain/recouvrement'
import {
  PHASE_CONTENTIEUX,
  TYPE_CONTENTIEUX,
  type PhaseContentieux,
  type TypeContentieux,
} from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Contentieux d'une copropriété (cartographie Gestéam, tranches 20, 27 et 28). Fonctions pures, dates ISO
 * (AAAA-MM-JJ), montants en CENTIMES ENTIERS, sans écran.
 *
 * Gestéam — fiche : date, n°, type, objet, phase, clos le ; immeuble, mandat, débiteur, montant demandé ; huissier,
 * avocat, expert (chacun : référence, transmis le) ; dates de procédure : mise en demeure, commandement, référé,
 * assignation, audience, ordonnance, jugement, signification. Type, phase, particularité : référentiels complets (la
 * particularité n'est pas reprise dans VitFix : décision J44).
 *
 * La PHASE est saisie par le gestionnaire. VitFix en suggère une d'après les faits datés et signale l'écart : il ne la
 * remplace jamais. « Règlement amiable » ne se déduit d'aucune date ; « Déclaration Assurance » se propose d'après la
 * déclaration à l'assureur impayés, sur les seuls dossiers de recouvrement (décision du 30/11/2026, F47, ci-dessous).
 * Stades et groupes de relance : listes du paramétrage cabinet (tranche 27) ; leur correspondance avec les étapes de
 * recouvrement est 🔵 DÉDUITE, à valider avec le cabinet.
 *
 * Point 57 du bilan Gestéam — assurance impayés et échéancier actif :
 * - 🟢 tranche 42, fiche réelle, onglet Règlements : bloc Assurance (couverture impayés, déclaré le, sinistre lié) et bloc
 *   Échéancier (N fois, montant, périodicité, prochain le ; grille Date · Statut · Montant), sans origine affichée et sans
 *   Particularité. Bloc Voie d'exécution : une case « Échéancier » voisine des saisies (mobilière, attribution, arrêt sur
 *   salaire ou loyer).
 * - 🟢 tranches 20 § 3 et 28 : la Particularité (deux valeurs, « Contentieux avec / sans échéancier ») est un critère de la
 *   recherche des contentieux. Son champ n'a été vu sur aucune fiche (tranche 28 : en-tête Date, N°, Type, Statut, Objet,
 *   Phase, Clos le ; onglet Règlements non ouvert ; tranche 42 : absente de la fiche réelle). VitFix ne la reprend pas
 *   (décision J44, ci-dessous).
 * - L'assurance impayés est FACULTATIVE sur la saisie et normalisée à la création (contentieux-assurance-impayes.ts, qui
 *   porte aussi ses contrôles et la lecture des indemnités sur le sinistre). L'objet reste un texte libre (décision
 *   J34 : champ de saisie libre dans Gestéam ; objets-contentieux.ts reconnaît les libellés Gestéam observés).
 * - 🟢 Le droit, lu sur Légifrance le 29/10/2026 : aucun texte de la loi n° 65-557 ni du décret n° 67-223 ne fixe la forme ni
 *   la durée d'un échéancier amiable conclu par un syndic (recherche limitée à ces deux textes). Ils prévoient en revanche
 *   d'autres échelonnements de la dette d'un copropriétaire envers le syndicat, notamment : les échéanciers individualisés
 *   que conclut l'administrateur provisoire (loi art. 29-5, V) ; le paiement par annuités égales au dixième de sa part
 *   des travaux pour le copropriétaire qui n'a pas donné son accord à la décision, s'il le notifie au syndic dans les deux
 *   mois de la notification du procès-verbal, la somme devenant immédiatement exigible à la première mutation entre vifs
 *   de son lot, hors travaux imposés par une obligation légale ou réglementaire (loi art. 33). Les autres textes lus
 *   prévoient aussi les
 *   délais de grâce du juge (C. civ. art. 1343-5), l'accord de la procédure simplifiée de recouvrement des petites créances
 *   (CPCE art. L. 125-1) et le plan conventionnel de redressement du surendettement, prévu à l'art. L. 732-1 selon C. consom.
 *   art. L. 722-3 (L. 732-1 non relu) ; C. consom. art. L. 722-5, al. 3 cite en outre, pour les créances locatives, les
 *   délais de paiement de la loi n° 89-462, art. 24, V et VI (non relus). Les effets d'un terme accordé relèvent de
 *   C. civ. art. 1305-2 à 1305-4 : ce qui n'est dû qu'à terme ne peut être exigé avant l'échéance (1305-2) ; le terme
 *   profite au débiteur, sauf s'il a été établi en faveur du créancier ou des deux parties (1305-3) ; le débiteur perd le
 *   bénéfice du terme s'il ne fournit pas les sûretés promises ou diminue celles qui garantissent l'obligation (1305-4).
 * - 🔵 Le groupe de relance 6 (protocole d'accord) se DÉDUIT de l'échéancier du débiteur : la grille
 *   (decompte-contentieux.suivreEcheancier), active tant qu'une échéance n'est pas soldée, échue ou non, QUELLE QUE SOIT
 *   l'origine de l'échéancier (non lue : décision du 30/11/2026, F45, ci-dessous), ou la case « Échéancier » du bloc Voie
 *   d'exécution (J33, ci-dessous).
 * - Décision du 30/11/2026 (questions produit, F44) : une échéance échue restée impayée laisse le débiteur au groupe 6
 *   tant que le gestionnaire n'a pas dénoncé l'échéancier ; echeancierActif est inchangé. Aucun texte lu ne fait tomber
 *   un échéancier dès le premier retard : ce qui n'est dû qu'à terme ne peut être exigé avant l'échéance (C. civ. art.
 *   1305-2) ; le débiteur ne peut réclamer le bénéfice du terme s'il ne fournit pas les sûretés promises ou s'il diminue
 *   celles qui garantissent l'obligation (art. 1305-4) ; le reste dépend de la clause de déchéance de l'accord ou de la
 *   décision du juge (C. civ. art. 1343-5, relu les 03/11 et 06/11/2026, ne dit pas ce qui suit une échéance impayée).
 *   Art. 1305-2 et 1305-4 relus sur Légifrance le 02/12/2026 (en vigueur depuis le 01/10/2016). L'alerte « échéancier
 *   impayé » du suivi « à faire » reste produite dès le lendemain de l'échéance, à la date de l'échéance, avec la
 *   consigne CONSIGNE_ECHEANCIER_IMPAYE (echeanceImpayeeASignaler). Fait daté « échéancier dénoncé le »
 *   (`echeancierDenonceLe`) : à cette date, l'échéancier cesse d'être actif, grille ou case « Échéancier », et le groupe
 *   redevient 0 « Relance » ou 9 « Contentieux » selon l'étape du dossier ; echeancierDuContentieux et
 *   relanceDuContentieux reçoivent la date du jour (sans elle, un échéancier daté « dénoncé le » est lu comme dénoncé :
 *   c'est un fait accompli, comme les jalons) ; l'alerte « dénoncer ou non » cesse alors. Délai de tolérance avant
 *   l'alerte : réglage du cabinet, TOLERANCE_ECHEANCIER_IMPAYE_JOURS = 0 jour par défaut
 *   (decompte-contentieux.premiereEcheanceImpayee ; suivi-a-faire.DelaisSuiviContentieux.joursToleranceEcheancier) ; ce
 *   n'est pas un délai légal. Non codés (écran) : le champ de saisie de la dénonciation et l'écran du réglage. La
 *   dénonciation est portée par le dossier, pas par l'échéancier (la grille n'est pas enregistrée) : elle ne vise que
 *   l'échéancier en cours à sa date. Une grille dont toutes les échéances tombent après elle est un nouvel échéancier,
 *   conclu depuis : il est actif (groupe 6, pas le groupe 9) et son échéance impayée est signalée de nouveau, sans
 *   effacer la date (grilleConclueApres). 🔵 Limites, tant que l'échéancier n'est pas une fiche à part : un échéancier
 *   dénoncé avant sa première échéance est lu comme un nouvel échéancier (défaut prudent : groupe 6) ; la case
 *   « Échéancier » n'a pas de date, la dénonciation la couvre toujours.
 * - Décision du 30/11/2026 (questions produit, F45) : le groupe 6 vaut pour toute origine d'échéancier actif. La grille
 *   n'est pas seulement amiable : decompte-contentieux.ts qualifie l'échéancier par `DecisionEcheancier.origine`, dans
 *   ORIGINES_ECHEANCIER (amiable, accord_homologue, delais_grace, surendettement), liste inchangée ; dans les quatre
 *   cas, le débiteur suit un calendrier reconnu par un accord ou une décision, et ses relances ne montent pas au groupe
 *   9 pendant ce temps. echeancierActif, echeancierDuContentieux et relanceDuContentieux ne lisent donc pas l'origine
 *   (un test le montre pour les quatre) ; l'afficher à côté du groupe relève de l'écran (non codé). Les échéanciers
 *   individualisés que l'administrateur provisoire peut conclure avec les copropriétaires, « dès lors qu'ils ne
 *   compromettent pas la réalisation du plan d'apurement » (L. 1965 art. 29-5, V, relu sur Légifrance le 02/12/2026 ;
 *   version en vigueur depuis le 29/01/2017), entrent dans l'origine « amiable », avec la mention facultative « art.
 *   29-5, V » (`DecisionEcheancier.individualiseArt29_5V`, decompte-contentieux.mentionOrigineEcheancier ; sous
 *   l'administration provisoire de l'art. 29-1 seulement : J67, R42). Le paiement par annuités de la loi art. 33 n'a pas
 *   d'origine dans ORIGINES_ECHEANCIER et n'en reçoit pas : ce n'est pas un accord sur une dette en retard, c'est un droit
 *   du copropriétaire qui n'a pas donné son accord aux travaux. Il se traite comme des dates d'exigibilité des postes de
 *   travaux, une par annuité (annuites-travaux-art-33.ts) : une annuité pas encore échue n'est pas due ; une annuité
 *   échue et impayée est un impayé ordinaire ; il ne met pas le débiteur au groupe 6. Art. 33 relu sur Légifrance le
 *   02/12/2026 (version en vigueur depuis le 24/03/2012).
 * - Décision du 30/11/2026 (questions produit, F46) : fait daté « recevabilité du dossier de surendettement »
 *   (`surendettementRecevableLe`, date de la décision) et champ « autorisation du juge »
 *   (`surendettementAutorisationDuJuge`). Un dossier de surendettement déclaré recevable n'est pas le plan (origine
 *   'surendettement', F45). Textes relus sur Légifrance le 02/12/2026 (détail : en-tête de
 *   contentieux-voies-execution.ts) : la recevabilité emporte suspension et interdiction des procédures d'exécution
 *   diligentées à l'encontre des biens du débiteur (C. consom. art. L. 722-2), jusqu'au plan, aux mesures imposées ou au
 *   jugement de rétablissement personnel, deux ans au plus (art. L. 722-3) ; si la vente forcée d'une saisie immobilière
 *   est déjà ordonnée, seul le juge chargé de la saisie immobilière peut reporter l'adjudication, saisi par la
 *   commission (art. L. 722-4) ; le débiteur ne peut plus payer, en tout ou partie, une créance autre qu'alimentaire née
 *   avant, sauf autorisation du juge des contentieux de la protection (art. L. 722-5, al. 1 et 2, version en vigueur
 *   depuis le 20/11/2026 : l'ordonnance n° 2025-1154 n'y change que le renvoi aux découverts de l'art. L. 311-1, déjà
 *   visés par la version précédente, relue le même jour ; sans effet ici). Effets codés : (1)
 *   tant que la suspension court (contentieux-voies-execution.suspensionSurendettement), les dettes nées avant ne sont
 *   plus relancées et le dossier ne passe jamais au groupe 9 : relanceDuContentieux rend le groupe 6, avec la marque
 *   `gel: 'surendettement'` ; echeanceImpayeeASignaler ne signale plus l'échéance d'un échéancier d'une autre origine ;
 *   suivi-a-faire.depuisContentieux ne produit plus « suite au commandement » ni « aucun règlement depuis »
 *   (relancesGeleesParSurendettement) ; un dossier soldé reste « à clore » ;
 *   (2) avertissement non bloquant sur toute saisie en cours, avec ses deux limites
 *   (contentieux-voies-execution.controlerExecutionSousSurendettement) ; (3) les charges nées après se relancent
 *   normalement (decompte-contentieux.partagerDettesSurendettement, qui reçoit la date de naissance de chaque poste) ;
 *   (4) la suspension prend fin à la date saisie (`surendettementFinSuspensionLe` : plan, mesures imposées, jugement ;
 *   champ ajouté pour coder ce terme), au plus tard deux ans après la recevabilité ; le plan qui suit est un échéancier
 *   d'origine « surendettement ». 🔴 À trancher par le référent métier : le texte de la décision laisse le choix entre
 *   le groupe 6 et un état « suspendu : surendettement » ; le groupe 6 est codé (aucun nouvel état), la marque `gel`
 *   permet d'en afficher la cause. Limites : l'autorisation du juge n'a pas d'effet calculé (elle porte sur les actes du
 *   débiteur) ; l'exception des créances locatives sous délais de la loi n° 89-462 (art. L. 722-5, al. 3) n'est pas
 *   modélisée ; la date de naissance d'une créance de charges n'est pas définie ici (donnée de l'appelant) ; le gel vaut
 *   pour le dossier entier : la relance et le suivi « à faire » ne distinguent pas les charges nées après la
 *   recevabilité, qui devraient se relancer normalement (partagerDettesSurendettement n'est pas encore branchée : les
 *   postes ne portent pas de date de naissance) ; sans date du jour, une recevabilité datée est tenue pour acquise,
 *   comme la dénonciation (fait accompli), et le terme des deux ans n'est pas contrôlé : le suivi « à faire » passe
 *   toujours la date du jour, la relance doit la recevoir.
 * - 🟢 J67, R40 (décision du 17/11/2026) : un échéancier amiable en cours ne bloque pas l'exigibilité des
 *   provisions qui échoient ensuite. La provision est exigible le premier jour de chaque trimestre ou de la période fixée
 *   par l'AG, sans exception pour un copropriétaire qui a un échéancier (L. 1965 art. 14-1) ; l'art. 19-2 ne prévoit aucun
 *   accord qui l'écarte. relanceDepuisEtape garde donc l'étape « exigibilite » avec le groupe 6. L'échéancier ne couvre que
 *   les sommes qu'il vise : elles ont un terme convenu et ne peuvent être exigées avant (C. civ. art. 1305-2), sauf clause
 *   de déchéance de l'accord ; postes-creance.avertissementsProcedure le signale, sans bloquer, quand une demande 19-2 les
 *   inclut. Rappel de J3 : un échéancier demandé ou signé pendant les trente jours de la mise en demeure peut lui ôter son
 *   caractère infructueux (mise en demeure « restée infructueuse », art. 19-2 ; point non tranché). Textes lus sur
 *   Légifrance le 17/11/2026 : L. 1965 art. 14-1 et 19-2
 *   (en vigueur depuis le 01/01/2023, loi n° 2021-1104, art. 171) ; C. civ. art. 1305-2 (depuis le 01/10/2016).
 * - Décision du 30/11/2026 (questions produit, F47) : sur un dossier « Recouvrement de charges/loyer », « Couverture
 *   impayés » cochée et « Déclaré le » daté font proposer « Déclaration Assurance » par `phaseSuggeree`, comme
 *   suggestion seulement, si la phase déduite des autres faits vient avant dans la liste Gestéam (Ouverture, Mise en
 *   demeure, Règlement amiable, Transmis à l'huissier, Transmis à l'avocat). Elle n'est jamais proposée à la place d'une
 *   phase plus avancée (Procédure Judiciaire, Exécution en cours, Clos) ; « Règlement amiable » reste non déductible ;
 *   rien ne change pour les autres types de contentieux, où une phase « Déclaration Assurance » saisie à la main reste
 *   tolérée. Aucun texte en jeu. C'est une suggestion de phase, pas une étape du recouvrement :
 *   etapeRecouvrementContentieux et relanceDuContentieux ne la lisent pas.
 *
 * Décisions du 03/11/2026 (registre des décisions juridiques, J33 ; question 26 de la liste) :
 * - J33 : la case « Échéancier » du bloc Voie d'exécution (tranche 42) désigne l'échéancier fixé par décision du juge
 *   (délais de grâce, C. civ. art. 1343-5). 🟢 Art. 1343-5 relu sur Légifrance le 03/11/2026 (bandeau « En vigueur au
 *   03/11/2026 » ; créé par l'ordonnance n° 2016-131 du 10 février 2016, art. 3, en vigueur depuis le 01/10/2016, sans
 *   modification depuis) : le juge peut, compte tenu de la situation du débiteur et des besoins du créancier, reporter ou
 *   échelonner le paiement des sommes dues « dans la limite de deux années » (al. 1) ; sa décision suspend les
 *   procédures d'exécution engagées par le créancier (al. 4) ; l'article ne vaut pas pour les dettes d'aliment (al. 6).
 *   Cochée, la case rend l'échéancier actif, source « décision du juge » (`echeancierDuContentieux`), avec ou sans
 *   grille ; `relanceDuContentieux` la lit (groupe 6). Décochée, seule la grille compte, comme avant (source « grille »).
 *   🔵 Cochée, la case l'emporte sur une grille soldée ou absente (`grilleActive` le montre) : elle se décoche quand les
 *   délais prennent fin. Les deux ans de l'al. 1 se contrôlent sur la grille (decompte-contentieux.controlerEcheancier,
 *   origine 'delais_grace'). La « Particularité » (question 25) est supprimée : J44, ci-dessous.
 *
 * Décisions du 06/11/2026 (registre des décisions juridiques, J43 et J44 ; PR #643, J33, et question 25 de la
 * liste) :
 * - J43 : case « Échéancier » cochée (échéancier fixé par décision du juge, C. civ. art. 1343-5) et exécution déjà
 *   engagée sur le même dossier (saisie cochée, saisie immobilière engagée, expulsion datée : executionEngagee) :
 *   signalée par contentieux-voies-execution.controlerExecutionSousEcheancierDuJuge, avertissement non bloquant (gravité
 *   justifiée et art. 1343-5 relu sur Légifrance le 06/11/2026 : en-tête de contentieux-voies-execution.ts). C. civ.
 *   art. 1343-5, al. 4 : la décision du juge suspend les procédures d'exécution qui auraient été engagées par le
 *   créancier. La question 🔴 correspondante disparaît ; la phase suggérée n'en dépend toujours pas. Depuis J67, R43
 *   (17/11/2026), le jalon « Commandement » daté est signalé lui aussi (il engage la procédure d'exécution) ;
 *   executionEngagee et la phase suggérée sont inchangées.
 * - J44 : la « Particularité » du contentieux est supprimée : plus de champ sur le dossier (SaisieContentieux), plus de
 *   contrôle à la création, plus de particularité suggérée. Le comportement de l'échéancier du juge (J33) est
 *   identique, sans passer par elle : echeancierDuContentieux et relanceDuContentieux lisent la grille et la case
 *   « Échéancier ». La question 🔴 de son lieu de saisie disparaît. La liste relevée dans Gestéam reste dans le
 *   référentiel généré (lib/data/referentiels-gesteam-judiciaire.ts), comme trace du relevé ; aucun module ne la lit.
 *
 * Point 56 du bilan Gestéam — voies d'exécution, hypothèque, mise à prix et décision liée (🟢 tranche 42, onglet
 * Règlements ; détail, droit et questions 🔴 dans contentieux-voies-execution.ts) :
 * - champs FACULTATIFS, absents quand rien n'est saisi : `voiesExecution` (saisies, saisie immobilière, expulsion,
 *   hypothèque, mise à prix et sommes estimées définitivement perdues), `decision` (assemblée + résolution, ou décision de
 *   l'administrateur provisoire), `mandatId` et `compteId` (compte copropriétaire débiteur, D2 : clé de
 *   PosteDette.contentieux et de reglementsSurContentieux, branchement à faire) ;
 * - `creerDossierContentieux` refuse une saisie immobilière engagée sans décision liée, ou sans les deux montants du
 *   projet de résolution (D. 1967 art. 55, al. 3 ; art. 11, I, 11°) ;
 * - 🔵 une mesure d'exécution engagée (saisie cochée, saisie immobilière engagée, expulsion datée) donne, comme le
 *   commandement, la phase suggérée « Exécution en cours ».
 */

export const JALONS_PROCEDURE = [
  { cle: 'miseEnDemeure', libelle: 'Mise en demeure' },
  { cle: 'commandement', libelle: 'Commandement' },
  { cle: 'refere', libelle: 'Référé' },
  { cle: 'assignation', libelle: 'Assignation' },
  { cle: 'audience', libelle: 'Audience' },
  { cle: 'ordonnance', libelle: 'Ordonnance' },
  { cle: 'jugement', libelle: 'Jugement' },
  { cle: 'signification', libelle: 'Signification' },
] as const
export type JalonProcedure = (typeof JALONS_PROCEDURE)[number]['cle']

/** Stades de relance du compte copropriétaire (Gestéam, paramétrage cabinet). */
export const STADES_RELANCE = [
  { code: '0', libelle: 'Compte à jour' },
  { code: '1', libelle: '1re relance' },
  { code: '2', libelle: 'Mise en demeure' },
  { code: '3', libelle: 'Relance après mise en demeure' },
  { code: '9', libelle: 'Dossier contentieux' },
] as const
export type CodeStadeRelance = (typeof STADES_RELANCE)[number]['code']

/** Groupes de relance (Gestéam, paramétrage cabinet). */
export const GROUPES_RELANCE = [
  { code: '0', libelle: 'Relance' },
  { code: '1', libelle: 'Prélèvement' },
  { code: '6', libelle: 'Protocole d’accord' },
  { code: '9', libelle: 'Contentieux' },
] as const
export type CodeGroupeRelance = (typeof GROUPES_RELANCE)[number]['code']

export interface IntervenantContentieux {
  nom: string | null
  reference: string | null
  transmisLe: string | null
}

export type RoleIntervenant = 'huissier' | 'avocat' | 'expert'

export interface SaisieContentieux {
  coproprieteId: string
  type: TypeContentieux
  phase: PhaseContentieux
  dateOuverture: string
  dateCloture: string | null
  objet: string
  montantDemandeCentimes: number
  intervenants: Record<RoleIntervenant, IntervenantContentieux>
  jalons: Partial<Record<JalonProcedure, string>>
  /** Bloc Assurance (tranche 42) ; absent : aucune saisie. Les indemnités se lisent sur le sinistre lié. */
  assuranceImpayes?: AssuranceImpayesContentieux
  /** Mandat (tranche 28) ; absent : non renseigné. */
  mandatId?: string | null
  /** Compte copropriétaire débiteur (D2) ; absent : non renseigné. */
  compteId?: string | null
  /** Listes Assemblée + Résolution (tranche 42), ou décision de l'administrateur provisoire ; absent : aucune. */
  decision?: SourceDecisionContentieux | null
  /** Blocs Voie d'exécution et Hypothèque (tranche 42) ; absent : aucune saisie. */
  voiesExecution?: VoiesExecutionContentieux
  /**
   * « Échéancier dénoncé le » (décision du 30/11/2026, F44) : fait daté ; à cette date, l'échéancier cesse d'être actif.
   * Absent : non dénoncé.
   */
  echeancierDenonceLe?: string | null
  /**
   * « Recevabilité du dossier de surendettement » (décision du 30/11/2026, F46) : date de la décision ; dès cette date,
   * les dettes nées avant ne sont plus relancées. Absent : aucune.
   */
  surendettementRecevableLe?: string | null
  /**
   * Fin de la suspension née de la recevabilité (F46) : approbation du plan, décision imposant les mesures, jugement de
   * rétablissement personnel (C. consom. art. L. 722-3). Absent : pas encore ; deux ans au plus dans tous les cas.
   */
  surendettementFinSuspensionLe?: string | null
  /** « Autorisation du juge » (F46 ; C. consom. art. L. 722-5, al. 2) : date et objet de la décision. Absent : aucune. */
  surendettementAutorisationDuJuge?: AutorisationJugeSurendettement | null
}

export type DossierContentieux = SaisieContentieux

const contient = (liste: readonly string[], valeur: string) => liste.includes(valeur)
const CLES_JALONS = JALONS_PROCEDURE.map((j) => j.cle) as readonly string[]

const verifierDate = (champ: string, valeur: string | null | undefined): void => {
  if (valeur != null && !estDateIsoValide(valeur)) throw new Error(`Date invalide pour ${champ} (${valeur}) : AAAA-MM-JJ attendu.`)
}

/** Assurance impayés normalisée si elle est saisie ; rien sinon (le champ reste absent). */
const assuranceNormalisee = (
  assurance: AssuranceImpayesContentieux | undefined,
): { assuranceImpayes?: AssuranceImpayesContentieux } =>
  assurance === undefined ? {} : { assuranceImpayes: creerAssuranceImpayes(assurance) }

/** Identifiant rogné s'il est saisi ; refuse une chaîne vide. */
function identifiantFacultatif(libelle: string, valeur: string | null | undefined): string | undefined {
  if (valeur === undefined || valeur === null) return undefined
  const id = valeur.trim()
  if (id === '') throw new Error(`${libelle} du contentieux vide : identifiant attendu, ou rien.`)
  return id
}

/** Fait daté facultatif, contrôlé s'il est saisi, absent sinon (null vaut absence). */
function faitDateFacultatif<C extends string>(champ: C, valeur: string | null | undefined): Partial<Record<C, string>> {
  verifierDate(champ, valeur)
  return valeur == null ? {} : ({ [champ]: valeur } as Record<C, string>)
}

type ChampsSurendettement = {
  surendettementRecevableLe?: string
  surendettementFinSuspensionLe?: string
  surendettementAutorisationDuJuge?: AutorisationJugeSurendettement
}

/**
 * Faits du surendettement (F46), normalisés s'ils sont saisis, absents sinon (null vaut absence). Refuse une date non
 * ISO, une fin de suspension ou une autorisation du juge sans recevabilité, ou datée avant elle.
 */
function champsSurendettement(
  saisie: Pick<SaisieContentieux, 'surendettementRecevableLe' | 'surendettementFinSuspensionLe' | 'surendettementAutorisationDuJuge'>,
): ChampsSurendettement {
  const recevableLe = saisie.surendettementRecevableLe ?? null
  const finLe = saisie.surendettementFinSuspensionLe ?? null
  const autorisation = saisie.surendettementAutorisationDuJuge ?? null
  verifierDate('surendettementRecevableLe', recevableLe)
  verifierDate('surendettementFinSuspensionLe', finLe)
  verifierDate('surendettementAutorisationDuJuge.decideLe', autorisation?.decideLe)
  if (recevableLe === null) {
    if (finLe !== null) throw new Error('Fin de la suspension du surendettement sans recevabilité datée : dater la recevabilité, ou rien.')
    if (autorisation !== null) throw new Error('Autorisation du juge (surendettement) sans recevabilité datée : dater la recevabilité, ou rien.')
    return {}
  }
  if (finLe !== null && finLe < recevableLe) throw new Error('Fin de la suspension du surendettement datée avant la recevabilité.')
  if (autorisation !== null && autorisation.decideLe < recevableLe) throw new Error('Autorisation du juge (surendettement) datée avant la recevabilité.')
  const champs: ChampsSurendettement = { surendettementRecevableLe: recevableLe }
  if (finLe !== null) champs.surendettementFinSuspensionLe = finLe
  if (autorisation !== null) {
    const objet = (autorisation.objet ?? '').replace(/\s+/g, ' ').trim()
    champs.surendettementAutorisationDuJuge = { decideLe: autorisation.decideLe, objet: objet === '' ? null : objet }
  }
  return champs
}

type ChampsPoint56 = Pick<SaisieContentieux, 'mandatId' | 'compteId' | 'decision' | 'voiesExecution'>

/**
 * Champs du point 56, normalisés s'ils sont saisis, absents sinon (null vaut absence) ; refuse une saisie immobilière
 * engagée sans décision liée, ou sans les deux montants (contentieux-voies-execution.exigerAutorisationVente).
 */
function champsVoiesExecution(saisie: ChampsPoint56): ChampsPoint56 {
  const champs: ChampsPoint56 = {}
  const mandatId = identifiantFacultatif('Mandat', saisie.mandatId)
  const compteId = identifiantFacultatif('Compte débiteur', saisie.compteId)
  if (mandatId !== undefined) champs.mandatId = mandatId
  if (compteId !== undefined) champs.compteId = compteId
  if (saisie.decision !== undefined && saisie.decision !== null) champs.decision = creerDecisionContentieux(saisie.decision)
  if (saisie.voiesExecution !== undefined) champs.voiesExecution = creerVoiesExecution(saisie.voiesExecution)
  exigerAutorisationVente(champs.voiesExecution, champs.decision)
  return champs
}

export function creerDossierContentieux(saisie: SaisieContentieux): DossierContentieux {
  if (!contient(TYPE_CONTENTIEUX, saisie.type)) throw new Error(`Type de contentieux inconnu : « ${saisie.type} ».`)
  if (!contient(PHASE_CONTENTIEUX, saisie.phase)) throw new Error(`Phase de contentieux inconnue : « ${saisie.phase} ».`)
  if (!estDateIsoValide(saisie.dateOuverture)) throw new Error(`Date d'ouverture invalide (${saisie.dateOuverture}) : AAAA-MM-JJ attendu.`)
  verifierDate('dateCloture', saisie.dateCloture)
  if (!Number.isInteger(saisie.montantDemandeCentimes) || saisie.montantDemandeCentimes < 0)
    throw new Error(`Montant demandé invalide (${saisie.montantDemandeCentimes}) : centimes entiers positifs attendus.`)
  for (const [cle, date] of Object.entries(saisie.jalons)) {
    if (!CLES_JALONS.includes(cle)) throw new Error(`Jalon de procédure inconnu : « ${cle} ».`)
    verifierDate(cle, date)
  }
  for (const [role, intervenant] of Object.entries(saisie.intervenants)) verifierDate(`${role}.transmisLe`, intervenant.transmisLe)
  const {
    mandatId,
    compteId,
    decision,
    voiesExecution,
    echeancierDenonceLe,
    surendettementRecevableLe,
    surendettementFinSuspensionLe,
    surendettementAutorisationDuJuge,
    ...reste
  } = saisie
  return {
    ...reste,
    objet: saisie.objet.replace(/\s+/g, ' ').trim(),
    ...assuranceNormalisee(saisie.assuranceImpayes),
    ...champsVoiesExecution({ mandatId, compteId, decision, voiesExecution }),
    ...faitDateFacultatif('echeancierDenonceLe', echeancierDenonceLe),
    ...champsSurendettement({ surendettementRecevableLe, surendettementFinSuspensionLe, surendettementAutorisationDuJuge }),
  }
}

export interface AnomalieContentieux {
  jalon: JalonProcedure | RoleIntervenant
  message: string
}

/** Paires (avant, après) dont l'ordre s'impose quand les deux dates existent. */
const ORDRE_JALONS: [JalonProcedure, JalonProcedure][] = [
  ['miseEnDemeure', 'assignation'],
  ['refere', 'ordonnance'],
  ['assignation', 'audience'],
  ['audience', 'jugement'],
  ['jugement', 'signification'],
  ['signification', 'commandement'],
]

const libelleJalon = (cle: JalonProcedure) => JALONS_PROCEDURE.find((j) => j.cle === cle)?.libelle ?? cle

/** Ordre de la procédure et transmissions postérieures à l'ouverture ; une anomalie par date en cause. */
export function controlerChronologieContentieux(dossier: DossierContentieux): AnomalieContentieux[] {
  const anomalies: AnomalieContentieux[] = []
  for (const [avant, apres] of ORDRE_JALONS) {
    const dAvant = dossier.jalons[avant]
    const dApres = dossier.jalons[apres]
    if (dAvant && dApres && dApres < dAvant && !anomalies.some((a) => a.jalon === apres))
      anomalies.push({ jalon: apres, message: `${DATEE[apres]} avant : ${libelleJalon(avant).toLowerCase()}.` })
  }
  for (const role of ['huissier', 'avocat', 'expert'] as const) {
    const transmis = dossier.intervenants[role].transmisLe
    if (transmis && transmis < dossier.dateOuverture)
      anomalies.push({ jalon: role, message: `Transmission (${role}) datée avant l'ouverture du dossier.` })
  }
  return anomalies
}

/**
 * Jalons qui constatent un fait accompli : jamais datés après aujourd'hui. L'audience et le référé se fixent à l'avance
 * (date d'audience) et peuvent être futurs.
 */
export const JALONS_ACCOMPLIS: readonly JalonProcedure[] = [
  'miseEnDemeure',
  'commandement',
  'assignation',
  'ordonnance',
  'jugement',
  'signification',
]

/** Libellé accordé de chaque date du dossier, pour les messages (« Jugement daté », « Audience datée »). */
type ChampDateDuDossier =
  | JalonProcedure
  | RoleIntervenant
  | 'dateOuverture'
  | 'dateCloture'
  | 'echeancierDenonceLe'
  | 'surendettementRecevableLe'
  | 'surendettementFinSuspensionLe'
  | 'surendettementAutorisationDuJuge'

const DATEE: Record<ChampDateDuDossier, string> = {
  dateOuverture: 'Ouverture datée',
  dateCloture: 'Clôture datée',
  miseEnDemeure: 'Mise en demeure datée',
  commandement: 'Commandement daté',
  refere: 'Référé daté',
  assignation: 'Assignation datée',
  audience: 'Audience datée',
  ordonnance: 'Ordonnance datée',
  jugement: 'Jugement daté',
  signification: 'Signification datée',
  huissier: "Transmission à l'huissier datée",
  avocat: "Transmission à l'avocat datée",
  expert: "Transmission à l'expert datée",
  echeancierDenonceLe: "Dénonciation de l'échéancier datée",
  surendettementRecevableLe: 'Recevabilité du dossier de surendettement datée',
  surendettementFinSuspensionLe: 'Fin de la suspension du surendettement datée',
  surendettementAutorisationDuJuge: 'Autorisation du juge (surendettement) datée',
}

export interface AnomalieDateContentieux {
  champ: keyof typeof DATEE
  nature: PlausibiliteDate
  message: string
}

/**
 * Plausibilité des dates par rapport à `aujourdhui` (tranche 42 : Gestéam accepte un jugement en 2028, une mise en
 * demeure en 2525). Complète `controlerChronologieContentieux`, qui ne contrôle que l'ordre. Signale, ne refuse pas.
 */
export function controlerPlausibiliteDatesContentieux(
  dossier: DossierContentieux,
  aujourdhui: string,
): AnomalieDateContentieux[] {
  const dates: [keyof typeof DATEE, string | null | undefined, boolean][] = [
    ['dateOuverture', dossier.dateOuverture, false],
    ['dateCloture', dossier.dateCloture, false],
    ...JALONS_PROCEDURE.map((j): [JalonProcedure, string | undefined, boolean] => [
      j.cle,
      dossier.jalons[j.cle],
      !JALONS_ACCOMPLIS.includes(j.cle),
    ]),
    ...(['huissier', 'avocat', 'expert'] as const).map((role): [RoleIntervenant, string | null, boolean] => [
      role,
      dossier.intervenants[role].transmisLe,
      false,
    ]),
    ['echeancierDenonceLe', dossier.echeancierDenonceLe, false],
    ['surendettementRecevableLe', dossier.surendettementRecevableLe, false],
    ['surendettementFinSuspensionLe', dossier.surendettementFinSuspensionLe, false],
    ['surendettementAutorisationDuJuge', dossier.surendettementAutorisationDuJuge?.decideLe, false],
  ]
  verifierAujourdhui(aujourdhui)
  const anomalies: AnomalieDateContentieux[] = []
  for (const [champ, date, futurAdmis] of dates) {
    const nature = date ? plausibiliteDate(date, aujourdhui, { futurAdmis }) : null
    if (date && nature) anomalies.push({ champ, nature, message: messagePlausibilite(DATEE[champ], date, nature) })
  }
  return anomalies
}

const RANG_PHASE = (phase: PhaseContentieux) => PHASE_CONTENTIEUX.indexOf(phase)
const PHASES_NON_DEDUCTIBLES: PhaseContentieux[] = ['Règlement amiable', 'Déclaration Assurance']
const JALONS_JUDICIAIRES: JalonProcedure[] = ['refere', 'assignation', 'audience', 'ordonnance', 'jugement', 'signification']

function phaseDesFaits(dossier: DossierContentieux): PhaseContentieux {
  if (dossier.dateCloture) return 'Clos'
  if (dossier.jalons.commandement || executionEngagee(dossier.voiesExecution)) return 'Exécution en cours'
  if (JALONS_JUDICIAIRES.some((j) => dossier.jalons[j])) return 'Procédure Judiciaire'
  if (dossier.intervenants.avocat.transmisLe) return "Transmis à l'avocat"
  if (dossier.intervenants.huissier.transmisLe) return "Transmis à l'huissier"
  if (dossier.jalons.miseEnDemeure) return 'Mise en demeure'
  return 'Ouverture'
}

const TYPE_RECOUVREMENT: TypeContentieux = 'Recouvrement de charges/loyer'
const PHASE_DECLARATION_ASSURANCE: PhaseContentieux = 'Déclaration Assurance'

/**
 * Décision du 30/11/2026 (questions produit, F47) : dossier de recouvrement, « Couverture impayés » cochée et « Déclaré
 * le » daté : « Déclaration Assurance » si la phase des autres faits vient avant elle dans la liste Gestéam ; sinon cette
 * phase, inchangée.
 */
function phaseAvecDeclarationAssurance(dossier: DossierContentieux, phaseDesAutresFaits: PhaseContentieux): PhaseContentieux {
  const assurance = dossier.assuranceImpayes
  const declaree = dossier.type === TYPE_RECOUVREMENT && assurance?.couverture === true && Boolean(assurance.declareLe)
  return declaree && RANG_PHASE(phaseDesAutresFaits) < RANG_PHASE(PHASE_DECLARATION_ASSURANCE) ? PHASE_DECLARATION_ASSURANCE : phaseDesAutresFaits
}

/**
 * Phase cohérente avec les faits datés, déclaration à l'assureur impayés comprise (F47) ; `ecart` si elle diffère de la
 * phase saisie. Une phase non déductible saisie à la main reste valable tant qu'aucun fait postérieur n'existe.
 */
export function phaseSuggeree(dossier: DossierContentieux): { phase: PhaseContentieux; ecart: boolean } {
  const deduite = phaseAvecDeclarationAssurance(dossier, phaseDesFaits(dossier))
  const phase =
    PHASES_NON_DEDUCTIBLES.includes(dossier.phase) && RANG_PHASE(deduite) < RANG_PHASE(dossier.phase) ? dossier.phase : deduite
  return { phase, ecart: phase !== dossier.phase }
}

/** Étape de recouvrement (domain/recouvrement) d'un dossier de charges ; null pour les autres types. */
export function etapeRecouvrementContentieux(dossier: DossierContentieux): EtapeRecouvrement | null {
  if (dossier.type !== 'Recouvrement de charges/loyer') return null
  const phase = phaseDesFaits(dossier)
  if (phase === 'Clos') return 'solde'
  if (phase === 'Mise en demeure') return 'mise_en_demeure'
  if (phase === 'Ouverture') return 'amiable'
  return 'procedure'
}

const STADE_PAR_ETAPE: Record<EtapeRecouvrement, CodeStadeRelance> = {
  amiable: '1',
  mise_en_demeure: '2',
  exigibilite: '3',
  procedure: '9',
  solde: '0',
}

/**
 * Stade et groupe de relance du compte (🔵 correspondance déduite) ; protocole d'accord si échéancier signé, à toute
 * étape sauf « solde », l'exigibilité comprise (J67, R40 : un échéancier amiable ne la bloque pas).
 */
export function relanceDepuisEtape(
  etape: EtapeRecouvrement,
  avecEcheancier: boolean,
): { stade: CodeStadeRelance; groupe: CodeGroupeRelance } {
  const stade = STADE_PAR_ETAPE[etape]
  if (etape === 'solde') return { stade, groupe: '0' }
  if (avecEcheancier) return { stade, groupe: '6' }
  return { stade, groupe: etape === 'procedure' ? '9' : '0' }
}

/**
 * Grille de l'échéancier du débiteur en cours (🔵) : au moins une échéance non soldée, échue ou non (décision du
 * 30/11/2026, F44 : une échéance impayée ne le rend pas inactif). Aucun échéancier, ou toutes les échéances payées :
 * inactif. La grille seule : la case « Échéancier » (J33) et la dénonciation (F44) se lisent par echeancierDuContentieux.
 */
export function echeancierActif(suivi: SuiviEcheancier | null | undefined): boolean {
  return suivi?.echeances.some((echeance) => echeance.statut !== 'payee') ?? false
}

/** D'où vient un échéancier actif (J33) : la grille du bloc Échéancier, ou la case « Échéancier » du bloc Voie d'exécution. */
export const SOURCES_ECHEANCIER = {
  grille: 'Grille du bloc Échéancier (origine non lue)',
  decision_du_juge:
    "Case « Échéancier » du bloc Voie d'exécution : échéancier fixé par décision du juge (délais de grâce, C. civ. art. 1343-5)",
} as const
export type SourceEcheancier = keyof typeof SOURCES_ECHEANCIER

export interface EcheancierDuContentieux {
  actif: boolean
  /** null : aucun échéancier actif. */
  source: SourceEcheancier | null
  /** La grille seule (echeancierActif), pour voir l'écart avec une case cochée. */
  grilleActive: boolean
  /** Présent quand l'échéancier est dénoncé (F44) : date de la dénonciation, qui le rend inactif. */
  denonceLe?: string
}

/** Le fait est daté et, si la date du jour est donnée, n'est pas postérieur à elle. */
const faitAccompli = (date: string | null | undefined, aujourdhui: string | undefined): date is string =>
  date != null && (aujourdhui === undefined || date <= aujourdhui)

/**
 * Nouvel échéancier conclu après la dénonciation (F44) : une grille dont TOUTES les échéances tombent après elle. La
 * dénonciation, portée par le dossier, ne vise que l'échéancier en cours à sa date : elle ne rend pas inactive cette
 * grille. 🔵 Une échéance le jour de la dénonciation, ou avant : c'est l'échéancier dénoncé. Aucune grille : faux.
 */
const grilleConclueApres = (suivi: SuiviEcheancier | null | undefined, denonceLe: string): boolean =>
  suivi != null && suivi.echeances.length > 0 && suivi.echeances.every((echeance) => echeance.date > denonceLe)

/**
 * Échéancier du dossier (J33) : la case « Échéancier » cochée le rend actif, source « décision du juge », quelle que soit
 * la grille (🔵) ; sinon la grille seule, source « grille ». Décision du 30/11/2026 (F44) : dénoncé (« échéancier dénoncé
 * le » daté au plus tard à `aujourdhui` ; sans `aujourdhui`, dès qu'il est daté), il n'est plus actif, grille ou case ;
 * sauf la grille conclue après la dénonciation (toutes ses échéances tombent après elle) : c'est un nouvel échéancier,
 * lu seul, source « grille », sans date de dénonciation.
 */
export function echeancierDuContentieux(
  dossier: Pick<DossierContentieux, 'voiesExecution' | 'echeancierDenonceLe'>,
  suivi: SuiviEcheancier | null | undefined,
  aujourdhui?: string,
): EcheancierDuContentieux {
  if (aujourdhui !== undefined) verifierAujourdhui(aujourdhui)
  const grilleActive = echeancierActif(suivi)
  const grilleSeule: EcheancierDuContentieux = { actif: grilleActive, source: grilleActive ? 'grille' : null, grilleActive }
  const denonceLe = dossier.echeancierDenonceLe
  if (faitAccompli(denonceLe, aujourdhui))
    return grilleConclueApres(suivi, denonceLe) ? grilleSeule : { actif: false, source: null, grilleActive, denonceLe }
  if (dossier.voiesExecution?.caseEcheancier === true) return { actif: true, source: 'decision_du_juge', grilleActive }
  return grilleSeule
}

/**
 * Décision du 30/11/2026 (F44) : consigne qui complète le libellé de l'alerte « échéancier impayé » du suivi « à faire ».
 */
export const CONSIGNE_ECHEANCIER_IMPAYE = "vérifier la clause de déchéance de l'accord ou la décision du juge, puis dénoncer l'échéancier ou non"

/**
 * Échéance impayée à signaler sur le dossier (décision du 30/11/2026, F44) : la première échéance échue non soldée, dès
 * le lendemain de l'échéance, ou après le délai de tolérance du cabinet (0 jour par défaut ; ce n'est pas un délai
 * légal). null sans échéance impayée, ou quand l'échéancier est dénoncé à `aujourdhui` : il n'y a plus rien à dénoncer
 * (l'échéance d'un nouvel échéancier, conclu après la dénonciation, est signalée de nouveau) ; null aussi tant que court
 * la suspension née de la recevabilité du surendettement (F46) : l'échéance d'un échéancier d'une autre origine n'est
 * plus relancée.
 */
export function echeanceImpayeeASignaler(
  dossier: Pick<DossierContentieux, 'echeancierDenonceLe' | 'surendettementRecevableLe' | 'surendettementFinSuspensionLe'>,
  suivi: SuiviEcheancier | null | undefined,
  aujourdhui: string,
  toleranceJours?: number,
): EcheanceSuivie | null {
  const impayee = premiereEcheanceImpayee(suivi, aujourdhui, toleranceJours)
  const denonceLe = dossier.echeancierDenonceLe
  if (faitAccompli(denonceLe, aujourdhui) && !grilleConclueApres(suivi, denonceLe)) return null
  return relancesGeleesParSurendettement(dossier, aujourdhui) ? null : impayee
}

/**
 * Décision du 30/11/2026 (F46) : vrai tant que court, à `aujourdhui`, la suspension née de la recevabilité du dossier de
 * surendettement : les dettes nées avant ne sont plus relancées du tout (ni l'échéance d'un autre échéancier, ni la
 * suite d'un commandement, ni l'absence de règlement). Le gel vaut pour le dossier entier (limite : en-tête).
 */
export function relancesGeleesParSurendettement(
  dossier: Pick<DossierContentieux, 'surendettementRecevableLe' | 'surendettementFinSuspensionLe'>,
  aujourdhui?: string,
): boolean {
  return suspensionSurendettement(dossier, aujourdhui)?.enCours === true
}

/** Stade et groupe de relance d'un dossier ; `gel` : relances gelées par la recevabilité du surendettement (F46). */
export interface RelanceDuContentieux {
  stade: CodeStadeRelance
  groupe: CodeGroupeRelance
  /** Présent tant que court la suspension : les dettes nées avant ne sont plus relancées, jamais le groupe 9. */
  gel?: 'surendettement'
}

/**
 * Stade et groupe de relance d'un dossier de recouvrement : étape déduite des faits datés, protocole d'accord (groupe 6)
 * tant que l'échéancier est actif (grille ou case « Échéancier », J33 ; aucune Particularité : J44), échéance impayée
 * comprise, jusqu'à sa dénonciation (F44 : le groupe redevient alors 0 ou 9 selon l'étape ; un nouvel échéancier conclu
 * après elle redonne le groupe 6). null pour un autre type de
 * contentieux. `aujourdhui` : voir echeancierDuContentieux. Décision du 30/11/2026 (F46) : tant que court la suspension
 * née de la recevabilité du surendettement, le dossier ouvert est au groupe 6, jamais au groupe 9, avec la marque `gel`
 * (le choix entre ce groupe et un état « suspendu : surendettement » reste à trancher : en-tête).
 */
export function relanceDuContentieux(
  dossier: DossierContentieux,
  suivi: SuiviEcheancier | null | undefined,
  aujourdhui?: string,
): RelanceDuContentieux | null {
  const etape = etapeRecouvrementContentieux(dossier)
  if (etape === null) return null
  if (etape !== 'solde' && relancesGeleesParSurendettement(dossier, aujourdhui))
    return { stade: relanceDepuisEtape(etape, true).stade, groupe: '6', gel: 'surendettement' }
  return relanceDepuisEtape(etape, echeancierDuContentieux(dossier, suivi, aujourdhui).actif)
}
