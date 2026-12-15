import {
  ajouterMois,
  dateIsoVersFr,
  estDateIsoValide,
  messagePlausibilite,
  plausibiliteDate,
  verifierAujourdhui,
  type PlausibiliteDate,
} from '@/lib/administrateur-judiciaire/domain/dates'
import type { PouvoirsAgConfies } from '@/lib/administrateur-judiciaire/domain/decisions-annuelles-ag'
import type { Regime } from '@/lib/administrateur-judiciaire/domain/fondements'
import { LIBELLES_ETATS_RESOLUTION, type Resolution } from '@/lib/administrateur-judiciaire/domain/resolutions-ag'
import type { TypeContentieux } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Voies d'exécution, hypothèque, mise à prix et décision liée d'un contentieux (point 56 du bilan Gestéam). Fonctions
 * pures, dates ISO (AAAA-MM-JJ), montants en CENTIMES ENTIERS, sans écran ni table : le contentieux n'est pas persisté
 * (aucune table des contentieux) ; l'assemblée et la résolution liées sont lues par l'appelant (tables `ags` et
 * `resolutions`, inchangées). Le dossier est typé par sa structure : ce module n'importe pas contentieux.ts, qui l'importe.
 *
 * Gestéam — 🟢 lu :
 * - tranche 42, fiche contentieux réelle, onglet Règlements : bloc Hypothèque (Date, Montant, « Mise à prix par l'AG
 *   (€) ») ; bloc Voie d'exécution (case Saisie immobilière avec Engagée le, Audience éventuelle et Adjudication ; cases
 *   Saisie mobilière, Saisie attribution, Saisie arrêt salaire, Saisie arrêt loyer et Échéancier ; Expulsion, date) ;
 *   listes Assemblée et Résolution, qui rattachent le dossier à la décision d'AG qui l'autorise. Le montant des sommes
 *   estimées définitivement perdues manque dans Gestéam ;
 * - tranche 31, onglet Projet : le point d'ordre du jour porte « Dossier (2 listes) », type et fiche. Le lien existe dans
 *   les deux sens : une seule relation { agId, resolutionId } suffit ;
 * - tranche 28 : fiche (Date, N°, Type, Statut, Objet, Phase, Clos le, Mandat, Débiteur et Lots, Montant demandé, Mise en
 *   demeure) ; la phase la plus avancée avant la clôture est « Exécution en cours » ;
 * - tranche 43 : § 22, famille Contentieux, modèles « SI » (avocat transmission dossier, CARPA quittance distribution du
 *   prix de vente, résolution PV AG) ; § 15, nature de demande « Huissier - exécution forcée » ; § 19, « Procuration
 *   main-levée hypothèque ».
 *
 * Le droit — 🟢 lu sur Légifrance le 30/10/2026 (versions en vigueur à cette date) :
 * - D. 1967 art. 55, al. 1 : le syndic n'agit en justice au nom du syndicat qu'autorisé par une décision de l'AG ; al. 3 :
 *   pas d'autorisation pour le recouvrement de créance, la mise en œuvre des voies d'exécution forcée « à l'exception de
 *   la saisie en vue de la vente d'un lot », les mesures conservatoires, le référé et la défense (énumération complète de
 *   l'al. 3 en vigueur, lue le 30/10/2026 : rubrique J35 ci-dessous) ; al. 2 : seuls les
 *   copropriétaires peuvent se prévaloir de l'absence d'autorisation ; al. 4 : le syndic rend compte à la prochaine AG des
 *   actions introduites ;
 * - D. 1967 art. 11, I, 11° : pour la validité de la décision, le projet de résolution, notifié au plus tard avec l'ordre
 *   du jour, mentionne la saisie immobilière du lot, le montant de la mise à prix et le montant des sommes estimées
 *   définitivement perdues ;
 * - L. 1965 art. 19 : hypothèque légale du syndicat, inscrite après une mise en demeure restée infructueuse ou dès que le
 *   copropriétaire invoque l'art. 33 (al. 1), par le syndic sans autorisation préalable de l'AG (al. 2) ; aucune
 *   inscription pour des créances exigibles depuis plus de cinq ans (al. 4) ; privilège sur les meubles garnissant les
 *   lieux et sur les sommes dues par le locataire à son bailleur (al. 5) ;
 * - L. 1965 art. 19-2 : la saisie d'une créance à exécution successive (loyer) se poursuit jusqu'à l'extinction de la
 *   créance du syndicat (al. 4) ; au vote qui autorise la saisie en vue de la vente de son lot, la voix du copropriétaire
 *   débiteur n'est pas comptée et il ne peut recevoir mandat (al. 5) ;
 * - CPCE art. L. 322-6 : la mise à prix est fixée par le créancier poursuivant ; le débiteur peut faire fixer par le juge
 *   une autre mise à prix en cas d'insuffisance manifeste ; à défaut d'enchère, le poursuivant est déclaré adjudicataire
 *   d'office à ce montant. R. 322-41 : garantie de l'enchérisseur, 10 % de la mise à prix, au moins 3 000 €. L. 322-13 :
 *   le jugement d'adjudication est un titre d'expulsion contre le saisi. L. 411-1 : l'expulsion exige une décision de
 *   justice ou un procès-verbal de conciliation exécutoire, et un commandement de libérer les locaux ;
 * - CPCE art. L. 211-1 (saisie-attribution) et L. 212-1 et suivants (saisie des rémunérations, dans le code depuis le
 *   01/07/2025) : « Saisie arrêt salaire » et « Saisie arrêt loyer » sont l'ancienne terminologie ;
 * - L. 1965 art. 29-1, I, al. 2 : l'administrateur provisoire reçoit tous les pouvoirs du syndic et tout ou partie des
 *   pouvoirs de l'AG (sauf art. 26 a et b) ; l'AG garde ceux qui ne sont pas compris dans sa mission ; D. 1967 art.
 *   62-8 : ses décisions sont portées à leur date au registre.
 *
 * Le droit — 🟢 lu dans la base juridique du cabinet (versions en vigueur) le 30/10/2026 :
 * - D. 1967 art. 62-7 (décret 2019-966, en vigueur depuis le 01/01/2020) : investi de tout ou partie des pouvoirs de
 *   l'AG, l'administrateur provisoire recueille, sauf urgence, l'avis du conseil syndical avant de prendre à ce titre ses
 *   décisions (al. 1) ; il peut convoquer les copropriétaires pour les informer et les entendre (al. 2) ; à ces occasions,
 *   il précise le mode de financement des décisions envisagées (al. 3) ;
 * - CPCE art. L. 311-2 : la saisie immobilière est ouverte au créancier muni d'un titre exécutoire constatant une
 *   créance liquide et exigible. CPCE art. R. 321-3, 2° (relevé de la relecture, recoupé par le BOFiP ; non relu sur
 *   Légifrance) : le commandement valant saisie indique la date et la nature de ce titre ;
 * - L. 1965 art. 19, al. 1 : aucun délai entre la mise en demeure et l'inscription de l'hypothèque.
 *
 * Décisions du 03/11/2026 (registre des décisions juridiques, J33, J35 et J36 ; questions 26, 28 et 29 de la
 * liste) :
 * - J33 : la case « Échéancier » du bloc Voie d'exécution désigne l'échéancier fixé par décision du juge (délais de
 *   grâce, C. civ. art. 1343-5, relu sur Légifrance le 03/11/2026 : voir contentieux.ts). Ce n'est pas une mesure
 *   d'exécution (executionEngagee ne la lit pas) ; cochée, elle rend l'échéancier actif, source « décision du juge »
 *   (contentieux.echeancierDuContentieux).
 * - J35 (confirmée le 06/11/2026) : « oui », compris comme oui aux deux questions. La mise à prix (venteLot) se
 *   saisit sans que la case Saisie immobilière soit cochée : creerVoiesExecution l'accepte, sans refus ni anomalie (choix
 *   actuel confirmé). L'Assemblée et la Résolution du dossier (decision) autorisent aussi une action en justice hors
 *   recouvrement (D. 1967 art. 55, al. 1) : controlerAutorisationActionEnJustice. Pour le recouvrement de charges,
 *   aucune autorisation n'est requise (al. 3). Hors recouvrement (et hors contestation d'assemblée : J45, décisions du
 *   06/11/2026), la décision liée se contrôle comme celle de la saisie
 *   (résolution adoptée, assemblée de la même copropriété, pouvoirs de l'administrateur provisoire de l'art. 29-1), sans
 *   contrôle de date : l'admission reste à confirmer, l'antériorité de la décision à l'introduction de l'action n'étant
 *   pas contrôlée (RAPPELS_ACTION_EN_JUSTICE). Sans décision liée, l'action est déclarée non autorisée, à
 *   vérifier : l'al. 3, en vigueur depuis le 25/12/2025 (D. 2025-1292, art. 12 ; lu sur Légifrance le 30/10/2026),
 *   dispense d'autorisation les actions en recouvrement de créance, la mise en œuvre des voies d'exécution forcée (sauf
 *   la saisie en vue de la vente d'un lot), les mesures conservatoires, l'opposition aux travaux permettant la recharge
 *   normale des véhicules électriques (CCH art. R. 113-8), les demandes qui relèvent des pouvoirs du juge des référés et
 *   la défense aux actions intentées contre le syndicat, ainsi que la saisine du président du tribunal judiciaire en
 *   application des premiers alinéas des art. 29-1 A et 29-1 de la loi du 10 juillet 1965 ou du premier alinéa de CCH art. L. 615-6 ; le
 *   message les cite toutes, le dossier ne disant pas laquelle s'applique.
 * - J36 (confirmée le 06/11/2026) : « oui », compris comme la confirmation des choix actuels. L'audience
 *   (« Audience éventuelle ») et l'adjudication peuvent être fixées à l'avance (date future admise), pas l'expulsion (un
 *   constat) ; « Audience éventuelle » est l'audience d'orientation (CPCE R. 322-15) ; « Engagée le » est la date de
 *   signification du commandement de payer valant saisie (CPCE R. 321-1), qui engage la procédure. Textes lus sur
 *   Légifrance le 30/10/2026. Aucun comportement ne change.
 *
 * Décisions du 06/11/2026 (registre des décisions juridiques, J43, PR #643, suite de J33 ; J45, suite de J35 ;
 * confirmation de J35 et J36) :
 * - J43 : quand la case « Échéancier » est cochée (échéancier fixé par décision du juge, J33), une exécution déjà engagée
 *   sur le même dossier est signalée : controlerExecutionSousEcheancierDuJuge rend une alerte qui nomme chaque mesure
 *   engagée (saisie cochée, saisie immobilière engagée, expulsion datée : celles d'executionEngagee). C. civ. art. 1343-5
 *   relu sur Légifrance le 06/11/2026 (bandeau « En vigueur au 06/11/2026 », en vigueur depuis le 01/10/2016 ; créé par
 *   l'ordonnance n° 2016-131 du 10 février 2016, art. 3, aucun texte modificatif indiqué ; six alinéas), al. 4 : « La
 *   décision du juge suspend les procédures d'exécution qui auraient été engagées par le créancier. » et « Les
 *   majorations d'intérêts ou les pénalités prévues en cas de retard ne sont pas encourues pendant le délai fixé par le
 *   juge. » Gravité : avertissement, non bloquant. Plus qu'une information : la mesure engagée est suspendue par la
 *   décision du juge (al. 4). Pas un refus : la suspension est l'effet de cette décision, non d'un contrôle de VitFix, et
 *   une mesure engagée avant elle est un fait exact, qu'un refus forcerait à effacer (comme J2 : une donnée fausse vaut
 *   moins qu'une donnée incomplète et signalée) ; la case ne porte ni la date de la décision ni les délais accordés :
 *   VitFix ne sait pas si la mesure précède la décision, ou suit la fin des délais sur une case restée cochée. La
 *   phase suggérée n'en dépend pas ; le dossier se crée comme avant.
 * - J45 (contestation d'assemblée, point 56, suite de J35) : une « Contestation d'assemblée » (type du contentieux) est
 *   une action intentée contre le syndicat par les copropriétaires opposants ou défaillants (L. 1965 art. 42, al. 2,
 *   version en vigueur depuis le 01/06/2020, lu sur Légifrance le 30/10/2026), qui s'y défend sans autorisation de
 *   l'assemblée (D. 1967 art. 55, al. 3) : controlerAutorisationActionEnJustice rend la cause « non_requise », avec ou
 *   sans décision liée. Comportement confirmé ; sa marque « déduit, à confirmer » est retirée du motif et du résultat
 *   (aConfirmer faux, comme pour le recouvrement de charges).
 * - J35 et J36 confirmées : la compréhension des réponses « oui » du 03/11/2026 (ci-dessus) est confirmée, comportement
 *   inchangé : mise à prix sans la case Saisie immobilière ; l'Assemblée et la Résolution du dossier autorisent aussi une
 *   action en justice hors recouvrement (D. 1967 art. 55, al. 1) ; audience et adjudication fixées à l'avance, pas
 *   l'expulsion ; « Audience éventuelle » = audience d'orientation, CPCE R. 322-15 ; « Engagée le » = commandement valant
 *   saisie, CPCE R. 321-1. L'admission d'une action hors recouvrement reste à confirmer pour une autre raison, inchangée :
 *   l'antériorité de la décision à l'introduction de l'action n'est pas contrôlée.
 *
 * Décisions du 17/11/2026 (registre des décisions juridiques, J67 : recommandations R43 à R47, validées en bloc ;
 * textes lus sur Légifrance le 17/11/2026, versions en vigueur à cette date) :
 * - J67, R43 (question 9 fermée) : sous la case « Échéancier », le jalon « Commandement » du dossier est signalé lui aussi.
 *   controlerExecutionSousEcheancierDuJuge lit les jalons et nomme le commandement en tête de l'alerte : « Commandement
 *   daté du JJ/MM/AAAA : procédure d'exécution engagée, suspendue par la décision du juge (C. civ. art. 1343-5, al. 4) »,
 *   avec la réserve de J43 (vérifier sur la décision). Le commandement aux fins de saisie-vente est l'« acte qui engage la
 *   mesure d'exécution forcée » (Cass. com., 17/01/2024, n° 22-20.185, publié) ; sans être lui-même un acte d'exécution
 *   forcée, il l'engage (Cass. 2e civ., avis du 05/03/2026, n° 25-70.021, publié). C. civ. art. 1343-5, al. 4 (en vigueur
 *   depuis le 01/10/2016) : la décision du juge suspend les procédures engagées. executionEngagee et la phase suggérée sont
 *   inchangées. Limites : aucun arrêt lu n'applique l'art. 1343-5 au seul commandement ; le jalon ne dit pas de quel
 *   commandement il s'agit.
 * - J67, R44 (question 1 fermée) : la saisie en vue de la vente se vote à la majorité de l'art. 24 (L. 1965 art. 24, I,
 *   règle par défaut, en vigueur depuis le 18/06/2025, loi n° 2025-541, art. 9 ; ni l'art. 25 ni l'art. 26 ne la visent ;
 *   D. 1967 art. 55, en vigueur depuis le 25/12/2025, ne fixe aucune majorité) ; une majorité plus forte (25 ou 26) est
 *   admise aussi. La marque « à confirmer » de l'art. 24 est retirée. Rappel ajouté : la résolution vise ce copropriétaire
 *   nommément, l'assemblée ne pouvant donner une autorisation générale et à l'avance contre un copropriétaire non désigné
 *   (Cass. 3e civ., 15/02/2006, n° 04-20.261, publié) ; elle peut autoriser la saisie avant le titre exécutoire (Cass. 3e
 *   civ., 03/07/2013, n° 12-18.952, publié). Le décompte des voix sans le débiteur (L. 1965 art. 19-2, al. 5) reste à
 *   brancher (module AG).
 * - J67, R45 (question 2 fermée) : la décision de l'administrateur provisoire porte, comme la résolution d'AG, la mise à
 *   prix et les sommes estimées définitivement perdues. C'est une règle de VitFix : D. 1967 art. 11, I, 11° (en vigueur
 *   depuis le 25/12/2025) ne vise que le projet de résolution notifié avec l'ordre du jour d'une AG ; les deux montants
 *   servent à l'avis du conseil syndical et au mode de financement, précisé « à ces occasions » (art. 62-7, al. 3, en
 *   vigueur depuis le 01/01/2020 : consultation du conseil syndical, réunion des copropriétaires) ; la décision est portée
 *   à sa date au registre (art. 62-8, en vigueur depuis le 01/09/2004) ; la mise à prix sert de toute façon à la procédure
 *   (CPCE art. L. 322-6, al. 1). Le message du refus le dit ; une résolution d'AG garde le sien (le texte l'exige). Zéro
 *   euro reste admis pour les sommes perdues : la règle ne bloque rien en pratique. La décision vise le copropriétaire
 *   nommément (même arrêt de 2006) : rappel ajouté aux deux voies.
 * - J67, R46 (question 4 fermée) : l'hypothèque que le syndic fait inscrire (bloc Hypothèque) n'a qu'un plafond : aucune
 *   inscription pour des créances exigibles depuis plus de cinq ans (L. 1965 art. 19, al. 4, en vigueur depuis le
 *   01/06/2020, ordonnance n° 2019-1101, art. 18) ; postesHorsInscriptionHypotheque est inchangé. L'art. 19-1 (en vigueur
 *   depuis le 01/01/2022, ordonnance n° 2021-1192, art. 35) rattache ces créances à l'hypothèque légale du code civil ;
 *   C. civ. art. 2402, 3° (en vigueur depuis le 01/01/2022) garantit, sur le lot vendu, les créances de l'année courante
 *   et des quatre dernières années échues : une autre garantie, liée à la vente du lot, à modéliser plus tard dans le
 *   module des ventes de lots, sans la mélanger avec l'inscription. Non lus : règles d'inscription et de rang de cette hypothèque
 *   spéciale ; sens de « année » (civile ou exercice).
 * - J67, R47 : la souscription d'une police impayés au nom du syndicat suit la mission de l'ordonnance (L. 1965 art. 29-1,
 *   I, al. 2, en vigueur depuis le 11/04/2024). L'administrateur provisoire décide s'il a reçu ce pouvoir de l'AG, après
 *   avis du conseil syndical sauf urgence (D. 1967 art. 62-7), décision portée à sa date au registre (art. 62-8) ; sinon
 *   l'AG vote (art. 24 par défaut ; contrat type de syndic, D. 1967 annexe 1, annexe au contrat, V, 16°, en vigueur
 *   depuis le 25/12/2025 : souscription soumise au vote de l'AG ; le secours de L. 1965 art. 18, I ne vaut que pour la
 *   responsabilité civile). controlerDecisionSouscriptionAssurance applique les mêmes règles de pouvoirs que la saisie,
 *   sans contrôle de date ; contentieux-assurance-impayes.controlerSouscriptionAssuranceImpayes en fait une alerte, jamais
 *   un refus.
 *
 * Décisions du 30/11/2026 (questions produit, C.7 ; textes relus sur Légifrance le 02/12/2026, versions en vigueur à
 * cette date) :
 * - F46 : la recevabilité du dossier de surendettement du débiteur (fait daté du dossier : contentieux.ts) suspend et
 *   interdit les procédures d'exécution diligentées contre ses biens. suspensionSurendettement en donne la durée ;
 *   controlerExecutionSousSurendettement signale toute saisie en cours (commandement daté, saisie cochée, saisie
 *   immobilière engagée) : avertissement non bloquant, comme J43, et pour les mêmes raisons (la suspension est l'effet de
 *   la recevabilité, non d'un contrôle de VitFix ; une mesure engagée avant elle est un fait exact). Le message dit deux
 *   limites : la vente forcée déjà ordonnée, l'expulsion. Textes : C. consom. art. L. 722-2 (en vigueur depuis le
 *   01/07/2016) : la recevabilité de la demande emporte suspension et interdiction des procédures d'exécution
 *   diligentées à l'encontre des biens du débiteur ainsi que des cessions de rémunération, pour les dettes autres
 *   qu'alimentaires ; L. 722-3 (en vigueur depuis le 01/01/2018) : jusqu'à l'approbation du plan conventionnel de
 *   redressement, la décision imposant les mesures, le jugement prononçant un rétablissement personnel sans liquidation
 *   judiciaire ou le jugement d'ouverture d'un rétablissement personnel avec liquidation judiciaire, sans excéder deux
 *   ans ; L. 722-4 (en vigueur depuis le 01/07/2016) : en cas de saisie immobilière, lorsque la vente forcée a été
 *   ordonnée, le report de la date d'adjudication ne peut résulter que d'une décision du juge chargé de la saisie
 *   immobilière, saisi à cette fin par la commission, pour causes graves et dûment justifiées ; L. 722-5 (version en
 *   vigueur depuis le 20/11/2026, ordonnance n° 2025-1154, art. 3) : interdiction pour le débiteur de payer, en tout ou
 *   partie, une créance autre qu'alimentaire née avant, sauf autorisation du juge des contentieux de la protection
 *   (al. 2) ; cette ordonnance n'y change que le renvoi aux découverts de l'art. L. 311-1 (12° et 13° au lieu de 10° et
 *   11°), déjà visés par la version précédente, en vigueur du 01/01/2020 au 20/11/2026, relue le même jour ; L. 722-6 à
 *   L. 722-9 : la suspension des mesures d'expulsion du logement est prononcée par le juge des
 *   contentieux de la protection, saisi par la commission, hors celles fondées sur un jugement d'adjudication. Ces
 *   textes ont été relus sur Légifrance le 02/12/2026. 🔵 l'expulsion n'est pas nommée parmi les mesures (L. 722-2 ne la
 *   vise pas) ; le dernier jour des deux ans est compté dans la suspension (lecture prudente : ne pas relancer un jour
 *   trop tôt) ; le jour de la fin saisie, la suspension a pris fin. Limites : la vente forcée ordonnée n'est pas un
 *   champ du dossier (le message rappelle toujours la limite) ; L. 722-2 vise les procédures d'exécution, il ne dit rien
 *   de l'action au fond (point non lu). 🔴 À confirmer par le référent métier : L. 722-5, al. 1, se termine par « elles
 *   emportent aussi interdiction de prendre toute garantie ou sûreté » ; la décision notait que l'effet de la
 *   recevabilité sur l'inscription de l'hypothèque légale du syndicat n'avait pas été lu. VitFix ne tranche pas :
 *   controlerHypothequeSousSurendettement signale, sans bloquer et « à confirmer », une hypothèque inscrite pendant la
 *   suspension.
 * - F48 (question 6 fermée) : 0 € est accepté pour les sommes estimées définitivement perdues, sans alerte : c'est le
 *   cas normal quand la vente doit couvrir la dette. 0 € est accepté aussi pour la mise à prix, avec une alerte non
 *   bloquante (controlerMontantsVenteLot) : « mise à prix nulle : sans enchère, le syndicat serait déclaré adjudicataire
 *   d'office à ce montant (CPCE art. L. 322-6, al. 1) et deviendrait propriétaire du lot ; vérifier ».
 *   creerVoiesExecution est inchangé (montant ≥ 0 accepté). CPCE art. L. 322-6 (en vigueur depuis le 01/06/2012) : le
 *   montant de la mise à prix est fixé par le créancier poursuivant ; à défaut d'enchère, celui-ci est déclaré
 *   adjudicataire d'office à ce montant (al. 1) ; le texte ne fixe aucun minimum ; le débiteur peut seulement, en cas
 *   d'insuffisance manifeste, saisir le juge (al. 2). Un refus bloquerait une donnée possible : une alerte suffit.
 * - F49 (question 7 fermée) : champ facultatif « mise à prix fixée par le juge », montant et date de la décision
 *   (`venteLot.miseAPrixJugeCentimes`, `venteLot.miseAPrixJugeLe` ; absents quand rien n'est saisi). La mise à prix votée
 *   reste celle de l'autorisation (D. 1967 art. 11, I, 11°, en vigueur depuis le 25/12/2025) : les contrôles de la
 *   décision liée ne lisent qu'elle. CPCE art. L. 322-6, al. 2 : le débiteur peut, en cas d'insuffisance manifeste du
 *   montant de la mise à prix, saisir le juge afin de voir fixer une mise à prix en rapport avec la valeur vénale de
 *   l'immeuble et les conditions du marché ; toutefois, à défaut d'enchère, le poursuivant ne peut être déclaré
 *   adjudicataire que pour la mise à prix initiale. Les deux montants ont donc chacun un effet : celui du juge pour la
 *   vente, celui qui est voté pour l'adjudication d'office (l'alerte de F48 porte sur la mise à prix votée).
 *   miseAPrixDeLaVente rend celle du juge si elle existe, sinon celle qui est votée ; garantieEnchereDeLaVente calcule
 *   sur elle la garantie de l'enchérisseur (CPCE R. 322-41, relu sur Légifrance le 02/12/2026 : en vigueur depuis le
 *   01/06/2012, « 10 % du montant de la mise à prix », 3 000 € au moins ; le texte ne dit pas laquelle quand le juge en
 *   a fixé une autre) : 🔴 lecture à confirmer par le
 *   référent métier (`aConfirmer` quand la mise à prix du juge sert de base). L'affichage des deux montants relève de
 *   l'écran (non codé).
 * - F50 (question 8 fermée) : les libellés de Gestéam restent à l'écran, avec la désignation du code à côté, comme
 *   aujourd'hui (« Saisie arrêt salaire », « Saisie arrêt loyer » : ce que le cabinet voit tous les jours ; les alertes
 *   de ce module, lues à l'écran, les emploient). Dans les courriers et les actes produits par VitFix, la désignation du
 *   code est employée (designationSaisie) : saisie-vente, saisie-attribution, saisie des rémunérations. Le code des
 *   procédures civiles d'exécution n'emploie plus « saisie-arrêt » ; intitulés lus dans son sommaire sur Légifrance le
 *   02/12/2026 : « La saisie-attribution » (art. L. 211-1 à L. 211-5), « La saisie et la cession des rémunérations »
 *   (art. L. 212-1 à L. 212-16), « La saisie-vente » (art. L. 221-1 à L. 221-6) ; les articles eux-mêmes n'ont pas été
 *   relus ce jour-là. SAISIES_EXECUTION est inchangé. Constat du 02/12/2026 : aucun gabarit de courrier ni acte ne nomme
 *   une saisie (gabarits-courrier.ts, domain/actes/) ; un test le garde, la règle vaut pour ceux qui viendront.
 *
 * 🔵 Déduit :
 * - la saisie immobilière est ENGAGÉE dès qu'une de ses dates (Engagée le, Audience éventuelle, Adjudication) est saisie ;
 *   cochée sans date, elle se prépare (projet de résolution) et n'exige encore rien ; son PREMIER ACTE est la date la
 *   plus ancienne des trois, nommée par le libellé de son champ ;
 * - REFUS STRUCTUREL à la création du dossier (contentieux.creerDossierContentieux → exigerAutorisationVente) : une saisie
 *   immobilière engagée sans décision liée (résolution d'AG, ou décision de l'administrateur provisoire) ou sans les deux
 *   montants est refusée. Les quatre autres saisies, l'expulsion et l'hypothèque n'exigent rien (art. 55, al. 3 ; L. 1965
 *   art. 19, al. 2) ;
 * - CONTRÔLE DE FOND (controlerAutorisationSaisieVente, sur le modèle de fonds-travaux.controlerAffectationFondsTravaux) :
 *   décision prise au plus tard le jour du premier acte de la saisie ; résolution adoptée, assemblée de la même
 *   copropriété ; décision de l'administrateur provisoire, datée comme au registre (art. 62-8), admise seulement sous le
 *   régime de l'art. 29-1, selon les pouvoirs de l'AG que l'ordonnance lui confie (même lecture que
 *   decisions-annuelles-ag.ts) ; le régime et les pouvoirs confiés sont ceux en vigueur à la date de la décision ; une
 *   résolution votée alors que l'ordonnance confie tous les pouvoirs de l'AG à l'administrateur provisoire est refusée :
 *   l'AG ne les a plus (art. 29-1, I, al. 2). Le refus est un garde-fou de gestion, pas une nullité constatée au profit
 *   du débiteur (art. 55, al. 2) ;
 * - la décision admise de l'administrateur provisoire rappelle l'art. 62-7 (avis du conseil syndical sauf urgence, mode
 *   de financement) : aucune donnée ne permet de le contrôler ;
 * - le titre exécutoire de la saisie immobilière et de l'expulsion se lit sur les jalons Jugement et Ordonnance du même
 *   dossier (et l'adjudication pour l'expulsion) : un titre venu d'un autre dossier reste possible, d'où un signalement à
 *   confirmer ;
 * - la mise en demeure précède l'inscription de l'hypothèque d'au moins un jour : datée du jour même, elle n'a pu
 *   « rester infructueuse » ; VitFix n'impose pas d'autre délai ;
 * - cinq ans de l'art. 19, al. 4 comptés de date à date depuis l'exigibilité ; sans quantième identique (29 février), le
 *   dernier jour du mois (dates.ajouterMois) ;
 * - la mise à prix et les sommes estimées définitivement perdues sont des DONNÉES saisies, telles que votées (aucun texte
 *   n'en fixe le calcul). Gestéam range la mise à prix dans le bloc Hypothèque ; VitFix la range avec les sommes perdues
 *   (`venteLot`), parce que le même projet de résolution porte les deux ;
 * - une saisie cochée, une saisie immobilière engagée ou une expulsion datée met le dossier « Exécution en cours »
 *   (executionEngagee) ; l'hypothèque est une sûreté, pas une exécution, ni la case « Échéancier » (J33) ; « Saisie
 *   mobilière » désigne la saisie-vente (article non relu) ;
 * - la désignation d'un administrateur provisoire arrête les exécutions des créanciers DU syndicat (L. 1965 art. 29-3, I,
 *   al. 3), pas celles du syndicat contre un copropriétaire : elle ne bloque pas la saisie ;
 * - garantie de l'enchérisseur arrondie au centime supérieur (le texte ne dit rien de l'arrondi).
 *
 * 🔴 Non établi — questions exactes : toutes les questions numérotées sont fermées (les n° 3 et 5 par J35 et J36, les
 * n° 1, 2, 4 et 9 par J67, les n° 6, 7 et 8 par les décisions du 30/11/2026, F48 à F50, ci-dessus ; les numéros restent
 * ceux que le code cite). Restent les deux points « à confirmer » des décisions du 30/11/2026 : l'hypothèque inscrite
 * pendant la suspension du surendettement (F46) et la garantie de l'enchérisseur calculée sur la mise à prix du juge
 * (F49).
 *
 * Branchements à faire plus tard (fichiers d'autres PR, écran) : suivi « à faire » (audience d'adjudication à venir,
 * saisie en vue de la vente non autorisée ; NATURES_SUIVI.contentieux est figé) ; alerte de
 * controlerExecutionSousEcheancierDuJuge (J43), qu'aucun flux n'appelle encore : à produire dans le suivi « à faire » et
 * la fiche du contentieux (écran : Frédéric), faute de quoi l'exécution engagée sous l'échéancier du juge n'est pas
 * signalée ; compte rendu à la prochaine AG des actions introduites (art. 55, al. 4) ; décompte des voix sans le débiteur
 * (art. 19-2, al. 5, module AG) ; notification du projet avec l'ordre du jour (art. 11, I) ; reglementsSurContentieux
 * par le compteId du dossier ; registre des décisions de l'administrateur provisoire (art. 62-8 : référence et date) et
 * avis du conseil syndical (art. 62-7) ; table des contentieux et onglet Règlements (Frédéric) ; contrat d'assurance
 * impayés relié à sa décision de souscription (J67, R47) : aucun champ du contrat ne la porte, enregistrement à brancher,
 * alerte à produire sur la fiche du contrat (écran : Frédéric) ; hypothèque spéciale de C. civ. art. 2402, 3° (J67, R46),
 * à modéliser dans le module des ventes de lots (opposition sur le prix). Décisions du 30/11/2026 : aucun flux
 * n'appelle encore controlerExecutionSousSurendettement ni controlerHypothequeSousSurendettement (F46),
 * controlerMontantsVenteLot (F48), garantieEnchereDeLaVente (F49) ni designationSaisie (F50) : à produire dans le suivi
 * « à faire », la fiche du contentieux et les gabarits (écran et gabarits : hors de ce module) ; champs de saisie de la
 * mise à prix du juge et affichage des deux montants (F49) : écran.
 */

