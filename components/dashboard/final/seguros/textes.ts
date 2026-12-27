import { messageErreurSeguros } from '@/components/dashboard/btp/seguros/textes'
import { montantSaisi, type RefusBrouillon } from '@/lib/btp/seguros-ecran'
import { delai, libelleType } from '@/lib/btp/seguros-textes'
import { joursEntre, type EtatSeguro, type Periodicite, type SeguroEcran, type ViaturaSeguro } from '@/lib/btp/seguros-regles'
import type { TonStatut } from '../commun/Etiquettes'
import { apostropheDroite, POINT } from '../commun/formats'

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Seguros' : 'Assurances')

/** Refus du serveur, en clair. */
export const messageDuRefus = (code: string, isPt: boolean): string => apostropheDroite(messageErreurSeguros(code, isPt))

export const nomDuType = (code: string, isPt: boolean): string => apostropheDroite(libelleType(code, isPt))

/** Couleur de chaque état : celle de son étiquette, et celle de la tuile de sa date. */
export const ETATS: Readonly<Record<EtatSeguro, { pt: string; fr: string; ton: TonStatut; tuile: 'r' | 'a' | 'b' }>> = {
  expire: { pt: 'Vencido', fr: 'Échue', ton: 'bad', tuile: 'r' },
  a_renouveler: { pt: 'A renovar', fr: 'À renouveler', ton: 'warn', tuile: 'a' },
  a_jour: { pt: 'Em dia', fr: 'À jour', ton: 'ok', tuile: 'b' },
}

/** « dans 12 jours », « échue depuis 3 jours » : ce design dit « échue » là où l'écran actuel et l'e-mail disent « expirée ». */
export function quandEcheance(aujourdhui: string, echeance: string, isPt: boolean): string {
  if (isPt) return delai(aujourdhui, echeance, true)
  const jours = joursEntre(aujourdhui, echeance)
  if (jours === 0) return "échéance aujourd'hui"
  if (jours === 1) return 'échéance demain'
  if (jours === -1) return 'échue hier'
  return jours > 0 ? `dans ${jours} jours` : `échue depuis ${-jours} jours`
}

/** Paiement de la prime : « annuel ». */
export const PAIEMENTS: Readonly<Record<Periodicite, { pt: string; fr: string }>> = {
  annuelle: { pt: 'anual', fr: 'annuel' },
  semestrielle: { pt: 'semestral', fr: 'semestriel' },
  trimestrielle: { pt: 'trimestral', fr: 'trimestriel' },
  mensuelle: { pt: 'mensal', fr: 'mensuel' },
}

/** Prime d'une assurance, telle que son champ la propose : un montant rond s'écrit sans ses décimales. */
export const primeProposee = (prime: number | null): string => montantSaisi(prime).replace(/,00$/, '')

/** Véhicule tel que le répertoire le nomme : « Benne · AA-000-BB (retiré du répertoire) ». */
export function nomDeLaViatura({ nom, reference, retiree }: ViaturaSeguro, isPt: boolean): string {
  const retrait = isPt ? ' (retirada do inventário)' : ' (retiré du répertoire)'
  return [nom, reference].filter(Boolean).join(' · ') + (retiree ? retrait : '')
}

/** Ce que l'écran sait nommer : les véhicules du répertoire, et la société. */
export interface Noms {
  viaturas: readonly ViaturaSeguro[]
  societe: string
  isPt: boolean
}

/** Ce qu'une assurance couvre : le véhicule, ce qui a été écrit (dépôt, machine…), à défaut la société. */
export function cibleDe({ categorie, viaturaId, objet }: Pick<SeguroEcran, 'categorie' | 'viaturaId' | 'objet'>, { viaturas, societe, isPt }: Noms): string {
  const viatura = viaturaId && viaturas.find(({ id }) => id === viaturaId)
  if (viatura) {
    // Le nom suffit, sauf si deux véhicules le portent.
    return viaturas.some(({ id, nom }) => id !== viatura.id && nom === viatura.nom) ? nomDeLaViatura(viatura, isPt) : viatura.nom
  }
  if (objet) return objet
  if (categorie === 'societe') return societe
  return isPt ? 'Viatura' : 'Véhicule'
}

/** « Flotte automobile · Benne ». */
export const typeEtCible = (seguro: SeguroEcran, noms: Noms): string => `${nomDuType(seguro.typeAssurance, noms.isPt)}${POINT}${cibleDe(seguro, noms)}`

const FAUTES: Readonly<Record<RefusBrouillon, { pt: string; fr: string }>> = {
  viatura: { pt: 'Escolha a viatura, ou descreva-a se não estiver no inventário.', fr: "Choisissez le véhicule, ou décrivez-le s'il n'est pas dans le répertoire." },
  assureur: { pt: 'Indique a seguradora.', fr: "Indiquez l'assureur." },
  echeance: { pt: 'Indique a data de renovação.', fr: 'Indiquez la date de renouvellement.' },
  dates: { pt: 'A data de renovação tem de ser posterior à data de início.', fr: 'La date de renouvellement doit être postérieure à la date de début.' },
  prime: { pt: 'Valor do prémio inválido (ex.: 350,00).', fr: 'Montant de la prime illisible (ex. : 350,00).' },
  saisie: { pt: 'Verifique os campos do formulário.', fr: 'Vérifiez les champs du formulaire.' },
}
export const phraseDeLaFaute = (faute: RefusBrouillon, isPt: boolean): string => (isPt ? FAUTES[faute].pt : FAUTES[faute].fr)
