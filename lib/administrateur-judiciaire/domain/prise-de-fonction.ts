import { regimeDepuisFondement, type Regime } from '@/lib/administrateur-judiciaire/domain/fondements'
import type { RoleCabinet } from '@/lib/administrateur-judiciaire/domain/roles-cabinet'

export type StatutDiligence = 'Fait' | 'En cours' | 'À faire' | 'Bloqué'

export interface DiligencePriseFonction {
  id: number
  label: string
  art: string
  role: RoleCabinet
  statut: StatutDiligence
}

/** Champs de la copropriété lus pour établir la check-list. */
export interface CoproPriseFonction {
  code: string
  fondement?: string | null
  notifOrdonnance?: string
  impayes: number
}

/**
 * Check-list de prise de fonction (8 diligences). Régime lu par fondements.regimeDepuisFondement (décision du
 * 08/12/2026, vérification de droit : un mandat ad hoc des art. 29-1 A à 29-1 C ne reçoit plus les libellés de l'art.
 * 29-1, que la seule présence de « 29-1 » dans le fondement lui donnait) ; compte séparé et immatriculation « À faire »
 * pour Villa Montaigne (code VM), « Fait » sinon. Aucune diligence n'est « Bloqué » au départ.
 *
 * Libellés de délais (champ « art »), J67, R29 (décision du 17/11/2026 ; reste « après la PR #741 », fait le
 * 01/12/2026 ; textes relus sur Légifrance le 01/12/2026), revus par la décision du 08/12/2026, vérification de droit
 * (textes et arrêts relus sur Légifrance le 08/12/2026) :
 * - 🟢 D. 1967 art. 59 (en vigueur depuis le 01/01/2020), cas des art. 46 à 48 : ordonnance notifiée « dans le mois de
 *   son prononcé » à tous les copropriétaires, qui « peuvent en référer au président du tribunal judiciaire dans les
 *   quinze jours de cette notification » : le recours est cité pour les régimes reconnus des art. 46 et 47
 *   (fondements.regimeDepuisFondement : « sj », « ap47 »). Régime non reconnu (fondement vide, administrateur ad hoc de
 *   l'art. 49, désigné par le président statuant en référé : art. 49, en vigueur depuis le 04/07/2020 ; mandat ad hoc,
 *   dont celui des art. 29-1 A à 29-1 C) : l'art. 59 ne vise que « les cas prévus aux articles 46 à 48 » ; ni son délai
 *   ni son recours ne sont cités, le libellé est neutre : « à compléter selon le fondement du mandat » (décision du
 *   08/12/2026). Sous l'art. 29-1, art. 62-5 (01/01/2020) : « dans le mois de son prononcé » ; le recours de quinze jours
 *   de l'art. 59 n'y figure pas (R29 ne vise pas ce libellé, laissé inchangé ; voie ouverte contre une ordonnance sur
 *   requête : note de la règle du moteur, delais-legaux.ts) ;
 * - 🟢 L. 1965 art. 18-2 (11/04/2024) : quinze jours et un mois « à compter de la cessation de ses fonctions » ; après
 *   mise en demeure restée infructueuse, le président du tribunal judiciaire statuant en référé ordonne la remise sous
 *   astreinte : le départ et la mise en demeure sont cités ;
 * - 🟢 L. 1965 art. 18, II (11/04/2024) : compte séparé, « nullité de plein droit de son mandat à l'expiration du délai
 *   de trois mois suivant sa désignation » ; D. 1967 art. 46 (01/01/2020) : le syndic désigné par le juge administre
 *   « dans les conditions prévues par les articles 18 à 18-2 de la loi ». Pour lui (régime « sj »), le délai de trois
 *   mois n'est plus « à confirmer » ; 🔵 la sanction le reste : la nullité vise un mandat, son effet sur une mission
 *   conférée par ordonnance n'est établi par aucun texte ni arrêt lu. Art. 29-1 : inchangé (J37) ;
 * - administrateur de l'art. 47 (décision du 08/12/2026) : 🟢 D. 1967 art. 47 (en vigueur depuis le 04/07/2020) : les
 *   références bancaires sont à se faire remettre « dans les délais fixés par l'ordonnance » ; 🔵 pas de nullité du
 *   mandat faute de compte séparé : Cass. 3e civ., 14 janv. 2016, n° 14-23.898 (publié), qui écarte cette nullité pour
 *   l'administrateur provisoire « mandaté judiciairement » (lecture : l'arrêt applique l'ancienne rédaction de l'art. 18
 *   et ne cite pas l'art. 47) ; la réserve « rendu sous l'ancienne rédaction de l'art. 18 » est affichée avec l'arrêt
 *   (formulation de la vérification de droit) ;
 * - régime non reconnu (fondement vide, art. 49, mandat ad hoc, dont celui des art. 29-1 A à 29-1 C) : compte séparé
 *   « 3 mois après la désignation (à confirmer) », sans nullité affirmée, « sans objet si la mission ne comprend pas la
 *   gestion des fonds » (🔵 lecture : un mandataire ad hoc ne gère pas les fonds du syndicat).
 * Ces libellés sont affichés par l'écran « Prise de fonction » et recopiés par modeles-etapes.modelePriseDeFonction.
 * Ce n'est pas un avis juridique.
 */
