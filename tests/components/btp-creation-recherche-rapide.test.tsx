/**
 * Actions « Nova obra », « Nova equipa » et « Registar horas » de la recherche rapide (nouveau design, 06/12/2026) :
 * l'écran de la société BTP ouvre lui-même son formulaire quand il est prêt, puis prévient le tableau de bord que la
 * demande est servie (ou sans objet).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/supabase', () => {
  // Requête Supabase factice : toute chaîne d'appels (from().select().eq()…) se résout en liste vide.
  const requete: unknown = new Proxy(function requeteFactice() {}, {
    get: (_cible, cle) => (cle === 'then' ? (ok: (v: unknown) => void) => ok({ data: [], error: null }) : () => requete),
    apply: () => requete,
  })
  return {
    supabase: {
      from: () => requete,
      auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })) },
    },
  }
})
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (cle: string) => cle }) }))

import { ChantiersBTPV2 } from '@/components/dashboard/ChantiersBTPV2'
import EquipesBTPV2 from '@/components/dashboard/EquipesBTPV2'
import { PointageGeoSection } from '@/components/dashboard/PointageGeoSection'

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

/** Réponse de /api/btp/pointage : gérant (onglets Pointer, Affectations, Historique) ou salarié. */
let contextePointage: () => Response
/** Lignes de la table chantiers lues par /api/btp (aucune par défaut). */
let chantiersEnBase: unknown[]

/** Chantier en cours, tel que /api/btp le renvoie. */
const CHANTIER_EN_COURS = {
  id: 'chantier-1', titre: 'Villa des Pins', statut: 'En cours', adresse: '1 rue des Pins', ville: 'Lyon', code_postal: '69001',
  geo_rayon_m: 100, membres_ids: [], latitude: null, longitude: null,
}

