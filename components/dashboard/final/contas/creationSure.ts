import { chargerMois, creerConta, joindre, modifierConta, retirerFichier, type ReponseContas, type SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { lireMontant, moisDe, type ContaEcran } from '@/lib/btp/contas'

/** Envoi dont la réponse s'est perdue : la dépense est peut-être enregistrée. */
interface Tentative {
  saisie: SaisieConta
  /** Heure du premier envoi. */
  depuis: number
  /** Dépenses affichées à ce moment-là : elles existaient déjà. */
  dejaLa: ReadonlySet<string>
}

/** Un envoi perdu par compte ; hors de l'écran, que l'on peut quitter entre deux essais. */
const perdues = new Map<string, Tentative>()
/** Dépenses déjà rendues à l'écran : aucune n'est la réponse d'un autre envoi. */
const rendues = new Set<string>()

/** Écart admis entre l'horloge de l'appareil et celle du serveur. */
const ECART_D_HORLOGE = 10 * 60 * 1000

/** Pas de réponse, ou une panne du serveur ; tout autre code est un refus, et rien n'a été enregistré. */
const estPerdue = (code: string): boolean => code === 'reseau' || code === 'erreur_serveur' || code.startsWith('http_5')

/** Le serveur enregistre un texte sans ses espaces en trop, et rien pour un texte vide. */
const texteEnregistre = (texte: string | null): string => (texte ?? '').replace(/\s+/g, ' ').trim()

const memeSaisie = (a: SaisieConta, b: SaisieConta): boolean => (Object.keys(a) as (keyof SaisieConta)[]).every((champ) => a[champ] === b[champ])

function estCelleDe({ saisie, depuis, dejaLa }: Tentative, conta: ContaEcran): boolean {
  return conta.propre && !rendues.has(conta.id) && !dejaLa.has(conta.id)
    && conta.date === saisie.date && conta.categorie === saisie.categorie && conta.payePar === saisie.payePar
    && conta.valeur === lireMontant(saisie.valeur) && (conta.chantierId ?? '') === saisie.chantierId
    && texteEnregistre(conta.fournisseur) === texteEnregistre(saisie.fournisseur)
    && texteEnregistre(conta.description) === texteEnregistre(saisie.description)
    && Date.parse(conta.creeLe) >= depuis - ECART_D_HORLOGE
}

/** La dépense que le serveur a enregistrée sans qu'on l'apprenne ; null s'il ne l'a pas. */
async function retrouver(tentative: Tentative): Promise<ReponseContas<{ trouvee: ContaEcran | null }>> {
  const mois = await chargerMois(moisDe(tentative.saisie.date))
  if (!mois.ok) return mois
  return { ok: true, trouvee: (mois.contas ?? []).find((conta) => estCelleDe(tentative, conta)) ?? null }
}

/** Éléments sans pareil dans l'autre liste : un fichier part tel quel, son poids suffit à le reconnaître. */
function sansPareil<T>(liste: readonly T[], poids: (element: T) => number, autres: readonly number[]): T[] {
  const restants = [...autres]
  return liste.filter((element) => {
    const rang = restants.indexOf(poids(element))
    if (rang >= 0) restants.splice(rang, 1)
    return rang < 0
  })
}

/** La dépense enregistrée avant la correction reçoit la saisie d'aujourd'hui, et perd les justificatifs retirés depuis. */
async function corriger({ id }: ContaEcran, saisie: SaisieConta, fichiers: readonly File[]): Promise<ReponseContas<{ conta: ContaEcran }>> {
  const reponse = await modifierConta(id, saisie)
  if (!reponse.ok) return reponse
  let { conta } = reponse
  for (const retire of sansPareil(conta.fichiers, ({ taille }) => taille, fichiers.map(({ size }) => size))) {
    const retrait = await retirerFichier(id, retire.id)
    if (retrait.ok) conta = { ...conta, fichiers: conta.fichiers.filter((fichier) => fichier.id !== retire.id) }
  }
  return { ok: true, conta }
}

/**
 * Création d'une dépense qui n'en fait jamais deux. Quand la réponse se perd, le mois est relu avant de dire un échec, et
 * encore avant tout nouvel envoi : si elle y est, seuls partent ce qui a été corrigé depuis et les justificatifs manquants.
 * `contas` : les dépenses affichées. Celle que la personne a déjà vue dans la liste n'est pas changée en une autre.
 */
export const creationSure = (compte: string, contas: readonly ContaEcran[]): typeof creerConta => async (saisie, fichiers) => {
  const reprendre = async (trouvee: ContaEcran, corrigee: boolean): ReturnType<typeof creerConta> => {
    const reponse = corrigee ? await corriger(trouvee, saisie, fichiers) : { ok: true as const, conta: trouvee }
    if (!reponse.ok) return reponse
    perdues.delete(compte)
    rendues.add(trouvee.id)
    const manquants = sansPareil(fichiers, ({ size }) => size, reponse.conta.fichiers.map(({ taille }) => taille))
    return { ok: true, ...await joindre(reponse.conta, manquants) }
  }

  const reprise = perdues.get(compte)
  const memeEnvoi = reprise !== undefined && memeSaisie(reprise.saisie, saisie)
  if (reprise) {
    const lecture = await retrouver(reprise)
    if (!lecture.ok) return lecture
    const { trouvee } = lecture
    if (trouvee && (memeEnvoi || !contas.some(({ id }) => id === trouvee.id))) return reprendre(trouvee, !memeEnvoi)
  }
  const tentative = memeEnvoi ? reprise : { saisie, depuis: Date.now(), dejaLa: new Set(contas.map(({ id }) => id)) }
  const reponse = await creerConta(saisie, fichiers)
  if (reponse.ok) {
    perdues.delete(compte)
    rendues.add(reponse.conta.id)
    return reponse
  }
  if (!estPerdue(reponse.code)) return reponse
  perdues.set(compte, tentative)
  const lecture = await retrouver(tentative)
  return lecture.ok && lecture.trouvee ? reprendre(lecture.trouvee, false) : reponse
}
