import {
  ajouterJours,
  ajouterJoursOuvres,
  ajouterMois,
  composerDateIso,
  dateIsoVersFr,
  decomposerDateIso,
  ecartJours,
  estDateIsoValide,
  joursDansMois,
  reporterAuJourOuvrable,
  verifierAujourdhui,
  type OptionsJoursFeries,
} from '@/lib/administrateur-judiciaire/domain/dates'
import { estAuCentieme } from '@/lib/administrateur-judiciaire/domain/facture-ventilee'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import {
  anomaliesBloquantesPaie,
  controlerBulletinSalarie,
  estPeriodeValide,
  libellePeriode,
  netRegleParBulletin,
  reglementsEnVigueur,
  type BulletinPaie,
  type ObligationEmployeur,
  type ReglementPaie,
  type ReglementPaieEcrit,
  type SalarieSyndicat,
} from '@/lib/administrateur-judiciaire/domain/personnel-syndicat'
import type { ElementAFaire } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'
import type { Traitement } from '@/lib/administrateur-judiciaire/domain/traitements'

/**
 * Échéances du syndicat employeur (point 42 du bilan, vague 7) : DSN, versement des cotisations, adhésion au service de
 * santé au travail, visites médicales, DUERP, paiement du salaire, taxe sur les salaires. Fonctions pures, dates ISO,
 * montants en CENTIMES ENTIERS, sans écran ni table ; versElementsAFaire en fait des éléments du suivi « à faire ». La
 * paie elle-même (écritures, règlements) est dans personnel-syndicat.ts.
 *
 * Gestéam — 🟢 tranche 43 § 19 : le rôle « Gardien / employé d'immeuble » classe Déclaration DSN, DUERP, Attestation de
 * suivi médecine du travail, Arrêt maladie, Salaire et charges sociales ; la tranche conclut que le syndicat employeur a de
 * vraies obligations, distinctes des factures (tranche 43 § 10).
 *
 * Le droit — 🟢 lu sur Légifrance le 30/10/2026 :
 * - CSS L133-5-3, I : tout employeur adresse une déclaration sociale nominative ; R133-14, I (version du 01/07/2026) :
 *   elle « est adressée chaque mois au plus tard aux dates mentionnées à l'article R. 243-6 » ; « Si le délai imparti pour
 *   effectuer la déclaration sociale nominative expire un jour férié ou non ouvré, il est prorogé jusqu'au jour ouvrable
 *   suivant » ; elle est due « même si aucune rémunération n'a été versée », tant que l'employeur n'a pas demandé la
 *   radiation de son compte (ou obtenu la dispense) ; R243-6, II : le versement est effectué le mois suivant la période
 *   de travail, « au plus tard aux échéances suivantes » : le 5 (effectif d'au moins cinquante salariés et paie du même
 *   mois), le 15 dans les autres cas ; R243-6-1 : moins de onze salariés, option pour le versement trimestriel des
 *   cotisations « dans les quinze premiers jours du trimestre civil suivant », la DSN restant due à la date du 2° du II de
 *   R243-6 ; ni R243-6 ni R243-6-1 ne prévoient de report du versement ;
 * - C. trav. R7214-5 et R7214-6 : l'employeur d'un gardien adhère à un service de santé au travail interentreprises,
 *   adhésion « demandée dans le délai d'un mois à compter de l'engagement du premier salarié » ; L7211-3, 7° : surveillance
 *   médicale de droit commun (L7214-1, visite annuelle propre aux concierges, abrogé) ;
 * - C. trav. L7211-2, L7212-1, R7212-1, L7213-2, L7213-6 et R7213-8, relus sur Légifrance le 02/12/2026 (bandeau « En
 *   vigueur au 02/12/2026 » ; tous en vigueur depuis le 01/05/2008) : L7211-2 vise le salarié qui, « logeant dans l'immeuble
 *   au titre d'accessoire au contrat de travail », en assure la garde, la surveillance et l'entretien, ou une partie de
 *   ces fonctions ; L7212-1 : le salarié dont le contrat est rompu à l'initiative de l'employeur ne peut être obligé à
 *   quitter son logement avant un délai minimum fixé par décret, ou sans le paiement d'une indemnité, égale au prix de
 *   la location trimestrielle d'un logement équivalent et des avantages en nature qu'il perçoit ; R7212-1 : « Le délai
 *   minimum avant lequel, en application de l'article L. 7212-1, le salarié dont le contrat de travail est rompu à
 *   l'initiative de l'employeur ne peut être obligé à quitter son logement est de trois mois. » (page relue le
 *   02/12/2026 pour recopier la phrase entière) ; L7213-2 : pendant le congé annuel, le salarié
 *   assure lui-même son remplacement, avec l'accord et sous la responsabilité de l'employeur ; L7213-6 : l'employeur
 *   déclare, dans un délai réglementaire, s'il accepte le remplaçant proposé ; R7213-8 : ce délai « est de huit jours » ;
 * - C. trav. R4624-10 : visite d'information et de prévention « dans un délai qui n'excède pas trois mois à compter de la
 *   prise effective du poste de travail » ;
 * - C. trav. R4624-16 à R4624-18, R4624-24, R4624-28 et R4624-31, relus sur Légifrance le 03/11/2026 (bandeau « En vigueur au
 *   03/11/2026 ») : R4624-16 (en vigueur depuis le 01/01/2017, décret n° 2016-1908 du 27 décembre 2016, art. 1) : « Le
 *   travailleur bénéficie d'un renouvellement de la visite d'information et de prévention initiale, réalisée par un
 *   professionnel de santé mentionné au premier alinéa de l'article L. 4624-1, selon une périodicité qui ne peut excéder
 *   cinq ans. Ce délai, qui prend en compte les conditions de travail, l'âge et l'état de santé du salarié, ainsi que les
 *   risques auxquels il est exposé, est fixé par le médecin du travail dans le cadre du protocole mentionné à l'article
 *   L. 4624-1. » ; R4624-17 (même version) : « Tout travailleur dont l'état de santé, l'âge, les conditions de travail ou
 *   les risques professionnels auxquels il est exposé le nécessitent, notamment les travailleurs handicapés, les
 *   travailleurs qui déclarent être titulaires d'une pension d'invalidité et les travailleurs de nuit mentionnés à
 *   l'article L. 3122-5, bénéficie, à l'issue de la visite d'information et de prévention, de modalités de suivi
 *   adaptées déterminées dans le cadre du protocole écrit prévu au troisième alinéa de l'article L. 4624-1, selon une
 *   périodicité qui n'excède pas une durée de trois ans. » ; R4624-18 (même version) : « Tout travailleur de nuit
 *   mentionné à l'article L. 3122-5 et tout travailleur âgé de moins de dix-huit ans bénéficie d'une visite
 *   d'information et de prévention réalisée par un professionnel de santé mentionné au premier alinéa de l'article
 *   L. 4624-1 préalablement à son affectation sur le poste. » ; R4624-24 (même version) : « Le suivi individuel renforcé
 *   comprend un examen médical d'aptitude, qui se substitue à la visite d'information et de prévention prévue à
 *   l'article R. 4624-10. Il est effectué par le médecin du travail préalablement à l'affectation sur le poste. » ;
 *   R4624-28 (même version) : le travailleur affecté à un poste
 *   présentant des risques particuliers (tels que définis à l'art. R. 4624-23 : suivi individuel renforcé) bénéficie d'un
 *   renouvellement de la visite « effectuée par le médecin du travail selon une périodicité qu'il détermine et qui ne peut
 *   être supérieure à quatre ans. Une visite intermédiaire est effectuée par un professionnel de santé mentionné au
 *   premier alinéa de l'article L. 4624-1 au plus tard deux ans après la visite avec le médecin du travail » ; R4624-31
 *   (en vigueur depuis le 15/06/2026, décret n° 2026-503 du 12 juin 2026, art. 2) : « Le travailleur bénéficie d'un
 *   examen de reprise du travail par le médecin du travail : 1° Après un congé de maternité ; 2° Après une absence pour
 *   cause de maladie professionnelle ; 3° Après une absence d'au moins trente jours pour cause d'accident du travail ;
 *   4° Après une absence d'au moins soixante jours pour cause de maladie ou d'accident non professionnel. », l'examen
 *   étant organisé « le jour de la reprise effective du travail par le travailleur, et au plus tard dans un délai de
 *   huit jours qui suivent cette reprise » ; son 3e alinéa (dérogation) : « Par dérogation aux dispositions des alinéas
 *   précédents, et sauf demande du médecin du travail, de l'employeur ou du travailleur, la visite de reprise n'est pas
 *   requise si l'ensemble des conditions suivantes sont réunies : 1° Le travailleur a bénéficié d'une visite de
 *   préreprise prévue à l'article L. 4624-2-4 dans les trente jours précédant sa reprise effective du travail ; 2° Lors
 *   de cette visite de préreprise, le médecin du travail a conclu qu'aucune mesure individuelle d'aménagement,
 *   d'adaptation ou de transformation du poste ni aucune mesure d'aménagement du temps de travail n'était nécessaire en
 *   vue de la reprise. » ;
 * - CCN IDCC 1043, art. 13 (« En vigueur étendu ») : « examen médical périodique tous les 2 ans » ; visite de reprise
 *   « au plus tard dans un délai de 8 jours » après une maladie professionnelle, un congé maternité, un arrêt d'au moins
 *   30 jours pour maladie ou accident non professionnel ou pour accident du travail ; art. 22, 3 : « Le salaire est payé
 *   au plus tard le dernier jour du mois » ;
 * - C. trav. R4121-1 et L4121-3-1, II : l'employeur transcrit et met à jour le document unique (DUERP) ; R4121-2 : mise à
 *   jour « au moins chaque année dans les entreprises d'au moins onze salariés », et sur événement quel que soit
 *   l'effectif ; R4121-4 : conservé 40 ans ; L4121-3-1, VI : « transmis par l'employeur à chaque mise à jour » au service
 *   de prévention et de santé au travail ;
 * - CGI art. 231, 1 : la taxe sur les salaires est « à la charge des entreprises et organismes qui emploient ces
 *   salariés » ; art. 1679 : non due jusqu'à 1 200 € par an, décote des trois quarts de l'écart avec 2 040 € ; annexe
 *   III, art. 369, 1 : selon la taxe « acquittée l'année précédente », versement de la taxe due « à raison des
 *   rémunérations payées pendant l'année en cours » annuel (moins de 4 000 €), trimestriel (de 4 000 € à 10 000 €) ou
 *   mensuel (au-delà), dans les quinze premiers jours de la période suivante ; 369, 3 : déclaration annuelle au plus tard
 *   le 15 janvier ; 369, 5 : dispense de déclaration sous la franchise ; BOFiP BOI-TPS-TS-10-10-20 (doctrine), § 180 :
 *   pour l'exonération de l'art. 231, 1, le chiffre d'affaires « doit s'apprécier au regard de l'ensemble des recettes et
 *   autres produits, y compris ceux qui n'entrent pas dans le champ d'application de la TVA » ; § 220 : l'exonération des
 *   particuliers employeurs ne vaut pas pour les concierges des syndicats.
 *
 * Décisions du 03/11/2026 (registre des décisions juridiques, J26 à J28 ; questions 17 à 19 de la liste) :
 * - J26 : médecine du travail du personnel du syndicat : la règle du Code du travail par défaut, et non la CCN IDCC 1043,
 *   art. 13 : renouvellement de la visite au plus tard cinq ans après la dernière, plafond du seul suivi individuel simple
 *   (R4624-16), le suivi adapté étant de trois ans au plus (R4624-17) et le suivi individuel renforcé de quatre ans
 *   (R4624-28) ; visite de reprise après une absence d'au moins soixante jours pour maladie ou accident non professionnel
 *   (R4624-31, 4°), sauf dispense du 3e alinéa. Changement du réglage par défaut (referenceMedicale « code_du_travail ») ;
 *   la CCN reste une option réglable (« ccn_1043 » : examen tous les 2 ans, reprise après 30 jours), dont les échéances
 *   propres restent « à confirmer » (l'art. 13 renvoie à un R4624-18 réécrit depuis 2017). Décision du 30/11/2026
 *   (questions produit, F37) : la catégorie de suivi se saisit ; sans elle (« inconnue »), la date à cinq ans calculée
 *   sans prochaine visite saisie reste « à confirmer », et son libellé renvoie à la prochaine visite saisie, qui prime.
 * - J27 : DUERP sous onze salariés : rappel de gestion de 12 mois, réglable (rappelDuerpMois) et désactivable (null) ;
 *   choix actuel confirmé. L'échéance reste de nature « gestion » et n'est plus « à confirmer » ; le suivi « à faire » la
 *   signale toujours comme telle, comme tout rappel de gestion (versElementsAFaire).
 * - J28 : versement des cotisations reporté au jour ouvrable suivant quand son échéance (le 5 ou le 15, ou le 15 du mois
 *   qui suit le trimestre) tombe un jour non ouvré, comme la DSN : même règle (reporterAuJourOuvrable de dates.ts, jours
 *   fériés et Alsace-Moselle compris). Ni R243-6, II ni R243-6-1 ne le prévoient, et aucun texte lu ne le fait : c'est
 *   une décision du cabinet, qui suit la pratique de l'Urssaf (non lue) ; le fondement de l'échéance le dit dès que la
 *   date est reportée. DSN et versement tombant désormais le même jour, une seule échéance « DSN et versement » est émise.
 *
 * Décisions du 17/11/2026 (J67 du registre des décisions juridiques ; textes relus sur Légifrance le 17/11/2026) :
 * - J67, R33 : le syndicat n'est pas assujetti à la TVA, il est donc en principe redevable de la taxe (CGI art. 231, 1,
 *   al. 1) ; il en est exonéré si son chiffre d'affaires de l'année civile précédente ne dépasse pas les plafonds de
 *   l'art. 293 B, I et I bis (85 000 € en tout, 37 500 € pour les prestations de services ; art. 231, 1, al. 2). Ce
 *   chiffre d'affaires comprend « l'ensemble des recettes et autres produits » (BOFiP BOI-TPS-TS-10-10-20, § 180,
 *   doctrine) : les provisions appelées, produits de la classe 7 (arrêté du 14 mars 2005, art. 7), comptent ; l'exonération
 *   ne joue donc que pour un très petit syndicat. VitFix ne la calcule jamais : sur la saisie facultative des produits de
 *   l'année civile précédente, il donne un avis à trois paliers, toujours « à confirmer » (avisExonerationTaxeSalaires) :
 *   au plus 37 500 €, exonération possible ; jusqu'à 85 000 €, plafond applicable au syndicat non établi (le syndicat ne
 *   vend ni biens ni services : le plus bas est le plus prudent) ; au-delà, taxe due, sous la franchise et la décote de
 *   l'art. 1679. Le 01/01/2027, l'art. 293 B est abrogé (ordonnance n° 2025-1247, art. 49, modifié par l'ordonnance
 *   n° 2026-671, art. 17) et l'art. 231 renvoie aux plafonds des CIBS art. L. 233-9 et L. 233-10 (ordonnance
 *   n° 2026-671, art. 2), aux mêmes montants : seul le fondement affiché change à cette date.
 * - J67, R34 : l'effectif des seuils de 11 et de 50 salariés (R243-6, II et R243-6-1) est celui du code de la sécurité
 *   sociale (CSS L130-1, I : moyenne des mois de l'année civile précédente ; R130-1 : temps partiel et prorata ; L130-1,
 *   II : seuil franchi à la hausse compté après cinq années civiles de suite), décompté par la DSN (R133-14, IV, 7°).
 *   VitFix ne le calcule pas : il saisit l'effectif annuel moyen retenu en DSN par le prestataire de paie, arrondi au
 *   centième (R130-1, I : un temps partiel compte au prorata, 0,62 par exemple), et alerte sans bloquer près d'un seuil.
 *   Pour le DUERP (C. trav. R4121-2, 1°), le décompte est celui du Code du travail (L1111-2).
 * - J67, R35 : la fin du contrat de travail, et le début et la fin d'un arrêt de travail quand l'employeur n'est pas
 *   subrogé dans les indemnités journalières, se signalent en DSN dans un délai fixé par arrêté, qui ne peut excéder cinq
 *   jours ouvrés (CSS R133-14, II, al. 2) ; l'arrêté du 2 juillet 2013, art. 1, le fixe à « cinq jours ouvrés ». Sans
 *   retenue pour l'arrêt sur le salaire du mois où il a commencé, le signalement suit la DSN du mois (R133-14, II, 1°).
 *   Événement survenu du 1er à la veille du 15 dont le délai finit avant le 15 : la DSN du mois précédent part dans ce
 *   délai (R133-14, I, al. 2). Jours ouvrés lus comme du lundi au vendredi, hors jours fériés, comptés un par un
 *   (ajouterJoursOuvres de dates.ts, Alsace-Moselle comprise) ; point de départ (non écrit) : la date de l'événement,
 *   « à confirmer ». Fin du contrat : son dernier jour, veille de sortieLe (premier jour hors poste, période
 *   semi-ouverte) ; c'est la lecture prudente, le délai part un jour plus tôt.
 * - J67, R36 : la version de R4624-31 en vigueur depuis le 15/06/2026 vaut pour les arrêts délivrés à compter du
 *   lendemain de la publication du décret n° 2026-503 (art. 5, JORF du 14/06/2026). La rédaction antérieure prévoit les
 *   mêmes cas et le même délai, sans dispense ; elle vaut pour les arrêts commençant après le 31/03/2022 (décret
 *   n° 2022-372, art. 6). Avant, la version du 01/01/2017 (décret n° 2016-1908) mettait 30 jours pour la maladie ou
 *   l'accident non professionnel. Repère : le premier jour d'arrêt (pour une prolongation, la lecture la plus prudente).
 *   Arrêt commencé du 01/04/2022 au 14/06/2026 : même calcul, sans « à confirmer », et aucune dispense admise ; arrêt
 *   commencé au plus tard le 31/03/2022 : 30 jours, « à confirmer » (cas rare).
 * - J67, R37 : le DUERP et ses mises à jour se déposent sur un portail numérique (C. trav. L4121-3-1, V, B), au plus
 *   tard depuis le 01/07/2024 sous 150 salariés (V, B, b), une fois le portail ouvert ; jusque-là, l'employeur conserve
 *   les versions successives 40 ans et affiche un avis sur leurs modalités d'accès (R4121-4). La loi ne fixe aucun
 *   délai propre au dépôt : aucune échéance datée, mais un rappel de gestion « à confirmer » à chaque mise à jour.
 *
 * Décisions du 30/11/2026 (page des questions produit, section C.6 ; textes relus sur Légifrance le 02/12/2026) :
 * - Décision du 30/11/2026 (questions produit, F36) : une case oui / non « logé dans l'immeuble (accessoire du contrat) »
 *   sur la fiche du salarié, sans la catégorie A ou B de la convention collective (non relue) : SalarieSyndicat.
 *   logeDansLImmeuble (personnel-syndicat.ts). Pour un salarié logé, deux échéances, au point de départ « à confirmer »
 *   (aucun des textes ne l'écrit) : (1) rupture à l'initiative de l'employeur : date de la rupture + 3 mois, avant
 *   laquelle il ne peut pas être obligé de quitter le logement, sauf paiement de l'indemnité de L7212-1
 *   (rupturesEmployeur ; la date saisie est celle de la rupture, notification ou fin du contrat : non écrit) ;
 *   (2) congés : réception de la proposition de remplaçant + 8 jours, pour la réponse de l'employeur
 *   (propositionsRemplacant). Salarié non logé : aucune des deux ; case non saisie : aucune non plus, et une alerte non
 *   bloquante le dit (alertesEmployeur, « salarie_loge_non_saisi » : alerte ajoutée en codant, que la décision ne
 *   demande pas : à soumettre). 🔵 Lecture faite en codant cette décision :
 *   l'échéance du logement se solde par la date où le logement est libéré ou l'indemnité payée (logementRegleLe), celle
 *   du remplaçant par la date de la réponse (reponseLe) ; huit jours comptés un par un, trois mois de quantième à
 *   quantième ; un salarié sorti n'a plus de remplaçant à faire accepter, le délai du logement court après sa sortie.
 * - Décision du 30/11/2026 (questions produit, F37) : pièce de référence : la dernière pièce remise par le service de
 *   santé au travail après une visite, l'attestation de suivi (R4624-14 : délivrée « à l'issue de toute visite
 *   d'information et de prévention ») ou, en suivi individuel renforcé, l'avis d'aptitude (R4624-25) ; si elle donne la
 *   date de la prochaine visite, cette date est saisie et prime (prochaineLe, comme avant). Une catégorie facultative
 *   (SuiviMedical.categorie : « simple », « adapté », « renforcé », ou « inconnue » par défaut) et une case « travail de
 *   nuit ou moins de 18 ans » (nuitOuMoinsDe18Ans) : sans date de prochaine visite, l'échéance est donnée « au plus
 *   tard » à 5 ans (simple, R4624-16), 3 ans (adapté, R4624-17), ou 4 ans avec une visite intermédiaire à 2 ans
 *   (renforcé, R4624-28) ; « inconnue » garde le calcul « à confirmer » ; travail de nuit, moins de dix-huit ans
 *   (R4624-18) ou suivi renforcé (R4624-24) : la visite initiale est due à la date d'entrée, pas à trois mois. Textes
 *   relus sur Légifrance le 02/12/2026 (R4624-10 à R4624-28, bandeau « En vigueur au 02/12/2026 ») : rédactions du
 *   01/01/2017 inchangées pour R4624-10, -14, -16, -17, -18, -24, -25 et -28 ; R4624-23 (postes à risque du suivi
 *   renforcé) en vigueur depuis le 10/04/2026 (décret n° 2026-253 du 8 avril 2026, art. 3) ; R4624-12 et -26 abrogés
 *   (décret n° 2022-1434 du 15 novembre 2022). Écart relevé, sans effet sur le calcul : la décision rattache l'avis
 *   d'aptitude à R4624-24 ; le texte qui le prévoit est R4624-25.
 *
 * 🔵 Déduit :
 * - Gestéam : aucun calcul de ces échéances observé dans les tranches relevées (tranche 38, réglage du Suivi : aucun bloc
 *   employeur) ;
 * - DSN : une échéance par mois non déclaré, du mois qui suit la dernière DSN (à défaut, du mois de la première entrée)
 *   au mois en cours, jusqu'au mois de la radiation ; 24 périodes détaillées au plus, les plus récentes ; les plus
 *   anciennes sont signalées par une échéance récapitulative (« à vérifier » si la dernière DSN n'est pas connue) ;
 *   « jour ouvrable suivant » lu comme le premier jour qui n'est ni samedi, ni dimanche, ni férié (reporterAuJourOuvrable :
 *   le samedi est « non ouvré ») ;
 * - versement des cotisations : le 5 ou le 15 du mois suivant (trimestriel : le 15 du mois qui suit le trimestre),
 *   reporté comme la DSN (J28) ; une seule échéance « DSN et versement » quand les deux dates coïncident, ce qui est
 *   désormais toujours le cas ; deux sinon (garde-fou) ; « pont » non férié (vendredi après l'Ascension) : jour ouvrable,
 *   aucun report ;
 * - prise effective du poste = date d'entrée du salarié ; engagement du premier salarié = première entrée ;
 * - la prochaine visite saisie (fixée par le service de santé au travail) prime, sauf si une visite a eu lieu depuis (ou
 *   le jour même) : la visite périodique est alors calculée depuis la dernière ; sans visite connue : visite
 *   d'information et de prévention au plus tard trois mois après l'entrée (R4624-10), « à confirmer » tant que la
 *   catégorie de suivi est « inconnue » (décision du 30/11/2026, F37), car le travailleur de nuit ou de moins de
 *   dix-huit ans en bénéficie « préalablement à son affectation sur le poste » (R4624-18), et le suivi individuel
 *   renforcé la remplace par un examen médical d'aptitude effectué lui aussi « préalablement à l'affectation sur le
 *   poste » (R4624-24) : case cochée ou suivi renforcé, la visite est due à la date d'entrée ; le plafond de cinq ans de
 *   R4624-16 ne vaut ni pour le suivi adapté, R4624-17 : « selon une périodicité qui n'excède pas une durée de trois
 *   ans », ni pour le suivi individuel renforcé de R4624-28 : quatre ans, visite intermédiaire à deux ans ; sans
 *   prochaine visite saisie, la date est donc donnée « au plus tard » selon la catégorie, et la date à cinq ans d'une
 *   catégorie « inconnue » reste « à confirmer » (F37) ; suivi renforcé : R4624-28 compte les deux ans et les quatre ans
 *   de « la visite avec le médecin du travail », et la dernière visite saisie ne dit pas si c'est la sienne ou la visite
 *   intermédiaire : la date à deux ans vaut dans les deux cas (visite intermédiaire, ou renouvellement de l'examen), la
 *   date à quatre ans ne vaut que si la dernière visite est celle du médecin du travail, elle reste donc « à
 *   confirmer » (lecture prudente, à soumettre) ; réglage « ccn_1043 » : inchangé, la décision n'en dit rien ; salarié
 *   sorti : plus aucune visite à suivre, reprise comprise ;
 * - durée d'absence = jours écoulés du premier jour d'arrêt à la reprise ; la dispense de visite de reprise (R4624-31,
 *   3e alinéa) n'est pas calculée : le cabinet la constate et la saisit (visiteRepriseLe), comme une visite passée, en
 *   distinguant la visite faite de la dispense (visiteRepriseNature) ; une dispense est refusée pour un arrêt commencé
 *   avant le 15/06/2026 (J67, R36) ;
 * - signalement DSN (J67, R35) : subrogation ou retenue non saisies, le signalement est dû (lecture prudente) et son
 *   libellé demande la saisie ; « fin de l'arrêt » : la reprise, son repère pratique ; un signalement est soldé par la
 *   date où il a été fait ; l'avancement de la DSN du mois précédent vaut pour tout événement daté, signalé ou non ;
 *   un événement daté d'une période déjà déclarée (au plus tard le dernier jour de derniereDsn) n'est plus signalé à
 *   part : cette DSN déposée le porte, et un retard ne se rattrape plus (sans dernière DSN connue, tous les événements
 *   restent suivis) ;
 * - DUERP absent : à établir dès la première entrée (aucun délai écrit) ; transmission au service de prévention et de
 *   santé au travail à la date de la mise à jour (aucun délai écrit) : à confirmer ;
 * - salaire à payer au dernier jour du mois du bulletin tant que les règlements du net en vigueur rattachés au bulletin
 *   ne le couvrent pas (en vigueur : traitement présent au grand livre fourni, sans annulation ; un virement rejeté puis
 *   annulé rouvre l'échéance) ; bulletins et règlements contrôlés à l'entrée (période, montants, syndicat, bulletin réglé
 *   connu et du même salarié, aucun bulletin réglé au-delà de son net, traitement de chaque règlement au grand livre) ;
 *   le règlement du net n'est écrit qu'une fois son bulletin constaté (personnel-syndicat.ts) : il ne peut donc pas solder
 *   le 421 en laissant « à payer » le bulletin déjà constaté ;
 * - taxe sur les salaires : le syndicat, employeur non assujetti à la TVA, en serait redevable, sans l'abattement de
 *   l'art. 1679 A (qui ne le vise pas) ; suivie seulement si le cabinet l'a décidé (taxeSalaires non nul), toujours à
 *   confirmer ; aucune exonération calculée (avis à trois paliers seulement : J67, R33) ; échéance sans report (aucun
 *   texte lu) ; décote arrondie au centime ; du
 *   1er au 15 janvier, le versement porte sur l'année écoulée : sa périodicité suit la taxe acquittée deux ans plus tôt
 *   (art. 369, 1 : la taxe de l'année précédente fixe celle de l'année en cours) ; à défaut de ce montant, la période
 *   versée n'est pas préjugée.
 *
 * 🔴 Non établi (questions exactes pour Frédéric ou le référent métier ; les n° 1, 3 et 8 sont tranchés : J26, J27 et J28 ; les n° 4,
 *   5 et 6 par J67 (R34 à R36) ; le n° 2 par J67 (R33), sauf la pratique du cabinet ; ci-dessus ; le n° 9 par la décision du 30/11/2026, F37) :
 * 2. Référent métier, avec le comptable du cabinet (R33) : quelle est la pratique du cabinet ? La taxe sur les salaires est-elle
 *    déclarée pour les syndicats employeurs, et sur quel total ? D'ici là, l'avis à trois paliers reste « à confirmer ».
 * 7. Référent métier (R37) : le portail de dépôt du DUERP est-il ouvert ? Non vérifié sur une source officielle ; selon la réponse,
 *    le rappel de dépôt devient ferme ou disparaît. Non suivis faute de texte lu (CCN non lue sur Légifrance le
 *    17/11/2026) : contribution conventionnelle à la formation et date de collecte de la contribution au paritarisme
 *    (CCN art. 7, 6 : 0,02 %) ; piste : demander au prestataire de paie si elles sont payées avec la paie.
 *    Décision du 30/11/2026 (questions produit, F36) : logement du salarié logé licencié (L7212-1, R7212-1 : trois mois)
 *    et remplaçant pendant les congés (L7213-2, L7213-6, R7213-8 : huit jours) suivis pour le seul salarié « logé dans
 *    l'immeuble (accessoire du contrat) », case de sa fiche, ci-dessus.
 * 9. Décision du 30/11/2026 (questions produit, F37) : la catégorie de suivi du salarié se saisit (suivi individuel
 *    simple, R4624-16 : cinq ans au plus ; suivi adapté, R4624-17 : trois ans au plus, notamment pour un travailleur
 *    handicapé, titulaire d'une pension d'invalidité ou travailleur de nuit ; suivi individuel renforcé, R4624-28 :
 *    quatre ans, visite intermédiaire à deux ans), d'après la dernière pièce remise par le service de santé au travail
 *    (ci-dessus). Sans prochaine visite saisie, la date à cinq ans de la dernière visite et la date à trois mois de
 *    l'entrée ne restent « à confirmer » que pour une catégorie « inconnue » ; un travailleur de nuit ou de moins de
 *    dix-huit ans (R4624-18) et le suivi individuel renforcé (R4624-24) ont leur visite initiale à la date d'entrée.
 *
 * Branchement à faire plus tard : suivi-a-faire.ts (sous PR) n'a pas de famille « personnel » ; versElementsAFaire range
 * donc ces échéances en « mandat / échéance légale », à basculer quand la famille existera. Écrans (Obligations, dossier
 * employeur, alertes de alertesEmployeur) : Frédéric. Enregistrement à brancher avec les tables de l'employeur (J67) :
 * produits de l'année civile précédente, subrogation et retenue d'un arrêt, signalements DSN faits, nature de la visite
 * de reprise, dépôt ou conservation du DUERP.
 */

