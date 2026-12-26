// tests/components/contrats-creation-et-pdf.test.tsx
//
// Écran « Contratos » actuel (ContratsSection, components/dashboard/GestionnaireSections.tsx) : ce que son autre essai
// (btp-contrats-filtre-sous-traitance) ne vérifie pas. Écrits le 24/12/2026 sur l'ancien code, avant de sortir sa
// logique dans hooks/dashboard/useContrats.ts, pour prouver que rien ne change : contenu exact enregistré, formulaire
// remis à zéro, stockage illisible, abîmé ou plein, données et nom du PDF, PDF en cours, PDF en échec.
// Les cas « comme aujourd'hui » figent un comportement connu, pas un souhait.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const enregistrerLePdf = vi.hoisted(() => vi.fn())
vi.mock('@/lib/pdf/contrat-generator', () => ({ generateContratPdf: vi.fn(async () => ({ save: enregistrerLePdf })) }))

import { LanguageProvider } from '@/lib/i18n/context'
import { generateContratPdf } from '@/lib/pdf/contrat-generator'
import { ContratsSection } from '@/components/dashboard/GestionnaireSections'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

const CLE = 'fixit_contrats_fiche-essai'
const FICHE = { id: 'fiche-essai' }
const MAINTENANT = new Date('2026-12-24T09:30:15.123Z')
const ANCIEN = {
  id: 'c-000001', titre: 'Entretien chaudière', client: 'Cliente A', type: 'Maintenance',
  dateDebut: '2026-11-01', dateFin: '2027-10-31', montant: '1200', periodicite: 'Annuel', statut: 'Actif',
  description: 'Deux visites', createdAt: '2026-11-01T08:00:00.000Z',
}
const LANGUES = {
  fr: {
    ouvrir: '+ Nouveau contrat', creer: 'Créer le contrat', annuler: 'Annuler', actif: 'Actif',
    types: ['Maintenance', 'Prestation', 'Sous-traitance', 'Location', 'Assurance', 'Autre'],
    periodicites: ['Mensuel', 'Trimestriel', 'Annuel', 'Unique'],
  },
  pt: {
    ouvrir: '+ Novo contrato', creer: 'Criar o contrato', annuler: 'Cancelar', actif: 'Ativo',
    types: ['Manutenção', 'Prestação', 'Subempreitada', 'Arrendamento', 'Seguro', 'Outro'],
    periodicites: ['Mensal', 'Trimestral', 'Anual', 'Único'],
  },
}
type Langue = keyof typeof LANGUES

const ranger = (...contrats: unknown[]) => localStorage.setItem(CLE, JSON.stringify(contrats))
const ranges = () => JSON.parse(localStorage.getItem(CLE) ?? 'null')
const monter = (langue: Langue = 'fr', fiche: Record<string, unknown> = FICHE) =>
  render(<LanguageProvider initialLocale={langue}><ContratsSection artisan={fiche as never} /></LanguageProvider>)
const cliquer = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }))
/** Texte de chaque case de chaque ligne du tableau. */
const lignes = () => [...document.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent))

/** Les huit champs du formulaire : titre, client, type, montant, périodicité, début, fin, description. */
const champs = () => [...screen.getByRole('dialog').querySelectorAll<HTMLInputElement>('.dn-champ')]
const saisie = () => champs().map(champ => champ.value)
const remplir = (...valeurs: string[]) =>
  valeurs.forEach((value, i) => fireEvent.change(champs()[i], { target: { value } }))