// ─── Référentiel des saisies (tenu à part du point 29) ─────────────────────────────────────────────────────────────

/** Cases de saisie du bloc Voie d'exécution (tranche 42), avec la désignation et l'article du code quand ils sont lus. */
export const SAISIES_EXECUTION = [
  { cle: 'mobiliere', libelle: 'Saisie mobilière', designationCode: 'Saisie-vente', fondement: null },
  { cle: 'attribution', libelle: 'Saisie attribution', designationCode: 'Saisie-attribution', fondement: 'CPCE art. L. 211-1' },
  {
    cle: 'arretSalaire',
    libelle: 'Saisie arrêt salaire',
    designationCode: 'Saisie des rémunérations',
    fondement: 'CPCE art. L. 212-1 et suivants',
  },
  {
    cle: 'arretLoyer',
    libelle: 'Saisie arrêt loyer',
    designationCode: 'Saisie-attribution des loyers dus au copropriétaire',
    fondement: 'CPCE art. L. 211-1 ; L. 1965 art. 19, al. 5 et 19-2, al. 4',
  },
] as const
export type SaisieExecution = (typeof SAISIES_EXECUTION)[number]['cle']

const CLES_SAISIES: ReadonlySet<string> = new Set(SAISIES_EXECUTION.map((s) => s.cle))

