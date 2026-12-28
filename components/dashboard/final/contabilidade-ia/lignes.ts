import { dateDeCle } from '@/lib/agenda/dates'
import { chiffrerChantier, postesDuChantier, type LigneRentabilite } from '@/lib/btp/compta-btp'
import { avecLesContasDeLObra } from '@/lib/btp/contas-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { jourDe, somme, type FacturePainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import { caParChantier } from '@/lib/rentabilite/ca-chantier'
import { decrireChantier, type Chantier } from '../commun/chantier'
import { nomCourt } from '../commun/formats'
import type { Obra } from '../commun/useObras'

/** Un chantier du tableau. `null` : la valeur ne se connaît pas, ce n'est pas un zéro. */
export interface LigneCompta {
  id: string
  numero?: string
  titre: string
  statut: Chantier['statut']
  couleur?: string
  avancement: number | null
  /** Seulement d'après sa fiche : elle seule dit s'il s'est arrêté. */
  enRetard: boolean
  debut: Date | null
  fin: Date | null
  /** Son début ou, sans date, la création de sa fiche : la règle de Rentabilité pour la durée des charges fixes. */
  depuis: Date | null
  /** Il a rapporté ou coûté quelque chose : il se montre et compte dans les totaux. */
  chiffre: boolean
  /** Ce que le chantier a rapporté à ce jour, hors taxes. */
  facture: number | null
  mainDOeuvre: number
  charges: number
  indemnites: number
  /** Dépenses non lues en entier : elles manquent, et le coût avec elles. */
  materiaux: number | null
  carburant: number | null
  peages: number | null
  autres: number | null
  cout: number | null
  benefice: number | null
  /** En % de la facturation. */
  marge: number | null
  /** Sur 10, pour un chantier en cours ou terminé. */
  note: number | null
  joursPointes: number
  hommesJours: number
  parHommeJour: number | null
  perteParJour: number
}

/** Nombre rendu par la base, parfois en texte, ou absent. */
export function nombreSur(valeur: unknown): number {
  const lu = typeof valeur === 'string' ? Number.parseFloat(valeur) : valeur
  return typeof lu === 'number' && Number.isFinite(lu) ? lu : 0
}

/**
 * Facturation retenue : ses factures, ou son prix × son avancement s'il a produit davantage. Sans dates, un chantier en
 * cours n'a pas d'avancement : ses factures seules le chiffrent, et sans facture sa facturation est inconnue.
 */
export function facturationRetenue(emises: number | null, prix: number, avancement: number | null): number | null {
  if (emises === null) return null
  if (avancement !== null) return Math.max(emises, somme([(prix * avancement) / 100]))
  return emises === 0 && prix > 0 ? null : emises
}

export interface EntreeDesLignes {
  vue: readonly LigneRentabilite[]
  /** Fiches des chantiers ; vide pour un compte qui ne les voit pas : la vue en donne l'essentiel. */
  obras: readonly Obra[]
  numeros: ReadonlyMap<string, string>
  couleurs: ReadonlyMap<string, string>
  /** null : non lues en entier. La vue ne compte pas les factures de fournisseurs qu'elles portent : le coût est inconnu. */
  depenses: readonly DepenseObra[] | null
  /** null : non lues. La facturation est alors inconnue. */
  documents: readonly FacturePainel[] | null
  /** Liste coupée : un client a peut-être un autre chantier, ses factures ne se rattachent plus par son seul nom. */
  coupee?: boolean
  aujourdhui: Date
  paysSociete: PaysObra
}

const estUneLigne = (ligne: LigneRentabilite | null): ligne is LigneRentabilite => typeof ligne?.chantier_id === 'string'

/** Ce que la vue dit d'un chantier, sous la forme de sa fiche. */
const ficheDeLaVue = ({ chantier_id: id, titre, client, statut, budget, date_debut: dateDebut, date_fin: dateFin }: LigneRentabilite): Obra =>
  ({ id, titre, client, statut, budget, dateDebut, dateFin, equipe: '' })

const SANS_DEPENSES = { materiaux: null, carburant: null, peages: null, autres: null } as const

function postesLus(ligne: LigneRentabilite, depenses: readonly DepenseObra[]) {
  const { materiaux, carburant, peages, autres } = postesDuChantier(ligne, depenses)
  return { materiaux: nombreSur(materiaux), carburant, peages, autres: nombreSur(autres) }
}

const estNote = ({ statut }: Chantier): boolean => statut === 'En cours' || statut === 'Terminé'

/** Comme dans Rentabilité, un chantier annulé ne retient aucune facture, et ne rend pas ambigu le client qui n'en a qu'un autre. */
const ciblesDesFactures = (vue: readonly LigneRentabilite[], coupee: boolean) =>
  vue.filter(({ statut }) => statut !== 'Annulé').map(({ chantier_id: id, client }) => (coupee ? { id } : { id, client: String(client ?? '') }))