export interface PeriodePaie {
  annee: number
  mois: number
}

export const MOTIFS_ARRET = ['maternite', 'maladie_professionnelle', 'accident_travail', 'non_professionnel'] as const
export type MotifArret = (typeof MOTIFS_ARRET)[number]

const LIBELLES_MOTIF_ARRET: Record<MotifArret, string> = {
  maternite: 'congé de maternité',
  maladie_professionnelle: 'maladie professionnelle',
  accident_travail: 'accident du travail',
  non_professionnel: 'maladie ou accident non professionnel',
}

/** J67, R36 — ce que date visiteRepriseLe : un examen de reprise passé, ou une dispense constatée (R4624-31, 3e alinéa). */
export const NATURES_VISITE_REPRISE = ['visite', 'dispense'] as const
export type NatureVisiteReprise = (typeof NATURES_VISITE_REPRISE)[number]
const NATURES_VISITE_ADMISES: ReadonlySet<string> = new Set(NATURES_VISITE_REPRISE)

export interface ArretTravail {
  id: string
  salarieId: string
  motif: MotifArret
  /** Premier jour d'absence (repère de la version de R4624-31 applicable : J67, R36). */
  du: string
  /** Reprise effective, ou prévue dès qu'elle est connue ; null : inconnue. Repère de la fin de l'arrêt (J67, R35). */
  repriseLe: string | null
  /**
   * Examen de reprise passé, ou dispense constatée au sens de R4624-31, 3e alinéa (visite de préreprise dans les trente
   * jours précédant la reprise effective, où le médecin du travail n'a jugé nécessaire aucune mesure d'aménagement, et
   * aucune demande de visite du médecin du travail, de l'employeur ou du travailleur) ; null : à faire.
   */
  visiteRepriseLe: string | null
  /** J67, R36 — visite faite ou dispense constatée ; absente ou null : non précisée (saisie antérieure), lue comme une visite. */
  visiteRepriseNature?: NatureVisiteReprise | null
  /** J67, R35 — employeur subrogé dans les indemnités journalières (CSS R133-14, II) ; absent ou null : non saisi. */
  subrogation?: boolean | null
  /** J67, R35 — retenue pour l'arrêt sur le salaire du mois où il a commencé (R133-14, II, 1°) ; absente ou null : non saisie. */
  retenueSurSalaire?: boolean | null
  /** J67, R35 — signalement en DSN du début de l'arrêt fait le ; absent ou null : à faire. */
  debutSignaleLe?: string | null
  /** J67, R35 — signalement en DSN de la fin de l'arrêt fait le ; absent ou null : à faire. */
  finSignaleeLe?: string | null
}

