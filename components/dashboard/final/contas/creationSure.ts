import {
  chargerMois, creerConta, heureDuServeur, joindre, modifierConta, retirerFichier, type ReponseContas, type SaisieConta,
} from '@/components/dashboard/btp/contas/api-contas'
import { CODES_CONTA_CHANGEE } from '@/hooks/dashboard/useContas'
import { lireMontant, moisDe, type ContaEcran } from '@/lib/btp/contas'
import { oublierLaSaisie, saisieGardee } from './brouillons'

/** Envoi d'une nouvelle dépense. Sa réponse perdue, elle est peut-être enregistrée. */
interface Tentative {
  /** Où sa saisie a commencé : reprise d'une fenêtre à l'autre, c'est toujours la sienne. */
  origine: object
  /** Heure du serveur à l'envoi. */
  depuis: number
  /** Dépenses affichées à ce moment-là : elles existaient déjà. */
  dejaLa: ReadonlySet<string>
  /** Ce qui est parti en dernier : l'envoi, puis ses corrections. */
  saisie: SaisieConta
  fichiers: readonly File[]
  /** Poids des justificatifs partis avec elle, d'un essai à l'autre, tant que la personne ne la connaît pas : elle garde ensuite ceux qu'elle a. */
  partis: readonly number[]
  /** La dépense retrouvée, à corriger avec la saisie : sa correction a pu se perdre aussi, et sa saisie ne suffit plus à la reconnaître. */
  id?: string
  /** La dépense, une fois vue dans la liste ou dite à l'écran : une saisie changée depuis en est une autre. */
  vue?: string
  /**
   * Enregistrée telle quelle, et la personne le sait. L'envoi reste noté : une photo encore en préparation quand on a quitté
   * l'écran revient dans une saisie de même origine, et s'y ajoute.
   */
  finie?: boolean
}

/** Envois de chaque compte qui peuvent revenir, le dernier d'abord ; hors de l'écran, que l'on peut quitter entre deux essais. */
const envois = new Map<string, readonly Tentative[]>()
const envoisDe = (compte: string): readonly Tentative[] => envois.get(compte) ?? []
/** Dernière liste de chaque mois que chaque compte a eue sous les yeux. */
const montrees = new Map<string, readonly ContaEcran[]>()
const cleDuMois = (compte: string, mois: string): string => `${compte}/${mois}`
/** Dépenses que la personne connaît, dites à l'écran ou vues dans la liste : aucune n'est la réponse d'un autre envoi. */
const connues = new Set<string>()

/** Écart admis entre deux heures du serveur : celle de ses réponses et celle de sa base. */
const ECART_D_HORLOGE = 10 * 60 * 1000

/** Pas de réponse, ou une panne du serveur ; tout autre code est un refus, et rien n'a été enregistré. */
const estPerdue = (code: string): boolean => ['reseau', 'creee_sans_reponse', 'erreur_serveur'].includes(code) || code.startsWith('http_5')

/** Le serveur enregistre un texte sans ses espaces en trop, et rien pour un texte vide. */
const texteEnregistre = (texte: string | null): string => (texte ?? '').replace(/\s+/g, ' ').trim()

const memeSaisie = (a: SaisieConta, b: SaisieConta): boolean => (Object.keys(a) as (keyof SaisieConta)[]).every((champ) => a[champ] === b[champ])

const poidsDuFichier = ({ size }: File): number => size
const poidsDuJustificatif = ({ taille }: ContaEcran['fichiers'][number]): number => taille

/** Éléments sans pareil dans l'autre liste : un fichier part tel quel, son poids suffit à le reconnaître. */
function sansPareil<T>(liste: readonly T[], poids: (element: T) => number, autres: readonly number[]): T[] {
  const restants = [...autres]
  return liste.filter((element) => {
    const rang = restants.indexOf(poids(element))
    if (rang >= 0) restants.splice(rang, 1)
    return rang < 0
  })
}

