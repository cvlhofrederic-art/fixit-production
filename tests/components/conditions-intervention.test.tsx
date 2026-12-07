// tests/components/conditions-intervention.test.tsx — conditions d'intervention d'un pro (demande de Frédéric du
// 28/11/2026) : la carte « Visite et démarrage des travaux » de Mon profil (artisan et société BTP) et leur affichage
// au particulier sur la carte de résultat de la recherche.
// Vérifié : la carte part de la valeur enregistrée (fiche, ou fiche de la société pour un compte invité), n'envoie que
// ce champ, refuse une visite payante sans prix, reste fermée si la fiche est illisible (elle écraserait sinon ce qui est
// enregistré) ; la carte de résultat affiche les lignes d'un pro inscrit, jamais celles d'une fiche d'annuaire.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  lecture: { data: null as unknown, error: null as null | { code: string; message: string } },
  lectures: [] as string[],
}))

vi.mock('@/lib/supabase', () => {
  const requete: Record<string, unknown> = {}
  requete.select = (colonnes: string) => { h.lectures.push(colonnes); return requete }
  requete.eq = () => requete
  requete.single = async () => h.lecture
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) },
      from: () => requete,
    },
  }
})
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { LanguageProvider } from '@/lib/i18n/context'
import ConditionsInterventionCard from '@/components/dashboard/ConditionsInterventionCard'
import { ArtisanCard, type Artisan } from '@/components/recherche/ArtisanCard'

const ENREGISTREES = {
  delai_visite: { valeur: 3, unite: 'jours' },
  visite: 'payante',
  visite_prix_ttc: 40,
  visite_deduite: true,
  debut_travaux: 'immediat',
  rapport_assurance: false,
}

let envois: unknown[]
/** Réponse de la route à l'enregistrement. */
let reponse: { status: number; corps: Record<string, unknown> }

beforeEach(() => {
  h.lecture = { data: { conditions_intervention: ENREGISTREES }, error: null }
  h.lectures = []
  envois = []
  reponse = { status: 200, corps: { success: true } }
  // Jour figé (seule l'horloge, pas les minuteurs) : la date de début doit être à venir, dans les trois ans.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-28T12:00:00'))
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.stubGlobal('fetch', vi.fn(async (entree: RequestInfo | URL, init?: RequestInit) => {
    if (String(entree) === '/api/artisan-settings' && init?.method === 'POST') envois.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify(reponse.corps), { status: reponse.status, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const FR = '💾 Enregistrer les conditions'
const PT = '💾 Guardar as condições'

// La carte garde en mémoire, par fiche, la dernière valeur enregistrée : une fiche neuve par cas.
let numeroFiche = 0

async function afficherCarte(langue: 'fr' | 'pt', proprietes: Partial<React.ComponentProps<typeof ConditionsInterventionCard>> = {}) {
  await act(async () => {
    render(
      <LanguageProvider initialLocale={langue}>
        <ConditionsInterventionCard isV5 ficheId={`fiche-${++numeroFiche}`} {...proprietes} />
      </LanguageProvider>,
    )
  })
  // Lecture de la fiche terminée : formulaire ouvert, ou message de fiche illisible.
  await waitFor(() => {
    const bouton = screen.getByRole('button', { name: langue === 'pt' ? PT : FR })
    expect(bouton.hasAttribute('disabled') ? screen.getByRole('alert') : bouton).toBeTruthy()
  })
}

const enregistrer = async (libelle: string) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: libelle })) })
  await waitFor(() => expect(screen.getByRole('button', { name: libelle })).toBeEnabled())
}

