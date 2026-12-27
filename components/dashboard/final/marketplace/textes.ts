import {
  BrickWall, Construction, Drill, Forklift, Layers, Package, Shovel, Tractor, Truck, Wrench, Zap, type LucideIcon,
} from 'lucide-react'
import type { AnnonceLue, StatutDeLaDemande, StatutDeLAnnonce } from '@/lib/marketplace/annonces'
import { MARKETPLACE_CATEGORIES, type EtatMateriel, type MarketplaceCategorieId, type TypeAnnonce } from '@/lib/marketplace-btp-types'
import type { TeinteTuile, TonStatut } from '../commun/Etiquettes'
import { ABSENT, compte, euros, INSECABLE } from '../commun/formats'

type Mots = Readonly<{ fr: string; pt: string }>
export const dire = ({ fr, pt }: Mots, isPt: boolean): string => (isPt ? pt : fr)

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Marketplace da construção' : 'Marketplace du BTP')
export const publierLAnnonce = (isPt: boolean): string => (isPt ? 'Publicar anúncio' : "Publier l'annonce")
export const lectureSeule = (isPt: boolean): string => (isPt ? 'Consulta em modo de leitura' : 'Consultation en lecture seule')

interface Reperes {
  icone: LucideIcon
  teinte: Extract<TeinteTuile, 'a' | 'b' | 'g' | 'm' | 't'>
  /** Classe du bandeau de l'annonce. */
  famille: 'amb' | 'blue' | 'green' | 'grey' | 'teal'
}

/** Orange les engins, turquoise les accès, bleu l'outillage, vert les matériaux. */
const REPERES: Readonly<Record<MarketplaceCategorieId, Reperes>> = {
  engins_tp: { icone: Tractor, teinte: 'a', famille: 'amb' },
  mini_engins: { icone: Shovel, teinte: 'a', famille: 'amb' },
  grues_levage: { icone: Forklift, teinte: 'a', famille: 'amb' },
  camions: { icone: Truck, teinte: 'a', famille: 'amb' },
  echafaudages: { icone: Construction, teinte: 't', famille: 'teal' },
  outillage_pro: { icone: Drill, teinte: 'b', famille: 'blue' },
  materiel_leger: { icone: Wrench, teinte: 'b', famille: 'blue' },
  materiel_electro: { icone: Zap, teinte: 'b', famille: 'blue' },
  materiaux_gros: { icone: BrickWall, teinte: 'g', famille: 'green' },
  materiaux_second: { icone: Layers, teinte: 'g', famille: 'green' },
  autre_pro: { icone: Package, teinte: 'm', famille: 'grey' },
}
export const reperesDe = (categorie: MarketplaceCategorieId | null): Reperes => REPERES[categorie ?? 'autre_pro']

export function nomDeLaCategorie(categorie: MarketplaceCategorieId | null, isPt: boolean): string {
  const trouvee = MARKETPLACE_CATEGORIES.find(({ id }) => id === categorie)
  if (!trouvee) return ABSENT
  return isPt ? trouvee.labelPt : trouvee.labelFr
}

const TYPES: Readonly<Record<TypeAnnonce, Mots>> = {
  vente: { fr: 'Vente', pt: 'Venda' },
  location: { fr: 'Location', pt: 'Aluguer' },
  vente_location: { fr: 'Vente ou location', pt: 'Venda ou aluguer' },
}
export const nomDuType = (type: TypeAnnonce | null, isPt: boolean): string => (type ? dire(TYPES[type], isPt) : ABSENT)

const ETATS: Readonly<Record<EtatMateriel, Mots>> = {
  neuf: { fr: 'Neuf', pt: 'Novo' },
  bon: { fr: 'Bon état', pt: 'Bom estado' },
  correct: { fr: 'État correct', pt: 'Estado razoável' },
  use: { fr: 'Usé', pt: 'Usado' },
}
export const nomDeLEtat = (etat: EtatMateriel | null, isPt: boolean): string => (etat ? dire(ETATS[etat], isPt) : ABSENT)

export const STATUTS: Readonly<Record<StatutDeLAnnonce, { nom: Mots; ton: TonStatut }>> = {
  active: { nom: { fr: 'Active', pt: 'Ativo' }, ton: 'ok' },
  pause: { nom: { fr: 'En pause', pt: 'Pausado' }, ton: 'mute' },
  cedee: { nom: { fr: 'Vendue/Louée', pt: 'Vendido/Alugado' }, ton: 'info' },
}
export const nomDuStatut = (statut: StatutDeLAnnonce | null, isPt: boolean): string => (statut ? dire(STATUTS[statut].nom, isPt) : ABSENT)

/** `couleur` : celle de la pastille des indicateurs. */
export const REPONSES: Readonly<Record<StatutDeLaDemande, { nom: Mots; ton: TonStatut; couleur: string }>> = {
  attente: { nom: { fr: 'En attente', pt: 'Pendente' }, ton: 'warn', couleur: 'a' },
  acceptee: { nom: { fr: 'Acceptée', pt: 'Aceite' }, ton: 'ok', couleur: 'g' },
  refusee: { nom: { fr: 'Refusée', pt: 'Recusado' }, ton: 'bad', couleur: 'r' },
  terminee: { nom: { fr: 'Terminée', pt: 'Concluído' }, ton: 'mute', couleur: 'n' },
  annulee: { nom: { fr: 'Annulée', pt: 'Anulado' }, ton: 'mute', couleur: 'n' },
}
export const nomDeLaReponse = (statut: StatutDeLaDemande | null, isPt: boolean): string => (statut ? dire(REPONSES[statut].nom, isPt) : ABSENT)

