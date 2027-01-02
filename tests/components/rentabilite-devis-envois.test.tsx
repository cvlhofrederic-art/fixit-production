/**
 * Fenêtre « Rentabilité du devis » du formulaire actuel (société et artisan) : ce qu'elle lit, ce qu'elle envoie et ce
 * qu'elle dit. Écrit avant que sa logique passe dans hooks/dashboard/useAnalyseRentabilite.ts : elle doit envoyer les mêmes
 * corps et montrer les mêmes textes. Le portugais est dans rentabilite-devis-portugais.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/supabase', async () => (await import('../helpers/analyse-rentabilite')).supabaseAvecSession())

import { toast } from 'sonner'
import RentabiliteDevisModal from '@/components/dashboard/btp/RentabiliteDevisModal'
import { ANALYSE, LIGNE, preparerLAnalyse, RESULTAT, serveur, session } from '../helpers/analyse-rentabilite'
import { propre } from '../helpers/ecran-final'

beforeEach(() => {
  preparerLAnalyse()
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const laisser = () => act(async () => { await new Promise((suite) => { setTimeout(suite, 5) }) })
async function ouvrir(props: Partial<Parameters<typeof RentabiliteDevisModal>[0]> = {}) {
  const fermer = vi.fn()
  const vue = render(<RentabiliteDevisModal items={[LIGNE] as never} totalHT={400} totalTTC={480} onClose={fermer} {...props} />)
  await laisser()
  return { ...vue, fermer }
}
const analyser = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Analyser' }))
  await laisser()
}
const nombres = () => screen.getAllByRole('spinbutton') as HTMLInputElement[]
const regler = (valeurs: Record<number, string>) => {
  for (const [rang, value] of Object.entries(valeurs)) fireEvent.change(nombres()[Number(rang)], { target: { value } })
}
const detecte = (container: HTMLElement) => [...container.querySelectorAll('.rdv-detected li')].map((ligne) => propre(ligne.textContent))
const erreurs = () => vi.mocked(toast.error).mock.calls.map(([message]) => message)
const COMMUN = { items: [{ description: 'Pose de carrelage', qty: 10, unit: 'm2', priceHT: 40, totalHT: 400 }], joursChantier: 5, heuresParJour: 8 }

describe('ce que la fenêtre lit', () => {
  it('trois listes, avec la session ; les personnes parties sont écartées', async () => {
    const { container } = await ouvrir()
    expect(serveur.lectures).toEqual(['/api/btp?table=settings', '/api/btp?table=membres', '/api/btp?table=charges_fixes'])
    expect(serveur.entetes).toEqual(Array.from({ length: 3 }, () => ['GET', { Authorization: 'Bearer jeton' }]))
    expect(detecte(container)).toEqual([
      'Statut juridique : sarl → charges patronales 42%', 'Coût horaire moyen équipe : 18€/h', 'Charges fixes mensuelles : 600 €',
    ])
    expect([...container.querySelectorAll('.rdv-emp-item')].map((e) => propre(e.textContent))).toEqual(['Ana ExempleOuvrier · 20€/h', 'Rui ModeloOuvrier · 15.5€/h'])
    expect(screen.getByText(/sélectionné\(s\) sur/)).toHaveTextContent('2 sélectionné(s) sur 2')
    expect(nombres().map(({ placeholder }) => placeholder)).toEqual(['', '', 'auto: 18', 'auto: 42', 'auto: 600'])
  })

  it('sans équipe : le coût des réglages, sinon 25 €/h ; sans taux saisi, celui du statut', async () => {
    serveur.reponses.membres.corps = { membres: [] }
    serveur.reponses.settings.corps = { settings: { company_type: 'micro-entreprise', cout_horaire_moyen: 31 } }
    const { container, unmount } = await ouvrir()
    expect(detecte(container).slice(0, 2)).toEqual(['Statut juridique : micro-entreprise → charges patronales 22%', 'Coût horaire moyen équipe : 31€/h'])
    expect(container.querySelector('.rdv-empty-employees')).toHaveTextContent('Aucun membre actif dans ton équipe.')
    await analyser()
    unmount()
    serveur.reponses.settings.corps = { settings: null }
    expect(detecte((await ouvrir()).container).slice(0, 2)).toEqual(['Statut juridique : Non défini → charges patronales 45%', 'Coût horaire moyen équipe : 25€/h'])
    expect(serveur.analyses).toEqual([{ ...COMMUN, nbPersonnes: 1, coutHoraireOverride: 31, chargesPatronalesPctOverride: 22, chargesFixesMensuellesOverride: 600 }])
  })

  it('une liste refusée compte comme vide, sans message', async () => {
    for (const table of ['settings', 'membres', 'charges_fixes']) serveur.reponses[table] = { statut: 500, corps: { error: 'panne' } }
    const { container } = await ouvrir()
    expect(detecte(container)).toEqual([
      'Statut juridique : Non défini → charges patronales 45%', 'Coût horaire moyen équipe : 25€/h', 'Charges fixes mensuelles : 0 € (aucune charge enregistrée)',
    ])
    expect(erreurs()).toEqual([])
  })

  it('réseau coupé ou session expirée : le message d’avant, et la fenêtre reste utilisable', async () => {
    serveur.reponses.membres = { statut: 0, corps: null }
    const { container, unmount } = await ouvrir()
    expect(erreurs()).toEqual(['Erreur de chargement des données — utilise les overrides manuels'])
    expect(detecte(container)[2]).toBe('Charges fixes mensuelles : 0 € (aucune charge enregistrée)')
    unmount()
    session.jeton = null
    await ouvrir()
    expect(erreurs()[1]).toBe('Session expirée — reconnecte-toi pour analyser le devis')
    await analyser()
    expect(erreurs()[2]).toBe('Session expirée — reconnecte-toi')
    expect(serveur.analyses).toEqual([])
  })
})

describe('ce que la fenêtre envoie', () => {
  it('par défaut : toute l’équipe, sa moyenne, les taux et les charges lus', async () => {
    await ouvrir({ corpsMetier: 'carrelage' })
    await analyser()
    expect(serveur.analyses).toEqual([{
      ...COMMUN, nbPersonnes: 2, corpsMetier: 'carrelage', coutHoraireOverride: 17.75, chargesPatronalesPctOverride: 42, chargesFixesMensuellesOverride: 600,
    }])
    expect(Object.keys(serveur.analyses[0] as object)).toEqual([
      'items', 'nbPersonnes', 'joursChantier', 'heuresParJour', 'corpsMetier', 'coutHoraireOverride', 'chargesPatronalesPctOverride', 'chargesFixesMensuellesOverride',
    ])
    expect(serveur.entetes.at(-1)).toEqual(['POST', { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' }])
  })

  it('une personne décochée, des jours, des heures et des valeurs saisies', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
    regler({ 0: '2.5', 1: '7' })
    await analyser()
    regler({ 0: '0', 1: '30', 2: '21.456', 3: '0', 4: '0' })
    await analyser()
    // Un coût nul n'est pas envoyé : le serveur prend alors sa propre moyenne.
    regler({ 0: '', 1: '', 2: '0' })
    await analyser()
    const { items } = COMMUN
    expect(serveur.analyses).toEqual([
      { items, nbPersonnes: 1, joursChantier: 2.5, heuresParJour: 7, coutHoraireOverride: 15.5, chargesPatronalesPctOverride: 42, chargesFixesMensuellesOverride: 600 },
      { items, nbPersonnes: 1, joursChantier: 1, heuresParJour: 14, coutHoraireOverride: 21.46, chargesPatronalesPctOverride: 0, chargesFixesMensuellesOverride: 0 },
      { items, nbPersonnes: 1, joursChantier: 1, heuresParJour: 8, chargesPatronalesPctOverride: 0, chargesFixesMensuellesOverride: 0 },
    ])
  })

  it('personne de coché, ou aucune ligne : rien ne part', async () => {
    const { unmount } = await ouvrir()
    for (const nom of [/Ana/, /Rui/]) fireEvent.click(screen.getByRole('checkbox', { name: nom }))
    await analyser()
    unmount()
    await ouvrir({ items: [] })
    await analyser()
    expect(erreurs()).toEqual(['Sélectionne au moins une personne sur le chantier', 'Ajoute au moins une ligne au devis'])
    expect(serveur.analyses).toEqual([])
  })
})

describe('ce que la fenêtre montre', () => {
  it('le résultat du serveur, qui reste quand un choix change, et la croix qui ferme', async () => {
    const { container, fermer } = await ouvrir()
    await analyser()
    expect(container.querySelector('.rdv-niveau')).toHaveTextContent('✅Correct✅ Marge correcte : 24.4%.')
    expect([...container.querySelectorAll('.rdv-card')].map((e) => propre(e.textContent))).toEqual([
      "Chiffre d'affaires HT1 600 €Total TTC : 480 €", "Coût main d'œuvre1 160 €40h × 20€/h + 45% charges", 'Charges fixes prorata50 €5j × 300 €/mois', 'Bénéfice net390 €Marge 24.4%',
    ])
    expect([...container.querySelectorAll('.rdv-table tbody tr')].map((e) => propre(e.textContent))).toEqual([
      'Pose de carrelage≈ Pose carrelage sol40 €/m250 €/m2-20.0%Trop bas', 'Peinture≈ Peinture mur40 €/m239 €/m2+3.9%OK', 'Dépose≈ Dépose sol40 €/m225 €/m2+60.0%Trop haut', 'Divers40 €/m2——Non analysé',
    ])
    fireEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
    expect(container.querySelector('.rdv-table')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '×' }))
    expect(fermer).toHaveBeenCalledTimes(1)
  })

  it('un refus se dit avec sa raison, et garde le résultat d’avant ; le bouton attend la réponse', async () => {
    const { container } = await ouvrir()
    let repondre = () => {}
    serveur.attente = new Promise((suite) => { repondre = suite })
    fireEvent.click(screen.getByRole('button', { name: 'Analyser' }))
    await laisser()
    expect(screen.getByRole('button', { name: 'Analyse...' })).toBeDisabled()
    repondre()
    await laisser()
    serveur.reponses[ANALYSE] = { statut: 429, corps: { error: 'Trop de requêtes' } }
    await analyser()
    serveur.reponses[ANALYSE] = { statut: 500, corps: 'panne' }
    await analyser()
    expect(erreurs()).toEqual(['Analyse échouée : Trop de requêtes', 'Analyse échouée : HTTP 500'])
    expect(container.querySelectorAll('.rdv-table tbody tr')).toHaveLength(RESULTAT.lignesAnalysees.length)
  })
})