/** Où la saisie est nommée : à l'écran, ou dans un courrier ou un acte produit par VitFix. */
export type UsageDesignationSaisie = 'ecran' | 'courrier_ou_acte'

/**
 * Décision du 30/11/2026 (F50) : nom d'une saisie selon l'usage. À l'écran, le libellé de Gestéam (la désignation du
 * code s'affiche à côté) ; dans un courrier ou un acte, la désignation du code. Lève une erreur pour une saisie ou un
 * usage inconnus.
 */
export function designationSaisie(cle: SaisieExecution, usage: UsageDesignationSaisie): string {
  const saisie = SAISIES_EXECUTION.find((s) => s.cle === cle)
  if (saisie === undefined) throw new Error(`Saisie inconnue : « ${String(cle)} ».`)
  if (usage === 'ecran') return saisie.libelle
  if (usage === 'courrier_ou_acte') return saisie.designationCode
  throw new Error(`Usage inconnu pour nommer une saisie : « ${String(usage)} ».`)
}

// ─── Types ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SaisieImmobiliere {
  /** « Engagée le » : signification du commandement de payer valant saisie (CPCE R. 321-1 ; J36). */
  engageeLe: string | null
  /** « Audience éventuelle » : audience d'orientation (CPCE R. 322-15 ; J36), fixée à l'avance. */
  audienceLe: string | null
  /** « Adjudication », fixée à l'avance (J36). */
  adjudicationLe: string | null
}

export interface HypothequeContentieux {
  /** « Date » du bloc Hypothèque : inscription. */
  inscriteLe: string | null
  /** « Montant » garanti. */
  montantCentimes: number | null
}

/** Montants du projet de résolution qui autorise la saisie immobilière (D. 1967 art. 11, I, 11°). */
export interface VenteLot {
  /** « Mise à prix par l'AG » (CPCE L. 322-6 : fixée par le créancier poursuivant). */
  miseAPrixCentimes: number | null
  /** Sommes estimées définitivement perdues : absentes de Gestéam. */
  sommesEstimeesPerduesCentimes: number | null
  /** « Mise à prix fixée par le juge » (F49 ; CPCE L. 322-6, al. 2) : montant ; absent : aucune. */
  miseAPrixJugeCentimes?: number
  /** Date de la décision du juge qui fixe cette mise à prix (F49) ; absente : non renseignée. */
  miseAPrixJugeLe?: string
}

/** Saisie de la vente du lot : les champs du juge acceptent null (aucune saisie). */
export type SaisieVenteLot = Partial<Omit<VenteLot, 'miseAPrixJugeCentimes' | 'miseAPrixJugeLe'>> & {
  miseAPrixJugeCentimes?: number | null
  miseAPrixJugeLe?: string | null
}

export interface VoiesExecutionContentieux {
  /** Case Saisie immobilière ; null : non cochée. */
  saisieImmobiliere: SaisieImmobiliere | null
  /** Cases cochées, dans l'ordre du référentiel. */
  saisies: readonly SaisieExecution[]
  /** Case « Échéancier » : échéancier fixé par décision du juge (J33 ; lue par contentieux.echeancierDuContentieux). */
  caseEcheancier: boolean
  expulsionLe: string | null
  hypotheque: HypothequeContentieux | null
  venteLot: VenteLot | null
}

export interface SaisieVoiesExecution {
  saisieImmobiliere?: Partial<SaisieImmobiliere> | null
  saisies?: readonly string[]
  caseEcheancier?: boolean
  expulsionLe?: string | null
  hypotheque?: Partial<HypothequeContentieux> | null
  venteLot?: SaisieVenteLot | null
}

export const SANS_VOIES_EXECUTION: Readonly<VoiesExecutionContentieux> = Object.freeze({
  saisieImmobiliere: null,
  saisies: Object.freeze([]),
  caseEcheancier: false,
  expulsionLe: null,
  hypotheque: null,
  venteLot: null,
})

/**
 * Décision qui autorise le contentieux : résolution d'une assemblée (listes Assemblée et Résolution de la fiche ; sa date
 * est celle de l'assemblée, lue par l'appelant), ou décision de l'administrateur provisoire de l'art. 29-1 portée à sa
 * date au registre (D. 1967 art. 62-8). Même forme que decisions-annuelles-ag.SourceDecisionAnnuelle, plus la date de la
 * décision de l'administrateur provisoire, qu'aucune table ne donne.
 */
export type SourceDecisionContentieux =
  | { origine: 'assemblee'; agId: string; resolutionId: string }
  | { origine: 'administrateur'; reference: string; date: string }

// ─── Création ────────────────────────────────────────────────────────────────────────────────────────────────────

const estAbsent = (valeur: unknown): valeur is null | undefined => valeur === undefined || valeur === null

function dateOuNull(champ: string, valeur: unknown): string | null {
  if (estAbsent(valeur)) return null
  if (!estDateIsoValide(valeur)) throw new Error(`Date invalide pour « ${champ} » (${String(valeur)}) : AAAA-MM-JJ attendu.`)
  return valeur
}

function centimesOuNull(champ: string, valeur: unknown): number | null {
  if (estAbsent(valeur)) return null
  if (typeof valeur !== 'number' || !Number.isInteger(valeur) || valeur < 0)
    throw new Error(`Montant invalide pour « ${champ} » (${String(valeur)}) : centimes entiers positifs ou nuls attendus.`)
  return valeur
}

const saisieImmobiliereNormalisee = (saisie: Partial<SaisieImmobiliere> | null | undefined): SaisieImmobiliere | null =>
  estAbsent(saisie)
    ? null
    : {
        engageeLe: dateOuNull('Engagée le', saisie.engageeLe),
        audienceLe: dateOuNull('Audience éventuelle', saisie.audienceLe),
        adjudicationLe: dateOuNull('Adjudication', saisie.adjudicationLe),
      }

function saisiesNormalisees(saisies: readonly string[] | undefined): SaisieExecution[] {
  const cochees = new Set(saisies ?? [])
  for (const cle of cochees) if (!CLES_SAISIES.has(cle)) throw new Error(`Saisie inconnue : « ${cle} ».`)
  return SAISIES_EXECUTION.map((s) => s.cle).filter((cle) => cochees.has(cle))
}

const hypothequeNormalisee = (saisie: Partial<HypothequeContentieux> | null | undefined): HypothequeContentieux | null =>
  estAbsent(saisie)
    ? null
    : {
        inscriteLe: dateOuNull("Hypothèque (date d'inscription)", saisie.inscriteLe),
        montantCentimes: centimesOuNull('Hypothèque (montant)', saisie.montantCentimes),
      }