/** J67, R35 — signalement en DSN de la fin du contrat de travail d'un salarié, fait le. */
export interface FinDeContratSignalee {
  salarieId: string
  le: string
}

/**
 * Décision du 30/11/2026 (questions produit, F36) — rupture du contrat de travail à l'initiative de l'employeur d'un
 * salarié logé (C. trav. L7212-1 et R7212-1 : aucun départ imposé du logement avant trois mois, sauf indemnité).
 */
export interface RuptureInitiativeEmployeur {
  salarieId: string
  /** Date de la rupture saisie ; notification ou fin du contrat : aucun texte ne l'écrit (point de départ « à confirmer »). */
  le: string
  /** Logement libéré, ou indemnité de L7212-1 payée, le ; absent ou null : délai à suivre. */
  logementRegleLe?: string | null
}

/**
 * Décision du 30/11/2026 (questions produit, F36) — remplaçant proposé par le salarié logé pour son congé annuel
 * (C. trav. L7213-2) : l'employeur dit s'il l'accepte dans les huit jours (L7213-6 et R7213-8).
 */
export interface PropositionRemplacant {
  id: string
  salarieId: string
  /** Réception de la proposition par l'employeur ; point de départ non écrit par les textes (« à confirmer »). */
  recueLe: string
  /** Réponse de l'employeur, accord ou refus, donnée le ; absente ou null : à donner. */
  reponseLe?: string | null
}

/**
 * Décision du 30/11/2026 (questions produit, F37) — catégorie de suivi lue sur la dernière pièce remise par le service
 * de santé au travail : suivi individuel simple (C. trav. R4624-16), adapté (R4624-17), renforcé (R4624-28), ou inconnue.
 */
export const CATEGORIES_SUIVI_MEDICAL = ['simple', 'adapte', 'renforce', 'inconnue'] as const
export type CategorieSuiviMedical = (typeof CATEGORIES_SUIVI_MEDICAL)[number]
const CATEGORIES_SUIVI_ADMISES: ReadonlySet<string> = new Set(CATEGORIES_SUIVI_MEDICAL)

export const LIBELLES_CATEGORIE_SUIVI_MEDICAL: Readonly<Record<CategorieSuiviMedical, string>> = {
  simple: 'simple',
  adapte: 'adapté',
  renforce: 'renforcé',
  inconnue: 'inconnue',
}

export interface SuiviMedical {
  salarieId: string
  derniereVisiteLe: string | null
  /**
   * Prochaine visite fixée par le service de prévention et de santé au travail, lue sur la dernière pièce qu'il a remise
   * après une visite (attestation de suivi, ou avis d'aptitude en suivi renforcé : F37) ; saisie, elle prime.
   */
  prochaineLe: string | null
  /** F37 — catégorie de suivi, facultative ; absente ou null : « inconnue » (calcul « à confirmer », comme avant). */
  categorie?: CategorieSuiviMedical | null
  /** F37 — case « travail de nuit ou moins de 18 ans » (C. trav. R4624-18) ; absente ou null : non cochée. */
  nuitOuMoinsDe18Ans?: boolean | null
}

export const REFERENCES_MEDICALES = ['ccn_1043', 'code_du_travail'] as const
export type ReferenceMedicale = (typeof REFERENCES_MEDICALES)[number]
const REFERENCES_ADMISES: ReadonlySet<string> = new Set(REFERENCES_MEDICALES)

/** Réglages de suivi (J26 et J27). */
export interface ReglagesSuiviEmployeur {
  /** J26 : le Code du travail par défaut ; la CCN IDCC 1043, art. 13 en option. */
  referenceMedicale: ReferenceMedicale
  /** J27 : rappel de gestion de la revue du DUERP sous onze salariés, en mois (12 par défaut) ; null : aucun rappel. */
  rappelDuerpMois: number | null
  alsaceMoselle: boolean
}

export const REGLAGES_SUIVI_EMPLOYEUR_PAR_DEFAUT: Readonly<ReglagesSuiviEmployeur> = {
  referenceMedicale: 'code_du_travail',
  rappelDuerpMois: 12,
  alsaceMoselle: false,
}

/** Taxe sur les salaires suivie (décision du cabinet ; pratique du cabinet : 🔴 2). */
export interface TaxeSalairesSuivie {
  /** Taxe acquittée l'année civile qui précède celle d'aujourd'hui : périodicité des versements de l'année en cours. */
  acquitteeAnneePrecedenteCentimes: number
  /** Taxe acquittée deux ans avant : périodicité du versement de janvier, qui porte sur l'année écoulée ; null : inconnue. */
  acquitteeDeuxAnsAvantCentimes?: number | null
  /**
   * J67, R33 — saisie facultative : total des produits (classe 7) de l'année civile précédente, même si l'exercice n'est
   * pas l'année civile ; absent ou null : non saisi (aucun avis d'exonération).
   */
  produitsAnneeCivilePrecedenteCentimes?: number | null
}

export interface EtatEmployeur {
  /** D1 : le syndicat employeur (CCN IDCC 1043, art. 1er), propriétaire des comptes ; pas le mandat. */
  coproprieteId: string
  /** Salariés du syndicat, sortis compris. */
  salaries: readonly SalarieSyndicat[]
  /**
   * J67, R34 — effectif annuel moyen de l'année civile précédente, tel que retenu en DSN par le prestataire de paie (CSS
   * L130-1 et R130-1) : saisi, jamais calculé ; positif ou nul, arrondi au centième (R130-1, I : 0,62 pour un temps
   * partiel).
   */
  effectif: number
  /** Paie faite au cours du mois travaillé (CCN art. 22, 3 : au plus tard le dernier jour du mois). */
  paieDuMoisMeme: boolean
  /** Option pour le versement trimestriel des cotisations (moins de onze salariés, CSS R243-6-1). */
  versementTrimestrielCotisations: boolean
  derniereDsn: PeriodePaie | null
  /** Radiation du compte employeur demandée, ou dispense obtenue ; null : aucune. */
  radiationLe: string | null
  adhesionSanteTravailLe: string | null
  suivisMedicaux: readonly SuiviMedical[]
  arrets: readonly ArretTravail[]
  /** J67, R35 — signalements en DSN de la fin d'un contrat de travail déjà faits ; absent : aucun. */
  finsDeContratSignalees?: readonly FinDeContratSignalee[]
  /** Décision du 30/11/2026 (questions produit, F36) — ruptures à l'initiative de l'employeur, une par salarié au plus ; absent : aucune. */
  rupturesEmployeur?: readonly RuptureInitiativeEmployeur[]
  /** Décision du 30/11/2026 (questions produit, F36) — remplaçants proposés pour les congés ; absent : aucun. */
  propositionsRemplacant?: readonly PropositionRemplacant[]
  /**
   * deposeLe (J67, R37) : dépôt de la version sur le portail, ou sa conservation avec les précédentes (R4121-4),
   * constaté le ; absent ou null : non constaté.
   */
  duerp: { misAJourLe: string | null; transmisLe: string | null; deposeLe?: string | null }
  /**
   * Bulletins établis du syndicat, constatés ou non (le salaire est dû dès le bulletin) ; tout bulletin que désigne un
   * règlement du net doit y figurer (ce règlement n'a été écrit qu'après sa constatation : controlerReglementPaie).
   */
  bulletins: readonly BulletinPaie[]
  /** Règlements de paie écrits (traitementReglementPaie), annulés compris. */
  reglements: readonly ReglementPaieEcrit[]
  /**
   * Grand livre du syndicat, au moins les traitements des règlements et leurs annulations : un règlement ne solde le
   * salaire que si son traitement y figure sans annulation (reglementsEnVigueur).
   */
  traitements: readonly Pick<Traitement, 'id' | 'annule'>[]
  /** Taxe sur les salaires suivie ; null : non suivie. */
  taxeSalaires: TaxeSalairesSuivie | null
}

export type NatureEcheanceEmployeur = 'legale' | 'gestion'

