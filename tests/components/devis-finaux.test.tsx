/**
 * Écran Devis (Orçamentos) du design final d'une société BTP (components/dashboard/final/devis), monté avec ses vrais calculs
 * et le hook qu'il partage avec l'écran actuel : chaque action envoie ce qu'envoie l'écran actuel (tests/helpers/
 * devis-envois.ts, devis-actions.test.tsx). Ce qui se passe mal est dans devis-finaux-cas-durs.test.tsx. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt', chantiers: [] as Array<{ id: string; created_at: string }> }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/devis-envois')).supabaseDesDevis())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/pdf/telechargement-groupe', async () => (await import('../helpers/factures-envois')).archiveRelevee())
vi.mock('@/lib/hooks/use-btp-data', () => ({
  signalerChargementImpossible: vi.fn(), useBTPData: () => ({ items: ecran.chantiers, loading: false, error: null, refresh: vi.fn() }),
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import { pourcent } from '@/components/dashboard/final/commun/formats'
import { chiffresDesDevis } from '@/lib/btp/statistiques'
import type { SavedDocument } from '@/lib/types'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, texteDe } from '../helpers/ecran-final'
import {
  ACCEPTE, AUJOURDHUI, base, DEVIS, ENVOYE, envois, NUMERO_TIRE, NUMEROTE, preparerLeReleve, REFUSE, SANS_NUMERO, SOCIETE, viderLaBase, type Doc,
} from '../helpers/devis-envois'
import { boite, cliquer, fenetre, jeton, ligneDe, ouvrir, ouvrirSur, parDocument, saisir, valider, validerEncore } from '../helpers/devis-finaux'

beforeEach(() => { preparerLeReleve(); viderLaBase(); vi.clearAllMocks(); Object.assign(ecran, { locale: 'fr', chantiers: [] }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const avec = (doc: Doc, champs: Doc) => DEVIS.map((d) => (d === doc ? { ...d, ...champs } : d))
/** Les motifs arrivent après la liste. */
const motifsEnBase = (...lignes: Array<[numero: string, motif: string | null]>) => {
  base.lignes = lignes.map(([numero, motif]) => ({ numero, client_response_reason: motif }))
}

