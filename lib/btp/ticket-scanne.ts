/**
 * Ticket de caisse scanné avec Fixy par une société BTP (components/common/ReceiptScanner.tsx) : ses articles ouvrent un
 * nouveau devis, dans le tableau des matériaux, comme l'import d'une facture fournisseur. Jusqu'au 28/12/2026, Fixy les
 * annonçait prêts et les rangeait dans le navigateur sous une clé qu'aucun écran ne lisait : le devis n'en recevait rien.
 */
import { mapCatalogueUnit } from '@/lib/btp/editeur-devis'
import type { LignePreremplie } from '@/lib/devis-prerempli'
import { montantNetLigne } from '@/lib/remise-commerciale'

/**
 * Un ticket de caisse porte des prix TTC ; la lecture (/api/receipt-scan) rend pourtant les prix hors taxes quand ils y
 * figurent (facture de magasin). Vrai si la somme des articles retombe, à 1 % près, sur le total HT lu et pas sur le total TTC.
 */
export function prixDuTicketHorsTaxes(ticket: { lines: readonly { totalPrice: number }[]; totalHT?: unknown; totalTTC?: unknown }): boolean {
  const somme = ticket.lines.reduce((total, { totalPrice }) => total + totalPrice, 0)
  const retombeSur = (total: unknown) => Number(total) > 0 && Math.abs(somme - Number(total)) <= somme * 0.01
  return retombeSur(ticket.totalHT) && !retombeSur(ticket.totalTTC)
}

/** Article retenu dans la fenêtre du scan ; `priceHT` est le prix de revente hors taxes qu'elle affiche, marge comprise. */
export interface ArticleDuTicket {
  description: string
  qty: number
  unit: string
  priceHT: number
}

/**
 * Lignes de matériaux du devis, au taux `tauxTva` des documents de la société, au prix montré dans la fenêtre du scan
 * (repère `memePrixSansTva`, lib/devis-prerempli.ts). Une unité que le formulaire ne connaît pas devient « u ».
 */
export function materiauxDuTicket(articles: readonly ArticleDuTicket[], tauxTva: number): LignePreremplie[] {
  return articles.map(({ description, qty, unit, priceHT }, rang) => ({
    id: rang + 1,
    description,
    qty,
    unit: mapCatalogueUnit(unit),
    priceHT,
    tvaRate: tauxTva,
    totalHT: montantNetLigne(qty, priceHT),
    memePrixSansTva: true,
  }))
}

const MOTS = {
  fr: {
    titre: 'Ticket scanné', deuxPoints: ' :', horsTaxe: 'HT', total: 'Total HT (avec marge) :',
    suite: "Un nouveau devis s'ouvre avec ces articles, dans le tableau des matériaux. Vérifiez-le, puis enregistrez-le.",
  },
  pt: {
    titre: 'Talão digitalizado', deuxPoints: ':', horsTaxe: 's/ IVA', total: 'Total s/ IVA (com margem):',
    suite: 'Vai abrir-se um novo orçamento com estes artigos, na tabela de materiais. Verifique-o e guarde-o.',
  },
}

/** Réponse de Fixy après le scan : articles retenus, total et devis qui s'ouvre (Fixy lit les ** comme du gras). */
export function annonceDuTicket(articles: readonly ArticleDuTicket[], magasin: string | undefined, isPt: boolean): string {
  const mots = isPt ? MOTS.pt : MOTS.fr
  const langue = isPt ? 'pt-PT' : 'fr-FR'
  const euros = new Intl.NumberFormat(langue, { style: 'currency', currency: 'EUR' })
  const lignes = articles.map(({ description, qty, priceHT }) => `• ${description} (x${qty.toLocaleString(langue)})${mots.deuxPoints} ${euros.format(priceHT)} ${mots.horsTaxe}`)
  const total = articles.reduce((somme, { qty, priceHT }) => somme + montantNetLigne(qty, priceHT), 0)
  const titre = magasin ? `${mots.titre} (${magasin})` : mots.titre
  return [`📋 **${titre}**`, lignes.join('\n'), `**${mots.total} ${euros.format(total)}**`, mots.suite].join('\n\n')
}
