/** Écran Contabilidade du design final : périodes, échéances fiscales, catégories et chiffres donnés à Léa, sans rendu. */
import { describe, expect, it } from 'vitest'
import { categorieEnMots, choixDesCategories, couleurDeCategorie, teinteDeCategorie } from '@/components/dashboard/final/contabilidade/categories'
import { prochainesEcheances } from '@/components/dashboard/final/contabilidade/echeances'
import { genreEnMots, montant, taux } from '@/components/dashboard/final/contabilidade/mots'
import { anneesProposees, choixDeLaPeriode, jourEnMots, moisDeLaPeriode, periodeCompta, periodeEnCours, periodeEnMots } from '@/components/dashboard/final/contabilidade/periode'
import { contexteDeLea } from '@/components/dashboard/final/contabilidade/useLea'
import { CATEGORIES_DE_DEPENSE } from '@/components/dashboard/comptabilite-textes-fiscaux'
import { baremeDeLImpot, impotDeLaSociete } from '@/hooks/dashboard/useComptabilite'
import { cleDate } from '@/lib/agenda/dates'
import { prochaineCa3 } from '@/lib/fiscalite-fr'
import type { Artisan } from '@/lib/types'

const jours = (pays: 'FR' | 'PT', aujourdhui: Date) => prochainesEcheances(pays, aujourdhui).map(({ date }) => cleDate(date))

describe('échéances', () => {
  it('au Portugal : TVA trimestrielle, Modelo 22 et trois acomptes, la plus proche d’abord', () => {
    expect(jours('PT', new Date(2030, 6, 1))).toEqual(['2030-07-31', '2030-08-20', '2030-09-30', '2030-11-20', '2030-12-15', '2031-02-20', '2031-05-20', '2031-05-31'])
    expect(prochainesEcheances('PT', new Date(2030, 6, 1))[1].titre).toEqual({ pt: 'Declaração periódica de IVA · 2.º trimestre', fr: 'Déclaration périodique de TVA · 2e trimestre' })
  })
  it('en France : la TVA du mois et des trimestres, quatre acomptes d’impôt, la liasse', () => {
    expect(prochainesEcheances('FR', new Date(2030, 1, 10)).map(({ date, titre, tva }) => [cleDate(date), titre.fr, tva])).toEqual([
      ['2030-02-15', "Déclaration mensuelle de TVA (CA3), du 15 au 24 selon l'entreprise", true], ['2030-03-15', "1er acompte d'IS", undefined],
      ['2030-04-15', "Déclaration de TVA (CA3), du 15 au 24 selon l'entreprise", true], ['2030-05-18', "Liasse fiscale (formulaire 2065), du 18 au 20 mai selon l'année", undefined],
      ['2030-06-15', "2e acompte d'IS", undefined], ['2030-07-15', "Déclaration de TVA (CA3), du 15 au 24 selon l'entreprise", true],
      ['2030-09-15', "3e acompte d'IS", undefined], ['2030-10-15', "Déclaration de TVA (CA3), du 15 au 24 selon l'entreprise", true],
      ['2030-12-15', "4e acompte d'IS", undefined], ['2031-01-15', "Déclaration de TVA (CA3), du 15 au 24 selon l'entreprise", true],
    ])
    // Janvier, avril, juillet et octobre servent aux deux rythmes : la TVA n'y est écrite qu'une fois.
    expect(prochainesEcheances('FR', new Date(2030, 3, 1))).toHaveLength(9)
  })
  // Le jour dépend de l'entreprise, ou de l'année : le premier possible, pour que personne ne soit en retard, puis le dernier.
  it.each([
    ['15 janvier', new Date(2030, 0, 15), 'TVA', '2030-01-15'], ['16 janvier', new Date(2030, 0, 16), 'TVA', '2030-01-24'],
    ['24 janvier', new Date(2030, 0, 24), 'TVA', '2030-01-24'], ['25 janvier', new Date(2030, 0, 25), 'TVA', '2030-02-15'],
    ['25 décembre', new Date(2030, 11, 25), 'TVA', '2031-01-15'],
    ['18 mai', new Date(2030, 4, 18), 'Liasse', '2030-05-18'], ['19 mai', new Date(2030, 4, 19), 'Liasse', '2030-05-20'], ['21 mai', new Date(2030, 4, 21), 'Liasse', '2031-05-18'],
  ])('en France, le %s : la date donnée', (_leJour, aujourdhui, mot, attendue) => {
    expect(cleDate(prochainesEcheances('FR', aujourdhui).find(({ titre }) => titre.fr.includes(mot))!.date)).toBe(attendue)
  })
  it('en France : la même prochaine TVA que l’autre écran Comptabilité, chaque jour de l’année', () => {
    for (let jour = 1; jour <= 365; jour += 1) {
      const aujourdhui = new Date(2030, 0, jour)
      const { date } = prochainesEcheances('FR', aujourdhui).find(({ tva }) => tva)!
      expect(date >= aujourdhui, cleDate(aujourdhui)).toBe(true)
      expect(prochaineCa3(aujourdhui).date, cleDate(aujourdhui)).toBe(`15-24 ${date.toLocaleDateString('fr-FR', { month: 'short' })}`)
    }
  })
  it('celle du jour même est encore à faire ; le lendemain, elle passe à l’année suivante', () => {
    expect(jours('PT', new Date(2030, 11, 15))[0]).toBe('2030-12-15')
    expect(jours('PT', new Date(2030, 11, 16))).toContain('2031-12-15')
  })
})