describe('ce que montre l’écran', () => {
  it('en français : brouillons d’abord, puis chaque devis avec ses travaux, son montant hors taxes et son état', () => {
    ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Devis' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((titre) => propre(titre.textContent))).toEqual(['', 'N°', 'Client', 'Objet', 'Montant HT', 'Statut', 'Actions'])
    expect(lignesDuTableau().map((cellules) => cellules.slice(1, 6))).toEqual([
      ['DEV-2026-004', 'Client Exemple', 'Clôture', '250 €', 'Brouillon'],
      ['Provisoire01/06/2026', 'Client Brouillon', 'Muret', '120 €', 'Brouillon'],
      ['DEV-2026-003', 'Client Exemple', 'Toiture', '600 €', 'Refusé'],
      ['DEV-2026-002', 'Client Exemple', 'Peinture de la cage', '800 €', 'Accepté'],
      ['DEV-2026-001', 'Client Exemple', 'Réfection du hall', '1 500 €', 'Envoyé'],
    ].map(([numero, ...suite]) => [numero.startsWith('DEV') ? `${numero}01/06/2026` : numero, ...suite]))
  })

  it('en portugais, tout est en portugais', () => {
    ecran.locale = 'pt'
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Orçamentos' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((titre) => propre(titre.textContent))).toEqual(['', 'N.º', 'Cliente', 'Objeto', 'Valor s/ IVA', 'Estado', 'Ações'])
    expect(lignesDuTableau().map((cellules) => cellules[5])).toEqual(['Rascunho', 'Rascunho', 'Recusado', 'Aceite', 'Enviado'])
    const francais = paroles(container).map((texte) => texte.replaceAll(String(SANS_NUMERO.clientName), '')).filter((texte) => /\bdevis\b|facture|brouillon|accept|refus|envoy|télécharg|sélection|aucun/i.test(texte))
    expect(francais).toEqual([])
  })

  it.each([
    ['draft', 'Brouillon', 'mute'], ['sent', 'Envoyé', 'info'], ['signed', 'Signé', 'ok'], ['accepted', 'Accepté', 'ok'], ['rejected', 'Refusé', 'bad'], ['expired', 'Expiré', 'mute'],
    ['brouillon', 'Brouillon', 'mute'], ['envoye', 'Envoyé', 'info'], ['accepte', 'Accepté', 'ok'], ['refuse', 'Refusé', 'bad'], ['signe', 'Signé', 'ok'], ['expire', 'Expiré', 'mute'],
    ['refusé', 'Refusé', 'bad'], ['en_attente', 'Envoyé', 'info'],
  ])('statut « %s » : « %s »', (status, nom, ton) => {
    ouvrir({ documents: [{ ...ENVOYE, status }] })
    expect(ligneDe('Réfection du hall').getByText(nom, { selector: '.st' })).toHaveClass(ton)
  })

  it.each(['cancelled', 'annule'])('un devis annulé (« %s ») quitte la liste et les indicateurs', (status) => {
    const { container } = ouvrir({ documents: [{ ...ENVOYE, status }] })
    expect(screen.getByText('Aucun devis trouvé')).toBeInTheDocument()
    expect(indicateurs(container)[0]).toBe('En attente de réponse 0 0 € en jeu')
  })

  it('numéro du chantier relié au devis, jamais retrouvé par le nom', () => {
    ecran.chantiers = [{ id: 'c2', created_at: '2026-02-01' }, { id: 'c1', created_at: '2026-01-01' }]
    ouvrir({ documents: [{ ...ENVOYE, chantierId: 'c2' }, ACCEPTE] })
    expect(lignesDuTableau().map((cellules) => cellules[3])).toEqual(['Peinture de la cage', 'Réfection du hallCH-002'])
  })

  it('compte sans tous les chantiers : aucun numéro, il serait faux', () => {
    ecran.chantiers = [{ id: 'c2', created_at: '2026-02-01' }]
    ouvrir({ documents: [{ ...ENVOYE, chantierId: 'c2' }], plus: { droits: ferme({ modules: ['chantiers'] }) } })
    expect(lignesDuTableau()[0][3]).toBe('Réfection du hall')
  })

  it('sans titre, sans client, émis sans numéro : dit, jamais laissé vide', () => {
    ouvrir({ documents: [{ ...ENVOYE, docNumber: '', docTitle: '', clientName: '', lines: [], materialLines: [] }] })
    expect(lignesDuTableau()[0].slice(1, 6)).toEqual(['—01/06/2026', '—', 'Sans titre', '0 €', 'Envoyé'])
  })

  it('« Créer un devis » ouvre l’éditeur vide', () => {
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Créer un devis' }))
    expect(envois).toEqual([['éditeur', null]])
  })

  it('liste vide', () => {
    const { container } = ouvrir({ documents: [] })
    expect(screen.getByText('Aucun devis trouvé')).toBeInTheDocument()
    expect(indicateurs(container)).toEqual(['En attente de réponse 0 0 € en jeu', 'Acceptés 0 0 €', "Taux d'acceptation — 0 sur 0 émis", 'Refusés 0'])
    expect(screen.getByRole('button', { name: 'Tout télécharger' })).toBeDisabled()
  })
})

