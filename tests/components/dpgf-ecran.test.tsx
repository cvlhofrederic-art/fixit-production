// tests/components/dpgf-ecran.test.tsx
//
// Écran « Appels d'offres / Métrés » actuel (components/dashboard/btp/DPGFSection.tsx). Écrits le 26/12/2026 sur l'ancien
// code, avant de sortir sa logique dans hooks/dashboard/useConcursos.ts : envois exacts au serveur, fichier exporté au
// caractère près, saisies gardées ou remises à zéro. Les textes portugais ont déjà leurs essais (i18n-pt-modules-btp), le
// taux du pays de la fiche aussi (pays-de-la-fiche-ecrans).
// Les cas « comme aujourd'hui » figent un comportement connu, pas un souhait. Seule la partie « après la réponse du serveur »
// est venue avec le hook : le statut changeait à l'écran même refusé, et une réponse tardive rouvrait l'appel d'offres quitté.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
    },
  },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { DPGFSection } from '@/components/dashboard/btp/DPGFSection'
import { LanguageProvider } from '@/lib/i18n/context'

type Ligne = Record<string, unknown>
const lot = (numero: string, designation: string, montantHT: number) => ({ numero, designation, montantHT })
const appel = (id: string, plus: Ligne = {}): Ligne => ({
  id, titre: 'Escola Nova', client: 'Cliente A', date_remise: '2027-02-10', montant_estime: 20000, statut: 'en_cours',
  lots: [lot('1', 'Fundações', 1234.5)], ...plus,
})

/** Lignes en base, lues et écrites par le serveur simulé. */
let base: Ligne[]
let envois: Array<{ table: string; action: string; id?: string; data?: Ligne }>
let refuser: boolean
/** Tant qu'elle est en place, la réponse aux écritures attend ce signal. */
let retenue: Promise<void> | undefined

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
const lue = (ligne: Ligne) => (typeof ligne.lots === 'string' ? { ...ligne, lots: JSON.parse(ligne.lots) as unknown } : ligne)
function ecrire({ action, id, data }: (typeof envois)[number]) {
  if (refuser) return json({ error: 'Refusé.' }, 500)
  const ligne = lue(action === 'update' ? { ...base.find((a) => a.id === id), ...data } : { id: 'appel-neuf-123456', ...data })
  base = action === 'update' ? base.map((a) => (a.id === id ? ligne : a)) : [ligne, ...base]
  return json({ row: ligne }, 201)
}

// Un compte par rendu : le hook garde ses lectures en cache par compte.
let comptes = 0
const monter = (langue: 'fr' | 'pt' = 'fr') => {
  comptes += 1
  return render(
    <LanguageProvider initialLocale={langue}><DPGFSection orgRole="pro_societe" userId={`fiche-${comptes}`} authUserId={`compte-${comptes}`} /></LanguageProvider>,
  )
}
/** Nombre comme l'écran l'écrit. */
const nombre = (montant: number, locale = 'fr-FR') => montant.toLocaleString(locale)
const tableaux = () => [...document.querySelectorAll('table')].map((table) => [...table.querySelectorAll('tbody tr')])
const lignesListe = () => tableaux()[0] ?? []
const textes = (lignes: Element[]) => lignes.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent))
const lots = () => textes(tableaux()[1] ?? [])
const totaux = () => [...document.querySelectorAll('tfoot td:last-child')].map((td) => td.textContent)
const titreDetail = () => document.querySelector('.carte-entete .v5-st')?.textContent
const statutChoisi = () => document.querySelector('.carte-entete .v5-btn-p')?.textContent
const bouton = (nom: string) => screen.getByRole<HTMLButtonElement>('button', { name: nom })
const ouvrir = async (rang = 0) => {
  await waitFor(() => expect(textes(lignesListe())[rang]?.length).toBe(6))
  fireEvent.click(lignesListe()[rang])
}
const champsLot = () => [...document.querySelectorAll<HTMLInputElement>('.carte-tableau input')]
const remplirLot = (numero: string, designation: string, montant: string) => {
  [numero, designation, montant].forEach((value, i) => fireEvent.change(champsLot()[i], { target: { value } }))
}

