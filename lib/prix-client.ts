/**
 * Prix saisi par le professionnel, prix lu par le client : une seule règle, décidée par Frédéric le 23/12/2026, pour
 * l'artisan comme pour la société BTP. Le professionnel saisit hors taxe dès qu'il facture la TVA (une société) ; sans TVA
 * (entreprise individuelle en franchise), son prix est le prix final. Le client lit partout ce qu'il paiera, au taux normal
 * du pays de la fiche : 20 % en France, 23 % au Portugal. Le catalogue garde les prix saisis ; une demande enregistre ceux
 * que le client a lus (price_ht : le bas de l'estimation, price_ttc : le haut), et le devis en repart.
 */
import { prixCatalogue } from '@/lib/artisan-profile-utils'
import { auCentime } from '@/lib/money'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import { localeTva, tauxTvaParDefaut } from '@/lib/tva-calculator'
import { estFormeSociete } from '@/lib/utils'

type Fiche = { legal_form?: string | null; language?: string | null } | null | undefined
type Montants = { price_ht?: number | null; price_ttc?: number | null }

/** TVA que le professionnel ajoute à ses prix : taux normal de son pays pour une société, 0 sans TVA. */
export function tauxTvaCatalogue(fiche: Fiche): number {
  return estFormeSociete(fiche?.legal_form) ? tauxTvaParDefaut(localeTva(fichePortugaise(fiche) ? 'pt' : 'fr')) : 0
}

/**
 * Un nouveau document de l'artisan s'ouvre-t-il avec la TVA ? Même règle que son formulaire (DevisFactureForm) : le
 * réglage gardé de ses documents, sinon une société avec, une entreprise individuelle sans.
 */
export function nouveauDocumentAvecTva(fiche: Fiche & { id?: string | null } | null | undefined): boolean {
  try {
    const { tvaEnabled } = JSON.parse(localStorage.getItem(`fixit_devis_template_${fiche?.id}`) || '{}') as { tvaEnabled?: unknown }
    if (typeof tvaEnabled === 'boolean') return tvaEnabled
  } catch (err) {
    console.warn('[prix-client] Réglage des documents illisible :', err)
  }
  return tauxTvaCatalogue(fiche) > 0
}

/** Prix saisi, TVA ajoutée, non arrondi : `auCentime` (lib/money.ts) l'arrondit une fois multiplié par la quantité. */
export const avecTva = (prix: number, taux: number): number => prix * (100 + taux) / 100

/**
 * Prestation du catalogue aux prix que lit le client. L'étiquette [unit:…|min:…|max:…] garde toute sa précision : une
 * surface se multiplie avant l'arrondi, et le devis retrouve le prix saisi.
 */
export function prestationAuPrixClient<T extends Montants & { description?: string | null }>(prestation: T, fiche: Fiche): T {
  const taux = tauxTvaCatalogue(fiche)
  if (taux === 0) return prestation
  return {
    ...prestation,
    description: prestation.description?.replace(
      /\|min:([\d.]+)\|max:([\d.]+)\]/,
      (_etiquette, min, max) => `|min:${avecTva(Number(min), taux)}|max:${avecTva(Number(max), taux)}]`,
    ),
    price_ht: prestation.price_ht && auCentime(avecTva(prestation.price_ht, taux)),
    price_ttc: prestation.price_ttc && auCentime(avecTva(prestation.price_ttc, taux)),
  }
}

/** Montant annoncé au client par une demande, dont repart le devis : le bas de son estimation, à défaut son seul montant. */
export const montantAnnonce = (demande: Montants): number => demande.price_ht || demande.price_ttc || 0

/** Recette hors taxe d'une demande, pour un chiffre d'affaires : le montant compté (price_ttc), sans la TVA que le client y lit. */
export const recetteHorsTaxe = (demande: Montants, fiche: Fiche): number =>
  auCentime((demande.price_ttc || 0) / (1 + tauxTvaCatalogue(fiche) / 100))

/** Part hors taxe d'une demande en comptabilité : la TVA se retire du montant compté en recette (price_ttc). */
export function montantHorsTaxe(demande: Montants, fiche: Fiche): number {
  const taux = tauxTvaCatalogue(fiche)
  return taux === 0 ? montantAnnonce(demande) : (demande.price_ttc || 0) / (1 + taux / 100)
}

/** Mention à côté d'un prix, chez un professionnel qui facture la TVA ; vide sans TVA, où tout le monde lit le même. */
export function mentionTaxe(fiche: Fiche, taxe: 'ht' | 'ttc', langue: string): string {
  if (tauxTvaCatalogue(fiche) === 0) return ''
  if (langue === 'pt') return taxe === 'ht' ? ' s/ IVA' : ' c/ IVA'
  return taxe === 'ht' ? ' HT' : ' TTC'
}

/** Phrase sous les prix que saisit le professionnel : ce que ses clients liront. */
export function notePrixSaisi(fiche: Fiche, { unit, min, max }: { unit: string; min: number; max: number }, langue: string): string {
  const taux = tauxTvaCatalogue(fiche)
  const isPt = langue === 'pt'
  if (taux === 0) {
    return isPt
      ? 'Preço final: é o que o cliente paga, sem IVA a acrescentar.'
      : 'Prix final : c\'est ce que votre client paie, sans TVA ajoutée.'
  }
  const lu = max > 0 ? prixCatalogue({ unit, min: avecTva(min, taux), max: avecTva(max, taux) }, langue) : ''
  return isPt
    ? `Preço sem IVA: os seus clientes veem ${lu.replace(' – ', ' a ').replace('€', ' €') || 'o preço'} com IVA incluído (${taux}%).`
    : `Prix hors taxe : vos clients lisent ${lu || 'le prix'} TTC (TVA de ${taux} % comprise).`
}
