/**
 * Calculs de l'écran Rentabilité du design final, refaits à part. Seize situations de chantier chiffrées à la main, puis deux
 * cents chantiers tirés au hasard : chaque ligne inventée dit ce qu'elle doit valoir, et le compte attendu se tient en
 * centimes entiers, sans rien reprendre du code vérifié. Données fictives.
 */
import { describe, expect, it } from 'vitest'
import { decrireChantier } from '@/components/dashboard/final/commun/chantier'
import { facturesARattacher, lignesDeRentabilite, totauxDe, type LigneRentabilite, type Sources } from '@/components/dashboard/final/rentabilidade/lignes'
import { lirePointages, materiauxDeLObra, pointagesParJour, rentabiliteObra, totalAutresDepensesHT, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import { simuler } from '@/lib/rentabilite/benefice-chantier'

/** Un mercredi. */
const AUJOURDHUI = new Date(2026, 11, 23, 12)
type Fiche = Record<string, unknown> & { id: string }
type Ligne = Record<string, unknown>

/** Du lundi 7 décembre au vendredi 8 janvier : ni retard, ni avance. */
const fiche = (id: string, plus: Ligne = {}): Fiche => ({
  id, titre: `Chantier ${id}`, client: `Client ${id}`, statut: 'En cours', budget: '0', dateDebut: '2026-12-07', dateFin: '2027-01-08', ...plus,
})
const heures = (chantierId: string, employe: string, h: unknown, plus: Ligne = {}): Ligne => ({ chantierId, employe, heuresTravaillees: h, ...plus })
const depense = (chantierId: string, category: string, amount: unknown, plus: Ligne = {}): Ligne => ({ chantierId, category, amount, ...plus })
const facture = (docNumber: string, total: number, plus: Ligne = {}): Ligne => ({
  docType: 'facture', docNumber, status: 'envoye', lines: [{ id: 1, description: 'x', qty: 1, unit: 'u', priceHT: total, tvaRate: 20, totalHT: total }], ...plus,
})
const situation = (chantier_id: string, statut: string, ...travaux: [quantite: unknown, prixUnit: unknown, avancement: unknown][]): Ligne =>
  ({ chantier_id, statut, travaux: travaux.map(([quantite, prixUnit, avancement]) => ({ quantite, prixUnit, avancement })) })

type Monde = Partial<Omit<Sources, 'chantiers' | 'pointages' | 'depenses' | 'documents' | 'situations' | 'employes'>> & {
  fiches: Fiche[]; pointages?: Ligne[]; depenses?: Ligne[]; documents?: Ligne[]; situations?: Ligne[]; employes?: Ligne[]; pointagesCoupes?: boolean
}
const EMPLOYES = [
  { id: 'e1', prenom: 'Luc', nom: 'Chef', typeCompte: 'chef_chantier' }, { id: 'e2', prenom: 'Eve', nom: 'Conduit', typeCompte: 'conducteur_travaux' },
  { id: 'e3', prenom: 'Max', nom: 'Gere', typeCompte: 'gerant' }, { id: 'e4', prenom: 'Ida', nom: 'Bureau', typeCompte: 'secretaire' },
  { id: 'e5', prenom: 'Tom', nom: 'Fils', typeCompte: 'electricien' }, { id: 'e6', prenom: 'Zoe', nom: 'Main', typeCompte: 'ouvrier' },
]
const sourcesDe = ({ fiches, pointages = [], depenses = [], documents = [], situations = [], employes = EMPLOYES, pointagesCoupes = false, ...plus }: Monde): Sources => {
  const pays = plus.pays ?? 'PT'
  const numeros = new Map(fiches.map(({ id }, i) => [id, `CH-${String(i + 1).padStart(3, '0')}`]))
  return {
    chantiers: fiches.map((f) => decrireChantier(f as never, { aujourdhui: plus.aujourdhui ?? AUJOURDHUI, paysSociete: pays, numeros })),
    chantiersCoupes: false, vue: 'non lue', chargesDuMois: 0, objectif: null, fiscalite: 'non lue', aujourdhui: AUJOURDHUI, pays,
    coutsHoraires: { ouvrier: 22, chef_chantier: 30, conducteur_travaux: 40, secretaire: 20, gerant: 45 },
    documents: documents as never, situations, employes: employes as never,
    pointages: { lignes: pointages, coupee: pointagesCoupes }, depenses: { lignes: depenses, coupee: false }, ...plus,
  }
}
const lignes = (monde: Monde) => lignesDeRentabilite(sourcesDe(monde))
const ligneDe = (monde: Monde, id = 'a'): LigneRentabilite => lignes(monde).find(({ chantier }) => chantier.id === id)!
const resultat = (ligne: LigneRentabilite) => {
  if (typeof ligne.resultat === 'string') throw new Error(`bénéfice manquant : ${ligne.resultat}`)
  return ligne.resultat
}
/** [CA, main-d'œuvre, matériaux, carburant, péages, autres, charges fixes, bénéfice] */
const compte = (ligne: LigneRentabilite) => {
  const { mainOeuvre, materiaux, carburant, peages, autres, fixes } = ligne.montants
  return [ligne.ca, mainOeuvre, materiaux, carburant, peages, autres, fixes, resultat(ligne).benefice]
}
const centimes = (montant: unknown): number => Math.round(Number(montant) * 100)
const seulCa = (ca: number) => [ca, 0, 0, 0, 0, 0, 0, ca]

describe('seize chantiers chiffrés à la main', () => {
  it('1. un prix, rien d’autre, et cinq jours de charges : terminé, seul, 500 € par mois', () => {
    // Du lundi 10 au vendredi 14 août : 4 jours sur 30,4375 → 65,71 €.
    const ligne = ligneDe({ fiches: [fiche('a', { budget: '8000', statut: 'Terminé', dateDebut: '2026-08-10', dateFin: '2026-08-14' })], chargesDuMois: 500 })
    expect(compte(ligne)).toEqual([8000, 0, 0, 0, 0, 0, 65.71, 7934.29])
    expect(ligne.durees).toEqual({ prevus: 5, reels: 5, parMois: 22 })
    expect(resultat(ligne)).toMatchObject({ score: 10, badge: 'rentable', parJour: 7934.29 / 5 })
  })

  it('2. situations validées et payées au-dessus du prix ; un brouillon ne compte pas', () => {
    const monde = {
      fiches: [fiche('a', { budget: 5000 })], pointages: [heures('a', 'Zoe Main', '12.5')],
      situations: [situation('a', 'validée', [10, 400, 80]), situation('a', 'payée', [1, '2600.55', 100]), situation('a', 'brouillon', [1, 99999, 100])],
    }
    expect(compte(ligneDe(monde))).toEqual([5800.55, 275, 0, 0, 0, 0, 0, 5525.55])
  })

  it('3. une facture annulée ne compte pas, ni l’avoir qui la solde', () => {
    const documents = [
      facture('F1', 7400.4, { chantierId: 'a' }), facture('F2', 9999, { chantierId: 'a', status: 'annule' }),
      facture('A1', -9999, { chantierId: 'a', factureSubType: 'avoir', parentInvoiceNumber: 'F2' }), facture('BR-9', 8000, { chantierId: 'a', status: 'brouillon' }),
    ]
    expect(compte(ligneDe({ fiches: [fiche('a', { budget: 3000 })], documents }))).toEqual(seulCa(7400.4))
  })

  it('4. un avoir se retire de sa facture', () => {
    const documents = [facture('F1', 10000, { chantierId: 'a' }), facture('A1', -2500, { chantierId: 'a', factureSubType: 'avoir', parentInvoiceNumber: 'F1' })]
    expect(compte(ligneDe({ fiches: [fiche('a')], documents }))).toEqual(seulCa(7500))
  })

  it('5. acompte sur devis, puis facture du solde : les deux comptent', () => {
    const documents = [
      { ...facture('D1', 10000, { chantierId: 'a' }), docType: 'devis', status: 'signe' },
      facture('F1', 3000, { chantierId: 'a', factureSubType: 'acompte', parentInvoiceNumber: 'D1' }), facture('F2', 7000, { chantierId: 'a' }),
    ]
    expect(compte(ligneDe({ fiches: [fiche('a', { budget: 9000 })], documents }))).toEqual(seulCa(10000))
  })

  it('6. acompte demandé sur une facture entière : le chantier ne la reçoit pas deux fois', () => {
    const documents = [facture('F1', 10000, { chantierId: 'a' }), facture('F2', 3000, { chantierId: 'a', factureSubType: 'acompte', parentInvoiceNumber: 'F1' })]
    expect(compte(ligneDe({ fiches: [fiche('a')], documents }))).toEqual(seulCa(10000))
  })

  it('7. facture d’un client à deux chantiers : à aucun des deux ; d’un client à un seul : à lui', () => {
    const fiches = [fiche('a', { budget: 1000, client: 'Mairie' }), fiche('b', { budget: 2000, client: ' mairie ' }), fiche('c', { budget: 10, client: 'Seul' })]
    const documents = [facture('F1', 5000, { clientName: 'Mairie' }), facture('F2', 60, { clientName: 'SEUL' }), facture('F3', 1500, { clientName: 'Mairie', chantierId: 'a' })]
    expect(lignes({ fiches, documents }).map(({ ca }) => ca)).toEqual([1500, 2000, 60])
    expect(facturesARattacher(sourcesDe({ fiches, documents }))).toBe(1)
  })

  it('8. chaque fonction à son coût ; fonction sans coût réglé : 25 € ; inconnu ou parti : un ouvrier', () => {
    const pointages = [
      heures('a', 'Luc Chef', 8), heures('a', ' eve conduit ', 2.5), heures('a', 'surnom', 1, { membreId: 'e3' }), heures('a', 'Ida Bureau', 4),
      heures('a', 'Tom Fils', 3), heures('a', 'Parti Depuis', 6, { membreId: 'e99' }),
    ]
    // 240 + 100 + 45 + 80 + 75 + 132
    const ligne = ligneDe({ fiches: [fiche('a', { budget: 1000 })], pointages })
    expect(compte(ligne)).toEqual([1000, 672, 0, 0, 0, 0, 0, 328])
    expect([ligne.heures, ligne.personnes]).toEqual([24.5, 6])
  })

  it('9. chaque dépense à son poste ; contas et remboursements compris, inconnue dans les autres', () => {
    const depenses = [
      depense('a', 'materiaux', 1000.5), depense('a', 'materiel', '200.25'), depense('a', 'materiaux', -50.75), depense('a', 'carburant', '45.60'),
      depense('a', 'carburant', 20, { origine: 'conta' }), depense('a', 'peage', 12.35), depense('a', 'transport', 100), depense('a', 'location', 80), depense('a', 'jamais vue', 9.99),
      depense('ailleurs', 'materiaux', 7000), depense('a', 'materiaux', null), { chantierId: null, category: 'peage', amount: 1.05, notes: 'badge, CHANTIER A, aller' },
    ]
    expect(compte(ligneDe({ fiches: [fiche('a', { budget: 3000 })], depenses }))).toEqual([3000, 0, 1150, 65.6, 13.4, 189.99, 0, 1581.01])
  })

  it('10. chantier en perte : marge sous −100 %, note 0', () => {
    const ligne = ligneDe({ fiches: [fiche('a', { budget: 1000 })], pointages: [heures('a', 'Zoe Main', 100)] })
    expect(resultat(ligne)).toMatchObject({ benefice: -1200, marge: -120, score: 0, badge: 'a_risque' })
  })

  it('11. aucun chiffre d’affaires : une perte, aucune marge, et la moyenne ne le compte pas', () => {
    const toutes = lignes({ fiches: [fiche('a'), fiche('b', { budget: 400 })], depenses: [depense('a', 'peage', 300), depense('b', 'peage', 100)] })
    expect(resultat(toutes[0])).toMatchObject({ benefice: -300, marge: null, score: 2, badge: 'a_risque' })
    expect(totauxDe(toutes, false)).toMatchObject({ ca: { total: 400 }, benefice: { total: 0, part: 0 }, marge: 75, notes: { rentables: 1, aRisque: 1 } })
  })

  it('12. charges de l’année : chaque chantier porte le taux de sa propre période', () => {
    const fiches = [
      fiche('a', { budget: 120000, statut: 'Terminé', dateDebut: '2025-01-01', dateFin: '2025-12-31' }),
      fiche('b', { budget: 30000, dateDebut: '2026-07-01', dateFin: '2026-12-31' }),
    ]
    // a : 364 jours, seul. b : 12 mois ; du CA de a, il reste 8 jours sur 364.
    expect(lignes({ fiches, chargesDuMois: 1000 }).map(({ montants }) => montants.fixes)).toEqual([11958.93, 11030.3])
  })

  it('13. semaine du lundi au samedi, jours fériés du pays du chantier', () => {
    const samedi = { budget: 100, statut: 'Terminé', dateDebut: '2026-05-01', dateFin: '2026-05-16', joursTravail: { semaine: [1, 2, 3, 4, 5, 6] } }
    // 14 jours du lundi au samedi ; moins le 1er mai au Portugal, le 1er, le 8 et l'Ascension (14) en France.
    expect(ligneDe({ fiches: [fiche('a', { ...samedi, codePostal: '4000-001' })], pays: 'FR' }).durees).toEqual({ prevus: 13, reels: 13, parMois: 26 })
    expect(ligneDe({ fiches: [fiche('a', { ...samedi, codePostal: '75001' })], pays: 'PT' }).durees).toEqual({ prevus: 11, reels: 11, parMois: 26 })
  })

  it('14. note tout juste à 7 : rentable ; tout juste à 4 : moyen ; un cran plus bas : à risque', () => {
    // 5 + 1 (marge de 5 à 10 %) + 1 (dans les délais) ; 5 + 0 − 1 (retard de plus de 20 %).
    const enRetard = { dateDebut: '2026-12-01', dateFin: '2026-12-04' }
    const note = (couts: number, plus: Ligne) => resultat(ligneDe({ fiches: [fiche('a', { budget: 10000, ...plus })], depenses: [depense('a', 'materiaux', couts)] }))
    expect(note(9500, {})).toMatchObject({ score: 7, badge: 'rentable' })
    expect(note(9500.01, {})).toMatchObject({ score: 6, badge: 'moyen' })
    expect(note(9999.99, enRetard)).toMatchObject({ score: 4, badge: 'moyen' })
    expect(note(10000, enRetard)).toMatchObject({ benefice: 0, score: 2, badge: 'a_risque' })
  })

  it('15. sans dates, sans statut connu, annulé : ce qui se calcule, rien d’autre', () => {
    const toutes = lignes({ fiches: [fiche('a', { budget: 700, dateDebut: '', dateFin: '' }), fiche('b', { budget: 900, statut: 'Annulé' }), fiche('c', { budget: 'abc' })], chargesDuMois: 0 })
    expect(toutes.map(({ chantier }) => chantier.id)).toEqual(['a'])
    expect(resultat(toutes[0])).toMatchObject({ benefice: 700, parJour: null, projection: null, seuil: null, coutParJour: null })
  })

  it('16. budget prévu et écart, à l’avancement du chantier', () => {
    // Terminé : tout le prix. 8 000 × (1 − 12,5 %) = 7 000.
    const ligne = ligneDe({ fiches: [fiche('a', { budget: 8000, statut: 'Terminé', marge_prevue_pct: '12.5' })], depenses: [depense('a', 'location', 7250.25)] })
    expect([ligne.budget, ligne.ecart]).toEqual([7000, 250.25])
  })
})

describe('ce qui embellirait une marge', () => {
  it('un chantier commencé plus tôt, sans aucun montant, ouvre quand même la période des charges', () => {
    const fiches = [fiche('vieux', { dateDebut: '2026-01-01', dateFin: '2026-12-31' }), fiche('a', { budget: 10000, dateDebut: '2026-11-01' })]
    // Du 1er janvier au 23 décembre : 356 jours, 11,70 mois à 100 €. Depuis novembre seulement, il n'y en aurait que 1,71.
    expect(lignes({ fiches, chargesDuMois: 100 }).map(({ chantier, montants }) => [chantier.id, montants.fixes])).toEqual([['a', 1169.61]])
  })

  it('des heures négatives, d’une ancienne ligne abîmée, ne diminuent pas la main-d’œuvre', () => {
    const pointages = [heures('a', 'Zoe Main', 10), heures('a', 'Zoe Main', -4), heures('a', 'Luc Chef', '-8')]
    const vue = [{ chantier_id: 'a', detail_ouvriers: [{ employe: 'Zoe Main', heures: 10 }, { employe: 'Luc Chef', heures: -8 }] }]
    for (const pointagesCoupes of [false, true]) {
      const ligne = ligneDe({ fiches: [fiche('a', { budget: 1000 })], pointages, pointagesCoupes, vue })
      expect([ligne.montants.mainOeuvre, ligne.heures]).toEqual([220, 10])
    }
  })

  it('des chantiers que le serveur n’a pas rendus : la période couvre l’année, ils ont pu commencer avant', () => {
    expect(ligneDe({ fiches: [fiche('a', { budget: 10000 })], chantiersCoupes: true, chargesDuMois: 100 }).montants.fixes).toBe(1200)
  })

  it('liste des pointages coupée : un employé que la vue rend deux fois n’a travaillé qu’une fois', () => {
    // La vue met le total de la personne sur chacune de ses lignes : une par coût horaire rencontré.
    const vue = [{ chantier_id: 'a', detail_ouvriers: [{ employe: 'Zoe Main', heures: 10, cout_horaire: 25 }, { employe: 'Zoe Main', heures: 10, cout_horaire: 18 }, { employe: 'Luc Chef', heures: 5 }] }]
    const ligne = ligneDe({ fiches: [fiche('a', { budget: 1000 })], pointagesCoupes: true, vue })
    expect([ligne.montants.mainOeuvre, ligne.heures, ligne.personnes]).toEqual([370, 15, 2])
  })

  it('liste des pointages coupée : un chef qui a changé de nom garde son coût, par sa fiche', () => {
    const vue = [{ chantier_id: 'a', detail_ouvriers: [{ employe: 'Ancien Nom', heures: 10 }] }]
    const ligne = ligneDe({ fiches: [fiche('a', { budget: 1000 })], pointagesCoupes: true, vue, pointages: [heures('a', 'Ancien Nom', 9, { membreId: 'e1' })] })
    expect(ligne.montants.mainOeuvre).toBe(300)
  })

  it('liste des pointages coupée : un pointage au seul nom du chantier en annonce d’autres, que personne ne rend', () => {
    const vue = [{ chantier_id: 'a', detail_ouvriers: [{ employe: 'Zoe Main', heures: 10 }] }]
    const ligne = ligneDe({ fiches: [fiche('a', { budget: 1000 })], pointagesCoupes: true, vue, pointages: [heures('', 'Zoe Main', 1, { chantier: 'Chantier a' }), heures('a', 'Zoe Main', 9)] })
    expect([ligne.montants.mainOeuvre, [...ligne.partiels], ligne.resultat]).toEqual([242, ['mainOeuvre'], 'incomplète'])
  })

  it('les montants montrés s’additionnent : chiffre d’affaires moins chaque poste, le bénéfice au centime', () => {
    const ligne = ligneDe({
      fiches: [fiche('a')], situations: [situation('a', 'payée', [1, 100.004, 100])], pointages: [heures('a', 'Zoe Main', 1)],
      coutsHoraires: { ouvrier: 10.0051 }, depenses: [depense('a', 'peage', 1)],
    })
    const [ca, ...postes] = compte(ligne).map(centimes)
    const benefice = postes.pop()
    expect(postes.reduce((reste, poste) => reste - poste, ca)).toBe(benefice)
  })

  it.each([['documents'], ['situations'], ['depenses'], ['pointages'], ['employes'], ['chargesDuMois']] as const)('%s : non lus ou fermés, aucun bénéfice ne sort, jamais un zéro', (source) => {
    for (const manque of ['non lue', 'ferme', 'incomplète'] as const) {
      const ligne = lignesDeRentabilite({ ...sourcesDe({ fiches: [fiche('a', { budget: 10000 })], chargesDuMois: 10 }), [source]: manque })[0]
      expect([ligne.resultat, ligne.apresImpot]).toEqual([manque, manque])
      expect(totauxDe([ligne], false)).toMatchObject({ benefice: manque, notes: manque, marge: manque })
    }
  })
})

describe('la marge de l’écran Chantiers et celle d’ici', () => {
  /** Cinq jours de décembre, une ouvrière à 8 heures pointées par jour, 500 € de matériaux et 60 € de location. */
  const jours = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']
  const uneSemaine = { statut: 'Terminé', dateDebut: jours[0], dateFin: jours[4], budget: 10000 }
  const lesDeux = ({ pointes = jours, achats = [depense('a', 'materiaux', 500)], coutReel = 22, ...plus }: { pointes?: string[]; achats?: Ligne[]; coutReel?: number } & Partial<Monde> = {}) => {
    const pointages = pointes.map((date) => heures('a', 'Zoe Main', 8, { membreId: 'e6', date }))
    const depenses = [...achats, depense('a', 'location', 60)]
    const pointesIci = pointagesParJour(lirePointages(pointages), '2026-12-23')
    const chantiers = rentabiliteObra({
      valeurHT: 10000, ...uneSemaine, membresIds: ['e6'], equipeParJour: {}, nbEmployesSansEquipe: 1, coutJourParDefaut: 200, aujourdhui: '2026-12-23',
      coutJourParMembre: new Map([['e6', coutReel * 8]]), coutHeureParMembre: new Map([['e6', coutReel]]),
      ...materiauxDeLObra(depenses as DepenseObra[], 'a'), autresDepensesHT: totalAutresDepensesHT(depenses as DepenseObra[], 'a'), pointesIci, pointesSociete: pointesIci,
    })!
    return [chantiers.beneficeActuel, resultat(ligneDe({ fiches: [fiche('a', uneSemaine)], pointages, depenses, ...plus })).benefice]
  }

  it('la même quand rien ne les sépare : 10 000 − 880 − 500 − 60', () => expect(lesDeux()).toEqual([8560, 8560]))

  it.each<[string, Parameters<typeof lesDeux>[0], number[]]>([
    ['coût réel de l’employée (18 €) là-bas, coût de sa fonction (22 €) ici', { coutReel: 18 }, [8720, 8560]],
    ['un jour prévu, pas pointé : compté là-bas, pas ici', { pointes: jours.slice(1) }, [8560, 8736]],
    ['aucun achat saisi : 15 % estimés là-bas, rien ici', { achats: [] }, [7560, 9060]],
    ['factures au-dessus du prix : la valeur de la fiche là-bas, les factures ici', { documents: [facture('F1', 12000, { chantierId: 'a' })] }, [8560, 10560]],
    ['charges fixes : ici seulement (4 jours sur 30,4375 à 500 €)', { chargesDuMois: 500 }, [8560, 8494.29]],
  ])('%s', (_cause, cas, attendu) => expect(lesDeux(cas)).toEqual(attendu))
})

// ── Au hasard ────────────────────────────────────────────────────────────────

/** Suite de nombres toujours la même (xorshift) : un échec se rejoue. */
function hasard(graine: number) {
  let etat = graine
  const suivant = () => {
    etat ^= etat << 13
    etat ^= etat >>> 17
    etat ^= etat << 5
    return (etat >>> 0) / 4294967296
  }
  const entier = (min: number, max: number) => min + Math.floor(suivant() * (max - min + 1))
  return { entier, parmi: <T>(choix: readonly T[]): T => choix[entier(0, choix.length - 1)], chance: (sur100: number) => suivant() * 100 < sur100 }
}
type Hasard = ReturnType<typeof hasard>

const JOUR = 86_400_000
const enJours = (cle: string): number => Date.parse(`${cle}T00:00:00Z`) / JOUR
const enCle = (jours: number): string => new Date(jours * JOUR).toISOString().slice(0, 10)
const CE_JOUR = enJours('2026-12-23')

/** Fériés nationaux portugais, recopiés d'un calendrier. */
const FERIES = new Set([2025, 2026, 2027].flatMap((an) => ['01-01', '04-25', '05-01', '06-10', '08-15', '10-05', '11-01', '12-01', '12-08', '12-25'].map((jour) => `${an}-${jour}`))
  .concat('2025-04-18', '2025-06-19', '2026-04-03', '2026-06-04', '2027-03-26', '2027-05-27'))
const joursTravailles = (debut: number, fin: number): number => {
  let total = 0
  for (let j = debut; j <= fin; j++) if (![0, 6].includes(new Date(j * JOUR).getUTCDay()) && !FERIES.has(enCle(j))) total++
  return Math.max(1, total)
}

/** Un chantier inventé, et ce que chacune de ses lignes doit peser, en centimes entiers. */
interface Attendu { id: string; statut: string; debut: number; fin: number; prix: number; situations: number; factures: number; postes: Record<string, number> }

const POSTES: readonly [poste: string, categorie: string][] = [
  ['materiaux', 'materiaux'], ['materiaux', 'materiel'], ['carburant', 'carburant'], ['peages', 'peage'], ['autres', 'location'], ['autres', 'categorie nouvelle'],
]
/** Coûts horaires en dizaines de centimes. */
const TARIFS: Record<string, number> = { ouvrier: 223, chef_chantier: 317, conducteur_travaux: 401, secretaire: 199, gerant: 456 }

function invente(id: string, h: Hasard, monde: Required<Pick<Monde, 'pointages' | 'depenses' | 'documents' | 'situations'>>): { fiche: Fiche; attendu: Attendu } {
  const debut = CE_JOUR - h.entier(-40, 600)
  const fin = debut + h.entier(0, 200)
  const statut = h.parmi(debut > CE_JOUR ? ['En attente'] : ['En cours', 'En cours', 'Terminé', 'En attente'])
  const attendu: Attendu = {
    id, statut, debut, fin, prix: h.chance(80) ? h.entier(100, 4_000_000) : 0, situations: 0, factures: 0,
    postes: { mainOeuvre: 0, materiaux: 0, carburant: 0, peages: 0, autres: 0 },
  }
  // Un chantier sur dix n'a encore aucun montant : il ne se montre pas, mais il a commencé.
  if (h.chance(10)) return { fiche: fiche(id, { statut, dateDebut: enCle(debut), dateFin: enCle(fin) }), attendu: { ...attendu, prix: 0 } }
  for (let n = h.entier(0, 8); n > 0; n--) {
    const employe = h.parmi([...EMPLOYES, { prenom: 'Quelqu’un', nom: 'Parti', typeCompte: 'ouvrier' }])
    const dixiemes = h.entier(1, 120)
    monde.pointages.push(heures(id, `${employe.prenom} ${employe.nom}`, dixiemes / 10))
    // Un dixième d'heure à un dixième d'euro : un centime juste.
    attendu.postes.mainOeuvre += dixiemes * (TARIFS[employe.typeCompte] ?? 250)
  }
  for (let n = h.entier(0, 6); n > 0; n--) {
    const [poste, categorie] = h.parmi(POSTES)
    const montant = h.entier(-2000, 150_000)
    monde.depenses.push(depense(id, categorie, h.chance(50) ? montant / 100 : (montant / 100).toFixed(2)))
    attendu.postes[poste] += montant
  }
  for (let n = h.entier(0, 3); n > 0; n--) {
    const [quantite, dixiemes, dizaines, etat] = [h.entier(1, 40), h.entier(1, 3000), h.entier(0, 10), h.parmi(['validée', 'payée', 'brouillon', 'envoyée'])]
    monde.situations.push(situation(id, etat, [quantite, dixiemes / 10, dizaines * 10]))
    if (etat === 'validée' || etat === 'payée') attendu.situations += quantite * dixiemes * dizaines
  }
  facturer(id, h, monde.documents, attendu)
  return { fiche: fiche(id, { statut, budget: h.chance(50) ? attendu.prix / 100 : String(attendu.prix / 100), dateDebut: enCle(debut), dateFin: enCle(fin) }), attendu }
}

function facturer(id: string, h: Hasard, documents: Ligne[], attendu: Attendu) {
  for (let n = h.entier(0, 3); n > 0; n--) {
    const [numero, total] = [`F-${id}-${n}`, h.entier(1000, 1_500_000)]
    const lien = h.chance(50) ? { chantierId: id } : { clientName: `CLIENT ${id}` }
    const suite = (suffixe: string, montant: number, factureSubType: string) => documents.push(facture(`${numero}-${suffixe}`, montant / 100, { ...lien, factureSubType, parentInvoiceNumber: numero }))
    const cas = h.entier(0, 4)
    documents.push(facture(numero, total / 100, { ...lien, status: ['envoye', 'annule', 'paid', 'envoye', 'brouillon'][cas] }))
    if (cas === 1) suite('A', -total, 'avoir')
    if (cas === 2) suite('A', -Math.floor(total / 3), 'avoir')
    if (cas === 3) suite('P', Math.floor(total / 2), 'acompte')
    attendu.factures += [total, 0, total - Math.floor(total / 3), total, 0][cas]
  }
}

const caAttendu = ({ prix, situations, factures }: Attendu): number => Math.max(prix, situations, factures)

/** Charges fixes d'un chantier : celles de ses douze mois, à la part de son chiffre d'affaires dans ce qui s'est produit pendant. */
function fixesAttendues(cible: Attendu, tous: readonly Attendu[], duMois: number): number {
  const finReelle = ({ statut, debut, fin }: Attendu) => Math.max(debut, statut === 'En cours' ? Math.max(fin, CE_JOUR) : fin)
  const commence = ({ statut, debut }: Attendu) => statut !== 'En attente' || debut <= CE_JOUR
  const terme = Math.min(finReelle(cible), CE_JOUR)
  const avant = tous.filter((c) => (commence(c) || c === cible) && c.debut <= terme).map(({ debut }) => debut)
  if (avant.length === 0) return caAttendu(cible) > 0 ? Math.round((duMois * Math.max(1, finReelle(cible) - cible.debut)) / 30.4375) : 0
  const unAn = enJours(`${Number(enCle(terme).slice(0, 4)) - 1}${enCle(terme).slice(4)}`)
  const ouverture = Math.max(unAn, Math.min(...avant))
  const mois = ouverture === unAn ? 12 : Math.min(12, Math.max(1, terme - ouverture) / 30.4375)
  const produit = tous.reduce((somme, c) => {
    if (c === cible && finReelle(c) > terme) return somme + caAttendu(c)
    if (c !== cible && !commence(c)) return somme
    const duree = finReelle(c) - c.debut
    if (duree === 0) return somme + (c.debut >= ouverture && c.debut <= terme ? caAttendu(c) : 0)
    const dedans = Math.max(0, Math.min(finReelle(c), terme) - Math.max(c.debut, ouverture))
    return somme + (caAttendu(c) * dedans) / duree
  }, 0)
  return produit > 0 ? Math.round((caAttendu(cible) / produit) * duMois * mois) : 0
}

/** Marge par tranches de 5 points, délai, et plus de 5 000 € ; à perte ou à l'équilibre, 2 moins un point par 10 % perdus. */
function noteAttendue(benefice: number, ca: number, prevus: number, reels: number): number {
  const marge = ca > 0 ? (100 * benefice) / ca : 0
  if (benefice <= 0) return Math.max(0, 2 + marge / 10)
  const delai = reels <= prevus ? 1 : 0
  return Math.min(10, 5 + Math.min(3, Math.floor(marge / 5)) + (reels > 1.2 * prevus ? -1 : delai) + (benefice > 500_000 ? 1 : 0))
}

describe('deux cents chantiers au hasard', () => {
  const societes = Array.from({ length: 20 }, (_, rang) => {
    const h = hasard(7919 * (rang + 1))
    const monde = { pointages: [] as Ligne[], depenses: [] as Ligne[], documents: [] as Ligne[], situations: [] as Ligne[] }
    const inventes = Array.from({ length: 10 }, (__, i) => invente(`s${rang}c${i}`, h, monde))
    const duMois = h.entier(0, 400_000)
    const coutsHoraires = Object.fromEntries(Object.entries(TARIFS).map(([fonction, tarif]) => [fonction, tarif / 10]))
    const sources = sourcesDe({ ...monde, fiches: inventes.map((i) => i.fiche), chargesDuMois: duMois / 100, coutsHoraires })
    return { rang, attendus: inventes.map((i) => i.attendu), duMois, sources }
  })

  it.each(societes)('société $rang : chaque montant au centime, et les mêmes totaux', ({ attendus, duMois, sources }) => {
    const obtenues = lignesDeRentabilite(sources)
    const montres = attendus.filter((a) => caAttendu(a) > 0 || Object.values(a.postes).reduce((s, p) => s + p, 0) > 0)
    expect(obtenues.map(({ chantier }) => chantier.id).sort()).toEqual(montres.map(({ id }) => id).sort())
    let [totalCa, totalBenefice] = [0, 0]
    for (const attendu of montres) {
      const ligne = obtenues.find(({ chantier }) => chantier.id === attendu.id)!
      const ca = caAttendu(attendu)
      const postes = { ...attendu.postes, fixes: fixesAttendues(attendu, attendus, duMois) }
      const benefice = Object.values(postes).reduce((reste, poste) => reste - poste, ca)
      const jusqua = attendu.statut === 'Terminé' ? attendu.fin : CE_JOUR
      const reels = attendu.debut <= CE_JOUR || attendu.statut === 'Terminé' ? joursTravailles(attendu.debut, jusqua) : 0
      const prevus = joursTravailles(attendu.debut, attendu.fin)
      const { resultat: brut, montants } = ligne
      const obtenu = resultat(ligne)
      expect(brut).toBe(obtenu)
      expect({ id: attendu.id, ca: centimes(ligne.ca), ...Object.fromEntries(Object.entries(montants).map(([cle, montant]) => [cle, centimes(montant)])), benefice: centimes(obtenu.benefice) })
        .toEqual({ id: attendu.id, ca, ...postes, benefice })
      expect(ligne.durees).toEqual({ prevus, reels, parMois: 22 })
      expect(obtenu.score).toBeCloseTo(noteAttendue(benefice, ca, prevus, reels), 1)
      expect(obtenu.marge ?? -1).toBeCloseTo(ca > 0 ? (100 * benefice) / ca : -1, 6)
      const jours = reels || prevus
      expect(obtenu.parJour).toBeCloseTo(benefice / 100 / jours, 6)
      expect(obtenu.projection).toBeCloseTo((benefice / 100 / jours) * 22, 5)
      const couts = ca - benefice
      expect(obtenu.seuil).toBe(couts > 0 ? Math.floor((ca * jours) / couts + 1e-9) : null)
      // Simulateur au repos : le même bénéfice, la même marge, la même note.
      const { marge, score, badge, parJour } = obtenu
      expect(simuler({ ca: ligne.ca as number, durees: ligne.durees, resultat: obtenu }, { jours: 0, ouvriers: 0, surcout: 0 }, 22)).toEqual({ impact: 0, benefice: obtenu.benefice, marge, score, badge, parJour })
      totalCa += ca
      totalBenefice += benefice
    }
    const totaux = totauxDe(obtenues, false)
    if (typeof totaux.ca === 'string' || typeof totaux.benefice === 'string') throw new Error('total manquant')
    expect([centimes(totaux.ca.total), centimes(totaux.benefice.total)]).toEqual([totalCa, totalBenefice])
  })
})