beforeEach(() => {
  chantiersEnBase = []
  contextePointage = () => json({
    gerant: true, rattachement: 'aucun', moi: null, chantiers: [], pointageEnCours: null, pointagesOublies: [], historique: [],
    pointageAutoActive: false, reglageDisponible: true, comptes: {}, affectationIndividuelle: true,
  })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (String(url).startsWith('/api/btp/pointage')) return contextePointage()
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? ''
    if (table === 'settings') return json({ settings: {} })
    return json({ [table]: table === 'chantiers' ? chantiersEnBase : [] })
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

// Un compte par rendu : le hook garde ses lectures en cache par compte.
let rendus = 0
const nouvelArtisan = () => {
  rendus += 1
  return { id: `fiche-action-${rendus}`, user_id: `compte-action-${rendus}`, company_name: 'Société d’essai' } as unknown as Artisan
}

const TITRE_CHANTIER = 'ex: Immeuble R+3 — Gros oeuvre'
const NOM_EQUIPE = 'ex: Équipe Maçonnerie A'

describe('« Nova obra »', () => {
  it('la fiche vierge s’ouvre à l’arrivée sur l’écran, et la demande est servie une fois', async () => {
    const servie = vi.fn()
    render(<ChantiersBTPV2 artisan={nouvelArtisan()} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    expect(await screen.findByPlaceholderText(TITRE_CHANTIER)).toHaveValue('')
    expect(screen.getByText('Nouveau chantier', { selector: 'span, div, h2, h3, p' })).toBeInTheDocument()
    expect(servie).toHaveBeenCalledTimes(1)
  })

  it('demande arrivée écran déjà ouvert : la fiche s’ouvre aussi', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    await screen.findByRole('button', { name: '+ Nouveau chantier' })
    expect(screen.queryByPlaceholderText(TITRE_CHANTIER)).toBeNull()
    expect(servie).not.toHaveBeenCalled()
    rerender(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    expect(await screen.findByPlaceholderText(TITRE_CHANTIER)).toBeInTheDocument()
    expect(servie).toHaveBeenCalledTimes(1)
  })

  it('lecture seule : aucune fiche, la demande est tout de même close', async () => {
    const servie = vi.fn()
    render(<ChantiersBTPV2 artisan={nouvelArtisan()} orgRole="pro_societe" lectureSeule creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.queryByPlaceholderText(TITRE_CHANTIER)).toBeNull()
  })
})

describe('« Nova equipa »', () => {
  it('onglet Équipes et fiche « Nouvelle équipe » ouverts, demande servie', async () => {
    const servie = vi.fn()
    const { container } = render(<EquipesBTPV2 artisan={nouvelArtisan()} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    expect(await screen.findByText('Nouvelle équipe')).toBeInTheDocument()
    // L'onglet Équipes est celui affiché : son bouton d'en-tête « + Équipe » remplace « + Membre ».
    expect(screen.getByRole('button', { name: '+ Équipe' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Membre' })).toBeNull()
    expect(servie).toHaveBeenCalledTimes(1)
    // Pas de fondu d'entrée : son décalage déplacerait la fiche (position fixed) le temps de l'animation.
    expect(container.querySelector('.v5-fade')).toBeNull()
  })

  it('seconde demande après fermeture de la fiche : elle se rouvre, demande servie deux fois', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    expect(await screen.findByText('Nouvelle équipe')).toBeInTheDocument()
    // Le tableau de bord retire la demande dès qu'elle est servie ; la fiche est ensuite fermée sans rien créer.
    rerender(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByText('Nouvelle équipe')).toBeNull()
    rerender(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    expect(await screen.findByText('Nouvelle équipe')).toBeInTheDocument()
    expect(servie).toHaveBeenCalledTimes(2)
  })
})

// La recherche rapide (Ctrl K) s'ouvre par-dessus une fiche : la demande ne doit pas vider ce qui n'est pas enregistré.
describe('demande arrivée sur une fiche déjà ouverte', () => {
  it('« Nova obra » : la fiche en cours garde sa saisie, la demande est close', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Nouveau chantier' }))
    fireEvent.change(await screen.findByPlaceholderText(TITRE_CHANTIER), { target: { value: 'Villa des Pins' } })
    rerender(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByPlaceholderText(TITRE_CHANTIER)).toHaveValue('Villa des Pins')
  })

  it('« Nova equipa » : la fiche « Nouvelle équipe » en cours garde sa saisie, la demande est close', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Équipes' }))
    fireEvent.click(await screen.findByRole('button', { name: '+ Équipe' }))
    fireEvent.change(await screen.findByPlaceholderText(NOM_EQUIPE), { target: { value: 'Équipe toiture' } })
    rerender(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByPlaceholderText(NOM_EQUIPE)).toHaveValue('Équipe toiture')
  })

  it('« Nova equipa » sur la fiche d’un membre : elle reste ouverte, sans fiche d’équipe par-dessus', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Membre' }))
    fireEvent.change(await screen.findByPlaceholderText('Jean'), { target: { value: 'Paulo' } })
    rerender(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByPlaceholderText('Jean')).toHaveValue('Paulo')
    expect(screen.queryByText('Nouvelle équipe')).toBeNull()
  })

  it('« Nova obra » sur la confirmation de suppression : elle reste ouverte, sans fiche par-dessus', async () => {
    chantiersEnBase = [CHANTIER_EN_COURS]
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    const [supprimer] = await screen.findAllByRole('button', { name: 'Supprimer' })
    fireEvent.click(supprimer)
    expect(await screen.findByText('Voulez-vous vraiment supprimer ce chantier ?')).toBeInTheDocument()
    rerender(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Voulez-vous vraiment supprimer ce chantier ?')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(TITRE_CHANTIER)).toBeNull()
  })

  // Documents d'une obra pour l'équipe (18/12/2026) : la fiche s'ouvrirait cachée sous la fenêtre.
  it('« Nova obra » sur les documents pour l’équipe : la fenêtre reste ouverte, sans fiche par-dessus', async () => {
    chantiersEnBase = [CHANTIER_EN_COURS]
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Documents pour l’équipe' }))
    expect(await screen.findByRole('dialog', { name: 'Documents pour l’équipe : Villa des Pins' })).toBeInTheDocument()
    rerender(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('dialog', { name: 'Documents pour l’équipe : Villa des Pins' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(TITRE_CHANTIER)).toBeNull()
  })

  it('« Nova equipa » sur les documents de l’entreprise : la fenêtre reste ouverte, onglet Membres compris', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { container, rerender } = render(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Documents de l’entreprise' }))
    // Écran ouvert d'un clic du menu : il garde son fondu d'entrée.
    expect(container.querySelector('.v5-fade')).not.toBeNull()
    expect(await screen.findByRole('dialog', { name: 'Documents de l’entreprise' })).toBeInTheDocument()
    rerender(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" creationDemandee creationServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('dialog', { name: 'Documents de l’entreprise' })).toBeInTheDocument()
    expect(screen.queryByText('Nouvelle équipe')).toBeNull()
    expect(screen.getByRole('button', { name: '+ Membre' })).toBeInTheDocument()
  })
})

describe('« Registar horas »', () => {
  it('gérant : onglet Historique, saisie à la main ouverte, après le chargement', async () => {
    const servie = vi.fn()
    render(<PointageGeoSection artisan={nouvelArtisan()} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    expect(await screen.findByText('Nouveau pointage')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Historique' })).toHaveAttribute('aria-pressed', 'true')
    expect(servie).toHaveBeenCalledTimes(1)
  })

  it('gérant : seconde demande après fermeture de la saisie, elle se rouvre ; demande servie deux fois', async () => {
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    expect(await screen.findByText('Nouveau pointage')).toBeInTheDocument()
    // Le tableau de bord retire la demande dès qu'elle est servie ; la saisie est ensuite fermée sans rien enregistrer.
    rerender(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieServie={servie} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByText('Nouveau pointage')).toBeNull()
    rerender(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    expect(await screen.findByText('Nouveau pointage')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Historique' })).toHaveAttribute('aria-pressed', 'true')
    expect(servie).toHaveBeenCalledTimes(2)
  })

  it('salarié : son onglet Pointer, sans onglets de gestion ; demande servie', async () => {
    contextePointage = () => json({
      gerant: false, rattachement: 'aucun', moi: null, chantiers: [], pointageEnCours: null, pointagesOublies: [], historique: [],
      pointageAutoActive: false, reglageDisponible: true,
    })
    const servie = vi.fn()
    render(<PointageGeoSection artisan={nouvelArtisan()} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('button', { name: 'Historique' })).toBeNull()
    expect(screen.queryByText('Nouveau pointage')).toBeNull()
  })

  it('gérant sur Affectations modifiées et pas enregistrées : il y reste, rien n’est perdu ; demande close', async () => {
    chantiersEnBase = [CHANTIER_EN_COURS]
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Affectations' }))
    expect(await screen.findByText('Villa des Pins')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: /Rayon/ }), { target: { value: '200' } })
    rerender(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: 'Affectations' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: /Rayon/ })).toHaveValue('200')
    expect(screen.queryByText('Nouveau pointage')).toBeNull()
  })

  it('gérant sur Affectations sans modification : Historique et saisie à la main, comme ailleurs', async () => {
    chantiersEnBase = [CHANTIER_EN_COURS]
    const servie = vi.fn()
    const artisan = nouvelArtisan()
    const { rerender } = render(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieServie={servie} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Affectations' }))
    expect(await screen.findByText('Villa des Pins')).toBeInTheDocument()
    rerender(<PointageGeoSection artisan={artisan} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    expect(await screen.findByText('Nouveau pointage')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Historique' })).toHaveAttribute('aria-pressed', 'true')
    expect(servie).toHaveBeenCalledTimes(1)
  })

  it('registo de horas illisible : la demande est abandonnée, rien ne s’ouvre plus tard', async () => {
    contextePointage = () => json({ error: 'indisponible' }, 500)
    const servie = vi.fn()
    render(<PointageGeoSection artisan={nouvelArtisan()} orgRole="pro_societe" saisieDemandee saisieServie={servie} />)
    await waitFor(() => expect(servie).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Nouveau pointage')).toBeNull()
  })
})

// Fenêtres d'Obras et d'Equipas (18/12/2026) : dialogues nommés, qu'Échap ferme comme leur croix, depuis un champ aussi.
describe('fenêtres d’Obras et d’Equipas : dialogue nommé, fermé par Échap', () => {
  const fermerParEchap = (nom: string, depuis?: HTMLElement) => {
    const fenetre = screen.getByRole('dialog', { name: nom })
    expect(fenetre).toHaveAttribute('aria-modal', 'true')
    fireEvent.keyDown(depuis ?? fenetre, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  }

  it('Obras : « Nouveau chantier », puis la confirmation de suppression', async () => {
    chantiersEnBase = [CHANTIER_EN_COURS]
    render(<ChantiersBTPV2 artisan={nouvelArtisan()} orgRole="pro_societe" />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Nouveau chantier' }))
    fermerParEchap('Nouveau chantier', await screen.findByPlaceholderText(TITRE_CHANTIER))
    const [supprimer] = await screen.findAllByRole('button', { name: 'Supprimer' })
    fireEvent.click(supprimer)
    fermerParEchap('Confirmer la suppression')
  })

  it('Equipas : « Nouveau collaborateur », puis « Nouvelle équipe »', async () => {
    render(<EquipesBTPV2 artisan={nouvelArtisan()} orgRole="pro_societe" />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Membre' }))
    fermerParEchap('Nouveau collaborateur', await screen.findByPlaceholderText('Jean'))
    fireEvent.click(screen.getByRole('button', { name: 'Équipes' }))
    fireEvent.click(await screen.findByRole('button', { name: '+ Équipe' }))
    fermerParEchap('Nouvelle équipe', await screen.findByPlaceholderText(NOM_EQUIPE))
  })

  it('Equipas : Échap ferme la confirmation de suppression d’un membre, sans rien supprimer', async () => {
    // Voile resté sans rôle de dialogue : sa ligne, cliquable sans clavier, est celle de main (S1082 de Sonar).
    const lectures = vi.mocked(globalThis.fetch).getMockImplementation()!
    vi.mocked(globalThis.fetch).mockImplementation(async (url, init) => (
      new URL(String(url), 'https://vitfix.io').searchParams.get('table') === 'membres' && !init?.method
        ? json({ membres: [{ id: 'membre-1', prenom: 'Ana', nom: 'Costa', actif: true }] })
        : lectures(url, init)
    ))
    render(<EquipesBTPV2 artisan={nouvelArtisan()} orgRole="pro_societe" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer' }))
    expect(screen.getByText('Êtes-vous sûr de vouloir supprimer ?')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByText('Êtes-vous sûr de vouloir supprimer ?')).toBeNull()
    expect(vi.mocked(globalThis.fetch).mock.calls.filter(([, init]) => init?.method === 'DELETE')).toEqual([])
  })
})
