// Déclaration sociale (lib/declaration-sociale.ts, getCAFactures) : une facture réglée par des acomptes émis SUR elle
// (« → Acompte » de la liste des factures) ne compte qu'une fois. Défaut antérieur relevé par la relecture adverse du
// 02/12/2026 ; l'écran (DeclarationSocialeSection) n'est pas monté aujourd'hui, la route l'est.
//
// France : CA ENCAISSÉ de la période, daté par `paid_at`. Un acompte payé dans la période y entre ; la facture parente
// marquée payée n'y apporte que son reste (son montant moins ses acomptes payés, quelle que soit leur date).
// Portugal : CA ÉMIS de la période, daté par `created_at`. La facture parente y entre ; ses acomptes, non.
// Un acompte émis sur un DEVIS reste compté dans les deux pays.
import { describe, it, expect, vi, beforeEach } from 'vitest'

type Ligne = Record<string, unknown>

// Faux client supabase-js limité à ce que lit getCAFactures : select (alias et chemins JSON `raw_data->>champ`
// compris), eq, gte, lte, in, et l'attente directe. `sansRawData` simule une base sans la colonne raw_data.
const base = vi.hoisted(() => ({ factures: [] as Ligne[], sansRawData: false, selects: [] as string[] }))

vi.mock('@/lib/supabase-server', () => {
  const valeur = (ligne: Ligne, chemin: string): unknown => {
    const [colonne, champ] = chemin.split('->>')
    if (champ === undefined) return ligne[colonne] ?? null
    const json = ligne[colonne] as Ligne | null | undefined
    const v = json?.[champ]
    return v === undefined || v === null ? null : String(v)
  }
  const from = (table: string) => {
    if (table !== 'factures') throw new Error(`table inattendue : ${table}`)
    let colonnes = '*'
    const filtres: Array<(l: Ligne) => boolean> = []
    const executer = () => {
      base.selects.push(colonnes)
      const chemins = colonnes.split(',').map((c) => c.trim())
      if (base.sansRawData && chemins.some((c) => c.includes('raw_data'))) {
        return { data: null, error: { code: '42703', message: 'column factures.raw_data does not exist' } }
      }
      const lignes = base.factures.filter((l) => filtres.every((f) => f(l)))
      const data = lignes.map((l) => Object.fromEntries(chemins.map((c) => {
        const [alias, expr] = c.includes(':') ? c.split(':') : [c, c]
        return [alias, valeur(l, expr)]
      })))
      return { data, error: null }
    }
    // Le constructeur de supabase-js s'attend directement : une vraie promesse, exécutée après la chaîne de filtres
    // (posés de façon synchrone), à laquelle on accroche les méthodes du constructeur.
    const attendue = Promise.resolve().then(executer)
    const q = Object.assign(attendue, {
      select(c: string) { colonnes = c; return q },
      eq(c: string, v: unknown) { filtres.push((l) => valeur(l, c) === v); return q },
      gte(c: string, v: string) { filtres.push((l) => { const x = valeur(l, c); return typeof x === 'string' && x >= v }); return q },
      lte(c: string, v: string) { filtres.push((l) => { const x = valeur(l, c); return typeof x === 'string' && x <= v }); return q },
      in(c: string, v: unknown[]) { filtres.push((l) => v.includes(valeur(l, c))); return q },
    })
    return q
  }
  return { supabaseAdmin: { from } }
})

import { getCAFactures } from '@/lib/declaration-sociale'

const ARTISAN = 'artisan-decl'

const facture = (numero: string, totalHt: number, champs: Ligne, raw: Ligne = {}): Ligne => ({
  artisan_id: ARTISAN, numero, total_ht_cents: totalHt * 100, status: 'pending', paid_at: null, created_at: null,
  raw_data: { docType: 'facture', docNumber: numero, ...raw }, ...champs,
})

