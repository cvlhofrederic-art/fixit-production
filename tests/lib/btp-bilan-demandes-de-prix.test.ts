/** Demandes de prix du design final : lecture prudente, bilans, et ce qu'une décision change (lib/btp). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bilanDesDemandes, economieDe, lireDemandes, parDelai, seDecide } from '@/lib/btp/bilan-demandes-de-prix'
import { apresDecision } from '@/lib/btp/demandes-de-prix'
import { LONGUEURS, PRODUITS_AU_PLUS } from '@/components/dashboard/final/rfq/saisie'
import type { RFQ } from '@/lib/rfq-types'
import { uneDemande, uneOffre, unProduit } from '../helpers/demandes-de-prix'

const lire = (...demandes: unknown[]) => lireDemandes(demandes)
const prix = (n: number, total: unknown, delai: unknown = null, plus = {}) => uneOffre(n, { total_price: total, delivery_days: delai, ...plus })
const lireLaRoute = (chemin: string) => readFileSync(`${process.cwd()}/app/api/rfq/${chemin}`, 'utf8')

describe('état d\'une demande', () => {
  it.each([
    ['sans fournisseur, jamais « en attente »', { status: 'pending', offers: [] }, 'non envoyée'],
    ['sans fournisseur, liste absente', { status: 'answered', offers: null }, 'non envoyée'],
    ['envoyée, sans réponse', { status: 'pending', offers: [uneOffre(1)] }, 'pending'],
    ['répondue', { status: 'answered', offers: [prix(1, 100)] }, 'answered'],
    ['prix reçu, statut resté en attente', { status: 'pending', offers: [prix(1, 0)] }, 'answered'],
    ['close', { status: 'closed', offers: [prix(1, 100)] }, 'closed'],
  ])('%s : %s', (_cas, plus, attendu) => {
    expect(lire(uneDemande(1, plus))[0].etat).toBe(attendu)
  })
})

describe('lecture', () => {
  it('offres : la moins chère d\'abord, les muettes à la fin ; un prix ou un délai de 0 est une réponse, un prix en texte se lit', () => {
    const [demande] = lire(uneDemande(1, { offers: [uneOffre(1), prix(2, '200.5', 3), prix(3, 0, 0), prix(4, 'cent', 'vite'), prix(5, 90, 12)] }))
    expect(demande.offres.map(({ id, prix: lu, delai }) => [id, lu, delai])).toEqual([
      ['offre-3', 0, 0], ['offre-5', 90, 12], ['offre-2', 200.5, 3], ['offre-1', null, null], ['offre-4', null, null],
    ])
    expect(demande.recues).toHaveLength(3)
    expect(parDelai(demande).map(({ id }) => id)).toEqual(['offre-3', 'offre-2', 'offre-5'])
  })

  it('une ligne abîmée n\'arrête rien ; une ligne sans identifiant est ignorée', () => {
    const abimee = { id: 'abimee', title: null, message: 12, status: 7, created_at: 'hier', rfq_items: [null, 'x', { id: 'p', product_name: 4, quantity: {} }], offers: [3, { id: 'o', supplier_name: null, status: 'autre' }] }
    const lues = lire(null, 4, 'texte', {}, abimee, { id: 'vide', rfq_items: 'non', offers: {} })
    expect(lues.map(({ id }) => id)).toEqual(['abimee', 'vide'])
    expect(lues[0]).toMatchObject({ titre: '', message: '12', etat: 'pending', creeeLe: null, finDuLien: null })
    expect(lues[0].produits).toEqual([{ id: 'p', nom: '4', reference: '', quantite: null, unite: '', categorie: '', notes: '' }])
    expect(lues[0].offres).toEqual([{ id: 'o', fournisseur: '', prix: null, delai: null, statut: 'pending' }])
    expect(lues[1]).toMatchObject({ produits: [], offres: [], etat: 'non envoyée' })
  })

  it('le lien donné aux fournisseurs finit sept jours après l\'envoi, à l\'heure près, comme sur le serveur', () => {
    const [demande] = lire(uneDemande(1, { offers: [uneOffre(1, { created_at: '2030-01-08T09:30:00Z' })] }))
    expect(demande.finDuLien?.toISOString()).toBe('2030-01-15T09:30:00.000Z')
    expect(lireLaRoute('offer/[token]/route.ts')).toContain('VALIDITE_LIEN_MS = 7 * 24 * 60 * 60 * 1000')
  })

  it('une offre se décide si elle a un prix, attend encore, et que la demande est ouverte', () => {
    const [ouverte, close] = lire(
      uneDemande(1, { status: 'answered', offers: [prix(1, 10), prix(2, 20, 1, { status: 'rejected' }), uneOffre(3)] }), uneDemande(2, { status: 'closed', offers: [prix(4, 10)] }))
    expect(ouverte.offres.map((offre) => seDecide(ouverte, offre))).toEqual([true, false, false])
    expect(seDecide(close, close.offres[0])).toBe(false)
  })
})

describe('bilan', () => {
  it('les demandes sans fournisseur ne comptent ni comme envoyées ni comme sans réponse', () => {
    const bilan = bilanDesDemandes(lire(
      uneDemande(1), uneDemande(2, { offers: [uneOffre(1), uneOffre(2)] }),
      uneDemande(3, { status: 'answered', offers: [prix(1, 100, 4), prix(2, 130.1, 8), uneOffre(3)] }),
      uneDemande(4, { status: 'closed', offers: [prix(1, 50, 6), prix(4, 50.2)] }),
    ))
    expect(bilan).toMatchObject({ nonEnvoyees: 1, sansReponse: 1, offresRecues: 4, offresAttendues: 7, fournisseurs: 3, delaiMoyen: 6 })
    expect(bilan.envoyees.map(({ id }) => id)).toEqual(['demande-2', 'demande-3', 'demande-4'])
    expect(bilan.comparees.map(({ demande, economie }) => [demande.id, economie])).toEqual([['demande-3', 30.1], ['demande-4', 0.2]])
    expect(bilan.delais).toEqual([{ fournisseur: 'Entreprise 1', jours: 5 }, { fournisseur: 'Entreprise 2', jours: 8 }])
  })

  it('rien à comparer avec un seul prix ; aucun délai connu : inconnu, pas zéro', () => {
    const lues = lire(uneDemande(1, { status: 'answered', offers: [prix(1, 100), uneOffre(2)] }))
    expect(economieDe(lues[0])).toBeNull()
    expect(bilanDesDemandes(lues)).toMatchObject({ comparees: [], delais: [], delaiMoyen: null })
    expect(bilanDesDemandes([])).toMatchObject({ envoyees: [], offresRecues: 0, delaiMoyen: null })
  })
})

describe('après une décision', () => {
  const demandes = [uneDemande(1, { status: 'answered', offers: [prix(1, 100), prix(2, 120)] }), uneDemande(2, { offers: [uneOffre(3)] })] as unknown as RFQ[]
  const statuts = (liste: RFQ[]) => liste.map(({ status, offers }) => [status, ...(offers ?? []).map((offre) => offre.status)])

  it('acceptée : les autres offres sont refusées et la demande est close ; les autres demandes ne bougent pas', () => {
    expect(statuts(apresDecision(demandes, 'offre-1', 'accepted'))).toEqual([['closed', 'accepted', 'rejected'], ['pending', 'pending']])
  })

  it('refusée : elle seule change', () => {
    expect(statuts(apresDecision(demandes, 'offre-2', 'rejected'))).toEqual([['answered', 'pending', 'rejected'], ['pending', 'pending']])
  })
})

describe('limites de la route', () => {
  it('celles de la fenêtre sont celles du serveur', () => {
    const route = lireLaRoute('route.ts')
    const limiteDe = (champ: string) => Number(new RegExp(String.raw`\b${champ}: z\.[^\n]*?max\((\d+)`).exec(route)?.[1])
    expect({ titre: limiteDe('title'), message: limiteDe('message'), product_name: limiteDe('product_name'), product_ref: limiteDe('product_ref'), notes: limiteDe('notes') }).toEqual(LONGUEURS)
    expect(route).toMatch(new RegExp(String.raw`items: [^\n]*max\(${PRODUITS_AU_PLUS}`))
    expect(uneDemande(1).rfq_items).toEqual([unProduit(1)])
  })
})
