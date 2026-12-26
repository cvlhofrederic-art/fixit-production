/**
 * Appels d'offres d'une société BTP et leurs métrés (« concursos », « mapas de quantidades ») : un dossier, ses lots
 * chiffrés, sa date de remise. Logique pure, partagée par l'écran actuel et par le design final.
 */

import type { Country } from '@/lib/config/companyTypes'

/** Statuts d'un appel d'offres, dans l'ordre où ils se suivent d'habitude ; on peut aussi revenir en arrière. */
export const STATUTS_CONCURSO = ['en_cours', 'soumis', 'gagné', 'perdu'] as const
export type StatutConcurso = (typeof STATUTS_CONCURSO)[number]

export interface LotDuMetre {
  numero: string
  designation: string
  montantHT: number
}

/** Appel d'offres, tel que useBTPData le rend. */
export interface Concurso {
  id: string
  titre: string
  client: string
  /** Jour de remise, AAAA-MM-JJ. */
  dateRemise: string
  montantEstime: number
  statut: StatutConcurso
  lots: LotDuMetre[]
}

/** Fin de la référence affichée d'un appel d'offres ; elle n'est enregistrée nulle part. */
export const numeroDuConcurso = (id: string): string => id.slice(-6)
export const referenceDuConcurso = (id: string): string => `AO-${numeroDuConcurso(id)}`

/** Taux normal sur la valeur ajoutée du pays de la société, et le nom de cette taxe dans le pays. */
export function taxeDuPays(pays: Country): { taux: number; nom: string } {
  return pays === 'PT' ? { taux: 0.23, nom: 'IVA' } : { taux: 0.20, nom: 'TVA' }
}

/** Montant sans arrondi : l'affichage arrondit. */
export const totalDesLots = (lots: readonly LotDuMetre[]): number => lots.reduce((s, l) => s + l.montantHT, 0)

// ── Fichier exporté ──────────────────────────────────────────────────────────

/** Métré en texte, dans la langue de l'écran et au taux du pays de la société. */
export function texteDuMetre(a: Concurso, pays: Country, isPt: boolean): string {
  const dateLocale = isPt ? 'pt-PT' : 'fr-FR'
  const { taux: tauxTVA, nom: tvaTxt } = taxeDuPays(pays)
  const dateRemise = a.dateRemise ? new Date(a.dateRemise).toLocaleDateString(dateLocale) : ''
  const total = totalDesLots(a.lots)
  return isPt
    ? `Mapa de quantidades: ${a.titre}\nCliente: ${a.client}\nData de entrega: ${dateRemise}\n\n${a.lots.map(l => `LOTE ${l.numero}: ${l.designation.substring(0, 40).padEnd(40)} ${l.montantHT.toLocaleString(dateLocale)} € s/ IVA`).join('\n')}\n\nTOTAL s/ IVA: ${total.toLocaleString(dateLocale)} €\n${tvaTxt} ${(tauxTVA * 100).toFixed(0)}%: ${(total * tauxTVA).toLocaleString(dateLocale)} €\nTOTAL c/ IVA: ${(total * (1 + tauxTVA)).toLocaleString(dateLocale)} €`
    : `DPGF — ${a.titre}\nClient : ${a.client}\nDate remise : ${dateRemise}\n\n${a.lots.map(l => `LOT ${l.numero} — ${l.designation.substring(0, 40).padEnd(40)} ${l.montantHT.toLocaleString(dateLocale)} € HT`).join('\n')}\n\nTOTAL HT : ${total.toLocaleString(dateLocale)} €\n${tvaTxt} ${(tauxTVA * 100).toFixed(0)}% : ${(total * tauxTVA).toLocaleString(dateLocale)} €\nTOTAL TTC : ${(total * (1 + tauxTVA)).toLocaleString(dateLocale)} €`
}

export const fichierDuMetre = (a: Concurso, isPt: boolean): string => `${isPt ? 'Mapa_de_quantidades' : 'DPGF'}_${a.titre.replace(/\s+/g, '_')}.txt`