/** Mise à prix fixée par le juge (F49) : champs présents seulement s'ils sont saisis ; la date seule est refusée. */
function miseAPrixDuJugeNormalisee(saisie: SaisieVenteLot): Pick<VenteLot, 'miseAPrixJugeCentimes' | 'miseAPrixJugeLe'> {
  const montant = centimesOuNull('Mise à prix fixée par le juge', saisie.miseAPrixJugeCentimes)
  const decideLe = dateOuNull('Mise à prix fixée par le juge (date de la décision)', saisie.miseAPrixJugeLe)
  if (montant === null) {
    if (decideLe !== null) throw new Error('Mise à prix fixée par le juge : montant attendu avec la date de la décision.')
    return {}
  }
  return decideLe === null ? { miseAPrixJugeCentimes: montant } : { miseAPrixJugeCentimes: montant, miseAPrixJugeLe: decideLe }
}

const venteLotNormalisee = (saisie: SaisieVenteLot | null | undefined): VenteLot | null =>
  estAbsent(saisie)
    ? null
    : {
        miseAPrixCentimes: centimesOuNull('Mise à prix', saisie.miseAPrixCentimes),
        sommesEstimeesPerduesCentimes: centimesOuNull('Sommes estimées définitivement perdues', saisie.sommesEstimeesPerduesCentimes),
        ...miseAPrixDuJugeNormalisee(saisie),
      }

/**
 * Normalise le bloc Voie d'exécution et l'hypothèque : saisies sans doublon dans l'ordre du référentiel, champs absents →
 * null. Refuse une saisie inconnue, une date non ISO, un montant qui n'est pas un entier de centimes ≥ 0.
 */
export function creerVoiesExecution(saisie: SaisieVoiesExecution): VoiesExecutionContentieux {
  const caseEcheancier = saisie.caseEcheancier ?? false
  if (typeof caseEcheancier !== 'boolean')
    throw new Error(`Case « Échéancier » invalide (${String(caseEcheancier)}) : oui ou non attendu.`)
  return {
    saisieImmobiliere: saisieImmobiliereNormalisee(saisie.saisieImmobiliere),
    saisies: saisiesNormalisees(saisie.saisies),
    caseEcheancier,
    expulsionLe: dateOuNull('Expulsion', saisie.expulsionLe),
    hypotheque: hypothequeNormalisee(saisie.hypotheque),
    venteLot: venteLotNormalisee(saisie.venteLot),
  }
}

/** Date de la décision de l'administrateur provisoire, vérifiée (erreur si elle n'est pas ISO). */
function dateDecisionAdministrateur(date: unknown): string {
  if (!estDateIsoValide(date))
    throw new Error(
      `Décision de l'administrateur provisoire : date de la décision invalide (${String(date)}) : AAAA-MM-JJ attendu (portée à sa date au registre, D. 1967 art. 62-8).`,
    )
  return date
}

/** Décision liée, identifiants rognés. Refuse un identifiant vide, une date de décision non ISO ou une origine inconnue. */
export function creerDecisionContentieux(saisie: SourceDecisionContentieux): SourceDecisionContentieux {
  if (saisie?.origine === 'assemblee') {
    const agId = saisie.agId?.trim() ?? ''
    const resolutionId = saisie.resolutionId?.trim() ?? ''
    if (agId === '' || resolutionId === '')
      throw new Error("Décision d'assemblée : l'assemblée et la résolution qui autorisent le contentieux sont attendues.")
    return { origine: 'assemblee', agId, resolutionId }
  }
  if (saisie?.origine === 'administrateur') {
    const reference = saisie.reference?.trim() ?? ''
    if (reference === '')
      throw new Error("Décision de l'administrateur provisoire : référence de la décision attendue (registre, D. 1967 art. 62-8).")
    return { origine: 'administrateur', reference, date: dateDecisionAdministrateur(saisie.date) }
  }
  throw new Error(
    `Origine de la décision inconnue (${String((saisie as { origine?: unknown } | null)?.origine)}) : assemblée ou administrateur provisoire attendus.`,
  )
}

// ─── Engagement et refus structurel ──────────────────────────────────────────────────────────────────────────────

export type ChampDateVoieExecution = 'engageeLe' | 'audienceLe' | 'adjudicationLe' | 'expulsionLe' | 'inscriteLe' | 'miseAPrixJugeLe'

/** Libellé accordé et date fixée à l'avance (future admise) ou constat (J36). */
const DATES_VOIES: Record<ChampDateVoieExecution, { datee: string; futurAdmis: boolean }> = {
  engageeLe: { datee: 'Engagement de la saisie immobilière daté', futurAdmis: false },
  audienceLe: { datee: 'Audience de saisie immobilière datée', futurAdmis: true },
  adjudicationLe: { datee: 'Adjudication datée', futurAdmis: true },
  expulsionLe: { datee: 'Expulsion datée', futurAdmis: false },
  inscriteLe: { datee: "Inscription de l'hypothèque datée", futurAdmis: false },
  miseAPrixJugeLe: { datee: 'Mise à prix fixée par le juge datée', futurAdmis: false },
}

/** Acte daté de la saisie immobilière : champ de la fiche et date. */
interface ActeSaisie {
  champ: keyof SaisieImmobiliere
  date: string
}

const CHAMPS_SAISIE_IMMOBILIERE: readonly (keyof SaisieImmobiliere)[] = ['engageeLe', 'audienceLe', 'adjudicationLe']

/** Premier acte daté de la saisie immobilière (date la plus ancienne ; à égalité, ordre de la fiche) ; null : aucun. */
function premierActeSaisie(saisie: SaisieImmobiliere | null): ActeSaisie | null {
  if (saisie === null) return null
  let premier: ActeSaisie | null = null
  for (const champ of CHAMPS_SAISIE_IMMOBILIERE) {
    const date = saisie[champ]
    if (date !== null && (premier === null || date < premier.date)) premier = { champ, date }
  }
  return premier
}

/** Acte nommé par le libellé de son champ : « Audience de saisie immobilière datée du 01/03/2026 ». */
const libelleActe = ({ champ, date }: ActeSaisie): string => `${DATES_VOIES[champ].datee} du ${dateIsoVersFr(date)}`

/** Saisie en vue de la vente engagée (🔵) : case cochée et au moins une de ses dates saisie. */
export function saisieVenteEngagee(voies: VoiesExecutionContentieux | null | undefined): boolean {
  return premierActeSaisie(voies?.saisieImmobiliere ?? null) !== null
}

/** Mesure d'exécution en cours (🔵) : saisie cochée, saisie immobilière engagée ou expulsion datée. */
export function executionEngagee(voies: VoiesExecutionContentieux | null | undefined): boolean {
  if (estAbsent(voies)) return false
  return voies.saisies.length > 0 || voies.expulsionLe !== null || saisieVenteEngagee(voies)
}

// ─── Exécution engagée sous l'échéancier du juge (décisions J43 et J67, R43) ─────────────────────────────────────

export const FONDEMENT_SUSPENSION_EXECUTION = 'C. civ. art. 1343-5, al. 4'

/** C. civ. art. 1343-5, al. 4, première phrase (relue sur Légifrance le 06/11/2026, puis le 17/11/2026). */
const SUSPENSION_PAR_LE_JUGE = "« La décision du juge suspend les procédures d'exécution qui auraient été engagées par le créancier. »"

/** Saisies engagées, dans l'ordre de la fiche : saisies cochées, premier acte de la saisie immobilière. */
function saisiesEngagees(voies: VoiesExecutionContentieux): string[] {
  const mesures: string[] = SAISIES_EXECUTION.filter((s) => voies.saisies.includes(s.cle)).map((s) => s.libelle)
  const premier = premierActeSaisie(voies.saisieImmobiliere)
  if (premier !== null) mesures.push(libelleActe(premier))
  return mesures
}

/** Mesures engagées, dans l'ordre de la fiche : saisies cochées, premier acte de la saisie immobilière, expulsion datée. */
function mesuresEngagees(voies: VoiesExecutionContentieux): string[] {
  const mesures = saisiesEngagees(voies)
  if (voies.expulsionLe !== null) mesures.push(`${DATES_VOIES.expulsionLe.datee} du ${dateIsoVersFr(voies.expulsionLe)}`)
  return mesures
}

/**
 * Jalon « Commandement » du dossier : il engage la mesure d'exécution forcée (Cass. com., 17/01/2024, n° 22-20.185),
 * que la décision du juge suspend (J67, R43).
 */
const libelleCommandement = (date: string): string =>
  `Commandement daté du ${dateIsoVersFr(date)} : procédure d'exécution engagée, suspendue par la décision du juge (${FONDEMENT_SUSPENSION_EXECUTION})`

export interface AlerteExecutionSousEcheancier {
  code: 'execution_engagee_sous_echeancier_du_juge'
  /** Avertissement, non bloquant (décision J43 ; gravité justifiée dans l'en-tête). */
  gravite: 'avertissement'
  bloquant: false
  /** Commandement daté (J67, R43), puis mesures engagées, dans l'ordre de la fiche. */
  mesures: string[]
  message: string
  fondement: string
}

/** Dossier lu sous la case « Échéancier », typé par sa structure (contentieux.DossierContentieux y répond). */
export interface DossierSousEcheancier {
  voiesExecution?: VoiesExecutionContentieux
  /** Jalons du dossier : seul le commandement est lu (J67, R43). */
  jalons?: Partial<Record<'commandement', string>>
}

/**
 * Décisions J43 et J67, R43 : case « Échéancier » cochée (échéancier fixé par décision du juge, J33) et procédure
 * d'exécution déjà engagée sur le même dossier (commandement daté, ou mesure d'executionEngagee) : avertissement non
 * bloquant, qui nomme le commandement puis chaque mesure ; null sinon. Signale, ne refuse pas : le dossier reste tel quel.
 */
export function controlerExecutionSousEcheancierDuJuge(dossier: DossierSousEcheancier): AlerteExecutionSousEcheancier | null {
  const voies = dossier.voiesExecution
  if (voies === undefined || !voies.caseEcheancier) return null
  const commandement = dossier.jalons?.commandement
  const mesures = [...(commandement ? [libelleCommandement(commandement)] : []), ...mesuresEngagees(voies)]
  if (mesures.length === 0) return null
  return {
    code: 'execution_engagee_sous_echeancier_du_juge',
    gravite: 'avertissement',
    bloquant: false,
    mesures,
    message: `Case « Échéancier » cochée (échéancier fixé par décision du juge) et exécution engagée sur le même dossier : ${mesures.join(' ; ')}. ${SUSPENSION_PAR_LE_JUGE} (${FONDEMENT_SUSPENSION_EXECUTION}) : vérifier sur la décision, dont le dossier ne porte ni la date ni les délais, l'état de ces mesures.`,
    fondement: FONDEMENT_SUSPENSION_EXECUTION,
  }
}

// ─── Saisie en cours sous la recevabilité du surendettement (décision du 30/11/2026, F46) ────────────────────────

/** « Cette suspension et cette interdiction ne peuvent excéder deux ans. » (C. consom. art. L. 722-3, al. 2). */
export const DUREE_MAX_SUSPENSION_SURENDETTEMENT_MOIS = 24

export const FONDEMENT_SUSPENSION_SURENDETTEMENT = 'C. consom. art. L. 722-2 à L. 722-5'

/** Autorisation du juge des contentieux de la protection d'accomplir un acte interdit (C. consom. art. L. 722-5, al. 2). */
export interface AutorisationJugeSurendettement {
  /** Date de la décision du juge. */
  decideLe: string
  /** Ce que la décision autorise (texte libre) ; absent ou null : non renseigné. */
  objet?: string | null
}

/** Faits du surendettement portés par le dossier, typés par leur structure (contentieux.DossierContentieux y répond). */
export interface FaitsSurendettement {
  /** « Recevabilité du dossier de surendettement » : date de la décision ; absente ou null : aucune. */
  surendettementRecevableLe?: string | null
  /** Fin de la suspension : plan approuvé, mesures imposées, jugement de rétablissement personnel (L. 722-3) ; null : pas encore. */
  surendettementFinSuspensionLe?: string | null
  /** « Autorisation du juge » (L. 722-5, al. 2) ; absente ou null : aucune. */
  surendettementAutorisationDuJuge?: AutorisationJugeSurendettement | null
}

export interface SuspensionSurendettement {
  recevableLe: string
  /** Fin saisie (plan, mesures imposées, jugement) ; null : pas encore. */
  finLe: string | null
  /** Terme légal : deux ans après la recevabilité (L. 722-3, al. 2). */
  finAuPlusTardLe: string
  /** La suspension court au jour donné ; sans jour donné, tant qu'aucune fin n'est saisie. */
  enCours: boolean
  /** Pourquoi elle ne court pas ; null quand elle court. */
  cause: 'pas_encore_recevable' | 'fin_saisie' | 'deux_ans_ecoules' | null
}

/**
 * Suspension des procédures d'exécution née de la recevabilité du surendettement (F46 ; C. consom. art. L. 722-2 et
 * L. 722-3) : de la date de recevabilité à la fin saisie (ce jour-là, elle a pris fin), deux ans au plus (🔵 dernier
 * jour compris). null sans recevabilité datée. Sans `aujourdhui`, les faits sont lus tels quels (en cours tant qu'aucune
 * fin n'est saisie ; le terme des deux ans n'est pas contrôlé) : une recevabilité datée est tenue pour acquise, même
 * datée dans le futur, comme tout fait daté du dossier. Pour la relance, passer la date du jour.
 */