export const construireChecklistPriseFonction = (copro: CoproPriseFonction): DiligencePriseFonction[] => {
  const regime = regimeDepuisFondement(copro.fondement)
  return [
    {
      id: 1,
      label: "Notifier l'ordonnance à tous les copropriétaires",
      art: libelleNotificationOrdonnance(regime),
      role: 'Secrétariat',
      statut: copro.notifOrdonnance === 'Effectuée' ? 'Fait' : 'En cours',
    },
    {
      id: 2,
      label: "Se faire remettre archives, fonds et documents par l'ancien syndic",
      art: "art. 18-2 L. 1965 · à compter de la cessation des fonctions de l'ancien syndic : trésorerie et références bancaires sous 15 jours, archives sous 1 mois ; après mise en demeure restée infructueuse, référé sous astreinte",
      role: 'Direction',
      statut: 'En cours',
    },
    {
      id: 3,
      label: 'Ouvrir le compte bancaire séparé au nom du syndicat',
      art: libelleCompteSepare(regime),
      role: 'Comptabilité',
      statut: copro.code === 'VM' ? 'À faire' : 'Fait',
    },
    {
      id: 4,
      label: "Récupérer le carnet d'entretien et les contrats en cours",
      art: 'décret 2001-477',
      role: 'Gestion',
      statut: 'En cours',
    },
    {
      id: 5,
      label: "Établir l'état daté des impayés et des créances",
      art: 'gestion de la trésorerie reprise',
      role: 'Comptabilité',
      statut: copro.impayes > 0 ? 'En cours' : 'Fait',
    },
    {
      id: 6,
      label: "Vérifier / reprendre l'assurance RC de la copropriété",
      art: 'art. 9-1 L. 1965',
      role: 'Comptabilité',
      statut: 'À faire',
    },
    {
      id: 7,
      label: "Mettre à jour l'immatriculation au registre national",
      art: 'loi ALUR · L.711-2 CCH',
      role: 'Juridique',
      statut: copro.code === 'VM' ? 'À faire' : 'Fait',
    },
    {
      id: 8,
      label: 'Informer fournisseurs et prestataires du changement de gestionnaire',
      art: 'continuité de gestion',
      role: 'Secrétariat',
      statut: 'En cours',
    },
  ]
}

/** Diligence n° 1 (notifier l'ordonnance) : délai et recours cités selon le régime (voir l'en-tête). */
function libelleNotificationOrdonnance(regime: Regime | null): string {
  switch (regime) {
    case 'ap291':
      return 'art. 62-5 décret 1967 · 1 mois après le prononcé'
    case 'sj':
    case 'ap47':
      // J67, R29 : le recours de quinze jours de D. 1967 art. 59 n'est cité que pour les régimes reconnus des art. 46 et 47
      return 'art. 59 décret 1967 · 1 mois après le prononcé ; les copropriétaires peuvent en référer au président du tribunal judiciaire dans les 15 jours de la notification'
    default:
      // Décision du 08/12/2026, vérification de droit : l'art. 59 ne vise que les cas des art. 46 à 48
      return 'à compléter selon le fondement du mandat'
  }
}

/** Diligence n° 3 (compte bancaire séparé) : fondement et sanction cités selon le régime (voir l'en-tête). */
function libelleCompteSepare(regime: Regime | null): string {
  switch (regime) {
    case 'ap291':
      return 'art. 18 L. 1965'
    case 'sj':
      // J67, R29 : seul le syndic désigné par le juge (art. 46) est visé par le renvoi aux art. 18 à 18-2 de la loi
      return 'art. 18 II L. 1965 · compte séparé sous 3 mois après la désignation ; nullité du mandat : effet pour un syndic désigné par le juge à confirmer'
    case 'ap47':
      // Décision du 08/12/2026, vérification de droit : D. 1967 art. 47 ; Cass. 3e civ., 14 janv. 2016, n° 14-23.898,
      // formulation de la vérification (g918-delais, Q4), réserve de lecture comprise
      return "art. 47 D. 1967 · références bancaires à se faire remettre dans le délai de l'ordonnance ; pas de nullité du mandat (Cass. 3e civ., 14 janv. 2016, n° 14-23.898, rendu sous l'ancienne rédaction de l'art. 18)"
    default:
      // Décision du 08/12/2026, vérification de droit : « (à confirmer) » gardé, aucune nullité affirmée (mandat ad hoc)
      return 'art. 18 II L. 1965 · 3 mois après la désignation (à confirmer) ; sans objet si la mission ne comprend pas la gestion des fonds'
  }
}