describe('période', () => {
  const trimestre = periodeEnCours(new Date(2030, 7, 9))
  it('s’ouvre sur le trimestre en cours', () => {
    expect(periodeCompta(trimestre)).toEqual({ annee: 2030, trimestre: 2 })
    expect([periodeEnMots(trimestre, false), periodeEnMots(trimestre, true), moisDeLaPeriode(trimestre)]).toEqual(['3e trimestre 2030', '3.º trimestre de 2030', [6, 7, 8]])
    expect(periodeEnMots({ ...trimestre, mois: 0 }, false)).toBe('1er trimestre 2030')
  })
  it('un mois, une année', () => {
    const [mois, annee] = [{ ...trimestre, genre: 'mois' as const }, { ...trimestre, genre: 'annee' as const }]
    expect([periodeCompta(mois), periodeCompta(annee)]).toEqual([{ annee: 2030, mois: 7 }, { annee: 2030 }])
    expect([periodeEnMots(mois, false), periodeEnMots(annee, true), moisDeLaPeriode(annee).length]).toEqual(['Août 2030', 'Ano 2030', 12])
    expect([choixDeLaPeriode(mois, false).length, choixDeLaPeriode(trimestre, true).map(({ mois: rang, libelle }) => [rang, libelle]), choixDeLaPeriode(annee, true)])
      .toEqual([12, [[0, 'T1'], [3, 'T2'], [6, 'T3'], [9, 'T4']], []])
  })
  it('propose les années qui ont des données, et trois autour de celle-ci ; une date folle n’en propose pas', () => {
    expect(anneesProposees(['2027-01-01', null, '0202-01-01', '2999-01-01'], new Date(2030, 1, 1), 2030)).toEqual([2027, 2029, 2030, 2031])
  })
  it('un jour illisible ne s’affiche pas', () => {
    expect([jourEnMots('2030-02-01'), jourEnMots('2030-02-31'), jourEnMots(null)]).toEqual(['01/02/2030', '', ''])
  })
})

