import { CATEGORIES } from '@/components/marches/views/shared'

/** Entreprise prévenue d'une nouvelle annonce ; `language` est celle de sa fiche. */
interface EntreprisePrevenue {
  user_id: string
  language?: string | null
  distance_km: number
}

const nomDuMetier = (categorie: string, isPt: boolean): string => {
  const connu = CATEGORIES.find(({ id }) => id === categorie)
  return (isPt ? connu?.label : connu?.labelFr) ?? categorie
}

/** Ligne de la cloche, rangée sous le compte de l'entreprise et non sa fiche : la cloche lit artisan_id = auth.uid(). */
const alerte = (compte: string, title: string, body: string) => ({ artisan_id: compte, type: 'marche_new', title, body, read: false })

/**
 * Alerte d'un marché publié sans compte. Elle ne reprend rien de ce que son auteur a écrit (ni titre, ni ville) : n'importe qui
 * ferait passer un message à toutes les entreprises de la zone. L'annonce se lit dans la Bourse.
 */
export function alerteNouveauMarche({ user_id, language, distance_km }: EntreprisePrevenue, categorie: string) {
  const km = Math.max(1, Math.round(distance_km))
  return language === 'pt'
    ? alerte(user_id, 'Nova oportunidade na sua zona', `Um pedido de orçamento (${nomDuMetier(categorie, true)}) a cerca de ${km} km corresponde ao seu perfil.`)
    : alerte(user_id, 'Nouveau marché dans votre zone', `Un appel d'offres (${nomDuMetier(categorie, false)}) à environ ${km} km correspond à votre profil.`)
}

/** Alerte d'une offre de sous-traitance, publiée par une société connectée : son titre et son nom y figurent. */
export function alerteSousTraitance(
  { user_id, language }: EntreprisePrevenue, offre: { titre: string; societe: string; categorie: string; ville: string },
) {
  const { titre, societe, categorie, ville } = offre
  return language === 'pt'
    ? alerte(user_id, `Subempreitada: ${titre}`, `A empresa "${societe}" procura um subempreiteiro (${nomDuMetier(categorie, true)}) em ${ville}.`)
    : alerte(user_id, `Offre sous-traitance : ${titre}`, `L'entreprise "${societe}" recherche un sous-traitant (${nomDuMetier(categorie, false)}) à ${ville}.`)
}
