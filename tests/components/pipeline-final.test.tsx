/**
 * Écran Pipeline commercial du design final d'une société BTP (components/dashboard/final/pipeline), monté avec ses vrais
 * calculs : seule la lecture des documents est simulée. Le rangement partagé avec l'écran actuel a ses propres tests
 * (pipeline-ecran-actuel, pipeline-etapes-statuts) ; ici, ce que l'écran final montre et fait dans les deux langues, selon
 * les droits du compte et selon ce qui est lu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'

const etat = vi.hoisted(() => ({ locale: 'fr', signalerChargementImpossible: vi.fn() }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ signalerChargementImpossible: etat.signalerChargementImpossible }))

import PipelineFinal from '@/components/dashboard/final/pipeline/PipelineFinal'
import { facturationDuPainel, type FacturePainel } from '@/lib/btp/painel'
import { chiffresDesDevis } from '@/lib/btp/statistiques'
import { acompte, avoir, devis, facture } from '../helpers/documents-btp'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof PipelineFinal>[0]

/** Le 23 décembre : le devis du 1er attend depuis 22 jours, celui du 20 depuis 3. */
const DOCUMENTS = [
  devis('D-1', 4000, { docDate: '2026-10-01', status: 'signe', docTitle: 'Muret' }),
  devis('D-2', 9000, { docDate: '2026-12-01', status: 'envoye', docTitle: 'Terrasse' }),
  devis('D-3', 1500.5, { docDate: '2026-12-20', status: 'envoye', clientName: 'Cliente B' }),
  devis('D-4', 12000, { docDate: '2026-12-10', status: 'accepte', docTitle: 'Façade' }),
  devis('D-5', 700, { docDate: '2026-12-22', status: 'brouillon', clientName: 'Cliente B' }),
  devis('D-6', 80000, { docDate: '2026-11-02', status: 'refuse' }),
  devis('D-7', 90000, { docDate: '2026-11-03', status: 'annule' }),
  devis('D-8', 70000, { docDate: '2026-11-04', status: 'expire' }),
  facture('F-1', 2000, { docDate: '2026-10-08', status: 'paid', docTitle: 'Muret' }),
  facture('F-2', 3000, { docDate: '2026-12-15', status: 'pending', docTitle: 'Façade' }),
  facture('F-3', 60000, { docDate: '2026-12-16', status: 'annule' }),
]

