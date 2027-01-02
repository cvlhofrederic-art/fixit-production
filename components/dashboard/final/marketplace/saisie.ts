import { dateValide } from '@/lib/agenda/dates'
import { texteDe } from '@/lib/marches/annonces'
import type { AnnonceLue } from '@/lib/marketplace/annonces'
import type { CreateListingPayload, EtatMateriel, MarketplaceCategorieId, TypeAnnonce } from '@/lib/marketplace-btp-types'
import type { Artisan } from '@/lib/types'
import type { Faute } from '../commun/useSaisie'

/** Limites de la route, et de la base pour les montants. */
export const LETTRES = { titre: 200, lieu: 200, marque: 100, modele: 100, vendeur: 200, telephone: 30, description: 5000, message: 2000 } as const
export const PRIX_AU_PLUS = 9_999_999_999
const ANNEE_AU_MOINS = 1900
const ANNEE_AU_PLUS = 2100

/** Ce qui se tape dans le formulaire, tel quel. */
export type TextesDeLAnnonce = Record<
  'title' | 'categorie' | 'type_annonce' | 'etat' | 'prix_vente' | 'prix_location_jour' | 'prix_location_semaine' | 'prix_location_mois'
  | 'marque' | 'modele' | 'annee' | 'localisation' | 'disponible_de' | 'disponible_jusqu' | 'vendeur_nom' | 'vendeur_phone' | 'description', string>

export interface AnnonceEnSaisie {
  /** Annonce modifiée, telle qu'elle était à l'ouverture ; absente pour une nouvelle. */
  origine?: AnnonceLue
  textes: TextesDeLAnnonce
}

/** Nouvelle annonce : le vendeur est la société, dans sa ville. */
export const annonceVide = (artisan: Artisan): AnnonceEnSaisie => ({
  textes: {
    title: '', categorie: '', type_annonce: '', etat: '', prix_vente: '', prix_location_jour: '', prix_location_semaine: '', prix_location_mois: '',
    marque: '', modele: '', annee: '', localisation: texteDe((artisan as Artisan & { company_city?: string }).company_city), disponible_de: '', disponible_jusqu: '',
    vendeur_nom: artisan.company_name ?? '', vendeur_phone: artisan.phone ?? '', description: '',
  },
})

const texteDuNombre = (valeur: number | null): string => (valeur === null ? '' : String(valeur))

export const annonceAModifier = (annonce: AnnonceLue): AnnonceEnSaisie => ({
  origine: annonce,
  textes: {
    title: annonce.titre, categorie: annonce.categorie ?? '', type_annonce: annonce.type ?? '', etat: annonce.etat ?? '',
    prix_vente: texteDuNombre(annonce.prixVente), prix_location_jour: texteDuNombre(annonce.prixJour),
    prix_location_semaine: texteDuNombre(annonce.prixSemaine), prix_location_mois: texteDuNombre(annonce.prixMois),
    marque: annonce.marque, modele: annonce.modele, annee: texteDuNombre(annonce.annee), localisation: annonce.lieu,
    disponible_de: annonce.disponibleDe, disponible_jusqu: annonce.disponibleJusque,
    vendeur_nom: annonce.vendeur, vendeur_phone: annonce.telephone, description: annonce.description,
  },
})

/** Faux pour une modification rouverte sans que rien n'ait été changé : ce n'est pas un brouillon, la base fait foi. */
export function estTouchee(saisie: AnnonceEnSaisie | undefined): boolean {
  if (!saisie?.origine) return false
  const depart = annonceAModifier(saisie.origine).textes
  return (Object.keys(depart) as (keyof TextesDeLAnnonce)[]).some((champ) => saisie.textes[champ] !== depart[champ])
}

/** Un prix de vente ne se demande pas pour une location seule, ni l'inverse. Type pas encore choisi : tout se voit. */
export const seVend = (type: string): boolean => type !== 'location'
export const seLoue = (type: string): boolean => type !== 'vente'

type Champ = keyof TextesDeLAnnonce
type Refus = [champ: Champ, fr: string, pt: string]
type PrixDeLAnnonce = 'prix_vente' | 'prix_location_jour' | 'prix_location_semaine' | 'prix_location_mois'

