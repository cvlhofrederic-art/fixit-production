import {
  chargerMois, creerConta, heureDuServeur, joindre, modifierConta, retirerFichier, type ReponseContas, type SaisieConta,
} from '@/components/dashboard/btp/contas/api-contas'
import { CODES_CONTA_CHANGEE } from '@/hooks/dashboard/useContas'
import { lireMontant, moisDe, type ContaEcran } from '@/lib/btp/contas'
import { oublierLaSaisie } from './brouillons'

/** Envoi dont la réponse s'est perdue : la dépense est peut-être enregistrée. */
interface Tentative {
  /** Heure du serveur à l'envoi. */
  depuis: number
  /** Dépenses affichées à ce moment-là : elles existaient déjà. */
  dejaLa: ReadonlySet<string>
  /** Ce qui est parti en dernier : l'envoi, puis ses corrections. */
  saisie: SaisieConta
  fichiers: readonly File[]
  /** Poids de tous les justificatifs partis avec elle, d'un essai à l'autre. */
  partis: readonly number[]
  /** La dépense, une fois retrouvée. Sa correction a pu se perdre aussi : sa saisie ne suffit plus à la reconnaître. */
  id?: string
  /** La dépense où la personne l'a vue dans la liste : une saisie différente est maintenant une autre dépense. */
  vue?: string
  /** On la cherche, ou on la corrige : sa saisie ne se propose pas, une saisie différente est une autre dépense. */
  enCours?: boolean
}

/** Envois perdus de chaque compte, le dernier d'abord ; hors de l'écran, que l'on peut quitter entre deux essais. */
const perdus = new Map<string, readonly Tentative[]>()
const envoisPerdus = (compte: string): readonly Tentative[] => perdus.get(compte) ?? []
/** Dernière liste de chaque mois que chaque compte a eue sous les yeux. */
const montrees = new Map<string, readonly ContaEcran[]>()
const cleDuMois = (compte: string, mois: string): string => `${compte}/${mois}`
/** Dépenses déjà rendues à l'écran : aucune n'est la réponse d'un autre envoi. */
const rendues = new Set<string>()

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

function estCelleDe({ id, vue, saisie, depuis, dejaLa }: Tentative, conta: ContaEcran): boolean {
  if (id !== undefined) return conta.id === id
  if (rendues.has(conta.id)) return false
  if (vue === conta.id) return true
  return conta.propre && !dejaLa.has(conta.id)
    && conta.date === saisie.date && conta.categorie === saisie.categorie && conta.payePar === saisie.payePar
    && conta.valeur === lireMontant(saisie.valeur) && (conta.chantierId ?? '') === saisie.chantierId
    // Sans personne choisie, le serveur met celle du compte.
    && (saisie.membreId === '' || conta.membreId === saisie.membreId)
    && texteEnregistre(conta.fournisseur) === texteEnregistre(saisie.fournisseur)
    && texteEnregistre(conta.description) === texteEnregistre(saisie.description)
    && Date.parse(conta.creeLe) >= depuis - ECART_D_HORLOGE
}

/** Cet envoi n'est plus à chercher. */
function oublierLEnvoi(compte: string, tentative: Tentative): void {
  perdus.set(compte, envoisPerdus(compte).filter((autre) => autre !== tentative))
}

/** L'envoi que cette saisie reprend : le même, ou celui qu'elle corrige sans qu'on ait vu sa dépense dans la liste. */
function envoiRepris(compte: string, saisie: SaisieConta, fichiers: readonly File[]): Tentative | undefined {
  const envois = envoisPerdus(compte)
  return envois.find((envoi) => memeEnvoi(envoi, saisie, fichiers)) ?? envois.find(({ vue, enCours }) => !vue && !enCours)
}

/** La dépense de cet envoi est connue de la personne : la prochaine saisie en est une autre. */
function rendre(compte: string, tentative: Tentative, id: string): void {
  oublierLEnvoi(compte, tentative)
  rendues.add(id)
}

/**
 * Dépenses du mois que la personne a sous les yeux. Si celle dont la réponse s'était perdue y est, sa saisie ne se propose plus ;
 * sauf quand il lui manque un justificatif ou qu'une correction s'est perdue : un nouvel essai les fait partir. Vrai la
 * première fois qu'on l'y voit : les totaux lus avant sont à relire.
 */
