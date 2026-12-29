import {
  BedDouble, Car, CircleParking, Hammer, Map as Carte, Package, Receipt, Truck, Utensils, Wrench, type LucideIcon,
} from 'lucide-react'
import { textesContas, type TextesContas } from '@/components/dashboard/btp/contas/textes'
import { LIBELLES_CATEGORIE_CONTA, type CategorieConta, type ContaEcran } from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import type { TeinteTuile } from '../commun/Etiquettes'
import { apostropheDroite, compte } from '../commun/formats'

/** Matériaux, carburant, péages, transports et autres gardent la tuile qu'ils ont dans les dépenses d'un chantier. */
export const TUILES: Readonly<Record<CategorieConta, { icone: LucideIcon; teinte: TeinteTuile }>> = {
  peage: { icone: Carte, teinte: 'v' }, carburant: { icone: Car, teinte: 'b' }, materiaux: { icone: Package, teinte: 'a' },
  outillage: { icone: Hammer, teinte: 'y' }, repas: { icone: Utensils, teinte: 'p' }, hebergement: { icone: BedDouble, teinte: 'g' },
  stationnement: { icone: CircleParking, teinte: 'b' }, entretien_vehicule: { icone: Wrench, teinte: 'a' },
  transport: { icone: Truck, teinte: 't' }, autre: { icone: Receipt, teinte: 'm' },
}

const redresser = (texte: unknown): unknown => {
  if (typeof texte === 'string') return apostropheDroite(texte)
  return typeof texte === 'function' ? (...mots: unknown[]) => apostropheDroite(texte(...mots)) : texte
}

const redresses = new Map<TextesContas, TextesContas>()

/** Les textes de l'écran actuel, règles du pays comprises, avec l'apostrophe du design final. */
export function motsDesContas(isPt: boolean, pays: Country): TextesContas {
  const textes = textesContas(isPt, pays)
  const connus = redresses.get(textes)
  if (connus) return connus
  const final = Object.fromEntries(Object.entries(textes).map(([cle, texte]) => [cle, redresser(texte)])) as unknown as TextesContas
  redresses.set(textes, final)
  return final
}

export const nomDeLaCategorie = (categorie: CategorieConta, isPt: boolean): string => LIBELLES_CATEGORIE_CONTA[categorie][isPt ? 'pt' : 'fr']

/** « 1 dépense », « 3 dépenses » : sans « 0 dépenses » en français, que le compte partagé écrit. */
export const depensesEnMots = (n: number, isPt: boolean): string => compte(n, isPt ? 'conta' : 'dépense', isPt ? 'contas' : 'dépenses', isPt)

/** Ce qui distingue une dépense dans le nom d'un bouton : « Péages Brisa ». */
export const nomDeLaConta = ({ categorie, fournisseur }: ContaEcran, isPt: boolean): string => [nomDeLaCategorie(categorie, isPt), fournisseur].filter(Boolean).join(' ')

/** Fichier dont le type n'est pas « application/pdf » : une photo. */
export const estPdf = (type: string): boolean => type === 'application/pdf'