const proprietes = (documents: unknown[], plus: Partial<Props> = {}): Props => ({
  artisan: { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', language: 'pt' } as unknown as Props['artisan'],
  documents: documents as Props['documents'], lectureDocuments: 'faite', relireDocuments: vi.fn(),
  droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), nouveauDevis: vi.fn(), ...plus,
})
/** Comme dans la page : l'écran est ouvert quand la base répond, ou échoue. */
const ouvrir = (documents: unknown[] = DOCUMENTS, plus: Partial<Props> = {}) => {
  const props = proprietes(documents, plus)
  const rendu = render(<PipelineFinal {...props} lectureDocuments="en cours" />)
  rendu.rerender(<PipelineFinal {...props} />)
  return { ...rendu, props }
}
const sousTitre = (container: HTMLElement) => propre(container.querySelector('.page-head .sub')?.textContent)
/** « Envoyé 2 10 500,50 € HT », puis « client | objet | montant | À relancer » pour chaque carte, ou la phrase d'une colonne vide. */
const colonnes = () => screen.getAllByRole('region').filter((e) => e.matches('.pp-col')).map((colonne) => [
  [...colonne.querySelectorAll('.pp-n, .kcount, .pp-tot')].map((e) => propre(e.textContent)).join(' '),
  ...[...colonne.querySelectorAll('.pp-c')].map((carte) => [...carte.querySelectorAll('.pp-cl b, .pp-o, em, .st')].map((e) => propre(e.textContent)).join(' | ')),
  ...[...colonne.querySelectorAll('.vazio')].map((e) => propre(e.textContent)),
])
const colonne = (nom: string) => colonnes().find(([titre]) => titre?.startsWith(nom))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
  etat.locale = 'fr'
  localStorage.clear()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('ce que montre l’écran', () => {
  it('en français : sept colonnes, sans devis refusé, expiré ni document annulé', () => {
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Pipeline commercial' })).toBeInTheDocument()
    expect(sousTitre(container)).toBe('7 affaires · 32 200,50 € HT')
    expect(colonnes()).toEqual([
      ['À envoyer 1 700 € HT', 'Cliente B | Trabalhos | 700 €'],
      ['Envoyé 2 10 500,50 € HT', 'Cliente B | Trabalhos | 1 500,50 €', 'Cliente A | Terrasse | 9 000 € | À relancer'],
      ['En attente 0 0 € HT', 'Aucune affaire'],
      ['Demande signée 2 16 000 € HT', 'Cliente A | Façade | 12 000 €', 'Cliente A | Muret | 4 000 €'],
      ['Chantier en cours 0 0 € HT', 'Aucune affaire'],
      ['Situation / Facture 1 3 000 € HT', 'Cliente A | Unique · Façade | 3 000 €'],
      ['Payé 1 2 000 € HT', 'Cliente A | Unique · Muret | 2 000 €'],
    ])
  })

  it('en portugais', () => {
    etat.locale = 'pt'
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Pipeline comercial' })).toBeInTheDocument()
    expect(sousTitre(container)).toBe('7 negócios · 32 200,50 € s/ IVA')
    expect(colonnes().map(([titre]) => titre)).toEqual([
      'Para enviar 1 700 € s/ IVA', 'Enviado 2 10 500,50 € s/ IVA', 'Em espera 0 0 € s/ IVA', 'Pedido assinado 2 16 000 € s/ IVA',
      'Obra em curso 0 0 € s/ IVA', 'Situação / Fatura 1 3 000 € s/ IVA', 'Pago 1 2 000 € s/ IVA',
    ])
    expect(colonne('Em espera')).toContain('Sem negócios')
    expect(within(screen.getByRole('region', { name: 'Enviado' })).getByText('A relançar')).toBeInTheDocument()
  })

  it.each([
    ['fr', ['En négociation 11 200,50 € 3 affaires', 'Demandes signées 16 000 € 2 demandes', 'Taux de conversion 33,3% devis acceptés', 'À relancer 1 envoyés il y a plus de 15 jours']],
    ['pt', ['Em negociação 11 200,50 € 3 negócios', 'Pedidos assinados 16 000 € 2 pedidos', 'Taxa de conversão 33,3% orçamentos aceites', 'A relançar 1 enviados há mais de 15 dias']],
  ])('indicateurs en %s', (locale, attendus) => {
    etat.locale = locale
    expect(indicateurs(ouvrir().container)).toEqual(attendus)
  })

  it('le taux de conversion est celui des Statistiques', () => {
    const { container } = ouvrir()
    const [{ conversion }] = chiffresDesDevis(DOCUMENTS as Parameters<typeof chiffresDesDevis>[0], [new Date(2026, 11, 1)]).parMois
    expect(indicateurs(container)[2]).toContain(`${conversion!.toFixed(1).replace('.', ',')}%`)
  })

  it('aucun mot d’une langue dans l’autre', () => {
    const lire = (locale: string) => {
      etat.locale = locale
      const { container, unmount } = ouvrir()
      const dits = paroles(container)
      unmount()
      return dits
    }
    const communs = lire('fr').filter((mot) => lire('pt').includes(mot))
    // Les données de l'essai.
    expect(new Set(communs)).toEqual(new Set(['Rubrique', 'Cliente A', 'Cliente B', 'CA', 'CB', 'Trabalhos', 'Terrasse', 'Façade', 'Muret']))
  })
})

