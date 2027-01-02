// Ventes de l'écran Comptabilité & Fiscalité partagé (components/dashboard/ComptabiliteSection.tsx) : artisans, et sociétés
// au design Rétro.
//
// LE DÉFAUT (relevé le 28/12/2026)
// L'écran ne lisait que les rendez-vous terminés de l'Agenda. Une facture sans rendez-vous n'était dans aucun chiffre, ni
// chiffre d'affaires, ni TVA, ni impôt ; un rendez-vous terminé passait pour une facture encaissée, sous un numéro inventé.
//
// LA RÈGLE
// Les factures émises ; les rendez-vous terminés seulement s'il n'y a aucune facture. Jamais les deux : un travail facturé
// compterait deux fois. C'est la règle de Statistiques, de Revenus et de l'appli téléphone. Les factures sont celles du
// nouveau design (lib/btp/contabilidade.ts) : ni brouillon, ni annulée, et un acompte pris sur une facture ne s'ajoute pas à
// elle. Un avoir se retire.
//
// LA TVA D'UN ARTISAN
// Une société la facture toujours, un artisan pas toujours : ce sont ses factures qui le disent (`regimeDeTva`). L'écran disait
// « Exonéré de TVA » à celui qui la facture, et comptait un crédit de TVA à celui qui n'y a pas droit.

import { compte, ventesDe, type Vente } from '@/lib/btp/contabilidade'
import { documentsLisibles, type Facture } from '@/lib/btp/factures'
import { facturationDuPainel, type Facturation } from '@/lib/btp/painel'
import type { Country } from '@/lib/config/companyTypes'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import { montantHorsTaxe, tauxTvaCatalogue } from '@/lib/prix-client'
import { lignesTvaCompletes, regimeTvaDocument } from '@/lib/totaux-artisan'
import type { Artisan, Booking } from '@/lib/types'
import { renduComplet } from '@/lib/version-rendu'
import { numeroDe, parentDe, sousTypeDe } from './liste-effective'
import { totauxDeLaListe } from './liste-factures'

/** `deduite` : un avoir. `soldee` : une facture dont un avoir a annulé le reste, sans paiement. */
export type EtatVente = Vente['etat']

export interface VenteComptable {
  cle: string
  /** Jour enregistré (« AAAA-MM-JJ ») ; '' : sans date lisible, la vente n'est d'aucune période. */
  jour: string
  /** Numéro de la facture ; '' pour un rendez-vous. */
  piece: string
  /** '' : inconnu, comme `travaux`. */
  client: string
  travaux: string
  ht: number
  ttc: number
  etat: EtatVente
  /** Faite au régime de la TVA, même si elle n'en porte pas : autoliquidation, taux zéro. */
  avecTva: boolean
  /** La facture n'a que son total hors taxe : aucune TVA n'est comptée pour elle. */
  tvaInconnue: boolean
  /** Reste à encaisser, hors taxe, d'une facture qu'un acompte a déjà payée en partie ; absent pour les autres. */
  reste?: number
}

const SECTIONS_PAS_FACTUREES = { laborLines: undefined, materialLines: undefined, fraisLines: undefined, fraisAnnexes: undefined }
/**
 * Facture d'un artisan d'avant le rendu complet (lib/version-rendu.ts) : ni sa liste ni son PDF ne comptent ses matériaux et
 * ses frais. Le client ne les doit pas : ils n'entrent ni dans son état, ni dans son reste à encaisser.
 */
const telleQueFacturee = (doc: Facture): Facture => (renduComplet(doc) ? doc : { ...doc, ...SECTIONS_PAS_FACTUREES })

/** Montants d'une société : ceux du nouveau design. D'un artisan : ceux de sa liste, de son PDF et de son export comptable. */
function montantsDe({ doc, ht, ttc }: Vente, estSociete: boolean): Pick<VenteComptable, 'ht' | 'ttc' | 'tvaInconnue'> {
  if (estSociete) return { ht, ttc: ttc ?? ht, tvaInconnue: ttc === null }
  if (lignesTvaCompletes({ ...doc }).length === 0) return { ht, ttc: ht, tvaInconnue: ht !== 0 }
  const { totalHT, totalTTC } = totauxDeLaListe(doc, 'artisan')
  return { ht: totalHT, ttc: totalTTC, tvaInconnue: false }
}

const auRegimeDeLaTva = (doc: Facture, { ht, ttc }: Pick<VenteComptable, 'ht' | 'ttc'>): boolean =>
  ttc !== ht || doc.tvaEnabled === true || regimeTvaDocument({ ...doc }) === 'autoliquidation_btp'

