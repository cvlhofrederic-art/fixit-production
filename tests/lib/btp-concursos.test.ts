/** Délais, budgets, métrés et taux de réussite des appels d'offres (lib/btp/concursos.ts), anciennes lignes abîmées comprises. */
import { describe, expect, it } from 'vitest'
import {
  bilanDesConcursos, fichierDuMetre, lireConcurso, numeroDuProchainLot, partChiffree, plusGrosLots, referenceDuConcurso, taxeDuPays, texteDuMetre,
  type Concurso, type LotDuMetre,
} from '@/lib/btp/concursos'

const AUJOURDHUI = '2030-05-10'
const lot = (numero: string, designation: string, montantHT: number): LotDuMetre => ({ numero, designation, montantHT })
let rang = 0
const concurso = (plus: Partial<Record<keyof Concurso, unknown>> = {}): Concurso => {
  rang += 1
  return { id: `c${rang}`, titre: 'Escola Nova', client: 'Cliente A', dateRemise: '2030-05-20', montantEstime: 1000, statut: 'en_cours', lots: [], ...plus } as Concurso
}
const lire = (plus?: Partial<Record<keyof Concurso, unknown>>) => lireConcurso(concurso(plus), AUJOURDHUI)
const bilan = (...plus: Partial<Record<keyof Concurso, unknown>>[]) => bilanDesConcursos(plus.map(lire))

describe('référence et taxe', () => {
  it('la référence reprend les six derniers caractères de l’identifiant', () => {
    expect(referenceDuConcurso('0a1b2c3d-abcdef')).toBe('AO-abcdef')
  })
  it('la taxe suit le pays', () => {
    expect([taxeDuPays('PT'), taxeDuPays('FR')]).toEqual([{ taux: 0.23, nom: 'IVA' }, { taux: 0.2, nom: 'TVA' }])
  })
})

describe('lire un appel d’offres', () => {
  it('compte les jours qui restent, et le total de ses lots au centime', () => {
    const lots = [lot('1', 'Muro', 0.1), lot('2', 'Laje', 0.2)]
    expect(lire({ lots })).toMatchObject({ jours: 10, total: 0.3, lots })
    expect(lire({ dateRemise: '2030-05-08' }).jours).toBe(-2)
  })

  it.each([undefined, null, '', 'maio', '2030-02-31', '0203-05-20', '2130-05-20', 20300520])('date illisible (%j) : pas de date, pas de délai', (dateRemise) => {
    expect(lire({ dateRemise })).toMatchObject({ dateRemise: '', jours: null })
  })
  it('un horodatage vaut son jour', () => {
    expect(lire({ dateRemise: '2030-05-20T00:00:00+00:00' })).toMatchObject({ dateRemise: '2030-05-20', jours: 10 })
  })

  it.each([null, undefined, {}, 'texte', 12])('sans liste de lots (%j) : aucun lot', (lots) => {
    expect(lire({ lots })).toMatchObject({ lots: [], total: 0 })
  })
  it('un lot abîmé n’arrête rien : montant en texte lu, montant illisible à zéro, ligne qui n’en est pas une écartée', () => {
    const lots = [null, 'x', { numero: 3, designation: null, montantHT: '40,5' }, { designation: 'Laje', montantHT: 'beaucoup' }]
    expect(lire({ lots })).toMatchObject({ total: 40.5, lots: [lot('3', '', 40.5), lot('', 'Laje', 0)] })
  })
  it('titre, client et budget abîmés : du texte et un nombre, jamais NaN', () => {
    expect(lire({ titre: null, client: undefined, montantEstime: 'x' })).toMatchObject({ titre: '', client: '', montantEstime: 0 })
    expect(lire({ montantEstime: '1250,5' }).montantEstime).toBe(1250.5)
  })
})

