import type { RetenueDatee, StatutRetenue } from '@/lib/btp/retenues'
import type { TonStatut } from '../commun/Etiquettes'
import { COULEURS } from '../commun/traces'

/** Une retenue de l'écran : `chantier` est le nom actuel de son chantier, ou celui noté à la saisie s'il n'est pas connu. */
export interface LigneRetenue extends RetenueDatee {
  /** « CH-001 », si ce compte voit tous les chantiers. */
  numero?: string
}

/** Ce qui distingue deux chantiers aux mêmes travaux : leur numéro ou, sans lui, le lieu qui suit les travaux dans leur nom. */
export const repereDe = ({ chantier, numero }: LigneRetenue): string => numero ?? chantier.split(' · ').slice(1).join(' · ')

interface NomDuStatut {
  pt: string
  fr: string
  /** Étiquette du tableau. */
  ton: TonStatut
  /** Pastille de l'indicateur. */
  pastille: string
  /** Part de l'anneau. */
  couleur: string
}

/** Les trois états d'une retenue, dans l'ordre des graphiques. */
export const STATUTS: Readonly<Record<StatutRetenue, NomDuStatut>> = {
  mainlevée_demandée: { pt: 'Libertação pedida', fr: 'Libération demandée', ton: 'warn', pastille: 'b', couleur: COULEURS.b },
  active: { pt: 'Em curso', fr: 'En cours', ton: 'yel', pastille: 'n', couleur: COULEURS.y },
  libérée: { pt: 'Libertada', fr: 'Libérée', ton: 'ok', pastille: 'g', couleur: COULEURS.g },
}
