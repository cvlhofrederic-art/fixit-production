// tests/components/factures-section-pt.test.tsx
//
// Liste des factures d'une société BTP en portugais (/pt/pro/dashboard?p=factures), rapport de Frédéric du 28/11/2026 :
// le bouton de la nota de crédito s'affichait « proDash.factures.toAvoir » (clé absente de locales/pt.json), et
// « Marquer payée », les fenêtres « → Acompte » et « → Avoir » et leurs messages étaient écrits en dur en français, avec
// les articles du CGI. L'avoir préparé portait en outre un titre et des notes français (« AVOIR sur facture … »,
// « art. 272 CGI ») même pour une société portugaise.
// Ce test monte la liste avec les vrais dictionnaires (locales/*.json, lib/devis-btp-traduction-pt.json) et vérifie :
// textes portugais sur /pt pour une société BTP, aucune clé brute ni texte français ; avoir rédigé et échéance
// d'acompte affichée dans la langue de la FICHE de la société (pas de l'écran) ; échéance enregistrée en français comme
// avant ; écran français inchangé ; artisan inchangé (règle n° 1, la demande portait sur le BTP). Données fictives.

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'pt' as 'fr' | 'pt' }))
const role = vi.hoisted(() => ({ valeur: 'pro_societe' as 'pro_societe' | 'artisan' }))

vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return {
    ...reel,
    useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }),
    useLocale: () => ecran.locale,
  }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-listes-documents')).supabaseListes())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
vi.mock('@/lib/hooks/useOrgRoleContext', async () => (await import('../helpers/simulations-listes-documents')).contexteRole(role))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DocumentCancelModal', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/ConfirmDraftDeleteDialog', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/simulations-listes-documents')).telechargementPdfMuet())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
// « Marcar como paga » d'une société BTP passe par le serveur avec le jour du paiement (01/12/2026).
const societe = vi.hoisted(() => ({ changerEtat: vi.fn() }))
vi.mock('@/lib/documents/societe-client', () => ({ changerEtatDocumentSociete: societe.changerEtat }))

import { toast } from 'sonner'
import { formaterDatePaiement } from '@/lib/documents/date-paiement'
import FacturesSection, { AcompteQuickModal } from '@/components/dashboard/FacturesSection'
import { misesAJourBase } from '../helpers/simulations-listes-documents'

type Props = Parameters<typeof FacturesSection>[0]

const SOCIETE_PT = {
  id: 'soc-pt', user_id: 'u-pt', company_name: 'CONSTRUÇÕES EXEMPLO, LDA', email: 'geral@example.com', phone: '', bio: '',
  language: 'pt',
} as unknown as Props['artisan']
const SOCIETE_FR = { ...SOCIETE_PT, company_name: 'BÂTIMENT EXEMPLE', language: 'fr' } as unknown as Props['artisan']

// Fatura standard émise (porte « → Adiantamento » et « → Nota de crédito ») et fatura de adiantamento émise.
const FATURA = {
  id: '6f1c2a40-8d2e-4b7a-9c11-0a1b2c3d4e5f', docNumber: 'FT-2026-001', docType: 'facture' as const,
  status: 'pending', clientName: 'Cliente Exemplo', tvaEnabled: true, sentAt: '2026-11-20T10:00:00.000Z',
  lines: [{ id: 1, description: 'Reparação de cobertura', qty: 1, priceHT: 1000, tvaRate: 23, totalHT: 1000 }],
}
const ADIANTAMENTO = {
  id: '7a2d3b51-9e3f-4c8b-8d22-1b2c3d4e5f60', docNumber: 'FA-2026-001', docType: 'facture' as const,
  factureSubType: 'acompte', status: 'pending', clientName: 'Outro Cliente', tvaEnabled: true,
  sentAt: '2026-11-21T10:00:00.000Z',
  lines: [{ id: 1, description: 'Adiantamento', qty: 1, priceHT: 1000, tvaRate: 23, totalHT: 1000 }],
}

function props(artisan: Props['artisan'], openFactureForm = vi.fn()): Props {
  return {
    artisan, services: [], bookings: [],
    savedDocuments: [FATURA, ADIANTAMENTO] as unknown as Props['savedDocuments'],
    setSavedDocuments: vi.fn(),
    showFactureForm: false, setShowFactureForm: vi.fn(),
    convertingDevis: null, setConvertingDevis: vi.fn(), openFactureForm,
  } as unknown as Props
}