describe('les petits graphiques', () => {
  beforeEach(() => { poserLesMiniGraphiques() })
  const deLIndicateur = (container: HTMLElement, i: number) => bulles(container.querySelectorAll('.kpi')[i])

  it('négociation : la plus grosse affaire d’abord', () => {
    expect(deLIndicateur(ouvrir().container, 0).map(([, texte]) => texte)).toEqual(['Cliente A · 9 000 €', 'Cliente B · 1 500,50 €', 'Cliente B · 700 €'])
  })

  it.each([
    ['fr', 'Fin novembre · 4 000 € (à la date du devis)'], ['pt', 'Fim de novembro · 4 000 € (à data do orçamento)'],
  ])('signées en %s : le cumul à la fin de chaque mois, à la date du devis', (locale, attendu) => {
    etat.locale = locale
    const { container } = ouvrir()
    const zone = container.querySelectorAll('.kpi')[1].querySelector('.kx')!
    // Six mois sur la largeur du graphique : l'avant-dernier.
    fireEvent.pointerMove(zone, { clientX: 48, clientY: 5 })
    expect(propre(zone.querySelector('.kx-tip')?.textContent)).toBe(attendu)
  })

  it.each([
    ['fr', 1, '1 accepté sur 2'], ['fr', 2, '2 acceptés sur 3'], ['pt', 1, '1 aceite em 2'], ['pt', 2, '2 aceites em 3'],
  ])('conversion en %s, %d signé(s) : sur les devis émis, refusé compris', (locale, signes, attendu) => {
    etat.locale = locale
    const acceptes = Array.from({ length: signes }, (_, i) => devis(`D-${i}`, 10, { status: 'accepted' }))
    const { container } = ouvrir([...acceptes, devis('D-9', 10, { status: 'rejected' })])
    expect(deLIndicateur(container, 2)[0][1]).toBe(attendu)
  })

  it('envoyé aujourd’hui, ou sans aucune date : la bulle le dit', () => {
    const { container } = ouvrir([devis('D-1', 10, { status: 'sent', docDate: undefined }), devis('D-2', 10, { status: 'sent', docDate: '2026-12-23' })])
    expect(deLIndicateur(container, 3).map(([, texte]) => texte)).toEqual(["Cliente A · envoyé aujourd'hui", "Cliente A · sans date d'envoi"])
  })

  it.each([
    ['fr', ['Cliente A · envoyé il y a 22 jours', 'Cliente B · envoyé il y a 3 jours']],
    ['pt', ['Cliente A · enviado há 22 dias', 'Cliente B · enviado há 3 dias']],
  ])('relances en %s : le plus ancien d’abord, en alerte', (locale, attendus) => {
    etat.locale = locale
    expect(deLIndicateur(ouvrir().container, 3)).toEqual([['c-a', attendus[0]], ['c-n', attendus[1]]])
  })
})

describe('devis à relancer', () => {
  const envoye = (plus: Record<string, unknown>) => ouvrir([devis('D-1', 100, { status: 'sent', ...plus })]).container
  const aRelancer = (container: HTMLElement) => indicateurs(container)[3]

  it.each([
    ['le quinzième jour, pas encore', { docDate: '2026-12-08' }, '0'],
    ['le seizième jour', { docDate: '2026-12-07' }, '1'],
    ['envoyé récemment, même si le devis est ancien', { docDate: '2026-10-01', sentAt: '2026-12-20T09:00:00Z' }, '0'],
    ['envoyé depuis longtemps', { docDate: '2026-12-22', sentAt: '2026-11-01T09:00:00Z' }, '1'],
    ['envoi illisible : la date du devis', { docDate: '2026-11-01', sentAt: 'hier' }, '1'],
    ['sans aucune date', { docDate: undefined }, '0'],
  ])('%s', (_cas, plus, attendu) => {
    expect(aRelancer(envoye(plus))).toBe(`À relancer ${attendu} envoyés il y a plus de 15 jours`)
  })

  it.each([[17400, ''], [117400, 'wrap'], [17400.5, 'wrap']])('étiquette d’un devis de %d € : dans la carte, sous un montant trop long', (montant, passage) => {
    const { container } = ouvrir([devis('D-1', montant, { status: 'sent', docDate: '2026-12-01' })])
    expect(container.querySelector<HTMLElement>('.pp-ft')?.style.flexWrap).toBe(passage)
  })

  it.each([['2026-12-07', 'warn'], ['2026-12-20', 'ok']])('devis du %s : indicateur « %s »', (docDate, ton) => {
    expect(envoye({ docDate }).querySelectorAll('.kpi')[3].querySelector('.kpi-ic')).toHaveClass(`k-${ton}`)
  })
})

