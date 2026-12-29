import type { ReactNode } from 'react'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import {
  estStatutArchive,
  etatEcheanceDeLaVue,
  indicateursDeLaVue,
  LIBELLES_INDICATEURS_MANDAT,
  type EtatEcheanceMission,
  type IndicateurMandat,
  type VueIndicateursMandat,
} from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { DATE_DU_JOUR_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Indicateurs du mandat affichés à côté de son statut (décision du 30/11/2026, questions produit, F30) : « Fin de mission
 * proche » (nom choisi par la décision du 02/12/2026, PR 927, point 3), « Prorogation demandée », « Notification en
 * cours ». Calculés à chaque affichage depuis l'échéance, la demande de prorogation datée et l'état de la notification de
 * l'ordonnance (statut-mandat.indicateursDeLaVue) ; jamais écrits dans le statut. Sans indicateur, rien n'est rendu : c'est
 * le cas d'un mandat « Archivé » (décision du 03/12/2026, #927 · c2 A).
 */

/** Teintes que la maquette donnait à ces trois états quand ils étaient écrits dans le statut. */
const TEINTES_INDICATEURS: Readonly<Record<IndicateurMandat, string>> = {
  echeance_proche: 'amber',
  prorogation_demandee: 'rust',
  notification_en_cours: 'gold',
}

/** Teintes du module pour l'échéance de la mission : verte, orange, rouge (décision du 02/12/2026, PR 927, point 4). */
const TEINTES_ECHEANCE: Readonly<Record<EtatEcheanceMission, string>> = {
  lointaine: 'sage',
  proche: 'amber',
  depassee: 'rust',
}

export interface IndicateursMandatProps {
  /** Copropriété affichée (vue de la base ou démonstration) : échéance, demande de prorogation, notification, statut. */
  copro: VueIndicateursMandat
  /** Jour du calcul (AAAA-MM-JJ) ; par défaut, le jour courant du mode actif. */
  aujourdhui?: string
}

/** Pastille sans teinte : la classe « pill » seule, fond crème, comme le fondement dans Ordonnances & missions. */
const SANS_TEINTE = ''

/**
 * Teinte de la pastille « Échéance » de la fiche, d'après la seule date de fin de mission (décision du 02/12/2026, PR 927,
 * point 4) : verte au-delà de 90 jours, orange à 90 jours ou moins (jour même compris, même règle que « Fin de mission
 * proche »), rouge une fois la date passée. Ni les indicateurs ni les autres statuts ne la changent. Mandat « Archivé » :
 * sans couleur (fond crème), quelle que soit la date (décision du 07/12/2026, réponses du référent métier, #960 · c1 B).
 * Sans date lisible (copropriété sans mandat), la couleur du statut, comme avant.
 */
export function teinteEcheance(copro: VueIndicateursMandat & { pill: string }, aujourdhui: string = DATE_DU_JOUR_ISO): string {
  const etat = etatEcheanceDeLaVue(copro, aujourdhui)
  if (estStatutArchive(copro.statut)) return SANS_TEINTE
  return etat ? TEINTES_ECHEANCE[etat] : copro.pill
}

/**
 * Teinte de la pastille du statut du mandat : celle du mandat (copro.pill). Mandat « Archivé » : sans couleur (fond
 * crème), comme son échéance, sur tous les écrans qui affichent le statut : carte du portefeuille, fiche « Détails »,
 * Ordonnances & missions, fiche 360, tableau de bord (réponses du référent métier du 14/12/2026, #999 · c1 B).
 */
export function teinteStatutMandat(copro: { statut?: string | null; pill: string }): string {
  return estStatutArchive(copro.statut) ? SANS_TEINTE : copro.pill
}

/** Une pastille par indicateur, à placer juste après la pastille du statut. */
export function IndicateursMandat({ copro, aujourdhui = DATE_DU_JOUR_ISO }: IndicateursMandatProps) {
  return (
    <>
      {indicateursDeLaVue(copro, aujourdhui).map((indicateur) => (
        <Pill kind={TEINTES_INDICATEURS[indicateur]} noDot key={indicateur}>
          {LIBELLES_INDICATEURS_MANDAT[indicateur]}
        </Pill>
      ))}
    </>
  )
}

/**
 * Statut et indicateurs côte à côte, avec retour à la ligne si la place manque : pour les emplacements qui n'alignent
 * pas eux-mêmes leurs enfants (cellule de liste, valeur d'une ligne clé / valeur).
 */
export function StatutEtIndicateurs({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        flexWrap: 'wrap',
        gap: 6,
      }}
    >
      {children}
    </span>
  )
}
