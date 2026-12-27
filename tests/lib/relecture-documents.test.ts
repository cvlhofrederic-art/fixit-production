/** Devis et factures relus après un échec (lib/documents/relecture-documents) : ce qui est plus neuf ici n'est jamais écrasé. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { optionsFusionPourRole } from '@/lib/devis-utils'
import { fusionnerDocumentsDeLaBase } from '@/lib/document-sync'
import { documentsDuNavigateur, documentsRelus } from '@/lib/documents/relecture-documents'

type Doc = Record<string, unknown>
const HIER = '2026-12-01T10:00:00.000Z'
const doc = (n: number, plus: Doc = {}): Doc => ({
  id: `6f1c2a34-0000-4000-8000-00000000000${n}`, docNumber: `DEV-2026-00${n}`, status: 'envoye', totalHT: 1000, savedAt: HIER, ...plus,
})
const brouillon = (n: number, plus: Doc = {}) => doc(n, { docNumber: '', status: 'brouillon', ...plus })
const ranger = (documents: Doc[], brouillons: Doc[] = []) => {
  localStorage.setItem('fixit_documents_compte-1', JSON.stringify(documents))
  localStorage.setItem('fixit_drafts_compte-1', JSON.stringify(brouillons))
}
const resume = (documents: Doc[]) => documents.map((d) => `${String(d.id).slice(-1)} ${d.status} ${d.totalHT}`)

/** Relit la base comme la page d'une société : la liste, et les documents émis gardés par le navigateur. */
function relire({ connus, liste = connus, base }: { connus: Doc[]; liste?: Doc[]; base: Doc[] }) {
  const relus = documentsRelus('compte-1', liste, base, connus)
  const apres = fusionnerDocumentsDeLaBase('compte-1', liste, relus, optionsFusionPourRole('pro_societe'))
  return { liste: resume(apres), navigateur: resume(JSON.parse(localStorage.getItem('fixit_documents_compte-1') || '[]')) }
}

beforeEach(() => { localStorage.clear() })
afterEach(() => { vi.restoreAllMocks() })

describe('devis et factures relus après un échec', () => {
  it('la base met à jour ce que personne n’a touché ici, et ajoute ce qui manque', () => {
    ranger([doc(1)])
    const attendu = ['1 accepte 1000', '2 envoye 1000']
    expect(relire({ connus: [doc(1)], base: [doc(1, { status: 'accepte' }), doc(2)] })).toEqual({ liste: attendu, navigateur: attendu })
  })

  it.each<[string, Doc[], Doc[], string[]]>([
    ['enregistré dans cet onglet, liste pas encore remise à jour', [doc(1)], [doc(1, { totalHT: 1500 })], ['1 envoye 1500']],
    ['payé dans la liste, copie refusée par le navigateur', [doc(1, { status: 'paid' })], [doc(1)], ['1 paid 1000']],
    ['ajouté dans un autre onglet', [doc(1)], [doc(1), doc(3)], ['1 envoye 1000', '3 envoye 1000']],
  ])('%s : gardé, dans la liste et dans le navigateur', (_cas, liste, copie, attendu) => {
    ranger(copie)
    expect(relire({ connus: [doc(1)], liste, base: [doc(1)] })).toEqual({ liste: attendu, navigateur: attendu })
  })

  it('enregistré ici après la version de la base, avant même l’ouverture de la page : gardé', () => {
    const recent = doc(1, { totalHT: 1500, savedAt: '2026-12-02T08:00:00.000Z' })
    ranger([recent])
    expect(relire({ connus: [recent], base: [doc(1)] }).navigateur).toEqual(['1 envoye 1500'])
    // Même date : la base prime, elle seule sait qu'il a été accepté.
    ranger([doc(1)])
    expect(relire({ connus: [doc(1)], base: [doc(1, { status: 'accepte' })] }).navigateur).toEqual(['1 accepte 1000'])
  })

  it('changé ailleurs après l’ouverture, puis payé ici sur l’ancienne version : la base prime', () => {
    ranger([doc(1, { status: 'paid' })])
    const enBase = doc(1, { status: 'paid', totalHT: 1500, savedAt: '2026-12-02T08:00:00.000Z' })
    expect(relire({ connus: [doc(1)], liste: [doc(1, { status: 'paid' })], base: [enBase] }).liste).toEqual(['1 paid 1500'])
  })

  it('aucune date en base : ce qui a changé ici est gardé, le reste suit la base', () => {
    const copie = [doc(1, { status: 'paid' }), doc(2)]
    ranger(copie)
    const base = [doc(1, { savedAt: undefined }), doc(2, { savedAt: undefined, status: 'accepte' })]
    expect(relire({ connus: [doc(1), doc(2)], liste: copie, base }).liste).toEqual(['1 paid 1000', '2 accepte 1000'])
  })

  it('brouillon changé ici : gardé ; brouillon supprimé ici : ne revient pas', () => {
    ranger([], [brouillon(4, { totalHT: 70 })])
    expect(relire({ connus: [brouillon(4), brouillon(5)], liste: [brouillon(4)], base: [brouillon(4), brouillon(5)] }).liste)
      .toEqual(['4 brouillon 70'])
  })

  it.each<[string, string, string, string[]]>([
    ['brouillons illisibles', JSON.stringify([doc(1)]), '[{', ['1 envoye 1000']],
    ['documents émis illisibles', '{', JSON.stringify([brouillon(4)]), ['4 brouillon 1000']],
    ['ni liste ni texte coupé', 'null', '{}', []],
  ])('%s : l’autre liste du navigateur est lue quand même', (_cas, emis, brouillons, attendu) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem('fixit_documents_compte-1', emis)
    localStorage.setItem('fixit_drafts_compte-1', brouillons)
    expect(resume(documentsDuNavigateur<Doc>('compte-1'))).toEqual(attendu)
  })

  it('documents du navigateur illisibles : ceux de la liste restent', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem('fixit_documents_compte-1', '{')
    expect(relire({ connus: [], liste: [doc(1, { totalHT: 1500 })], base: [doc(1), doc(2)] }).liste).toEqual(['1 envoye 1500', '2 envoye 1000'])
  })
})