// Facture de 10 000 € HT émise le 1er octobre ; « → Acompte » : 30 % le 2 octobre, 70 % le 3 novembre.
const FACTURE = (champs: Ligne) => facture('FACT-2026-010', 10000, { created_at: '2026-10-01T09:00:00+00:00', ...champs }, { factureSubType: 'standard' })
const ACOMPTE_1 = (champs: Ligne) => facture('AC-2026-001', 3000, { created_at: '2026-10-02T09:00:00+00:00', ...champs }, { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-010' })
const ACOMPTE_2 = (champs: Ligne) => facture('AC-2026-002', 7000, { created_at: '2026-11-03T09:00:00+00:00', ...champs }, { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-010' })
const ACOMPTE_SUR_DEVIS = (champs: Ligne) => facture('AC-2026-009', 1500, { created_at: '2026-11-04T09:00:00+00:00', ...champs }, { factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-004' })

const payee = (jour: string) => ({ status: 'paid', paid_at: `${jour}T12:00:00+00:00` })
// Midi UTC : la date du jour est la même dans tous les fuseaux d'Europe.
const jour = (iso: string) => new Date(`${iso}T12:00:00Z`)

beforeEach(() => {
  base.factures = []
  base.sansRawData = false
  base.selects = []
})

describe('France — CA encaissé : la facture parente n\'apporte que son reste', () => {
  it('acompte payé en octobre, facture et second acompte payés en novembre : 7 000 € en novembre, et non 17 000 €', async () => {
    base.factures = [FACTURE(payee('2026-11-20')), ACOMPTE_1(payee('2026-10-05')), ACOMPTE_2(payee('2026-11-10'))]
    const r = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'FR')
    // Second acompte (7 000) + reste de la facture (10 000 − 3 000 − 7 000 = 0).
    expect(r.montant).toBe(7000)
    // Le nombre de documents payés dans la période ne change pas de sens.
    expect(r.nb_factures).toBe(2)
  })

  it('octobre : le premier acompte seul', async () => {
    base.factures = [FACTURE(payee('2026-11-20')), ACOMPTE_1(payee('2026-10-05')), ACOMPTE_2(payee('2026-11-10'))]
    const r = await getCAFactures(ARTISAN, jour('2026-10-01'), jour('2026-10-31'), 'FR')
    expect(r.montant).toBe(3000)
  })

  it('premier acompte payé, puis la facture marquée payée pour le reste : 3 000 + 7 000 sur l\'année', async () => {
    base.factures = [FACTURE(payee('2026-11-20')), ACOMPTE_1(payee('2026-10-05')), ACOMPTE_2({ status: 'pending' })]
    const r = await getCAFactures(ARTISAN, jour('2026-01-01'), jour('2026-12-31'), 'FR')
    expect(r.montant).toBe(10000)
  })

  it('un acompte payé APRÈS la période ne change pas le chiffre de cette période', async () => {
    // Relecture adverse : le chiffre d'un trimestre clos ne doit pas bouger après coup. Saisie à rebours (acompte marqué
    // payé après sa facture) : il compte dans sa propre période.
    base.factures = [FACTURE(payee('2026-11-20')), ACOMPTE_1(payee('2026-12-05'))]
    const novembre = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'FR')
    expect(novembre.montant).toBe(10000)
    const decembre = await getCAFactures(ARTISAN, jour('2026-12-01'), jour('2026-12-31'), 'FR')
    expect(decembre.montant).toBe(3000)
  })

  it('facture payée sans acompte : inchangé', async () => {
    base.factures = [FACTURE(payee('2026-11-20'))]
    const r = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'FR')
    expect(r).toEqual({ montant: 10000, nb_factures: 1 })
  })

  it('acompte sur DEVIS payé : compté en entier, comme avant', async () => {
    base.factures = [ACOMPTE_SUR_DEVIS(payee('2026-11-06'))]
    const r = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'FR')
    expect(r).toEqual({ montant: 1500, nb_factures: 1 })
  })

  it('base sans colonne raw_data : l\'ancienne lecture, sans rien perdre', async () => {
    base.sansRawData = true
    base.factures = [FACTURE(payee('2026-11-20'))]
    const r = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'FR')
    expect(r).toEqual({ montant: 10000, nb_factures: 1 })
  })
})

describe('Portugal — CA émis : la facture parente, pas ses acomptes', () => {
  it('trimestre : 10 000 € pour la facture et ses deux acomptes, et non 20 000 €', async () => {
    base.factures = [FACTURE({}), ACOMPTE_1({}), ACOMPTE_2({})]
    const r = await getCAFactures(ARTISAN, jour('2026-10-01'), jour('2026-12-31'), 'PT')
    expect(r.montant).toBe(10000)
  })

  it('second acompte émis en novembre, sa facture en octobre : rien de plus en novembre', async () => {
    base.factures = [FACTURE({}), ACOMPTE_1({}), ACOMPTE_2({})]
    const r = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'PT')
    expect(r.montant).toBe(0)
  })

  it('acompte sur DEVIS émis dans la période : compté, comme avant', async () => {
    base.factures = [ACOMPTE_SUR_DEVIS({})]
    const r = await getCAFactures(ARTISAN, jour('2026-11-01'), jour('2026-11-30'), 'PT')
    expect(r).toEqual({ montant: 1500, nb_factures: 1 })
  })

  it('base sans colonne raw_data : l\'ancienne lecture', async () => {
    base.sansRawData = true
    base.factures = [FACTURE({}), ACOMPTE_1({})]
    const r = await getCAFactures(ARTISAN, jour('2026-10-01'), jour('2026-12-31'), 'PT')
    expect(r).toEqual({ montant: 13000, nb_factures: 2 })
  })
})