describe('rangement', () => {
  it('de la plus récente à la plus ancienne ; le même jour, dans l’ordre des numéros', () => {
    const envoye = (numero: string, docDate: string) => devis(numero, 10, { docDate, status: 'sent', clientName: numero })
    ouvrir([envoye('D-10', '2026-12-21'), envoye('D-1', '2026-12-20'), envoye('D-9', '2026-12-21'), envoye('D-11', '2026-12-22')])
    expect(colonne('Envoyé')?.slice(1).map((carte) => carte?.split(' | ')[0])).toEqual(['D-11', 'D-9', 'D-10', 'D-1'])
  })

  it('sans date de document : rangé au jour de son enregistrement', () => {
    const envoye = (numero: string, plus: Record<string, unknown>) => devis(numero, 10, { status: 'sent', clientName: numero, ...plus })
    ouvrir([envoye('D-1', { docDate: '2026-12-10' }), envoye('D-2', { docDate: undefined, savedAt: '2026-12-15T09:00:00Z' }), envoye('D-3', { docDate: undefined })])
    expect(colonne('Envoyé')?.slice(1).map((carte) => carte?.split(' | ')[0])).toEqual(['D-2', 'D-1', 'D-3'])
  })

  it('objet : le titre du document avant toute autre description', () => {
    ouvrir([devis('D-1', 10, { status: 'sent', docTitle: 'Muret', title: 'Ancien titre', description: 'Description' })])
    expect(colonne('Envoyé')?.[1]).toBe('Cliente A | Muret | 10 € | À relancer')
  })

  // La maquette écrit devant l'objet d'une facture ce qu'elle règle ; la règle est celle des Recettes (tests/lib/btp-recettes).
  it.each([
    ['fr', ['Acompte · Façade', 'Situation de travaux · Façade', 'Finale · Façade', 'Unique · Muret', 'Avoir · Muret']],
    ['pt', ['Adiantamento · Façade', 'Auto de medição · Façade', 'Final · Façade', 'Única · Muret', 'Nota de crédito · Muret']],
  ])('une facture dit d’abord ce qu’elle règle, en %s ; un devis non', (locale, attendus) => {
    etat.locale = locale
    const duDevis = { status: 'pending', docTitle: 'Façade', sourceDevisNumber: 'D-1' }
    const { container } = ouvrir([
      devis('D-1', 9000, { status: 'signe', docTitle: 'Façade' }),
      acompte('F-1', 1000, 'D-1', { ...duDevis, docTitle: 'Acompte n° 1 sur 2 (30 %) — Façade', docDate: '2026-12-15' }),
      facture('F-2', 1000, { ...duDevis, factureSubType: 'situation', docDate: '2026-12-14' }),
      facture('F-3', 1000, { ...duDevis, docTitle: 'Facture de solde — Façade', docDate: '2026-12-13' }),
      facture('F-4', 1000, { status: 'pending', docTitle: 'Muret', docDate: '2026-12-12' }),
      avoir('F-5', 100, 'F-4', { status: 'pending', docTitle: 'Muret', docDate: '2026-12-11' }),
    ])
    const objets = [...container.querySelectorAll('.pp-o')].map((e) => propre(e.textContent))
    expect(objets).toEqual(['Façade', ...attendus])
  })

  it('facture sans lignes, ou qui porte son type dans l’ancien champ : son total enregistré', () => {
    ouvrir([{ type: 'facture', docNumber: 'F-1', status: 'pending', docDate: '2026-12-01', total_ht_cents: 45600 }])
    expect(colonne('Situation')).toEqual(['Situation / Facture 1 456 € HT', '— | Unique | 456 €'])
  })

  it('montant illisible : la carte reste, les totaux aussi', () => {
    const { container } = ouvrir([devis('D-1', 100, { status: 'sent' }), { docType: 'devis', docNumber: 'D-2', status: 'sent', total_ht_cents: 'x' }])
    expect(sousTitre(container)).toBe('2 affaires · 100 € HT')
    expect(indicateurs(container)[0]).toBe('En négociation 100 € 2 affaires')
  })

  it.each([
    ['À envoyer', ['draft', 'brouillon']],
    ['Envoyé', ['sent', 'envoye', 'envoyé']],
    ['Demande signée', ['signed', 'signe', 'signé', 'accepted', 'accepte', 'accepté']],
  ])('%s : mêmes états en base et dans le navigateur, accents compris', (nom, statuts) => {
    ouvrir(statuts.map((status, i) => devis(`D-${i}`, 10, { docDate: '2026-12-20', status })))
    expect(colonne(nom)).toHaveLength(1 + statuts.length)
  })

  it('refusé, expiré ou annulé, avec ou sans accents : ni carte ni montant', () => {
    const clos = ['refuse', 'refusé', 'rejected', 'expire', 'expiré', 'expired', 'annule', 'annulé', 'cancelled']
    const { container } = ouvrir([devis('D-0', 10, { status: 'sent' }), ...clos.map((status, i) => devis(`D-${i + 1}`, 1000, { status }))])
    expect(sousTitre(container)).toBe('1 affaire · 10 € HT')
  })

  it('facture payée en partie : une carte dans chaque colonne, pour l’argent reçu et pour le reste', () => {
    ouvrir([facture('F-1', 1000, { status: 'pending' }), acompte('AC-1', 300, 'F-1', { status: 'paid' })])
    expect([colonne('Situation'), colonne('Payé')]).toEqual([['Situation / Facture 1 700 € HT', 'Cliente A | Finale · Trabalhos | 700 €'], ['Payé 1 300 € HT', 'Cliente A | Finale · Trabalhos | 300 €']])
  })

  // Reste à encaisser et encaissé : ceux du Tableau de bord, jamais une somme négative dans « Situation / Facture ».
  it.each<[string, FacturePainel[], string[], string[]]>([
    ['avoir d’une facture due', [facture('F-1', 1000, { status: 'pending' }), avoir('AV-1', 300, 'F-1')], ['1 000 €', '-300 €'], []],
    ['avoir d’une facture payée', [facture('F-1', 1000, { status: 'paid' }), avoir('AV-1', 300, 'F-1')], [], ['1 000 €', '-300 €']],
    ['avoir déjà réglé d’une facture payée', [facture('F-1', 1000, { status: 'payee' }), avoir('AV-1', 300, 'F-1', { status: 'paid' })], [], ['1 000 €', '-300 €']],
    ['avoir encore en brouillon', [facture('F-1', 1000, { status: 'paid' }), avoir('AV-1', 300, 'F-1', { status: 'brouillon' })], [], ['1 000 €']],
    ['avoir annulé', [facture('F-1', 1000, { status: 'paid' }), avoir('AV-1', 300, 'F-1', { status: 'annule' })], [], ['1 000 €']],
    ['facture payée sans numéro, avoir sans facture', [facture('', 1000, { status: 'paid' }), facture('F-2', 500, { status: 'pending' }), avoir('AV-1', 300, '')], ['500 €', '-300 €'], ['1 000 €']],
    ['facture remboursée, son avoir et son acompte payé', [facture('F-1', 1000, { status: 'refunded' }), avoir('AV-1', 1000, 'F-1'), acompte('AC-1', 300, 'F-1', { status: 'paid' })], [], []],
    ['brouillon numéroté « BR- » marqué envoyé', [facture('BR-2026-001', 1000, { status: 'envoye' })], [], []],
    ['statut d’une ancienne version', [facture('F-1', 1000, { status: 'paye' })], [], ['1 000 €']],
  ])('%s : comme au Tableau de bord', (_cas, documents, dues, payees) => {
    // Un devis envoyé : l'écran a toujours une affaire à montrer.
    ouvrir([devis('D-1', 10, { status: 'sent' }), ...documents])
    const montants = (nom: string) => colonne(nom)?.slice(1).filter((carte) => carte !== 'Aucune affaire').map((carte) => carte?.split(' | ')[2])
    // L'ordre des cartes a son propre essai.
    expect(new Set(montants('Situation'))).toEqual(new Set(dues))
    expect(new Set(montants('Payé'))).toEqual(new Set(payees))
    const { reste, encaisse } = facturationDuPainel(documents)
    const total = (nom: string) => Number(colonne(nom)?.[0]?.replace(/^\D+\d+ | € HT$/g, '').replace(' ', ''))
    expect([total('Situation'), total('Payé')]).toEqual([reste, encaisse])
  })

  it('devis numéroté « BR- » marqué envoyé : un brouillon, sans relance', () => {
    const { container } = ouvrir([devis('BR-2026-002', 100, { status: 'envoye', docDate: '2026-10-01' })])
    expect(colonne('À envoyer')).toHaveLength(2)
    expect(indicateurs(container)[3]).toContain('À relancer 0')
  })

  it('lignes abîmées : écartées ou lisibles, sans emporter les autres', () => {
    const { container } = ouvrir([
      null, undefined, 'texte',
      { docType: 'devis', docNumber: 7, status: 'sent', lines: null, clientName: null, total_ht_cents: 12345 },
      { type: 'devis', docNumber: 'D-8', status: 'sent', lines: [null, { description: 'Enduit', totalHT: 'abc' }], sentAt: 5 },
      devis('D-9', 50, { status: 'sent', docDate: '2026-12-20' }),
    ])
    expect(sousTitre(container)).toBe('3 affaires · 173,45 € HT')
    expect(colonne('Envoyé')).toEqual(['Envoyé 3 173,45 € HT', 'Cliente A | Trabalhos | 50 €', '— | — | 123,45 €', '— | Enduit | 0 €'])
  })
})