export function suspensionSurendettement(dossier: FaitsSurendettement, aujourdhui?: string): SuspensionSurendettement | null {
  if (aujourdhui !== undefined) verifierAujourdhui(aujourdhui)
  const recevableLe = dossier.surendettementRecevableLe ?? null
  if (recevableLe === null) return null
  const finLe = dossier.surendettementFinSuspensionLe ?? null
  const finAuPlusTardLe = ajouterMois(recevableLe, DUREE_MAX_SUSPENSION_SURENDETTEMENT_MOIS)
  let cause: SuspensionSurendettement['cause'] = null
  if (aujourdhui !== undefined && aujourdhui < recevableLe) cause = 'pas_encore_recevable'
  else if (finLe !== null && (aujourdhui === undefined || finLe <= aujourdhui)) cause = 'fin_saisie'
  else if (aujourdhui !== undefined && aujourdhui > finAuPlusTardLe) cause = 'deux_ans_ecoules'
  return { recevableLe, finLe, finAuPlusTardLe, enCours: cause === null, cause }
}

export interface AlerteExecutionSousSurendettement {
  code: 'execution_engagee_sous_surendettement'
  /** Avertissement, non bloquant, comme J43 (décision du 30/11/2026, F46). */
  gravite: 'avertissement'
  bloquant: false
  /** Commandement daté, puis saisies engagées, dans l'ordre de la fiche ; l'expulsion n'y figure pas. */
  mesures: string[]
  message: string
  fondement: string
}

/** Dossier lu sous la recevabilité du surendettement, typé par sa structure (contentieux.DossierContentieux y répond). */
export interface DossierSousSurendettement extends FaitsSurendettement {
  voiesExecution?: VoiesExecutionContentieux
  /** Jalons du dossier : seul le commandement est lu (il engage la procédure d'exécution : J67, R43). */
  jalons?: Partial<Record<'commandement', string>>
}

/** Limites dites par le message (F46) : vente forcée déjà ordonnée (L. 722-4) ; expulsion (L. 722-6 et suivants). */
const LIMITES_SUSPENSION_SURENDETTEMENT =
  "Deux limites : si la vente forcée d'une saisie immobilière est déjà ordonnée, seul le juge chargé de la saisie immobilière peut reporter l'adjudication, saisi par la commission (art. L. 722-4) ; l'expulsion n'est pas visée : sa suspension relève du juge (art. L. 722-6 et suivants)."

function rappelAutorisationDuJuge(autorisation: AutorisationJugeSurendettement | null | undefined): string {
  if (estAbsent(autorisation)) return ''
  const objet = autorisation.objet ? ` : ${autorisation.objet}` : ''
  return ` Autorisation du juge des contentieux de la protection du ${dateIsoVersFr(autorisation.decideLe)} (art. L. 722-5, al. 2)${objet} ; elle porte sur les actes du débiteur : vérifier sa portée sur la décision.`
}

/**
 * Décision du 30/11/2026 (F46) : dossier de surendettement déclaré recevable et saisie en cours sur le même dossier
 * (commandement daté, saisie cochée, saisie immobilière engagée), tant que la suspension court à `aujourdhui` :
 * avertissement non bloquant, qui nomme chaque mesure et dit les deux limites ; null sinon. Signale, ne refuse pas.
 */
export function controlerExecutionSousSurendettement(
  dossier: DossierSousSurendettement,
  aujourdhui: string,
): AlerteExecutionSousSurendettement | null {
  const suspension = suspensionSurendettement(dossier, aujourdhui)
  if (suspension === null || !suspension.enCours) return null
  const commandement = dossier.jalons?.commandement
  const mesures = [
    ...(commandement ? [`Commandement daté du ${dateIsoVersFr(commandement)} : procédure d'exécution engagée`] : []),
    ...(dossier.voiesExecution === undefined ? [] : saisiesEngagees(dossier.voiesExecution)),
  ]
  if (mesures.length === 0) return null
  return {
    code: 'execution_engagee_sous_surendettement',
    gravite: 'avertissement',
    bloquant: false,
    mesures,
    message: `Dossier de surendettement déclaré recevable le ${dateIsoVersFr(suspension.recevableLe)} et saisie en cours sur le même dossier : ${mesures.join(' ; ')}. La recevabilité emporte suspension et interdiction des procédures d'exécution diligentées à l'encontre des biens du débiteur (C. consom. art. L. 722-2), jusqu'au plan, aux mesures imposées ou au jugement de rétablissement personnel, deux ans au plus (art. L. 722-3 : au plus tard le ${dateIsoVersFr(suspension.finAuPlusTardLe)}) : vérifier l'état de ces mesures. ${LIMITES_SUSPENSION_SURENDETTEMENT}${rappelAutorisationDuJuge(dossier.surendettementAutorisationDuJuge)}`,
    fondement: FONDEMENT_SUSPENSION_SURENDETTEMENT,
  }
}

export interface AlerteHypothequeSousSurendettement {
  code: 'hypotheque_inscrite_sous_surendettement'
  gravite: 'avertissement'
  bloquant: false
  /** Lecture du texte non tranchée : à confirmer par le référent métier. */
  aConfirmer: true
  message: string
  fondement: string
}

/**
 * 🔴 À confirmer (en-tête, F46) : hypothèque inscrite pendant la suspension née de la recevabilité du surendettement.
 * C. consom. art. L. 722-5, al. 1, in fine : la suspension et l'interdiction « emportent aussi interdiction de prendre
 * toute garantie ou sûreté ». Sa portée sur l'hypothèque légale du syndicat n'est pas tranchée : avertissement non
 * bloquant, « à confirmer » ; null hors de la suspension ou sans date d'inscription.
 */
export function controlerHypothequeSousSurendettement(dossier: DossierSousSurendettement): AlerteHypothequeSousSurendettement | null {
  const inscriteLe = dossier.voiesExecution?.hypotheque?.inscriteLe ?? null
  if (inscriteLe === null) return null
  const suspension = suspensionSurendettement(dossier, inscriteLe)
  if (suspension === null || !suspension.enCours) return null
  return {
    code: 'hypotheque_inscrite_sous_surendettement',
    gravite: 'avertissement',
    bloquant: false,
    aConfirmer: true,
    message: `Hypothèque inscrite le ${dateIsoVersFr(inscriteLe)}, après la recevabilité du dossier de surendettement (${dateIsoVersFr(suspension.recevableLe)}) : la suspension et l'interdiction des procédures d'exécution « emportent aussi interdiction de prendre toute garantie ou sûreté » (C. consom. art. L. 722-5, al. 1) ; portée sur l'hypothèque légale du syndicat à confirmer avant de s'en prévaloir.`,
    fondement: 'C. consom. art. L. 722-5, al. 1',
  }
}

const FONDEMENT_AUTORISATION = 'D. 1967 art. 55, al. 1 et 3'
const FONDEMENT_MONTANTS = 'D. 1967 art. 11, I, 11°'
const FONDEMENT_POUVOIRS_AP = 'L. 1965 art. 29-1, I, al. 2 ; D. 1967 art. 62-8'
const FONDEMENT_DECISION_AP = 'L. 1965 art. 29-1, I, al. 2 ; D. 1967 art. 62-7 et 62-8'

/** Montants du projet de résolution manquants, au singulier de la phrase (« sans mise à prix »). */
function montantsManquants(venteLot: VenteLot | null): string[] {
  const manquants: string[] = []
  if (estAbsent(venteLot?.miseAPrixCentimes)) manquants.push('mise à prix')
  if (estAbsent(venteLot?.sommesEstimeesPerduesCentimes)) manquants.push('sommes estimées définitivement perdues')
  return manquants
}

/** Résolution d'AG : le texte exige les deux montants (D. 1967 art. 11, I, 11°). */
const MONTANTS_EXIGES_PAR_LE_TEXTE = `le projet de résolution qui l'autorise en mentionne le montant (${FONDEMENT_MONTANTS})`

/** Décision de l'administrateur provisoire : les deux montants sont une règle de VitFix, aucun texte (J67, R45). */
const MONTANTS_EXIGES_PAR_VITFIX = `exigé par VitFix, par analogie avec ${FONDEMENT_MONTANTS} ; utile à l'avis du conseil syndical et au mode de financement (art. 62-7) ; aucun texte ne l'impose à la décision de l'administrateur provisoire`
const FONDEMENT_MONTANTS_AP = `Règle de VitFix, par analogie avec ${FONDEMENT_MONTANTS} ; D. 1967 art. 62-7`

const messageMontants = (sujet: string, manquants: readonly string[], decision: SourceDecisionContentieux): string =>
  `${sujet} sans ${manquants.join(' et ')} : ${decision.origine === 'administrateur' ? MONTANTS_EXIGES_PAR_VITFIX : MONTANTS_EXIGES_PAR_LE_TEXTE}.`

/**
 * Refus structurel (appelé par contentieux.creerDossierContentieux) : une saisie immobilière engagée exige une décision
 * liée et les deux montants (projet de résolution ; décision de l'administrateur provisoire : règle de VitFix, J67, R45).
 * Les autres voies d'exécution n'exigent rien (art. 55, al. 3).
 */
export function exigerAutorisationVente(
  voies: VoiesExecutionContentieux | null | undefined,
  decision: SourceDecisionContentieux | null | undefined,
): void {
  if (!saisieVenteEngagee(voies)) return
  if (estAbsent(decision))
    throw new Error(
      `Saisie immobilière engagée sans décision liée : rattacher la résolution d'assemblée qui l'autorise, ou la décision de l'administrateur provisoire investi des pouvoirs de l'assemblée (${FONDEMENT_AUTORISATION}).`,
    )
  const manquants = montantsManquants(voies?.venteLot ?? null)
  if (manquants.length > 0) throw new Error(messageMontants('Saisie immobilière engagée', manquants, decision))
}

// ─── Contrôle de fond ────────────────────────────────────────────────────────────────────────────────────────────

/** Assemblée liée, lue par l'appelant ; `date` en ISO (dates.dateVersIso pour la table `ags`). */
export interface AssembleeLiee {
  id: string
  coproprieteId: string
  date: string
}

export interface ContexteAutorisationVente {
  /** Résolution désignée par la décision « assemblée » ; absente ou null : à rattacher. */
  resolution?: Resolution | null
  /** Assemblée désignée par la décision « assemblée » ; absente ou null : à rattacher. */
  assemblee?: AssembleeLiee | null
  /**
   * Régime du mandat de justice en vigueur à la date de la décision (assemblée, ou décision de l'administrateur
   * provisoire) ; absent ou null : aucun ou inconnu.
   */
  regime?: Regime | null
  /** Avec le régime 'ap291' : pouvoirs de l'assemblée confiés à l'administrateur provisoire, à la même date. */
  pouvoirsAgConfies?: PouvoirsAgConfies | null
}

/** Dossier lu par le contrôle, typé par sa structure (contentieux.DossierContentieux y répond). */
export interface DossierVoiesExecution {
  coproprieteId: string
  voiesExecution?: VoiesExecutionContentieux
  decision?: SourceDecisionContentieux | null
}

export type CauseAutorisationVente =
  | 'non_requise'
  | 'admise'
  | 'pouvoirs_ag_a_verifier'
  | 'decision_manquante'
  | 'montants_manquants'
  | 'resolution_a_rattacher'
  | 'assemblee_autre_copropriete'
  | 'resolution_non_adoptee'
  | 'decision_apres_engagement'
  | 'pouvoir_ag_confie_a_l_administrateur'
  | 'pouvoirs_ag_non_etablis'
  | 'pouvoirs_ag_non_confies'

export interface ResultatAutorisationVente {
  autorise: boolean
  cause: CauseAutorisationVente
  motif: string
  fondement: string
  /**
   * Admise sous réserve d'une question ouverte (étendue des pouvoirs confiés) ou d'un point non contrôlé (antériorité de
   * l'autorisation d'une action en justice). La majorité n'en est plus une (J67, R44).
   */
  aConfirmer: boolean
  /**
   * Points que le module ne contrôle pas, pour une décision admise : décompte des voix et notification du projet (résolution
   * d'AG) ; avis du conseil syndical et mode de financement (décision de l'administrateur provisoire) ; pour la saisie,
   * copropriétaire visé nommément (J67, R44 et R45).
   */
  rappels: string[]
}

const CAUSES_AUTORISANTES: ReadonlySet<CauseAutorisationVente> = new Set(['non_requise', 'admise', 'pouvoirs_ag_a_verifier'])

const resultat = (
  cause: CauseAutorisationVente,
  motif: string,
  fondement: string,
  options: { aConfirmer?: boolean; rappels?: string[] } = {},
): ResultatAutorisationVente => ({
  autorise: CAUSES_AUTORISANTES.has(cause),
  cause,
  motif,
  fondement,
  aConfirmer: options.aConfirmer ?? false,
  rappels: options.rappels ?? [],
})

/** Saisie en vue de la vente, résolution d'AG ou décision de l'administrateur provisoire (J67, R44 et R45). */
const RAPPEL_COPROPRIETAIRE_DESIGNE =
  "La décision vise ce copropriétaire nommément : l'assemblée ne peut donner une autorisation générale et à l'avance contre un copropriétaire non désigné (Cass. 3e civ., 15/02/2006, n° 04-20.261)."

export const RAPPELS_RESOLUTION_VENTE: readonly string[] = Object.freeze([
  "Au vote, la voix du copropriétaire débiteur n'est pas comptée et il ne peut recevoir mandat (L. 1965 art. 19-2, al. 5) : décompte à vérifier au procès-verbal.",
  "Le projet de résolution doit avoir été notifié au plus tard avec l'ordre du jour (D. 1967 art. 11, I, 11°) : notification non contrôlée ici.",
  RAPPEL_COPROPRIETAIRE_DESIGNE,
])

