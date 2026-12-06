import type { ReactNode } from 'react'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import {
  indicateursDeLaVue,
  LIBELLES_INDICATEURS_MANDAT,
  type IndicateurMandat,
  type VueIndicateursMandat,
} from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { DATE_DU_JOUR_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Indicateurs du mandat affichés à côté de son statut (décision du 30/11/2026, questions produit, F30) : « Fin de mission
 * proche » (nom choisi par la décision du 02/12/2026, PR 927, point 3), « Prorogation demandée », « Notification en
 * cours ». Calculés à chaque affichage depuis l'échéance, la demande de prorogation datée et l'état de la notification de
 * l'ordonnance (statut-mandat.indicateursDeLaVue) ; jamais écrits dans le statut. Sans indicateur, rien n'est rendu.
 */

/** Teintes que la maquette donnait à ces trois états quand ils étaient écrits dans le statut. */
const TEINTES_INDICATEURS: Readonly<Record<IndicateurMandat, string>> = {
  echeance_proche: 'amber',
  prorogation_demandee: 'rust',
  notification_en_cours: 'gold',
}

export interface IndicateursMandatProps {
  /** Copropriété affichée (vue de la base ou démonstration) : échéance, demande de prorogation, notification. */
  copro: VueIndicateursMandat
  /** Jour du calcul (AAAA-MM-JJ) ; par défaut, le jour courant du mode actif. */
  aujourdhui?: string
}

/**
 * Teinte de la pastille « Échéance » de la fiche : celle du premier indicateur, sinon celle du statut. La pastille suivait
 * l'état écrit dans le statut : cette règle garde ses couleurs aux quatre mandats de démonstration. Limites : une échéance
 * dépassée sans demande de prorogation datée n'a aucun indicateur et garde la couleur du statut (vert) ; « Notification en
 * cours » colore une échéance avec laquelle elle n'a pas de rapport. Décision du 02/12/2026 (PR 927, point 4) : elles seront
 * levées dans une autre PR, par une couleur d'après la seule date (verte, orange à 90 jours ou moins, rouge une fois
 * dépassée).
 */
export function teinteEcheance(copro: VueIndicateursMandat & { pill: string }, aujourdhui: string = DATE_DU_JOUR_ISO): string {
  const [premier] = indicateursDeLaVue(copro, aujourdhui)
  return premier ? TEINTES_INDICATEURS[premier] : copro.pill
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