export interface EcheanceEmployeur {
  obligation: ObligationEmployeur
  /** Clé stable, unique pour l'employeur. */
  cle: string
  libelle: string
  date: string
  salarieId: string | null
  /** « gestion » : rappel du cabinet, pas une échéance légale. */
  nature: NatureEcheanceEmployeur
  /** Repère juridique non confirmé (🔴) : jamais affiché comme un délai certain. */
  aConfirmer: boolean
  fondement: string
}

const SEUIL_DSN_LE_5 = 50
const SEUIL_ONZE_SALARIES = 11
const PERIODES_DSN_MAX = 24
/** CSS R243-6-1 : « dans les quinze premiers jours du trimestre civil suivant ». */
const JOUR_VERSEMENT_TRIMESTRIEL = 15
const MOIS_ADHESION_SANTE_TRAVAIL = 1
const MOIS_VISITE_INFORMATION = 3
const MOIS_VISITE_CCN = 24
const MOIS_VISITE_CODE_MAX = 60
/** F37 — plafonds « au plus tard » du renouvellement, par catégorie connue : R4624-16 (5 ans), R4624-17 (3 ans), R4624-28 (4 ans). */
const PLAFOND_SUIVI: Readonly<Record<Exclude<CategorieSuiviMedical, 'inconnue'>, { mois: number; fondement: string }>> = {
  simple: { mois: MOIS_VISITE_CODE_MAX, fondement: 'C. trav. art. R4624-16' },
  adapte: { mois: 36, fondement: 'C. trav. art. R4624-17' },
  renforce: { mois: 48, fondement: 'C. trav. art. R4624-28' },
}
/** C. trav. R4624-28 : visite intermédiaire « au plus tard deux ans après la visite avec le médecin du travail ». */
const MOIS_VISITE_INTERMEDIAIRE = 24
const JOURS_VISITE_REPRISE = 8
/** C. trav. R7212-1 : « trois mois » (décision du 30/11/2026, F36). */
const MOIS_LOGEMENT_APRES_RUPTURE = 3
/** C. trav. R7213-8 : « huit jours » (décision du 30/11/2026, F36). */
const JOURS_REPONSE_REMPLACANT = 8
const F36 = 'décision du 30/11/2026, F36'
const SEUIL_ACCIDENT_TRAVAIL_JOURS = 30
const SEUIL_NON_PROFESSIONNEL_JOURS: Record<ReferenceMedicale, number> = { ccn_1043: 30, code_du_travail: 60 }
/** R4624-31, version du 01/01/2017 au 31/03/2022 (décret n° 2016-1908) : 30 jours pour la maladie ou l'accident non professionnel. */
const SEUIL_NON_PROFESSIONNEL_AVANT_2022_JOURS = 30
/** Décret n° 2026-503, art. 5 : version actuelle de R4624-31 (avec dispense) pour les arrêts délivrés à compter du 15/06/2026. */
const VIGUEUR_R4624_31 = composerDateIso(2026, 6, 15)
/** Décret n° 2022-372, art. 6 : rédaction à 60 jours, sans dispense, pour les arrêts commençant après le 31/03/2022 (J67, R36). */
const VIGUEUR_R4624_31_2022 = composerDateIso(2022, 4, 1)
const MOIS_MISE_A_JOUR_DUERP = 12
/** C. trav. R4121-4 : versions successives du DUERP conservées 40 ans, jusqu'au dépôt sur le portail (J67, R37). */
const ANS_CONSERVATION_DUERP = 40
/** C. trav. L4121-3-1, V, B, b : dépôt du DUERP sur le portail au plus tard à cette date sous ce seuil de salariés. */
const DEPOT_DUERP_AU_PLUS_TARD = composerDateIso(2024, 7, 1)
const SEUIL_DEPOT_DUERP_SALARIES = 150
/** CSS R133-14, II, al. 2 ; arrêté du 2 juillet 2013, art. 1 : signalement d'un événement en « cinq jours ouvrés » (J67, R35). */
const JOURS_OUVRES_SIGNALEMENT_DSN = 5
/** CSS R133-14, I, al. 2 : événement du 1er à la veille du 15, délai fini avant le 15 : la DSN du mois précédent l'accompagne. */
const JOUR_AVANCEMENT_DSN = 15
/** J67, R34 — effectifs proches des seuils de 11 salariés (R243-6-1 ; C. trav. R4121-2, 1°) et de 50 (R243-6, II). */
const PLAGES_EFFECTIF_PROCHE: readonly { de: number; a: number; seuil: number; fondement: string }[] = [
  { de: 9, a: 12, seuil: SEUIL_ONZE_SALARIES, fondement: 'CSS art. L130-1 et R130-1 ; R243-6-1 ; C. trav. art. R4121-2, 1° et L1111-2' },
  { de: 45, a: 55, seuil: SEUIL_DSN_LE_5, fondement: 'CSS art. L130-1 et R130-1 ; R243-6, II' },
]
const FONDEMENT_CCN_MEDECINE = 'CCN IDCC 1043, art. 13'
const FONDEMENT_DSN = 'CSS art. L133-5-3, R133-14, I et R243-6, II'
const FONDEMENT_DSN_TRIMESTRIEL = 'CSS art. L133-5-3, R133-14, I, R243-6, II et R243-6-1'
/** J28 : aucun texte lu ne reporte le versement (R243-6, II ; R243-6-1) ; décision du cabinet. */
const MENTION_REPORT_VERSEMENT = 'versement reporté au jour ouvrable suivant (décision J28)'

// ─── Outils de période ──────────────────────────────────────────────────────────────────────

const indexPeriode = ({ annee, mois }: PeriodePaie): number => annee * 12 + mois - 1
const periodeDeIndex = (index: number): PeriodePaie => ({ annee: Math.floor(index / 12), mois: (index % 12) + 1 })
const periodeDeDate = (dateIso: string): PeriodePaie => {
  const { a, m } = decomposerDateIso(dateIso)
  return { annee: a, mois: m }
}
const clePeriode = ({ annee, mois }: PeriodePaie): string => `${annee}-${String(mois).padStart(2, '0')}`
const periodeLue = ({ annee, mois }: PeriodePaie): string => libellePeriode(annee, mois)
const premiereDate = (dates: readonly string[]): string => [...dates].sort((a, b) => a.localeCompare(b))[0]
const nonSortis = (salaries: readonly SalarieSyndicat[], aujourdhui: string): SalarieSyndicat[] =>
  salaries.filter((s) => s.sortieLe === null || aujourdhui < s.sortieLe)

// ─── DSN et versement des cotisations ───────────────────────────────────────────────────────

/** CSS R243-6, II : le 5 pour un effectif d'au moins 50 salariés payés dans le mois, le 15 dans les autres cas. */
export const jourEcheanceDsn = (effectif: number, paieDuMoisMeme: boolean): 5 | 15 =>
  effectif >= SEUIL_DSN_LE_5 && paieDuMoisMeme ? 5 : 15

/** Échéance de la DSN d'une période : le 5 ou le 15 du mois suivant, prorogée au jour ouvrable suivant (R133-14, I). */
export function dateEcheanceDsn(
  periode: PeriodePaie,
  { effectif, paieDuMoisMeme }: Pick<EtatEmployeur, 'effectif' | 'paieDuMoisMeme'>,
  options: OptionsJoursFeries = {},
): string {
  const suivant = periodeDeIndex(indexPeriode(periode) + 1)
  return reporterAuJourOuvrable(composerDateIso(suivant.annee, suivant.mois, jourEcheanceDsn(effectif, paieDuMoisMeme)), options)
}

export interface VersementCotisations {
  date: string
  /** Complément du libellé de la DSN quand les deux échéances coïncident. */
  complement: string
  /** Libellé du versement seul. */
  libelle: string
  fondement: string
  fondementAvecDsn: string
}

type EcheanceTexteVersement = Omit<VersementCotisations, 'date'> & { jour: number }

/** Jour du mois suivant fixé par le texte (R243-6, II ; R243-6-1), avant report ; null : aucun versement. */
function echeanceTexteVersement(
  periode: PeriodePaie,
  etat: Pick<EtatEmployeur, 'effectif' | 'paieDuMoisMeme' | 'versementTrimestrielCotisations'>,
): EcheanceTexteVersement | null {
  if (!etat.versementTrimestrielCotisations)
    return {
      jour: jourEcheanceDsn(etat.effectif, etat.paieDuMoisMeme),
      complement: ' et versement des cotisations',
      libelle: `Versement des cotisations de ${periodeLue(periode)}`,
      fondement: 'CSS art. R243-6, II',
      fondementAvecDsn: FONDEMENT_DSN,
    }
  if (periode.mois % 3 !== 0) return null
  return {
    jour: JOUR_VERSEMENT_TRIMESTRIEL,
    complement: ' et versement des cotisations du trimestre',
    libelle: `Versement des cotisations du trimestre achevé en ${periodeLue(periode)}`,
    fondement: 'CSS art. R243-6-1',
    fondementAvecDsn: FONDEMENT_DSN_TRIMESTRIEL,
  }
}

/**
 * Versement des cotisations d'une période : le 5 ou le 15 du mois suivant (R243-6, II) ; en versement trimestriel, le 15
 * du mois qui suit le trimestre, porté par son dernier mois (R243-6-1) ; reporté au jour ouvrable suivant quand ce jour
 * est un samedi, un dimanche ou un jour férié, comme la DSN (décision J28 : aucun texte lu), le fondement le disant
 * alors ; null : aucun versement.
 */
export function versementCotisations(
  periode: PeriodePaie,
  etat: Pick<EtatEmployeur, 'effectif' | 'paieDuMoisMeme' | 'versementTrimestrielCotisations'>,
  options: OptionsJoursFeries = {},
): VersementCotisations | null {
  const texte = echeanceTexteVersement(periode, etat)
  if (texte === null) return null
  const suivant = periodeDeIndex(indexPeriode(periode) + 1)
  const echeanceTexte = composerDateIso(suivant.annee, suivant.mois, texte.jour)
  const date = reporterAuJourOuvrable(echeanceTexte, options)
  const justifier = (fondement: string): string => (date === echeanceTexte ? fondement : `${fondement} ; ${MENTION_REPORT_VERSEMENT}`)
  return {
    date,
    complement: texte.complement,
    libelle: texte.libelle,
    fondement: justifier(texte.fondement),
    fondementAvecDsn: justifier(texte.fondementAvecDsn),
  }
}

const BASE_DSN = { obligation: 'dsn', salarieId: null, nature: 'legale', aConfirmer: false } as const

/** J67, R35 — DSN d'une période avancée par un événement (R133-14, I, al. 2) : date limite et objet du signalement. */
interface AvancementDsn {
  date: string
  objet: string
}

/** DSN seule, à sa date ou avancée par un événement (à confirmer : le point de départ du délai n'est pas écrit). */
function echeanceDsnSeule(periode: PeriodePaie, date: string, avance: AvancementDsn | null): EcheanceEmployeur {
  const dsn: EcheanceEmployeur = { ...BASE_DSN, cle: `dsn:${clePeriode(periode)}`, libelle: `DSN de ${periodeLue(periode)}`, date, fondement: FONDEMENT_DSN }
  if (avance === null) return dsn
  const fondement = `${FONDEMENT_DSN} ; avancée au ${dateIsoVersFr(avance.date)} par le signalement ${avance.objet} (CSS art. R133-14, I, al. 2 ; J67, R35)`
  return { ...dsn, date: avance.date, aConfirmer: true, fondement }
}

/**
 * DSN d'une période et, s'il y en a un, versement des cotisations : une seule échéance si les deux dates coïncident, ce
 * qui est toujours le cas depuis J28 (même jour du texte, même report) ; deux sinon (garde-fou, ou DSN avancée par un
 * événement : J67, R35, le versement gardant sa date).
 */
function echeancesPeriodeDsn(
  periode: PeriodePaie,
  etat: EtatEmployeur,
  options: OptionsJoursFeries,
  avancement: AvancementDsn | undefined,
): EcheanceEmployeur[] {
  const cle = clePeriode(periode)
  const date = dateEcheanceDsn(periode, etat, options)
  const avance = avancement !== undefined && avancement.date < date ? avancement : null
  const versement = versementCotisations(periode, etat, options)
  if (avance === null && versement?.date === date)
    return [{ ...BASE_DSN, cle: `dsn:${cle}`, libelle: `DSN de ${periodeLue(periode)}${versement.complement}`, date, fondement: versement.fondementAvecDsn }]
  const dsn = echeanceDsnSeule(periode, date, avance)
  if (versement === null) return [dsn]
  return [
    dsn,
    {
      ...BASE_DSN,
      obligation: 'versement_cotisations',
      cle: `cotisations:${cle}`,
      libelle: versement.libelle,
      date: versement.date,
      fondement: versement.fondement,
    },
  ]
}

function libelleDsnOmises(premiere: PeriodePaie, derniere: PeriodePaie, nombre: number, derniereConnue: boolean): string {
  const pluriel = nombre > 1
  const plage = pluriel ? `DSN de ${periodeLue(premiere)} à ${periodeLue(derniere)}` : `DSN de ${periodeLue(premiere)}`
  const decompte = pluriel ? `${nombre} périodes non détaillées` : '1 période non détaillée'
  if (!derniereConnue) return `${plage} à vérifier (${decompte}, dernière DSN inconnue)`
  const accord = pluriel ? 's' : ''
  return `${plage} non déclarée${accord} (${decompte})`
}

/** Périodes antérieures aux 24 détaillées : une échéance récapitulative, datée de la plus ancienne (jamais écartées en silence). */
function recapitulatifDsn(debut: number, premiereDetaillee: number, etat: EtatEmployeur, options: OptionsJoursFeries): EcheanceEmployeur[] {
  const nombre = premiereDetaillee - debut
  if (nombre <= 0) return []
  const premiere = periodeDeIndex(debut)
  const derniereConnue = etat.derniereDsn !== null
  return [
    {
      ...BASE_DSN,
      cle: 'dsn:anterieures',
      libelle: libelleDsnOmises(premiere, periodeDeIndex(premiereDetaillee - 1), nombre, derniereConnue),
      date: dateEcheanceDsn(premiere, etat, options),
      aConfirmer: !derniereConnue,
      fondement: FONDEMENT_DSN,
    },
  ]
}