export const RAPPELS_DECISION_ADMINISTRATEUR: readonly string[] = Object.freeze([
  "L'avis du conseil syndical est recueilli avant la décision, sauf urgence (D. 1967 art. 62-7, al. 1) : avis non contrôlé ici.",
  "Le mode de financement de la décision est précisé lors de la consultation du conseil syndical ou des copropriétaires (D. 1967 art. 62-7, al. 3) : non contrôlé ici.",
])

/** La résolution et l'assemblée fournies doivent être celles du lien : sinon, erreur d'appel. */
function verifierContexteDuLien(decision: SourceDecisionContentieux | null, contexte: ContexteAutorisationVente): void {
  const { resolution = null, assemblee = null } = contexte
  if (decision?.origine !== 'assemblee') {
    if (resolution !== null || assemblee !== null)
      throw new Error("Résolution ou assemblée fournie, mais le dossier n'est lié à aucune résolution d'assemblée.")
    return
  }
  if (resolution !== null && (resolution.id !== decision.resolutionId || resolution.agId !== decision.agId))
    throw new Error(
      `La résolution fournie (${resolution.agId} / ${resolution.id}) n'est pas celle du dossier (${decision.agId} / ${decision.resolutionId}).`,
    )
  if (assemblee !== null && assemblee.id !== decision.agId)
    throw new Error(`L'assemblée fournie (${assemblee.id}) n'est pas celle du dossier (${decision.agId}).`)
  if (assemblee !== null && !estDateIsoValide(assemblee.date))
    throw new Error(`Date de l'assemblée invalide (${assemblee.date}) : AAAA-MM-JJ attendu.`)
}

/**
 * Refus si le premier acte daté de la saisie précède la décision qui l'autorise ; null sinon. `decision` la désigne
 * (« l'assemblée du 10/04/2026 »).
 */
function decisionTardive(
  saisie: SaisieImmobiliere,
  dateDecision: string,
  decision: string,
  fondement: string,
): ResultatAutorisationVente | null {
  const premier = premierActeSaisie(saisie)
  if (premier === null || premier.date >= dateDecision) return null
  return resultat(
    'decision_apres_engagement',
    `${libelleActe(premier)}, avant ${decision} qui l'autorise : le syndic n'agit qu'autorisé (al. 1) ; seuls les copropriétaires peuvent se prévaloir de ce défaut d'autorisation (al. 2).`,
    fondement,
  )
}

/** Étendue des pouvoirs de l'assemblée confiés à l'administrateur provisoire ; « inconnue » : non saisie. */
type EtendueSousAp = PouvoirsAgConfies | 'inconnue'

/** Étendue sous le régime de l'art. 29-1, à la date de la décision ; null : hors de ce régime. */
const etendueSousAp = ({ regime = null, pouvoirsAgConfies = null }: ContexteAutorisationVente): EtendueSousAp | null =>
  regime === 'ap291' ? (pouvoirsAgConfies ?? 'inconnue') : null

/** Résolution d'AG votée sous administrateur provisoire de l'art. 29-1 : l'AG ne garde que les pouvoirs hors de sa mission. */
const RESOLUTION_SOUS_AP: Record<'partie' | 'inconnue', string> = {
  partie: "L'administrateur provisoire a reçu une partie des pouvoirs de l'assemblée : vérifier que l'ordonnance laisse celui-ci à l'assemblée.",
  inconnue:
    "L'étendue des pouvoirs de l'assemblée confiés à l'administrateur provisoire n'est pas établie : vérifier que l'assemblée a gardé celui-ci.",
}

/**
 * Ce qu'autorise la décision liée : la saisie en vue de la vente d'un lot (art. 55, al. 3), une action en justice hors
 * recouvrement (art. 55, al. 1 ; J35) ou la souscription d'une police impayés (J67, R47). Les règles sont les mêmes ;
 * sujet, fondement et rappels changent. Toute majorité est admise, l'art. 24 compris (J67, R44).
 */
interface ObjetAutorisation {
  /** Sujet des messages, au féminin (« Saisie immobilière autorisée », « Action en justice autorisée »). */
  sujet: string
  /** Ce qu'exige une résolution d'assemblée, faute de pouvoirs de l'administrateur (« la saisie en vue de la vente »). */
  designation: string
  /** Ce qui revient à l'administrateur provisoire investi de tous les pouvoirs de l'assemblée. */
  decisionDeLAdministrateur: string
  fondement: string
  /**
   * Toute admission est à confirmer : l'antériorité de la décision à l'introduction de l'action n'est pas contrôlée
   * (action en justice seulement ; la saisie contrôle la date de son premier acte).
   */
  aConfirmer: boolean
  rappelsResolution: readonly string[]
  rappelsAdministrateur: readonly string[]
}

const FONDEMENT_ACTION = 'D. 1967 art. 55, al. 1'

export const RAPPELS_ACTION_EN_JUSTICE: readonly string[] = Object.freeze([
  "Le syndic n'agit qu'autorisé (D. 1967 art. 55, al. 1) : l'antériorité de la décision à l'introduction de l'action n'est pas contrôlée ici.",
  'Le syndic rend compte à la prochaine assemblée générale des actions introduites (D. 1967 art. 55, al. 4) : non contrôlé ici.',
])

const AUTORISATION_VENTE: ObjetAutorisation = {
  sujet: 'Saisie immobilière',
  designation: 'la saisie en vue de la vente',
  decisionDeLAdministrateur: 'la décision de saisir en vue de la vente',
  fondement: FONDEMENT_AUTORISATION,
  aConfirmer: false,
  rappelsResolution: RAPPELS_RESOLUTION_VENTE,
  rappelsAdministrateur: [...RAPPELS_DECISION_ADMINISTRATEUR, RAPPEL_COPROPRIETAIRE_DESIGNE],
}

const AUTORISATION_ACTION: ObjetAutorisation = {
  sujet: 'Action en justice',
  designation: "l'action en justice",
  decisionDeLAdministrateur: "l'autorisation d'agir en justice",
  fondement: FONDEMENT_ACTION,
  aConfirmer: true,
  rappelsResolution: RAPPELS_ACTION_EN_JUSTICE,
  rappelsAdministrateur: [...RAPPELS_DECISION_ADMINISTRATEUR, ...RAPPELS_ACTION_EN_JUSTICE],
}

/** Contrat type de syndic : souscription des polices au nom du syndicat soumise au vote de l'AG (J67, R47). */
const FONDEMENT_SOUSCRIPTION = 'D. 1967 annexe 1 (contrat type), annexe au contrat, V, 16°'

const AUTORISATION_SOUSCRIPTION: ObjetAutorisation = {
  sujet: 'Souscription de la police impayés',
  designation: 'la souscription de la police impayés',
  decisionDeLAdministrateur: 'la décision de souscrire la police impayés',
  fondement: FONDEMENT_SOUSCRIPTION,
  aConfirmer: false,
  rappelsResolution: [],
  rappelsAdministrateur: RAPPELS_DECISION_ADMINISTRATEUR,
}

const resolutionAgDessaisie = (objet: ObjetAutorisation): string =>
  `Résolution votée alors que l'ordonnance confie tous les pouvoirs de l'assemblée (hors art. 26 a et b) à l'administrateur provisoire : l'assemblée ne garde que ceux qui ne sont pas compris dans sa mission ; ${objet.decisionDeLAdministrateur} revient à l'administrateur provisoire, portée à sa date au registre.`

/**
 * Résolution adoptée, de la même copropriété (votée à temps, pour la saisie), à toute majorité (J67, R44) : refusée si
 * l'ordonnance confiait alors tous les pouvoirs de l'assemblée à l'administrateur provisoire ; sinon admise, sous réserve
 * du régime.
 */
function admissionResolution(
  resolution: Resolution,
  contexte: ContexteAutorisationVente,
  objet: ObjetAutorisation,
): ResultatAutorisationVente {
  const etendue = etendueSousAp(contexte)
  const fondementSousAp = `${objet.fondement} ; ${FONDEMENT_POUVOIRS_AP}`
  if (etendue === 'tous') return resultat('pouvoir_ag_confie_a_l_administrateur', resolutionAgDessaisie(objet), fondementSousAp)
  const sousAp = etendue === 'partie' || etendue === 'inconnue'
  const notes = [`${objet.sujet} autorisée par la résolution n° ${resolution.numero}, adoptée.`]
  if (sousAp) notes.push(RESOLUTION_SOUS_AP[etendue])
  return resultat(sousAp ? 'pouvoirs_ag_a_verifier' : 'admise', notes.join(' '), sousAp ? fondementSousAp : objet.fondement, {
    aConfirmer: objet.aConfirmer || sousAp,
    rappels: [...objet.rappelsResolution],
  })
}

/** Résolution et assemblée du lien, ou le refus : à rattacher, d'une autre copropriété, résolution non adoptée. */
type ResolutionLiee = { refus: ResultatAutorisationVente } | { refus: null; resolution: Resolution; assemblee: AssembleeLiee }

function lireResolutionLiee(
  coproprieteId: string,
  decision: Extract<SourceDecisionContentieux, { origine: 'assemblee' }>,
  contexte: ContexteAutorisationVente,
  objet: ObjetAutorisation,
): ResolutionLiee {
  const { resolution = null, assemblee = null } = contexte
  if (resolution === null || assemblee === null)
    return {
      refus: resultat(
        'resolution_a_rattacher',
        `${objet.sujet} : rattacher l'assemblée ${decision.agId} et la résolution ${decision.resolutionId} pour contrôler l'autorisation.`,
        objet.fondement,
      ),
    }
  if (assemblee.coproprieteId !== coproprieteId)
    return { refus: resultat('assemblee_autre_copropriete', `${objet.sujet} autorisée par l'assemblée d'une autre copropriété.`, objet.fondement) }
  if (resolution.etat !== 'adoptee')
    return {
      refus: resultat(
        'resolution_non_adoptee',
        `${objet.sujet} : la résolution n° ${resolution.numero} est ${LIBELLES_ETATS_RESOLUTION[resolution.etat]} ; seule une résolution adoptée l'autorise.`,
        objet.fondement,
      ),
    }
  return { refus: null, resolution, assemblee }
}

function controlerResolution(
  coproprieteId: string,
  saisie: SaisieImmobiliere,
  decision: Extract<SourceDecisionContentieux, { origine: 'assemblee' }>,
  contexte: ContexteAutorisationVente,
): ResultatAutorisationVente {
  const liee = lireResolutionLiee(coproprieteId, decision, contexte, AUTORISATION_VENTE)
  if (liee.refus !== null) return liee.refus
  const { assemblee } = liee
  const tardive = decisionTardive(saisie, assemblee.date, `l'assemblée du ${dateIsoVersFr(assemblee.date)}`, FONDEMENT_AUTORISATION)
  return tardive ?? admissionResolution(liee.resolution, contexte, AUTORISATION_VENTE)
}

/** Décision de l'administrateur provisoire hors de l'art. 29-1, ou sans les pouvoirs de l'assemblée (établis ou non). */
const administrateurSansPouvoirs = ({ designation }: ObjetAutorisation) => ({
  regimeInconnu: `Décision hors assemblée, sans mandat de justice renseigné : seul l'administrateur provisoire de l'art. 29-1 reçoit des pouvoirs de l'assemblée ; ${designation} exige une résolution d'assemblée.`,
  autreRegime: `Décision hors assemblée : seul l'administrateur provisoire de l'art. 29-1 reçoit des pouvoirs de l'assemblée ; ${designation} exige une résolution d'assemblée.`,
  aucun: `Administrateur provisoire : l'ordonnance ne lui confie aucun pouvoir de l'assemblée ; ${designation} exige une résolution de l'assemblée qu'il convoque et préside.`,
  inconnue: `Administrateur provisoire : l'étendue des pouvoirs de l'assemblée confiés par l'ordonnance n'est pas établie ; à défaut, ${designation} exige une résolution d'assemblée.`,
})

/**
 * Pouvoirs de l'administrateur provisoire à la date de sa décision : non établis (régime ou étendue non renseignés), non
 * confiés (autre régime, ou aucun pouvoir de l'AG), tous ou une partie. Admise, la décision reçoit les rappels de l'art.
 * 62-7 (et, pour une action en justice, ceux de l'art. 55).
 */
function admissionDecisionAdministrateur(contexte: ContexteAutorisationVente, objet: ObjetAutorisation): ResultatAutorisationVente {
  const sansPouvoirs = administrateurSansPouvoirs(objet)
  const regime = contexte.regime ?? null
  if (regime === null) return resultat('pouvoirs_ag_non_etablis', sansPouvoirs.regimeInconnu, FONDEMENT_POUVOIRS_AP)
  if (regime !== 'ap291') return resultat('pouvoirs_ag_non_confies', sansPouvoirs.autreRegime, FONDEMENT_POUVOIRS_AP)
  const etendue = etendueSousAp(contexte)
  if (etendue === 'inconnue') return resultat('pouvoirs_ag_non_etablis', sansPouvoirs.inconnue, FONDEMENT_POUVOIRS_AP)
  if (etendue === 'aucun') return resultat('pouvoirs_ag_non_confies', sansPouvoirs.aucun, FONDEMENT_POUVOIRS_AP)
  const rappels = [...objet.rappelsAdministrateur]
  if (etendue === 'tous')
    return resultat(
      'admise',
      `${objet.sujet} décidée par l'administrateur provisoire, investi de tous les pouvoirs de l'assemblée.`,
      FONDEMENT_DECISION_AP,
      { aConfirmer: objet.aConfirmer, rappels },
    )
  return resultat(
    'pouvoirs_ag_a_verifier',
    "Administrateur provisoire investi d'une partie des pouvoirs de l'assemblée : vérifier que l'ordonnance lui confie celui-ci ; à défaut, l'assemblée qu'il convoque et préside décide.",
    FONDEMENT_DECISION_AP,
    { aConfirmer: true, rappels },
  )
}