const choix = (rang: number) => [...champs()[rang].querySelectorAll('option')].map(option => option.value)

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT })
  vi.mocked(generateContratPdf).mockClear()
  enregistrerLePdf.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Contratos : création', () => {
  it.each(['fr', 'pt'] as const)('%s : le contrat est enregistré en tête, puis le formulaire est vide', (langue) => {
    const { ouvrir, creer, actif, types, periodicites } = LANGUES[langue]
    const vide = ['', '', types[0], '', periodicites[2], '', '', '']
    ranger(ANCIEN)
    monter(langue)
    cliquer(ouvrir)
    expect(saisie()).toEqual(vide)
    expect([choix(2), choix(4)]).toEqual([types, periodicites])

    remplir('Lot piscine', 'Cliente B', types[1], '1500.5', periodicites[0], '2026-12-01', '2027-11-30', 'Une visite par mois')
    cliquer(creer)
    // Texte exact, donc aussi l'ordre des champs : la copie du serveur compare ce texte.
    expect(localStorage.getItem(CLE)).toBe(JSON.stringify([{
      id: String(MAINTENANT.getTime()), titre: 'Lot piscine', client: 'Cliente B', type: types[1],
      dateDebut: '2026-12-01', dateFin: '2027-11-30', montant: '1500.5', periodicite: periodicites[0], statut: actif,
      description: 'Une visite par mois', createdAt: MAINTENANT.toISOString(),
    }, ANCIEN]))
    expect(lignes().map(cases => cases[2])).toEqual(['Lot piscine', 'Entretien chaudière'])
    expect(screen.queryByRole('dialog')).toBeNull()

    cliquer(ouvrir)
    expect(saisie()).toEqual(vide)
  })

  it('ni titre ni client : rien n’est enregistré, la fenêtre et la saisie restent ; le client seul suffit', () => {
    monter()
    cliquer('+ Nouveau contrat')
    remplir('  ', ' ')
    cliquer('Créer le contrat')
    expect(localStorage.getItem(CLE)).toBeNull()
    expect(saisie().slice(0, 2)).toEqual(['  ', ' '])

    remplir('', 'Cliente B')
    cliquer('Créer le contrat')
    expect(ranges()).toMatchObject([{ titre: '', client: 'Cliente B' }])
    const reference = `CTR-${String(MAINTENANT.getTime()).slice(-6)}`
    expect(lignes()).toEqual([[reference, 'Maintenance', 'Cliente B', '—', '—', 'Actif', '📄 PDF']])
  })

  it.each([
    ['Annuler', () => cliquer('Annuler')],
    ['Échap', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
  ])('%s ferme la fenêtre sans rien enregistrer ; la saisie est gardée, comme aujourd’hui', (_geste, fermer) => {
    monter()
    cliquer('+ Nouveau contrat')
    remplir('Lot piscine')
    fermer()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(CLE)).toBeNull()
    cliquer('+ Nouveau contrat')
    expect(saisie()[0]).toBe('Lot piscine')
  })
})

describe('Contratos : stockage du navigateur', () => {
  const creerUnContrat = (titre: string) => {
    cliquer('+ Nouveau contrat')
    remplir(titre)
    cliquer('Créer le contrat')
  }
  const titres = () => (ranges() as Array<{ titre: string }>).map(contrat => contrat.titre)

  it('liste illisible : l’écran s’ouvre vide, la création suivante la remplace', () => {
    localStorage.setItem(CLE, '{')
    monter()
    expect(document.body.textContent).toContain('Aucun contrat')
    creerUnContrat('Lot piscine')
    expect(titres()).toEqual(['Lot piscine'])
  })

  it('type enregistré qui n’est pas du texte : l’écran s’ouvre et le montre, comme aujourd’hui', () => {
    ranger({ ...ANCIEN, type: 7 })
    monter()
    expect(lignes().map(cases => cases.slice(1, 3))).toEqual([['7', 'Entretien chaudière']])
  })

  it('liste lue à l’ouverture seulement : un contrat ajouté ailleurs entre-temps est écrasé, comme aujourd’hui', () => {
    ranger(ANCIEN)
    monter()
    ranger({ ...ANCIEN, id: 'c-000002', titre: 'Créé dans un autre onglet' }, ANCIEN)
    creerUnContrat('Lot piscine')
    expect(titres()).toEqual(['Lot piscine', 'Entretien chaudière'])
  })

  it('stockage plein : l’erreur remonte, la fenêtre reste, le contrat non enregistré s’affiche, comme aujourd’hui', () => {
    const erreurs: unknown[] = []
    const relever = (e: ErrorEvent) => { e.preventDefault(); erreurs.push((e.error as Error).name) }
    window.addEventListener('error', relever)
    monter()
    remplirLeStockage()
    creerUnContrat('Lot piscine')
    window.removeEventListener('error', relever)

    expect(erreurs).toEqual(['QuotaExceededError'])
    expect(localStorage.getItem(CLE)).toBeNull()
    expect(saisie()[0]).toBe('Lot piscine')
    expect(lignes().map(cases => cases[2])).toEqual(['Lot piscine'])
  })
})