describe('gestes', () => {
  it('une carte ouvre l’écran de son document', () => {
    const { props } = ouvrir()
    const cartes = (nom: string) => within(screen.getByRole('region', { name: nom })).getAllByRole('link')
    fireEvent.click(cartes('Envoyé')[0])
    fireEvent.click(cartes('Payé')[0])
    expect(vi.mocked(props.aller).mock.calls).toEqual([['devis'], ['factures']])
  })

  it('« Nouvelle affaire » ouvre un devis vierge', () => {
    const { props } = ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle affaire' }))
    expect(props.nouveauDevis).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['fr', 'Aucune affaire dans le pipeline', 'Créer une affaire'], ['pt', 'Nenhum negócio no pipeline', 'Criar negócio'],
  ])('aucun document, en %s : une phrase et de quoi commencer, sans indicateur ni colonne', (locale, titre, bouton) => {
    etat.locale = locale
    const { container, props } = ouvrir([])
    expect(screen.getByText(titre)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: bouton }))
    expect(props.nouveauDevis).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('.kpi, .pp-col')).toHaveLength(0)
  })

  it('seulement des devis refusés : le taux reste affiché', () => {
    const { container } = ouvrir([devis('D-1', 100, { status: 'refuse' })])
    expect(indicateurs(container)[2]).toBe('Taux de conversion 0% devis acceptés')
  })
})