beforeEach(() => {
  base = []
  envois = []
  refuser = false
  retenue = undefined
  localStorage.clear()
  vi.mocked(toast.error).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (init?.method !== 'POST') return json({ dpgf: base })
    const corps = JSON.parse(String(init.body)) as (typeof envois)[number]
    envois.push(corps)
    await retenue
    return ecrire(corps)
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Appels d’offres : la liste et le détail', () => {
  it('montre chaque appel d’offres dans l’ordre du serveur, référence, date et budget compris', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 30, 10, 0) })
    base = [
      appel('0000-aaa-261111'), appel('0000-bbb-262222', { titre: 'Muro', date_remise: null, montant_estime: 0, statut: 'soumis' }),
      appel('0000-ccc-263333', { date_remise: '2027-01-20', statut: 'gagné' }), appel('0000-ddd-264444', { date_remise: '2027-03-01', statut: 'perdu' }),
    ]
    monter()
    expect(document.body.textContent).toContain('Chargement...')
    await waitFor(() => expect(lignesListe()).toHaveLength(4))
    const budget = `${nombre(20000)} €`
    expect(textes(lignesListe())).toEqual([
      ['AO-261111', 'Escola Nova', 'Cliente A', '10/02/2027 ⚠️', budget, 'en cours'], ['AO-262222', 'Muro', 'Cliente A', '—', '—', 'soumis'],
      ['AO-263333', 'Escola Nova', 'Cliente A', '20/01/2027', budget, 'gagné'], ['AO-264444', 'Escola Nova', 'Cliente A', '01/03/2027', budget, 'perdu'],
    ])
    expect(titreDetail()).toBeUndefined()
  })

  it('le détail écrit chaque lot, le total et le total taxe comprise', async () => {
    base = [appel('a', { lots: [lot('1', 'Fundações', 1234.5), lot('2', 'Cobertura', 765.5)] })]
    monter()
    await ouvrir()
    expect(titreDetail()).toBe('DPGF — Escola Nova')
    expect(lots()).toEqual([['1', 'Fundações', `${nombre(1234.5)} €`], ['2', 'Cobertura', `${nombre(765.5)} €`]])
    expect(totaux()).toEqual([`${nombre(2000)} €`, `${nombre(2400)} €`])
    expect(statutChoisi()).toBe('en cours')
  })
})

