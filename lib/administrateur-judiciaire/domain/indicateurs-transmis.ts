import { dateFrVersIso, dateIsoVersFr, dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  indicateursDeLaVue,
  LIBELLES_INDICATEURS_MANDAT,
  type VueIndicateursMandat,
} from '@/lib/administrateur-judiciaire/domain/statut-mandat'

/**
 * Pastilles du mandat transmises aux assistants (décision du 02/12/2026, #927 · 5, réponse A du référent métier) : depuis
 * la décision du 30/11/2026 (F30), le statut d'un mandat est une des cinq valeurs Gestéam (« En gestion »…) ; « Fin de
 * mission proche », « Prorogation demandée » et « Notification en cours » sont des pastilles calculées à côté. Les
 * assistants ne recevaient que le statut : pour Les Tilleuls, ils ne savaient plus qu'une prorogation était demandée.
 *
 * Calcul unique : statut-mandat.indicateursDeLaVue, la fonction des écrans, appelée sur la vue entière (statut compris).
 * Les assistants suivent donc les mêmes règles que l'écran, celle d'un mandat « Archivé » comprise (PR 960 : aucune
 * pastille sur un mandat archivé). Libellés de l'écran (LIBELLES_INDICATEURS_MANDAT) ; la date de la demande de
 * prorogation n'est transmise qu'avec la pastille « Prorogation demandée ». Aucune donnée personnelle : des libellés et
 * une date de procédure. Fonctions pures, jour de référence AAAA-MM-JJ passé par l'appelant.
 */

/** Pastilles d'un mandat, telles que transmises dans le contexte d'un assistant. */
export interface IndicateursTransmis {
  /** Libellés des pastilles affichées à côté du statut, dans l'ordre de l'écran ; vide : aucune. */
  indicateurs: string[]
  /** Date de la demande de prorogation (AAAA-MM-JJ), présente seulement avec la pastille « Prorogation demandée ». */
  prorogationDemandeeLe?: string
}

/** Date d'une vue → ISO (Date locale de la base ou « JJ/MM/AAAA » de la démonstration) ; null si absente ou illisible. */
const dateDeLaVue = (valeur: Date | string | null | undefined): string | null =>
  typeof valeur === 'string' ? dateFrVersIso(valeur) : dateVersIso(valeur ?? null)

/** Pastilles du mandat d'une copropriété affichée au jour donné, et date de la demande de prorogation qui en fonde une. */
export function indicateursTransmis(vue: VueIndicateursMandat, aujourdhui: string): IndicateursTransmis {
  const indicateurs = indicateursDeLaVue(vue, aujourdhui)
  const demandeLe = indicateurs.includes('prorogation_demandee') ? dateDeLaVue(vue.prorogationDemandeeLe) : null
  return {
    indicateurs: indicateurs.map((indicateur) => LIBELLES_INDICATEURS_MANDAT[indicateur]),
    ...(demandeLe ? { prorogationDemandeeLe: demandeLe } : {}),
  }
}

/**
 * Pastilles d'un mandat en texte, pour une réponse : « Fin de mission proche · Prorogation demandée le 20/04/2026 ·
 * Notification en cours » ; chaîne vide sans pastille.
 */
export function textePastillesMandat(vue: VueIndicateursMandat, aujourdhui: string): string {
  const { indicateurs, prorogationDemandeeLe } = indicateursTransmis(vue, aujourdhui)
  return indicateurs
    .map((libelle) =>
      libelle === LIBELLES_INDICATEURS_MANDAT.prorogation_demandee && prorogationDemandeeLe
        ? `${libelle} le ${dateIsoVersFr(prorogationDemandeeLe)}`
        : libelle,
    )
    .join(' · ')
}
