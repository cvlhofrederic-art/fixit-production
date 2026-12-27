import type { SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { champsDeLaConta, libererLesApercus, photoChoisie, saisieDe, type BrouillonConta, type ChampsConta, type GardeDuBrouillon } from '@/hooks/dashboard/useSaisieConta'
import type { ContaEcran } from '@/lib/btp/contas'

interface Gardee {
  brouillon: BrouillonConta
  /** Fenêtre qui l'écrit ; la suivante la reprend. */
  fenetre: object
}

/**
 * Saisies quittées sans être envoyées, photos comprises, tant que la page reste ouverte. Hors de l'écran, qu'un clic dans
 * le menu démonte avec tout ce qu'il contient. Une par dépense et une pour la nouvelle ; plusieurs quand un envoi quitté est
 * refusé alors qu'une autre saisie a commencé : chacune attend son tour, aucune n'efface l'autre.
 */
const gardees = new Map<string, readonly Gardee[]>()

/** Une fiche partagée entre deux comptes du même appareil : chacun garde sa saisie. */
const cleDe = (compte: string, conta: ContaEcran | null): string => `${compte}/${conta?.id ?? 'nouvelle'}`

const identiques = <T extends ChampsConta | SaisieConta>(a: T, b: T): boolean => (Object.keys(a) as (keyof T)[]).every((champ) => a[champ] === b[champ])

/**
 * D'une nouvelle dépense, tout se garde dès qu'un champ a bougé ou qu'une photo est choisie. D'une dépense enregistrée,
 * seulement les justificatifs qui ne sont pas partis : ses champs se relisent.
 */
export function gardeDuBrouillon(compte: string, conta: ContaEcran | null, dateParDefaut: string, fenetre: object): GardeDuBrouillon {
  const cle = cleDe(compte, conta)
  const vierge = champsDeLaConta(conta, dateParDefaut)
  const toutes = () => gardees.get(cle) ?? []
  const desAutres = () => toutes().filter((gardee) => gardee.fenetre !== fenetre)
  return {
    lire: () => {
      const gardee = toutes().find((une) => une.fenetre === fenetre) ?? toutes()[0]
      if (!gardee) return undefined
      gardee.fenetre = fenetre
      return conta ? { champs: vierge, photos: gardee.brouillon.photos } : gardee.brouillon
    },
    garder: (brouillon) => {
      const intact = brouillon.photos.length === 0 && (conta !== null || identiques(brouillon.champs, vierge))
      gardees.set(cle, intact ? desAutres() : [{ brouillon, fenetre }, ...desAutres()])
    },
    oublier: () => { gardees.set(cle, desAutres()) },
  }
}

/** Justificatifs refusés après la création de leur dépense : ils attendent dans sa fiche, à renvoyer. */
export function garderLesJustificatifs(compte: string, conta: ContaEcran, fichiers: readonly File[]): void {
  gardeDuBrouillon(compte, conta, conta.date, {}).garder({ champs: champsDeLaConta(conta), photos: fichiers.map(photoChoisie) })
}

/** Une nouvelle dépense qu'on sait maintenant enregistrée : la saisie qui l'a créée, si rien n'y a changé, ne se propose plus. */
export function oublierLaSaisie(compte: string, saisie: SaisieConta, fichiers: readonly File[]): void {
  const cle = cleDe(compte, null)
  const estPartie = ({ brouillon: { champs, photos } }: Gardee) =>
    identiques(saisieDe(champs, champs.membreId), saisie) && photos.length === fichiers.length && photos.every(({ fichier }, i) => fichier === fichiers[i])
  const toutes = gardees.get(cle) ?? []
  for (const { brouillon } of toutes.filter(estPartie)) libererLesApercus(brouillon.photos)
  gardees.set(cle, toutes.filter((gardee) => !estPartie(gardee)))
}