const manquants = (conta: ContaEcran, fichiers: readonly File[]): File[] => sansPareil(fichiers, poidsDuFichier, conta.fichiers.map(poidsDuJustificatif))

const memeEnvoi = (tentative: Tentative, saisie: SaisieConta, fichiers: readonly File[]): boolean =>
  memeSaisie(tentative.saisie, saisie) && tentative.fichiers.length === fichiers.length
    && sansPareil(fichiers, poidsDuFichier, tentative.fichiers.map(poidsDuFichier)).length === 0

/**
 * La saisie corrige l'envoi. Avec un même ticket, c'est la même dépense ; tous ses tickets remplacés, elle garde son montant
 * et son fournisseur ; sans ticket, l'un des deux, ou tout sauf le montant. Sinon, c'en est une autre, tapée par-dessus la
 * première, qui reste.
 */
function leCorrige({ saisie: partie, partis }: Pick<Tentative, 'saisie' | 'partis'>, saisie: SaisieConta, fichiers: readonly File[]): boolean {
  if (fichiers.some((fichier) => partis.includes(poidsDuFichier(fichier)))) return true
  const fournisseur = texteEnregistre(saisie.fournisseur)
  const memeMontant = partie.valeur === saisie.valeur
  const memeFournisseur = texteEnregistre(partie.fournisseur) === fournisseur
  if (partis.length > 0 && fichiers.length > 0) return memeMontant && memeFournisseur
  return memeMontant || (memeFournisseur && fournisseur !== '') || memeSaisie({ ...partie, valeur: saisie.valeur }, saisie)
}

/** Deux dépenses pareilles se distinguent par leur ticket : celle-ci porte celui d'un autre envoi, et aucun de celui-là. */
function estDUnAutre(compte: string, tentative: Tentative, { fichiers }: ContaEcran): boolean {
  const porteUnTicketDe = ({ partis }: Tentative) => fichiers.some((justificatif) => partis.includes(poidsDuJustificatif(justificatif)))
  return !porteUnTicketDe(tentative) && envoisDe(compte).some(porteUnTicketDe)
}

function estCelleDe(compte: string, tentative: Tentative, conta: ContaEcran): boolean {
  const { id, vue, saisie, depuis, dejaLa } = tentative
  const retrouvee = id ?? vue
  if (retrouvee !== undefined) return conta.id === retrouvee
  return conta.propre && !connues.has(conta.id) && !dejaLa.has(conta.id)
    && conta.date === saisie.date && conta.categorie === saisie.categorie && conta.payePar === saisie.payePar
    && conta.valeur === lireMontant(saisie.valeur) && (conta.chantierId ?? '') === saisie.chantierId
    // Sans personne choisie, le serveur met celle du compte.
    && (saisie.membreId === '' || conta.membreId === saisie.membreId)
    && texteEnregistre(conta.fournisseur) === texteEnregistre(saisie.fournisseur)
    && texteEnregistre(conta.description) === texteEnregistre(saisie.description)
    && Date.parse(conta.creeLe) >= depuis - ECART_D_HORLOGE
    && !estDUnAutre(compte, tentative, conta)
}

/** Cet envoi n'est plus à chercher. */
function oublierLEnvoi(compte: string, tentative: Tentative): void {
  envois.set(compte, envoisDe(compte).filter((autre) => autre !== tentative))
}

/** Cet envoi est à chercher, avant tous les autres. */
function noterLEnvoi(compte: string, tentative: Tentative): void {
  oublierLEnvoi(compte, tentative)
  envois.set(compte, [tentative, ...envoisDe(compte)])
}