/** Reste dû des factures entamées. L'acompte émis sur une facture n'a pas de ligne à lui : sans ce reste, rien ne dirait qu'il est payé. */
function restesDus({ ouvertes, paiements }: Facturation): Map<object, number> {
  const acomptes = paiements.filter(({ document }) => sousTypeDe(document) === 'acompte')
  const entamees = new Set(acomptes.map(({ document }) => parentDe(document)).filter(Boolean))
  return new Map(ouvertes.filter(({ facture }) => entamees.has(numeroDe(facture))).map(({ facture, reste }) => [facture, reste]))
}

const recentesDAbord = (a: VenteComptable, b: VenteComptable): number =>
  b.jour.localeCompare(a.jour) || b.piece.localeCompare(a.piece, 'fr', { numeric: true })

/** Factures émises, la plus récente d'abord. */
export function ventesDesFactures(documents: readonly object[], pays: Country, estSociete: boolean): VenteComptable[] {
  const lus = documentsLisibles(documents)
  const lisibles = estSociete ? lus : lus.map(telleQueFacturee)
  const facturation = facturationDuPainel(lisibles)
  const restes = restesDus(facturation)
  return ventesDe(lisibles, facturation, pays)
    .filter(compte)
    .map((vente, rang) => {
      const montants = montantsDe(vente, estSociete)
      return {
        cle: `f${rang}`, jour: vente.jour ?? '', piece: numeroDe(vente.doc), client: vente.client, travaux: (vente.doc.docTitle ?? '').trim(),
        ...montants, avecTva: auRegimeDeLaTva(vente.doc, montants), etat: vente.etat, reste: restes.get(vente.doc),
      }
    })
    .sort(recentesDAbord)
}

/** Rendez-vous terminés de l'Agenda, le plus récent d'abord : payés à la fin, au prix que le client a lu. */
export function ventesDesRendezVous(bookings: readonly Booking[], fiche: Artisan): VenteComptable[] {
  return bookings
    .filter(({ status, booking_date }) => status === 'completed' && booking_date)
    .map((rdv) => ({
      cle: rdv.id, jour: rdv.booking_date ?? '', piece: '', client: coordonneesDeLaNote(rdv.notes).nom, travaux: rdv.services?.name ?? '',
      ht: montantHorsTaxe(rdv, fiche), ttc: rdv.price_ttc || 0, avecTva: tauxTvaCatalogue(fiche) > 0, etat: 'encaissee' as const, tvaInconnue: false,
    }))
    .sort(recentesDAbord)
}

/**
 * Un artisan facture-t-il la TVA ce jour-là ? Ses factures le disent. Une seule de l'année avec TVA, et il la facture depuis
 * le 1er janvier ; s'il a commencé l'année sans elle, depuis la dernière facture sans TVA d'avant. Une année sans facture suit
 * celle d'avant ; sans aucune facture, `parDefaut`.
 */
export function regimeDeTva(factures: readonly VenteComptable[], parDefaut: boolean): (jour: string) => boolean {
  // Ne disent rien : une facture annulée par un avoir, cet avoir, et une facture sans détail.
  const parDate = factures
    .filter(({ jour, etat, avecTva, tvaInconnue }) => jour !== '' && etat !== 'deduite' && etat !== 'soldee' && (avecTva || !tvaInconnue))
    .sort((a, b) => a.jour.localeCompare(b.jour))

  /** Dernier jour sans TVA de cette année : '' s'il n'y en a aucun, `null` si elle est sans TVA jusqu'au bout. */
  const dernierJourSans = (annee: string): string | null => {
    const avant = parDate.filter(({ jour }) => jour < annee).at(-1)?.avecTva
    const deLAnnee = parDate.filter(({ jour }) => jour.startsWith(annee))
    if (deLAnnee.length === 0) return (avant ?? parDefaut) ? '' : null
    const premiere = deLAnnee.findIndex(({ avecTva }) => avecTva)
    if (premiere === -1) return null
    return premiere === 0 || avant ? '' : deLAnnee[premiere - 1].jour
  }

  const parAnnee = new Map<string, string | null>()
  return (jour) => {
    const annee = jour.slice(0, 4)
    if (!parAnnee.has(annee)) parAnnee.set(annee, dernierJourSans(annee))
    const limite = parAnnee.get(annee) ?? null
    return limite !== null && jour > limite
  }
}