// Mots et sigles français qui n'ont rien à faire sur l'écran portugais (bornes de mot Unicode : \b ne connaît que
// l'ASCII, « Émettre » lui échapperait).
const FRANCAIS = /(?<![\p{L}\p{N}_])(Marquer|payée|Avoir|avoir|Acompte|acompte|Facture|facture|Annuler|Annulation|Préparer|Émettre|Déclencheur|Pourcentage|Motif|CGI|BOFIP|BOI-TVA|TVA|devis)(?![\p{L}\p{N}_])/u

async function liste(artisan: Props['artisan'], openFactureForm = vi.fn()) {
  render(<FacturesSection {...props(artisan, openFactureForm)} />)
  await waitFor(() => expect(screen.getByText('FT-2026-001')).toBeInTheDocument())
}
const ligneDe = (numero: string) => screen.getByText(numero).closest('tr') as HTMLElement

/** Ouvre « → Nota de crédito » sur FT-2026-001, saisit le motif, choisit éventuellement l'annulation partielle, valide. */
async function preparerNotaDeCredito(artisan: Props['artisan'], motif: string, partielle = false) {
  const openFactureForm = vi.fn()
  await liste(artisan, openFactureForm)
  fireEvent.click(within(ligneDe('FT-2026-001')).getByText('→ Nota de crédito'))
  const janela = screen.getByRole('dialog')
  if (partielle) fireEvent.click(within(janela).getAllByRole('radio')[1])
  fireEvent.change(within(janela).getByRole('textbox'), { target: { value: motif } })
  fireEvent.click(within(janela).getByText('Preparar a nota de crédito'))
  return openFactureForm.mock.calls[0][0] as Record<string, unknown>
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  misesAJourBase.length = 0
  ecran.locale = 'pt'
  role.valeur = 'pro_societe'
  societe.changerEtat.mockResolvedValue({ ok: true, valeur: true })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Faturas de uma sociedade BTP em /pt', () => {
  it('lista: botões e tipos em português, nenhuma chave bruta nem texto francês', async () => {
    await liste(SOCIETE_PT)
    // Le bouton signalé : « → Nota de crédito » sur chaque fatura émise (avant : « proDash.factures.toAvoir »).
    expect(within(ligneDe('FT-2026-001')).getByText('→ Nota de crédito')).toHaveAttribute('title', 'Emitir uma nota de crédito sobre esta fatura')
    expect(within(ligneDe('FA-2026-001')).getByText('→ Nota de crédito')).toBeInTheDocument()
    expect(within(ligneDe('FT-2026-001')).getByText('→ Adiantamento')).toHaveAttribute('title', 'Emitir uma fatura de adiantamento sobre esta fatura')
    expect(within(ligneDe('FA-2026-001')).getByText('Marcar como paga')).toHaveAttribute('title', 'Marcar esta fatura como paga')
    expect(within(ligneDe('FA-2026-001')).getByText('Adiantamento')).toBeInTheDocument()
    const texte = document.body.textContent ?? ''
    expect(texte).not.toContain('proDash.')
    expect(texte).not.toMatch(FRANCAIS)
    const titres = [...document.querySelectorAll('[title]')].map(e => e.getAttribute('title') ?? '')
    expect(titres.filter(t => t.includes('proDash.') || FRANCAIS.test(t))).toEqual([])
  })

  it('« Marcar como paga »: janela de pagamento e mensagem em português, adiantamento pago hoje', async () => {
    // Horloge figée (01/12/2026, 10 h, heure du poste) : le jour par défaut de la fenêtre est connu d'avance.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 10, 0))
    await liste(SOCIETE_PT)
    fireEvent.click(within(ligneDe('FA-2026-001')).getByText('Marcar como paga'))
    // Depuis le 01/12/2026, une fenêtre demande le jour du paiement (aujourd'hui par défaut).
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('Pagamento de FA-2026-001')).toBeInTheDocument()
    expect(janela.textContent).not.toContain('proDash.')
    expect(janela.textContent).not.toMatch(FRANCAIS)
    fireEvent.click(within(janela).getByText('Registar o pagamento'))
    const hoje = '2026-12-01'
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`FA-2026-001: pagamento de ${formaterDatePaiement(hoje)} registado`))
    expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', ADIANTAMENTO.id, { datePaiement: hoje })
    expect(misesAJourBase).toEqual([])
  })

  it('« → Nota de crédito »: janela em português, nota de crédito redigida em português (ficha pt)', async () => {
    await liste(SOCIETE_PT)
    fireEvent.click(within(ligneDe('FT-2026-001')).getByText('→ Nota de crédito'))
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('→ Nota de crédito sobre FT-2026-001')).toBeInTheDocument()
    expect(within(janela).getByText('Anulação total')).toBeInTheDocument()
    expect(within(janela).getByText('Anulação parcial')).toBeInTheDocument()
    expect(janela.textContent).not.toMatch(FRANCAIS)
    expect(janela.textContent).not.toMatch(/[—–]/)
    cleanup()
    // Un « $& » saisi reste tel quel (aucun motif de remplacement interprété).
    const avoir = await preparerNotaDeCredito(SOCIETE_PT, 'Erro de faturação $& revisto')
    expect(avoir.factureSubType).toBe('avoir')
    expect(avoir.docTitle).toBe('NOTA DE CRÉDITO sobre a fatura FT-2026-001')
    expect(avoir.notes).toBe('Nota de crédito emitida para anulação total da fatura FT-2026-001. Motivo: Erro de faturação $& revisto.')
    expect(toast.success).toHaveBeenCalledWith('Nota de crédito preparada sobre FT-2026-001. O número é atribuído ao guardar.')
  })

  it('anulação parcial: título e notas em português', async () => {
    const avoir = await preparerNotaDeCredito(SOCIETE_PT, 'Linha 2 não executada', true)
    expect(avoir.docTitle).toBe('NOTA DE CRÉDITO sobre a fatura FT-2026-001 (anulação parcial)')
    expect(avoir.notes).toBe('Nota de crédito emitida para anulação parcial da fatura FT-2026-001. Motivo: Linha 2 não executada.')
  })

  it('sociedade francesa em ecrã português: janela em português, avoir redigido em francês como antes', async () => {
    const avoir = await preparerNotaDeCredito(SOCIETE_FR, 'Erreur de quantité')
    expect(avoir.docTitle).toBe('AVOIR sur facture FT-2026-001')
    expect(avoir.notes).toBe(
      'Avoir (note de crédit) émis en annulation totale de la facture FT-2026-001. Motif : Erreur de quantité. '
      + "Conformément à l'art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70 (rectification TVA collectée par l'émetteur / "
      + 'déductible par le preneur).',
    )
  })

  it('« → Adiantamento » (ficha pt): janela em português, vencimento gravado em francês (traduzido no documento)', () => {
    const onConfirm = vi.fn()
    render(<AcompteQuickModal parent={FATURA as never} existingCount={0} langueDocument="pt" onClose={vi.fn()} onConfirm={onConfirm} />)
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('→ Adiantamento sobre FT-2026-001')).toBeInTheDocument()
    expect(janela.textContent).toContain('Faturação de um pagamento recebido antes da prestação. IVA exigível no momento do recebimento.')
    expect(janela.textContent).toMatch(/Base faturada: FT-2026-001 · 1\s?000,00 €/)
    expect(within(janela).getByDisplayValue('Na adjudicação')).toBeInTheDocument()
    expect(janela.textContent).not.toMatch(FRANCAIS)
    expect(janela.textContent).not.toMatch(/[—–]/)
    fireEvent.click(within(janela).getByText('Emitir o adiantamento'))
    // Valeur enregistrée inchangée : lib/acompte-par-taux.ts la traduit sur un adiantamento portugais.
    expect(onConfirm).toHaveBeenCalledWith({ percentage: 30, ordre: 1, total: 3, declencheur: 'À la signature' })
  })

  it('« → Adiantamento » (ficha fr em /pt): o vencimento fica em francês, língua da fatura', () => {
    const onConfirm = vi.fn()
    render(<AcompteQuickModal parent={FATURA as never} existingCount={0} langueDocument="fr" onClose={vi.fn()} onConfirm={onConfirm} />)
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('Vencimento *')).toBeInTheDocument()
    const campo = within(janela).getByDisplayValue('À la signature')
    expect(campo).toHaveAttribute('placeholder', 'À la signature / Mi-chantier / Livraison / …')
    fireEvent.change(campo, { target: { value: 'À mi-chantier' } })
    fireEvent.click(within(janela).getByText('Emitir o adiantamento'))
    expect(onConfirm).toHaveBeenCalledWith({ percentage: 30, ordre: 1, total: 3, declencheur: 'À mi-chantier' })
  })
})

