import type { Concurso, StatutConcurso } from '@/lib/btp/concursos'
import type { TonStatut } from '../commun/Etiquettes'
import { ABSENT } from '../commun/formats'
import type { COULEURS } from '../commun/traces'

interface HabillageDuStatut {
  pt: string
  fr: string
  ton: TonStatut
  /** Sa couleur dans les graphiques. */
  couleur: keyof typeof COULEURS
}

/** Statuts d'un appel d'offres. De simples étiquettes : le logiciel n'envoie rien au maître d'ouvrage. */
export const STATUTS: Readonly<Record<StatutConcurso, HabillageDuStatut>> = {
  en_cours: { pt: 'Em curso', fr: 'En cours', ton: 'yel', couleur: 'y' },
  soumis: { pt: 'Submetido', fr: 'Soumis', ton: 'info', couleur: 'b' },
  gagné: { pt: 'Ganho', fr: 'Gagné', ton: 'ok', couleur: 'g' },
  perdu: { pt: 'Perdido', fr: 'Perdu', ton: 'bad', couleur: 'r' },
}

/** Un statut inconnu s'affiche tel qu'il est enregistré. */
export function statutDe({ statut }: Pick<Concurso, 'statut'>, isPt: boolean): { nom: string; ton: TonStatut } {
  const connu: HabillageDuStatut | undefined = STATUTS[statut]
  return connu ? { nom: isPt ? connu.pt : connu.fr, ton: connu.ton } : { nom: statut || ABSENT, ton: 'mute' }
}

/** Nom de l'écran, dans son titre, son fil et sa fenêtre. */
export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Concursos / Mapas de quantidades' : "Appels d'offres / Métrés")