describe('carte « Visite et démarrage des travaux » de Mon profil', () => {
  it('part de la valeur enregistrée et montre au pro ce que voit le client (PT)', async () => {
    await afficherCarte('pt')

    expect(h.lectures).toEqual(['conditions_intervention'])
    expect(screen.getByText('Aparece aos clientes na sua página pública e nos resultados de pesquisa. O que deixar em branco não é mostrado.')).toBeInTheDocument()
    expect((screen.getByLabelText('Prazo para fazer a visita') as HTMLInputElement).value).toBe('3')
    expect((screen.getByLabelText('A visita é') as HTMLSelectElement).value).toBe('payante')
    expect((screen.getByLabelText('Valor da visita (€, IVA incluído)') as HTMLInputElement).value).toBe('40')
    expect(screen.getByText('O que o cliente vê')).toBeInTheDocument()
    expect(screen.getByText(/^Visita paga no prazo de 3 dias: 40/)).toBeInTheDocument()
    expect(screen.getByText('Disponível de imediato para iniciar a obra')).toBeInTheDocument()
  })

  it('n’envoie que les conditions, modifiées par le pro (FR)', async () => {
    await afficherCarte('fr')
    expect(screen.getByText('Affiché aux clients sur votre fiche et dans les résultats de recherche. Ce que vous laissez vide n’est pas affiché.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Délai pour faire la visite'), { target: { value: '48' } })
    fireEvent.change(screen.getByLabelText('Unité du délai de visite'), { target: { value: 'heures' } })
    fireEvent.change(screen.getByLabelText('La visite est'), { target: { value: 'gratuite' } })
    fireEvent.change(screen.getByLabelText('Disponibilité pour démarrer un chantier'), { target: { value: 'date' } })
    fireEvent.change(screen.getByLabelText('Date de début possible'), { target: { value: '2027-01-04' } })
    fireEvent.click(screen.getByLabelText('Rapport technique pour l’assurance'))
    await enregistrer(FR)

    expect(envois).toEqual([{
      conditions_intervention: {
        delai_visite: { valeur: 48, unite: 'heures' },
        visite: 'gratuite',
        visite_prix_ttc: null,
        visite_deduite: false,
        debut_travaux: '2027-01-04',
        rapport_assurance: true,
      },
    }])
    expect(toast.success).toHaveBeenCalledWith('Conditions d’intervention enregistrées')
  })

  it('tout laissé vide : envoie null (plus rien d’affiché au client)', async () => {
    h.lecture = { data: { conditions_intervention: null }, error: null }
    await afficherCarte('fr')
    await enregistrer(FR)
    expect(envois).toEqual([{ conditions_intervention: null }])
  })

  it('visite payante sans prix : refusée avant tout envoi', async () => {
    h.lecture = { data: { conditions_intervention: null }, error: null }
    await afficherCarte('pt')
    fireEvent.change(screen.getByLabelText('A visita é'), { target: { value: 'payante' } })
    await enregistrer(PT)

    expect(envois).toEqual([])
    expect(toast.error).toHaveBeenCalledWith('Indique o valor da visita paga (até 1000\u00a0€, IVA incluído).')
  })

  it('date de début passée : refusée avant tout envoi', async () => {
    await afficherCarte('fr')
    fireEvent.change(screen.getByLabelText('Disponibilité pour démarrer un chantier'), { target: { value: 'date' } })
    fireEvent.change(screen.getByLabelText('Date de début possible'), { target: { value: '2026-11-01' } })
    await enregistrer(FR)

    expect(envois).toEqual([])
    expect(toast.error).toHaveBeenCalledWith('Choisissez une date à partir d’aujourd’hui et dans les trois ans, ou « Dès maintenant ».')
  })

  it('colonne pas encore créée : la réponse « partielle » n’est pas un succès, message dans la langue du pro', async () => {
    reponse = { status: 200, corps: { success: true, partial: true, warning: 'Non disponible : conditions_intervention.' } }
    await afficherCarte('pt')
    await enregistrer(PT)

    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Esta opção ainda não está disponível. Tente novamente mais tarde.')
  })

  it('refus du serveur sans code : jamais son texte brut', async () => {
    reponse = { status: 400, corps: { error: 'Les champs suivants ne sont pas encore disponibles en base de données : conditions_intervention.' } }
    await afficherCarte('pt')
    await enregistrer(PT)
    expect(toast.error).toHaveBeenCalledWith('Esta opção ainda não está disponível. Tente novamente mais tarde.')

    vi.mocked(toast.error).mockClear()
    reponse = { status: 400, corps: { error: 'Données invalides', details: 'x' } }
    await enregistrer(PT)
    expect(toast.error).toHaveBeenCalledWith('Alguns valores foram recusados. Verifique os campos.')
  })

  it('fiche illisible : formulaire fermé, rien ne peut écraser la valeur enregistrée', async () => {
    h.lecture = { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } }
    await afficherCarte('fr')

    expect(screen.getByRole('alert').textContent).toBe('Impossible de lire vos conditions actuelles. Rechargez la page avant de les modifier.')
    expect(screen.getByRole('button', { name: FR })).toBeDisabled()
  })

  it('fiche illisible en lecture seule (compte invité sans droit sur la fiche) : les conditions de la société, rien « à modifier »', async () => {
    h.lecture = { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } }
    await act(async () => {
      render(<LanguageProvider initialLocale="pt"><ConditionsInterventionCard isV5 lectureSeule ficheId={`fiche-${++numeroFiche}`} /></LanguageProvider>)
    })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Não foi possível ler as condições da sua empresa.'))
    expect(screen.getByText('Aparece aos clientes na página pública da sua empresa e nos resultados de pesquisa.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('lecture seule (FR) : l’aide parle de la fiche de la société, sans « ce que vous laissez vide »', async () => {
    await act(async () => {
      render(<LanguageProvider initialLocale="fr"><ConditionsInterventionCard isV5 lectureSeule ficheId={`fiche-${++numeroFiche}`} /></LanguageProvider>)
    })
    await waitFor(() => expect((screen.getByLabelText('La visite est') as HTMLSelectElement).value).toBe('payante'))
    expect(screen.getByText('Affiché aux clients sur la fiche de votre société et dans les résultats de recherche.')).toBeInTheDocument()
    expect(screen.queryByText(/laissez vide/)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('colonne pas encore créée en base : formulaire vide, utilisable', async () => {
    h.lecture = { data: null, error: { code: '42703', message: 'column does not exist' } }
    await afficherCarte('fr')

    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByLabelText('Délai pour faire la visite') as HTMLInputElement).value).toBe('')
    expect(screen.getByRole('button', { name: FR })).toBeEnabled()
  })

  it('compte invité d’une société : les conditions de la fiche de la société, sans relecture', async () => {
    await afficherCarte('pt', { ficheId: 'fiche-societe', conditionsDeLaSociete: { ...ENREGISTREES, visite: 'gratuite', visite_prix_ttc: null, visite_deduite: false } })

    expect(h.lectures).toEqual([])
    expect((screen.getByLabelText('A visita é') as HTMLSelectElement).value).toBe('gratuite')
    await enregistrer(PT)
    expect(envois).toEqual([{ conditions_intervention: { ...ENREGISTREES, visite: 'gratuite', visite_prix_ttc: null, visite_deduite: false } }])
  })
})

const INSCRIT: Artisan = {
  id: 'fiche-1', user_id: 'compte-1', company_name: 'Rénovation Exemple', bio: null, categories: ['plomberie'],
  hourly_rate: null, rating_avg: 0, rating_count: 0, verified: true, active: true, zone_radius_km: 20, source: 'registered',
  conditions_intervention: {
    delai_visite: { valeur: 48, unite: 'heures' }, visite: 'gratuite', visite_prix_ttc: null, visite_deduite: false,
    debut_travaux: 'immediat', rapport_assurance: true,
  },
}

describe('carte de résultat de la recherche', () => {
  it('pro inscrit : délai de visite, début des travaux et rapport, en portugais', () => {
    render(<ArtisanCard artisan={INSCRIT} availability={[]} locale="pt" />)
    expect(screen.getByRole('list', { name: 'Condições de intervenção' })).toBeInTheDocument()
    expect(screen.getByText('Visita gratuita no prazo de 48 h')).toBeInTheDocument()
    expect(screen.getByText('Disponível de imediato para iniciar a obra')).toBeInTheDocument()
    expect(screen.getByText('Relatório técnico para a sua seguradora')).toBeInTheDocument()
  })

  it('fiche VITFIX épinglée (construite dans le code) : pas de conditions sur sa carte', () => {
    render(<ArtisanCard artisan={{ ...INSCRIT, source: 'vitfix', telephone_pro: '000 000 000' }} availability={[]} locale="pt" />)
    expect(screen.queryByRole('list', { name: 'Condições de intervenção' })).toBeNull()
  })

  it('fiche d’annuaire ou pro sans conditions : rien de plus', () => {
    render(<ArtisanCard artisan={{ ...INSCRIT, source: 'catalogue' }} availability={[]} locale="fr" />)
    expect(screen.queryByText('Visite gratuite sous 48 h')).toBeNull()
    cleanup()
    render(<ArtisanCard artisan={{ ...INSCRIT, conditions_intervention: null }} availability={[]} locale="fr" />)
    expect(screen.queryByRole('list', { name: 'Conditions d’intervention' })).toBeNull()
  })
})
