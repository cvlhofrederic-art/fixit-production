// tests/lib/rentabilite/periode-frais-structure.test.ts
//
// Période de référence des charges fixes de chaque obra (écran Rentabilité, décision « méthode pro » de Frédéric du
// 29/11/2026). La période couvre les 12 mois qui se terminent à la fin de l'obra, ou aujourd'hui si elle finit plus tard ;
// elle part de la première obra commencée si l'historique est plus jeune. Le CA produit pendant la période est celui des
// obras commencées, étalé sur leur durée, plus celui de l'obra elle-même. Taux de frais de structure = charges de la
// période ÷ CA de la période. Données fictives.

import { describe, expect, it } from 'vitest'
import { periodesFraisStructure, tauxFraisStructure, type ObraPourPeriode } from '@/lib/rentabilite/periode-frais-structure'
import { calculeQuotePartFixes } from '@/lib/rentabilite/repartition'

const AUJOURDHUI = '2026-11-29'
const JOURS_PAR_MOIS = 365.25 / 12

const obra = (o: Partial<ObraPourPeriode> & { id: string }): ObraPourPeriode => ({ statut: 'En cours', ca: 0, ...o })
const periodes = (obras: ObraPourPeriode[]) => periodesFraisStructure(obras, AUJOURDHUI)
const quotePart = (o: ObraPourPeriode, obras: ObraPourPeriode[], chargesMensuelles: number) => {
  const p = periodes(obras).get(o.id)
  if (!p) throw new Error(`pas de période pour ${o.id}`)
  return calculeQuotePartFixes({
    mode: 'prorata_ca', ca_chantier: o.ca, ca_total_periode: p.caPeriode,
    jours_chantier: 0, jours_total_periode: 22, charges_fixes_mensuelles: chargesMensuelles, duree_mois: p.mois,
  })
}

// Société dont l'historique dépasse un an : une obra en cours (fin prévue dépassée), une terminée aujourd'hui, une ancienne.
const GAIA = obra({ id: 'gaia', statut: 'En cours', dateDebut: '2026-10-01', dateFin: '2026-11-20', ca: 30000 })
const MAIA = obra({ id: 'maia', statut: 'Terminé', dateDebut: '2026-03-01', dateFin: '2026-11-29', ca: 10000 })
const ESCOLA = obra({ id: 'escola', statut: 'Terminé', dateDebut: '2024-10-31', dateFin: '2025-10-31', ca: 20000 })
const HISTORIQUE = [GAIA, MAIA, ESCOLA]