export function noterCellesVues(compte: string, mois: string, contas: readonly ContaEcran[]): boolean {
  montrees.set(cleDuMois(compte, mois), contas)
  let premiere = false
  for (const tentative of envoisPerdus(compte)) {
    const vue = contas.find((conta) => estCelleDe(tentative, conta))
    if (!vue) continue
    premiere ||= !tentative.vue
    tentative.vue = vue.id
    if (tentative.id !== undefined || manquants(vue, tentative.fichiers).length > 0) continue
    // Écran quitté puis rouvert : sa relecture est peut-être encore en route, et doit la reconnaître.
    tentative.id = vue.id
    rendre(compte, tentative, vue.id)
    oublierLaSaisie(compte, tentative.saisie, tentative.fichiers)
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
  const trouvee = (mois.ok ? mois.contas : montrees.get(cleDuMois(compte, sonMois)))?.find((conta) => estCelleDe(tentative, conta)) ?? null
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
async function corriger(compte: string, tentative: Tentative, id: string, saisie: SaisieConta): Promise<ReponseContas<{ conta: ContaEcran }>> {
  const correction = await modifierConta(id, saisie)
  // Remboursée ou supprimée depuis : l'écran le dit, ou la crée de nouveau. La dépense suivante n'attend pas celle-ci.
  if (!correction.ok && CODES_CONTA_CHANGEE.has(correction.code)) rendre(compte, tentative, id)
  return correction
}

type Creation = Awaited<ReturnType<typeof creerConta>>

/** Reprend la dépense que le serveur a déjà, avec la saisie d'aujourd'hui ; null s'il ne l'a pas, ou plus. */
async function reprendre(compte: string, tentative: Tentative, saisie: SaisieConta, fichiers: readonly File[]): Promise<Creation | null> {
  tentative.enCours = true
  try {
    return await chercherEtCorriger(compte, tentative, saisie, fichiers)
  } finally {
    tentative.enCours = false
  }
}

async function chercherEtCorriger(compte: string, tentative: Tentative, saisie: SaisieConta, fichiers: readonly File[]): Promise<Creation | null> {
  let trouvee: ContaEcran | null = null
  if (tentative.id === undefined) {
    const lecture = await retrouver(compte, tentative)
    if (!lecture.ok) return lecture
    if (!lecture.trouvee) return null
    trouvee = lecture.trouvee
    tentative.id = trouvee.id
  }
  const aJour = trouvee && memeSaisie(tentative.saisie, saisie) ? trouvee : null
  Object.assign(tentative, { saisie, fichiers, partis: [...tentative.partis, ...fichiers.map(poidsDuFichier)] })
  const reponse = aJour ? { ok: true as const, conta: aJour } : await corriger(compte, tentative, tentative.id, saisie)
  if (!reponse.ok) return reponse.code === 'introuvable' ? null : reponse
  rendre(compte, tentative, reponse.conta.id)
  return { ok: true, ...await accorderLesJustificatifs(reponse.conta, fichiers, tentative.partis) }
}

/**
 * Création d'une dépense qui n'en fait jamais deux. Quand la réponse se perd, le mois est relu avant de dire un échec, et
 * encore avant tout nouvel envoi : si elle y est, elle est reprise au lieu de repartir. `contas` : les dépenses affichées.
 */
export const creationSure = (compte: string, contas: readonly ContaEcran[]): typeof creerConta => async (saisie, fichiers) => {
  const perdue = envoiRepris(compte, saisie, fichiers)
  if (perdue) {
    const reprise = await reprendre(compte, perdue, saisie, fichiers)
    if (reprise) return reprise
    oublierLEnvoi(compte, perdue)
  }
  const tentative: Tentative = { saisie, fichiers, partis: fichiers.map(poidsDuFichier), depuis: heureDuServeur(), dejaLa: new Set(contas.map(({ id }) => id)) }
  const reponse = await creerConta(saisie, fichiers)
  if (reponse.ok) {
    rendues.add(reponse.conta.id)
    return reponse
  }
  if (!estPerdue(reponse.code)) return reponse
  perdus.set(compte, [tentative, ...envoisPerdus(compte)])
  const reprise = await reprendre(compte, tentative, saisie, fichiers)
  if (reprise?.ok) return reprise
  // Créée, mais pas encore retrouvée : l'écran garde la saisie, et l'essai suivant la reprend.
  return reponse.code === 'creee_sans_reponse' ? { ok: false, code: 'reseau' } : reponse
}