describe('Appels d’offres : créer', () => {
  const champs = () => [...document.querySelectorAll<HTMLInputElement>('.v5-fr input')]
  const nouveau = () => fireEvent.click(bouton('+ Nouvel appel'))
  const remplir = () => ['Escola Nova', 'Cliente A', '2027-02-10', '20000.5'].forEach((value, i) => fireEvent.change(champs()[i], { target: { value } }))

  it('le titre est obligatoire ; l’appel d’offres créé s’ouvre, sans lot et en cours', async () => {
    monter()
    nouveau()
    expect(bouton('Créer').disabled).toBe(true)
    remplir()
    fireEvent.click(bouton('Créer'))
    await waitFor(() => expect(titreDetail()).toBe('DPGF — Escola Nova'))
    expect(envois).toEqual([{
      table: 'dpgf_btp', action: 'insert',
      data: { titre: 'Escola Nova', client: 'Cliente A', date_remise: '2027-02-10', montant_estime: 20000.5, statut: 'en_cours', lots: '[]' },
    }])
    expect(lots()).toEqual([])
    expect(champs()).toEqual([])
    // La saisie reste dans le formulaire, comme aujourd'hui.
    nouveau()
    expect(champs().map((champ) => champ.value)).toEqual(['Escola Nova', 'Cliente A', '2027-02-10', '20000.5'])
  })

  it('refusé par le serveur : le formulaire reste ouvert avec sa saisie, et rien ne s’ouvre', async () => {
    refuser = true
    monter()
    nouveau()
    remplir()
    fireEvent.click(bouton('Créer'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(champs()[0].value).toBe('Escola Nova')
    expect(titreDetail()).toBeUndefined()
  })
})

describe('Appels d’offres : ajouter un lot', () => {
  it('envoie tous les lots, le nouveau en dernier, puis vide la ligne de saisie', async () => {
    base = [appel('a')]
    monter()
    await ouvrir()
    expect(bouton('+').disabled).toBe(true)
    remplirLot('2', 'Cobertura', '765.5')
    fireEvent.click(bouton('+'))
    await waitFor(() => expect(lots()).toHaveLength(2))
    expect(envois).toEqual([{ table: 'dpgf_btp', action: 'update', id: 'a', data: { lots: JSON.stringify([lot('1', 'Fundações', 1234.5), lot('2', 'Cobertura', 765.5)]) } }])
    expect(totaux()[0]).toBe(`${nombre(2000)} €`)
    expect(champsLot().map((champ) => champ.value)).toEqual(['', '', ''])
  })

  it('refusé par le serveur : les lots affichés ne changent pas, la saisie reste', async () => {
    base = [appel('a')]
    refuser = true
    monter()
    await ouvrir()
    remplirLot('2', 'Cobertura', '765.5')
    fireEvent.click(bouton('+'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(lots()).toHaveLength(1)
    expect(champsLot().map((champ) => champ.value)).toEqual(['2', 'Cobertura', '765.5'])
  })
})

describe('Appels d’offres : changer de statut', () => {
  it('n’envoie que le statut, dans la valeur enregistrée, et l’affiche', async () => {
    base = [appel('a')]
    monter()
    await ouvrir()
    fireEvent.click(bouton('gagné'))
    await waitFor(() => expect(statutChoisi()).toBe('gagné'))
    expect(envois).toEqual([{ table: 'dpgf_btp', action: 'update', id: 'a', data: { statut: 'gagné' } }])
    await waitFor(() => expect(textes(lignesListe())[0][5]).toBe('gagné'))
  })
})

describe('Appels d’offres : après la réponse du serveur', () => {
  /** Lance un geste dont la réponse reste en attente ; rend de quoi la laisser arriver. */
  const retenir = (geste: () => void) => {
    let liberer = () => {}
    retenue = new Promise((suite) => { liberer = suite })
    geste()
    return () => act(async () => { liberer(); await retenue })
  }

  it('statut refusé : l’affichage garde celui qui est enregistré', async () => {
    base = [appel('a')]
    refuser = true
    monter()
    await ouvrir()
    fireEvent.click(bouton('perdu'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(statutChoisi()).toBe('en cours')
  })

  it('statut en cours d’envoi : il ne s’affiche qu’une fois enregistré', async () => {
    base = [appel('a')]
    monter()
    await ouvrir()
    const repondre = retenir(() => fireEvent.click(bouton('soumis')))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(statutChoisi()).toBe('en cours')
    await repondre()
    await waitFor(() => expect(statutChoisi()).toBe('soumis'))
  })

  it('lot enregistré après l’ouverture d’un autre appel d’offres : celui-ci reste affiché, avec ses lots', async () => {
    base = [appel('a'), appel('b', { titre: 'Muro', lots: [] })]
    monter()
    await ouvrir()
    remplirLot('2', 'Cobertura', '765.5')
    const repondre = retenir(() => fireEvent.click(bouton('+')))
    await ouvrir(1)
    await repondre()
    await waitFor(() => expect(champsLot()[1].value).toBe(''))
    expect([titreDetail(), lots()]).toEqual(['DPGF — Muro', []])
    await ouvrir(0)
    expect(lots()).toHaveLength(2)
  })
})

describe('Appels d’offres : le fichier exporté', () => {
  const LONGUE = 'Fornecimento e assentamento de alvenaria de tijolo'
  /** Clique sur l'export et rend ce que l'appareil enregistre. */
  async function exporter(nom: string): Promise<{ fichier: string; type: string; texte: unknown }> {
    const creer = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:essai')
    const liberer = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    let fichier = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function noter(this: HTMLAnchorElement) { fichier = this.download })
    fireEvent.click(bouton(nom))
    expect(liberer).toHaveBeenCalledWith('blob:essai')
    const blob = creer.mock.calls[0][0] as Blob
    const texte = await new Promise((lu) => {
      const lecteur = new FileReader()
      lecteur.onload = () => { lu(lecteur.result) }
      lecteur.readAsText(blob)
    })
    return { fichier, type: blob.type, texte }
  }
  beforeEach(() => { base = [appel('a', { titre: 'Escola  Nova A', lots: [lot('1', 'Fundações', 1234.5), lot('2', LONGUE, 765.5)] })] })

  it('en français : nom, type et texte, au caractère près', async () => {
    monter()
    await ouvrir()
    expect(await exporter('Export')).toEqual({
      fichier: 'DPGF_Escola_Nova_A.txt', type: 'text/plain',
      texte: ['DPGF — Escola  Nova A', 'Client : Cliente A', 'Date remise : 10/02/2027', '',
        `LOT 1 — ${'Fundações'.padEnd(40)} ${nombre(1234.5)} € HT`, `LOT 2 — Fornecimento e assentamento de alvenaria ${nombre(765.5)} € HT`, '',
        `TOTAL HT : ${nombre(2000)} €`, `TVA 20% : ${nombre(400)} €`, `TOTAL TTC : ${nombre(2400)} €`].join('\n'),
    })
  })

  it('en portugais : nom, type et texte, au caractère près', async () => {
    monter('pt')
    await ouvrir()
    const n = (montant: number) => nombre(montant, 'pt-PT')
    expect(await exporter('Exportar')).toEqual({
      fichier: 'Mapa_de_quantidades_Escola_Nova_A.txt', type: 'text/plain',
      texte: ['Mapa de quantidades: Escola  Nova A', 'Cliente: Cliente A', 'Data de entrega: 10/02/2027', '',
        `LOTE 1: ${'Fundações'.padEnd(40)} ${n(1234.5)} € s/ IVA`, `LOTE 2: Fornecimento e assentamento de alvenaria ${n(765.5)} € s/ IVA`, '',
        `TOTAL s/ IVA: ${n(2000)} €`, `IVA 23%: ${n(460)} €`, `TOTAL c/ IVA: ${n(2460)} €`].join('\n'),
    })
  })
})