describe('taux de conversion', () => {
  it('aucun devis émis : un tiret, pas un zéro', () => {
    const { container } = ouvrir([devis('', 100, { status: 'brouillon' })])
    expect(indicateurs(container)[2]).toBe('Taux de conversion — devis acceptés')
  })
})

describe('droits du compte', () => {
  it('devis en lecture seule : ni bouton, ni création depuis l’écran vide', () => {
    const { rerender, props } = ouvrir([], { droits: ferme({ modules: ['devis'] }) })
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    rerender(<PipelineFinal {...props} documents={DOCUMENTS as unknown as Props['documents']} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
  })

  it.each([
    ['factures', '5 affaires · 27 200,50 € HT · devis seulement', ['Situation / Facture', 'Payé']],
    ['devis', '2 affaires · 5 000 € HT · factures seulement', ['À envoyer', 'Envoyé', 'En attente', 'Demande signée', 'Chantier en cours']],
  ])('écran %s fermé : ses colonnes le disent, et le total aussi', (ecran, resume, fermees) => {
    const { container } = ouvrir(DOCUMENTS, { droits: ferme({ ecrans: [ecran] }) })
    expect(sousTitre(container)).toBe(resume)
    expect(colonnes().filter((lue) => lue.includes("Pas d'accès")).map(([titre]) => titre)).toEqual(fermees.map((nom) => `${nom} — —`))
  })

  it('devis fermés : les indicateurs le disent', () => {
    const { container } = ouvrir(DOCUMENTS, { droits: ferme({ ecrans: ['devis'], modules: ['devis'] }) })
    expect(indicateurs(container).every((texte) => texte.endsWith("— Pas d'accès"))).toBe(true)
  })
})

describe('lecture des documents', () => {
  it('en cours : ni zéro ni liste vide', () => {
    const { container } = render(<PipelineFinal {...proprietes([], { lectureDocuments: 'en cours' })} />)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
    expect(container.textContent).not.toMatch(/0|Aucune/)
  })

  it.each([
    ['fr', 'Non chargé', 'En négociation — Non chargé'], ['pt', 'Não carregado', 'Em negociação — Não carregado'],
  ])('en échec, sans copie, en %s : « %s » partout', (locale, phrase, premier) => {
    etat.locale = locale
    const { container } = ouvrir([], { lectureDocuments: 'en échec' })
    expect(sousTitre(container)).toBe(phrase)
    expect(indicateurs(container)[0]).toBe(premier)
    expect(colonnes().every((lue) => lue.includes(phrase))).toBe(true)
    expect(container.textContent).not.toContain('0')
  })

  it('documents arrivés : rangés dès le premier rendu, jamais « 0 affaire » entre les deux', () => {
    const html = renderToString(<PipelineFinal {...proprietes(DOCUMENTS)} />)
    expect(propre(html)).toContain('7 affaires · 32 200,50 € HT')
    expect(html).toContain('pp-c')
  })

  it('devis fermés et factures non lues : le sous-titre parle de ce que ce compte pourrait lire', () => {
    const { container } = ouvrir([], { lectureDocuments: 'en échec', droits: ferme({ ecrans: ['devis'], modules: ['devis'] }) })
    expect(sousTitre(container)).toBe('Non chargé')
  })

  it('sans réponse après huit secondes : « Non chargé », puis les chiffres quand elle arrive', () => {
    const props = proprietes([], { lectureDocuments: 'en cours' })
    const { container, rerender } = render(<PipelineFinal {...props} />)
    act(() => { vi.advanceTimersByTime(8000) })
    expect(sousTitre(container)).toBe('Non chargé')
    rerender(<PipelineFinal {...props} documents={DOCUMENTS as unknown as Props['documents']} lectureDocuments="faite" />)
    expect(sousTitre(container)).toBe('7 affaires · 32 200,50 € HT')
  })

  it('en échec, avec la copie de ce navigateur : elle sert, même sans facture, et un message le dit', () => {
    const { container } = ouvrir(DOCUMENTS.slice(0, 4), { lectureDocuments: 'en échec' })
    expect(sousTitre(container)).toBe('4 affaires · 26 500,50 € HT')
    expect(etat.signalerChargementImpossible).toHaveBeenCalled()
  })

  it('compte invité en échec : sa copie, limitée à ses propres documents, ne sert pas', () => {
    const invite = { id: 'fiche-1', user_id: 'compte-1', fiche_societe_id: 'fiche-9' } as unknown as Props['artisan']
    const { container } = ouvrir(DOCUMENTS, { lectureDocuments: 'en échec', artisan: invite })
    expect(sousTitre(container)).toBe('Non chargé')
  })

  it('la base répond qu’il n’y a rien : la copie du navigateur ne revient pas', () => {
    localStorage.setItem('fixit_documents_fiche-1', JSON.stringify(DOCUMENTS))
    ouvrir([])
    expect(screen.getByText('Aucune affaire dans le pipeline')).toBeInTheDocument()
  })
})
