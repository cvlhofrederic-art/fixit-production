// Bilan de la Comptabilité intelligente refait à part, sur deux cents sociétés tirées au sort : rien du calcul ci-dessous ne
// vient du code relu. Le jour est le mercredi 20 février 2030 ; les chantiers en cours évitent les jours fériés des deux pays.

import { describe, expect, it } from 'vitest'
import { bilanDeLaSociete, type Bilan } from '@/components/dashboard/final/contabilidade-ia/bilan'
import { lignesDesCharges } from '@/components/dashboard/final/contabilidade-ia/charges'
import { lignesDesChantiers } from '@/components/dashboard/final/contabilidade-ia/lignes'
import { chiffrerMembre, societeEmployeur, type Membre } from '@/lib/btp/equipes'
import type { FacturePainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { ligneRentabilite } from '../helpers/compta-btp'

const JOUR = 86_400_000
const AUJOURDHUI = '2030-02-20'
const enJours = (cle: string): number => Date.parse(`${cle}T00:00:00Z`) / JOUR
const cleDuJour = (jour: number): string => new Date(jour * JOUR).toISOString().slice(0, 10)

/** Tirage répétable : la même graine donne la même société. */
function tirage(graine: number) {
  let etat = graine * 7919 + 17
  const suivant = (): number => {
    etat = (etat * 48271) % 2147483647
    return etat / 2147483647
  }
  const entre = (min: number, max: number): number => Math.floor(min + suivant() * (max - min + 1))
  return { entre, euros: (max: number) => entre(0, max * 100) / 100, parmi: <T,>(choix: readonly T[]): T => choix[entre(0, choix.length - 1)] }
}

type Tirage = ReturnType<typeof tirage>
interface Chantier { id: string; client: string; statut: string; budget: number; debut: string; fin: string; equipe: number; materiaux: number; autres: number }
interface Facture { chantier?: string; client: string; statut: string; date: string; numero: string; annuleParAvoir?: string; lignes: { ht: number; taux: number }[] }

const DATES: Readonly<Record<string, (t: Tirage) => [string, string]>> = {
  'En cours': ({ entre }) => [cleDuJour(enJours('2030-01-02') + entre(0, 40)), cleDuJour(enJours('2030-02-12') + entre(0, 17))],
  Terminé: ({ entre }) => { const debut = enJours('2028-06-01') + entre(0, 560); return [cleDuJour(debut), cleDuJour(debut + entre(0, 50))] },
  'En attente': ({ entre }) => { const debut = enJours('2030-01-20') + entre(0, 90); return [cleDuJour(debut), cleDuJour(debut + entre(1, 60))] },
  Annulé: () => ['2029-03-01', '2029-04-01'],
}

function societeAuHasard(graine: number) {
  const t = tirage(graine)
  const pays = t.parmi(['FR', 'PT'] as const)
  const chantiers = Array.from({ length: t.entre(0, 6) }, (_, i): Chantier => {
    const statut = t.parmi(['En cours', 'En cours', 'Terminé', 'Terminé', 'En attente', 'Annulé'])
    const [debut, fin] = DATES[statut](t)
    return { id: `c-${i}`, client: `Client ${t.entre(1, 4)}`, statut, budget: t.parmi([0, t.euros(90000)]), debut, fin, equipe: t.euros(9000), materiaux: t.euros(9000), autres: t.parmi([0, t.euros(3000)]) }
  })
  const tauxPossibles = pays === 'FR' ? [20, 10, 5.5, 0] : [23, 13, 6, 0]
  const factures: Facture[] = []
  for (let i = 0; i < t.entre(0, 7); i += 1) {
    const lignes = Array.from({ length: t.entre(1, 3) }, () => ({ ht: t.euros(20000), taux: t.parmi(tauxPossibles) }))
    const facture: Facture = {
      chantier: t.parmi([undefined, chantiers[0]?.id, 'c-ailleurs']), client: `Client ${t.entre(1, 4)}`, statut: t.parmi(['envoye', 'payee', 'brouillon', 'annule']),
      date: `${t.parmi([2029, 2030])}-01-${t.entre(10, 28)}`, numero: `N-${i}`, lignes,
    }
    factures.push(facture)
    // Un avoir d'une partie des travaux ; celui d'une facture annulée ne compte pas plus qu'elle.
    if (t.entre(1, 4) === 1) factures.push({ ...facture, statut: 'envoye', date: '2030-02-01', numero: `A-${i}`, annuleParAvoir: facture.numero, lignes: [{ ht: -Math.abs(lignes[0].ht), taux: lignes[0].taux }] })
  }
  const depenses = Array.from({ length: t.entre(0, 5) }, () => ({ montant: t.euros(4000), date: `${t.parmi([2029, 2030])}-02-03` }))
  const charges = Array.from({ length: t.entre(0, 5) }, () => ({ montant: t.euros(2000), mois: t.parmi([1, 3, 12]) }))
  return { pays, chantiers, factures, depenses, charges, salaire: t.parmi([null, 0, t.entre(500, 5000)]), taux: t.parmi([null, 0, t.entre(10, 60)]), amortissements: t.parmi([null, 0, t.euros(900)]) }
}
type Societe = ReturnType<typeof societeAuHasard>

// ── Le calcul à part ─────────────────────────────────────────────────────────

const joursOuvres = (depuis: string, jusque: string): number => {
  let compte = 0
  for (let jour = enJours(depuis); jour <= enJours(jusque); jour += 1) if (![0, 6].includes(new Date(jour * JOUR).getUTCDay())) compte += 1
  return compte
}
function avancement({ statut, debut, fin }: Chantier): number {
  if (statut !== 'En cours') return statut === 'Terminé' ? 1 : 0
  if (AUJOURDHUI > fin) return 1
  return Math.round((joursOuvres(debut, '2030-02-19') / joursOuvres(debut, fin)) * 100) / 100
}
const total = (montants: readonly number[]): number => montants.reduce((s, montant) => s + montant, 0)
const TRANCHES = { FR: [42500, 0.15, 0.25], PT: [50000, 0.15, 0.17] } as const

function aLaMain({ pays, chantiers, factures, depenses, charges, salaire, taux, amortissements }: Societe) {
  const annulees = new Set(factures.filter(({ statut }) => statut === 'annule').map(({ numero }) => numero))
  const comptees = factures.filter(({ statut, annuleParAvoir }) => !['annule', 'brouillon'].includes(statut) && !annulees.has(annuleParAvoir ?? ''))
  const vivants = chantiers.filter(({ statut }) => statut !== 'Annulé')
  const chantierDe = ({ chantier, client }: Facture): string | undefined => {
    if (chantier) return vivants.find(({ id }) => id === chantier)?.id
    const siens = vivants.filter((candidat) => candidat.client === client)
    return siens.length === 1 ? siens[0].id : undefined
  }
  const chiffres = vivants.map((chantier) => {
    const emises = total(comptees.filter((facture) => chantierDe(facture) === chantier.id).flatMap(({ lignes }) => lignes.map(({ ht }) => ht)))
    return { ...chantier, facture: Math.max(emises, chantier.budget * avancement(chantier)), cout: chantier.equipe + chantier.materiaux + chantier.autres }
  })
  const retenus = chiffres.filter(({ facture, cout }) => facture > 0 || cout > 0)
  const facture = total(retenus.map((chantier) => chantier.facture))
  const cout = total(retenus.map((chantier) => chantier.cout))
  const premier = Math.min(enJours(AUJOURDHUI), ...retenus.map(({ debut }) => enJours(debut)))
  const mois = Math.max(1, Math.round((enJours(AUJOURDHUI) - premier) / 3.044) / 10)
  const fixes = total(charges.map((charge) => charge.montant / charge.mois))
  const parMois = coutDuGerant(pays, salaire, taux) + Math.round(fixes * 100) / 100 + (amortissements ?? 0)
  const imposable = facture - cout - parMois * mois
  const [seuil, reduit, normal] = TRANCHES[pays]
  const impot = Math.round(Math.max(0, Math.min(imposable, seuil)) * reduit + Math.max(0, imposable - seuil) * normal)
  const taxeDe = ({ lignes }: Facture): number =>
    total([...new Set(lignes.map((ligne) => ligne.taux))].map((lu) => Math.round(total(lignes.filter((ligne) => ligne.taux === lu).map(({ ht }) => ht)) * lu) / 100))
  const taxe = total(comptees.filter(({ date }) => date.startsWith('2030')).map((candidate) => taxeDe(candidate)))
    - total(depenses.filter(({ date }) => date.startsWith('2030')).map(({ montant }) => montant * (pays === 'FR' ? 0.2 : 0.23)))
  return { chantiers: chiffres, facture, cout, mois, parMois, imposable, impot, net: imposable - impot, taxe, structure: structureALaMain(chiffres, fixes) }
}

/** SARL : cotisations sur le net, comptées comme le logiciel les compte. Lda : brut par l'employé à 11 %, puis la part patronale. */
function coutDuGerant(pays: 'FR' | 'PT', salaire: number | null, taux: number | null): number {
  if (salaire === null) return 0
  if (pays === 'FR') return salaire + 2 * Math.round(salaire * ((taux ?? 45) / 100))
  const brut = Math.round(salaire / 0.89)
  return brut + Math.round(brut * ((taux ?? 23.75) / 100))
}

/** Charges fixes de la période ÷ ce que chaque chantier commencé y a produit, étalé sur sa durée jusqu'à aujourd'hui. */
function structureALaMain(chantiers: readonly (Chantier & { facture: number })[], fixes: number): number | null {
  const jour = enJours(AUJOURDHUI)
  const commences = chantiers.filter(({ statut, debut }) => statut !== 'En attente' || enJours(debut) <= jour)
  const premier = Math.min(...commences.map(({ debut }) => enJours(debut)))
  const depuis = Math.max(enJours('2029-02-20'), premier)
  const produit = total(commences.map(({ debut, fin, statut, facture }) => {
    const [d, f] = [enJours(debut), statut === 'En cours' ? jour : Math.min(enJours(fin), jour)]
    if (f <= d) return d >= depuis && d <= jour ? facture : 0
    return facture * Math.max(0, Math.min(f, jour) - Math.max(d, depuis)) / (f - d)
  }))
  if (produit <= 0) return null
  const mois = premier <= enJours('2029-02-20') ? 12 : Math.max(1, jour - depuis) / (365.25 / 12)
  return (fixes * mois * 100) / produit
}

// ── Le code relu ─────────────────────────────────────────────────────────────

function parLeLogiciel({ pays, chantiers, factures, depenses, charges, salaire, taux, amortissements }: Societe) {
  const aujourdhui = new Date(2030, 1, 20)
  const documents = factures.map(({ chantier, client, statut, date, numero, annuleParAvoir, lignes }) => ({
    id: numero, docType: 'facture', docNumber: numero, status: statut, docDate: date, clientName: client, chantierId: chantier, parentInvoiceNumber: annuleParAvoir,
    factureSubType: annuleParAvoir ? 'avoir' : undefined, lines: lignes.map(({ ht, taux: tvaRate }, id) => ({ id, qty: 1, priceHT: ht, totalHT: ht, tvaRate })),
  })) as unknown as FacturePainel[]
  const vue = chantiers.map(({ id, client, statut, budget, debut, fin, equipe, materiaux, autres }) => ligneRentabilite({
    chantier_id: id, titre: id, client, statut, budget, date_debut: debut, date_fin: fin, cout_main_oeuvre_brut: equipe, cout_charges_patronales: 0, cout_indemnites: 0,
    cout_main_oeuvre_total: equipe, total_materiaux: materiaux, total_autres: autres, total_depenses: materiaux + autres, cout_total: equipe + materiaux + autres,
  }))
  const achats = depenses.map(({ montant, date }, i) => ({ id: `d-${i}`, amount: montant, date, category: 'materiaux' })) as unknown as DepenseObra[]
  const lignes = lignesDesChantiers({ vue, obras: [], numeros: new Map(), couleurs: new Map(), depenses: achats, documents, aujourdhui, paysSociete: pays })
  const forme = pays === 'FR' ? 'sarl' : 'lda'
  const reglages = {
    country: pays, company_type: forme, statut_juridique: forme, regime_tva: 'reel_normal', salaire_patron_type: 'net', salaire_patron_mensuel: salaire,
    taux_cotisations_patron: taux, amortissements_mensuels: amortissements, objectif_marge_pct: null, frais_fixes_mensuels: [],
  } as unknown as BTPSettings
  const frequences: Readonly<Record<number, string>> = { 1: 'mensuel', 3: 'trimestriel', 12: 'annuel' }
  const bilan = bilanDeLaSociete({
    lignes, documents, depenses: achats, depensesRecentes: achats, reglages, reglagesEnregistres: true, pays, aujourdhui,
    charges: lignesDesCharges(charges.map(({ montant, mois }, i) => ({ id: `f-${i}`, label: '', montant, frequence: frequences[mois], categorie: 'autre' }))),
  })
  return { lignes, bilan }
}

type Lu<T> = Exclude<T, string | null>
const lu = <T,>(donnee: T): Lu<T> => {
  if (typeof donnee === 'string' || donnee === null) throw new Error(`donnée absente : ${String(donnee)}`)
  return donnee as Lu<T>
}
const resume = (bilan: Bilan) => ({
  facture: lu(bilan.totaux).facture, cout: lu(bilan.totaux).cout, mois: lu(bilan.mois), parMois: lu(bilan.parMois).total,
  imposable: lu(bilan.impot).imposable, impot: lu(bilan.impot).montant, net: lu(bilan.impot).net, taxe: lu(bilan.taxe),
})

/** Un centime par montant additionné, un euro pour l'impôt : l'écart de deux façons d'arrondir. */
const ECARTS = { facture: 0.05, cout: 0.05, mois: 0.0001, parMois: 0.02, imposable: 0.5, impot: 1, net: 1.5, taxe: 0.1 } as const

describe('deux cents sociétés au hasard', () => {
  it.each(Array.from({ length: 200 }, (_, i) => i + 1))('société %i', (graine) => {
    const societe = societeAuHasard(graine)
    const attendu = aLaMain(societe)
    const { lignes, bilan } = parLeLogiciel(societe)
    for (const chantier of attendu.chantiers) {
      const ligne = lignes.find(({ id }) => id === chantier.id)
      expect(ligne?.facture).toBeCloseTo(chantier.facture, 1)
      expect(ligne?.cout).toBeCloseTo(chantier.cout, 2)
      if (chantier.facture > 1) expect(ligne?.marge).toBeCloseTo(((chantier.facture - chantier.cout) / chantier.facture) * 100, 0)
    }
    expect(lignes).toHaveLength(attendu.chantiers.length)
    const rendu = resume(bilan)
    for (const cle of Object.keys(ECARTS) as (keyof typeof ECARTS)[]) expect(Math.abs(rendu[cle] - attendu[cle]), cle).toBeLessThanOrEqual(ECARTS[cle])
    const { taux } = lu(bilan.structure)
    if (attendu.structure === null) expect(taux).toBeNull()
    else expect(Math.abs((taux ?? Number.NaN) - attendu.structure)).toBeLessThanOrEqual(0.01 + attendu.structure * 0.001)
  })
})

describe('impôt aux seuils des tranches', () => {
  const impot = (pays: 'FR' | 'PT', imposable: number) => {
    const { bilan } = parLeLogiciel({
      pays, factures: [], depenses: [], charges: [], salaire: null, taux: null, amortissements: null,
      chantiers: [{ id: 'c-0', client: '', statut: 'Terminé', budget: imposable, debut: '2030-01-07', fin: '2030-01-31', equipe: 0, materiaux: 0, autres: 0 }],
    })
    return lu(bilan.impot).montant
  }
  it('France : 15 % jusqu’à 42 500 €, 25 % au-delà', () => expect([42499, 42500, 42504, 100000].map((montant) => impot('FR', montant))).toEqual([6375, 6375, 6376, 20750]))
  it('Portugal en 2030 : taux réduit jusqu’à 50 000 €, taux général de l’année au-delà', () => expect([50000, 50100, 100000].map((montant) => impot('PT', montant))).toEqual([7500, 7517, 16000]))
})

describe('coût d’une personne', () => {
  /** En pourcentage du brut. France : congés payés, intempéries, prévoyance, OPPBTP ; Portugal : assurance accidents. */
  const CAISSES = { FR: [19.8, 0.68, 1.5, 0.11], PT: [2] }
  /** Brut par la part salariale, part patronale, charges propres au BTP, primes ; l'heure sur 52 semaines, la journée avec ses indemnités. */
  const aPart = (net: number, salariales: number, patronales: number, caisses: readonly number[], heures: number, prime: number, indemnites: number) => {
    const brut = Math.round(net / (1 - salariales / 100))
    const mois = brut + Math.round((brut * patronales) / 100) + total(caisses.map((taux) => Math.round((brut * taux) / 100))) + prime
    const heure = Math.round((mois / ((heures * 52) / 12)) * 100) / 100
    return [heure, Math.round(((heure * heures) / 5 + indemnites) * 100) / 100]
  }
  it.each(['FR', 'PT'] as const)('%s : cent personnes au hasard, au centime', (pays) => {
    const employeur = societeEmployeur({ country: pays, company_type: pays === 'FR' ? 'sarl' : 'lda' })
    for (let graine = 1; graine <= 100; graine += 1) {
      const t = tirage(graine)
      const [net, salariales, patronales, heures, prime, repas, trajet] = [t.entre(700, 4000), t.entre(8, 25), t.entre(15, 50), t.parmi([20, 35, 39, 40]), t.entre(0, 300), t.entre(0, 15), t.entre(0, 12)]
      const membre = { salaire_net_mensuel: net, charges_salariales_pct: salariales, charges_patronales_pct: patronales, heures_hebdo: heures, prime_mensuelle: prime, panier_repas_jour: repas, indemnite_trajet_jour: trajet } as Membre
      const { coutReelH, coutReelJour } = chiffrerMembre(membre, employeur)
      const [heure, jour] = aPart(net, salariales, patronales, CAISSES[pays], heures, prime, repas + trajet)
      expect(Math.abs(coutReelH - heure)).toBeLessThanOrEqual(0.011)
      expect(Math.abs(coutReelJour - jour)).toBeLessThanOrEqual(0.09)
    }
  })
})