export type TypeDeDemande = 'achat' | 'location'
const DEMANDES: Readonly<Record<TypeDeDemande, Mots>> = {
  achat: { fr: "demande d'achat", pt: 'pedido de compra' },
  location: { fr: 'demande de location', pt: 'pedido de aluguer' },
}
export const motsDeLaDemande = (type: TypeDeDemande, isPt: boolean): string => dire(DEMANDES[type], isPt)
/** Citation entre guillemets, espacés en français seulement. */
export const citer = (texte: string, isPt: boolean): string => (isPt ? `«${texte}»` : `«${INSECABLE}${texte}${INSECABLE}»`)

export const enTeteDePhrase = (mots: string): string => mots.charAt(0).toUpperCase() + mots.slice(1)

export interface Montant {
  montant: string
  /** « (vente) », « /jour ». */
  suite: string
}

/** Prix de vente, puis celui de la plus courte location proposée. Seulement ce que l'annonce propose : le type peut avoir changé. */
export function prixDe({ type, prixVente, prixJour, prixSemaine, prixMois }: AnnonceLue, isPt: boolean): Montant[] {
  const locations: [number | null, Mots][] = [
    [prixJour, { fr: '/jour', pt: '/dia' }], [prixSemaine, { fr: '/semaine', pt: '/semana' }], [prixMois, { fr: '/mois', pt: '/mês' }],
  ]
  const prix: Montant[] = []
  if (type !== 'location' && prixVente !== null) prix.push({ montant: euros(prixVente), suite: isPt ? ' (venda)' : ' (vente)' })
  const location = type === 'vente' ? undefined : locations.find(([montant]) => montant !== null)
  if (location) prix.push({ montant: euros(location[0] ?? 0), suite: dire(location[1], isPt) })
  return prix
}
export const prixANegocier = (isPt: boolean): string => (isPt ? 'Preço a negociar' : 'Prix à négocier')
export const prixEnMots = (annonce: AnnonceLue, isPt: boolean): string =>
  prixDe(annonce, isPt).map(({ montant, suite }) => montant + suite).join(' · ') || prixANegocier(isPt)

export const vuesEnMots = (vues: number, isPt: boolean): string => (isPt ? compte(vues, 'visualização', 'visualizações', true) : compte(vues, 'vue', 'vues', false))
export const demandesEnMots = (nombre: number, isPt: boolean): string => (isPt ? compte(nombre, 'pedido', 'pedidos', true) : compte(nombre, 'demande', 'demandes', false))
export const annoncesEnMots = (nombre: number, isPt: boolean): string => (isPt ? compte(nombre, 'anúncio', 'anúncios', true) : compte(nombre, 'annonce', 'annonces', false))

/** « Il y a 3 jours ». Une horloge en avance d'un jour ne donne pas un nombre négatif. */
export function anciennete(age: number | null, isPt: boolean): string {
  if (age === null) return ABSENT
  if (age <= 0) return isPt ? 'Publicado hoje' : "Publiée aujourd'hui"
  return isPt ? `Há ${compte(age, 'dia', 'dias', true)}` : `Il y a ${compte(age, 'jour', 'jours', false)}`
}

/** Nom d'un pays dans la langue de l'écran ; le code lui-même s'il n'existe pas. */
export function nomDuPays(code: string, isPt: boolean): string {
  try {
    return new Intl.DisplayNames([isPt ? 'pt-PT' : 'fr-FR'], { type: 'region' }).of(code) ?? code
  } catch {
    // Un code mal écrit dans la base lève une erreur : il se montre tel quel.
    return code
  }
}

const REFUS: ReadonlyMap<number, Mots> = new Map([
  [400, { fr: 'Vérifiez votre saisie.', pt: 'Verifique os dados introduzidos.' }],
  [401, { fr: 'Votre session a expiré. Reconnectez-vous.', pt: 'A sua sessão expirou. Inicie sessão novamente.' }],
  [403, { fr: "Seul le compte qui a publié cette annonce peut le faire.", pt: 'Só a conta que publicou este anúncio o pode fazer.' }],
  [404, { fr: "Cette annonce n'est plus disponible.", pt: 'Este anúncio já não está disponível.' }],
  [429, { fr: 'Trop de demandes. Réessayez dans une minute.', pt: 'Demasiados pedidos. Tente novamente dentro de um minuto.' }],
])
const PANNE: Mots = { fr: 'Une erreur est survenue. Réessayez.', pt: 'Ocorreu um erro. Tente novamente.' }

/** Refus du serveur, dit dans la langue de l'écran ; ses phrases à lui sont en français ou en anglais. */
export const refusEnMots = (statut: number, isPt: boolean): string => dire(REFUS.get(statut) ?? PANNE, isPt)