/** L'envoi que cette saisie reprend : le sien, qu'elle corrige ou complète, ou un pareil dont la dépense n'est pas encore connue. */
function envoiRepris(compte: string, origine: object, saisie: SaisieConta, fichiers: readonly File[]): Tentative | undefined {
  const siens = envoisDe(compte)
  return siens.find((envoi) => envoi.origine === origine && (envoi.vue === undefined ? leCorrige(envoi, saisie, fichiers) : memeSaisie(envoi.saisie, saisie)))
    ?? siens.find((envoi) => envoi.vue === undefined && memeEnvoi(envoi, saisie, fichiers))
}

/** La personne connaît maintenant la dépense de cet envoi : aucun des justificatifs qu'elle y voit n'en sera retiré. */
function faireConnaitre(tentative: Tentative, id: string): void {
  Object.assign(tentative, { vue: id, partis: [] })
  connues.add(id)
}

const finir = (tentative: Tentative, id: string): void => {
  faireConnaitre(tentative, id)
  Object.assign(tentative, { finie: true, id: undefined, fichiers: [] })
}

/**
 * Dépenses du mois que la personne a sous les yeux. Si celle dont la réponse s'était perdue y est, sa saisie ne se propose plus ;
 * sauf quand il lui manque un justificatif ou qu'une correction s'est perdue : un nouvel essai les fait partir. Vrai la
 * première fois qu'on l'y voit : les totaux lus avant sont à relire.
 */
export function noterCellesVues(compte: string, mois: string, contas: readonly ContaEcran[]): boolean {
  montrees.set(cleDuMois(compte, mois), contas)
  let premiere = false
  for (const tentative of envoisDe(compte)) {
    const vue = contas.find((conta) => estCelleDe(compte, tentative, conta))
    if (!vue) continue
    const premiereFois = tentative.vue === undefined
    const partie = { ...tentative }
    if (premiereFois) {
      premiere = true
      faireConnaitre(tentative, vue.id)
    }
    if (partie.finie || partie.id !== undefined) continue
    const complete = manquants(vue, partie.fichiers).length === 0
    if (complete) oublierLaSaisie(compte, partie.saisie, partie.fichiers)
    const gardee = saisieGardee(compte, partie.origine)
    if (gardee && premiereFois && !memeSaisie(gardee.saisie, partie.saisie) && leCorrige(partie, gardee.saisie, gardee.fichiers)) {
      // Changée après la coupure, sans savoir la dépense enregistrée : c'est elle que la saisie corrige.
      Object.assign(tentative, { id: vue.id, saisie: gardee.saisie })
    } else if (!gardee && complete) finir(tentative, vue.id)
  }
  return premiere
}

/**
 * La dépense que le serveur a enregistrée sans qu'on l'apprenne ; null s'il ne l'a pas. La relecture se perd aussi : la
 * liste, rouverte entre-temps, l'a peut-être montrée.
 */
async function retrouver(compte: string, tentative: Tentative): Promise<ReponseContas<{ trouvee: ContaEcran | null }>> {
  const sonMois = moisDe(tentative.saisie.date)
  const mois = await chargerMois(sonMois)
  const trouvee = (mois.ok ? mois.contas : montrees.get(cleDuMois(compte, sonMois)))?.find((conta) => estCelleDe(compte, tentative, conta)) ?? null
  return mois.ok || trouvee ? { ok: true, trouvee } : mois
}

/**
 * Donne à la dépense les justificatifs de la saisie : ceux qui en ont été retirés depuis partent, les nouveaux s'ajoutent.
 * Un justificatif joint par quelqu'un d'autre entre-temps n'est pas parti d'ici : il reste.
 */
async function accorderLesJustificatifs(enregistree: ContaEcran, fichiers: readonly File[], partis: readonly number[]): ReturnType<typeof joindre> {
  let conta = enregistree
  const enTrop = sansPareil(conta.fichiers, poidsDuJustificatif, fichiers.map(poidsDuFichier))
  for (const retire of enTrop.filter((justificatif) => partis.includes(poidsDuJustificatif(justificatif)))) {
    const retrait = await retirerFichier(conta.id, retire.id)
    if (retrait.ok) conta = { ...conta, fichiers: conta.fichiers.filter(({ id }) => id !== retire.id) }
  }
  return joindre(conta, manquants(conta, fichiers))
}

