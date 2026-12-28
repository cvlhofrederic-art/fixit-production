/**
 * Pipeline commercial, écran actuel, chez la société comme chez l'artisan : ce qu'il fait, défauts compris, au moment où sa
 * logique en sort (hooks/dashboard/usePipeline.ts). L'étape de chaque statut est dans pipeline-etapes-statuts.test.tsx.
 * Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { Artisan, SavedDocument } from '@/lib/types'

const langue = vi.hoisted(() => ({ actuelle: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => langue.actuelle }))

import PipelineSection from '@/components/dashboard/PipelineSection'

const ARTISAN = { id: 'art-1' } as unknown as Artisan
type Role = ComponentProps<typeof PipelineSection>['orgRole']

const doc = (champs: Record<string, unknown>): SavedDocument => ({
  id: String(champs.docNumber ?? champs.clientName), docType: 'devis', status: 'envoye', savedAt: '2030-01-05T10:00:00Z',
  lines: [{ description: 'Travaux', totalHT: 100 }], ...champs,
}) as unknown as SavedDocument

const aller = vi.fn()
const ecran = (documents: SavedDocument[] | undefined, orgRole?: Role) => (
  <PipelineSection artisan={ARTISAN} orgRole={orgRole} navigateTo={aller} savedDocuments={documents} />)
const monter = (documents: SavedDocument[] | undefined, orgRole?: Role) => render(ecran(documents, orgRole))

/** « Titre nombre total | client, objet, montant | … » pour chaque colonne. */
const colonnes = () => Array.from(document.querySelectorAll('.v5-kb-col'), (colonne) => {
  const lire = (racine: Element, ...selecteurs: string[]) => selecteurs.map((s) => racine.querySelector(s)?.textContent).filter(Boolean).join(', ')
  const cartes = Array.from(colonne.querySelectorAll('.v5-kb-card'), (carte) => lire(carte, '.v5-kb-nm', '.v5-kb-info', '.v5-kb-amt'))
  return [lire(colonne, '.v5-kb-col-t span', '.v5-kb-tot', '.pipe-total', '.vide-court'), ...cartes].join(' | ').replace(/[\s\u202f\u00a0]+/g, ' ')
})
const pleines = () => colonnes().filter((colonne) => colonne.includes('|'))
const sousTitre = () => screen.getByRole('heading', { level: 1 }).nextElementSibling?.textContent?.replace(/[\s\u202f\u00a0]+/g, ' ')

beforeEach(() => { langue.actuelle = 'fr'; localStorage.clear(); aller.mockClear() })
afterEach(cleanup)

describe('titres, étapes et boutons', () => {
  const PREMIER = [doc({ docNumber: 'DEV-2030-001', clientName: 'Client A' })]

  it.each([
    ['pro_societe', 'fr', 'Pipeline commercial', '1 affaire — 100 € HT', '+ Nouvelle affaire', ['À envoyer', 'Envoyé', 'En attente', 'Commande signée', 'Chantier en cours', 'Situation / Facture', 'Payé']],
    ['pro_societe', 'pt', 'Pipeline comercial', '1 negócio · 100 € s/ IVA', '+ Novo negócio', ['Para enviar', 'Enviado', 'Em espera', 'Pedido assinado', 'Obra em curso', 'Situação / Fatura', 'Pago']],
    ['artisan', 'fr', 'Pipeline commercial', 'Suivi des opportunités — 100 € HT', '+ Nouveau devis', ['À envoyer', 'Envoyé', 'En attente', 'Commande signée', 'Chantier en cours', 'Situation / Facture', 'Payé']],
    ['artisan', 'pt', 'Pipeline comercial', 'Acompanhamento de oportunidades: 100 € s/ IVA', '+ Novo orçamento', ['Para enviar', 'Enviado', 'Em espera', 'Pedido assinado', 'Obra em curso', 'Situação / Fatura', 'Pago']],
    ['pro_gestionnaire', 'fr', 'Pipeline commercial', 'Suivi des opportunités — 100 € HT', '+ Nouveau devis', ['À envoyer', 'Envoyé', 'En attente', 'Signé', 'Chantier', 'Facturé', 'Payé']],
    ['pro_gestionnaire', 'pt', 'Pipeline comercial', 'Acompanhamento de oportunidades: 100 € s/ IVA', '+ Novo orçamento', ['Para enviar', 'Enviado', 'Em espera', 'Assinado', 'Obra', 'Faturado', 'Pago']],
  ] as const)('%s en %s', (role, locale, titre, resume, bouton, etapes) => {
    langue.actuelle = locale
    monter(PREMIER, role)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(titre)
    expect(sousTitre()).toBe(resume)
    expect(Array.from(document.querySelectorAll('.v5-kb-col-t span:first-child'), (e) => e.textContent)).toEqual(etapes)
    fireEvent.click(screen.getByRole('button', { name: bouton }))
    expect(aller.mock.calls).toEqual([['devis']])
  })

  it('sans rôle donné : les mots de l’artisan', () => {
    monter(PREMIER)
    expect(screen.getByRole('button', { name: '+ Nouveau devis' })).toBeInTheDocument()
  })

  it('une carte mène aux Devis, au clic et à la touche Entrée, même celle d’une facture', () => {
    monter([doc({ docNumber: 'FACT-2030-001', docType: 'facture', clientName: 'Client F' })], 'pro_societe')
    const carte = screen.getByRole('button', { name: /Client F/ })
    fireEvent.click(carte)
    fireEvent.keyDown(carte, { key: 'Enter' })
    fireEvent.keyDown(carte, { key: ' ' })
    expect(aller.mock.calls).toEqual([['devis'], ['devis']])
  })

  it.each([
    ['pro_societe', 'fr', 'Aucune affaire dans le pipeline', 'Créer une affaire', '0 affaire — 0 € HT'],
    ['pro_societe', 'pt', 'Nenhum negócio no pipeline', 'Criar negócio', '0 negócio · 0 € s/ IVA'],
    ['artisan', 'fr', 'Aucun devis dans le pipeline', 'Créer un devis', 'Suivi des opportunités — 0 € HT'],
    ['artisan', 'pt', 'Nenhum orçamento no pipeline', 'Criar orçamento', 'Acompanhamento de oportunidades: 0 € s/ IVA'],
  ] as const)('rien à suivre, %s en %s : une invitation à créer, aucune colonne', (role, locale, phrase, bouton, resume) => {
    langue.actuelle = locale
    monter([], role)
    expect(screen.getByText(phrase)).toBeInTheDocument()
    expect(sousTitre()).toBe(resume)
    expect(colonnes()).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: bouton }))
    expect(aller.mock.calls).toEqual([['devis']])
  })
})

