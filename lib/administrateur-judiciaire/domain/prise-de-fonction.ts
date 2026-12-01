import { regimeDepuisFondement } from '@/lib/administrateur-judiciaire/domain/fondements'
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
 * Check-list de prise de fonction (8 diligences). Régime art. 29-1 si le fondement contient « 29-1 » ;
 * compte séparé et immatriculation « À faire » pour Villa Montaigne (code VM), « Fait » sinon.
 * Aucune diligence n'est « Bloqué » au départ.
 *
 * Libellés de délais (champ « art »), J67, R29 (décision du 17/11/2026 ; reste « après la PR #741 », fait le
 * 01/12/2026 ; textes relus sur Légifrance le 01/12/2026) :
 * - 🟢 D. 1967 art. 59 (en vigueur depuis le 01/01/2020), cas des art. 46 à 48 : ordonnance notifiée « dans le mois de
 *   son prononcé » à tous les copropriétaires, qui « peuvent en référer au président du tribunal judiciaire dans les
 *   quinze jours de cette notification » : le recours est cité pour les régimes reconnus des art. 46 et 47
 *   (fondements.regimeDepuisFondement : « sj », « ap47 »). Régime non reconnu (fondement vide, administrateur ad hoc de
 *   l'art. 49, désigné par le président statuant en référé : art. 49, en vigueur depuis le 04/07/2020 ; mandat ad hoc) :
 *   l'art. 59 ne vise que « les cas prévus aux articles 46 à 48 » ; le libellé d'avant est gardé, sans le recours
 *   (relecture du 02/12/2026). Sous l'art. 29-1, art. 62-5 (01/01/2020) : « dans le mois de son prononcé » ; le recours
 *   de quinze jours de l'art. 59 n'y figure pas (R29 ne vise pas ce libellé, laissé inchangé ; voie ouverte contre une
 *   ordonnance sur requête : note de la règle du moteur, delais-legaux.ts) ;
 * - 🟢 L. 1965 art. 18-2 (11/04/2024) : quinze jours et un mois « à compter de la cessation de ses fonctions » ; après
 *   mise en demeure restée infructueuse, le président du tribunal judiciaire statuant en référé ordonne la remise sous
 *   astreinte : le départ et la mise en demeure sont cités ;
 * - 🟢 L. 1965 art. 18, II (11/04/2024) : compte séparé, « nullité de plein droit de son mandat à l'expiration du délai
 *   de trois mois suivant sa désignation » ; D. 1967 art. 46 (01/01/2020) : le syndic désigné par le juge administre
 *   « dans les conditions prévues par les articles 18 à 18-2 de la loi ». Pour lui (régime « sj »), le délai de trois
 *   mois n'est plus « à confirmer » ; 🔵 la sanction le reste : la nullité vise un mandat, son effet sur une mission
 *   conférée par ordonnance n'est établi par aucun texte ni arrêt lu. Administrateur de l'art. 47 (que le texte ne vise
 *   pas) et régime non reconnu : « à confirmer » gardé sur le tout ; art. 29-1 : inchangé (J37).
 * Ces libellés sont affichés par l'écran « Prise de fonction » et recopiés par modeles-etapes.modelePriseDeFonction.
 */
export const construireChecklistPriseFonction = (copro: CoproPriseFonction): DiligencePriseFonction[] => {
  const ap291 = (copro.fondement || '').includes('29-1')
  const regime = regimeDepuisFondement(copro.fondement)
  // J67, R29 : seul le syndic désigné par le juge (art. 46) est visé par le renvoi aux art. 18 à 18-2 de la loi
  const syndicJudiciaire = regime === 'sj'
  // J67, R29 : le recours de quinze jours de D. 1967 art. 59 n'est cité que pour les régimes reconnus des art. 46 et 47
  const recoursArt59 = regime === 'sj' || regime === 'ap47'
  return [
    {
      id: 1,
      label: "Notifier l'ordonnance à tous les copropriétaires",
      art: ap291
        ? 'art. 62-5 décret 1967 · 1 mois après le prononcé'
        : recoursArt59
          ? 'art. 59 décret 1967 · 1 mois après le prononcé ; les copropriétaires peuvent en référer au président du tribunal judiciaire dans les 15 jours de la notification'
          : 'art. 59 décret 1967 · 1 mois après le prononcé',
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
      art: ap291
        ? 'art. 18 L. 1965'
        : syndicJudiciaire
          ? 'art. 18 II L. 1965 · compte séparé sous 3 mois après la désignation ; nullité du mandat : effet pour un syndic désigné par le juge à confirmer'
          : 'art. 18 II L. 1965 · 3 mois après la désignation, sous peine de nullité du mandat (à confirmer)',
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