function echeancesDsn(
  etat: EtatEmployeur,
  aujourdhui: string,
  reglages: ReglagesSuiviEmployeur,
  avancements: ReadonlyMap<number, AvancementDsn>,
): EcheanceEmployeur[] {
  const entrees = etat.salaries.map((s) => s.entreeLe).filter((date) => date <= aujourdhui)
  if (entrees.length === 0) return []
  const debut = etat.derniereDsn ? indexPeriode(etat.derniereDsn) + 1 : indexPeriode(periodeDeDate(premiereDate(entrees)))
  const courante = indexPeriode(periodeDeDate(aujourdhui))
  const fin = etat.radiationLe === null ? courante : Math.min(courante, indexPeriode(periodeDeDate(etat.radiationLe)))
  const premiereDetaillee = Math.max(debut, fin - PERIODES_DSN_MAX + 1)
  const options = { alsaceMoselle: reglages.alsaceMoselle }
  const echeances = recapitulatifDsn(debut, premiereDetaillee, etat, options)
  for (let index = premiereDetaillee; index <= fin; index++)
    echeances.push(...echeancesPeriodeDsn(periodeDeIndex(index), etat, options, avancements.get(index)))
  return echeances
}

// ─── Signalement des événements en DSN (J67, R35) ──────────────────────────────────────────

/** Événement à signaler en DSN : son jour, sa date limite (jours ouvrés comptés un par un), et s'il est signalé. */
interface EvenementDsn {
  cle: string
  /** « de la fin du contrat de travail »… : objet du signalement, repris par l'avancement de la DSN. */
  objet: string
  libelle: string
  le: string
  limite: string
  salarieId: string
  signale: boolean
}

const FONDEMENT_SIGNALEMENT_DSN = `CSS art. R133-14, II, al. 2 ; arrêté du 2 juillet 2013, art. 1 : ${JOURS_OUVRES_SIGNALEMENT_DSN} jours ouvrés après l'événement, comptés un par un ; point de départ à confirmer (J67, R35)`

const estRenseigne = (valeur: unknown): boolean => valeur !== undefined && valeur !== null

/** Signalement à part : employeur non subrogé, et retenue sur le salaire du mois (R133-14, II, 1°) ; non saisis : dû. */
const signalementArretDu = (a: ArretTravail): boolean => a.subrogation !== true && a.retenueSurSalaire !== false

/**
 * 🔵 Événement daté d'une période déjà déclarée (derniereDsn) : la DSN déposée le porte, plus de signalement à part ;
 * sans dernière DSN connue, tout événement reste suivi.
 */
function nonDeclare(etat: EtatEmployeur): (e: EvenementDsn) => boolean {
  if (etat.derniereDsn === null) return () => true
  const derniere = indexPeriode(etat.derniereDsn)
  return (e) => indexPeriode(periodeDeDate(e.le)) > derniere
}

/**
 * Événements à signaler. Fin du contrat : son dernier jour, veille de sortieLe (premier jour hors poste), lecture
 * prudente du point de départ (J67, R35).
 */
function evenementsDsn(etat: EtatEmployeur, options: OptionsJoursFeries): EvenementDsn[] {
  const evenement = (cle: string, objet: string, detail: string, le: string, salarieId: string, signale: boolean): EvenementDsn => ({
    cle: `signalement_dsn:${cle}`,
    objet,
    libelle: `Signalement en DSN ${objet} (${detail})`,
    le,
    limite: ajouterJoursOuvres(le, JOURS_OUVRES_SIGNALEMENT_DSN, options),
    salarieId,
    signale,
  })
  const signalees: ReadonlySet<string> = new Set((etat.finsDeContratSignalees ?? []).map((f) => f.salarieId))
  const fins = etat.salaries.flatMap((s) => {
    if (s.sortieLe === null) return []
    const finLe = ajouterJours(s.sortieLe, -1)
    const detail = `fin du contrat le ${dateIsoVersFr(finLe)}, veille de la sortie`
    return [evenement(`fin_contrat:${s.id}`, 'de la fin du contrat de travail', detail, finLe, s.id, signalees.has(s.id))]
  })
  const arrets = etat.arrets.filter(signalementArretDu).flatMap((a) => {
    const motif = LIBELLES_MOTIF_ARRET[a.motif]
    const aSaisir = estRenseigne(a.subrogation) && estRenseigne(a.retenueSurSalaire) ? '' : ' ; subrogation et retenue sur salaire à saisir'
    const debut = evenement(`debut_arret:${a.id}`, "du début de l'arrêt de travail", `${motif}, du ${dateIsoVersFr(a.du)}${aSaisir}`, a.du, a.salarieId, estRenseigne(a.debutSignaleLe))
    if (a.repriseLe === null) return [debut]
    const detailFin = `${motif}, reprise le ${dateIsoVersFr(a.repriseLe)}${aSaisir}`
    return [debut, evenement(`fin_arret:${a.id}`, "de la fin de l'arrêt de travail", detailFin, a.repriseLe, a.salarieId, estRenseigne(a.finSignaleeLe))]
  })
  return [...fins, ...arrets].filter(nonDeclare(etat))
}

function echeancesSignalementDsn(evenements: readonly EvenementDsn[]): EcheanceEmployeur[] {
  return evenements
    .filter((e) => !e.signale)
    .map((e) => ({
      obligation: 'signalement_dsn',
      cle: e.cle,
      libelle: e.libelle,
      date: e.limite,
      salarieId: e.salarieId,
      nature: 'legale',
      aConfirmer: true,
      fondement: FONDEMENT_SIGNALEMENT_DSN,
    }))
}

/**
 * R133-14, I, al. 2 : un événement survenu du 1er à la veille du 15, dont le délai finit avant le 15, avance la DSN du
 * mois précédent à la date limite de son signalement ; la plus tôt l'emporte. Clé : index de la période avancée.
 */
function avancementsDsn(evenements: readonly EvenementDsn[]): Map<number, AvancementDsn> {
  const avancements = new Map<number, AvancementDsn>()
  for (const e of evenements) {
    const { a, m, j } = decomposerDateIso(e.le)
    if (j >= JOUR_AVANCEMENT_DSN || e.limite >= composerDateIso(a, m, JOUR_AVANCEMENT_DSN)) continue
    const index = indexPeriode({ annee: a, mois: m }) - 1
    const deja = avancements.get(index)
    if (deja === undefined || e.limite < deja.date) avancements.set(index, { date: e.limite, objet: e.objet })
  }
  return avancements
}

// ─── Santé au travail ───────────────────────────────────────────────────────────────────────

function echeancesAdhesion(etat: EtatEmployeur, aujourdhui: string): EcheanceEmployeur[] {
  if (etat.adhesionSanteTravailLe !== null || nonSortis(etat.salaries, aujourdhui).length === 0) return []
  return [
    {
      obligation: 'adhesion_sante_travail',
      cle: 'adhesion_sante_travail',
      libelle: 'Adhésion à un service de santé au travail interentreprises',
      date: ajouterMois(premiereDate(etat.salaries.map((s) => s.entreeLe)), MOIS_ADHESION_SANTE_TRAVAIL),
      salarieId: null,
      nature: 'legale',
      aConfirmer: false,
      fondement: 'C. trav. art. R7214-5 et R7214-6',
    },
  ]
}

/** Prochaine visite périodique selon la CCN (2 ans) et, au plus tard, selon le Code du travail (5 ans : suivi simple, R4624-16). */
export function datesVisitePeriodique(derniereVisiteLe: string): { ccn1043: string; codeDuTravailAuPlusTard: string } {
  return { ccn1043: ajouterMois(derniereVisiteLe, MOIS_VISITE_CCN), codeDuTravailAuPlusTard: ajouterMois(derniereVisiteLe, MOIS_VISITE_CODE_MAX) }
}

/** Prochaine visite fixée, retenue seulement si aucune visite n'a eu lieu depuis (une visite passée le jour prévu la solde). */
function prochaineVisiteRetenue(suivi: SuiviMedical | undefined): string | null {
  if (!suivi?.prochaineLe) return null
  if (suivi.derniereVisiteLe !== null && suivi.prochaineLe <= suivi.derniereVisiteLe) return null
  return suivi.prochaineLe
}

type BaseEcheanceMedicale = Pick<EcheanceEmployeur, 'obligation' | 'cle' | 'salarieId' | 'nature'>

/**
 * Visite initiale, sans visite connue (décision du 30/11/2026, questions produit, F37) : suivi renforcé (examen médical
 * d'aptitude, R4624-24) ou case « travail de nuit ou moins de 18 ans » (R4624-18) : avant l'affectation, donc à la date
 * d'entrée ; suivi simple ou adapté : trois mois après l'entrée (R4624-10) ; catégorie « inconnue » : trois mois, « à
 * confirmer », comme avant.
 */
function visiteInitiale(base: BaseEcheanceMedicale, salarie: SalarieSyndicat, suivi: SuiviMedical | undefined): EcheanceEmployeur {
  const categorie = suivi?.categorie ?? 'inconnue'
  const avantAffectation = "avant l'affectation au poste, au plus tard à la date d'entrée"
  if (categorie === 'renforce')
    return {
      ...base,
      libelle: `Examen médical d'aptitude (suivi individuel renforcé) : ${avantAffectation}`,
      date: salarie.entreeLe,
      aConfirmer: false,
      fondement: 'C. trav. art. R4624-24',
    }
  if (suivi?.nuitOuMoinsDe18Ans === true)
    return {
      ...base,
      libelle: `Visite d'information et de prévention (travail de nuit ou moins de 18 ans) : ${avantAffectation}`,
      date: salarie.entreeLe,
      aConfirmer: false,
      fondement: 'C. trav. art. R4624-18',
    }
  const date = ajouterMois(salarie.entreeLe, MOIS_VISITE_INFORMATION)
  if (categorie !== 'inconnue')
    return {
      ...base,
      libelle: `Visite d'information et de prévention (suivi ${LIBELLES_CATEGORIE_SUIVI_MEDICAL[categorie]}) : au plus tard ${MOIS_VISITE_INFORMATION} mois après l'entrée`,
      date,
      aConfirmer: false,
      fondement: 'C. trav. art. R4624-10',
    }
  // Catégorie inconnue : trois mois, plafond du seul suivi simple (R4624-10) ; à confirmer, comme la date à cinq ans.
  return {
    ...base,
    libelle:
      "Visite d'information et de prévention (suivi simple : au plus tard 3 mois après l'entrée ; travailleur de nuit, de moins de 18 ans ou en suivi renforcé : avant l'affectation, saisir la visite fixée)",
    date,
    aConfirmer: true,
    fondement: 'C. trav. art. R4624-10',
  }
}

/**
 * Renouvellement « au plus tard » d'une catégorie connue (F37) : 5 ans (simple), 3 ans (adapté) ; suivi renforcé :
 * prochaine visite à 2 ans (R4624-28 : visite intermédiaire deux ans après la visite avec le médecin du travail ; si la
 * dernière visite saisie est cette visite intermédiaire, c'est le renouvellement de l'examen qui tombe à cette date), et
 * renouvellement de l'examen à 4 ans, « à confirmer » : il ne vaut que si la dernière visite est celle du médecin du
 * travail, ce que la saisie ne dit pas.
 */
function visitesPeriodiquesDeLaCategorie(
  base: BaseEcheanceMedicale,
  derniereVisiteLe: string,
  categorie: Exclude<CategorieSuiviMedical, 'inconnue'>,
): EcheanceEmployeur[] {
  const { mois, fondement } = PLAFOND_SUIVI[categorie]
  const date = ajouterMois(derniereVisiteLe, mois)
  if (categorie !== 'renforce')
    return [
      {
        ...base,
        libelle: `Renouvellement de la visite d'information et de prévention (suivi ${LIBELLES_CATEGORIE_SUIVI_MEDICAL[categorie]}) : au plus tard ${mois / 12} ans après la dernière visite`,
        date,
        aConfirmer: false,
        fondement,
      },
    ]
  return [
    {
      ...base,
      cle: `${base.cle}:intermediaire`,
      libelle: `Suivi individuel renforcé : prochaine visite au plus tard ${MOIS_VISITE_INTERMEDIAIRE / 12} ans après la dernière (visite intermédiaire après une visite avec le médecin du travail ; renouvellement de l’examen après une visite intermédiaire)`,
      date: ajouterMois(derniereVisiteLe, MOIS_VISITE_INTERMEDIAIRE),
      aConfirmer: false,
      fondement,
    },
    {
      ...base,
      libelle: `Suivi individuel renforcé : renouvellement de l’examen médical d’aptitude au plus tard ${mois / 12} ans après la visite avec le médecin du travail (si la dernière visite saisie est la sienne)`,
      date,
      aConfirmer: true,
      fondement,
    },
  ]
}

