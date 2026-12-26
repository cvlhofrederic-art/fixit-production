import type { EtapeSituation, SituationTravaux } from '@/lib/btp/situations'
import type { TonStatut } from '../commun/Etiquettes'
import { ABSENT, INSECABLE } from '../commun/formats'

interface Etape {
  pt: string
  fr: string
  ton: TonStatut
  /** Couleur de son point quand la situation y est ; « payée » est la dernière, son point est coché. */
  classe: string
}

/** Étapes d'une situation, au féminin en français. De simples étiquettes : le logiciel n'envoie rien au client. */
export const ETAPES: Readonly<Record<EtapeSituation, Etape>> = {
  brouillon: { pt: 'Rascunho', fr: 'Brouillon', ton: 'mute', classe: 's-rascunho' },
  envoyée: { pt: 'Enviado', fr: 'Envoyée', ton: 'info', classe: 's-enviado' },
  validée: { pt: 'Validado', fr: 'Validée', ton: 'yel', classe: 's-validado' },
  payée: { pt: 'Pago', fr: 'Payée', ton: 'ok', classe: '' },
}

/** Une étape inconnue s'affiche telle qu'elle est enregistrée. */
export function etapeDe({ statut }: Pick<SituationTravaux, 'statut'>, isPt: boolean): { nom: string; ton: TonStatut } {
  const etape: Etape | undefined = ETAPES[statut]
  return etape ? { nom: isPt ? etape.pt : etape.fr, ton: etape.ton } : { nom: statut || ABSENT, ton: 'mute' }
}

/** « n° 3 », « n.º 3 » ; un tiret si une ancienne fiche n'a pas de numéro. */
export const numeroDe = (numero: number, isPt: boolean): string => `${isPt ? 'n.º' : 'n°'}${INSECABLE}${numero || ABSENT}`