/** Factures qu'aucun chantier ne compte : leur client en a plusieurs, et elles ne disent pas lequel. */
export const facturesARattacher = (documents: readonly FacturePainel[], vue: readonly LigneRentabilite[]): number =>
  caParChantier(documents, ciblesDesFactures(vue.filter((ligne) => estUneLigne(ligne)), false)).facturesAmbigues

/** Chantiers de la société, hors annulés, du plus facturé au moins facturé. */
export function lignesDesChantiers({ vue, obras, numeros, couleurs, depenses, documents, coupee = false, aujourdhui, paysSociete }: EntreeDesLignes): LigneCompta[] {
  const brutes = vue.filter((ligne) => estUneLigne(ligne))
  const fiches = new Map(obras.map((obra) => [obra.id, obra]))
  const emises = documents && caParChantier(documents, ciblesDesFactures(brutes, coupee)).parChantier
  const ligneDe = (brute: LigneRentabilite): LigneCompta => {
    const ligne = depenses ? avecLesContasDeLObra(brute, depenses) : brute
    const chantier = decrireChantier(fiches.get(ligne.chantier_id) ?? ficheDeLaVue(ligne), { aujourdhui, paysSociete, numeros })
    const { id, numero, titre, statut, avancement, enRetard, debut, fin } = chantier
    const creation = statut === 'En attente' ? null : jourDe(chantier.fiche.created_at)
    const facture = facturationRetenue(emises && (emises.get(id) ?? 0), nombreSur(chantier.fiche.budget), avancement)
    const cout = depenses && nombreSur(ligne.cout_total)
    const benefice = facture === null || cout === null ? null : somme([facture, -cout])
    const marge = benefice !== null && facture ? (benefice / facture) * 100 : null
    const joursPointes = nombreSur(ligne.nb_jours_pointes)
    const hommesJours = nombreSur(ligne.nb_ouvriers) * joursPointes
    return {
      depuis: debut ?? (creation ? dateDeCle(creation) : null), chiffre: (facture ?? 0) > 0 || nombreSur(ligne.cout_total) > 0,
      id, numero, titre, statut, avancement, debut, fin, couleur: couleurs.get(id), enRetard: enRetard && fiches.has(id), facture, cout, benefice, joursPointes, hommesJours,
      mainDOeuvre: nombreSur(ligne.cout_main_oeuvre_brut), charges: nombreSur(ligne.cout_charges_patronales), indemnites: nombreSur(ligne.cout_indemnites),
      ...(depenses ? postesLus(ligne, depenses) : SANS_DEPENSES), marge,
      // Sans facturation, la règle de la note prendrait le prix entier.
      note: marge !== null && estNote(chantier) ? chiffrerChantier({ ...ligne, ca_reel: facture ?? 0, cout_total: cout ?? 0, benefice_net: benefice ?? 0 }).score : null,
      // Même diviseur que la vue, sur le bénéfice affiché à côté : celui de la vue compte le prix entier dès le premier jour.
      parHommeJour: benefice !== null && hommesJours > 0 ? benefice / hommesJours : null,
      perteParJour: nombreSur(ligne.perte_par_jour_retard),
    }
  }
  return brutes.map(ligneDe)
    .filter(({ statut }) => statut !== 'Annulé')
    .sort((a, b) => (b.facture ?? -1) - (a.facture ?? -1) || a.titre.localeCompare(b.titre))
}

/** « CH-003 · Façade », ou le nom seul quand le numéro n'est pas connu. */
export const chantierNomme = ({ numero, titre }: Pick<LigneCompta, 'numero' | 'titre'>, nom = nomCourt(titre)): string => (numero ? `${numero} · ${nom}` : nom)

export const coutDeLEquipe = ({ mainDOeuvre, charges, indemnites }: LigneCompta): number => somme([mainDOeuvre, charges, indemnites])

/** Totaux des chantiers dont la facturation est connue ; les autres fausseraient la marge. Coûts et marge ne valent que si les dépenses sont lues. */
export interface Totaux {
  lignes: readonly LigneCompta[]
  facture: number
  cout: number
  equipe: number
  materiaux: number
  trajets: number
  autres: number
  marge: number
  /** En % ; null si rien n'est facturé. */
  taux: number | null
}

export function totauxDes(toutes: readonly LigneCompta[]): Totaux {
  const lignes = toutes.filter(({ facture }) => facture !== null)
  const total = (montant: (ligne: LigneCompta) => number) => somme(lignes.map((ligne) => montant(ligne)))
  const facture = total((ligne) => ligne.facture ?? 0)
  const cout = total((ligne) => ligne.cout ?? 0)
  const marge = somme([facture, -cout])
  return {
    lignes, facture, cout, marge, taux: facture > 0 ? (marge / facture) * 100 : null,
    equipe: total(coutDeLEquipe), materiaux: total((ligne) => ligne.materiaux ?? 0), autres: total((ligne) => ligne.autres ?? 0),
    trajets: total(({ carburant, peages }) => (carburant ?? 0) + (peages ?? 0)),
  }
}
