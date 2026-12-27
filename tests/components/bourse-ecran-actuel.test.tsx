// tests/components/bourse-ecran-actuel.test.tsx
//
// « Bourse aux Marchés », écran de l'artisan et écran d'origine de la société BTP : ce qu'il demande au serveur, dans
// quel ordre et combien de fois, ce qu'il envoie, ce qu'il garde dans le navigateur. Écrits sur l'ancien code avant
// d'en sortir la logique vers hooks/dashboard/ : ils décrivent ce que l'écran fait, défauts compris.

import React from 'react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

type Props = Record<string, unknown>
type Avis = (avis: { new: Record<string, unknown> }) => void
const h = vi.hoisted(() => ({
  jeton: 'jeton-de-session' as string | null,
  vues: {} as Record<string, Props>,
  canaux: [] as string[],
  avis: null as Avis | null,
}))

vi.mock('@/lib/supabase', () => {
  const canal = {
    on: (_genre: string, _quoi: unknown, rappel: Avis) => { h.avis = rappel; return canal },
    subscribe: () => canal,
    unsubscribe: () => {},
  }
  return {
    supabase: {
      auth: { getSession: vi.fn(async () => ({ data: { session: h.jeton ? { access_token: h.jeton } : null } })) },
      channel: (nom: string) => { h.canaux.push(nom); return canal },
      removeChannel: () => {},
    },
  }
})
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: (canal: unknown) => canal }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/dynamic', async () => {
  const R = await import('react')
  return {
    default: (chargeur: () => Promise<{ default: React.ComponentType<Props> }>) => {
      let Vue: React.ComponentType<Props> | null = null
      const charge = chargeur().then(module => { Vue = module.default })
      return function VueDynamique(props: Props) {
        const [, rafraichir] = R.useState(0)
        R.useEffect(() => {
          let actif = true
          void charge.then(() => { if (actif) rafraichir(1) })
          return () => { actif = false }
        }, [])
        return Vue ? R.createElement(Vue, props) : null
      }
    },
  }
})
const { vueFactice } = vi.hoisted(() => ({
  vueFactice: (nom: string) => ({ default: (props: Record<string, unknown>) => { h.vues[nom] = props; return null } }),
}))
vi.mock('@/components/marches/views/BrowseTabView', () => vueFactice('parcourir'))
vi.mock('@/components/marches/views/MyBidsTabView', () => vueFactice('candidatures'))
vi.mock('@/components/marches/views/WonContractsTabView', () => vueFactice('gagnes'))
vi.mock('@/components/marches/views/SettingsTabView', () => vueFactice('parametres'))
vi.mock('@/components/marches/views/DetailModalView', () => vueFactice('fiche'))

import { toast } from 'sonner'
import BourseAuxMarchesSection from '@/components/marches/BourseAuxMarchesSection'
import { LanguageProvider } from '@/lib/i18n/context'

const COMPTE = '11111111-1111-4111-8111-111111111111'
const FICHE = '33333333-3333-4333-8333-333333333333'
const MARCHE = '44444444-4444-4444-8444-444444444444'
const CANDIDATURE = '66666666-6666-4666-8666-666666666666'
const CLE_RECHERCHE = `fixit_scan_last_${FICHE}`
const CLE_ZONE = `fixit_marches_geo_${FICHE}`
const PREFERENCES = '/api/artisan-marches-prefs'
const MES_CANDIDATURES = `/api/marches?my_bids=true&artisan_id=${FICHE}`

type Fiche = { categories?: string[]; city?: string; naf_code?: string; specialite?: string }
const fiche = (plus: Fiche = {}) => ({ id: FICHE, user_id: COMPTE, company_name: 'Bâtiment du Banc SARL', categories: [], ...plus })

type Appel = { url: string; methode: string; corps: unknown }
let appels: Appel[] = []
/** Réponse par fragment d'adresse ; le premier qui convient l'emporte. */
let reponses: { fragment: string; statut?: number; corps: unknown }[] = []