function echeancesMedicales(salarie: SalarieSyndicat, suivi: SuiviMedical | undefined, reglages: ReglagesSuiviEmployeur): EcheanceEmployeur[] {
  const base = { obligation: 'medecine_travail', cle: `medecine_travail:${salarie.id}`, salarieId: salarie.id, nature: 'legale' } as const
  const prochaine = prochaineVisiteRetenue(suivi)
  if (prochaine)
    return [{ ...base, libelle: 'Visite médicale fixée par le service de santé au travail', date: prochaine, aConfirmer: false, fondement: 'C. trav. art. R4624-16' }]
  if (!suivi?.derniereVisiteLe) return [visiteInitiale(base, salarie, suivi)]
  const { ccn1043, codeDuTravailAuPlusTard } = datesVisitePeriodique(suivi.derniereVisiteLe)
  // Option CCN : à confirmer (l'art. 13 renvoie à un R4624-18 réécrit depuis 2017) ; Code du travail : J26, par défaut.
  // La décision du 30/11/2026 (F37) ne dit rien de ce réglage : il reste inchangé, quelle que soit la catégorie.
  if (reglages.referenceMedicale === 'ccn_1043')
    return [{ ...base, libelle: 'Examen médical périodique (CCN : tous les 2 ans)', date: ccn1043, aConfirmer: true, fondement: FONDEMENT_CCN_MEDECINE }]
  const categorie = suivi.categorie ?? 'inconnue'
  if (categorie !== 'inconnue') return visitesPeriodiquesDeLaCategorie(base, suivi.derniereVisiteLe, categorie)
  // Catégorie inconnue : cinq ans, plafond du seul suivi simple (R4624-16) ; adapté trois ans (R4624-17), renforcé
  // quatre (R4624-28) : à confirmer (décision du 30/11/2026, F37).
  return [
    {
      ...base,
      libelle: 'Renouvellement de la visite (suivi simple : au plus tard 5 ans ; suivi adapté ou renforcé : saisir la prochaine visite)',
      date: codeDuTravailAuPlusTard,
      aConfirmer: true,
      fondement: 'C. trav. art. R4624-16',
    },
  ]
}

function echeancesMedecine(etat: EtatEmployeur, aujourdhui: string, reglages: ReglagesSuiviEmployeur): EcheanceEmployeur[] {
  const suivis = new Map(etat.suivisMedicaux.map((suivi) => [suivi.salarieId, suivi]))
  return nonSortis(etat.salaries, aujourdhui).flatMap((s) => echeancesMedicales(s, suivis.get(s.id), reglages))
}

/** Seuil du Code du travail pour la maladie ou l'accident non professionnel, selon le premier jour d'arrêt (J67, R36). */
const seuilNonProfessionnelCode = (du: string): number =>
  du < VIGUEUR_R4624_31_2022 ? SEUIL_NON_PROFESSIONNEL_AVANT_2022_JOURS : SEUIL_NON_PROFESSIONNEL_JOURS.code_du_travail

/**
 * Examen de reprise exigé (R4624-31 ou CCN art. 13) ; date de reprise inconnue : rien à dater. Maladie ou accident non
 * professionnel, Code du travail : 60 jours, ou 30 pour un arrêt commencé au plus tard le 31/03/2022 (J67, R36).
 */
export function visiteRepriseRequise(arret: Pick<ArretTravail, 'motif' | 'du' | 'repriseLe'>, reference: ReferenceMedicale): boolean {
  if (arret.repriseLe === null) return false
  const duree = ecartJours(arret.du, arret.repriseLe)
  if (arret.motif === 'accident_travail') return duree >= SEUIL_ACCIDENT_TRAVAIL_JOURS
  if (arret.motif === 'non_professionnel')
    return duree >= (reference === 'ccn_1043' ? SEUIL_NON_PROFESSIONNEL_JOURS.ccn_1043 : seuilNonProfessionnelCode(arret.du))
  return true
}

type ArretARepris = ArretTravail & { repriseLe: string }

/**
 * À confirmer : arrêt commencé au plus tard le 31/03/2022 (version de 2017, cas rare : J67, R36), ou reprise exigée par
 * la seule CCN (option, J26). Un arrêt commencé du 01/04/2022 au 14/06/2026 suit une rédaction lue : rien à confirmer.
 */
const repriseAConfirmer = (arret: ArretARepris): boolean =>
  arret.du < VIGUEUR_R4624_31_2022 ||
  (arret.motif === 'non_professionnel' && ecartJours(arret.du, arret.repriseLe) < seuilNonProfessionnelCode(arret.du))

/** Version de R4624-31 qui fonde la visite, selon le premier jour d'arrêt (J67, R36) ; la version actuelle reste nue. */
function fondementReprise(du: string): string {
  if (du < VIGUEUR_R4624_31_2022) return 'C. trav. art. R4624-31, version du 01/01/2017 au 31/03/2022 (décret n° 2016-1908 : 30 jours) ; J67, R36'
  if (du < VIGUEUR_R4624_31)
    return 'C. trav. art. R4624-31, rédaction des arrêts commencés du 01/04/2022 au 14/06/2026 (décret n° 2022-372, art. 6), sans dispense ; J67, R36'
  return 'C. trav. art. R4624-31'
}

/** Visites de reprise des salariés encore en poste : un salarié sorti ne reprend plus (comme les autres visites). */
function echeancesReprise(etat: EtatEmployeur, aujourdhui: string, reglages: ReglagesSuiviEmployeur): EcheanceEmployeur[] {
  const presents: ReadonlySet<string> = new Set(nonSortis(etat.salaries, aujourdhui).map((s) => s.id))
  const fondement = (a: ArretTravail): string => (reglages.referenceMedicale === 'ccn_1043' ? FONDEMENT_CCN_MEDECINE : fondementReprise(a.du))
  return etat.arrets
    .filter(
      (a): a is ArretARepris => presents.has(a.salarieId) && a.visiteRepriseLe === null && visiteRepriseRequise(a, reglages.referenceMedicale),
    )
    .map((a) => ({
      obligation: 'visite_reprise',
      cle: `visite_reprise:${a.id}`,
      libelle: `Examen de reprise du travail (${LIBELLES_MOTIF_ARRET[a.motif]})`,
      date: ajouterJours(a.repriseLe, JOURS_VISITE_REPRISE),
      salarieId: a.salarieId,
      nature: 'legale',
      aConfirmer: repriseAConfirmer(a),
      fondement: fondement(a),
    }))
}

// ─── Salarié logé (décision du 30/11/2026, questions produit, F36) ──────────────────────────

const salariesLoges = (salaries: readonly SalarieSyndicat[]): Map<string, SalarieSyndicat> =>
  new Map(salaries.filter((s) => s.logeDansLImmeuble === true).map((s) => [s.id, s]))

/**
 * Logement du salarié logé dont le contrat est rompu à l'initiative de l'employeur : aucun départ imposé avant trois mois
 * (C. trav. L7212-1 et R7212-1), sauf indemnité ; la date saisie est celle de la rupture, point de départ « à confirmer ».
 * Le délai court après la sortie du salarié ; soldé quand le logement est libéré ou l'indemnité payée.
 */
function echeancesLogement(etat: EtatEmployeur): EcheanceEmployeur[] {
  const loges = salariesLoges(etat.salaries)
  return (etat.rupturesEmployeur ?? [])
    .filter((r) => loges.has(r.salarieId) && (r.logementRegleLe ?? null) === null)
    .map((r) => {
      const date = ajouterMois(r.le, MOIS_LOGEMENT_APRES_RUPTURE)
      return {
        obligation: 'logement_salarie_loge',
        cle: `logement_salarie_loge:${r.salarieId}`,
        libelle: `Logement du salarié logé : aucun départ imposé avant le ${dateIsoVersFr(date)} (${MOIS_LOGEMENT_APRES_RUPTURE} mois après la rupture du ${dateIsoVersFr(r.le)} à l'initiative de l'employeur), sauf paiement d'une indemnité égale au prix de la location trimestrielle d'un logement équivalent et des avantages en nature`,
        date,
        salarieId: r.salarieId,
        nature: 'legale',
        aConfirmer: true,
        fondement: `C. trav. art. L7212-1 et R7212-1 ; point de départ à confirmer (${F36})`,
      }
    })
}

/**
 * Remplaçant proposé par le salarié logé pour son congé annuel : réponse de l'employeur dans les huit jours (C. trav.
 * L7213-2, L7213-6 et R7213-8), comptés de la réception de la proposition, point de départ « à confirmer ». Un salarié
 * sorti n'a plus de remplaçant à faire accepter.
 */
function echeancesRemplacant(etat: EtatEmployeur, aujourdhui: string): EcheanceEmployeur[] {
  const loges = salariesLoges(nonSortis(etat.salaries, aujourdhui))
  return (etat.propositionsRemplacant ?? [])
    .filter((p) => loges.has(p.salarieId) && (p.reponseLe ?? null) === null)
    .map((p) => {
      const date = ajouterJours(p.recueLe, JOURS_REPONSE_REMPLACANT)
      return {
        obligation: 'remplacant_conges',
        cle: `remplacant_conges:${p.id}`,
        libelle: `Remplaçant proposé par le salarié logé pour son congé annuel (proposition reçue le ${dateIsoVersFr(p.recueLe)}) : réponse de l'employeur, accord ou refus, au plus tard le ${dateIsoVersFr(date)}`,
        date,
        salarieId: p.salarieId,
        nature: 'legale',
        aConfirmer: true,
        fondement: `C. trav. art. L7213-2, L7213-6 et R7213-8 ; point de départ à confirmer (${F36})`,
      }
    })
}

// ─── DUERP ──────────────────────────────────────────────────────────────────────────────────

function revueDuerp(misAJourLe: string, effectif: number, reglages: ReglagesSuiviEmployeur): EcheanceEmployeur[] {
  const base = { obligation: 'duerp', salarieId: null } as const
  if (effectif >= SEUIL_ONZE_SALARIES)
    return [
      {
        ...base,
        cle: 'duerp:mise_a_jour',
        libelle: 'Mise à jour annuelle du DUERP',
        date: ajouterMois(misAJourLe, MOIS_MISE_A_JOUR_DUERP),
        nature: 'legale',
        aConfirmer: false,
        fondement: 'C. trav. art. R4121-2, 1°',
      },
    ]
  // J27 : rappel de gestion confirmé (12 mois par défaut, réglable, désactivable) ; jamais une échéance légale.
  if (reglages.rappelDuerpMois === null) return []
  return [
    {
      ...base,
      cle: 'duerp:revue',
      libelle: 'Revue du DUERP (rappel de gestion : pas d’échéance annuelle sous onze salariés)',
      date: ajouterMois(misAJourLe, reglages.rappelDuerpMois),
      nature: 'gestion',
      aConfirmer: false,
      fondement: 'C. trav. art. R4121-2, 2° et 3°',
    },
  ]
}

function transmissionDuerp(misAJourLe: string, transmisLe: string | null): EcheanceEmployeur[] {
  if (transmisLe !== null && transmisLe >= misAJourLe) return []
  return [
    {
      obligation: 'duerp',
      cle: 'duerp:transmission',
      libelle: 'Transmission du DUERP mis à jour au service de prévention et de santé au travail',
      date: misAJourLe,
      salarieId: null,
      nature: 'legale',
      aConfirmer: true,
      fondement: 'C. trav. art. L4121-3-1, VI',
    },
  ]
}

/**
 * J67, R37 — à chaque mise à jour, rappel de gestion « à confirmer » : dépôt sur le portail s'il est ouvert (C. trav.
 * L4121-3-1, V, B, b), sinon conservation avec les versions précédentes et avis d'accès (R4121-4) ; aucune échéance
 * datée de dépôt, la loi n'en fixant pas. Soldé par un dépôt ou une conservation constaté depuis la mise à jour.
 */
function depotDuerp(misAJourLe: string, deposeLe: string | null): EcheanceEmployeur[] {
  if (deposeLe !== null && deposeLe >= misAJourLe) return []
  return [
    {
      obligation: 'duerp',
      cle: 'duerp:depot',
      libelle: `DUERP mis à jour le ${dateIsoVersFr(misAJourLe)} : le déposer sur le portail s'il est ouvert ; sinon, le conserver avec les versions précédentes (${ANS_CONSERVATION_DUERP} ans) et afficher l'avis d'accès (rappel de gestion)`,
      date: misAJourLe,
      salarieId: null,
      nature: 'gestion',
      aConfirmer: true,
      fondement: `C. trav. art. L4121-3-1, V, B, b (au plus tard depuis le ${dateIsoVersFr(DEPOT_DUERP_AU_PLUS_TARD)} sous ${SEUIL_DEPOT_DUERP_SALARIES} salariés) et R4121-4 ; J67, R37`,
    },
  ]
}

function echeancesDuerp(etat: EtatEmployeur, aujourdhui: string, reglages: ReglagesSuiviEmployeur): EcheanceEmployeur[] {
  const presents = nonSortis(etat.salaries, aujourdhui)
  if (presents.length === 0) return []
  const { misAJourLe, transmisLe } = etat.duerp
  if (misAJourLe === null)
    return [
      {
        obligation: 'duerp',
        cle: 'duerp:etablir',
        libelle: 'DUERP à établir',
        date: premiereDate(presents.map((s) => s.entreeLe)),
        salarieId: null,
        nature: 'legale',
        aConfirmer: true,
        fondement: 'C. trav. art. R4121-1 et L4121-3-1, II',
      },
    ]
  return [
    ...revueDuerp(misAJourLe, etat.effectif, reglages),
    ...transmissionDuerp(misAJourLe, transmisLe),
    ...depotDuerp(misAJourLe, etat.duerp.deposeLe ?? null),
  ]
}

// ─── Salaire ────────────────────────────────────────────────────────────────────────────────

/** Net réglé par bulletin, par les seuls règlements en vigueur (un règlement annulé ne solde plus le salaire). */
const netRegleEnVigueur = (etat: EtatEmployeur): Map<string, number> => netRegleParBulletin(reglementsEnVigueur(etat.reglements, etat.traitements))

function echeancesSalaire(etat: EtatEmployeur): EcheanceEmployeur[] {
  const regle = netRegleEnVigueur(etat)
  return etat.bulletins
    .filter((b) => b.netAPayerCentimes > (regle.get(b.id) ?? 0))
    .map((b) => ({
      obligation: 'salaire',
      cle: `salaire:${b.id}`,
      libelle: `Paiement du salaire de ${libellePeriode(b.annee, b.mois)}`,
      date: composerDateIso(b.annee, b.mois, joursDansMois(b.annee, b.mois)),
      salarieId: b.salarieId,
      nature: 'legale',
      aConfirmer: false,
      fondement: 'CCN IDCC 1043, art. 22, 3',
    }))
}

// ─── Taxe sur les salaires ──────────────────────────────────────────────────────────────────