describe('montants et catégories', () => {
  it('un montant négatif porte un vrai moins', () => {
    expect([montant(-5).charAt(0), montant(5).charAt(0), taux(5.5)]).toEqual(['−', '5', '5,5'])
  })
  it('les douze catégories du logiciel, avec les mots du pays ; une clé inconnue va dans « Autres »', () => {
    expect(choixDesCategories('PT', true).map(({ cle }) => cle)).toEqual(CATEGORIES_DE_DEPENSE.map(({ key }) => key))
    expect(categorieEnMots('comptable', 'FR', false)).not.toBe(categorieEnMots('comptable', 'PT', false))
    expect(categorieEnMots('inconnue', 'FR', false)).toBe('Autres charges')
    expect([teinteDeCategorie('materiel'), couleurDeCategorie('materiel'), teinteDeCategorie('inconnue'), couleurDeCategorie('inconnue')]).toEqual(['yellow', 'yx', 'green', 'gx'])
  })
})

describe('chiffres donnés à Léa', () => {
  it('sans vente ni dépense : des zéros, aucune valeur illisible', () => {
    const contexte = contexteDeLea({ ventes: [], depenses: [], pays: 'FR', aujourdhui: new Date(2030, 0, 5), artisan: { id: 'a' } as Artisan }, false)
    expect(contexte).toMatchObject({ country: 'FR', locale: 'fr', annualCA: 0, avgMonthlyCA: 0, totalExpenses: 0, expenseCategories: {}, quarterData: [0, 0, 0, 0], allBookings: [], allExpenses: [] })
  })
  it('une dépense dit qu’elle est hors taxe, dans la langue de l’écran', () => {
    const depense = { cle: 'x', jour: null, description: 'Vis', notes: '', categorie: 'materiel', ht: 10, tva: 2, ttc: 12 }
    const lue = (isPt: boolean) => contexteDeLea({ ventes: [], depenses: [depense], pays: 'FR', aujourdhui: new Date(2030, 0, 5), artisan: { id: 'a' } as Artisan }, isPt).allExpenses
    expect([lue(false), lue(true)]).toEqual([
      [{ date: '', category: 'materiel', label: 'Vis', amount: 10, notes: 'montant hors taxe' }], [{ date: '', category: 'materiel', label: 'Vis', amount: 10, notes: 'valor sem IVA' }],
    ])
  })
  it('la note d’une dépense de chantier, qui peut nommer un salarié, ne part pas ; celle d’une dépense saisie ici, si', () => {
    const depense = { cle: 'x', jour: '2030-01-04', description: 'Vis', notes: 'Note libre', categorie: 'materiel', ht: 10, tva: null, ttc: null }
    const notes = (plus: object, isPt: boolean) => {
      const contexte = contexteDeLea({ ventes: [], depenses: [{ ...depense, ...plus }], pays: 'PT', aujourdhui: new Date(2030, 0, 5), artisan: { id: 'a' } as Artisan }, isPt)
      return (contexte.allExpenses as { notes: string }[]).map((lue) => lue.notes)
    }
    expect([notes({ chantier: 'o1' }, false), notes({ chantier: 'o1' }, true)]).toEqual([['montant hors taxe'], ['valor sem IVA']])
    expect([notes({}, false), notes({}, true)]).toEqual([['montant hors taxe · Note libre'], ['valor sem IVA · Note libre']])
  })
})

it('une situation porte le nom de son document, les autres genres celui de l’écran Factures', () => {
  expect([genreEnMots('situation', true), genreEnMots('situation', false), genreEnMots('avoir', true)]).toEqual(['Auto de medição', 'Situation de travaux', 'Nota de crédito'])
})

it('les taux affichés sont ceux du calcul de l’impôt, dans les deux pays', () => {
  for (const pays of ['FR', 'PT'] as const) {
    const { reduit, general, plafond } = baremeDeLImpot(2030, pays)
    expect(impotDeLaSociete(plafond, 2030, pays)).toBeCloseTo(plafond * reduit, 2)
    expect(impotDeLaSociete(plafond + 100, 2030, pays)).toBeCloseTo(plafond * reduit + 100 * general, 2)
  }
})
