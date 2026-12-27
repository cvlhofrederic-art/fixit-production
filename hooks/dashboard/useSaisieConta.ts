import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ajouterFichier, creerConta, modifierConta, preparerFichier, retirerFichier, type SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { messageContas, textesContas } from '@/components/dashboard/btp/contas/textes'
import {
  dateDuJour, dateValide, lireMontant, MAX_FICHIERS_PAR_CONTA, TAILLE_MAX_FICHIER_CONTA, type CategorieConta, type ContaEcran, type FichierContaEcran, type PayeurConta,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'

export interface OptionNommee { id: string; nom: string }

export interface ChampsConta {
  date: string
  categorie: CategorieConta
  valeur: string
  payePar: PayeurConta
  nifEmpresa: boolean
  chantierId: string
  membreId: string
  fournisseur: string
  description: string
}

/** Fichier choisi, déjà réduit, qui n'est pas encore parti. `apercu` : adresse locale de l'image, null pour un PDF. */
export interface PhotoChoisie { cle: string; fichier: File; apercu: string | null }

export interface BrouillonConta {
  champs: ChampsConta
  photos: readonly PhotoChoisie[]
}

/** Où l'écran garde une saisie quittée sans l'envoyer, photos comprises. */
export interface GardeDuBrouillon {
  lire: () => BrouillonConta | undefined
  /** `enRoute` : la personne a enregistré ; la saisie attend la fin d'une photo pour partir, et ne se propose plus. */
  garder: (brouillon: BrouillonConta, enRoute?: boolean) => void
  oublier: () => void
}

const montantSaisi = (n: number) => n.toFixed(2).replace('.', ',')

export const champsDeLaConta = (conta: ContaEcran | null, dateParDefaut?: string): ChampsConta => ({
  date: conta?.date ?? dateParDefaut ?? dateDuJour(), categorie: conta?.categorie ?? 'peage', valeur: conta ? montantSaisi(conta.valeur) : '',
  payePar: conta?.payePar ?? 'societe', nifEmpresa: conta?.nifEmpresa ?? true, chantierId: conta?.chantierId ?? '', membreId: conta?.membreId ?? '',
  fournisseur: conta?.fournisseur ?? '', description: conta?.description ?? '',
})

/** Ce qui part au serveur. */
export const saisieDe = (champs: ChampsConta, membreId: string): SaisieConta => ({
  ...champs, valeur: String(lireMontant(champs.valeur)), membreId, nifEmpresa: champs.nifEmpresa ? 'true' : 'false',
})

/** Premier champ qui empêche d'envoyer. */
export function champRefuse({ date, valeur }: Pick<ChampsConta, 'date' | 'valeur'>): 'date' | 'valeur' | null {
  if (!dateValide(date)) return 'date'
  return (lireMontant(valeur) ?? 0) > 0 ? null : 'valeur'
}

/** Une valeur d'une conta existante absente de la liste (fiche désactivée, chantier terminé) y reste proposée. */
const avecLaValeur = (options: readonly OptionNommee[], id: string | null | undefined, nom: string): readonly OptionNommee[] =>
  (id && !options.some((option) => option.id === id) ? [...options, { id, nom }] : options)

/** Rang de chaque photo choisie, unique dans la page : une photo reprise d'un brouillon garde sa clé. */
const rangs = { photo: 0 }
export function photoChoisie(fichier: File): PhotoChoisie {
  rangs.photo += 1
  return { cle: `photo-${rangs.photo}`, fichier, apercu: fichier.type.startsWith('image/') ? URL.createObjectURL(fichier) : null }
}
export const libererLesApercus = (photos: readonly PhotoChoisie[]): void => { for (const { apercu } of photos) if (apercu) URL.revokeObjectURL(apercu) }

interface Options {
  isPt: boolean
  pays?: Country
  /** null : nouvelle conta. */
  conta: ContaEcran | null
  /** Gestion (Complet) : choisit l'employé qui a fait la dépense. */
  gestion: boolean
  membres: readonly OptionNommee[]
  chantiers: readonly OptionNommee[]
  /** Date proposée pour une nouvelle conta (dateParDefautConta : le mois affiché) ; sans elle, aujourd'hui. */
  dateParDefaut?: string
  onEnregistree: (conta: ContaEcran, nonEnvoyes: readonly File[]) => void
  /** Enregistrement refusé (code du serveur, date de la saisie) : l'écran relit le mois si la conta a changé ailleurs entre-temps. */
  onRefus?: (code: string, date: string) => void
  /** Justificatifs d'une conta existante changés (ajout, retrait). */
  onFichiersChanges?: (contaId: string, fichiers: FichierContaEcran[]) => void
  /** Absent : une saisie quittée est perdue, et un justificatif refusé est à choisir de nouveau. */
  garde?: GardeDuBrouillon
  creer?: typeof creerConta
}

/**
 * Saisie d'une conta, nouvelle ou existante : champs, justificatifs, envoi. Les photos sont réduites avant de partir ; sur
 * une conta existante, un justificatif s'ajoute ou se retire tout de suite, le reste attend l'enregistrement.
 */
export function useSaisieConta({
  isPt, pays, conta, gestion, membres, chantiers, dateParDefaut, onEnregistree, onRefus, onFichiersChanges, garde, creer = creerConta,
}: Options) {
  const T = textesContas(isPt, pays)
  const [saisie, setSaisie] = useState<BrouillonConta>(() => garde?.lire() ?? { champs: champsDeLaConta(conta, dateParDefaut), photos: [] })
  const [fichiers, setFichiers] = useState<FichierContaEcran[]>(conta?.fichiers ?? [])
  const [envoi, setEnvoi] = useState(false)
  const [enAttente, setEnAttente] = useState(false)
  const [enPreparation, setEnPreparation] = useState(0)
  const { champs, photos } = saisie
  const nombreFichiers = fichiers.length + photos.length

  // Ce que la saisie vaut à l'instant où une photo finit d'être réduite, ou un envoi de partir : le rendu a pu ne pas suivre.
  const actuelle = useRef(saisie)
  const deposes = useRef(fichiers)
  const occupe = useRef(false)
  const attente = useRef(false)
  const preparation = useRef<Promise<void>>(Promise.resolve())
  const enregistre = useRef(false)
  const montrer = (suivante: BrouillonConta) => {
    actuelle.current = suivante
    setSaisie(suivante)
  }
  const poser = (suivante: BrouillonConta) => {
    montrer(suivante)
    garde?.garder(suivante, attente.current)
  }
  const poserPhotos = (suivantes: readonly PhotoChoisie[]) => poser({ ...actuelle.current, photos: suivantes })
  const poserFichiers = (contaId: string, liste: FichierContaEcran[]) => {
    deposes.current = liste
    setFichiers(liste)
    onFichiersChanges?.(contaId, liste)
  }
  const occuper = (oui: boolean) => { occupe.current = oui; setEnvoi(oui) }
  const attendre = (oui: boolean) => { attente.current = oui; setEnAttente(oui) }

  // Aperçus libérés à la fermeture, sauf ceux d'un brouillon gardé, ou d'un envoi en cours : refusé, il redevient un brouillon.
  const apercus = useRef<PhotoChoisie[]>([...saisie.photos])
  const enGarde = useRef(garde)
  useEffect(() => () => {
    if (occupe.current || attente.current) return
    const gardees = new Set(enGarde.current?.lire()?.photos.map(({ cle }) => cle))
    libererLesApercus(apercus.current.filter(({ cle }) => !gardees.has(cle)))
  }, [])

  // Employé ou obra d'une conta existante absents des listes (fiche désactivée, obra terminée) : gardés en option.
  const optionsMembres = useMemo(() => avecLaValeur(membres, conta?.membreId, conta?.nomEmploye ?? ''), [conta, membres])
  const optionsChantiers = useMemo(() => avecLaValeur(chantiers, conta?.chantierId, conta?.chantierTitre ?? '—'), [conta, chantiers])

  /** Conta existante : un par un, jusqu'au premier refus. Avec un brouillon, ce qui n'est pas parti attend un nouvel essai. */
  const deposer = async (contaId: string, aEnvoyer: readonly PhotoChoisie[]) => {
    occuper(true)
    // Montrés dès maintenant : on voit ce qui part. Mais plus en brouillon : l'écran quitté puis rouvert les enverrait deux fois.
    if (garde) {
      montrer({ ...actuelle.current, photos: aEnvoyer })
      garde.oublier()
    }
    let liste = deposes.current
    let partis = 0
    for (const { fichier } of aEnvoyer) {
      const reponse = await ajouterFichier(contaId, fichier)
      if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); break }
      liste = [...liste, reponse.fichier]
      partis += 1
    }
    occuper(false)
    if (garde) poserPhotos(aEnvoyer.slice(partis))
    if (partis === 0) return
    poserFichiers(contaId, liste)
    toast.success(T.photoAjoutee)
  }

  const preparer = async (choisis: readonly File[]) => {
    if (deposes.current.length + actuelle.current.photos.length + choisis.length > MAX_FICHIERS_PAR_CONTA) { toast.error(messageContas('trop_de_fichiers', isPt)); return }
    // Une à une : six photos de 12 Mpx décodées ensemble saturent la mémoire d'un téléphone.
    const prepares: File[] = []
    for (const f of choisis) prepares.push(await preparerFichier(f))
    if (prepares.some((f) => f.size > TAILLE_MAX_FICHIER_CONTA)) { toast.error(messageContas('fichier_trop_lourd', isPt)); return }
    const nouvelles = prepares.map(photoChoisie)
    apercus.current.push(...nouvelles)
    if (!conta) { poserPhotos([...actuelle.current.photos, ...nouvelles]); return }
    // Ceux qui attendaient ici : la fiche, quittée puis rouverte, a pu les reprendre ; c'est de là-bas qu'ils repartent.
    const restants = garde ? garde.lire()?.photos ?? [] : actuelle.current.photos
    await deposer(conta.id, [...restants, ...nouvelles])
  }

  /** Un échec imprévu (lecture du fichier, envoi) se dit à l'écran au lieu de laisser le choix sans effet. */
  const choisir = (entree: FileList | null) => {
    const choisis = entree ? Array.from(entree) : []
    if (choisis.length === 0) return
    setEnPreparation((n) => n + 1)
    // Un second choix attend le premier : aucune photo n'est oubliée, ni comptée deux fois.
    preparation.current = preparation.current.then(() => preparer(choisis)).catch((err: unknown) => {
      console.warn('[btp/contas] justificatif non ajouté :', err instanceof Error ? err.message : err)
      occuper(false)
      garde?.garder(actuelle.current, attente.current)
      toast.error(messageContas('photo_illisible', isPt))
    }).finally(() => setEnPreparation((n) => n - 1))
  }

  const retirerExistant = async (fichier: FichierContaEcran) => {
    if (!conta) return
    occuper(true)
    const reponse = await retirerFichier(conta.id, fichier.id)
    occuper(false)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); return }
    poserFichiers(conta.id, deposes.current.filter((f) => f.id !== fichier.id))
    toast.success(T.photoRetiree)
  }

  // Avec un brouillon, la fiche s'ouvre sur les justificatifs refusés, prêts à repartir ; sans lui, c'est à la personne de l'ouvrir.
  const avisDesRefus = garde ? 'justificatifs_a_renvoyer' : 'justificatifs_non_envoyes'

  const envoyer = async () => {
    // Une photo en cours de réduction fait partie de la dépense : l'envoi l'attend. Il a déjà l'air parti : laissée libre, la
    // fenêtre se fermerait sur une dépense qui s'enregistre quand même, et que l'on saisirait une seconde fois.
    attendre(enPreparation > 0)
    // L'écran quitté pendant cette attente, puis rouvert, ne propose pas une seconde fois ce qui va partir.
    garde?.garder(actuelle.current, attente.current)
    await preparation.current
    attendre(false)
    if (occupe.current) return
    const { champs: aEnvoyer, photos: jointes } = actuelle.current
    const refuse = champRefuse(aEnvoyer)
    if (refuse) {
      garde?.garder(actuelle.current)
      toast.error(refuse === 'date' ? T.dateInvalide : T.valeurInvalide)
      return
    }
    const corps = saisieDe(aEnvoyer, gestion ? aEnvoyer.membreId : (conta?.membreId ?? ''))
    enregistre.current = true
    // Conta existante : ses justificatifs en attente partent avec elle, au lieu de rester oubliés dans une fiche refermée.
    if (conta && jointes.length > 0) await deposer(conta.id, jointes)
    occuper(true)
    if (!conta) garde?.oublier()
    const reponse = conta
      ? { nonEnvoyes: actuelle.current.photos.map((p) => p.fichier), ...await modifierConta(conta.id, corps) }
      : await creer(corps, jointes.map((p) => p.fichier))
    occuper(false)
    enregistre.current = false
    if (!reponse.ok) {
      garde?.garder(actuelle.current)
      toast.error(messageContas(reponse.code, isPt))
      onRefus?.(reponse.code, corps.date)
      return
    }
    if (reponse.nonEnvoyes.length > 0) toast.warning(messageContas(avisDesRefus, isPt))
    else toast.success(conta ? T.modifiee : T.enregistree)
    onEnregistree(reponse.conta, reponse.nonEnvoyes)
  }

  return {
    champs, photos, fichiers, envoi: envoi || enAttente, enPreparation: enPreparation > 0, nombreFichiers, optionsMembres, optionsChantiers,
    // Conta remboursée (décision du 06/12/2026) : montant, date, payeur et personne figés ; le reste se reclasse.
    fige: !!conta?.rembourseLe,
    // Avec un brouillon, la saisie ne change plus pendant qu'elle s'enregistre : ce qui part est ce qui est montré. Pendant
    // qu'un justificatif part, on continue d'écrire.
    changer: (partie: Partial<ChampsConta>) => {
      if (garde && enregistre.current) return
      const suivante = { ...actuelle.current, champs: { ...actuelle.current.champs, ...partie } }
      if (occupe.current) montrer(suivante)
      else poser(suivante)
    },
    choisir, retirerExistant, envoyer,
    retirerPhoto: (cle: string) => poserPhotos(actuelle.current.photos.filter((photo) => photo.cle !== cle)),
    /** Conta existante : un nouvel essai pour les justificatifs qui ne sont pas partis. */
    renvoyer: async () => { if (conta && !occupe.current) await deposer(conta.id, actuelle.current.photos) },
    /** La fin de la réduction en cours : une photo choisie n'est pas perdue parce qu'on ferme aussitôt. */
    photosPretes: () => preparation.current,
  }
}
export type SaisieDeConta = ReturnType<typeof useSaisieConta>
