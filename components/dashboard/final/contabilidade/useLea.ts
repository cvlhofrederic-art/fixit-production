import { useAgentComptable } from '@/hooks/dashboard/useAgentComptable'
import { compte, deLaPeriode, depensesHT, parMois, repartir, totalDesVentes, type DepenseComptable, type Vente } from '@/lib/btp/contabilidade'
import type { Country } from '@/lib/config/companyTypes'
import { numeroDe } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import { sumMoney } from '@/lib/money'
import type { Artisan } from '@/lib/types'
import { estManque } from '../commun/manque'
import { genreEnMots } from './mots'
import type { Contabilidade } from './useContabilidade'

interface EntreeContexte {
  ventes: readonly Vente[]
  depenses: readonly DepenseComptable[]
  pays: Country
  aujourdhui: Date
  artisan: Artisan
}

/**
 * Chiffres joints à chaque question, dans la forme qu'attend `/api/comptable-ai` : les ventes y prennent la place des
 * interventions, et chaque dépense est hors taxe, comme à l'écran. Les totaux sont ceux de l'année en cours.
 */
export function contexteDeLea({ ventes, depenses, pays, aujourdhui, artisan }: EntreeContexte, isPt: boolean): Record<string, unknown> {
  const annee = aujourdhui.getFullYear()
  const comptees = ventes.filter(compte)
  const deLAnnee = deLaPeriode(comptees, { annee })
  const sorties = deLaPeriode(depenses, { annee })
  const { ht, tva, ttc } = totalDesVentes(deLAnnee)
  const mois = parMois(comptees, annee, (vente) => vente.ht)
  const inconnue = isPt ? '(IVA desconhecido)' : '(TVA inconnue)'
  const horsTaxe = isPt ? 'valor sem IVA' : 'montant hors taxe'
  return {
    country: pays, locale: isPt ? 'pt' : 'fr', legalForm: artisan.legal_form || undefined, orgRole: 'pro_societe',
    annualCA: ttc ?? undefined, annualCAHT: ht, tvaCollectee: tva ?? undefined, factureLaTva: true, completedCount: deLAnnee.length,
    avgMonthlyCA: ttc === null ? undefined : ttc / (aujourdhui.getMonth() + 1),
    totalExpenses: depensesHT(sorties),
    expenseCategories: Object.fromEntries(repartir(sorties, ({ categorie }) => categorie, (depense) => depense.ht).map(({ nom, montant }) => [nom, montant])),
    quarterData: [0, 3, 6, 9].map((debut) => sumMoney(mois.slice(debut, debut + 3))),
    allBookings: comptees.map((vente) => ({
      status: 'completed', booking_date: vente.jour, clientName: vente.client, price_ht: vente.ht,
      // Sans TTC, la route en écrirait un de 0 € : le montant hors taxe en tient lieu, et le nom de la vente le dit.
      price_ttc: vente.ttc ?? vente.ht, serviceName: [genreEnMots(vente.genre, isPt), numeroDe(vente.doc), vente.ttc === null && inconnue].filter(Boolean).join(' '),
    })),
    // La note d'une dépense de chantier peut nommer un salarié : elle ne part pas.
    allExpenses: depenses.map(({ jour, categorie, description, notes, ht: montant, chantier }) => ({
      date: jour ?? '', category: categorie, label: description, amount: montant, notes: [horsTaxe, chantier === undefined && notes].filter(Boolean).join(' · '),
    })),
    // La paie n'est pas connue de cet écran : rien n'est deviné.
    teamPayroll: [], masseSalariale: 0,
  }
}

/** Conversation avec Léa, tenue par l'écran : elle survit au changement d'onglet. */
export function useLea({ ventes, depensesDe, depensesLues, pays, aujourdhui }: Contabilidade, artisan: Artisan) {
  const locale = useLocale()
  const annee = aujourdhui.getFullYear()
  const deLAnnee = depensesDe({ annee })
  /** Factures de l'année dont la TVA est inconnue : le chiffre d'affaires TTC manque alors à ses réponses. */
  const sansTva = estManque(ventes) ? 0 : totalDesVentes(deLaPeriode(ventes, { annee })).sansTva
  const complets = !estManque(ventes) && !estManque(deLAnnee) && sansTva === 0
  const financialContext = complets ? contexteDeLea({ ventes, depenses: depensesLues, pays, aujourdhui, artisan }, locale === 'pt') : {}
  const conversation = useAgentComptable({ financialContext, locale })
  // Sans tous les chiffres, elle répondrait sur des totaux faux.
  const manque = [ventes, deLAnnee].find(estManque)
  return { ...conversation, manque, sansTva }
}

export type ConversationAvecLea = ReturnType<typeof useLea>