describe('indicateurs', () => {
  it('sur tous les devis, quels que soient la recherche et le filtre ; le taux est celui de Statistiques', () => {
    const { container } = ouvrir()
    const { emis, signes, conversion } = chiffresDesDevis(DEVIS as unknown as SavedDocument[], [new Date()]).parMois[0]
    const attendus = ['En attente de réponse 1 1 500 € en jeu', 'Acceptés 1 800 €', `Taux d'acceptation ${pourcent(conversion ?? 0)} ${signes} sur ${emis} émis`, 'Refusés 1']
    expect([signes, emis]).toEqual([1, 3])
    expect(indicateurs(container)).toEqual(attendus)
    fireEvent.click(screen.getByRole('button', { name: 'Brouillons 2' }))
    fireEvent.change(screen.getByLabelText('Rechercher un devis'), { target: { value: 'introuvable' } })
    expect(indicateurs(container)).toEqual(attendus)
  })

  it('attente : le plus ancien d’abord, orange après sept jours, sans date à la fin', () => {
    const parti = (n: number, sentAt: string, docDate = '2026-06-01') => ({ ...ENVOYE, id: `e${n}`, docNumber: `DEV-${n}`, clientName: `Client ${n}`, sentAt, docDate })
    const { container } = ouvrir({ documents: [parti(1, '2026-06-08T09:00:00'), parti(2, '2026-06-07T09:00:00'), parti(3, '', ''), parti(4, '', '2026-06-14'), parti(5, '2026-06-15T09:00:00')] })
    poserLesMiniGraphiques()
    expect(bulles(container.querySelectorAll('.kpi')[0])).toEqual([
      ['c-a', 'Client 2 · il y a 8 jours'], ['c-b', 'Client 1 · il y a 7 jours'], ['c-b', 'Client 4 · hier'], ['c-b', "Client 5 · aujourd'hui"], ['c-b', 'Client 3 · —'],
    ])
  })

  it('acceptés : un devis signé compte, chacun au mois de sa date, quatre mois au moins', () => {
    const { container } = ouvrir({ documents: [{ ...ACCEPTE, docDate: '2026-05-10' }, { ...ACCEPTE, id: 's', docNumber: 'DEV-S', status: 'signed' }] })
    expect(indicateurs(container)[1]).toBe('Acceptés 2 1 600 €')
    poserLesMiniGraphiques()
    expect(bulles(container.querySelectorAll('.kpi')[1]).map(([, texte]) => texte)).toEqual([
      expect.stringMatching(/^mars.* 0 €$/i), expect.stringMatching(/^avr.* 0 €$/i), expect.stringMatching(/^mai.* 800 €$/i), expect.stringMatching(/^juin.* 800 €$/i),
    ])
  })

  it('refus : premier motif et part de chacun, dans la langue de l’écran', async () => {
    const refus = (n: number) => ({ ...REFUSE, id: `r${n}`, docNumber: `DEV-R${n}` })
    motifsEnBase(['DEV-R1', 'Motif : Prix'], ['DEV-R2', 'Preço — trop cher'], ['DEV-R3', 'Raison écrite à la main'], ['DEV-R4', null])
    const { container } = ouvrir({ documents: [1, 2, 3, 4].map(refus) })
    await waitFor(() => expect(texteDe(container.querySelectorAll('.kpi')[3])).toBe('Refusés 4 1er motif : Prix'))
    poserLesMiniGraphiques()
    expect(bulles(container.querySelectorAll('.kpi')[3]).map(([, texte]) => texte)).toEqual(['Prix · 2', 'Raison écrite à la main · 1', 'Sans motif · 1'])
    expect(['DEV-R1', 'DEV-R2', 'DEV-R3', 'DEV-R4'].map((numero) => propre(ligneDe(numero).getByText('Refusé').parentElement?.textContent))).toEqual(
      ['RefuséPrix', 'RefuséPrix — trop cher', 'RefuséRaison écrite à la main', 'Refusé'])
    expect(base.lectures).toEqual([['numero, client_response_reason', SOCIETE.user_id, ['DEV-R1', 'DEV-R2', 'DEV-R3', 'DEV-R4']]])
  })

  it('à égalité, le plus ancien devis passe devant : attente et motifs', async () => {
    const du = (modele: object, n: number) => ({ ...modele, id: `n${n}`, docNumber: `DEV-2026-00${n}`, clientName: `Client ${n}` })
    motifsEnBase(['DEV-2026-003', 'Autre'], ['DEV-2026-004', 'Projet reporté'])
    const { container } = ouvrir({ documents: [du(ENVOYE, 1), du(ENVOYE, 2), du(REFUSE, 3), du(REFUSE, 4)] })
    await waitFor(() => expect(indicateurs(container)[3]).toBe('Refusés 2 1er motif : Autre'))
    poserLesMiniGraphiques()
    expect(bulles(container.querySelectorAll('.kpi')[0]).map(([, texte]) => texte?.split(' · ')[0])).toEqual(['Client 1', 'Client 2'])
    expect(bulles(container.querySelectorAll('.kpi')[3]).map(([, texte]) => texte)).toEqual(['Autre · 1', 'Projet reporté · 1'])
  })

  it('motif de 500 lettres : son début dans l’indicateur, le texte entier au survol de la liste', async () => {
    const motif = 'x'.repeat(500)
    motifsEnBase(['DEV-2026-003', motif])
    const { container } = ouvrir()
    await waitFor(() => expect(indicateurs(container)[3]).toBe(`Refusés 1 1er motif : ${'x'.repeat(60)}…`))
    expect(container.querySelectorAll('.kpi')[3].querySelector('[style*="anywhere"]')).toHaveTextContent('…')
    expect(ligneDe('DEV-2026-003').getByTitle(motif)).toBeInTheDocument()
  })

  it('motifs, écran portugais : traduits', async () => {
    ecran.locale = 'pt'
    motifsEnBase(['DEV-2026-003', "Délai d'exécution — six semaines"])
    const { container } = ouvrir()
    await waitFor(() => expect(indicateurs(container)[3]).toBe('Recusados 1 1.º motivo: Prazo de execução'))
    expect(ligneDe('DEV-2026-003').getByText('Prazo de execução — six semaines')).toBeInTheDocument()
  })
})