describe.each(['pro_societe', 'artisan'] as const)('cartes et totaux (%s)', (role) => {
  it('chaque colonne compte ses cartes et leur total, dans l’ordre des documents ; une colonne vide montre un tiret, sans total', () => {
    monter([
      doc({ docNumber: 'DEV-2030-002', clientName: 'Client B', lines: [{ description: 'Toiture', totalHT: 1500.5 }] }),
      doc({ docNumber: 'DEV-2030-003', clientName: 'Client C', docDate: '2030-06-01' }),
      doc({ docNumber: 'DEV-2030-004', clientName: 'Client D', status: 'accepte', lines: [{ totalHT: 0 }] }),
    ], role)
    expect(colonnes()).toEqual([
      'À envoyer, 0, —',
      'Envoyé, 2, 1 600,5 € | Client B, Toiture, 1 500,5 € | Client C, Travaux, 100 €',
      'En attente, 0, —', 'Commande signée, 1 | Client D, Prestation, 0 €',
      'Chantier en cours, 0, —', 'Situation / Facture, 0, —', 'Payé, 0, —',
    ])
  })

  it('devis au numéro provisoire, sans date d’enregistrement : dans « À envoyer » en plus de son étape', () => {
    monter([doc({ docNumber: 'BR-1', clientName: 'Client A', savedAt: undefined }), doc({ docNumber: 'DEV-2030-001', clientName: 'Client B', savedAt: undefined })], role)
    expect(pleines()).toEqual(['À envoyer, 1, 100 € | Client A, Travaux, 100 €', 'Envoyé, 2, 200 € | Client A, Travaux, 100 € | Client B, Travaux, 100 €'])
  })

  it('objet : le titre, sinon la description, sinon la première ligne, sinon un mot général ; le titre du formulaire n’est pas lu', () => {
    monter([
      doc({ docNumber: '1', clientName: 'A', title: 'Titre', description: 'Description' }),
      doc({ docNumber: '2', client_name: 'B', description: 'Description' }),
      doc({ docNumber: '3', docTitle: 'Titre du formulaire', lines: [] }),
    ], role)
    expect(pleines()).toEqual(['Envoyé, 3, 200 € | A, Titre, 100 € | B, Description, 100 € | Client, Prestation, 0 €'])
    cleanup()
    langue.actuelle = 'pt'
    monter([doc({ docNumber: '3', lines: [] })], role)
    expect(pleines()).toEqual(['Enviado, 1 | Cliente, Serviço, 0 €'])
  })

  it('défaut connu : des brouillons sans numéro ne font qu’une carte, et une seule fois leur montant', () => {
    monter([
      doc({ clientName: 'Premier brouillon', status: 'brouillon' }),
      doc({ clientName: 'Second brouillon', status: 'draft' }),
      doc({ docNumber: 'DEV-2030-005', clientName: 'Brouillon numéroté', status: 'brouillon' }),
    ], role)
    expect(pleines()).toEqual(['À envoyer, 2, 200 € | Premier brouillon, Travaux, 100 € | Brouillon numéroté, Travaux, 100 €'])
  })

  it('un même numéro ne fait qu’une carte par colonne ; un devis et sa facture en font deux', () => {
    monter([
      doc({ docNumber: 'DEV-2030-006', clientName: 'Une fois', status: 'signe' }),
      doc({ docNumber: 'DEV-2030-006', clientName: 'Deux fois', status: 'signe' }),
      doc({ docNumber: 'FACT-2030-006', docType: 'facture', clientName: 'Sa facture' }),
    ], role)
    expect(pleines()).toEqual(['Commande signée, 1, 100 € | Une fois, Travaux, 100 €', 'Situation / Facture, 1, 100 € | Sa facture, Travaux, 100 €'])
  })

  it('facture payée en partie : deux cartes au même numéro, l’encaissé et le reste', () => {
    monter([
      doc({ docNumber: 'FACT-2030-007', docType: 'facture', clientName: 'Client G', lines: [{ description: 'Gros œuvre', totalHT: 1000 }] }),
      doc({ docNumber: 'AC-2030-001', docType: 'facture', factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2030-007', status: 'paid', clientName: 'Client G', lines: [{ totalHT: 300 }] }),
    ], role)
    expect(pleines()).toEqual(['Situation / Facture, 1, 700 € | Client G, Gros œuvre, 700 €', 'Payé, 1, 300 € | Client G, Gros œuvre, 300 €'])
  })

  it('l’avoir d’une facture due se soustrait du total de sa colonne', () => {
    monter([
      doc({ docNumber: 'FACT-2030-008', docType: 'facture', status: 'pending', clientName: 'Client H', lines: [{ totalHT: 1000 }] }),
      doc({ docNumber: 'AV-2030-001', docType: 'facture', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2030-008', clientName: 'Client H', lines: [{ totalHT: -250 }] }),
    ], role)
    expect(pleines()).toEqual(['Situation / Facture, 2, 750 € | Client H, Prestation, 1 000 € | Client H, Prestation, -250 €'])
  })

  it('un document sans type est un devis ; son statut inconnu le range dans « À envoyer »', () => {
    monter([doc({ docNumber: '9', docType: undefined, status: 'autre', clientName: 'Client I' })], role)
    expect(pleines()).toEqual(['À envoyer, 1, 100 € | Client I, Travaux, 100 €'])
  })
})

describe('lecture des documents', () => {
  const ranger = (cle: string, documents: unknown) => localStorage.setItem(`fixit_${cle}_art-1`, JSON.stringify(documents))

  it.each([undefined, []])('la page n’en donne aucun (%s) : ceux du navigateur, brouillons compris', (documents) => {
    ranger('documents', [doc({ docNumber: 'DEV-2030-010', clientName: 'Du navigateur' })])
    ranger('drafts', [doc({ clientName: 'Brouillon gardé', status: 'brouillon' })])
    monter(documents, 'pro_societe')
    expect(pleines()).toEqual(['À envoyer, 1, 100 € | Brouillon gardé, Travaux, 100 €', 'Envoyé, 1, 100 € | Du navigateur, Travaux, 100 €'])
  })

  it('la page en donne : ceux du navigateur ne sont pas lus, et l’écran suit la liste de la page', () => {
    ranger('documents', [doc({ docNumber: 'DEV-2030-011', clientName: 'Du navigateur' })])
    const { rerender } = monter([doc({ docNumber: 'DEV-2030-012', clientName: 'De la page' })], 'pro_societe')
    expect(pleines()).toEqual(['Envoyé, 1, 100 € | De la page, Travaux, 100 €'])
    rerender(ecran([doc({ docNumber: 'DEV-2030-012', clientName: 'De la page', status: 'accepted' })], 'pro_societe'))
    expect(pleines()).toEqual(['Commande signée, 1, 100 € | De la page, Travaux, 100 €'])
  })

  it('ligne vide ou stockage illisible : l’écran se dit vide, sans planter', () => {
    monter([null as unknown as SavedDocument, doc({ docNumber: 'DEV-2030-013', clientName: 'Client J' })], 'pro_societe')
    expect(screen.getByText('Aucune affaire dans le pipeline')).toBeInTheDocument()
    cleanup()
    localStorage.setItem('fixit_documents_art-1', '{abîmé')
    monter([], 'pro_societe')
    expect(screen.getByText('Aucune affaire dans le pipeline')).toBeInTheDocument()
  })

  it('une ligne vide arrive après des documents affichés : ils ne restent pas à l’écran', () => {
    const lisible = doc({ docNumber: 'DEV-2030-014', clientName: 'Client K' })
    const { rerender } = monter([lisible], 'pro_societe')
    rerender(ecran([lisible, null as unknown as SavedDocument], 'pro_societe'))
    expect(pleines()).toEqual([])
  })

  it('compte pas encore lu : le chargement reste affiché', () => {
    render(<PipelineSection artisan={undefined as unknown as Artisan} orgRole="pro_societe" navigateTo={aller} savedDocuments={[]} />)
    expect(screen.getByText('Chargement du pipeline...')).toBeInTheDocument()
    expect(screen.queryByText('Aucune affaire dans le pipeline')).toBeNull()
  })
})