describe('Écran français et artisan : textes d\'origine, à l\'identique', () => {
  it('écran français : liste et fenêtre « → Avoir » en français', async () => {
    ecran.locale = 'fr'
    await liste(SOCIETE_FR)
    expect(within(ligneDe('FT-2026-001')).getByText('→ Avoir')).toBeInTheDocument()
    expect(within(ligneDe('FT-2026-001')).getByText('→ Acompte')).toBeInTheDocument()
    expect(within(ligneDe('FA-2026-001')).getByText('Marquer payée')).toHaveAttribute('title', 'Marquer cette facture comme payée')
    fireEvent.click(within(ligneDe('FT-2026-001')).getByText('→ Avoir'))
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('→ Avoir (note de crédit) sur FT-2026-001')).toBeInTheDocument()
    expect(janela.textContent).toContain('(art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70)')
    expect(janela.textContent).toMatch(/Facture annulée : FT-2026-001 — 1\s000,00 €/)
    expect(within(janela).getByText("Préparer l'avoir")).toBeInTheDocument()
  })

  it('écran français : fenêtre « → Acompte » en français', () => {
    ecran.locale = 'fr'
    render(<AcompteQuickModal parent={FATURA as never} existingCount={0} langueDocument="fr" onClose={vi.fn()} onConfirm={vi.fn()} />)
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('→ Acompte sur facture FT-2026-001')).toBeInTheDocument()
    expect(janela.textContent).toContain(
      "Méthode pro 2026 — facturation d'un versement avant prestation (art. 289 CGI). TVA exigible à l'encaissement (BOFIP-TVA-DECLA-30-10-20).",
    )
    expect(within(janela).getByDisplayValue('À la signature')).toBeInTheDocument()
    expect(within(janela).getByText("Émettre l'acompte")).toBeInTheDocument()
  })

  it('artisan sur /pt : écran en portugais aussi depuis le 02/12/2026 (« fais au mieux méthode pro »), échéance du document inchangée', async () => {
    role.valeur = 'artisan'
    await liste(SOCIETE_PT)
    expect(within(ligneDe('FA-2026-001')).getByText('Marcar como paga')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(FRANCAIS)
    fireEvent.click(within(ligneDe('FT-2026-001')).getByText('→ Adiantamento'))
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByText('→ Adiantamento sobre FT-2026-001')).toBeInTheDocument()
    expect(within(janela).getByText('Emitir o adiantamento')).toBeInTheDocument()
    expect(janela.textContent).toMatch(/Base faturada: FT-2026-001 · 1\s?000,00 €/)
    // L'échéance est un texte du DOCUMENT de l'artisan : gardée telle qu'elle sera imprimée.
    expect(within(janela).getByDisplayValue('À la signature')).toBeInTheDocument()
  })

  it('artisan sur /pt, fenêtre « → Acompte » ouverte depuis la liste des devis (sans langue d’écran) : français, comme cet écran', () => {
    role.valeur = 'artisan'
    render(<AcompteQuickModal parent={FATURA as never} existingCount={0} onClose={vi.fn()} onConfirm={vi.fn()} />)
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('→ Acompte sur facture FT-2026-001')).toBeInTheDocument()
    expect(fenetre.textContent).toMatch(/Base facturée : FT-2026-001 — 1\s?000,00 €/)
  })
})

// Fenêtres « → Acompte » et « → Avoir » (18/12/2026) : Échap les ferme, comme leur bouton « Annuler », sans rien émettre.
describe('Fenêtres « → Acompte » et « → Avoir » : Échap les ferme', () => {
  it('« → Acompte » : Échap depuis un champ appelle la fermeture, rien n’est émis', () => {
    ecran.locale = 'fr'
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    render(<AcompteQuickModal parent={FATURA as never} existingCount={0} langueDocument="fr" onClose={onClose} onConfirm={onConfirm} />)
    fireEvent.keyDown(within(screen.getByRole('dialog')).getByDisplayValue('À la signature'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('« → Avoir » ouverte depuis la liste : Échap la ferme', async () => {
    ecran.locale = 'fr'
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FT-2026-001')).getByText('→ Avoir'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
