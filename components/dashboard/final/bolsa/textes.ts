import { Handshake, Landmark, User, type LucideIcon } from 'lucide-react'
import { cleDate, joursEntre } from '@/lib/agenda/dates'
import type { AnnonceLue, GenreAnnonce } from '@/lib/marches/annonces'
import type { StatutCandidature } from '@/lib/marches/candidatures'
import { CATEGORIES } from '@/lib/marches/categories'
import type { TeinteTuile, TonStatut } from '../commun/Etiquettes'
import { accorder, INSECABLE, jourMoisAnnee } from '../commun/formats'

type Mots = Readonly<{ fr: string; pt: string }>
export const dire = ({ fr, pt }: Mots, isPt: boolean): string => (isPt ? pt : fr)

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Bolsa de oportunidades' : "Bourse d'opportunités")

/** Origine d'une annonce : `court` dans la liste. */
export const GENRES: Readonly<Record<GenreAnnonce, { icone: LucideIcon; teinte: TeinteTuile; court: Mots }>> = {
  pub: { icone: Landmark, teinte: 't', court: { fr: 'Public', pt: 'Público' } },
  sub: { icone: Handshake, teinte: 'a', court: { fr: 'Sous-trait.', pt: 'Subempreit.' } },
  cli: { icone: User, teinte: 'y', court: { fr: 'Client', pt: 'Cliente' } },
}

/** `couleur` : celle de la pastille de l'indicateur. */
export const STATUTS: Readonly<Record<StatutCandidature, { nom: Mots; ton: TonStatut; couleur: string }>> = {
  envoyee: { nom: { fr: 'Envoyée', pt: 'Enviada' }, ton: 'info', couleur: 'b' },
  acceptee: { nom: { fr: 'Acceptée', pt: 'Aceite' }, ton: 'ok', couleur: 'g' },
  refusee: { nom: { fr: 'Refusée', pt: 'Recusada' }, ton: 'bad', couleur: 'r' },
  retiree: { nom: { fr: 'Retirée', pt: 'Retirada' }, ton: 'mute', couleur: 'n' },
}

/** Modes de travail que la base accepte. */
export const MODES: readonly { id: string; nom: Mots; detail: Mots }[] = [
  { id: 'forfait', nom: { fr: 'Forfait', pt: 'Valor global' }, detail: { fr: 'prix fixe pour la mission', pt: 'preço fixo para o trabalho' } },
  { id: 'journee', nom: { fr: 'À la journée', pt: 'Por dia' }, detail: { fr: 'tarif journalier', pt: 'tarifa diária' } },
  { id: 'horaire', nom: { fr: "À l'heure", pt: 'Por hora' }, detail: { fr: 'tarif horaire', pt: 'tarifa horária' } },
  { id: 'tache', nom: { fr: 'À la tâche', pt: 'Por tarefa' }, detail: { fr: 'prix défini par candidature', pt: 'preço definido por candidatura' } },
]

export function nomDeCategorie(id: string, isPt: boolean): string {
  const categorie = CATEGORIES.find((c) => c.id === id)
  if (!categorie) return ''
  return isPt ? categorie.label : categorie.labelFr
}

export const enJours = (n: number, isPt: boolean): string => `${n} ${accorder(n, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)}`
export const aujourdHui = (isPt: boolean): string => (isPt ? 'hoje' : "aujourd'hui")

/** « Client particulier », ou l'origine de l'annonce quand elle ne nomme pas son auteur. */
export const annonceurDe = ({ annonceur, genre }: Pick<AnnonceLue, 'annonceur' | 'genre'>, isPt: boolean): string => annonceur || dire(GENRES[genre].court, isPt)

const majuscule = (texte: string): string => texte.charAt(0).toUpperCase() + texte.slice(1)
const heure = (date: Date): string => [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')

function jourProche(date: Date, isPt: boolean): string {
  const jours = joursEntre(cleDate(date), cleDate(new Date()))
  if (jours === 0) return aujourdHui(isPt)
  if (jours === 1) return isPt ? 'ontem' : 'hier'
  return jourMoisAnnee(date)
}

/** Heure d'un message : « Hier, 09:40 ». Vide si la date ne se lit pas. */
export function momentDuMessage(valeur: string | null | undefined, isPt: boolean): string {
  const date = new Date(valeur ?? '')
  return Number.isNaN(date.getTime()) ? '' : `${majuscule(jourProche(date, isPt))}, ${heure(date)}`
}

/** Dans une phrase : « aujourd'hui à 06:00 ». */
export const momentDansUnePhrase = (date: Date, isPt: boolean): string => `${jourProche(date, isPt)} ${isPt ? 'às' : 'à'} ${heure(date)}`

/** Deux-points : précédés d'une espace en français. */
export const deuxPoints = (isPt: boolean): string => (isPt ? ':' : `${INSECABLE}:`)