beforeEach(() => {
  appels = []
  reponses = []
  h.jeton = 'jeton-de-session'
  h.vues = {}
  h.canaux = []
  h.avis = null
  localStorage.clear()
  // La recherche automatique a eu lieu aujourd'hui, sauf dans les essais qui la regardent.
  localStorage.setItem(CLE_RECHERCHE, String(Date.now()))
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const adresse = String(url)
    appels.push({ url: adresse, methode: options?.method ?? 'GET', corps: options?.body ? JSON.parse(String(options.body)) : undefined })
    const trouvee = reponses.find(r => adresse.includes(r.fragment))
    return new Response(JSON.stringify(trouvee?.corps ?? {}), { status: trouvee?.statut ?? 200, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const laisserPasser = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
const adresses = () => appels.map(a => a.url)
const vue = (nom: string) => h.vues[nom] as Record<string, (...args: unknown[]) => unknown>

interface Montage { role?: 'pro_societe' | 'artisan'; langue?: 'fr' | 'pt'; pays?: 'FR' | 'PT'; artisan?: Fiche }
async function monter({ role = 'pro_societe', langue = 'fr', pays, artisan }: Montage = {}) {
  await act(async () => {
    render(
      <LanguageProvider initialLocale={langue}>
        <BourseAuxMarchesSection artisan={fiche(artisan)} orgRole={role} navigateTo={vi.fn()} pays={pays} />
      </LanguageProvider>,
    )
  })
  await vi.waitFor(() => expect(h.vues.parcourir).toBeDefined())
  await laisserPasser()
}

describe('Bourse, écran actuel : les lectures à l’ouverture', () => {
  it('société : annonces, préférences et candidatures, une fois chacune et dans cet ordre', async () => {
    await monter({ pays: 'FR' })
    expect(adresses()).toEqual(['/api/marches?pays=FR&status=open', PREFERENCES, MES_CANDIDATURES])
  })

  it('société : le pays est celui de la fiche, même dans l’autre langue', async () => {
    await monter({ pays: 'PT', langue: 'fr' })
    expect(adresses()[0]).toBe('/api/marches?pays=PT&status=open')
  })

  it('artisan : la forme juridique d’abord, puis les seules annonces privées', async () => {
    await monter({ role: 'artisan', langue: 'pt' })
    expect(adresses()).toEqual([
      '/api/btp?table=settings', '/api/marches?pays=PT&status=open&marche_type=prives', PREFERENCES, MES_CANDIDATURES,
    ])
  })

  it('des préférences qui changent les métiers font tout relire une seconde fois, pas une troisième', async () => {
    reponses = [{ fragment: PREFERENCES, corps: { marches_categories: ['pintura', 'telhados'] } }]
    await monter({ pays: 'FR' })
    expect(adresses()).toEqual([
      '/api/marches?pays=FR&status=open', PREFERENCES, MES_CANDIDATURES,
      '/api/marches?pays=FR&status=open&metiers=pintura%2Ctelhados', PREFERENCES, MES_CANDIDATURES,
    ])
  })

  it('des préférences égales aux métiers de la fiche ne font rien relire', async () => {
    reponses = [{ fragment: PREFERENCES, corps: { marches_categories: ['pintura'] } }]
    await monter({ pays: 'FR', artisan: { categories: ['pintura'] } })
    expect(appels).toHaveLength(3)
  })

  it('sans catégorie, le métier vient de la spécialité', async () => {
    await monter({ pays: 'FR', artisan: { specialite: 'telhados' } })
    expect(adresses()[0]).toBe('/api/marches?pays=FR&status=open&metiers=telhados')
  })

  it('sans session, les préférences ne sont pas demandées', async () => {
    h.jeton = null
    await monter({ pays: 'FR' })
    expect(adresses()).not.toContain(PREFERENCES)
  })

  it('choisir une catégorie relit tout, avec la catégorie devant', async () => {
    await monter({ pays: 'FR' })
    appels = []
    await act(async () => { vue('parcourir').onFilterCategoryChange('pintura') })
    await laisserPasser()
    expect(adresses()).toEqual(['/api/marches?category=pintura&pays=FR&status=open', PREFERENCES, MES_CANDIDATURES])
  })

  it('choisir un type d’annonce relit tout, avec le type', async () => {
    await monter({ pays: 'FR' })
    appels = []
    await act(async () => { vue('parcourir').onFilterMarcheTypeChange('publics') })
    await laisserPasser()
    expect(adresses()[0]).toBe('/api/marches?pays=FR&status=open&marche_type=publics')
  })
})

describe('Bourse, écran actuel : ce qui échoue', () => {
  it('annonces refusées : un message et une liste vide', async () => {
    reponses = [{ fragment: 'status=open', statut: 500, corps: {} }]
    await monter({ pays: 'FR' })
    expect(toast.error).toHaveBeenCalledWith('Erreur de chargement des marchés')
    expect(vue('parcourir').marches).toEqual([])
  })

  it('candidatures refusées, artisan : rien n’est dit', async () => {
    reponses = [{ fragment: 'my_bids', statut: 403, corps: {} }]
    await monter({ role: 'artisan' })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('candidatures refusées, société : le message garde son identifiant', async () => {
    reponses = [{ fragment: 'my_bids', statut: 403, corps: {} }]
    await monter({ pays: 'PT', langue: 'pt' })
    expect(toast.error).toHaveBeenCalledWith('Não foi possível carregar as suas candidaturas', { id: 'marches-mes-candidatures' })
  })
})

describe('Bourse, écran actuel : l’avis en direct', () => {
  it('une annonce ou un message nouveau relit les annonces et les candidatures, sans les préférences', async () => {
    await monter({ pays: 'FR' })
    appels = []
    await act(async () => { h.avis?.({ new: { type: 'marche_new_message' } }) })
    await laisserPasser()
    expect(adresses()).toEqual(['/api/marches?pays=FR&status=open', MES_CANDIDATURES])
  })

  it('un avis d’un autre sujet ne relit rien', async () => {
    await monter({ pays: 'FR' })
    appels = []
    await act(async () => { h.avis?.({ new: { type: 'booking_new' } }) })
    await laisserPasser()
    expect(appels).toHaveLength(0)
  })

  it('le canal est celui du compte', async () => {
    await monter({ pays: 'FR' })
    expect(new Set(h.canaux)).toEqual(new Set([`marches_notifs_${COMPTE}`]))
  })
})

describe('Bourse, écran actuel : la recherche dans les sources publiques', () => {
  const recherches = () => appels.filter(a => a.url === '/api/marches/scan')

  it('part à l’ouverture si la dernière date de plus de 24 heures, avec le pays, les métiers et la zone', async () => {
    localStorage.removeItem(CLE_RECHERCHE)
    await monter({ pays: 'FR', artisan: { categories: ['pintura'] } })
    expect(recherches()).toEqual([{
      url: '/api/marches/scan',
      methode: 'POST',
      corps: { country: 'FR', daysBack: 30, metiers: ['pintura'], location: 'Marseille', region: 'paca' },
    }])
  })

  it('écrit la date de la recherche dans le navigateur', async () => {
    localStorage.removeItem(CLE_RECHERCHE)
    await monter({ pays: 'PT', artisan: { categories: ['pintura'], city: 'Braga' } })
    expect(Date.now() - Number(localStorage.getItem(CLE_RECHERCHE))).toBeLessThan(60_000)
  })

  it('ne repart pas dans les 24 heures', async () => {
    await monter({ pays: 'FR', artisan: { categories: ['pintura'] } })
    expect(recherches()).toHaveLength(0)
  })

  it('ne part pas sans métier', async () => {
    localStorage.removeItem(CLE_RECHERCHE)
    await monter({ pays: 'FR' })
    expect(recherches()).toHaveLength(0)
  })

  it('demandée sans métier, dit de choisir un corps de métier', async () => {
    await monter({ pays: 'FR' })
    await act(async () => { await vue('parcourir').onScanMarches() })
    expect(vue('parcourir').scanError).toBe('Sélectionnez un corps de métier dans le menu déroulant')
  })

  it('demandée, rend les annonces trouvées et le compte par source', async () => {
    const trouvee = { source: 'ted', sourceId: 't1', title: 'Travaux' }
    reponses = [{ fragment: '/scan', corps: { marches: [trouvee], meta: { totalScanned: 9 } } }]
    await monter({ pays: 'FR', artisan: { categories: ['pintura'] } })
    await act(async () => { await vue('parcourir').onScanMarches() })
    expect([vue('parcourir').scanResults, vue('parcourir').scanMeta]).toEqual([[trouvee], { totalScanned: 9 }])
  })

  it('refusée, rend la phrase du serveur', async () => {
    reponses = [{ fragment: '/scan', statut: 429, corps: { error: 'Trop de recherches' } }]
    await monter({ pays: 'FR', artisan: { categories: ['pintura'] } })
    await act(async () => { await vue('parcourir').onScanMarches() })
    expect(vue('parcourir').scanError).toBe('Trop de recherches')
  })
})

describe('Bourse, écran actuel : la zone gardée dans le navigateur', () => {
  it('est relue à l’ouverture', async () => {
    localStorage.setItem(CLE_ZONE, JSON.stringify({ region: 'bretagne', departments: ['29'] }))
    await monter({ pays: 'FR' })
    expect([vue('parcourir').filterRegion, vue('parcourir').filterDepartments]).toEqual(['bretagne', ['29']])
  })

  it('est gardée sur demande', async () => {
    await monter({ pays: 'FR' })
    await act(async () => { vue('parcourir').onFilterDepartmentsChange(['13']) })
    await act(async () => { vue('parcourir').onSaveGeoPrefs() })
    expect(JSON.parse(localStorage.getItem(CLE_ZONE) ?? '{}')).toEqual({ region: 'paca', departments: ['13'] })
  })

  it('une zone abîmée laisse la région de départ', async () => {
    localStorage.setItem(CLE_ZONE, '{abîmé')
    await monter({ pays: 'FR' })
    expect(vue('parcourir').filterRegion).toBe('paca')
  })
})

describe('Bourse, écran actuel : ce qui est envoyé', () => {
  async function ouvrirLaFiche(montage: Montage = {}) {
    await monter({ pays: 'FR', ...montage })
    await act(async () => { vue('parcourir').onSelectMarche({ id: MARCHE, title: 'Ravalement' }) })
    await vi.waitFor(() => expect(h.vues.fiche).toBeDefined())
    appels = []
  }
  async function candidater() {
    await act(async () => {
      vue('fiche').onBidPriceChange('5000.5')
      vue('fiche').onBidTimelineChange('1_mois')
      vue('fiche').onBidDescriptionChange('Deux équipes, sans interruption.')
      vue('fiche').onBidMaterialsChange(true)
      vue('fiche').onBidEffectifChange('4')
    })
    await act(async () => { await vue('fiche').onSubmitBid({ preventDefault: () => {} }) })
  }

  it('la candidature, puis la relecture des candidatures', async () => {
    await ouvrirLaFiche()
    await candidater()
    expect(appels).toEqual([
      {
        url: `/api/marches/${MARCHE}/candidature`,
        methode: 'POST',
        corps: {
          artisan_id: FICHE, price: 5000.5, timeline: '1_mois', description: 'Deux équipes, sans interruption.',
          materials_included: true, guarantee: null, effectif: 4,
        },
      },
      { url: MES_CANDIDATURES, methode: 'GET', corps: undefined },
    ])
  })

  it('la candidature acceptée vide les champs', async () => {
    await ouvrirLaFiche()
    await candidater()
    expect([vue('fiche').bidPrice, vue('fiche').bidTimeline, vue('fiche').bidSuccess]).toEqual(['', '', true])
  })

  it('la candidature refusée garde les champs et rend la phrase du serveur', async () => {
    await ouvrirLaFiche()
    reponses = [{ fragment: '/candidature', statut: 409, corps: { error: 'Déjà candidat' } }]
    await candidater()
    expect([vue('fiche').bidPrice, vue('fiche').bidError]).toEqual(['5000.5', 'Déjà candidat'])
  })

  it('le message, puis la relecture de la conversation', async () => {
    await ouvrirLaFiche()
    await act(async () => { vue('fiche').onMsgInputChange('  Lundi matin ?  ') })
    await act(async () => { await vue('fiche').onSendMessage(MARCHE, CANDIDATURE) })
    expect(appels).toEqual([
      {
        url: `/api/marches/${MARCHE}/messages`,
        methode: 'POST',
        corps: { candidature_id: CANDIDATURE, sender_type: 'artisan', sender_name: 'Bâtiment du Banc SARL', content: 'Lundi matin ?' },
      },
      { url: `/api/marches/${MARCHE}/messages?candidature_id=${CANDIDATURE}&artisan_id=${FICHE}`, methode: 'GET', corps: undefined },
    ])
  })

  it('un message vide ne part pas', async () => {
    await ouvrirLaFiche()
    await act(async () => { await vue('fiche').onSendMessage(MARCHE, CANDIDATURE) })
    expect(appels).toHaveLength(0)
  })
})

describe('Bourse, écran actuel : les préférences', () => {
  async function ouvrirLesPreferences(langue: 'fr' | 'pt' = 'fr') {
    reponses.push({ fragment: PREFERENCES, corps: { marches_opt_in: true, marches_categories: ['pintura'], marches_tarif_journalier: 310 } })
    await monter({ pays: 'FR', langue, artisan: { categories: ['pintura'] } })
    await act(async () => { fireEvent.click(screen.getByText(langue === 'pt' ? 'Definições' : 'Paramètres')) })
    await vi.waitFor(() => expect(h.vues.parametres).toBeDefined())
    appels = []
  }

  it('partent avec les six champs', async () => {
    await ouvrirLesPreferences()
    await act(async () => { await vue('parametres').onSave() })
    expect(appels).toEqual([{
      url: PREFERENCES,
      methode: 'POST',
      corps: {
        marches_opt_in: true, marches_categories: ['pintura'], marches_work_mode: 'forfait',
        marches_tarif_journalier: 310, marches_tarif_horaire: null, marches_description: '',
      },
    }])
  })

  it('enregistrées, le disent dans la langue de l’écran', async () => {
    await ouvrirLesPreferences('pt')
    await act(async () => { await vue('parametres').onSave() })
    expect(toast.success).toHaveBeenCalledWith('Preferências guardadas')
  })

  it('refusées, rendent la phrase du serveur', async () => {
    await ouvrirLesPreferences()
    reponses = [{ fragment: PREFERENCES, statut: 400, corps: { error: 'Trop de catégories' } }]
    await act(async () => { await vue('parametres').onSave() })
    expect(toast.error).toHaveBeenCalledWith('Trop de catégories')
  })

  it('sans session, rien ne part et l’écran le dit', async () => {
    await ouvrirLesPreferences()
    h.jeton = null
    await act(async () => { await vue('parametres').onSave() })
    expect(toast.error).toHaveBeenCalledWith('Session expirée, reconnectez-vous')
  })
})

describe('Bourse, écran actuel : les chiffres de tête', () => {
  const annonce = (plus: Record<string, unknown>) => ({ id: MARCHE, title: 'Travaux', category: 'pintura', ...plus })

  it('comptent les annonces du métier, les candidatures en attente et le plus haut budget', async () => {
    reponses = [
      { fragment: 'my_bids', corps: { candidatures: [{ id: 'a', status: 'pending' }, { id: 'b', status: 'accepted' }] } },
      { fragment: 'status=open', corps: { marches: [annonce({ budget_max: 4100, urgency: 'urgent' }), annonce({ category: 'telhados', budget_max: 100 })], total: 2 } },
    ]
    await monter({ pays: 'FR', artisan: { categories: ['pintura'] } })
    const valeurs = [...document.querySelectorAll('.v22-stat-val')].map(e => e.textContent?.replaceAll(/\s/g, ' '))
    expect(valeurs).toEqual(['1', '1', '4 100 €', '1'])
  })

  it('les annonces qui se terminent sous trois jours sont signalées', async () => {
    const dans = (jours: number) => new Date(Date.now() + jours * 86_400_000).toISOString()
    reponses = [{ fragment: 'status=open', corps: { marches: [annonce({ deadline: dans(2) }), annonce({ deadline: dans(9) }), annonce({})] } }]
    await monter({ pays: 'FR' })
    expect(vue('parcourir').alerts).toEqual({ expiringCount: 1, unreadMessages: 0 })
  })
})
