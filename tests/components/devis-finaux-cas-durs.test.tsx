/**
 * Écran Devis du design final quand les choses se passent mal : double clic, fenêtre fermée sans valider, serveur qui refuse
 * ou se tait, navigateur qui n'enregistre plus, devis en double ou abîmés, lecture manquante. Rien ne doit partir deux fois ni
 * s'afficher fait sans l'être. Les gestes ordinaires sont dans devis-finaux.test.tsx. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/devis-envois')).supabaseDesDevis())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/pdf/telechargement-groupe', async () => (await import('../helpers/factures-envois')).archiveRelevee())
vi.mock('@/lib/hooks/use-btp-data', () => ({
  signalerChargementImpossible: vi.fn(), useBTPData: () => ({ items: [], loading: false, error: null, refresh: vi.fn() }),
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import { NON_ENREGISTRE } from '@/components/dashboard/final/commun/stockage'
import { ferme, indicateurs, lignesDuTableau, propre } from '../helpers/ecran-final'
import { ACCEPTE, base, DEVIS, ENVOYE, envois, preparerLeReleve, REFUSE, reponses, SANS_NUMERO, SOCIETE, viderLaBase, type Doc } from '../helpers/devis-envois'
import {
  attendre, boite, cliquer, fenetre, ligneDe, ouvrir, ouvrirSur, parDocument, repondre, retenue, rienNePart, saisir, seule, valider, validerEncore,
} from '../helpers/devis-finaux'

const INVITE = { ...SOCIETE, fiche_societe_id: 'fiche-societe' }
const PORTUGAISE = { ...SOCIETE, language: 'pt' }
const REFUSER = 'Marquer comme refusé'
const EMETTRE = 'Émettre la facture'
const adresses = () => envois.filter(([quoi]) => quoi === 'requête').map(([, , adresse]) => adresse)
const emis = () => envois.filter(([quoi]) => quoi === 'synchro')

beforeEach(() => { preparerLeReleve(); viderLaBase(); vi.clearAllMocks(); ecran.locale = 'fr' })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('« Refusé » ne part qu’une fois confirmé', () => {
  it.each([
    ['Échap', () => { fireEvent.keyDown(document, { key: 'Escape' }) }],
    ['la croix', () => { fireEvent.click(fenetre().getByRole('button', { name: 'Fermer' })) }],
    ['un clic à côté', () => { const voile = document.querySelector('.dlg-wrap') as HTMLElement; fireEvent.mouseDown(voile); fireEvent.click(voile) }],
  ])('%s : la fenêtre se ferme, le devis n’est pas refusé, même avec un détail saisi', async (_, fermer) => {
    const { page } = ouvrirSur('DEV-2026-001', 'Refusé')
    saisir(/Détail/, 'trop cher')
    fermer()
    expect(boite()).toBeNull()
    await rienNePart()
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(ligneDe('DEV-2026-001').getByText('Envoyé')).toBeInTheDocument()
  })

  it.each([
    ['refus du serveur', () => repondre({ statut: 409, corps: { error: 'Transition refusée' } })],
    ['réseau coupé', () => repondre(async () => { throw new TypeError('coupé') })],
    ['réponse illisible', () => repondre(async () => new Response('<html>', { status: 502 }))],
  ])('%s : rien n’est affiché refusé, la saisie reste et repart', async (_, preparer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    preparer()
    const { page } = ouvrirSur('DEV-2026-001', 'Refusé')
    saisir(/Motif du refus/, 'Projet reporté')
    saisir(/Détail/, 'au printemps')
    valider(REFUSER)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(fenetre().getByLabelText(/Détail/)).toHaveValue('au printemps')
    await validerEncore(REFUSER)
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois.map(([, , , corps]) => (corps as Doc).reason)).toEqual(['Projet reporté — au printemps', 'Projet reporté — au printemps'])
    expect(parDocument(page.liste, ENVOYE)).toMatchObject({ status: 'refuse' })
  })

  it('pendant l’envoi : ni Échap ni la croix ne la ferment, un second clic n’envoie rien', async () => {
    const { reponse, lacher } = retenue()
    repondre(reponse)
    ouvrirSur('DEV-2026-001', 'Refusé')
    valider(REFUSER)
    await waitFor(() => expect(envois).toHaveLength(1))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(fenetre().getByRole('button', { name: 'Fermer' })).toBeDisabled()
    valider(REFUSER)
    fireEvent.submit(document.querySelector('form.dlg') as HTMLElement)
    await lacher()
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toHaveLength(1)
  })

  it('devis sorti de la liste avant la réponse : elle ne ferme pas la fenêtre ouverte entre-temps sur un autre', async () => {
    const { reponse, lacher } = retenue()
    repondre(reponse)
    const autre = { ...ENVOYE, id: 'autre', docNumber: 'DEV-AUTRE' }
    const { montrer } = ouvrirSur('DEV-2026-001', 'Refusé', { documents: [ENVOYE, autre] })
    valider(REFUSER)
    await waitFor(() => expect(envois).toHaveLength(1))
    act(() => montrer([autre]))
    expect(boite()).toBeNull()
    cliquer('DEV-AUTRE', 'Refusé')
    saisir(/Détail/, 'pour le second')
    await lacher()
    await attendre()
    expect(fenetre().getByLabelText(/Détail/)).toHaveValue('pour le second')
  })
})

describe('double clic et touche tenue', () => {
  it('second clic d’un double clic : aucun bouton ne rejoue', () => {
    ouvrir()
    for (const titre of ['Ouvrir', 'E-mail', 'Dupliquer', 'Annuler', 'Facturer', 'Refusé']) fireEvent.click(ligneDe('DEV-2026-001').getByTitle(titre), { detail: 2 })
    expect(envois).toEqual([])
    expect(boite()).toBeNull()
    expect(fireEvent.keyDown(ligneDe('DEV-2026-001').getByTitle('E-mail'), { key: 'Enter', repeat: true })).toBe(false)
  })

  it('« Accepté » pendant qu’un premier envoi attend : rien de plus', async () => {
    const { reponse, lacher } = retenue()
    repondre(reponse)
    ouvrir()
    cliquer('DEV-2026-001', 'Accepté')
    await waitFor(() => expect(envois).toHaveLength(1))
    cliquer('DEV-2026-001', 'Accepté')
    await attendre()
    expect(envois).toHaveLength(1)
    await lacher()
  })

  it('« Accepté » refusé par le serveur : dit, rien ne change, le bouton resert', async () => {
    reponses['/api/devis-status'] = { statut: 409, corps: { error: 'Transition refusée' } }
    const { page } = ouvrir()
    cliquer('DEV-2026-001', 'Accepté')
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith('Transition refusée'))
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    await attendre()
    cliquer('DEV-2026-001', 'Accepté')
    await waitFor(() => expect(envois).toHaveLength(2))
  })
})

describe('deux devis au même numéro', () => {
  const double = { ...ACCEPTE, docNumber: ENVOYE.docNumber, clientName: 'Client jumeau' }

  it('accepter, refuser et annuler : bloqués et dits, aucune fenêtre, rien ne part', async () => {
    ouvrir({ documents: [ENVOYE, double] })
    const ligne = () => ligneDe('Réfection du hall')
    fireEvent.click(ligne().getByTitle('Accepté'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    fireEvent.click(ligne().getByTitle('Refusé'))
    expect(toast.error).toHaveBeenCalledTimes(2)
    fireEvent.click(ligne().getByTitle('Annuler'))
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining("l'annulation est bloquée"))
    expect(boite()).toBeNull()
    await rienNePart()
  })

  it('cocher l’un ne coche pas l’autre', () => {
    ouvrir({ documents: [ENVOYE, double] })
    fireEvent.click(ligneDe('Client jumeau').getByRole('checkbox'))
    expect(ligneDe('Réfection du hall').getByRole('checkbox')).not.toBeChecked()
  })
})

describe('facturer : ce qui empêche d’émettre', () => {
  const totaleEmise: Doc = { ...ENVOYE, id: 'f1', docType: 'facture', docNumber: 'FACT-9', sourceDevisNumber: 'DEV-2026-001', sourceDevisId: ENVOYE.id }

  it('déjà facturé : la raison à la place du montant, et rien ne part', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [ENVOYE, totaleEmise] })
    expect(boite()).not.toHaveTextContent('Émise directement')
    expect(fenetre().getAllByText(/FACT-9/)).toHaveLength(1)
    valider(EMETTRE)
    expect(await fenetre().findByRole('alert')).toHaveTextContent(/FACT-9/)
    await rienNePart()
  })

  it('acompte qui ferait double emploi : dit dans la fenêtre, pas dans un message derrière elle', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [ENVOYE, totaleEmise] })
    fireEvent.click(fenetre().getByRole('radio', { name: /À la livraison/ }))
    valider(EMETTRE)
    expect(await fenetre().findByRole('alert')).toHaveTextContent('un acompte ferait double emploi')
    expect(toast.error).not.toHaveBeenCalled()
    await rienNePart()
  })

  it('numéro refusé par le serveur : rien d’émis, la fenêtre reste, et l’essai suivant émet une seule facture', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    reponses['/api/doc-number'] = { statut: 500, corps: { error: 'panne' } }
    const { page } = ouvrirSur('DEV-2026-001', 'Facturer')
    fireEvent.click(fenetre().getByRole('radio', { name: /À la livraison/ }))
    valider(EMETTRE)
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(fenetre().getByRole('radio', { name: /À la livraison/ })).toBeChecked()
    delete reponses['/api/doc-number']
    await validerEncore(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis()).toHaveLength(1)
  })

  it('régime de taxe refusé, écran portugais : la raison en portugais, une phrase à la suite de l’autre', async () => {
    ecran.locale = 'pt'
    ouvrirSur('DEV-2026-001', 'Faturar', { fiche: PORTUGAISE, ...seule({ ...ENVOYE, regimeTva: 'autoliquidation_btp', clientType: 'particulier', clientSiret: '', tvaNumber: '' }) })
    valider('Emitir a fatura')
    expect(propre((await fenetre().findByRole('alert')).textContent)).toBe([
      'A autoliquidação do IVA na construção só se aplica entre profissionais sujeitos a IVA.', 'O NIF (ou SIREN) do cliente é obrigatório para a autoliquidação do IVA na construção.',
      'O número de IVA intracomunitário da empresa é obrigatório para a autoliquidação do IVA na construção.',
    ].join(' '))
    await rienNePart()
  })

  it('échéancier abîmé : la fenêtre s’ouvre, les étapes lisibles restent', () => {
    ouvrirSur('DEV-2026-001', 'Facturer', seule({
      ...ENVOYE, acomptes: [null, { ordre: 1, pourcentage: 40, declencheur: { fr: 'x' }, label: 12 }, { ordre: 1, pourcentage: '60', declencheur: 'À la livraison' }],
    }))
    expect(fenetre().getByRole('radio', { name: /^40\s%Acompte 1/ })).toBeInTheDocument()
    expect(fenetre().getByRole('radio', { name: /^60\s%À la livraison/ })).toBeInTheDocument()
  })

  it('échéance sans rang, ou au rang écrit en texte : sa place le donne, jamais « n° undefined » sur la facture', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer', seule({
      ...ENVOYE, acomptes: [{ ordre: '2', pourcentage: 60, declencheur: 'À la livraison' }, { pourcentage: 30, declencheur: 'À mi-chantier' }, { ordre: 1, pourcentage: 10, declencheur: 'À la signature' }],
    }))
    const parts = fenetre().getAllByRole('radio').map((choix) => propre(choix.closest('label')?.textContent ?? '')).slice(2)
    expect(parts.map((part) => part?.slice(0, 4))).toEqual(['10 %', '60 %', '30 %', 'Autr'])
    fireEvent.click(fenetre().getByRole('radio', { name: /À mi-chantier/ }))
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis()[0][2]).toMatchObject({ acompteOrdre: 2, acompteTotal: 3, docTitle: expect.stringContaining('n° 2 sur 3') })
  })

  it('autre pourcentage : rang, total et échéance contrôlés avant l’envoi', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer')
    saisir('Pourcentage', '20')
    saisir(/N° de l'acompte/, '3')
    valider(EMETTRE)
    expect(fenetre().getByRole('alert')).toHaveTextContent("Vérifiez le n° de l'acompte et le total.")
    saisir(/Sur \(total\)/, '3')
    saisir(/^Échéance/, '#autre')
    await validerEncore(EMETTRE)
    expect(fenetre().getByRole('alert')).toHaveTextContent("Indiquez l'échéance de l'acompte.")
    saisir(/Échéance à préciser/, ' Au premier étage ')
    await rienNePart()
    await validerEncore(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis()[0][2]).toMatchObject({ acompteOrdre: 3, acompteTotal: 3, acomptePourcentage: 20, notes: expect.stringContaining('Échéance : Au premier étage.') })
  })

  it('société portugaise : la facture d’acompte est écrite en portugais, même depuis un écran français', async () => {
    ouvrirSur('DEV-2026-001', 'Facturer', { fiche: PORTUGAISE })
    expect(fenetre().getByRole('radio', { name: /À la livraison/ })).toBeInTheDocument()
    fireEvent.click(fenetre().getByRole('radio', { name: /À la livraison/ }))
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis()[0][2]).toMatchObject({ notes: expect.stringMatching(/^Adiantamento de 60 % .*Vencimento: No final dos trabalhos\.$/) })
  })
})

describe('le navigateur n’enregistre pas', () => {
  const plein = () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
  }

  it.each(['fr', 'pt'] as const)('e-mail, %s : le message s’ouvre, l’envoi non noté est dit', (locale) => {
    ecran.locale = locale
    const { page } = ouvrir()
    plein()
    cliquer('DEV-2026-001', 'E-mail')
    expect(envois.map(([quoi]) => quoi)).toEqual(['messagerie'])
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(NON_ENREGISTRE[locale])
    expect(page.liste).toEqual(DEVIS)
  })

  it('suppression d’un brouillon : la fenêtre reste et le dit, rien ne part vers la base', async () => {
    const { page } = ouvrirSur('Muret', 'Supprimer le brouillon')
    plein()
    valider('Supprimer')
    expect(await fenetre().findByRole('alert')).toHaveTextContent(NON_ENREGISTRE.fr)
    await rienNePart()
    expect(page.liste).toEqual(DEVIS)
  })

  it('accepté, puis annulé : écrits en base, montrés comme faits même sans copie dans ce navigateur', async () => {
    const { page } = ouvrir({ suivre: true })
    plein()
    cliquer('DEV-2026-001', 'Accepté')
    await waitFor(() => expect(parDocument(page.liste, ENVOYE)).toMatchObject({ status: 'accepte' }))
    cliquer('DEV-2026-001', 'Annuler')
    saisir(/Motif/, 'Erreur de client')
    valider('Annuler')
    await waitFor(() => expect(boite()).toBeNull())
    expect(parDocument(page.liste, ENVOYE)).toMatchObject({ status: 'annule' })
    expect(adresses()).toEqual(['/api/devis-status', '/api/document-cancel'])
  })

  it('facturer sans place pour l’enregistrer : aucun numéro tiré, la fenêtre reste', async () => {
    const { page } = ouvrirSur('DEV-2026-001', 'Facturer')
    plein()
    valider(EMETTRE)
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(adresses()).not.toContain('/api/doc-number')
    expect(boite()).toBeInTheDocument()
    expect(page.liste).toEqual(DEVIS)
  })
})

describe('motifs de refus', () => {
  const RIEN = 'Refusés 1'

  it.each(['42703', '42501'])('la base répond %s : ni motif, ni légende, ni message', async (code) => {
    base.erreur = { code }
    const { container } = ouvrir()
    await waitFor(() => expect(base.lectures).toHaveLength(1))
    await attendre()
    expect(indicateurs(container)[3]).toBe(RIEN)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('compte invité, ou aucun refus : rien n’est demandé', async () => {
    const { container } = ouvrir({ fiche: INVITE })
    await attendre()
    expect(indicateurs(container)[3]).toBe(RIEN)
    cleanup()
    ouvrir({ documents: [ENVOYE, ACCEPTE] })
    await attendre()
    expect(base.lectures).toEqual([])
  })

  it('plus de cent refus : lus par paquets, tous montrés', async () => {
    const refus = Array.from({ length: 130 }, (_, i) => ({ ...REFUSE, id: `r${i}`, docNumber: `DEV-${i}` }))
    base.lignes = refus.map(({ docNumber }) => ({ numero: docNumber, client_response_reason: 'Autre' }))
    const { container } = ouvrir({ documents: refus })
    await waitFor(() => expect(indicateurs(container)[3]).toBe('Refusés 130 1er motif : Autre'))
    expect(base.lectures.map(([, , numeros]) => (numeros as string[]).length)).toEqual([100, 30])
  })
})

describe('devis abîmés et lectures manquantes', () => {
  it('lignes d’un ancien navigateur : la liste s’affiche quand même', () => {
    const abimes = [
      null, 'texte', { ...ENVOYE, id: 'a', docNumber: 'DEV-A', docTitle: { ancien: 'format' }, clientName: 42, lines: 'aucune', materialLines: null, docDate: 'demain', sentAt: 'hier', acomptes: 'non' },
      { ...ENVOYE, id: 'b', docNumber: 'DEV-B', lines: [null, { description: 'Pose', qty: 1, priceHT: 10, totalHT: 10 }], materialLines: [], docTitle: '', status: null, clientEmail: { ancien: 'format' } },
    ]
    const { container } = ouvrir({ documents: abimes })
    expect(lignesDuTableau()).toHaveLength(2)
    expect(ligneDe('DEV-A').getByText('42')).toBeInTheDocument()
    expect(ligneDe('DEV-B').getByText('Pose')).toBeInTheDocument()
    expect(indicateurs(container)[0]).toMatch(/^En attente de réponse /)
    cliquer('DEV-A', 'Facturer')
    expect(boite()).toBeInTheDocument()
  })

  it('fermé à ce compte, ou pas lu : dit, jamais « Aucun devis »', () => {
    ouvrir({ plus: { droits: ferme({ ecrans: ['devis'], modules: ['devis'] }) } })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('Aucun devis trouvé')).toBeNull()
    cleanup()
    const { container } = ouvrir({ documents: [], fiche: INVITE, plus: { lectureDocuments: 'en échec' } })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('Aucun devis trouvé')).toBeNull()
    expect(indicateurs(container)[0]).not.toMatch(/ 0 /)
  })

  it('base muette, copie de ce navigateur sans aucun devis : des factures ne prouvent pas qu’il n’y en a pas', () => {
    const { container } = ouvrir({ documents: [{ ...ENVOYE, docType: 'facture', docNumber: 'FACT-2026-001' }], plus: { lectureDocuments: 'en échec' } })
    expect(screen.queryByText('Aucun devis trouvé')).toBeNull()
    expect(indicateurs(container)[0]).not.toMatch(/ 0 /)
  })

  it('base muette, copie de ce navigateur : les devis restent à l’écran', () => {
    ouvrir({ documents: [ENVOYE], plus: { lectureDocuments: 'en échec' } })
    expect(lignesDuTableau()).toHaveLength(1)
  })

  it('devis retiré de la liste pendant que sa fenêtre est ouverte : elle disparaît', () => {
    const { montrer } = ouvrirSur('DEV-2026-001', 'Facturer')
    act(() => montrer([SANS_NUMERO]))
    expect(boite()).toBeNull()
  })
})