describe('periodesFraisStructure', () => {
  it('année pleine : 12 mois, CA des obras produit dans ces 12 mois (40 000 €, sans l’obra finie avant)', () => {
    const p = periodes(HISTORIQUE)
    expect(p.get('gaia')).toEqual({ mois: 12, caPeriode: 40000 })
    expect(p.get('maia')).toEqual({ mois: 12, caPeriode: 40000 })
  })

  it('obra ancienne : le taux de SA période (spécification § 6), quote-part bornée par les charges de cette période', () => {
    // Du 31/10/2024 au 31/10/2025 : elle seule a produit du CA ; elle porte les 12 mois de charges, 3 600 €, pas plus.
    expect(periodes(HISTORIQUE).get('escola')).toEqual({ mois: 12, caPeriode: 20000 })
    expect(quotePart(ESCOLA, HISTORIQUE, 300)).toBe(3600)
  })

  it('obra à cheval sur le début de la période : seule la part de son CA produite dans la période compte', () => {
    // 36 500 € du 29/05/2025 au 29/05/2026 (365 jours) ; 181 jours dans la période du 29/11/2025 au 29/11/2026.
    const x = obra({ id: 'x', statut: 'Terminé', dateDebut: '2025-05-29', dateFin: '2026-05-29', ca: 36500 })
    const y = obra({ id: 'y', statut: 'En cours', dateDebut: '2026-11-01', ca: 10000 })
    expect(periodes([x, y]).get('y')).toEqual({ mois: 12, caPeriode: 18100 + 10000 })
  })

  it('historique plus jeune qu’un an : la période part de la première obra, durée exacte (89 jours)', () => {
    const maiaRecente = { ...MAIA, dateDebut: '2026-09-01' }
    const p = periodes([GAIA, maiaRecente]).get('gaia')
    expect(p?.mois).toBeCloseTo(89 / JOURS_PAR_MOIS, 10)
    expect(p?.caPeriode).toBe(40000)
  })

  it('obra en attente sans date : hors du CA des autres ; son propre taux compte son CA', () => {
    const attente = obra({ id: 'attente', statut: 'En attente', createdAt: '2026-06-01T10:00:00Z', ca: 200000 })
    const p = periodes([...HISTORIQUE, attente])
    expect(p.get('gaia')).toEqual({ mois: 12, caPeriode: 40000 }) // inchangé : elle n'a encore rien produit
    expect(p.get('attente')).toEqual({ mois: 12, caPeriode: 240000 })
  })

  it('obra à venir : taux des mois écoulés, son CA compris en entier ; jamais de période sur les mois à venir', () => {
    // Société jeune : 5 000 € en cours depuis le 01/10/2026 ; 100 000 € signés du 10/01 au 30/06/2027 ; 2 000 €/mois.
    const a = obra({ id: 'a', statut: 'En cours', dateDebut: '2026-10-01', ca: 5000 })
    const b = obra({ id: 'b', statut: 'En attente', dateDebut: '2027-01-10', dateFin: '2027-06-30', ca: 100000 })
    const p = periodes([a, b])
    expect(p.get('a')).toEqual({ mois: 59 / JOURS_PAR_MOIS, caPeriode: 5000 }) // B n'a rien produit dans la période de A
    expect(p.get('b')).toEqual({ mois: 59 / JOURS_PAR_MOIS, caPeriode: 105000 }) // du 01/10 au 29/11/2026
    // 2 000 € × 59 jours ÷ 30,44 = 3 876,80 € de charges écoulées ; B en porte 100/105, soit 3 692,19 € (et pas 80 000 €).
    expect(quotePart(b, [a, b], 2000)).toBeCloseTo(3692.19, 2)
  })

  it('obra à venir sans aucune obra commencée : la durée prévue de l’obra elle-même', () => {
    const b = obra({ id: 'b', statut: 'En attente', dateDebut: '2027-01-10', dateFin: '2027-06-30', ca: 100000 })
    // Du 10/01 au 30/06/2027 : 171 jours ; elle porte les charges de sa propre durée.
    expect(periodes([b]).get('b')).toEqual({ mois: 171 / JOURS_PAR_MOIS, caPeriode: 100000 })
  })

  it('société mûre : obra longue en cours, obra à venir, fin saisie en 2036 gardent un taux proche du taux réel (20 %)', () => {
    // 50 000 € de CA par mois depuis décembre 2025 (une obra par mois), 10 000 €/mois de charges : 20 % du CA.
    const mensuelles = Array.from({ length: 12 }, (_, i) => {
      const debut = new Date(Date.UTC(2025, 11 + i, 1)), fin = new Date(Date.UTC(2025, 12 + i, 0))
      return obra({
        id: `m${i}`, statut: i === 11 ? 'En cours' : 'Terminé', ca: 50000,
        dateDebut: debut.toISOString().slice(0, 10), dateFin: fin.toISOString().slice(0, 10),
      })
    })
    const longue = obra({ id: 'longue', statut: 'En cours', dateDebut: '2026-11-01', dateFin: '2027-10-31', ca: 120000 })
    const avenir = obra({ id: 'avenir', statut: 'En attente', dateDebut: '2027-08-01', dateFin: '2027-08-31', ca: 20000 })
    const faute = obra({ id: 'faute', statut: 'En cours', dateDebut: '2026-11-01', dateFin: '2036-11-01', ca: 50000 })
    const obras = [...mensuelles, longue, avenir, faute]
    const p = periodes(obras)
    for (const o of [mensuelles[10], longue, avenir, faute]) {
      const taux = tauxFraisStructure(10000, p.get(o.id) as { mois: number; caPeriode: number })
      expect(taux, o.id).toBeGreaterThan(0.15)
      expect(taux, o.id).toBeLessThan(0.21)
    }
  })

  it('obras laissées « En attente » aux dates passées : comptées comme commencées, mêmes périodes', () => {
    const dates = [['2026-09-01', '2026-09-30'], ['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-25']]
    const avecStatut = (statut: string) => dates.map(([dateDebut, dateFin], i) => obra({ id: `s${i}`, statut, dateDebut, dateFin, ca: 30000 }))
    expect(periodes(avecStatut('En attente'))).toEqual(periodes(avecStatut('Terminé')))
  })

  it('obra en cours dont la fin prévue est passée : elle court jusqu’à aujourd’hui', () => {
    const longue = obra({ id: 'longue', statut: 'En cours', dateDebut: '2026-01-01', dateFin: '2026-05-31', ca: 10000 })
    const recente = obra({ id: 'recente', statut: 'En cours', dateDebut: '2026-11-01', ca: 1000 })
    // Sa période se termine aujourd'hui ; son CA est étalé du 01/01 au 29/11/2026, entièrement dans la période.
    expect(periodes([longue, recente]).get('longue')?.caPeriode).toBe(11000)
  })

  it('obra commencée aujourd’hui, seule : un jour de charges au moins', () => {
    const p = periodes([obra({ id: 'jour', dateDebut: AUJOURDHUI, ca: 5000 })]).get('jour')
    expect(p?.mois).toBeCloseTo(1 / JOURS_PAR_MOIS, 10)
    expect(p?.caPeriode).toBe(5000)
  })

  it('obra commencée il y a exactement un an : 12 mois, pas plus', () => {
    expect(periodes([obra({ id: 'an', dateDebut: '2025-11-29', ca: 5000 })]).get('an')?.mois).toBe(12)
    expect(periodes([obra({ id: 'vieille', dateDebut: '2020-01-01', ca: 5000 })]).get('vieille')?.mois).toBe(12)
  })

  it('sans aucune date : CA compté en entier, année pleine', () => {
    expect(periodes([obra({ id: 'nue', ca: 8000 })]).get('nue')).toEqual({ mois: 12, caPeriode: 8000 })
  })

  it('date de début absente : date de création pour une obra en cours, jamais pour une obra en attente', () => {
    const enCours = obra({ id: 'c', createdAt: '2026-10-01T09:30:00Z', ca: 30000 })
    expect(periodes([enCours]).get('c')?.mois).toBeCloseTo(59 / JOURS_PAR_MOIS, 10)
    // En attente, créée le 01/10 sans date prévue : sans date, donc sans historique, une année pleine.
    const attente = obra({ id: 'a', statut: 'En attente', createdAt: '2026-10-01T09:30:00Z', ca: 30000 })
    expect(periodes([attente]).get('a')).toEqual({ mois: 12, caPeriode: 30000 })
  })

  it('obra terminée sans date de fin : elle s’arrête à son début', () => {
    const courte = obra({ id: 'courte', statut: 'Terminé', dateDebut: '2025-06-01', ca: 20000 })
    const p = periodes([courte, GAIA])
    expect(p.get('gaia')?.caPeriode).toBe(30000) // finie avant la période de Gaia
  })

  it('obra annulée : pas de période ; CA négatif ou non numérique : ignoré', () => {
    const p = periodes([
      GAIA,
      obra({ id: 'annulee', statut: 'Annulé', dateDebut: '2026-10-01', ca: 99999 }),
      obra({ id: 'negatif', dateDebut: '2026-10-01', ca: -500 }),
      obra({ id: 'nan', dateDebut: '2026-10-01', ca: Number.NaN }),
    ])
    expect(p.has('annulee')).toBe(false)
    expect(p.get('gaia')?.caPeriode).toBe(30000)
  })

  it('date du jour illisible : erreur plutôt qu’un calcul faux', () => {
    expect(() => periodesFraisStructure([], 'hier')).toThrow(/illisible/)
  })

  it('aucune obra de 12 mois au plus ne porte plus que les charges de sa période', () => {
    const obras = [
      ...HISTORIQUE,
      obra({ id: 'a', statut: 'En attente', dateDebut: '2027-02-01', dateFin: '2027-03-31', ca: 250000 }),
      obra({ id: 'b', statut: 'Terminé', dateDebut: '2023-01-01', dateFin: '2023-02-01', ca: 100000 }),
      obra({ id: 'c', statut: 'En cours', dateDebut: '2026-11-28', ca: 1 }),
    ]
    const p = periodes(obras)
    for (const o of obras) {
      const periode = p.get(o.id)
      if (!periode) throw new Error(`pas de période pour ${o.id}`)
      expect(quotePart(o, obras, 1000)).toBeLessThanOrEqual(1000 * periode.mois + 0.01)
    }
  })
})

describe('tauxFraisStructure', () => {
  it('300 €/mois sur 12 mois face à 40 000 € de CA : 9 % ; obras de 30 000 € et 10 000 € → 2 700 € et 900 €', () => {
    expect(tauxFraisStructure(300, { mois: 12, caPeriode: 40000 })).toBeCloseTo(0.09, 10)
    expect(quotePart(GAIA, HISTORIQUE, 300)).toBe(2700)
    expect(quotePart(MAIA, HISTORIQUE, 300)).toBe(900)
  })

  it('sans CA dans la période, ou sans charges : taux nul', () => {
    expect(tauxFraisStructure(300, { mois: 12, caPeriode: 0 })).toBe(0)
    expect(tauxFraisStructure(0, { mois: 12, caPeriode: 40000 })).toBe(0)
  })
})