describe('bilan de la société', () => {
  it('range par statut ; à préparer, la remise la plus proche d’abord et les appels d’offres sans date à la fin', () => {
    const { enCours, soumis, gagnes, perdus } = bilan(
      { titre: 'Sans date', dateRemise: '' }, { titre: 'Loin', dateRemise: '2030-08-01' }, { titre: 'Proche', dateRemise: '2030-05-11' },
      { titre: 'S', statut: 'soumis' }, { titre: 'G', statut: 'gagné' }, { titre: 'P', statut: 'perdu' }, { titre: '?', statut: 'archivé' },
    )
    expect([enCours, soumis, gagnes, perdus].map((liste) => liste.map(({ titre }) => titre))).toEqual([['Proche', 'Loin', 'Sans date'], ['S'], ['G'], ['P']])
  })

  it('en jeu : à préparer et soumis, le plus gros budget d’abord ; un jugé n’y est plus', () => {
    const { enJeu, montantEnJeu } = bilan({ montantEstime: 100.1 }, { montantEstime: 300.2, statut: 'soumis' }, { montantEstime: 900, statut: 'gagné' }, { montantEstime: 800, statut: 'perdu' })
    expect(enJeu.map(({ montantEstime }) => montantEstime)).toEqual([300.2, 100.1])
    expect(montantEnJeu).toBe(400.3)
  })

  it('taux de réussite : les gagnés parmi les jugés ; inconnu tant que rien n’est jugé', () => {
    expect(bilan({ statut: 'gagné' }, { statut: 'perdu' }, { statut: 'perdu' }, {}, { statut: 'soumis' }).tauxDeReussite).toBeCloseTo(100 / 3)
    expect(bilan({ statut: 'perdu' }).tauxDeReussite).toBe(0)
    expect(bilan({}, { statut: 'soumis' }).tauxDeReussite).toBeNull()
  })

  it('prochaine remise : la plus proche à préparer, aujourd’hui compris ; ni une date passée, ni un appel d’offres déjà soumis', () => {
    expect(bilan({ dateRemise: '2030-05-09' }, { dateRemise: '2030-05-11', statut: 'soumis' }, { dateRemise: '2030-06-01' }).prochaine?.dateRemise).toBe('2030-06-01')
    expect(bilan({ dateRemise: AUJOURDHUI }).prochaine?.jours).toBe(0)
    expect(bilan({ dateRemise: '2030-05-09' }, { dateRemise: '' }).prochaine).toBeUndefined()
  })

  it('montant par statut, dans l’ordre des statuts, sans ceux qui n’ont aucun budget', () => {
    expect(bilan({ statut: 'perdu', montantEstime: 5 }, { montantEstime: 7 }, { montantEstime: 3 }, { statut: 'soumis', montantEstime: 0 }).parStatut)
      .toEqual([{ statut: 'en_cours', montant: 10 }, { statut: 'perdu', montant: 5 }])
  })
})

describe('un métré', () => {
  it('part du budget déjà chiffrée ; elle peut dépasser 100, et n’existe pas sans budget', () => {
    const lots = [lot('1', 'Muro', 300)]
    expect(partChiffree(lire({ lots }))).toBe(30)
    expect(partChiffree(lire({ lots, montantEstime: 200 }))).toBe(150)
    expect(partChiffree(lire({ lots, montantEstime: 0 }))).toBeNull()
  })

  it('les huit plus gros lots, avec leur part du total de tous', () => {
    const lots = Array.from({ length: 10 }, (_, i) => lot(String(i + 1), `Lot ${i + 1}`, i + 1))
    const gros = plusGrosLots(lire({ lots }))
    expect(gros.map(({ numero }) => numero)).toEqual(['10', '9', '8', '7', '6', '5', '4', '3'])
    expect(gros[0].part).toBeCloseTo(1000 / 55)
  })
  it('un total nul ne donne pas de part', () => {
    expect(plusGrosLots(lire({ lots: [lot('1', 'Muro', 0), lot('2', 'Laje', 0)] })).map(({ part }) => part)).toEqual([0, 0])
  })

  it.each([
    [[], 1], [['1', '2'], 3], [['1', '2', '5'], 6], [['A', 'B'], 3], [['1.1', '1.2'], 3], [['', ''], 3],
  ])('numéros %j : le prochain lot est le %i', (numeros, attendu) => {
    expect(numeroDuProchainLot(numeros.map((numero) => lot(numero, 'Muro', 1)))).toBe(String(attendu))
  })
})

describe('fichier exporté', () => {
  it('un appel d’offres abîmé s’exporte aussi, sans « Invalid Date » ni « NaN »', () => {
    const lu = lire({ titre: 'Muro de suporte', dateRemise: 'maio', lots: [{ montantHT: 'x' }] })
    expect(texteDuMetre(lu, 'FR', false)).toBe(
      `DPGF — Muro de suporte\nClient : Cliente A\nDate remise : \n\nLOT  — ${' '.repeat(40)} 0 € HT\n\nTOTAL HT : 0 €\nTVA 20% : 0 €\nTOTAL TTC : 0 €`,
    )
    expect(fichierDuMetre(lu, false)).toBe('DPGF_Muro_de_suporte.txt')
  })
  it('la taxe suit le pays, les mots la langue', () => {
    expect(texteDuMetre(lire({ lots: [lot('1', 'Muro', 100)] }), 'PT', false)).toContain('IVA 23% : 23 €\nTOTAL TTC : 123 €')
    expect(texteDuMetre(lire({ lots: [lot('1', 'Muro', 100)] }), 'FR', true)).toContain('TVA 20%: 20 €\nTOTAL c/ IVA: 120 €')
  })
})