export const FRANCHISE_TAXE_SALAIRES_CENTIMES = 120_000
export const PLAFOND_DECOTE_TAXE_SALAIRES_CENTIMES = 204_000
const SEUIL_TRIMESTRIEL_TAXE_CENTIMES = 400_000
const SEUIL_MENSUEL_TAXE_CENTIMES = 1_000_000
const JOUR_VERSEMENT_TAXE = 15

export type PeriodiciteTaxeSalaires = 'annuelle' | 'trimestrielle' | 'mensuelle'
const MOIS_PERIODE_TAXE: Record<PeriodiciteTaxeSalaires, number> = { annuelle: 12, trimestrielle: 3, mensuelle: 1 }
const FONDEMENT_VERSEMENT_TAXE: Record<PeriodiciteTaxeSalaires, string> = {
  annuelle: 'CGI, annexe III, art. 369, 1, a et 3',
  trimestrielle: 'CGI, annexe III, art. 369, 1, b',
  mensuelle: 'CGI, annexe III, art. 369, 1, c',
}

function verifierCentimes(montantCentimes: number, objet: string): void {
  if (!Number.isInteger(montantCentimes) || montantCentimes < 0)
    throw new Error(`${objet} de ${montantCentimes} : centimes entiers positifs ou nuls attendus.`)
}

/** CGI ann. III art. 369, 1 : selon la taxe acquittée l'année précédente. */
export function periodiciteTaxeSalaires(acquitteeAnneePrecedenteCentimes: number): PeriodiciteTaxeSalaires {
  verifierCentimes(acquitteeAnneePrecedenteCentimes, "Taxe sur les salaires de l'année précédente")
  if (acquitteeAnneePrecedenteCentimes < SEUIL_TRIMESTRIEL_TAXE_CENTIMES) return 'annuelle'
  return acquitteeAnneePrecedenteCentimes <= SEUIL_MENSUEL_TAXE_CENTIMES ? 'trimestrielle' : 'mensuelle'
}

/** CGI art. 1679 et ann. III art. 369, 5 : franchise, décote (arrondie au centime, 🔵) et dispense de déclaration. */
export function taxeSalairesExigible(montantAnnuelCentimes: number): {
  exigibleCentimes: number
  decoteCentimes: number
  declarationAnnuelleRequise: boolean
} {
  verifierCentimes(montantAnnuelCentimes, 'Taxe sur les salaires annuelle')
  if (montantAnnuelCentimes <= FRANCHISE_TAXE_SALAIRES_CENTIMES) return { exigibleCentimes: 0, decoteCentimes: 0, declarationAnnuelleRequise: false }
  const decoteCentimes =
    montantAnnuelCentimes < PLAFOND_DECOTE_TAXE_SALAIRES_CENTIMES ? Math.round((3 * (PLAFOND_DECOTE_TAXE_SALAIRES_CENTIMES - montantAnnuelCentimes)) / 4) : 0
  return { exigibleCentimes: montantAnnuelCentimes - decoteCentimes, decoteCentimes, declarationAnnuelleRequise: true }
}

/** CGI art. 293 B, I et I bis, puis CIBS art. L. 233-9 dès le 01/01/2027, aux mêmes montants : 37 500 € (prestations de services). */
const PLAFOND_FRANCHISE_SERVICES_CENTIMES = 3_750_000
/** Mêmes textes : 85 000 € toutes opérations confondues. */
const PLAFOND_FRANCHISE_TOTAL_CENTIMES = 8_500_000
/** Ordonnance n° 2025-1247, art. 49, modifié par l'ordonnance n° 2026-671, art. 17 : art. 231 renvoyant au CIBS le 01/01/2027. */
const BASCULE_FRANCHISE_CIBS = composerDateIso(2027, 1, 1)

export type PalierExonerationTaxeSalaires = 'exoneration_possible' | 'plafond_non_etabli' | 'taxe_due'

export interface AvisExonerationTaxeSalaires {
  palier: PalierExonerationTaxeSalaires
  message: string
  fondement: string
  /** Toujours vrai : l'exonération n'est jamais calculée (J67, R33). */
  aConfirmer: true
}

const euros = (centimes: number): string => formatEurosCentimes(centimes / 100)

/**
 * J67, R33 — avis sur l'exonération de taxe sur les salaires (CGI art. 231, 1, al. 2), d'après les produits (classe 7)
 * de l'année civile précédente : au plus 37 500 €, exonération possible ; jusqu'à 85 000 €, plafond applicable au
 * syndicat non établi ; au-delà, taxe due (franchise et décote de l'art. 1679). Toujours « à confirmer », jamais une
 * exonération calculée. Fondement : art. 293 B jusqu'au 31/12/2026, CIBS art. L. 233-9 et L. 233-10 ensuite.
 */
export function avisExonerationTaxeSalaires(produitsCentimes: number, aujourdhui: string): AvisExonerationTaxeSalaires {
  verifierAujourdhui(aujourdhui)
  verifierCentimes(produitsCentimes, "Produits de l'année civile précédente")
  const fondement =
    aujourdhui < BASCULE_FRANCHISE_CIBS ? 'CGI art. 231, 1, al. 2 ; art. 293 B, I et I bis' : 'CGI art. 231, 1, al. 2 ; CIBS art. L. 233-9 et L. 233-10'
  const tete = `Produits (classe 7) de l'année civile ${decomposerDateIso(aujourdhui).a - 1} : ${euros(produitsCentimes)}`
  if (produitsCentimes <= PLAFOND_FRANCHISE_SERVICES_CENTIMES)
    return { palier: 'exoneration_possible', message: `${tete} : exonération possible (art. 231, 1, al. 2), à confirmer.`, fondement, aConfirmer: true }
  if (produitsCentimes <= PLAFOND_FRANCHISE_TOTAL_CENTIMES)
    return {
      palier: 'plafond_non_etabli',
      message: `${tete} : à confirmer : plafond applicable au syndicat non établi (${euros(PLAFOND_FRANCHISE_SERVICES_CENTIMES)} ou ${euros(PLAFOND_FRANCHISE_TOTAL_CENTIMES)} ; le syndicat ne vend ni biens ni services, le plus bas est le plus prudent).`,
      fondement,
      aConfirmer: true,
    }
  return {
    palier: 'taxe_due',
    message: `${tete} : la taxe est due, sous la franchise de ${euros(FRANCHISE_TAXE_SALAIRES_CENTIMES)} et la décote jusqu'à ${euros(PLAFOND_DECOTE_TAXE_SALAIRES_CENTIMES)} (art. 1679), à confirmer.`,
    fondement: `${fondement} ; CGI art. 1679`,
    aConfirmer: true,
  }
}

/** Prochaine échéance (au plus tôt aujourd'hui) du versement d'une période, et premier jour de la période versée. */
function prochaineEcheanceTaxe(periodicite: PeriodiciteTaxeSalaires, aujourdhui: string): { date: string; debutPeriode: string } {
  const longueur = MOIS_PERIODE_TAXE[periodicite]
  const { a, m } = decomposerDateIso(aujourdhui)
  const debutCourante = composerDateIso(a, Math.floor((m - 1) / longueur) * longueur + 1, 1)
  const echeanceCourante = ajouterJours(debutCourante, JOUR_VERSEMENT_TAXE - 1)
  if (aujourdhui <= echeanceCourante) return { date: echeanceCourante, debutPeriode: ajouterMois(debutCourante, -longueur) }
  return { date: ajouterMois(echeanceCourante, longueur), debutPeriode: debutCourante }
}

function libellePeriodeTaxe(periodicite: PeriodiciteTaxeSalaires, debutPeriode: string): string {
  const { a, m } = decomposerDateIso(debutPeriode)
  if (periodicite === 'annuelle') return `de ${a}`
  if (periodicite === 'trimestrielle') return `du trimestre commencé en ${libellePeriode(a, m)}`
  return `de ${libellePeriode(a, m)}`
}

/**
 * Taxe qui fixe la périodicité du prochain versement (art. 369, 1) : celle de l'année précédente, sauf du 1er au 15
 * janvier, où le versement porte sur l'année écoulée et suit la taxe acquittée deux ans plus tôt ; null : non fournie.
 */
function taxeDeReference(taxe: TaxeSalairesSuivie, aujourdhui: string): { montantCentimes: number | null; annee: number } {
  const { a } = decomposerDateIso(aujourdhui)
  if (aujourdhui > composerDateIso(a, 1, JOUR_VERSEMENT_TAXE)) return { montantCentimes: taxe.acquitteeAnneePrecedenteCentimes, annee: a - 1 }
  return { montantCentimes: taxe.acquitteeDeuxAnsAvantCentimes ?? null, annee: a - 2 }
}

function echeancesTaxeSalaires(etat: EtatEmployeur, aujourdhui: string): EcheanceEmployeur[] {
  if (etat.taxeSalaires === null) return []
  const reference = taxeDeReference(etat.taxeSalaires, aujourdhui)
  const base = { obligation: 'taxe_salaires', salarieId: null, nature: 'legale', aConfirmer: true } as const
  const annuelle = prochaineEcheanceTaxe('annuelle', aujourdhui)
  const anneeDeclaree = decomposerDateIso(annuelle.debutPeriode).a
  const declaration: EcheanceEmployeur = {
    ...base,
    cle: `taxe_salaires:declaration:${anneeDeclaree}`,
    libelle: `Taxe sur les salaires de ${anneeDeclaree} : déclaration annuelle`,
    date: annuelle.date,
    fondement: 'CGI, annexe III, art. 369, 3',
  }
  if (reference.montantCentimes === null)
    return [
      declaration,
      {
        ...base,
        cle: `taxe_salaires:versement:${anneeDeclaree}`,
        libelle: `Taxe sur les salaires de ${anneeDeclaree} : versement du solde (périodicité selon la taxe acquittée en ${reference.annee}, non fournie)`,
        date: annuelle.date,
        fondement: 'CGI, annexe III, art. 369, 1',
      },
    ]
  const periodicite = periodiciteTaxeSalaires(reference.montantCentimes)
  if (periodicite === 'annuelle')
    return [
      {
        ...declaration,
        libelle: `Taxe sur les salaires de ${anneeDeclaree} : versement et déclaration annuelle`,
        fondement: FONDEMENT_VERSEMENT_TAXE.annuelle,
      },
    ]
  const versement = prochaineEcheanceTaxe(periodicite, aujourdhui)
  return [
    declaration,
    {
      ...base,
      cle: `taxe_salaires:versement:${clePeriode(periodeDeDate(versement.debutPeriode))}`,
      libelle: `Taxe sur les salaires ${libellePeriodeTaxe(periodicite, versement.debutPeriode)} : versement`,
      date: versement.date,
      fondement: FONDEMENT_VERSEMENT_TAXE[periodicite],
    },
  ]
}

// ─── Assemblage ─────────────────────────────────────────────────────────────────────────────

function verifierRattachements(etat: EtatEmployeur): void {
  const autre = etat.salaries.find((s) => s.coproprieteId !== etat.coproprieteId)
  if (autre) throw new Error(`Salarié ${autre.id} du syndicat ${autre.coproprieteId}, employeur : syndicat ${etat.coproprieteId} (D1).`)
  const ids = new Set(etat.salaries.map((s) => s.id))
  const rattaches = [
    ...etat.suivisMedicaux,
    ...etat.arrets,
    ...etat.bulletins,
    ...(etat.finsDeContratSignalees ?? []),
    ...(etat.rupturesEmployeur ?? []),
    ...(etat.propositionsRemplacant ?? []),
  ]
  const inconnu = rattaches.find((x) => !ids.has(x.salarieId))
  if (inconnu) throw new Error(`Salarié ${inconnu.salarieId} inconnu de l'employeur (syndicat ${etat.coproprieteId}).`)
}

function verifierDates(etat: EtatEmployeur): void {
  const dates = [
    etat.radiationLe,
    etat.adhesionSanteTravailLe,
    etat.duerp.misAJourLe,
    etat.duerp.transmisLe,
    etat.duerp.deposeLe ?? null,
    ...etat.suivisMedicaux.flatMap((s) => [s.derniereVisiteLe, s.prochaineLe]),
    ...etat.arrets.flatMap((a) => [a.du, a.repriseLe, a.visiteRepriseLe, a.debutSignaleLe ?? null, a.finSignaleeLe ?? null]),
    ...(etat.finsDeContratSignalees ?? []).map((f) => f.le),
    ...(etat.rupturesEmployeur ?? []).flatMap((r) => [r.le, r.logementRegleLe ?? null]),
    ...(etat.propositionsRemplacant ?? []).flatMap((p) => [p.recueLe, p.reponseLe ?? null]),
    ...etat.reglements.map((r) => r.le),
  ]
  const invalide = dates.find((date) => date !== null && !estDateIsoValide(date))
  if (invalide !== undefined) throw new Error(`Date invalide (${invalide}) : AAAA-MM-JJ attendu.`)
  const arret = etat.arrets.find((a) => a.repriseLe !== null && a.repriseLe < a.du)
  if (arret) throw new Error(`Arrêt ${arret.id} : reprise avant le premier jour d'absence.`)
}

/** F37 — catégorie de suivi de la liste ; case « travail de nuit ou moins de 18 ans » : oui ou non. */
function verifierSuiviMedical(s: SuiviMedical): void {
  const categorie = s.categorie ?? null
  if (categorie !== null && !CATEGORIES_SUIVI_ADMISES.has(categorie))
    throw new Error(`Suivi médical du salarié ${s.salarieId} : catégorie « ${String(categorie)} » ; ${CATEGORIES_SUIVI_MEDICAL.join(', ').replace(/, ([^,]+)$/, ' ou $1')} attendu (décision du 30/11/2026, F37).`)
  const nuit = s.nuitOuMoinsDe18Ans ?? null
  if (nuit !== null && typeof nuit !== 'boolean')
    throw new Error(`Suivi médical du salarié ${s.salarieId}, case « travail de nuit ou moins de 18 ans » : oui ou non attendu (décision du 30/11/2026, F37).`)
}