const OBLIGATOIRES: readonly Refus[] = [
  ['title', 'Indiquez le titre', 'Indique o título'],
  ['categorie', 'Indiquez la catégorie', 'Indique a categoria'],
  ['type_annonce', 'Indiquez le type', 'Indique o tipo'],
  ['etat', "Indiquez l'état", 'Indique o estado'],
]
const PRIX: readonly [champ: PrixDeLAnnonce, fr: string, pt: string][] = [
  ['prix_vente', 'Vérifiez le prix de vente', 'Verifique o preço de venda'],
  ['prix_location_jour', 'Vérifiez le prix par jour', 'Verifique o preço por dia'],
  ['prix_location_semaine', 'Vérifiez le prix par semaine', 'Verifique o preço por semana'],
  ['prix_location_mois', 'Vérifiez le prix par mois', 'Verifique o preço por mês'],
]
const DATES: readonly Refus[] = [
  ['disponible_de', 'Vérifiez la date de début', 'Verifique a data de início'],
  ['disponible_jusqu', 'Vérifiez la date de fin', 'Verifique a data de fim'],
]
const ANNEE: Refus = ['annee', "Vérifiez l'année", 'Verifique o ano']
const INVERSES: Refus = ['disponible_jusqu', 'La fin de la disponibilité précède son début', 'O fim da disponibilidade é anterior ao início']
/** La route n'accepte pas de les vider. */
const INEFFACABLES: readonly Refus[] = [
  ['annee', "L'année ne peut pas être effacée, seulement changée", 'O ano não pode ser apagado, só alterado'],
  ['disponible_de', 'Cette date ne peut pas être effacée, seulement changée', 'Esta data não pode ser apagada, só alterada'],
  ['disponible_jusqu', 'Cette date ne peut pas être effacée, seulement changée', 'Esta data não pode ser apagada, só alterada'],
]

/** Champs que ce type d'annonce ne montre pas. */
const sansObjet = (champ: Champ, type: string): boolean => {
  if (champ === 'prix_vente') return !seVend(type)
  return (champ.startsWith('prix_location') || champ.startsWith('disponible')) && !seLoue(type)
}

const prixRefuse = (texte: string): boolean => texte !== '' && !(Number(texte) >= 0 && Number(texte) <= PRIX_AU_PLUS)
const anneeRefusee = (texte: string): boolean => texte !== '' && !(Number.isInteger(Number(texte)) && Number(texte) >= ANNEE_AU_MOINS && Number(texte) <= ANNEE_AU_PLUS)
const dateRefusee = (texte: string): boolean => texte !== '' && !dateValide(texte)

/** Premier champ à corriger, avant d'envoyer : le serveur, lui, répond « Données invalides » sans dire lequel. */
export function fauteDeLAnnonce({ origine, textes }: AnnonceEnSaisie, illisible: (champ: Champ) => boolean, isPt: boolean): Faute<TextesDeLAnnonce> | undefined {
  const avant = origine && annonceAModifier(origine).textes
  const montre = ([champ]: readonly [Champ, string, string]) => !sansObjet(champ, textes.type_annonce)
  const { disponible_de: de, disponible_jusqu: jusque } = textes
  const controles: (Refus | false | undefined)[] = [
    OBLIGATOIRES.find(([champ]) => !textes[champ].trim()),
    PRIX.filter(montre).find(([champ]) => illisible(champ) || prixRefuse(textes[champ])),
    (illisible('annee') || anneeRefusee(textes.annee)) && ANNEE,
    DATES.filter(montre).find(([champ]) => illisible(champ) || dateRefusee(textes[champ])),
    INEFFACABLES.filter(montre).find(([champ]) => Boolean(avant?.[champ]) && !textes[champ]),
    seLoue(textes.type_annonce) && Boolean(de && jusque) && jusque < de && INVERSES,
  ]
  const refus = controles.find(Boolean)
  if (!refus) return undefined
  const [champ, fr, pt] = refus
  return { champ, message: isPt ? pt : fr }
}

/**
 * Ce qui part. Une nouvelle annonce tait ce qui est vide ; une annonce modifiée l'envoie vide, ou à zéro pour un prix,
 * sinon l'ancienne valeur resterait. Une date vide ne part jamais : la base la refuserait.
 */
export function annonceAEnvoyer({ origine, textes }: AnnonceEnSaisie, pays: string): CreateListingPayload {
  const avant = origine && annonceAModifier(origine).textes
  const texte = (champ: Champ): string | undefined => {
    const net = textes[champ].trim()
    return origine ? net : net || undefined
  }
  const prix = (champ: PrixDeLAnnonce): number | undefined => {
    const montant = sansObjet(champ, textes.type_annonce) ? 0 : Number.parseFloat(textes[champ]) || 0
    // Sans prix avant, il n'y a rien à effacer : un zéro s'afficherait dans les autres écrans.
    return montant || (avant?.[champ] ? 0 : undefined)
  }
  const date = (champ: 'disponible_de' | 'disponible_jusqu') => (sansObjet(champ, textes.type_annonce) ? undefined : textes[champ] || undefined)
  return {
    title: textes.title.trim(), description: texte('description'),
    // Contrôlés par `fauteDeLAnnonce` : ce sont des choix de listes.
    categorie: textes.categorie as MarketplaceCategorieId, type_annonce: textes.type_annonce as TypeAnnonce, etat: textes.etat as EtatMateriel,
    prix_vente: prix('prix_vente'), prix_location_jour: prix('prix_location_jour'), prix_location_semaine: prix('prix_location_semaine'), prix_location_mois: prix('prix_location_mois'),
    disponible_de: date('disponible_de'), disponible_jusqu: date('disponible_jusqu'),
    localisation: texte('localisation'), country: pays, marque: texte('marque'), modele: texte('modele'),
    annee: textes.annee ? Number.parseInt(textes.annee, 10) : undefined,
    vendeur_nom: texte('vendeur_nom'), vendeur_phone: texte('vendeur_phone'),
  }
}