describe('Contratos : PDF', () => {
  const SOCIETE = {
    id: 'fiche-essai', company_name: 'Société Essai', nom: 'Nom', full_name: 'Nom complet', siret: '00000000000000',
    logo_url: 'https://exemple.test/logo.png', company_address: '1 rue de l’Essai', address: 'autre adresse',
    phone: '0000000000', email: 'societe@exemple.test', insurance_name: 'Assureur Essai', insurance_number: 'POLICE-1',
  }
  const PERSONNE = { telephone: null, email: null, siret: null, adresse: null }
  const VIDE = {
    id: 'c-000009', titre: '', client: '', type: '', dateDebut: '', dateFin: '', montant: '', periodicite: '',
    statut: '', description: '', createdAt: '',
  }
  const boutons = () => [...document.querySelectorAll<HTMLButtonElement>('tbody button')]
  const etats = () => boutons().map(bouton => [bouton.textContent, bouton.disabled])

  it.each([
    ['fiche et contrat complets', SOCIETE, ANCIEN, {
      artisan: {
        logo_url: 'https://exemple.test/logo.png', nom: 'Société Essai', siret: '00000000000000',
        adresse: '1 rue de l’Essai', telephone: '0000000000', email: 'societe@exemple.test',
        insurance_name: 'Assureur Essai', insurance_number: 'POLICE-1',
      },
      client: { ...PERSONNE, nom: 'Cliente A' },
      contrat: {
        numero: 'CTR-000001', titre: 'Entretien chaudière', type: 'Maintenance', date_debut: '2026-11-01',
        date_fin: '2027-10-31', montant: '1200', periodicite: 'Annuel', statut: 'Actif', description: 'Deux visites',
        date_emission: new Date('2026-11-01T08:00:00.000Z'),
      },
    }],
    ['fiche et contrat vides : valeurs de repli', FICHE, VIDE, {
      artisan: { ...PERSONNE, logo_url: null, nom: '—', insurance_name: null, insurance_number: null },
      client: { ...PERSONNE, nom: '—' },
      contrat: {
        numero: 'CTR-000009', titre: 'Contrat de prestation', type: 'Prestation', date_debut: '', date_fin: '',
        montant: '', periodicite: '', statut: 'Actif', description: '', date_emission: MAINTENANT,
      },
    }],
  ])('%s', async (_cas, fiche, contrat, attendu) => {
    ranger(contrat)
    monter('fr', fiche)
    fireEvent.click(boutons()[0])
    await waitFor(() => expect(enregistrerLePdf).toHaveBeenCalledWith(`contrat-${contrat.id.slice(-6)}.pdf`))
    expect(vi.mocked(generateContratPdf).mock.calls).toEqual([[attendu]])
  })

  it('autres replis : autre nom et autre adresse de la fiche, titre à la place du client, type dans le titre', async () => {
    ranger({ ...ANCIEN, client: '' }, { ...ANCIEN, id: 'c-000002', titre: '' })
    monter('fr', { ...SOCIETE, company_name: '', nom: '', company_address: '' })
    for (const bouton of boutons()) {
      fireEvent.click(bouton)
      await waitFor(() => expect(bouton).toBeEnabled())
    }
    const entrees = vi.mocked(generateContratPdf).mock.calls.map(([entree]) => entree)
    expect(entrees.map(({ artisan, client, contrat }) => [artisan.nom, artisan.adresse, client.nom, contrat.titre])).toEqual([
      ['Nom complet', 'autre adresse', 'Entretien chaudière', 'Entretien chaudière'],
      ['Nom complet', 'autre adresse', 'Cliente A', 'Contrat de Maintenance'],
    ])
  })

  it('pendant la création, seul le bouton de ce contrat est grisé', async () => {
    ranger(ANCIEN, { ...ANCIEN, id: 'c-000002' })
    monter()
    let finir = () => {}
    vi.mocked(generateContratPdf).mockReturnValueOnce(new Promise(resolve => {
      finir = () => resolve({ save: enregistrerLePdf } as never)
    }))
    fireEvent.click(boutons()[1])
    await waitFor(() => expect(generateContratPdf).toHaveBeenCalledTimes(1))
    expect(etats()).toEqual([['📄 PDF', false], ['…', true]])
    await act(async () => finir())
    expect(etats()).toEqual([['📄 PDF', false], ['📄 PDF', false]])
  })

  it.each([
    ['fr', new Error('police absente'), 'Erreur génération PDF : police absente'],
    ['pt', 'police absente', 'Erro ao gerar PDF : police absente'],
  ] as const)('%s : PDF en échec, noté dans la console puis annoncé, et le bouton revient', async (langue, raison, message) => {
    ranger(ANCIEN)
    monter(langue)
    const suite: unknown[] = []
    vi.spyOn(console, 'error').mockImplementation((...args) => { suite.push(args) })
    // Le bouton est encore grisé pendant l'annonce.
    vi.spyOn(window, 'alert').mockImplementation(texte => { suite.push([texte, ...etats()]) })
    vi.mocked(generateContratPdf).mockRejectedValueOnce(raison)
    fireEvent.click(boutons()[0])
    await waitFor(() => expect(etats()).toEqual([['📄 PDF', false]]))
    expect(suite).toEqual([['Contrat PDF error:', raison], [message, ['…', true]]])
    expect(enregistrerLePdf).not.toHaveBeenCalled()
  })
})