/** F36 — une seule rupture à l'initiative de l'employeur par salarié ; réponse sur le remplaçant au plus tôt à la réception. */
function verifierSalarieLoge(etat: EtatEmployeur): void {
  const vus = new Set<string>()
  for (const { salarieId } of etat.rupturesEmployeur ?? []) {
    if (vus.has(salarieId)) throw new Error(`Salarié ${salarieId} : une seule rupture à l'initiative de l'employeur attendue (${F36}).`)
    vus.add(salarieId)
  }
  const avant = (etat.propositionsRemplacant ?? []).find((p) => typeof p.reponseLe === 'string' && p.reponseLe < p.recueLe)
  if (avant) throw new Error(`Proposition de remplaçant ${avant.id} : réponse antérieure à la réception de la proposition.`)
}

const estBooleenOuAbsent = (valeur: unknown): boolean => !estRenseigne(valeur) || typeof valeur === 'boolean'

/**
 * Saisies d'un arrêt (J67) : subrogation et retenue, oui ou non (R35) ; nature de la visite de reprise datée, et jamais
 * une dispense pour un arrêt commencé avant le 15/06/2026, la rédaction antérieure de R4624-31 n'en prévoyant pas (R36).
 */
function verifierArret(a: ArretTravail): void {
  if (!estBooleenOuAbsent(a.subrogation) || !estBooleenOuAbsent(a.retenueSurSalaire))
    throw new Error(`Arrêt ${a.id} : subrogation et retenue sur salaire : oui ou non attendu.`)
  const nature = a.visiteRepriseNature ?? null
  if (nature === null) return
  if (!NATURES_VISITE_ADMISES.has(nature)) throw new Error(`Arrêt ${a.id} : « ${String(nature)} » ; visite ou dispense attendue.`)
  if (a.visiteRepriseLe === null) throw new Error(`Arrêt ${a.id} : date de la visite ou de la dispense attendue.`)
  if (nature === 'dispense' && a.du < VIGUEUR_R4624_31)
    throw new Error(
      `Arrêt ${a.id} commencé le ${dateIsoVersFr(a.du)} : aucune dispense de visite de reprise avant le ${dateIsoVersFr(VIGUEUR_R4624_31)} (R4624-31 dans sa rédaction antérieure, sans dérogation ; décret n° 2026-503, art. 5 ; J67, R36).`,
    )
}

/**
 * Chaque bulletin : période, montants, cohérence et période d'emploi (controlerBulletinSalarie) ; un bulletin d'un mois
 * postérieur à la sortie n'a qu'une alerte non bloquante (décision du 20/11/2026, partie C, F43) : il est accepté.
 */
function verifierBulletins(etat: EtatEmployeur): void {
  const salaries = new Map(etat.salaries.map((s) => [s.id, s]))
  for (const b of etat.bulletins) {
    const salarie = salaries.get(b.salarieId)
    if (salarie === undefined) throw new Error(`Bulletin ${b.id} : salarié ${b.salarieId} inconnu.`)
    const anomalies = anomaliesBloquantesPaie(controlerBulletinSalarie(b, salarie))
    if (anomalies.length > 0) throw new Error(anomalies.map((a) => a.message).join(' '))
  }
}

/**
 * Règlement du syndicat employeur (D1), d'un montant strictement positif, d'un salarié connu et, pour le net, d'un
 * bulletin connu de ce salarié (un bulletin introuvable laisserait le vrai salaire « à payer », 421 soldé).
 */
function verifierReglement(r: ReglementPaie, etat: EtatEmployeur, salaries: ReadonlySet<string>, bulletins: ReadonlyMap<string, BulletinPaie>): void {
  if (r.coproprieteId !== etat.coproprieteId)
    throw new Error(`Règlement ${r.id} du syndicat ${r.coproprieteId}, employeur : syndicat ${etat.coproprieteId} (D1).`)
  if (!Number.isInteger(r.montantCentimes) || r.montantCentimes <= 0)
    throw new Error(`Règlement ${r.id} de ${r.montantCentimes} : centimes entiers strictement positifs attendus.`)
  if (r.salarieId !== null && !salaries.has(r.salarieId)) throw new Error(`Règlement ${r.id} : salarié ${r.salarieId} inconnu de l'employeur.`)
  if (r.nature !== 'salaire_net') return
  if (r.bulletinId === null) throw new Error(`Règlement ${r.id} du salaire net sans bulletin réglé.`)
  const bulletin = bulletins.get(r.bulletinId)
  if (bulletin === undefined) throw new Error(`Règlement ${r.id} : bulletin ${r.bulletinId} introuvable parmi les bulletins de l'employeur.`)
  if (bulletin.salarieId !== r.salarieId)
    throw new Error(`Règlement ${r.id} du salarié ${r.salarieId} imputé au bulletin ${bulletin.id} du salarié ${bulletin.salarieId}.`)
}

/**
 * Chaque règlement (verifierReglement), puis les règlements en vigueur : aucun bulletin réglé au-delà de son net (le
 * surplus, imputé au mauvais bulletin, laisserait un autre salaire « à payer » alors que le 421 est soldé).
 */
function verifierReglements(etat: EtatEmployeur): void {
  const salaries: ReadonlySet<string> = new Set(etat.salaries.map((s) => s.id))
  const bulletins: ReadonlyMap<string, BulletinPaie> = new Map(etat.bulletins.map((b) => [b.id, b]))
  for (const r of etat.reglements) verifierReglement(r, etat, salaries, bulletins)
  for (const [bulletinId, regle] of netRegleEnVigueur(etat)) {
    const net = bulletins.get(bulletinId)?.netAPayerCentimes ?? 0
    if (regle > net) throw new Error(`Bulletin ${bulletinId} : ${regle} centimes réglés pour un net à payer de ${net} centimes.`)
  }
}

function verifierTaxe(taxe: TaxeSalairesSuivie | null): void {
  if (taxe === null) return
  verifierCentimes(taxe.acquitteeAnneePrecedenteCentimes, "Taxe sur les salaires de l'année précédente")
  const deuxAnsAvant = taxe.acquitteeDeuxAnsAvantCentimes ?? null
  if (deuxAnsAvant !== null) verifierCentimes(deuxAnsAvant, 'Taxe sur les salaires de deux ans avant')
  const produits = taxe.produitsAnneeCivilePrecedenteCentimes ?? null
  if (produits !== null) verifierCentimes(produits, "Produits de l'année civile précédente")
}

function verifierEtat(etat: EtatEmployeur): void {
  if (!etat.coproprieteId) throw new Error('Employeur : syndicat attendu (D1).')
  // J67, R34 : effectif annuel moyen de la DSN, arrondi au centième (CSS R130-1, I).
  if (!estAuCentieme(etat.effectif) || etat.effectif < 0)
    throw new Error(`Effectif invalide (${etat.effectif}) : nombre positif ou nul, au centième près, attendu (CSS art. R130-1, I).`)
  if (etat.versementTrimestrielCotisations && etat.effectif >= SEUIL_ONZE_SALARIES)
    throw new Error('Versement trimestriel des cotisations : réservé à un effectif de moins de 11 salariés (CSS art. R243-6-1).')
  if (etat.derniereDsn && !estPeriodeValide(etat.derniereDsn.annee, etat.derniereDsn.mois))
    throw new Error(`Dernière DSN invalide (${etat.derniereDsn.mois}/${etat.derniereDsn.annee}).`)
  verifierRattachements(etat)
  verifierDates(etat)
  for (const arret of etat.arrets) verifierArret(arret)
  for (const suivi of etat.suivisMedicaux) verifierSuiviMedical(suivi)
  verifierSalarieLoge(etat)
  verifierBulletins(etat)
  verifierReglements(etat)
  verifierTaxe(etat.taxeSalaires)
}

function verifierReglages(reglages: ReglagesSuiviEmployeur): void {
  if (!REFERENCES_ADMISES.has(reglages.referenceMedicale)) throw new Error(`Référence médicale inconnue : « ${reglages.referenceMedicale} ».`)
  const { rappelDuerpMois } = reglages
  if (rappelDuerpMois !== null && (!Number.isInteger(rappelDuerpMois) || rappelDuerpMois <= 0))
    throw new Error(`Durée du rappel du DUERP (${rappelDuerpMois} mois) : entier strictement positif, ou aucun rappel, attendu.`)
}

/** Toutes les échéances de l'employeur, triées par date (puis par clé). */
export function echeancesEmployeur(
  etat: EtatEmployeur,
  aujourdhui: string,
  reglages: ReglagesSuiviEmployeur = REGLAGES_SUIVI_EMPLOYEUR_PAR_DEFAUT,
): EcheanceEmployeur[] {
  verifierAujourdhui(aujourdhui)
  verifierEtat(etat)
  verifierReglages(reglages)
  const evenements = evenementsDsn(etat, { alsaceMoselle: reglages.alsaceMoselle })
  return [
    ...echeancesDsn(etat, aujourdhui, reglages, avancementsDsn(evenements)),
    ...echeancesSignalementDsn(evenements),
    ...echeancesAdhesion(etat, aujourdhui),
    ...echeancesMedecine(etat, aujourdhui, reglages),
    ...echeancesReprise(etat, aujourdhui, reglages),
    ...echeancesLogement(etat),
    ...echeancesRemplacant(etat, aujourdhui),
    ...echeancesDuerp(etat, aujourdhui, reglages),
    ...echeancesSalaire(etat),
    ...echeancesTaxeSalaires(etat, aujourdhui),
  ].sort((x, y) => x.date.localeCompare(y.date) || x.cle.localeCompare(y.cle))
}

export type CodeAlerteEmployeur = 'effectif_proche_seuil' | 'taxe_salaires_exoneration' | 'salarie_loge_non_saisi'

/** Alerte de l'employeur, sans date : jamais bloquante. */
export interface AlerteEmployeur {
  code: CodeAlerteEmployeur
  message: string
  fondement: string
  /** Repère juridique non confirmé : l'avis d'exonération (R33) l'est toujours ; l'effectif à vérifier (R34) ne l'est pas. */
  aConfirmer: boolean
}

/** J67, R34 — effectif saisi proche d'un seuil (de 9 à 12, de 45 à 55) : décompte à vérifier. */
function alertesEffectif(effectif: number): AlerteEmployeur[] {
  const plage = PLAGES_EFFECTIF_PROCHE.find((p) => effectif >= p.de && effectif <= p.a)
  if (plage === undefined) return []
  const message = `Effectif de ${String(effectif).replace('.', ',')} : seuil de ${plage.seuil} salariés proche : vérifier le décompte, la règle des cinq ans, et pour le DUERP le décompte du Code du travail (J67, R34).`
  return [{ code: 'effectif_proche_seuil', message, fondement: plage.fondement, aConfirmer: false }]
}

/** J67, R33 — avis d'exonération, si la taxe est suivie et les produits de l'année civile précédente saisis. */
function alertesTaxeSalaires(taxe: TaxeSalairesSuivie | null, aujourdhui: string): AlerteEmployeur[] {
  const produits = taxe?.produitsAnneeCivilePrecedenteCentimes ?? null
  if (produits === null) return []
  const { message, fondement } = avisExonerationTaxeSalaires(produits, aujourdhui)
  return [{ code: 'taxe_salaires_exoneration', message, fondement, aConfirmer: true }]
}

/**
 * Décision du 30/11/2026 (questions produit, F36) — rupture ou proposition de remplaçant saisie pour un salarié dont la
 * case « logé dans l'immeuble (accessoire du contrat) » n'est pas renseignée : sans elle, aucun délai n'est suivi.
 */
function alertesSalarieLoge(etat: EtatEmployeur): AlerteEmployeur[] {
  const concernes = new Set([...(etat.rupturesEmployeur ?? []), ...(etat.propositionsRemplacant ?? [])].map((x) => x.salarieId))
  return etat.salaries
    .filter((s) => concernes.has(s.id) && (s.logeDansLImmeuble ?? null) === null)
    .map((s) => ({
      code: 'salarie_loge_non_saisi',
      message: `Salarié ${s.id} : rupture à l'initiative de l'employeur ou proposition de remplaçant saisie, mais la case « logé dans l'immeuble (accessoire du contrat) » n'est pas renseignée : ni le délai de trois mois du logement ni celui de huit jours du remplaçant ne sont suivis.`,
      fondement: `C. trav. art. L7211-2 ; ${F36}`,
      aConfirmer: false,
    }))
}

/**
 * Alertes de l'employeur : effectif proche d'un seuil (J67, R34), avis d'exonération de la taxe (R33), case « logé » non
 * saisie (décision du 30/11/2026, F36) ; leur écran reste à décider.
 */
export function alertesEmployeur(etat: EtatEmployeur, aujourdhui: string): AlerteEmployeur[] {
  verifierAujourdhui(aujourdhui)
  verifierEtat(etat)
  return [...alertesEffectif(etat.effectif), ...alertesTaxeSalaires(etat.taxeSalaires, aujourdhui), ...alertesSalarieLoge(etat)]
}

/**
 * Adaptateur vers le suivi « à faire » : famille « mandat », nature « échéance légale » (pas encore de famille
 * « personnel » dans suivi-a-faire.ts) ; un rappel de gestion est toujours « à confirmer ». mandatId : la mission qui
 * consulte le suivi (D1 : les échéances restent celles du syndicat).
 */
export function versElementsAFaire(echeances: readonly EcheanceEmployeur[], mandatId: string): ElementAFaire[] {
  return echeances.map((e) => ({
    id: `mandat:${mandatId}:employeur:${e.cle}`,
    famille: 'mandat',
    nature: 'echeance_legale',
    libelle: e.libelle,
    date: e.date,
    mandatId,
    objetId: e.salarieId,
    assigneId: null,
    aConfirmer: e.aConfirmer || e.nature === 'gestion',
  }))
}