/** Donne à la dépense retrouvée la saisie d'aujourd'hui. */
async function corriger(tentative: Tentative, id: string, saisie: SaisieConta): Promise<ReponseContas<{ conta: ContaEcran }>> {
  const correction = await modifierConta(id, saisie)
  // Remboursée depuis : l'écran le dit, et la dépense suivante n'attend pas celle-ci. Supprimée : elle se crée de nouveau.
  if (!correction.ok && CODES_CONTA_CHANGEE.has(correction.code)) faireConnaitre(tentative, id)
  return correction
}

type Creation = Awaited<ReturnType<typeof creerConta>>

/** Reprend la dépense que le serveur a déjà, avec la saisie d'aujourd'hui ; null s'il ne l'a pas, ou plus. */
async function reprendre(compte: string, tentative: Tentative, saisie: SaisieConta, fichiers: readonly File[]): Promise<Creation | null> {
  let trouvee: ContaEcran | null = null
  if (tentative.id === undefined) {
    const lecture = await retrouver(compte, tentative)
    if (!lecture.ok) return lecture
    if (!lecture.trouvee) return null
    trouvee = lecture.trouvee
    tentative.id = trouvee.id
  }
  const aJour = trouvee && memeSaisie(tentative.saisie, saisie) ? trouvee : null
  const partis = [...tentative.partis, ...fichiers.map(poidsDuFichier)]
  Object.assign(tentative, { saisie, fichiers, partis })
  const reponse = aJour ? { ok: true as const, conta: aJour } : await corriger(tentative, tentative.id, saisie)
  if (!reponse.ok) return reponse.code === 'introuvable' ? null : reponse
  finir(tentative, reponse.conta.id)
  return { ok: true, ...await accorderLesJustificatifs(reponse.conta, fichiers, partis) }
}

/**
 * Création d'une dépense qui n'en fait jamais deux. Quand la réponse se perd, le mois est relu avant de dire un échec, et
 * encore avant tout nouvel envoi : si elle y est, elle est reprise au lieu de repartir. `contas` : les dépenses affichées ;
 * `origine` : celle de la saisie.
 */
export const creationSure = (compte: string, contas: readonly ContaEcran[], origine: object): typeof creerConta => async (saisie, fichiers) => {
  const perdue = envoiRepris(compte, origine, saisie, fichiers)
  if (perdue) {
    const reprise = await reprendre(compte, perdue, saisie, fichiers)
    // Retrouvée, la dépense est à cette saisie : une autre, pareille, en fait une autre.
    if (reprise?.ok) perdue.origine = origine
    if (reprise) return reprise
    oublierLEnvoi(compte, perdue)
  }
  const tentative: Tentative = { origine, saisie, fichiers, partis: fichiers.map(poidsDuFichier), depuis: heureDuServeur(), dejaLa: new Set(contas.map(({ id }) => id)) }
  // Noté dès maintenant : quand on quitte l'écran pendant l'envoi, la liste montre peut-être la dépense avant sa réponse.
  noterLEnvoi(compte, tentative)
  const reponse = await creerConta(saisie, fichiers)
  if (!reponse.ok && !estPerdue(reponse.code)) {
    oublierLEnvoi(compte, tentative)
    return reponse
  }
  if (reponse.ok) {
    finir(tentative, reponse.conta.id)
    return reponse
  }
  // La même saisie, recommencée entre-temps, a pu le faire oublier.
  noterLEnvoi(compte, tentative)
  const reprise = await reprendre(compte, tentative, saisie, fichiers)
  if (reprise?.ok) return reprise
  // Créée, mais pas encore retrouvée : l'écran garde la saisie, et l'essai suivant la reprend.
  return reponse.code === 'creee_sans_reponse' ? { ok: false, code: 'reseau' } : reponse
}