describe('recherche, filtres et sélection', () => {
  const objets = () => lignesDuTableau().map((cellules) => cellules[3])

  it('chaque filtre et son nombre ; un devis expiré n’est ni un brouillon ni un refus', () => {
    ouvrir({ documents: [...DEVIS, { ...ENVOYE, id: 'x', docNumber: 'DEV-X', docTitle: 'Expiré', status: 'expired' }, { ...ENVOYE, id: 's', docNumber: 'DEV-S', docTitle: 'Signé', status: 'signed' }] })
    const vus = ['Tous 7', 'Aucun brouillon 5', 'Brouillons 2', 'Envoyés 1', 'Acceptés 2', 'Refusés 1'].map((name) => {
      const puce = screen.getByRole('button', { name })
      fireEvent.click(puce)
      expect(puce).toHaveAttribute('aria-pressed', 'true')
      return [name, objets().length, objets().includes('Expiré')]
    })
    expect(vus).toEqual([['Tous 7', 7, true], ['Aucun brouillon 5', 5, true], ['Brouillons 2', 2, false], ['Envoyés 1', 1, false], ['Acceptés 2', 2, false], ['Refusés 1', 1, false]])
  })

  it('les nombres suivent la recherche ; une ligne trouvée par ce qu’elle ne montre pas dit où', () => {
    ouvrir()
    fireEvent.change(screen.getByLabelText('Rechercher un devis'), { target: { value: 'carrelage' } })
    expect(screen.getByRole('button', { name: 'Tous 1' })).toBeInTheDocument()
    expect(lignesDuTableau()).toHaveLength(1)
    expect(objets()[0]).toMatch(/^Réfection du hall.*trouvé dans /)
    fireEvent.change(screen.getByLabelText('Rechercher un devis'), { target: { value: 'réfection' } })
    expect(objets()).toEqual(['Réfection du hall'])
  })

  it('sélection gardée quand le filtre change, téléchargée seule, puis vidée', async () => {
    ouvrir()
    fireEvent.click(screen.getByLabelText('Sélectionner DEV-2026-002'))
    fireEvent.click(screen.getByLabelText('Sélectionner DEV-2026-001'))
    fireEvent.click(screen.getByRole('button', { name: 'Acceptés 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger la sélection (2)' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois).toEqual([['archive', expect.arrayContaining(['DEV-2026-001', 'DEV-2026-002']), expect.objectContaining({ useBtpDesign: true }), 'Devis_2026-06-15']])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tout télécharger' })).toBeEnabled())
    expect(screen.getByLabelText('Sélectionner DEV-2026-002')).not.toBeChecked()
  })

  it('Maj et clic : tout l’intervalle', () => {
    ouvrir()
    fireEvent.click(screen.getByLabelText('Sélectionner DEV-2026-003'))
    fireEvent.click(screen.getByLabelText('Sélectionner DEV-2026-001'), { shiftKey: true })
    expect(screen.getByRole('button', { name: 'Télécharger la sélection (3)' })).toBeInTheDocument()
    expect(screen.getAllByRole('row').filter((ligne) => ligne.classList.contains('sel'))).toHaveLength(3)
  })

  it('« Tout télécharger » : toute la liste filtrée, même ce qui n’est pas déplié', async () => {
    const nombreux = Array.from({ length: 40 }, (_, i) => ({ ...ENVOYE, id: `n${i}`, docNumber: `DEV-N${i}` }))
    ouvrir({ documents: [...nombreux, ACCEPTE] })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyés 40' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0][1]).toHaveLength(40)
  })
})

describe('boutons d’une ligne', () => {
  const boutons = (ligne: string) => ligneDe(ligne).getAllByRole('button').map((bouton) => bouton.title)

  it('selon l’état', () => {
    ouvrir({ documents: [...DEVIS, { ...ENVOYE, id: 'x', docNumber: 'DEV-X', status: 'expired' }] })
    expect(boutons('Muret')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger', 'Supprimer le brouillon'])
    expect(boutons('DEV-2026-001')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger', 'Annuler', 'Facturer', 'Accepté', 'Refusé'])
    expect(boutons('DEV-2026-002')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger', 'Annuler', 'Facturer'])
    expect(boutons('DEV-2026-003')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger'])
    expect(boutons('DEV-X')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger', 'Facturer'])
  })

  it('devis en lecture seule : ouvrir et télécharger ; facturer suit le droit des factures', () => {
    ouvrir({ plus: { droits: ferme({ modules: ['devis'] }) } })
    expect(boutons('DEV-2026-001')).toEqual(['Ouvrir', 'Télécharger', 'Facturer'])
    expect(screen.queryByRole('button', { name: 'Créer un devis' })).toBeNull()
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    cleanup()
    ouvrir({ plus: { droits: ferme({ modules: ['factures'] }) } })
    expect(boutons('DEV-2026-001')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger', 'Annuler', 'Accepté', 'Refusé'])
  })

  it('émis sans numéro : ni réponse du client, ni facture, ni annulation : rien ne le retrouverait', () => {
    ouvrir({ documents: [{ ...ENVOYE, docNumber: '' }] })
    expect(boutons('Réfection du hall')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger'])
  })

  it('un brouillon que la base garde émis ne se supprime pas : elle le refuserait', () => {
    ouvrir({ documents: [{ ...ENVOYE, docNumber: 'BR-2026-001', status: 'sent' }] })
    expect(boutons('Réfection du hall')).not.toContain('Supprimer le brouillon')
  })

  it('statut que l’annulation ne reconnaît pas : ni « Annuler », ni la suppression d’un devis émis', () => {
    ouvrir({ documents: [{ ...ACCEPTE, status: 'accepté' }] })
    expect(ligneDe('DEV-2026-002').getByText('Accepté')).toBeInTheDocument()
    expect(boutons('DEV-2026-002')).toEqual(['Ouvrir', 'E-mail', 'Dupliquer', 'Télécharger', 'Facturer'])
  })

  it('ouvrir un brouillon ou un devis émis : l’éditeur', () => {
    ouvrir()
    cliquer('DEV-2026-001', 'Ouvrir')
    cliquer('Muret', 'Ouvrir')
    expect(envois).toEqual([['éditeur', ENVOYE], ['éditeur', SANS_NUMERO]])
  })

  it('dupliquer : la copie à l’éditeur, sans numéro, statut ni envoi ; la liste ne change pas', () => {
    const { page } = ouvrir()
    cliquer('DEV-2026-001', 'Dupliquer')
    const { id: _id, docNumber: _numero, status: _statut, sentAt: _envoi, ...reste } = ENVOYE
    expect(envois).toEqual([['éditeur', { ...reste, id: expect.stringMatching(/^[0-9a-f-]{36}$/), isDuplicate: true, companyAddress: '2 avenue Nouvelle' }]])
    expect((envois[0][1] as Doc).id).not.toBe(ENVOYE.id)
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })

  it('télécharger : le PDF de la société', async () => {
    ouvrir()
    cliquer('DEV-2026-002', 'Télécharger')
    await waitFor(() => expect(envois).toEqual([['pdf', 'DEV-2026-002', {
      artisan: { id: SOCIETE.id, company_name: SOCIETE.company_name, logo_url: 'logo.png', rm: null, rc_pro: null }, locale: 'fr', useBtpDesign: true,
    }]]))
  })
})

describe('e-mail', () => {
  it('devis émis : le message du logiciel, envoi noté dans la liste et le navigateur seulement', () => {
    const { page } = ouvrir()
    cliquer('DEV-2026-001', 'E-mail')
    const envoye = { status: 'envoye', sentAt: new Date().toISOString() }
    expect(envois).toEqual([['messagerie', "mailto:client@exemple.test?subject=Devis DEV-2026-001 — Bâtiment Exemple&body=Bonjour Client Exemple,\n\nVeuillez trouver ci-joint votre devis N° DEV-2026-001 d'un montant de 1500.00 € Montant HT.\n\nCordialement,\nBâtiment Exemple\n0100000000"]])
    expect(page.liste).toEqual(avec(ENVOYE, envoye))
    expect(parDocument(page.stockage().documents, ENVOYE)).toEqual({ ...ENVOYE, ...envoye })
  })

  it('devis accepté : le statut ne recule pas ; brouillon : il s’émet dans l’éditeur', () => {
    const { page } = ouvrir()
    cliquer('DEV-2026-002', 'E-mail')
    cliquer('Clôture', 'E-mail')
    expect(envois.map(([quoi]) => quoi)).toEqual(['messagerie', 'éditeur'])
    expect(envois[1][1]).toEqual(NUMEROTE)
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })

  it.each([[''], ['   '], [undefined]])('client sans adresse (« %s ») : le message s’ouvre, l’envoi n’est pas noté', (clientEmail) => {
    const { page } = ouvrir({ documents: [{ ...ENVOYE, clientEmail }] })
    cliquer('DEV-2026-001', 'E-mail')
    expect(String(envois[0][1])).toMatch(/^mailto:\?subject=Devis DEV-2026-001/)
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })

  it('société portugaise, écran français : message en portugais', () => {
    ouvrir({ fiche: { ...SOCIETE, language: 'pt' } })
    cliquer('DEV-2026-002', 'E-mail')
    expect(String(envois[0][1])).toContain('800.00 € Valor s/ IVA')
  })
})

describe('réponse du client', () => {
  const reponse = (newStatus: string, reason?: string) => ['requête', 'POST', '/api/devis-status', { numero: 'DEV-2026-001', newStatus, ...(reason && { reason }) }, jeton]

  it('« Accepté » : un envoi malgré le double clic ; la liste et le navigateur suivent', async () => {
    const { page } = ouvrir()
    cliquer('DEV-2026-001', 'Accepté'); cliquer('DEV-2026-001', 'Accepté')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Accepté : DEV-2026-001'))
    expect(envois).toEqual([reponse('accepted')])
    expect(page.liste).toEqual(avec(ENVOYE, { status: 'accepte' }))
    expect(parDocument(page.stockage().documents, ENVOYE)).toEqual({ ...ENVOYE, status: 'accepte' })
  })

  it.each([
    ['fr', 'Prix', '', 'Motif : Prix'], ['fr', 'Prix', '  trop cher  ', 'Prix — trop cher'], ['fr', "Délai d'exécution", '', "Délai d'exécution"],
    ['pt', 'Preço', '', 'Preço'], ['pt', 'Outro', 'sem verba', 'Outro — sem verba'],
  ] as const)('« Refusé », %s, motif « %s », détail « %s » : « %s »', async (locale, motif, detail, envoye) => {
    ecran.locale = locale
    const isPt = locale === 'pt'
    const { page } = ouvrirSur('DEV-2026-001', isPt ? 'Recusado' : 'Refusé')
    expect(envois).toEqual([])
    saisir(isPt ? /Motivo da recusa/ : /Motif du refus/, motif)
    saisir(isPt ? /Detalhe/ : /Détail/, detail)
    const action = isPt ? 'Marcar como recusado' : 'Marquer comme refusé'
    valider(action); valider(action)
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([reponse('rejected', envoye)])
    expect(page.liste).toEqual(avec(ENVOYE, { status: 'refuse' }))
  })

  it('les six motifs, « Prix » d’abord ; le détail ne dépasse pas ce que le serveur garde', () => {
    ouvrirSur('DEV-2026-001', 'Refusé')
    const motif = fenetre().getByLabelText(/Motif du refus/)
    expect(motif).toHaveValue('Prix')
    expect([...motif.querySelectorAll('option')].map((option) => option.textContent)).toEqual(
      ['Prix', "Délai d'exécution", 'A choisi une autre entreprise', 'Projet reporté', 'Sans réponse pendant la validité', 'Autre'])
    expect(fenetre().getByLabelText(/Détail/)).toHaveAttribute('maxlength', String(500 - 'Sans réponse pendant la validité — '.length))
  })
})

describe('annuler et supprimer', () => {
  it('annuler : motif obligatoire, envoyé avec le numéro et l’identifiant ; un devis accepté le dit', async () => {
    const { page } = ouvrirSur('DEV-2026-002', 'Annuler')
    expect(boite()).toHaveTextContent(/déjà été accepté/)
    valider('Annuler')
    expect(envois).toEqual([])
    fireEvent.change(fenetre().getByRole('textbox'), { target: { value: ' Client parti ' } })
    await validerEncore('Annuler')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([['requête', 'POST', '/api/document-cancel', { docType: 'devis', numero: 'DEV-2026-002', reason: 'Client parti', id: ACCEPTE.id }, jeton]])
    expect(page.liste).toEqual(avec(ACCEPTE, { status: 'annule' }))
  })

  it.each([
    ['avec leur identifiant', DEVIS], ['venus d’un ancien navigateur, sans identifiant', DEVIS.map((doc) => ({ ...doc, id: undefined }))],
  ])('annuler un devis envoyé : rien ne dit qu’il était accepté (%s)', (_, documents) => {
    ouvrirSur('DEV-2026-001', 'Annuler', { documents })
    expect(boite()).toHaveTextContent('Annuler DEV-2026-001')
    expect(boite()).not.toHaveTextContent(/déjà été accepté/)
  })

  it('supprimer un brouillon, après confirmation', async () => {
    const { page } = ouvrirSur('Muret', 'Supprimer le brouillon')
    expect(envois).toEqual([])
    valider('Supprimer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([['base', 'devis', { deleted_at: expect.any(String) }, ['eq', 'id', SANS_NUMERO.id], ['eq', 'status', 'draft']]])
    expect(page.liste).toEqual(DEVIS.filter((doc) => doc !== SANS_NUMERO))
    expect(page.stockage().brouillons).toEqual([NUMEROTE])
  })
})

describe('facturer', () => {
  const EMETTRE = 'Émettre la facture'
  const options = () => [...document.querySelectorAll('.jn-op')].map((option) => propre(option.textContent))
  const echeances = () => [...document.querySelectorAll('.jn-ec')].map((echeance) => propre(echeance.textContent))
  const requetes = () => envois.filter(([quoi]) => quoi === 'requête').map(([, , adresse, corps]) => [adresse, corps])
  const emise = () => envois.filter(([quoi]) => quoi === 'synchro').map(([, , doc]) => doc as Doc)
  type Lignes = Array<{ totalHT: number }>
  /** Somme des lignes du document émis, déductions comprises. */
  const totalHT = (doc: Doc) => [...(doc.lines as Lignes), ...(doc.materialLines as Lignes | undefined ?? []), ...(doc.customTables as Array<{ lines: Lignes }> | undefined ?? []).flatMap(({ lines }) => lines)]
   .reduce((somme, ligne) => somme + Math.round(ligne.totalHT * 100), 0) / 100

  it('facture totale : son montant d’abord, puis une seule émission, avec le RIB, la forme et le siège du jour', async () => {
    const { page } = ouvrirSur('DEV-2026-001', 'Facturer')
    expect(options()).toEqual(['Facture totaleÉmise directement avec les lignes du devis : 1 500 € HT', "Facture d'acompteUn pourcentage, selon l'échéancier du devis"])
    expect(fenetre().getByLabelText(/Chantier terminé le/)).toHaveValue(AUJOURDHUI)
    valider(EMETTRE); valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(requetes()).toEqual([['/api/artisan-payment-info', null], ['/api/doc-number', { docType: 'facture', year: 2026 }]])
    const [facture, ...autres] = emise()
    expect(autres).toEqual([])
    expect(facture).toMatchObject({
      docType: 'facture', docNumber: NUMERO_TIRE, status: 'envoye', docDate: AUJOURDHUI, sourceDevisNumber: 'DEV-2026-001', prestationDate: AUJOURDHUI,
      companyAddress: '2 avenue Nouvelle', companyStatus: 'SARL', iban: 'IBAN-DU-JOUR', bic: 'BIC-DU-JOUR', lines: ENVOYE.lines, materialLines: ENVOYE.materialLines,
    })
    expect(totalHT(facture)).toBe(1500)
    expect(page.liste).toHaveLength(DEVIS.length + 1)
  })

  it('échéance du devis : le montant annoncé est celui de l’acompte émis', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer')
    expect(echeances()).toEqual(['40 %À la signature600 € HT', '60 %À la livraison900 € HT', 'Autre pourcentage%'])
    fireEvent.click(fenetre().getByRole('radio', { name: /À la livraison/ }))
    expect(fenetre().getByRole('radio', { name: /Facture d'acompte/ })).toBeChecked()
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(requetes().at(-1)).toEqual(['/api/doc-number', { docType: 'acompte', year: 2026 }])
    expect(emise()).toEqual([expect.objectContaining({ factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-001', acompteOrdre: 2, acompteTotal: 2, acomptePourcentage: 60 })])
    expect(totalHT(emise()[0])).toBe(900)
  })

  it.each([[33.33, 499.95], [12.5, 187.5], [1, 15]])('autre pourcentage, %s %% : %s € annoncés et émis, au centime', async (pourcentage, montant) => {
    ouvrirSur('DEV-2026-001', 'Facturer')
    saisir('Pourcentage', String(pourcentage))
    expect(fenetre().getByRole('radio', { name: /Autre pourcentage/ })).toBeChecked()
    const annonce = Number(echeances()[2]?.match(/%([\d ,]+) € HT$/)?.[1].replaceAll(' ', '').replace(',', '.'))
    fireEvent.change(fenetre().getByLabelText(/Échéance/), { target: { value: 'À 15 jours' } })
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect([annonce, totalHT(emise()[0])]).toEqual([montant, montant])
    expect(emise()[0]).toMatchObject({ acompteOrdre: 1, acompteTotal: 2, acomptePourcentage: pourcentage })
  })

  const ACOMPTE_EMIS: Doc = {
    ...ENVOYE, id: 'ac1', docType: 'facture', docNumber: 'AC-1', factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-001', sourceDevisNumber: 'DEV-2026-001',
    acompteOrdre: 1, acompteTotal: 2, acomptePourcentage: 40, materialLines: [], lines: [{ id: 1, qty: 1, priceHT: 400, tvaRate: 20, totalHT: 400 }, { id: 2, qty: 1, priceHT: 200, tvaRate: 10, totalHT: 200 }],
  }

  it('acompte déjà émis : dit, déduit de la facture totale, l’échéance suivante proposée', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [ENVOYE, ACOMPTE_EMIS] })
    expect(options()[0]).toBe('Facture totaleÉmise directement avec les lignes du devis : 900 € HT (acomptes déjà facturés déduits : AC-1 · 600 €)')
    expect(echeances()[0]).toContain('Déjà émise')
    expect(fenetre().getByRole('radio', { name: /À la livraison/ })).toBeChecked()
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(totalHT(emise()[0])).toBe(900)
  })

  it('dernière échéance : elle solde le devis, le centime de l’arrondi précédent compris', async () => {
    const [premiere, ...suite] = ACOMPTE_EMIS.lines as Array<{ totalHT: number }>
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [ENVOYE, { ...ACOMPTE_EMIS, lines: [{ ...premiere, priceHT: 400.01, totalHT: 400.01 }, ...suite] }] })
    fireEvent.click(fenetre().getByRole('radio', { name: /À la livraison/ }))
    expect(echeances()[1]).toBe('60 %À la livraison899,99 € HT')
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(totalHT(emise()[0])).toBe(899.99)
  })

  it('acompte annulé : il ne compte plus comme émis', () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [ENVOYE, { ...ACOMPTE_EMIS, status: 'cancelled' }] })
    expect(options()[0]).toMatch(/: 1 500 € HT$/)
    expect(echeances()[0]).not.toContain('Déjà émise')
  })

  it('sans échéancier : 30 % proposés, avec leur rang et leur échéance', () => {
    ouvrirSur('DEV-2026-002', 'Facturer')
    expect(echeances()).toEqual(['Autre pourcentage%240 € HT'])
    expect(fenetre().getByLabelText('Pourcentage')).toHaveValue(30)
    expect(fenetre().getByRole('radio', { name: /Facture totale/ })).toBeChecked()
  })

  it('échéancier retiré du devis : l’éditeur en garde les étapes, la fenêtre ne les propose pas', () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [{ ...ENVOYE, acomptesEnabled: false }] })
    expect(echeances()).toEqual(['Autre pourcentage%450 € HT'])
    expect(fenetre().getByLabelText('Pourcentage')).toHaveValue(30)
  })

  it('chantier pas commencé : acompte proposé, et la facture totale dit pourquoi elle ne part pas', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [{ ...ENVOYE, prestationDate: '2026-07-10' }] })
    expect(boite()).toHaveTextContent("Le chantier commence le 10/07/2026 : pour l'instant, uniquement une facture d'acompte.")
    expect(fenetre().getByRole('radio', { name: /Facture d'acompte/ })).toBeChecked()
    fireEvent.click(fenetre().getByRole('radio', { name: /Facture totale/ }))
    valider(EMETTRE)
    expect(fenetre().getByRole('alert')).not.toBeEmptyDOMElement()
    expect(fenetre().getByRole('radio', { name: /Facture d'acompte/ })).toBeChecked()
    expect(envois).toEqual([])
  })

  it('date future : dite, et l’acompte proposé ; avant le début du chantier ou vide : refusée au champ', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer')
    expect(boite()).toHaveTextContent('Jamais avant le début du chantier (03/06/2026).')
    saisir(/Chantier terminé le/, '2026-06-16')
    expect(boite()).toHaveTextContent("Date future : le chantier n'est pas encore terminé.")
    expect(fenetre().getByRole('radio', { name: /Facture d'acompte/ })).toBeChecked()
    fireEvent.click(fenetre().getByRole('radio', { name: /Facture totale/ }))
    for (const date of ['2026-06-02', '']) {
      saisir(/Chantier terminé le/, date)
      expect(fenetre().queryByRole('alert')).toBeNull()
      await validerEncore(EMETTRE)
      expect(fenetre().getByRole('alert')).not.toBeEmptyDOMElement()
      expect(fenetre().getByLabelText(/Chantier terminé le/)).toHaveAttribute('aria-invalid', 'true')
    }
    expect(envois).toEqual([])
  })

  it.each([['0'], ['101'], [''], ['abc']])('pourcentage « %s » : refusé, rien ne part', (pourcentage) => {
    ouvrirSur('DEV-2026-001', 'Facturer')
    saisir('Pourcentage', '20')
    saisir('Pourcentage', pourcentage)
    valider(EMETTRE)
    expect(fenetre().getByRole('alert')).toHaveTextContent('Le pourcentage doit être compris entre 1 et 100.')
    expect(envois).toEqual([])
  })

  it('écran portugais, société française : la fenêtre en portugais, l’échéance de la facture en français', async () => {
    ecran.locale = 'pt'
    ouvrirSur('DEV-2026-001', 'Faturar')
    expect(options()).toEqual(['Fatura totalEmitida diretamente com as linhas do orçamento: 1 500 € s/ IVA', 'Fatura de adiantamentoUma percentagem, segundo o escalonamento do orçamento'])
    // Déjà cochée sous « Fatura total » : la cliquer la choisit quand même.
    expect(fenetre().getAllByRole('radio')[2]).toBeChecked()
    fireEvent.click(fenetre().getAllByRole('radio')[2])
    valider('Emitir a fatura')
    await waitFor(() => expect(boite()).toBeNull())
    expect(JSON.stringify(emise()[0])).toContain('À la signature')
  })
})
