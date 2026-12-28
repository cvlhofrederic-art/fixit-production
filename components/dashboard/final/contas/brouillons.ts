import type { SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { champsDeLaConta, libererLesApercus, photoChoisie, saisieDe, type BrouillonConta, type ChampsConta, type GardeDuBrouillon } from '@/hooks/dashboard/useSaisieConta'
import type { ContaEcran } from '@/lib/btp/contas'
import { leCorrige, memeSaisie, poidsDuFichier, type SaisiePesee } from './memeDepense'

/** Fenêtre où l'on saisit. */
export interface FenetreDeSaisie {
  /** La même pour toutes celles qui ont repris une saisie, de l'une à l'autre. */
  readonly origine: object
  /** Elle a repris en s'ouvrant la saisie qui attendait, s'il y en avait une : celles qui reviennent ensuite attendent la suivante. */
  ouverte?: boolean
}

interface Gardee {
  brouillon: BrouillonConta
  /** Fenêtre qui l'écrit ; la suivante la reprend. */
  fenetre: FenetreDeSaisie
  origine: object
  /** Enregistrée, elle attend une photo pour partir : elle ne se propose plus, mais c'est encore la saisie de sa dépense. */
  enRoute: boolean
}

/**
 * Saisies quittées sans être envoyées, photos comprises, tant que la page reste ouverte. Hors de l'écran, qu'un clic dans
 * le menu démonte avec tout ce qu'il contient. Une par dépense et une pour la nouvelle ; plusieurs quand un envoi quitté est
 * refusé alors qu'une autre saisie a commencé : chacune attend son tour, aucune n'efface l'autre.
 */
const gardees = new Map<string, readonly Gardee[]>()

/** Une fiche partagée entre deux comptes du même appareil : chacun garde sa saisie. */
const cleDe = (compte: string, conta: ContaEcran | null): string => `${compte}/${conta?.id ?? 'nouvelle'}`

const aProposer = (toutes: readonly Gardee[]): Gardee | undefined => toutes.find(({ enRoute }) => !enRoute)

export const nouvelleFenetre = (compte: string, conta: ContaEcran | null): FenetreDeSaisie =>
  ({ origine: aProposer(gardees.get(cleDe(compte, conta)) ?? [])?.origine ?? {} })

const peser = ({ champs, photos }: BrouillonConta): SaisiePesee => ({ saisie: saisieDe(champs, champs.membreId), partis: photos.map(({ fichier }) => poidsDuFichier(fichier)) })

/** Ce que la dernière fenêtre à tenir une saisie en a fait, par origine ; sans ses photos, trop lourdes pour rester après l'envoi. */
const dernieres = new WeakMap<object, SaisiePesee & { fenetre: FenetreDeSaisie; champs: ChampsConta }>()
const noterLaDerniere = (fenetre: FenetreDeSaisie, brouillon: BrouillonConta): void => {
  dernieres.set(fenetre.origine, { ...peser(brouillon), champs: brouillon.champs, fenetre })
}

/** Une photo prête une fois sa saisie reprise dans une autre fenêtre revient avec les champs de celle-ci, si c'est la même dépense. */
function aJour({ brouillon, fenetre, origine }: Gardee): BrouillonConta {
  const derniere = dernieres.get(origine)
  const reprise = derniere !== undefined && derniere.fenetre !== fenetre && leCorrige(peser(brouillon), derniere)
  return reprise ? { ...brouillon, champs: derniere.champs } : brouillon
}

/**
 * D'une nouvelle dépense, tout se garde dès qu'un champ a bougé ou qu'une photo est choisie. D'une dépense enregistrée,
 * seulement les justificatifs qui ne sont pas partis : ses champs se relisent.
 */
export function gardeDuBrouillon(compte: string, conta: ContaEcran | null, dateParDefaut: string, fenetre: FenetreDeSaisie): GardeDuBrouillon {
  const cle = cleDe(compte, conta)
  const vierge = champsDeLaConta(conta, dateParDefaut)
  const toutes = () => gardees.get(cle) ?? []
  const desAutres = () => toutes().filter((gardee) => gardee.fenetre !== fenetre)
  return {
    lire: () => {
      const gardee = toutes().find((une) => une.fenetre === fenetre) ?? (fenetre.ouverte ? undefined : aProposer(toutes()))
      fenetre.ouverte = true
      if (!gardee) return undefined
      Object.assign(gardee, { brouillon: aJour(gardee), fenetre })
      noterLaDerniere(fenetre, gardee.brouillon)
      return conta ? { champs: vierge, photos: gardee.brouillon.photos } : gardee.brouillon
    },
    garder: (brouillon, enRoute = false) => {
      const intact = brouillon.photos.length === 0 && (conta !== null || memeSaisie(brouillon.champs, vierge))
      gardees.set(cle, intact ? desAutres() : [{ brouillon, fenetre, origine: fenetre.origine, enRoute }, ...desAutres()])
      if ((dernieres.get(fenetre.origine)?.fenetre ?? fenetre) === fenetre) noterLaDerniere(fenetre, brouillon)
    },
    oublier: () => { gardees.set(cle, desAutres()) },
  }
}

/** Justificatifs refusés après la création de leur dépense : ils attendent dans sa fiche, à renvoyer. */
export function garderLesJustificatifs(compte: string, conta: ContaEcran, fichiers: readonly File[]): void {
  gardeDuBrouillon(compte, conta, conta.date, nouvelleFenetre(compte, conta)).garder({ champs: champsDeLaConta(conta), photos: fichiers.map(photoChoisie) })
}

/** Nouvelle dépense qui n'est pas encore partie ; elle a commencé là. La photo qu'elle attend est déjà un ticket : aucun autre ne pèse comme elle. */
export function saisieGardee(compte: string, origine: object): SaisiePesee | undefined {
  const gardee = gardees.get(cleDe(compte, null))?.find((une) => une.origine === origine)
  if (!gardee) return undefined
  const { saisie, partis } = peser(aJour(gardee))
  return { saisie, partis: gardee.enRoute ? [...partis, -1] : partis }
}

/** Une nouvelle dépense qu'on sait maintenant enregistrée : la saisie qui l'a créée, si rien n'y a changé, ne se propose plus. */
export function oublierLaSaisie(compte: string, saisie: SaisieConta, fichiers: readonly File[]): void {
  const cle = cleDe(compte, null)
  const estPartie = (gardee: Gardee) => {
    const { photos } = gardee.brouillon
    return !gardee.enRoute && memeSaisie(peser(aJour(gardee)).saisie, saisie) && photos.length === fichiers.length && photos.every(({ fichier }, i) => fichier === fichiers[i])
  }
  const toutes = gardees.get(cle) ?? []
  for (const { brouillon } of toutes.filter(estPartie)) libererLesApercus(brouillon.photos)
  gardees.set(cle, toutes.filter((gardee) => !estPartie(gardee)))
}