/** Décision de l'administrateur provisoire : prise au plus tard le jour du premier acte de la saisie, puis ses pouvoirs. */
function controlerDecisionAdministrateur(
  saisie: SaisieImmobiliere,
  decision: Extract<SourceDecisionContentieux, { origine: 'administrateur' }>,
  contexte: ContexteAutorisationVente,
): ResultatAutorisationVente {
  const date = dateDecisionAdministrateur(decision.date)
  const tardive = decisionTardive(
    saisie,
    date,
    `la décision de l'administrateur provisoire du ${dateIsoVersFr(date)}`,
    `${FONDEMENT_AUTORISATION} ; ${FONDEMENT_POUVOIRS_AP}`,
  )
  return tardive ?? admissionDecisionAdministrateur(contexte, AUTORISATION_VENTE)
}

/**
 * Autorisation de la saisie en vue de la vente d'un lot : non requise sans saisie immobilière ; sinon décision liée,
 * montants du projet de résolution, puis résolution adoptée (assemblée de la même copropriété, tenue au plus tard le jour
 * du premier acte de la saisie, sans que l'ordonnance ait alors confié tous ses pouvoirs à l'administrateur provisoire)
 * ou décision de l'administrateur provisoire investi des pouvoirs de l'AG, prise au plus tard ce même jour. Lève une
 * erreur si la résolution ou l'assemblée fournie n'est pas celle du lien, ou si la décision de l'administrateur
 * provisoire n'est pas datée (erreur d'appel).
 */
export function controlerAutorisationSaisieVente(
  dossier: DossierVoiesExecution,
  contexte: ContexteAutorisationVente = {},
): ResultatAutorisationVente {
  const decision = dossier.decision ?? null
  verifierContexteDuLien(decision, contexte)
  const saisie = dossier.voiesExecution?.saisieImmobiliere ?? null
  if (saisie === null)
    return resultat(
      'non_requise',
      "Aucune saisie en vue de la vente d'un lot : les autres voies d'exécution, l'expulsion et l'hypothèque n'exigent pas d'autorisation de l'assemblée.",
      'D. 1967 art. 55, al. 3 ; L. 1965 art. 19, al. 2',
    )
  if (decision === null)
    return resultat(
      'decision_manquante',
      "Saisie immobilière sans décision liée : rattacher la résolution d'assemblée qui l'autorise, ou la décision de l'administrateur provisoire investi des pouvoirs de l'assemblée.",
      FONDEMENT_AUTORISATION,
    )
  const manquants = montantsManquants(dossier.voiesExecution?.venteLot ?? null)
  if (manquants.length > 0)
    return resultat(
      'montants_manquants',
      messageMontants('Saisie immobilière', manquants, decision),
      decision.origine === 'administrateur' ? FONDEMENT_MONTANTS_AP : FONDEMENT_MONTANTS,
    )
  return decision.origine === 'assemblee'
    ? controlerResolution(dossier.coproprieteId, saisie, decision, contexte)
    : controlerDecisionAdministrateur(saisie, decision, contexte)
}

/** Type de contentieux pour lequel le syndic agit sans autorisation de l'assemblée (D. 1967 art. 55, al. 3). */
const TYPE_RECOUVREMENT = 'Recouvrement de charges/loyer' satisfies TypeContentieux

/** Dossier lu par le contrôle de l'action en justice, typé par sa structure (contentieux.DossierContentieux y répond). */
export interface DossierActionEnJustice {
  coproprieteId: string
  type: TypeContentieux
  decision?: SourceDecisionContentieux | null
}

/**
 * Type de contentieux où le syndicat est défendeur : les actions en contestation des décisions d'assemblée sont
 * introduites par les copropriétaires opposants ou défaillants (L. 1965 art. 42, al. 2).
 */
const TYPE_CONTESTATION_AG = "Contestation d'assemblée" satisfies TypeContentieux

/**
 * Dispenses d'autorisation du D. 1967 art. 55, al. 3, en vigueur depuis le 25/12/2025 (D. 2025-1292, art. 12), lu sur
 * Légifrance le 30/10/2026 : toutes, dans l'ordre du texte.
 */
const DISPENSES_ART_55_AL_3: readonly string[] = [
  'les actions en recouvrement de créance',
  "la mise en œuvre des voies d'exécution forcée, à l'exception de la saisie en vue de la vente d'un lot",
  'les mesures conservatoires',
  "l'opposition aux travaux permettant la recharge normale des véhicules électriques (CCH art. R. 113-8)",
  'les demandes qui relèvent des pouvoirs du juge des référés',
  'la défense aux actions intentées contre le syndicat',
  'la saisine du président du tribunal judiciaire en application des premiers alinéas des art. 29-1 A et 29-1 de la loi du 10 juillet 1965 ou du premier alinéa de CCH art. L. 615-6',
]

const ACTION_SANS_DECISION = `Action en justice hors recouvrement sans décision liée : le syndic n'agit qu'autorisé par une décision de l'assemblée générale (al. 1) ; à vérifier, car l'autorisation n'est pas nécessaire pour ${DISPENSES_ART_55_AL_3.join(' ; ')} (al. 3), ce que le dossier ne dit pas.`

const CONTESTATION_EN_DEFENSE =
  "Contestation d'assemblée : l'action est introduite contre le syndicat par les copropriétaires opposants ou défaillants (L. 1965 art. 42, al. 2) ; le syndic peut défendre aux actions intentées contre le syndicat sans autorisation de l'assemblée (D. 1967 art. 55, al. 3)."

/**
 * Autorisation d'une action en justice (décisions J35 et J45) : non requise pour le recouvrement de charges
 * (art. 55, al. 3), ni pour une contestation d'assemblée, que le syndicat défend (J45 : L. 1965 art. 42, al. 2 ; art.
 * 55, al. 3) ; hors de ces deux types, l'Assemblée et la Résolution du dossier l'autorisent (art. 55, al. 1), contrôlées
 * comme pour la saisie en vue de la vente (résolution adoptée, assemblée de la même copropriété, pouvoirs de
 * l'administrateur provisoire), sans contrôle de date. Sans décision liée : non autorisée, à vérifier (dispenses de
 * l'al. 3, toutes citées). Lève une erreur si la résolution ou l'assemblée fournie n'est pas celle du lien, ou si la
 * décision de l'administrateur provisoire n'est pas datée (erreur d'appel).
 */
export function controlerAutorisationActionEnJustice(
  dossier: DossierActionEnJustice,
  contexte: ContexteAutorisationVente = {},
): ResultatAutorisationVente {
  const decision = dossier.decision ?? null
  verifierContexteDuLien(decision, contexte)
  if (dossier.type === TYPE_RECOUVREMENT)
    return resultat(
      'non_requise',
      "Recouvrement de créance : le syndic agit sans autorisation de l'assemblée, sauf pour la saisie en vue de la vente d'un lot, contrôlée à part.",
      'D. 1967 art. 55, al. 3',
    )
  if (dossier.type === TYPE_CONTESTATION_AG)
    return resultat('non_requise', CONTESTATION_EN_DEFENSE, 'D. 1967 art. 55, al. 3 ; L. 1965 art. 42, al. 2')
  if (decision === null) return resultat('decision_manquante', ACTION_SANS_DECISION, FONDEMENT_AUTORISATION, { aConfirmer: true })
  return controlerDecisionSansDate(dossier.coproprieteId, decision, contexte, AUTORISATION_ACTION)
}

/**
 * Décision liée contrôlée sans date : résolution adoptée de la même copropriété (pouvoirs de l'AG sous administrateur
 * provisoire), ou décision datée de l'administrateur provisoire, selon les pouvoirs de l'AG que l'ordonnance lui confie.
 */
function controlerDecisionSansDate(
  coproprieteId: string,
  decision: SourceDecisionContentieux,
  contexte: ContexteAutorisationVente,
  objet: ObjetAutorisation,
): ResultatAutorisationVente {
  if (decision.origine === 'administrateur') {
    dateDecisionAdministrateur(decision.date)
    return admissionDecisionAdministrateur(contexte, objet)
  }
  const liee = lireResolutionLiee(coproprieteId, decision, contexte, objet)
  if (liee.refus !== null) return liee.refus
  return admissionResolution(liee.resolution, contexte, objet)
}

/** Contrat dont la souscription se rattache à une décision, typé par sa structure (J67, R47). */
export interface DecisionDeSouscription {
  coproprieteId: string
  /** Résolution d'assemblée ou décision de l'administrateur provisoire ; absente ou null : non rattachée. */
  decision?: SourceDecisionContentieux | null
}

/** J67, R47 : un contrat sans décision liée est signalé, jamais refusé (le message le dit à l'appelant). */
const SOUSCRIPTION_SANS_DECISION =
  "Souscription non rattachée à une décision : vérifier les pouvoirs de l'ordonnance (résolution d'assemblée, ou décision de l'administrateur provisoire investi de ce pouvoir de l'assemblée)."

/**
 * Décision de souscrire une police au nom du syndicat (J67, R47) : mêmes règles de pouvoirs que la saisie en vue de la
 * vente, sans contrôle de date (résolution adoptée de la même copropriété, ou décision de l'administrateur provisoire de
 * l'art. 29-1 investi de ce pouvoir de l'AG). Sans décision liée : cause « decision_manquante ». Lève une erreur si la
 * résolution ou l'assemblée fournie n'est pas celle du lien, ou si la décision de l'administrateur provisoire n'est pas
 * datée (erreur d'appel). contentieux-assurance-impayes.controlerSouscriptionAssuranceImpayes en fait une alerte.
 */
export function controlerDecisionSouscriptionAssurance(
  souscription: DecisionDeSouscription,
  contexte: ContexteAutorisationVente = {},
): ResultatAutorisationVente {
  const decision = souscription.decision ?? null
  verifierContexteDuLien(decision, contexte)
  if (decision === null)
    return resultat('decision_manquante', SOUSCRIPTION_SANS_DECISION, `${FONDEMENT_SOUSCRIPTION} ; ${FONDEMENT_POUVOIRS_AP}`)
  return controlerDecisionSansDate(souscription.coproprieteId, decision, contexte, AUTORISATION_SOUSCRIPTION)
}

/** « Engagée le » encore vide, et la date ne suit pas l'audience ou l'adjudication déjà datée ; sinon erreur. */
function verifierEngageable(actuelle: SaisieImmobiliere | null, engageeLe: string): void {
  if (actuelle?.engageeLe) throw new Error(`Saisie immobilière déjà engagée le ${dateIsoVersFr(actuelle.engageeLe)}.`)
  const premier = premierActeSaisie(actuelle)
  if (premier !== null && premier.date < engageeLe)
    throw new Error(
      `Saisie immobilière non engagée au ${dateIsoVersFr(engageeLe)} : ${libelleActe(premier).toLowerCase()} ; l'engagement précède l'audience et l'adjudication.`,
    )
}

/**
 * Engage la saisie immobilière à la date donnée (case cochée au besoin) et renvoie une copie. Complète aussi « Engagée
 * le » d'une saisie déjà datée par son audience ou son adjudication (anomalie engagement_non_date). Lève une erreur si
 * « Engagée le » est déjà daté, si la date est invalide ou postérieure à l'audience ou à l'adjudication déjà datée, ou si
 * controlerAutorisationSaisieVente ne l'autorise pas. C'est le refus du bilan : pas de saisie en vue de la vente sans
 * décision liée portant les deux montants.
 */
export function engagerSaisieImmobiliere<D extends DossierVoiesExecution>(
  dossier: D,
  engageeLe: string,
  contexte: ContexteAutorisationVente = {},
): D {
  if (!estDateIsoValide(engageeLe)) throw new Error(`Date d'engagement invalide (${engageeLe}) : AAAA-MM-JJ attendu.`)
  const voies = dossier.voiesExecution ?? SANS_VOIES_EXECUTION
  const actuelle = voies.saisieImmobiliere
  verifierEngageable(actuelle, engageeLe)
  const saisieImmobiliere: SaisieImmobiliere = { audienceLe: null, adjudicationLe: null, ...actuelle, engageeLe }
  const suivant: D = { ...dossier, voiesExecution: { ...voies, saisies: [...voies.saisies], saisieImmobiliere } }
  const controle = controlerAutorisationSaisieVente(suivant, contexte)
  if (!controle.autorise) throw new Error(`Saisie immobilière non engagée. ${controle.motif} (${controle.fondement})`)
  return suivant
}

// ─── Dates ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type CodeAnomalieVoiesExecution =
  | 'date_non_plausible'
  | 'ordre_saisie_immobiliere'
  | 'engagement_avant_ouverture'
  | 'engagement_non_date'
  | 'saisie_sans_titre'
  | 'hypotheque_sans_mise_en_demeure'
  | 'expulsion_sans_titre'

export interface AnomalieVoiesExecution {
  code: CodeAnomalieVoiesExecution
  champ: ChampDateVoieExecution
  message: string
  aConfirmer: boolean
  /** Nature de l'anomalie de date (`date_non_plausible` seulement). */
  nature?: PlausibiliteDate
}

