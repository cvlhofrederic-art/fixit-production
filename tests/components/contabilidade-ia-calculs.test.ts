// Calculs de la Comptabilité intelligente du design final, sur des montants ronds : le jour est le mercredi 20 février 2030.

import { describe, expect, it } from 'vitest'
import { bilanDeLaSociete, siTout, type EntreeDuBilan } from '@/components/dashboard/final/contabilidade-ia/bilan'
import { lignesDesCharges, tauxDeStructure, totalDesCharges } from '@/components/dashboard/final/contabilidade-ia/charges'
import { anneeEntiere, chargesDuMois, estimerLImpot, moisDActivite, taxeAPayer } from '@/components/dashboard/final/contabilidade-ia/fiscalite'
import { facturationRetenue, facturesARattacher, lignesDesChantiers, nombreSur, totauxDes, type LigneCompta } from '@/components/dashboard/final/contabilidade-ia/lignes'
import { conseilsDe, tauxEcrit } from '@/components/dashboard/final/contabilidade-ia/mots'
import { coutDuGerant } from '@/lib/btp/compta-btp'
import type { FacturePainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { CHARGES, ligneRentabilite, REGLAGES } from '../helpers/compta-btp'

const AUJOURDHUI = new Date(2030, 1, 20)
const ligne = (plus: Partial<LigneCompta> = {}): LigneCompta => ({
  chiffre: true, depuis: plus.debut ?? new Date(2029, 5, 1),
  id: 'c-1', numero: 'CH-001', titre: 'Chantier Alpha', statut: 'En cours', avancement: 50, enRetard: false, debut: new Date(2029, 5, 1), fin: new Date(2030, 7, 1), facture: 10000,
  mainDOeuvre: 2000, charges: 900, indemnites: 100, materiaux: 2000, carburant: 0, peages: 0, autres: 1000, cout: 6000, benefice: 4000, marge: 40, note: 10,
  joursPointes: 10, hommesJours: 20, parHommeJour: 200, perteParJour: 300, ...plus,
})
const facture = (plus: object = {}) => ({
  id: 'x-1', docType: 'facture', docNumber: 'FACT-2030-001', status: 'envoye', docDate: '2030-01-31', lines: [{ id: 1, description: 'Travaux', qty: 1, priceHT: 1000, tvaRate: 20, totalHT: 1000 }], ...plus,
}) as unknown as FacturePainel
const depense = (amount: number, date: string) => ({ id: `d-${date}`, chantier_id: 'c-1', category: 'materiaux', amount, date }) as unknown as DepenseObra

describe('facturation retenue', () => {
  it.each([
    ['l’avancement dépasse les factures', 2000, 10000, 50, 5000], ['les factures dépassent l’avancement', 7000, 10000, 50, 7000],
    ['sans avancement, les factures', 3000, 10000, null, 3000], ['sans avancement ni facture : inconnue', 0, 10000, null, null],
    ['sans prix ni facture : zéro', 0, 0, null, 0], ['factures non lues : inconnue', null, 10000, 50, null],
  ])('%s', (_cas, emises, prix, avancement, attendu) => expect(facturationRetenue(emises, prix, avancement)).toBe(attendu))

  it('un chantier sans facturation connue sort des totaux avec ses coûts', () => {
    const totaux = totauxDes([ligne(), ligne({ id: 'c-2', facture: null, cout: 900 })])
    expect([totaux.facture, totaux.cout, totaux.marge, totaux.taux, totaux.lignes.length]).toEqual([10000, 6000, 4000, 40, 1])
  })

  it('un nombre abîmé vaut zéro', () => expect([nombreSur('12.5'), nombreSur('abc'), nombreSur(null), nombreSur(Infinity)]).toEqual([12.5, 0, 0, 0]))
})

describe('lignes des chantiers', () => {
  const lignes = (vue: Parameters<typeof ligneRentabilite>[0][], obras: object[] = [], depenses: DepenseObra[] | null = []) => lignesDesChantiers({
    vue: vue.map((brute) => ligneRentabilite(brute)), obras: obras as never, numeros: new Map(), couleurs: new Map(), depenses, documents: [], aujourdhui: AUJOURDHUI, paysSociete: 'FR',
  })

  it('un chantier annulé ne compte pas, même s’il a coûté', () => expect(lignes([{}, { chantier_id: 'c-2', statut: 'Annulé' }]).map(({ id }) => id)).toEqual(['c-1']))

  it('dépenses non lues : un chantier qui a coûté sans rien rapporter reste listé, son coût inconnu', () =>
    expect(lignes([{ budget: 0 }, { chantier_id: 'c-2', budget: 0, cout_total: 0 }], [], null)).toMatchObject([
      { id: 'c-1', facture: 0, cout: null, benefice: null, chiffre: true }, { id: 'c-2', facture: 0, cout: null, chiffre: false },
    ]))

  it('une note pour un chantier en cours ou terminé seulement', () =>
    expect(lignes(['En cours', 'Terminé', 'En attente'].map((statut, i) => ({ chantier_id: `c-${i}`, statut }))).map(({ statut, note }) => [statut, note !== null]))
      .toEqual(expect.arrayContaining([['En cours', true], ['Terminé', true], ['En attente', false]])))

  it('une facture de fournisseur rattachée au chantier compte dans ses coûts', () => {
    const conta = { ...depense(400, '2030-02-10'), category: 'autre', origine: 'conta' } as DepenseObra
    expect(Number(lignes([{}], [], [conta])[0].cout) - Number(lignes([{}])[0].cout)).toBe(400)
  })

  it('sans la fiche du chantier, le retard ne se dit pas : elle seule sait s’il est arrêté', () => {
    const fini = { date_fin: '2030-02-08' }
    const fiche = { id: 'c-1', titre: 'Chantier Alpha', statut: 'En cours', budget: 10000, dateDebut: '2030-01-07', dateFin: '2030-02-08', equipe: '' }
    expect([lignes([fini])[0].enRetard, lignes([fini], [fiche])[0].enRetard]).toEqual([false, true])
  })
})

describe('ce qui ne se chiffre pas', () => {
  const lignesDe = (documents: FacturePainel[], coupee: boolean, client = 'Client A', budget = 0) => lignesDesChantiers({
    vue: [ligneRentabilite({ budget, date_debut: '2030-02-20', client })], obras: [], numeros: new Map(), couleurs: new Map(), depenses: [], documents, coupee, aujourdhui: AUJOURDHUI, paysSociete: 'FR',
  })

  it('rien de facturé : pas de note, la règle prendrait le prix entier', () =>
    expect(lignesDe([], false)[0]).toMatchObject({ facture: 0, benefice: -4500, marge: null, note: null }))

  it('liste de chantiers coupée : une facture ne se rattache plus par le seul nom du client', () =>
    expect([false, true].map((coupee) => lignesDe([facture({ clientName: 'Client A' })], coupee)[0].facture)).toEqual([1000, 0]))
})

describe('même règle que Rentabilité', () => {
  const vue = [ligneRentabilite({ budget: 0 }), ligneRentabilite({ chantier_id: 'c-2', budget: 0, statut: 'Annulé' })]
  const sansChantier = facture({ clientName: 'Client A' })

  it('un chantier annulé ne rend pas ambigu le client qui n’en a qu’un autre', () => {
    const [premier] = lignesDesChantiers({ vue, obras: [], numeros: new Map(), couleurs: new Map(), depenses: [], documents: [sansChantier], aujourdhui: AUJOURDHUI, paysSociete: 'FR' })
    expect([premier.facture, facturesARattacher([sansChantier], vue)]).toEqual([1000, 0])
    expect(facturesARattacher([sansChantier], [vue[0], ligneRentabilite({ chantier_id: 'c-3' })])).toBe(1)
  })

  it('sans date de début, la création de la fiche ; en attente, elle ne dit rien', () => {
    const fiche = (statut: string) => ({ id: 'c-1', titre: 'Chantier Alpha', statut, budget: 0, dateDebut: '', dateFin: '', equipe: '', created_at: '2029-08-20T10:00:00Z' })
    const depuis = (statut: string) => lignesDesChantiers({
      vue: [vue[0]], obras: [fiche(statut)] as never, numeros: new Map(), couleurs: new Map(), depenses: [], documents: [], aujourdhui: AUJOURDHUI, paysSociete: 'FR',
    })[0].depuis
    expect([depuis('En cours'), depuis('En attente')]).toEqual([new Date(2029, 7, 20), null])
  })

  it('taux de structure : un chantier sans montant ouvre la période, un chantier non facturé rend le taux « au plus »', () => {
    const recent = ligne({ debut: new Date(2029, 10, 20), facture: 6000 })
    const muet = ligne({ id: 'c-2', debut: new Date(2029, 7, 20), facture: 0, cout: 0, chiffre: false })
    const inconnu = ligne({ id: 'c-3', debut: null, depuis: null, facture: null, benefice: null, marge: null })
    const [seul, avecMuet, avecInconnu] = [[recent], [recent, muet], [recent, inconnu]].map((lignes) => tauxDeStructure(100, lignes, AUJOURDHUI))
    expect([seul.mois, avecMuet.mois].map((mois) => Math.round(mois))).toEqual([3, 6])
    expect(avecMuet.taux).toBeCloseTo((seul.taux ?? 0) * (avecMuet.mois / seul.mois))
    expect([seul.sansFacturation, avecInconnu.sansFacturation]).toEqual([0, 1])
  })
})

describe('durée et charges', () => {
  it('mois d’activité : un au moins, une décimale, sans s’arrêter à douze', () => {
    expect(moisDActivite([], AUJOURDHUI)).toBe(1)
    expect(moisDActivite([new Date(2030, 1, 18), null], AUJOURDHUI)).toBe(1)
    expect(moisDActivite([new Date(2030, 0, 7)], AUJOURDHUI)).toBe(1.4)
    expect(moisDActivite([new Date(2028, 1, 20)], AUJOURDHUI)).toBe(24)
  })

  it('par jour ouvré : un mois en compte vingt-deux', () => expect(chargesDuMois(1500, 600, 100)).toEqual({ gerant: 1500, fixes: 600, amortissements: 100, total: 2200, parJour: 100 }))

  it('taux de structure : douze mois de charges, sur ce qui a été produit pendant ces mois', () => {
    // 1 100 € par mois ; un chantier d'un an et trois quarts, terminé il y a un mois, à cheval sur la période.
    const ancien = ligne({ statut: 'Terminé', debut: new Date(2028, 1, 20), fin: new Date(2029, 1, 20), facture: 50000 })
    const recent = ligne({ id: 'c-2', debut: new Date(2029, 8, 1), facture: 66000 })
    const structure = tauxDeStructure(totalDesCharges(lignesDesCharges(CHARGES)), [ancien, recent], AUJOURDHUI)
    expect([structure.mois, structure.charges, structure.caPeriode]).toEqual([12, 13200, 66000])
    expect(structure.taux).toBeCloseTo(20)
    expect(tauxDeStructure(1100, [], AUJOURDHUI).taux).toBeNull()
  })

  it('charges : triées, catégorie inconnue dans « autre », ligne sans identifiant écartée', () => {
    const lignes = lignesDesCharges([null, {}, { id: 'a', montant: 120, frequence: 'annuel', categorie: 'constructor' }, { id: 'b', montant: 90, frequence: 'trimestriel', categorie: 'loyer' }])
    expect(lignes.map(({ id, categorie, parMois }) => [id, categorie, parMois])).toEqual([['b', 'loyer', 30], ['a', 'autre', 10]])
  })
})

describe('impôt et taxe', () => {
  const base = { parMois: 1000, mois: 2, annee: 2030, salaireDuGerant: 2000 }

  it('une perte ne paie rien et reste négative', () => {
    expect(estimerLImpot({ ...base, pays: 'FR', marge: 500 })).toEqual({ charges: 2000, imposable: -1500, montant: 0, taux: 0, net: -1500, impotSurLeRevenu: undefined })
  })

  it('France : 15 % puis 25 % ; Portugal : jamais de comparaison avec l’impôt sur le revenu', () => {
    const francaise = estimerLImpot({ ...base, pays: 'FR', marge: 52000 })
    expect([francaise.imposable, francaise.montant, francaise.net]).toEqual([50000, 8250, 41750])
    expect(francaise.impotSurLeRevenu).toBeGreaterThan(0)
    // Gros bénéfice : l'impôt sur le revenu coûterait plus cher, il ne se propose pas.
    expect(estimerLImpot({ ...base, pays: 'FR', marge: 302000 }).impotSurLeRevenu).toBeUndefined()
    const portugaise = estimerLImpot({ ...base, pays: 'PT', marge: 52000 })
    expect(portugaise.montant).toBe(7500)
    expect(portugaise.impotSurLeRevenu).toBeUndefined()
  })

  it('taxe : factures de l’année, avoirs déduits, moins les dépenses de l’année', () => {
    const documents = [
      facture(), facture({ id: 'x-2', docDate: '2029-12-30' }), facture({ id: 'x-3', status: 'brouillon' }),
      facture({ id: 'x-4', docNumber: 'AV-2030-001', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2030-001', lines: [{ id: 1, description: 'Remise', qty: 1, priceHT: -100, tvaRate: 20, totalHT: -100 }] }),
    ]
    const depenses = [depense(100, '2030-02-01'), depense(5000, '2029-06-01')]
    expect(taxeAPayer({ documents, depenses, annee: 2030, pays: 'FR' })).toBe(160)
    expect(taxeAPayer({ documents, depenses, annee: 2030, pays: 'PT' })).toBe(157)
    expect(taxeAPayer({ documents: [], depenses, annee: 2030, pays: 'FR' })).toBe(-20)
  })

  it('taxe : une facture sans aucune ligne n’a que son total, sa taxe est inconnue et pas négative', () => {
    const muette = { ...facture(), lines: undefined, totalHT: 1000 } as unknown as FacturePainel
    expect(taxeAPayer({ documents: [facture(), muette], depenses: [], annee: 2030, pays: 'FR' })).toBe('incomplète')
    expect(taxeAPayer({ documents: [facture(), { ...muette, docDate: '2029-06-01' } as FacturePainel], depenses: [], annee: 2030, pays: 'FR' })).toBe(200)
  })

  it('taxe : lignes sous leurs anciens noms, taux absent, taux mélangés, facture en franchise ou en autoliquidation', () => {
    const taxe = (plus: object, pays: 'FR' | 'PT' = 'FR') => taxeAPayer({ documents: [facture(plus)], depenses: [], annee: 2030, pays })
    expect(taxe({ fraisAnnexes: [{ total_ht: 100, tva_rate: 10 }] })).toBe(210)
    expect(taxe({ lines: [{ totalHT: 1000 }] }, 'PT')).toBe(230)
    expect(taxe({ lines: [{ totalHT: 1000, tvaRate: 20 }, { totalHT: 200, tvaRate: 5.5 }, { totalHT: 50, tvaRate: 0 }] })).toBe(211)
    expect([taxe({ tvaEnabled: false }), taxe({ autoliquidationBTP: true })]).toEqual([0, 0])
  })

  it('une liste de dépenses coupée suffit si elle remonte avant l’année', () => {
    expect(anneeEntiere([depense(1, '2030-01-02'), depense(1, '2029-12-31')], 2030)).toBe(true)
    expect(anneeEntiere([depense(1, '2030-01-02')], 2030)).toBe(false)
  })
})

describe('bilan', () => {
  const entree = (plus: Partial<EntreeDuBilan> = {}): EntreeDuBilan => ({
    lignes: [ligne()], documents: [facture()], depenses: [], depensesRecentes: [], charges: lignesDesCharges(CHARGES), reglages: REGLAGES as unknown as BTPSettings, reglagesEnregistres: true, pays: 'FR', aujourdhui: AUJOURDHUI, ...plus,
  })

  it('ce qui dépend d’une donnée absente manque avec elle, pour la même raison', () => {
    expect(siTout([1, 'non lue', 'ferme'], () => 1)).toBe('non lue')
    const sansReglages = bilanDeLaSociete(entree({ reglages: 'ferme' }))
    expect([sansReglages.objectif, sansReglages.parMois, sansReglages.impot, sansReglages.taxe]).toEqual(['ferme', 'ferme', 'ferme', 'ferme'])
    expect(sansReglages.totaux).toMatchObject({ facture: 10000 })
    expect(bilanDeLaSociete(entree({ lignes: 'incomplète' })).impot).toBe('incomplète')
  })

  it('dépenses non relues : la taxe manque, même si d’anciennes sont encore en mémoire', () => {
    const depensesRecentes = [depense(100, '2029-12-31')]
    expect((['non lue', 'incomplète'] as const).map((depenses) => bilanDeLaSociete(entree({ depenses, depensesRecentes })).taxe)).toEqual(['non lue', 200])
  })

  it('jamais réglé : ni gérant ni objectif, les charges fixes comptent', () => {
    const { parMois, objectif } = bilanDeLaSociete(entree({ reglagesEnregistres: false }))
    expect(parMois).toMatchObject({ gerant: 0, amortissements: 0, fixes: 1100 })
    expect(objectif).toBeNull()
  })

  it('un zéro réglé reste zéro : cotisations à 0 %, salaire à 0 ; l’ancien écran les lit comme vides', () => {
    const regles = (plus: object) => ({ ...REGLAGES, statut_juridique: 'sarl', company_type: 'sarl', country: 'FR', ...plus }) as unknown as BTPSettings
    const gerant = (plus: object) => bilanDeLaSociete(entree({ reglages: regles(plus) })).parMois
    expect(gerant({ taux_cotisations_patron: 0 })).toMatchObject({ gerant: 2000 })
    expect(gerant({ taux_cotisations_patron: null })).toEqual(gerant({ taux_cotisations_patron: 45 }))
    expect(gerant({ salaire_patron_mensuel: 0 })).toMatchObject({ gerant: 0 })
    expect(coutDuGerant(regles({ taux_cotisations_patron: 0 }))).toEqual(coutDuGerant(regles({ taux_cotisations_patron: 45 })))
    expect([coutDuGerant(regles({ salaire_patron_mensuel: 0 })), coutDuGerant(regles({ salaire_patron_mensuel: null }), { zeroEstUnReglage: true })]).toEqual([null, null])
  })

  it('l’ancienne liste de frais ne compte que sans aucune charge fixe', () => {
    expect(bilanDeLaSociete(entree({ charges: [] })).parMois).toMatchObject({ fixes: 100 })
    expect(bilanDeLaSociete(entree()).parMois).toMatchObject({ fixes: 1100 })
    const [premiere] = lignesDesCharges(CHARGES)
    expect(bilanDeLaSociete(entree({ charges: [premiere] })).parMois).toMatchObject({ fixes: premiere.parMois })
  })

  it('la durée d’activité part du premier chantier compté : ses charges couvrent la même période que la facturation', () => {
    const ancien = ligne({ id: 'c-2', facture: null, benefice: null, marge: null, debut: new Date(2027, 0, 1) })
    expect(bilanDeLaSociete(entree({ lignes: [ligne(), ancien] })).mois).toBe(bilanDeLaSociete(entree()).mois)
  })

  it('dépenses absentes : la facturation reste, le résultat et l’impôt manquent', () => {
    const { totaux, resultat, impot } = bilanDeLaSociete(entree({ depenses: 'ferme' }))
    expect([totaux, resultat, impot]).toEqual([expect.objectContaining({ facture: 10000 }), 'ferme', 'ferme'])
  })

  it('franchise : pas de taxe, et ce n’est pas un manque', () => {
    expect(bilanDeLaSociete(entree({ reglages: { ...REGLAGES, regime_tva: 'franchise' } as unknown as BTPSettings })).taxe).toBeNull()
  })
})

describe('mots', () => {
  it('un taux garde ses décimales', () => expect([25, 23.75, 1.5].map((taux) => tauxEcrit(taux).replace(/\s/g, ' '))).toEqual(['25 %', '23,75 %', '1,5 %']))

  it('Léa cite le chantier en cours le plus loin de l’objectif, jamais un chantier terminé', () => {
    const lignes = [ligne(), ligne({ id: 'c-2', titre: 'Façade Beta', marge: 12 }), ligne({ id: 'c-3', titre: 'Garage Gamma', statut: 'Terminé', marge: 2 })]
    const dire = (isPt: boolean) => conseilsDe(lignes, { objectif: 25, parMois: 'ferme', impot: 'ferme' }, true, isPt).map(({ sujet, texte }) => `${sujet} ${texte}`)
    expect(dire(false)).toHaveLength(2)
    expect(dire(false)[1]).toMatch(/^objectif Façade Beta est sous l'objectif \(12\s%\)/)
    expect(dire(true)[1]).toMatch(/^objectif Façade Beta está abaixo do objetivo \(12%\)/)
  })
})