/** Dossier lu par le contrôle des dates, typé par sa structure. */
export interface DossierDatesVoiesExecution {
  dateOuverture: string
  jalons?: Partial<Record<'miseEnDemeure' | 'ordonnance' | 'jugement', string>>
  voiesExecution?: VoiesExecutionContentieux
}

const anomalie = (
  code: CodeAnomalieVoiesExecution,
  champ: ChampDateVoieExecution,
  message: string,
  aConfirmer = false,
): AnomalieVoiesExecution => ({ code, champ, message, aConfirmer })

function datesSaisies(voies: VoiesExecutionContentieux): [ChampDateVoieExecution, string | null][] {
  const saisie = voies.saisieImmobiliere
  return [
    ['engageeLe', saisie?.engageeLe ?? null],
    ['audienceLe', saisie?.audienceLe ?? null],
    ['adjudicationLe', saisie?.adjudicationLe ?? null],
    ['expulsionLe', voies.expulsionLe],
    ['inscriteLe', voies.hypotheque?.inscriteLe ?? null],
    ['miseAPrixJugeLe', voies.venteLot?.miseAPrixJugeLe ?? null],
  ]
}

function anomaliesPlausibilite(voies: VoiesExecutionContentieux, aujourdhui: string): AnomalieVoiesExecution[] {
  const anomalies: AnomalieVoiesExecution[] = []
  for (const [champ, date] of datesSaisies(voies)) {
    const { datee, futurAdmis } = DATES_VOIES[champ]
    const nature = date === null ? null : plausibiliteDate(date, aujourdhui, { futurAdmis })
    if (date !== null && nature !== null)
      anomalies.push({ ...anomalie('date_non_plausible', champ, messagePlausibilite(datee, date, nature)), nature })
  }
  return anomalies
}

/** Paires (avant, après) de la saisie immobilière dont l'ordre s'impose quand les deux dates existent. */
const ORDRE_SAISIE: [keyof SaisieImmobiliere, keyof SaisieImmobiliere][] = [
  ['engageeLe', 'audienceLe'],
  ['audienceLe', 'adjudicationLe'],
  ['engageeLe', 'adjudicationLe'],
]

function anomaliesOrdreSaisie(saisie: SaisieImmobiliere): AnomalieVoiesExecution[] {
  const anomalies: AnomalieVoiesExecution[] = []
  const signales = new Set<string>()
  for (const [avant, apres] of ORDRE_SAISIE) {
    const dAvant = saisie[avant]
    const dApres = saisie[apres]
    if (dAvant !== null && dApres !== null && dApres < dAvant && !signales.has(apres)) {
      signales.add(apres)
      anomalies.push(
        anomalie('ordre_saisie_immobiliere', apres, `${DATES_VOIES[apres].datee} avant : ${DATES_VOIES[avant].datee.toLowerCase()}.`),
      )
    }
  }
  return anomalies
}

/** Un des titres (jugement, ordonnance, adjudication) est-il daté au plus tard ce jour-là ? */
const titreAuPlusTard = (titres: readonly (string | null | undefined)[], date: string): boolean =>
  titres.some((titre) => !estAbsent(titre) && titre <= date)

/** Saisie immobilière sans jugement ni ordonnance du dossier datés au plus tard à son premier acte (à confirmer). */
function anomaliesSaisieSansTitre(saisie: SaisieImmobiliere, jalons: DossierDatesVoiesExecution['jalons']): AnomalieVoiesExecution[] {
  const premier = premierActeSaisie(saisie)
  if (premier === null || titreAuPlusTard([jalons?.jugement, jalons?.ordonnance], premier.date)) return []
  return [
    anomalie(
      'saisie_sans_titre',
      premier.champ,
      `${libelleActe(premier)} sans jugement ni ordonnance datés au plus tard ce jour-là : la saisie immobilière exige un titre exécutoire constatant une créance liquide et exigible (CPCE L. 311-2), dont le commandement valant saisie indique la date et la nature (R. 321-3, 2°).`,
      true,
    ),
  ]
}

function anomaliesSaisieImmobiliere(
  saisie: SaisieImmobiliere | null,
  dateOuverture: string,
  jalons: DossierDatesVoiesExecution['jalons'],
): AnomalieVoiesExecution[] {
  if (saisie === null) return []
  const anomalies = anomaliesOrdreSaisie(saisie)
  if (saisie.engageeLe !== null && saisie.engageeLe < dateOuverture)
    anomalies.push(anomalie('engagement_avant_ouverture', 'engageeLe', "Saisie immobilière engagée avant l'ouverture du dossier."))
  if (saisie.engageeLe === null && (saisie.audienceLe !== null || saisie.adjudicationLe !== null))
    anomalies.push(
      anomalie(
        'engagement_non_date',
        'engageeLe',
        "Audience ou adjudication datée sans date d'engagement de la saisie immobilière (« Engagée le »).",
      ),
    )
  return [...anomalies, ...anomaliesSaisieSansTitre(saisie, jalons)]
}

function anomaliesHypotheque(
  hypotheque: HypothequeContentieux | null,
  jalons: DossierDatesVoiesExecution['jalons'],
): AnomalieVoiesExecution[] {
  const inscriteLe = hypotheque?.inscriteLe ?? null
  const miseEnDemeure = jalons?.miseEnDemeure ?? null
  if (inscriteLe === null || (miseEnDemeure !== null && miseEnDemeure < inscriteLe)) return []
  return [
    anomalie(
      'hypotheque_sans_mise_en_demeure',
      'inscriteLe',
      `Hypothèque inscrite le ${dateIsoVersFr(inscriteLe)} sans mise en demeure datée avant elle : l'inscription suit une mise en demeure restée infructueuse (datée du jour même, elle n'a pu le rester), sauf si le copropriétaire invoque l'art. 33 (L. 1965 art. 19, al. 1).`,
      true,
    ),
  ]
}

function anomaliesExpulsion(voies: VoiesExecutionContentieux, jalons: DossierDatesVoiesExecution['jalons']): AnomalieVoiesExecution[] {
  const expulsionLe = voies.expulsionLe
  if (expulsionLe === null) return []
  if (titreAuPlusTard([jalons?.jugement, jalons?.ordonnance, voies.saisieImmobiliere?.adjudicationLe], expulsionLe)) return []
  return [
    anomalie(
      'expulsion_sans_titre',
      'expulsionLe',
      "Expulsion datée sans jugement, ordonnance ni adjudication antérieurs : elle exige une décision de justice ou un procès-verbal de conciliation exécutoire (CPCE L. 411-1) ; le jugement d'adjudication en tient lieu contre le saisi (L. 322-13).",
      true,
    ),
  ]
}

/**
 * Dates des voies d'exécution et de l'hypothèque : plausibilité par rapport à `aujourdhui` (audience et adjudication
 * peuvent être futures), ordre de la saisie immobilière, engagement après l'ouverture, titre (jugement ou ordonnance)
 * avant le premier acte de la saisie immobilière, mise en demeure au plus tard la veille de l'hypothèque, titre avant
 * l'expulsion. Signale, ne refuse pas ; lève une erreur si `aujourdhui` est invalide.
 */
export function controlerDatesVoiesExecution(dossier: DossierDatesVoiesExecution, aujourdhui: string): AnomalieVoiesExecution[] {
  verifierAujourdhui(aujourdhui)
  const voies = dossier.voiesExecution
  if (voies === undefined) return []
  return [
    ...anomaliesPlausibilite(voies, aujourdhui),
    ...anomaliesSaisieImmobiliere(voies.saisieImmobiliere, dossier.dateOuverture, dossier.jalons),
    ...anomaliesHypotheque(voies.hypotheque, dossier.jalons),
    ...anomaliesExpulsion(voies, dossier.jalons),
  ]
}

// ─── Mise à prix et hypothèque ───────────────────────────────────────────────────────────────────────────────────

export const FONDEMENT_ADJUDICATION_D_OFFICE = 'CPCE art. L. 322-6, al. 1'

export interface AlerteVenteLot {
  code: 'mise_a_prix_nulle'
  /** Avertissement, non bloquant (décision du 30/11/2026, F48). */
  gravite: 'avertissement'
  bloquant: false
  message: string
  fondement: string
}

/**
 * Décision du 30/11/2026 (F48) : montants de la vente du lot. Une mise à prix à 0 € est acceptée et signalée, sans
 * blocage : à défaut d'enchère, le créancier poursuivant est déclaré adjudicataire d'office à ce montant (CPCE art.
 * L. 322-6, al. 1). Des sommes estimées définitivement perdues à 0 € ne donnent aucune alerte.
 */
export function controlerMontantsVenteLot(voies: VoiesExecutionContentieux | null | undefined): AlerteVenteLot[] {
  if (voies?.venteLot?.miseAPrixCentimes !== 0) return []
  return [
    {
      code: 'mise_a_prix_nulle',
      gravite: 'avertissement',
      bloquant: false,
      message: `Mise à prix nulle : sans enchère, le syndicat serait déclaré adjudicataire d'office à ce montant (${FONDEMENT_ADJUDICATION_D_OFFICE}) et deviendrait propriétaire du lot ; vérifier.`,
      fondement: FONDEMENT_ADJUDICATION_D_OFFICE,
    },
  ]
}

/** Plancher de la garantie de l'enchérisseur : 3 000 € (CPCE R. 322-41, al. 1). */
export const GARANTIE_ENCHERE_MINIMUM_CENTIMES = 300_000

/**
 * Garantie de l'enchérisseur : 10 % de la mise à prix (centime supérieur, 🔵), au moins 3 000 € (CPCE R. 322-41). Elle
 * reçoit la mise à prix de la vente (F49 : miseAPrixDeLaVente, garantieEnchereDeLaVente).
 */
export function garantieEnchereCentimes(miseAPrixCentimes: number): number {
  const miseAPrix = centimesOuNull('Mise à prix', miseAPrixCentimes)
  if (miseAPrix === null) throw new Error('Mise à prix attendue.')
  return Math.max(Math.ceil(miseAPrix / 10), GARANTIE_ENCHERE_MINIMUM_CENTIMES)
}

/** Mise à prix de la vente et d'où elle vient : le juge (CPCE L. 322-6, al. 2), ou la décision qui autorise la saisie. */
export interface MiseAPrixDeLaVente {
  centimes: number
  source: 'juge' | 'votee'
}

/**
 * Décision du 30/11/2026 (F49) : mise à prix de la vente, celle que le juge a fixée si elle existe, sinon celle qui est
 * votée ; null si aucune n'est saisie. La mise à prix votée reste celle de l'autorisation et de l'adjudication d'office.
 */
export function miseAPrixDeLaVente(venteLot: VenteLot | null | undefined): MiseAPrixDeLaVente | null {
  if (estAbsent(venteLot)) return null
  if (venteLot.miseAPrixJugeCentimes !== undefined) return { centimes: venteLot.miseAPrixJugeCentimes, source: 'juge' }
  return venteLot.miseAPrixCentimes === null ? null : { centimes: venteLot.miseAPrixCentimes, source: 'votee' }
}

export interface GarantieEnchereDeLaVente {
  garantieCentimes: number
  /** Mise à prix qui sert de base au calcul. */
  miseAPrixCentimes: number
  source: MiseAPrixDeLaVente['source']
  /** 🔴 Calcul sur la mise à prix fixée par le juge : lecture à confirmer par le référent métier (F49). */
  aConfirmer: boolean
}

/** Garantie de l'enchérisseur calculée sur la mise à prix de la vente (F49) ; null sans mise à prix. */
export function garantieEnchereDeLaVente(venteLot: VenteLot | null | undefined): GarantieEnchereDeLaVente | null {
  const miseAPrix = miseAPrixDeLaVente(venteLot)
  if (miseAPrix === null) return null
  return {
    garantieCentimes: garantieEnchereCentimes(miseAPrix.centimes),
    miseAPrixCentimes: miseAPrix.centimes,
    source: miseAPrix.source,
    aConfirmer: miseAPrix.source === 'juge',
  }
}

/** Au-delà, une créance exigible ne peut plus être inscrite (L. 1965 art. 19, al. 4). */
export const ANNEES_INSCRIPTION_HYPOTHEQUE_MAX = 5

/**
 * Postes exigibles depuis plus de cinq ans à la date d'inscription : aucune inscription, même complémentaire, ne peut
 * les garantir (L. 1965 art. 19, al. 4 : seul plafond de l'inscription faite par le syndic, J67, R46 ; l'hypothèque
 * spéciale de C. civ. art. 2402, 3° relève des ventes de lots). Les cinq ans se comptent de date à date depuis
 * l'exigibilité (sans quantième identique, le dernier jour du mois : dates.ajouterMois) ; exigible
 * depuis cinq ans pile, le poste reste inscriptible. Renvoie leurs identifiants. Les postes sont typés par leur structure
 * (imputation-encaissements.PosteDette y répond).
 */
export function postesHorsInscriptionHypotheque(
  inscriteLe: string,
  postes: readonly { id: string; exigibilite: string }[],
): string[] {
  if (!estDateIsoValide(inscriteLe))
    throw new Error(`Date d'inscription de l'hypothèque invalide (${inscriteLe}) : AAAA-MM-JJ attendu.`)
  for (const poste of postes)
    if (!estDateIsoValide(poste.exigibilite))
      throw new Error(`Exigibilité du poste « ${poste.id} » invalide (${poste.exigibilite}) : AAAA-MM-JJ attendu.`)
  const mois = 12 * ANNEES_INSCRIPTION_HYPOTHEQUE_MAX
  return postes.filter((poste) => ajouterMois(poste.exigibilite, mois) < inscriteLe).map((poste) => poste.id)
}
