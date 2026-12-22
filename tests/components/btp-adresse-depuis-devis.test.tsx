// tests/components/btp-adresse-depuis-devis.test.tsx — bouton « Importer l'adresse depuis un devis » (demande de
// Frédéric du 24/11/2026 : ne plus retaper à la main le lieu d'intervention d'un devis).
//   - Météo chantiers (components/dashboard/btp/MeteoChantierSection.tsx) : le lieu d'un devis reçoit ses prévisions
//     sous les chantiers, gardé sur l'appareil ; ni le devis ni les chantiers ne sont modifiés.
//   - Fiche chantier (components/dashboard/ChantiersBTPV2.tsx) : l'import d'un devis à la création reprend le lieu
//     d'intervention (et non plus la colonne client_address, que la synchronisation n'écrit pas), en rue, code postal et
//     ville ; le bouton à côté de l'adresse sert aussi en modification, direct quand un seul devis est rattaché.
// Supabase, géocodage, réseau et données BTP simulés ; adresses et devis fictifs.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

type Position = { latitude: number; longitude: number; precise: boolean }

const etat = vi.hoisted(() => ({
  chantiers: [] as Array<Record<string, unknown>>,
  devis: [] as Array<Record<string, unknown>>,
  /** Devis liés à un chantier par le bouton Lier (lecture des documents rattachés, colonne chantier_id). */
  liens: [] as Array<Record<string, unknown>>,
  /** Factures rattachées à un chantier (lecture des documents liés). */
  liensFactures: [] as Array<Record<string, unknown>>,
  /** Colonnes demandées à chaque select de la table devis. */
  selections: [] as string[],
  /** La première lecture des devis échoue (base sans colonne raw_data). */
  sansRawData: false,
  geocodage: null as Position | null,
  modifications: [] as Array<{ id: string; changes: Record<string, unknown> }>,
  locale: 'fr',
  /** Lignes que la mise à jour de devis (bouton Lier du titulaire) dit avoir touchées : [] = la RLS a filtré. */
  lignesLiees: [] as Array<Record<string, unknown>>,
  /** Mises à jour de la table devis envoyées depuis le navigateur, avec leurs filtres (eq, is). */
  misesAJourDevis: [] as Array<{ valeurs: Record<string, unknown>; filtres: Record<string, unknown> }>,
  /** L'ajout d'un chantier échoue (le hook rend null). */
  ajoutRefuse: false,
  /** Compte invité : lecture et liaison par le serveur (lib/documents/societe-client.ts). */
  lireDocumentsDesChantiers: vi.fn(),
  lierDevisAuChantierSociete: vi.fn(),
  /** Réglages de la société (useBTPSettings) : un nouvel objet simule leur arrivée après le montage. */
  reglages: { settings: { country: 'FR', company_type: 'sarl', cout_horaire_ouvrier: 22, charges_patronales_pct: 45, objectif_marge_pct: 20 } } as { settings: Record<string, unknown> },
}))

vi.mock('@/lib/hooks/use-btp-data', () => {
  const donnees = {
    items: [] as unknown[],
    loading: false,
    error: null,
    add: async (item: Record<string, unknown>) => (etat.ajoutRefuse ? null : { id: 'c-neuf', ...item }),
    update: async (id: string, changes: Record<string, unknown>) => { etat.modifications.push({ id, changes }); return true },
    remove: async () => true,
  }
  return { useBTPData: () => { donnees.items = etat.chantiers; return donnees }, useBTPSettings: () => etat.reglages }
})
vi.mock('@/lib/btp/geocodage', async (original) => ({
  ...(await original<typeof import('@/lib/btp/geocodage')>()),
  geocoderAdresse: vi.fn(async () => etat.geocodage),
}))
vi.mock('@/lib/supabase', () => {
  const requete = (table: string) => {
    let colonnes = ''
    let miseAJour: Record<string, unknown> | null = null
    /** Lecture des documents rattachés : seule à filtrer `chantier_id` non nul. */
    let rattaches = false
    const filtres: Record<string, unknown> = {}
    const chaine: Record<string, unknown> = {}
    for (const m of ['in', 'order', 'limit']) chaine[m] = () => chaine
    chaine.eq = (colonne: string, valeur: unknown) => { filtres[colonne] = valeur; return chaine }
    chaine.is = (colonne: string, valeur: unknown) => { filtres[colonne] = valeur; return chaine }
    chaine.not = () => { rattaches = true; return chaine }
    chaine.select = (c: string) => { colonnes = c; if (table === 'devis' && !miseAJour) etat.selections.push(c); return chaine }
    chaine.update = (valeurs: Record<string, unknown>) => { miseAJour = valeurs; return chaine }
    chaine.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => {
      if (miseAJour) {
        etat.misesAJourDevis.push({ valeurs: miseAJour, filtres: { ...filtres } })
        return Promise.resolve({ data: etat.lignesLiees, error: null }).then(ok, ko)
      }
      if (table === 'factures' && rattaches) return Promise.resolve({ data: etat.liensFactures, error: null }).then(ok, ko)
      if (table !== 'devis') return Promise.resolve({ data: [], error: null }).then(ok, ko)
      if (rattaches) return Promise.resolve({ data: etat.liens, error: null }).then(ok, ko)
      if (etat.sansRawData && colonnes.includes('raw_data')) {
        return Promise.resolve({ data: null, error: { message: 'column devis.raw_data does not exist' } }).then(ok, ko)
      }
      // Sans raw_data, la base ne rend que les colonnes demandées : le lieu tiré du contenu disparaît. De même pour
      // l'obra du devis (chantier_id), rendue seulement si elle est demandée.
      const avecLieu = colonnes.includes('raw_data')
        ? etat.devis
        : etat.devis.map(({ lieu_intervention: _l, adresse_client_devis: _a, ...reste }) => reste)
      const lignes = colonnes.includes('chantier_id') ? avecLieu : avecLieu.map(({ chantier_id: _c, ...reste }) => reste)
      return Promise.resolve({ data: lignes, error: null }).then(ok, ko)
    }
    return chaine
  }
  return {
    supabase: {
      from: requete,
      auth: {
        getSession: async () => ({ data: { session: null } }),
        getUser: async () => ({ data: { user: { id: 'u1' } } }),
      },
    },
  }
})
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/documents/societe-client', () => ({
  lireDocumentsDesChantiers: etat.lireDocumentsDesChantiers,
  lierDevisAuChantierSociete: etat.lierDevisAuChantierSociete,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
// Fenêtre « Documents pour l'équipe » (18/12/2026) : ses appels réseau sont simulés.
vi.mock('@/components/dashboard/btp/documents-obra/api-documents-obra', () => ({
  listerDocumentsObra: vi.fn(async () => ({ ok: true, disponible: true, documents: [] })),
  deposerDocumentObra: vi.fn(),
  retirerDocumentObra: vi.fn(),
  telechargerDocumentObra: vi.fn(),
  ouvrirDocumentObra: vi.fn(),
}))

import { toast } from 'sonner'
import { geocoderAdresse } from '@/lib/btp/geocodage'
import { MeteoChantierSection } from '@/components/dashboard/btp/MeteoChantierSection'
import { ChantiersBTPV2 } from '@/components/dashboard/ChantiersBTPV2'
import * as documentsObra from '@/components/dashboard/btp/documents-obra/api-documents-obra'

const DEVIS_LILAS = {
  id: 'd-lilas', numero: 'DEV-2026-001', client_name: 'Mme Durand', client_address: null, created_at: '2026-11-20T10:00:00Z',
  status: 'envoye', total_ht_cents: 1_250_000, items: [{ description: 'Ravalement de façade' }],
  lieu_intervention: 'Résidence Le Mail, 15 rue des Lilas, 13001 Marseille', adresse_client_devis: '3 av. du Prado, 13008 Marseille',
}
const BROUILLON_LYON = {
  id: 'd-lyon', numero: null, client_name: 'M. Petit', client_address: null, created_at: '2026-11-19T10:00:00Z',
  status: 'brouillon', total_ht_cents: 0, items: [], lieu_intervention: '', adresse_client_devis: '8 rue Neuve, 69003 Lyon',
}
// Adresse du client composée par le formulaire sans rue, code postal ni ville : le pays seul.
const SANS_ADRESSE = {
  id: 'd-vide', numero: 'DEV-2026-002', client_name: 'Société X', client_address: null, created_at: '2026-11-18T10:00:00Z',
  status: 'envoye', total_ht_cents: 0, items: [], lieu_intervention: null, adresse_client_devis: 'Portugal',
}

let appels: string[]
const hote = (adresse: string) => new URL(adresse, 'http://localhost').hostname
const previsions = () => appels.filter(a => hote(a) === 'api.open-meteo.com')

beforeEach(() => {
  appels = []
  etat.chantiers = []
  etat.devis = [DEVIS_LILAS, BROUILLON_LYON, SANS_ADRESSE]
  etat.liens = []
  etat.liensFactures = []
  etat.selections = []
  etat.sansRawData = false
  etat.geocodage = { latitude: 43.3, longitude: 5.38, precise: true }
  etat.modifications = []
  etat.locale = 'fr'
  etat.lignesLiees = [{ id: 'd-lilas' }]
  etat.misesAJourDevis = []
  etat.ajoutRefuse = false
  etat.lireDocumentsDesChantiers.mockReset().mockResolvedValue({ ok: true, valeur: { devis: [], factures: [] } })
  etat.lierDevisAuChantierSociete.mockReset().mockResolvedValue({ ok: true, valeur: true })
  localStorage.clear()
  vi.mocked(geocoderAdresse).mockClear()
  for (const f of Object.values(toast)) vi.mocked(f).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const adresse = String(url)
    appels.push(adresse)
    if (adresse.startsWith('/api/btp')) return new Response(JSON.stringify({ membres: [] }))
    return new Response(JSON.stringify({
      daily: { time: ['2026-11-24'], temperature_2m_max: [15], temperature_2m_min: [8], precipitation_sum: [0], wind_speed_10m_max: [10], weather_code: [1] },
    }))
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// ═══ Météo chantiers ═══

const ouvrirChoixMeteo = async (nom: RegExp | string = 'Importer une adresse depuis un devis') => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: new RegExp(nom) })) })
  return screen.findByRole('combobox')
}

describe('Météo chantiers — importer une adresse depuis un devis', () => {
  it('liste les devis qui ont un lieu (lieu d’intervention, sinon adresse du client) ; le lieu choisi reçoit ses prévisions', async () => {
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    const liste = await ouvrirChoixMeteo()
    const options = within(liste).getAllByRole('option').map(o => o.textContent)
    expect(options).toEqual([
      '— Sélectionner un devis —',
      'DEV-2026-001 · Mme Durand · Résidence Le Mail, 15 rue des Lilas, 13001 Marseille',
      'Brouillon · M. Petit · 8 rue Neuve, 69003 Lyon (adresse du client)',
    ])
    expect(etat.selections[0]).toContain('lieu_intervention:raw_data->>interventionAddress')

    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lilas' } }) })
    await waitFor(() => expect(previsions()).toHaveLength(1))
    expect(geocoderAdresse).toHaveBeenCalledWith(
      expect.objectContaining({ adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' }), 'FR')
    expect(previsions()[0]).toContain('latitude=43.3')
    expect(await screen.findByText(/Devis DEV-2026-001 · Mme Durand/)).toBeTruthy()
    expect(screen.getByText('Lieux d’intervention des devis')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Météo ajoutée pour le lieu du devis DEV-2026-001.')

    // Gardé sur l'appareil ; rien n'est écrit dans les chantiers.
    expect(JSON.parse(localStorage.getItem('vitfix_btp_meteo_devis_art-1') ?? '[]')).toEqual([
      { devisId: 'd-lilas', numero: 'DEV-2026-001', client: 'Mme Durand', lieu: 'Résidence Le Mail, 15 rue des Lilas, 13001 Marseille', source: 'intervention' },
    ])
    expect(etat.modifications).toEqual([])
  })

  it('les indicateurs comptent les chantiers seulement', async () => {
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    const liste = await ouvrirChoixMeteo()
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lilas' } }) })
    expect(await screen.findByText('Pas d\'impact météo prévu cette semaine.')).toBeTruthy()
    const kpi = screen.getByText('Chantiers OK').parentElement as HTMLElement
    expect(within(kpi).getByText('0')).toBeTruthy()
  })

  it('lieu importé sur une page encore vide : un seul chargement de ses prévisions (pas de doublon avec le chargement automatique)', async () => {
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    const liste = await ouvrirChoixMeteo()
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lilas' } }) })
    await waitFor(() => expect(previsions()).toHaveLength(1))
    await act(async () => { await new Promise(r => setTimeout(r, 700)) })
    expect(previsions()).toHaveLength(1)
    expect(geocoderAdresse).toHaveBeenCalledTimes(1)
  })

  it('première visite avec des lieux gardés : « Chargement », jamais « indisponibles » avant un essai', async () => {
    localStorage.setItem('vitfix_btp_meteo_devis_art-1', JSON.stringify([
      { devisId: 'd-lilas', numero: 'DEV-2026-001', client: 'Mme Durand', lieu: 'Résidence Le Mail, 15 rue des Lilas, 13001 Marseille', source: 'intervention' },
    ]))
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    expect(screen.queryByText(/Prévisions indisponibles/)).toBeNull()
    expect(screen.getAllByText('Chargement des prévisions météo...').length).toBeGreaterThan(0)
    expect(await screen.findByText('Pas d\'impact météo prévu cette semaine.')).toBeTruthy()
  })

  it('« Actualiser » ferme la liste des devis (un import ne croise pas un rechargement complet)', async () => {
    etat.chantiers = [{ id: 'c-villa', titre: 'Villa', adresse: '1 rue des Pins', codePostal: '13008', ville: 'Marseille', statut: 'En cours' }]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    await waitFor(() => expect(previsions()).toHaveLength(1), { timeout: 4000 })
    await screen.findByRole('button', { name: 'Actualiser' })
    await ouvrirChoixMeteo()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Actualiser' })) })
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('lieux gardés : rechargés avec les chantiers à la visite suivante ; ✕ retire le lieu, de l’écran et de l’appareil', async () => {
    localStorage.setItem('vitfix_btp_meteo_devis_art-1', JSON.stringify([
      { devisId: 'd-lilas', numero: 'DEV-2026-001', client: 'Mme Durand', lieu: 'Résidence Le Mail, 15 rue des Lilas, 13001 Marseille', source: 'intervention' },
    ]))
    etat.chantiers = [{ id: 'c-villa', titre: 'Villa', adresse: '1 rue des Pins', codePostal: '13008', ville: 'Marseille', statut: 'En cours' }]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    await waitFor(() => expect(previsions()).toHaveLength(2), { timeout: 4000 })
    expect(await screen.findByText(/Devis DEV-2026-001 · Mme Durand/)).toBeTruthy()
    expect(screen.getByText(/🏗️ Villa/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Retirer ce lieu de la météo' }))
    expect(screen.queryByText(/Devis DEV-2026-001/)).toBeNull()
    expect(screen.getByText(/🏗️ Villa/)).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('vitfix_btp_meteo_devis_art-1') ?? 'null')).toEqual([])
  })

  it('lieu introuvable : la carte reste, avec son bouton ✕, pour pouvoir le retirer', async () => {
    etat.geocodage = null
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    const liste = await ouvrirChoixMeteo()
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lyon' } }) })
    expect(await screen.findByText(/Prévisions indisponibles pour ce lieu \(adresse introuvable ou service météo injoignable\)/, {}, { timeout: 4000 })).toBeTruthy()
    expect(toast.success).toHaveBeenCalledWith('Météo ajoutée pour le lieu du devis brouillon. Pas de lieu d’intervention sur ce devis : c’est l’adresse du client.')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer ce lieu de la météo' }))
    expect(screen.queryByText(/Prévisions indisponibles pour ce lieu/)).toBeNull()
  })

  it('base sans colonne raw_data : la liste se rabat sur l’ancienne colonne client_address', async () => {
    etat.sansRawData = true
    etat.devis = [{ ...SANS_ADRESSE, client_address: '2 place Bellecour, 69002 Lyon' }]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    const liste = await ouvrirChoixMeteo()
    expect(within(liste).getAllByRole('option').map(o => o.textContent)).toContain('DEV-2026-002 · Société X · 2 place Bellecour, 69002 Lyon (adresse du client)')
    expect(etat.selections).toHaveLength(2)
    // client_address n'est demandée qu'au repli : absente de la base, elle ne ferait pas échouer la lecture principale.
    expect(etat.selections[0]).not.toContain('client_address')
    expect(etat.selections[1]).not.toContain('raw_data')
    expect(etat.selections[1]).toContain('client_address')
  })

  it('aucun devis avec un lieu : message, pas de liste', async () => {
    etat.devis = [SANS_ADRESSE]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Importer une adresse depuis un devis/ })) })
    expect(await screen.findByText('Aucun devis avec un lieu d’intervention ou une adresse du client.')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('en portugais : textes portugais, géocodage au Portugal', async () => {
    etat.devis = [{ ...DEVIS_LILAS, id: 'd-porto', numero: 'ORC-0012', client_name: 'Sr. Silva', lieu_intervention: 'Rua de Santa Catarina 123, 4000-447 Porto' }]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt />)
    const liste = await ouvrirChoixMeteo('Importar morada de um orçamento')
    expect(within(liste).getAllByRole('option')[0].textContent).toBe('Selecionar um orçamento...')
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-porto' } }) })
    await waitFor(() => expect(previsions()).toHaveLength(1))
    expect(geocoderAdresse).toHaveBeenCalledWith(
      expect.objectContaining({ adresse: 'Rua de Santa Catarina 123', codePostal: '4000-447', ville: 'Porto' }), 'PT')
    expect(await screen.findByText(/Orçamento ORC-0012 · Sr\. Silva/)).toBeTruthy()
    expect(screen.getByText('Locais de intervenção dos orçamentos')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retirar este local da meteorologia' })).toBeTruthy()
  })
})

// ═══ Fiche chantier ═══

const artisan = { id: 'art-1', user_id: 'u1' } as unknown as React.ComponentProps<typeof ChantiersBTPV2>['artisan']

const champs = () => ({
  adresse: (screen.getByPlaceholderText('N°, rue...') as HTMLInputElement).value,
  codePostal: (screen.getByPlaceholderText('13001') as HTMLInputElement).value,
  ville: (screen.getByPlaceholderText('Marseille, Lyon...') as HTMLInputElement).value,
})
const boutonAdresse = () => screen.getByRole('button', { name: /Importer l’adresse depuis un devis/ })
const enregistrer = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ })) }) }

const nouvelleFiche = async () => {
  render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
  await waitFor(() => expect(boutonAdresse()).toHaveProperty('disabled', false))
}

const VILLA = {
  id: 'c-villa', titre: 'Villa', client: 'Mme Durand', adresse: '1 rue des Pins', ville: 'Marseille', codePostal: '13008',
  dateDebut: '2026-11-01', dateFin: '2026-12-15', budget: '12000', statut: 'En cours', description: '', equipe: '',
  latitude: 43.2504, longitude: 5.3801, geoRayonM: 50, devis_id: null, membres_ids: [],
}
const modifier = async (chantier: Record<string, unknown>) => {
  etat.chantiers = [chantier]
  render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Modifier' })) })
  await waitFor(() => expect(boutonAdresse()).toHaveProperty('disabled', false))
}

describe('fiche chantier — adresse reprise d’un devis', () => {
  it('import d’un devis à la création : le lieu d’intervention en rue, code postal et ville (plus l’adresse du client)', async () => {
    await nouvelleFiche()
    const liste = screen.getByDisplayValue('— Sélectionner un devis —')
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lilas' } }) })
    expect(champs()).toEqual({ adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' })
    expect(geocoderAdresse).toHaveBeenLastCalledWith({ adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' }, 'FR')
    expect(screen.getByText(/GPS : 43\.30000, 5\.38000/)).toBeTruthy()
    expect(toast.success).toHaveBeenCalledWith('Adresse reprise du devis DEV-2026-001.')
  })

  it('second devis importé, sans lieu : l’adresse et la position du premier partent (ce ne sont pas celles de ce devis)', async () => {
    await nouvelleFiche()
    await act(async () => { fireEvent.change(screen.getByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-lilas' } }) })
    expect(screen.getByText(/GPS : 43\.30000/)).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-vide' } }) })
    expect(champs()).toEqual({ adresse: '', codePostal: '', ville: '' })
    expect(screen.queryByText(/GPS : /)).toBeNull()
    expect(toast.warning).toHaveBeenCalledWith('Ce devis n’a ni lieu d’intervention ni adresse du client : indiquez l’adresse du chantier.')
  })

  it('adresse du premier devis retouchée à la main, puis second devis sans lieu : la retouche reste', async () => {
    await nouvelleFiche()
    await act(async () => { fireEvent.change(screen.getByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-lilas' } }) })
    fireEvent.change(screen.getByPlaceholderText('N°, rue...'), { target: { value: 'Résidence Le Mail, bât. C, 15 rue des Lilas' } })
    await act(async () => { fireEvent.change(screen.getByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-vide' } }) })
    expect(champs()).toEqual({ adresse: 'Résidence Le Mail, bât. C, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' })
  })

  it('import d’un devis sans aucune adresse (adresse du client réduite au pays) : l’adresse tapée à la main reste, avec un avertissement', async () => {
    await nouvelleFiche()
    fireEvent.change(screen.getByPlaceholderText('N°, rue...'), { target: { value: '4 rue Haute' } })
    await act(async () => { fireEvent.change(screen.getByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-vide' } }) })
    expect(champs().adresse).toBe('4 rue Haute')
    expect(toast.warning).toHaveBeenCalledWith('Ce devis n’a ni lieu d’intervention ni adresse du client : indiquez l’adresse du chantier.')
  })

  it('bouton à côté de l’adresse, sans devis rattaché : la liste des devis à lieu s’ouvre ; seule l’adresse est reprise', async () => {
    await nouvelleFiche()
    fireEvent.change(screen.getByPlaceholderText('ex: Immeuble R+3 — Gros oeuvre'), { target: { value: 'Mon titre' } })
    await act(async () => { fireEvent.click(boutonAdresse()) })
    const liste = screen.getByRole('combobox', { name: 'Devis dont reprendre l’adresse' })
    expect(within(liste).getAllByRole('option').map(o => o.textContent)).toEqual([
      '— Sélectionner un devis —',
      'DEV-2026-001 · Mme Durand · Résidence Le Mail, 15 rue des Lilas, 13001 Marseille',
      'Brouillon · M. Petit · 8 rue Neuve, 69003 Lyon (adresse du client)',
    ])
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lyon' } }) })
    expect(champs()).toEqual({ adresse: '8 rue Neuve', codePostal: '69003', ville: 'Lyon' })
    expect((screen.getByPlaceholderText('ex: Immeuble R+3 — Gros oeuvre') as HTMLInputElement).value).toBe('Mon titre')
    expect(screen.queryByRole('combobox', { name: 'Devis dont reprendre l’adresse' })).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Adresse reprise du devis brouillon. Pas de lieu d’intervention sur ce devis : c’est l’adresse du client. Vérifiez-la, puis utilisez le bouton GPS.')
    // L'adresse du client (peut-être un siège) n'est pas géocodée d'office : la position déclencherait le pointage.
    expect(geocoderAdresse).not.toHaveBeenCalled()
    expect(screen.queryByText(/GPS : /)).toBeNull()
  })

  it('modification d’un chantier qui a déjà une adresse : la liste s’ouvre, devis rattaché en tête ; la position enregistrée n’est remplacée qu’avec l’accord du gérant', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await modifier({ ...VILLA, devis_id: 'd-lilas' })
    await act(async () => { fireEvent.click(boutonAdresse()) })
    expect(champs()).toEqual({ adresse: '1 rue des Pins', codePostal: '13008', ville: 'Marseille' })
    const liste = screen.getByRole('combobox', { name: 'Devis dont reprendre l’adresse' })
    expect(within(liste).getAllByRole('option')[1].textContent).toBe('★ Rattaché · DEV-2026-001 · Mme Durand · Résidence Le Mail, 15 rue des Lilas, 13001 Marseille')
    await act(async () => { fireEvent.change(liste, { target: { value: 'd-lilas' } }) })
    expect(champs()).toEqual({ adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' })
    // Comme une adresse corrigée à la main : pas de géocodage, la position enregistrée reste jusqu'à l'enregistrement.
    expect(geocoderAdresse).not.toHaveBeenCalled()
    expect(screen.getByText(/GPS : 43\.25040, 5\.38010/)).toBeTruthy()
    await enregistrer()
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(etat.modifications).toEqual([{
      id: 'c-villa', changes: { adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001' },
    }])
  })

  const SANS_ADRESSE_NI_POSITION = { ...VILLA, adresse: '', codePostal: '', ville: '', latitude: null, longitude: null }

  it('chantier sans adresse rattaché à un seul devis (créé depuis ce devis) : un clic reprend son lieu, géocodé tout de suite', async () => {
    await modifier({ ...SANS_ADRESSE_NI_POSITION, devis_id: 'd-lilas' })
    await act(async () => { fireEvent.click(boutonAdresse()) })
    expect(screen.queryByRole('combobox', { name: 'Devis dont reprendre l’adresse' })).toBeNull()
    expect(champs()).toEqual({ adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' })
    expect(geocoderAdresse).toHaveBeenLastCalledWith({ adresse: 'Résidence Le Mail, 15 rue des Lilas', codePostal: '13001', ville: 'Marseille' }, 'FR')
    expect(screen.getByText(/GPS : 43\.30000, 5\.38000/)).toBeTruthy()
  })

  it('chantier sans adresse lié à un seul devis par le bouton Lier (chantier_id du devis) : un clic reprend son lieu', async () => {
    etat.liens = [{ id: 'd-lyon', numero: null, client_name: 'M. Petit', total_ht_cents: 0, status: 'brouillon', chantier_id: 'c-villa' }]
    await modifier(SANS_ADRESSE_NI_POSITION)
    await act(async () => { fireEvent.click(boutonAdresse()) })
    expect(champs()).toEqual({ adresse: '8 rue Neuve', codePostal: '69003', ville: 'Lyon' })
  })

  it('aucun devis avec une adresse : avertissement, pas de liste', async () => {
    etat.devis = [SANS_ADRESSE]
    await nouvelleFiche()
    await act(async () => { fireEvent.click(boutonAdresse()) })
    expect(toast.warning).toHaveBeenCalledWith('Aucun devis avec un lieu d’intervention ou une adresse du client.')
    expect(screen.queryByRole('combobox', { name: 'Devis dont reprendre l’adresse' })).toBeNull()
  })

  it('en portugais : libellés portugais et découpage d’une morada portuguesa', async () => {
    etat.locale = 'pt'
    etat.devis = [{ ...DEVIS_LILAS, id: 'd-porto', numero: 'ORC-0012', client_name: 'Sr. Silva', lieu_intervention: 'Rua de Santa Catarina 123, 4000-447 Porto' }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nova obra/ })) })
    const bouton = screen.getByRole('button', { name: /Importar morada de um orçamento/ })
    await waitFor(() => expect(bouton).toHaveProperty('disabled', false))
    await act(async () => { fireEvent.click(bouton) })
    await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Orçamento cuja morada importar' }), { target: { value: 'd-porto' } }) })
    expect((screen.getByPlaceholderText('Rua, n.º...') as HTMLInputElement).value).toBe('Rua de Santa Catarina 123')
    expect((screen.getByPlaceholderText('4000-123') as HTMLInputElement).value).toBe('4000-447')
    expect((screen.getByPlaceholderText('Porto, Lisboa...') as HTMLInputElement).value).toBe('Porto')
    expect(geocoderAdresse).toHaveBeenLastCalledWith(expect.objectContaining({ ville: 'Porto' }), 'PT')
    expect(toast.success).toHaveBeenCalledWith('Morada importada do orçamento ORC-0012.')
  })
})

// ═══ « Lier un devis » : jamais un succès muet (26/11/2026) ═══
// Pour un compte invité, la mise à jour partait du navigateur, où la RLS de devis filtre sans erreur : l'écran annonçait
// « Devis lié au chantier » et rien n'avait changé. Il passe par le serveur ; le titulaire vérifie qu'une ligne a changé.

const lierLePremierDevis = async (compte: typeof artisan) => {
  etat.chantiers = [VILLA]
  render(<ChantiersBTPV2 artisan={compte} orgRole="pro_societe" />)
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Lier un devis/ })) })
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /DEV-2026-001/ })) })
}

const INVITE = { id: 'compte-du-salarie', user_id: 'compte-du-gerant', fiche_societe_id: 'fiche-de-la-societe' } as unknown as typeof artisan

describe('« Lier un devis » à un chantier', () => {
  it('titulaire : une mise à jour qui ne touche aucune ligne est un échec, pas « Devis lié au chantier »', async () => {
    etat.lignesLiees = []
    await lierLePremierDevis(artisan)
    expect(toast.error).toHaveBeenCalledWith('Erreur lors de la liaison')
    expect(toast.success).not.toHaveBeenCalledWith('Devis lié au chantier')
  })

  it('titulaire : la ligne a changé, la liaison est annoncée', async () => {
    await lierLePremierDevis(artisan)
    expect(toast.success).toHaveBeenCalledWith('Devis lié au chantier')
  })

  it('compte invité : les devis de la société viennent du serveur, et la liaison y part', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [DEVIS_LILAS], factures: [] } })
    await lierLePremierDevis(INVITE)
    expect(etat.lierDevisAuChantierSociete).toHaveBeenCalledWith('d-lilas', 'c-villa')
    expect(toast.success).toHaveBeenCalledWith('Devis lié au chantier')
    // Rien n'a été lu ni écrit depuis le navigateur, où la RLS ne lui rend aucun devis.
    expect(etat.selections).toEqual([])
  })

  it('compte invité : la Météo propose les devis de la société, lus par le serveur', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [DEVIS_LILAS, SANS_ADRESSE], factures: [] } })
    render(<MeteoChantierSection userId="compte-du-salarie" authUserId="compte-du-gerant" isPt={false} devisParLeServeur />)
    const liste = await ouvrirChoixMeteo()
    expect(within(liste).getAllByRole('option').map(o => o.textContent)).toEqual([
      '— Sélectionner un devis —',
      'DEV-2026-001 · Mme Durand · Résidence Le Mail, 15 rue des Lilas, 13001 Marseille',
    ])
    expect(etat.selections).toEqual([])
  })

  it('compte invité refusé par le serveur : le motif s’affiche, pas de succès', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [DEVIS_LILAS], factures: [] } })
    etat.lierDevisAuChantierSociete.mockResolvedValue({ ok: false, code: 'aucun_droit_liaison', message: 'refus' })
    await lierLePremierDevis(INVITE)
    expect(toast.error).toHaveBeenCalledWith("Votre rôle dans l'entreprise ne permet pas de lier un devis à un chantier.")
    expect(toast.success).not.toHaveBeenCalledWith('Devis lié au chantier')
  })

  // Relecture du 26/11/2026 : la lecture du montage servait à chaque ouverture de « Nouveau chantier », échec compris,
  // et un devis créé entre-temps par le gérant n'était pas proposé.
  it('compte invité : chaque ouverture de « Nouveau chantier » relit les devis de la société', async () => {
    render(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" />)
    await waitFor(() => expect(etat.lireDocumentsDesChantiers).toHaveBeenCalledTimes(1))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    await waitFor(() => expect(etat.lireDocumentsDesChantiers).toHaveBeenCalledTimes(2))
  })

  it('compte invité : une lecture en échec se dit, et l’ouverture suivante réessaie', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValueOnce({ ok: false, code: 'lecture_impossible', message: 'illisible' })
    render(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" />)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Les documents de la société sont momentanément illisibles. Réessayez dans un instant.',
      { id: 'chantiers-documents-societe' },
    ))
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [DEVIS_LILAS], factures: [] } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    expect(await screen.findByRole('option', { name: /DEV-2026-001/ })).toBeTruthy()
  })

  const MESSAGE_ILLISIBLE = 'Les documents de la société sont momentanément illisibles. Réessayez dans un instant.'
  const ILLISIBLE = { ok: false, code: 'lecture_impossible', message: 'illisible' }

  it('compte invité : une lecture en échec n’est pas gardée, le chargement suivant la refait sans clic', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValueOnce(ILLISIBLE)
    const { rerender } = render(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" />)
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    // Les réglages de la société arrivent après le montage : le chargement des devis repart, sans relecture demandée.
    etat.reglages = { settings: { ...etat.reglages.settings } }
    rerender(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" />)
    await waitFor(() => expect(etat.lireDocumentsDesChantiers).toHaveBeenCalledTimes(2))
  })

  it('compte invité : un échec à l’ouverture de « Nouveau chantier » se dit aussi', async () => {
    render(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" />)
    await waitFor(() => expect(etat.lireDocumentsDesChantiers).toHaveBeenCalledTimes(1))
    etat.lireDocumentsDesChantiers.mockResolvedValueOnce(ILLISIBLE)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE_ILLISIBLE, { id: 'chantiers-documents-societe' }))
  })

  it('compte invité : après une liaison, une relecture des documents liés en échec se dit', async () => {
    const lus = { ok: true, valeur: { devis: [DEVIS_LILAS], factures: [] } }
    // Montage (lecture partagée), « Lier un devis », puis la relecture des documents liés après la liaison.
    etat.lireDocumentsDesChantiers.mockResolvedValueOnce(lus).mockResolvedValueOnce(lus).mockResolvedValueOnce(ILLISIBLE)
    await lierLePremierDevis(INVITE)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Devis lié au chantier'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE_ILLISIBLE, { id: 'chantiers-documents-societe' }))
  })

  it('salarié sans droit sur les devis : son écran s’ouvre sans message d’échec', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: false, code: 'aucun_droit', message: 'refus' })
    render(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" lectureSeule />)
    await waitFor(() => expect(etat.lireDocumentsDesChantiers).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })
    expect(toast.error).not.toHaveBeenCalled()
  })
})

// ═══ Documents pour l'équipe (18/12/2026) ═══
// Demande de Frédéric du 18/12/2026 : la direction dépose, par obra, les documents de l'équipe (matériaux à acheter,
// planning, fiches techniques), que les salariés affectés lisent dans l'appli Vitfix Equipa. Le bouton est réservé
// aux comptes qui modifient les obras (comme « Lier un devis ») ; la fenêtre n'est montée qu'une fois ouverte.
describe('« Documents pour l’équipe » d’une obra', () => {
  it('gestion : le bouton est à côté de « Lier un devis » et ouvre la fenêtre de cette obra', async () => {
    vi.mocked(documentsObra.listerDocumentsObra).mockClear()
    etat.chantiers = [VILLA]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    const bouton = await screen.findByRole('button', { name: 'Documents pour l’équipe' })
    expect(bouton.getAttribute('type')).toBe('button')
    expect(bouton.parentElement?.contains(screen.getByRole('button', { name: /Lier un devis/ }))).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(documentsObra.listerDocumentsObra).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(bouton) })
    expect(await screen.findByRole('dialog', { name: 'Documents pour l’équipe : Villa' })).toBeTruthy()
    expect(documentsObra.listerDocumentsObra).toHaveBeenCalledWith('c-villa')
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('lecture seule (salarié de terrain) : aucun bouton', async () => {
    etat.chantiers = [VILLA]
    render(<ChantiersBTPV2 artisan={INVITE} orgRole="pro_societe" lectureSeule />)
    await waitFor(() => expect(etat.lireDocumentsDesChantiers).toHaveBeenCalled())
    expect((await screen.findAllByText(/Villa/)).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Documents pour l’équipe' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Lier un devis/ })).toBeNull()
  })
})

// ═══ Salarié de terrain : consultation seulement (25/11/2026) ═══
// « Les salariés doivent uniquement recevoir les alertes météo, le chantier qui les concerne, et surtout le
// pointage » : la page passe importDevis={false} à la Météo et lectureSeule à l'écran des chantiers.

// Demande de Frédéric du 28/11/2026 : une obra créée par « Importar orçamento » est rattachée à son devis. chantiers_btp
// n'a pas de colonne devis_id en production : sans ce rattachement (devis.chantier_id), l'obra ne connaissait pas son
// devis (Gantt, documents liés, rentabilité), et la pastille « Devis » de la liste ne s'affichait jamais.
describe('obra créée depuis un devis — le devis lui est rattaché', () => {
  const creer = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Créer le chantier/ })) }) }
  const creerDepuis = async (devisId: string, compte: typeof artisan = artisan) => {
    render(<ChantiersBTPV2 artisan={compte} orgRole="pro_societe" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    const liste = await screen.findByDisplayValue('— Sélectionner un devis —')
    await act(async () => { fireEvent.change(liste, { target: { value: devisId } }) })
    await creer()
  }

  it('titulaire : le devis importé est rattaché à l’obra créée, s’il est encore libre', async () => {
    await creerDepuis('d-lilas')
    await waitFor(() => expect(etat.misesAJourDevis).toHaveLength(1))
    expect(etat.misesAJourDevis[0]).toEqual({ valeurs: { chantier_id: 'c-neuf' }, filtres: { id: 'd-lilas', chantier_id: null } })
    expect(toast.success).toHaveBeenCalledWith('Devis DEV-2026-001 lié au chantier')
    // La lecture des devis à importer demande leur obra : un devis déjà rattaché ailleurs se reconnaît.
    const lecturesImport = etat.selections.filter(c => c.includes('items'))
    expect(lecturesImport.length).toBeGreaterThan(0)
    expect(lecturesImport.every(c => c.includes('chantier_id'))).toBe(true)
    expect(screen.queryByRole('button', { name: /Créer le chantier/ })).toBeNull()
  })

  it('devis déjà rattaché à une autre obra : il y reste, l’obra est créée, un message le dit', async () => {
    etat.devis = [{ ...DEVIS_LILAS, chantier_id: 'c-autre' }]
    await creerDepuis('d-lilas')
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Le devis DEV-2026-001 est déjà lié à un autre chantier : il y reste lié.'))
    expect(etat.misesAJourDevis).toEqual([])
    expect(screen.queryByRole('button', { name: /Créer le chantier/ })).toBeNull()
  })

  it('titulaire : rattachement refusé (aucune ligne touchée) : l’obra est créée, l’avertissement renvoie à « Lier un devis »', async () => {
    etat.lignesLiees = []
    await creerDepuis('d-lilas')
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('Chantier créé, mais le devis DEV-2026-001 n’a pas été lié : utilisez « Lier un devis ».'))
    expect(toast.success).not.toHaveBeenCalledWith('Devis DEV-2026-001 lié au chantier')
    expect(screen.queryByRole('button', { name: /Créer le chantier/ })).toBeNull()
  })

  it('titulaire : devis rattaché ailleurs pendant la saisie (liste vieillie) : il y reste, et le message le dit', async () => {
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    await act(async () => { fireEvent.change(await screen.findByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-lilas' } }) })
    // Pendant la saisie, quelqu'un rattache DEV-2026-001 à une autre obra : l'écriture « si libre » ne touche rien.
    etat.devis = [{ ...DEVIS_LILAS, chantier_id: 'c-autre' }]
    etat.lignesLiees = []
    await creer()
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Le devis DEV-2026-001 est déjà lié à un autre chantier : il y reste lié.'))
    expect(etat.misesAJourDevis[0].filtres).toEqual({ id: 'd-lilas', chantier_id: null })
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('après le rattachement, les documents liés sont relus (pastille et liste de l’obra neuve)', async () => {
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    const lecturesLiees = () => etat.selections.filter(c => !c.includes('items') && c.includes('chantier_id')).length
    await waitFor(() => expect(lecturesLiees()).toBeGreaterThan(0))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    await act(async () => { fireEvent.change(await screen.findByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-lilas' } }) })
    const avant = lecturesLiees()
    await creer()
    await waitFor(() => expect(lecturesLiees()).toBe(avant + 1))
  })

  it('brouillon sans numéro : message sans numéro vide ni double espace', async () => {
    etat.lignesLiees = [{ id: 'd-lyon' }]
    await creerDepuis('d-lyon')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Devis lié au chantier'))
  })

  it('en portugais : le message de rattachement', async () => {
    etat.locale = 'pt'
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nova obra/ })) })
    const optionImport = await waitFor(() => {
      const option = document.querySelector('option[value="d-lilas"]')
      expect(option).toBeTruthy()
      return option as HTMLOptionElement
    })
    await act(async () => { fireEvent.change(optionImport.closest('select')!, { target: { value: 'd-lilas' } }) })
    // Liste vide : un second « Criar obra » invite à créer la première ; celui de la fenêtre est le dernier.
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /Criar obra/ }).at(-1)!) })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Orçamento DEV-2026-001 associado à obra'))
  })

  it('compte invité : le rattachement passe par le serveur, seulement si le devis est libre', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [{ ...DEVIS_LILAS, chantier_id: null }], factures: [] } })
    await creerDepuis('d-lilas', INVITE)
    await waitFor(() => expect(etat.lierDevisAuChantierSociete).toHaveBeenCalledWith('d-lilas', 'c-neuf', { seulementSiLibre: true }))
    expect(etat.misesAJourDevis).toEqual([])
    expect(toast.success).toHaveBeenCalledWith('Devis DEV-2026-001 lié au chantier')
  })

  it('compte invité : devis rattaché ailleurs entre-temps (refus devis_deja_rattache du serveur) : il y reste', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [DEVIS_LILAS], factures: [] } })
    etat.lierDevisAuChantierSociete.mockResolvedValue({ ok: false, message: 'refus', code: 'devis_deja_rattache' })
    await creerDepuis('d-lilas', INVITE)
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Le devis DEV-2026-001 est déjà lié à un autre chantier : il y reste lié.'))
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('compte invité refusé par le serveur : son motif, sans renvoi vers « Lier un devis » qu’il interdit', async () => {
    etat.lireDocumentsDesChantiers.mockResolvedValue({ ok: true, valeur: { devis: [DEVIS_LILAS], factures: [] } })
    etat.lierDevisAuChantierSociete.mockResolvedValue({ ok: false, message: 'refus', code: 'aucun_droit_liaison' })
    await creerDepuis('d-lilas', INVITE)
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Chantier créé, mais le devis DEV-2026-001 n’a pas été lié. Votre rôle dans l\'entreprise ne permet pas de lier un devis à un chantier.'))
  })

  it('obra créée sans devis importé, ou création en échec : aucun rattachement', async () => {
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    fireEvent.change(screen.getByPlaceholderText('ex: Immeuble R+3 — Gros oeuvre'), { target: { value: 'Obra à la main' } })
    await creer()
    expect(etat.misesAJourDevis).toEqual([])

    etat.ajoutRefuse = true
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nouveau chantier/ })) })
    await act(async () => { fireEvent.change(await screen.findByDisplayValue('— Sélectionner un devis —'), { target: { value: 'd-lilas' } }) })
    await creer()
    expect(etat.misesAJourDevis).toEqual([])
    expect(etat.lierDevisAuChantierSociete).not.toHaveBeenCalled()
    // La fenêtre reste ouverte pour réessayer.
    expect(screen.getByRole('button', { name: /Créer le chantier/ })).toBeTruthy()
  })

  it('pastille « Devis » de la liste : un devis rattaché à l’obra (chantier_id), et plus le devis_id que la base n’a pas', async () => {
    // « En attente » : une obra « En cours » dont la fin est passée prend « ⚠️ » dans son titre (dépendrait du jour).
    const enAttente = { ...VILLA, statut: 'En attente' }
    etat.chantiers = [enAttente, { ...enAttente, id: 'c-mas', titre: 'Mas', devis_id: 'd-lyon' }]
    etat.liens = [{ id: 'd-lilas', numero: 'DEV-2026-001', client_name: 'Mme Durand', total_ht_cents: 1_250_000, status: 'envoye', chantier_id: 'c-villa' }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    const pastilleDe = (titre: string) => {
      const ligne = screen.getAllByRole('row').find(r => within(r).queryByText(titre, { selector: 'span' }))
      return ligne ? [...ligne.querySelectorAll('.v5-badge-blue, .v22-tag-blue')].map(b => b.textContent?.trim()) : null
    }
    await waitFor(() => expect(pastilleDe('Villa')).toEqual(['Devis']))
    expect(pastilleDe('Mas')).toEqual([])
  })
})

// Décision de Frédéric du 29/11/2026 : supprimer une obra délie ses devis (app/api/btp). La confirmation le dit, et
// seulement quand l'obra a des devis liés.
describe('supprimer une obra qui a des devis liés', () => {
  const confirmer = async (titre: string) => {
    const ligne = screen.getAllByRole('row').find(r => within(r).queryByText(titre, { selector: 'span' }))!
    await act(async () => { fireEvent.click(within(ligne).getByRole('button', { name: 'Supprimer' })) })
  }
  const avertissement = /Les devis liés seront déliés de ce chantier \(ils ne sont pas supprimés\)\./

  it('la confirmation dit que les devis seront déliés, pas supprimés ; rien de tel pour une obra sans devis', async () => {
    const enAttente = { ...VILLA, statut: 'En attente' }
    etat.chantiers = [enAttente, { ...enAttente, id: 'c-mas', titre: 'Mas' }]
    etat.liens = [{ id: 'd-lilas', numero: 'DEV-2026-001', client_name: 'Mme Durand', total_ht_cents: 1_250_000, status: 'envoye', chantier_id: 'c-villa' }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await waitFor(() => expect(document.querySelector('.v5-badge-blue, .v22-tag-blue')).toBeTruthy())

    await confirmer('Villa')
    expect(screen.getByText('Voulez-vous vraiment supprimer ce chantier ?')).toBeTruthy()
    expect(screen.getByText(avertissement)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✕' })) })

    await confirmer('Mas')
    expect(screen.getByText('Voulez-vous vraiment supprimer ce chantier ?')).toBeTruthy()
    expect(screen.queryByText(avertissement)).toBeNull()
  })

  it('une facture est liée aussi : pas de phrase sur les devis (la suppression sera refusée par la facture)', async () => {
    etat.chantiers = [{ ...VILLA, statut: 'En attente' }]
    etat.liens = [{ id: 'd-lilas', numero: 'DEV-2026-001', client_name: 'Mme Durand', total_ht_cents: 1_250_000, status: 'envoye', chantier_id: 'c-villa' }]
    etat.liensFactures = [{ id: 'f-1', numero: 'FACT-2026-001', client_name: 'Mme Durand', total_ht_cents: 1_250_000, status: 'envoyee', chantier_id: 'c-villa' }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await waitFor(() => expect(document.querySelector('.v5-badge-blue, .v22-tag-blue')).toBeTruthy())
    await confirmer('Villa')
    expect(screen.getByText('Voulez-vous vraiment supprimer ce chantier ?')).toBeTruthy()
    expect(screen.queryByText(avertissement)).toBeNull()
  })

  it('en portugais', async () => {
    etat.locale = 'pt'
    etat.chantiers = [{ ...VILLA, statut: 'En attente' }]
    etat.liens = [{ id: 'd-lilas', numero: 'DEV-2026-001', client_name: 'Mme Durand', total_ht_cents: 1_250_000, status: 'envoye', chantier_id: 'c-villa' }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await waitFor(() => expect(document.querySelector('.v5-badge-blue, .v22-tag-blue')).toBeTruthy())
    const ligne = screen.getAllByRole('row').find(r => within(r).queryByText('Villa', { selector: 'span' }))!
    await act(async () => { fireEvent.click(within(ligne).getByRole('button', { name: 'Eliminar' })) })
    expect(screen.getByText('Os orçamentos associados ficam desassociados desta obra (não são eliminados).')).toBeTruthy()
  })
})

describe('salarié de terrain — la météo de ses chantiers, sans import de devis', () => {
  it('ni bouton d’import, ni lieux de devis gardés sur l’appareil : seules les prévisions de ses chantiers', async () => {
    localStorage.setItem('vitfix_btp_meteo_devis_art-1', JSON.stringify([
      { devisId: 'd-lilas', numero: 'DEV-2026-001', client: 'Mme Durand', lieu: 'Résidence Le Mail, 15 rue des Lilas, 13001 Marseille', source: 'intervention' },
    ]))
    etat.chantiers = [{ id: 'c-villa', titre: 'Villa', adresse: '1 rue des Pins', codePostal: '13008', ville: 'Marseille', statut: 'En cours' }]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} importDevis={false} />)
    await waitFor(() => expect(previsions()).toHaveLength(1), { timeout: 4000 })
    expect(await screen.findByText(/🏗️ Villa/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Importer une adresse depuis un devis/ })).toBeNull()
    expect(screen.queryByText(/DEV-2026-001/)).toBeNull()
    expect(screen.queryByText('Lieux d’intervention des devis')).toBeNull()
    // Les lieux du gérant restent où ils sont : rien n'est effacé de l'appareil.
    expect(JSON.parse(localStorage.getItem('vitfix_btp_meteo_devis_art-1') ?? '[]')).toHaveLength(1)
  })

  it('sans droit sur les chantiers : aucun message ne l’invite à en créer ou à les compléter', async () => {
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt={false} importDevis={false} gestionChantiers={false} />)
    expect(await screen.findByText('Aucun chantier en cours ne vous est affecté : les prévisions de vos chantiers s’afficheront ici.')).toBeTruthy()
    expect(screen.queryByText(/Créez des chantiers/)).toBeNull()
  })

  it('chantier sans ville, sans droit sur les chantiers : la ville est à demander au responsable', async () => {
    etat.locale = 'pt'
    etat.chantiers = [{ id: 'c-villa', titre: 'Moradia', adresse: '', codePostal: '', ville: '', statut: 'En cours' }]
    render(<MeteoChantierSection userId="art-1" authUserId="u1" isPt importDevis={false} gestionChantiers={false} />)
    expect(await screen.findByText(/O seu responsável tem de indicar a cidade/)).toBeTruthy()
    expect(screen.queryByText(/Adicione a cidade/)).toBeNull()
  })
})

describe('salarié de terrain — ses chantiers en consultation', () => {
  // Date figée dans la période de VILLA (01/11 → 15/12/2026) : une fois la fin passée, la liste affiche à juste titre
  // « Villa ⚠️ » (chantier en retard), et ces cas décrivent un chantier en cours, pas un chantier en retard.
  // Seule la date est simulée : les attentes de l'affichage gardent leurs vraies minuteries.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T12:00:00'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('ni création, ni modification, ni suppression, ni statut modifiable, ni client, ni montant, ni devis liés', async () => {
    etat.chantiers = [VILLA]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" lectureSeule />)
    expect(await screen.findByText('Villa')).toBeTruthy()
    expect(screen.getByText('1 rue des Pins')).toBeTruthy()
    for (const nom of [/Nouveau chantier/, /^Modifier$/, /^Supprimer$/, /Lier un devis/, /Prolonger/]) {
      expect(screen.queryByRole('button', { name: nom })).toBeNull()
    }
    // Le statut se lit, il ne se change pas (seul reste le filtre de la liste).
    expect(screen.getAllByRole('combobox')).toHaveLength(1)
    expect(screen.getByText('En cours')).toBeTruthy()
    for (const texte of ['Client', 'Budget', 'Chef', 'Mme Durand', /12.?000/, /Marge/, 'Devis et factures liés', /Gestion de vos chantiers/]) {
      expect(screen.queryByText(texte)).toBeNull()
    }
    expect(screen.getByText('Vos chantiers — 1 actif(s)')).toBeTruthy()
  })

  it('aucun chantier affecté : un message, pas d’invitation à en créer un', async () => {
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" lectureSeule />)
    expect(await screen.findByText('Aucun chantier en cours ne vous est affecté. Si vous pensez que c’est une erreur, prévenez votre responsable.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Créer un chantier/ })).toBeNull()
  })

  it('en portugais : statut et message portugais', async () => {
    etat.locale = 'pt'
    etat.chantiers = [VILLA]
    const { unmount } = render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" lectureSeule />)
    expect(await screen.findByText('Em curso')).toBeTruthy()
    unmount()
    etat.chantiers = []
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" lectureSeule />)
    expect(await screen.findByText('Não lhe está atribuída nenhuma obra em curso. Se achar que é um erro, avise o seu responsável.')).toBeTruthy()
  })

  it('le gérant garde tout : création, modification, statut, budget et devis liés', async () => {
    etat.chantiers = [VILLA]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    expect(await screen.findByRole('button', { name: /Nouveau chantier/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeTruthy()
    expect(screen.getAllByRole('combobox')).toHaveLength(2)
    expect(screen.getByText('Budget')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Lier un devis/ })).toBeTruthy()
  })
})

// ═══ Alerte météo par notification, chantier par chantier (26/11/2026) ═══
// « soumettre un chantier à l'alerte météo par notif ou pas si cela le concerne, exemple on fait une dalle béton mais
// il pleut » : une case dans la fiche, enregistrée avec le chantier, signalée dans la liste.

const caseAlerte = () => screen.getByRole('checkbox', { name: /Alerte météo par notification/ }) as HTMLInputElement

describe('fiche chantier — alerte météo par notification', () => {
  it('cochée sur un chantier existant : seule la case est enregistrée', async () => {
    etat.chantiers = [VILLA]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Modifier' })) })
    expect(caseAlerte().checked).toBe(false)
    fireEvent.click(caseAlerte())
    await enregistrer()
    expect(etat.modifications).toEqual([{ id: 'c-villa', changes: { alerteMeteo: true } }])
  })

  it('chantier soumis à l’alerte : signalé dans la liste, case cochée à l’ouverture', async () => {
    etat.chantiers = [{ ...VILLA, alerteMeteo: true }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    expect(await screen.findByTitle('Alerte météo par notification')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Modifier' })) })
    expect(caseAlerte().checked).toBe(true)
  })

  it('cochée sans position GPS : la fiche le dit, dans une zone annoncée et reliée à la case', async () => {
    await nouvelleFiche()
    const zone = screen.getByRole('status')
    expect(zone.textContent).toBe('')
    expect(caseAlerte().getAttribute('aria-describedby')?.split(' ')).toContain(zone.id)
    expect(zone.getAttribute('aria-live')).toBe('polite')
    fireEvent.click(caseAlerte())
    expect(zone.textContent).toContain('L’alerte a besoin de la position GPS du chantier')
    expect(zone.textContent).toContain('sur place (chantier « En cours »), « Placer à ma position actuelle » (écran Pointage équipes, onglet Affectations)')
  })

  it('l’aide dit qui est prévenu et comment, et la règle d’un chantier « En attente »', async () => {
    await nouvelleFiche()
    const aide = caseAlerte().closest('label')?.textContent ?? ''
    expect(aide).toContain('l’appli Vitfix Pro envoie une notification aux salariés affectés et à ceux qui gèrent tous les chantiers (gérant, secrétaire), et les salariés affectés reçoivent un e-mail')
    expect(aide).toContain('Chantier « En attente » : seulement la veille de son premier jour (notification à ceux qui gèrent les chantiers, e-mail aux salariés).')
  })

  it('nom accessible de la case : son titre seul ; l’aide et la note GPS en description', async () => {
    await nouvelleFiche()
    const casePlacee = caseAlerte()
    expect(casePlacee.getAttribute('aria-labelledby')).toBe('chantier-alerte-meteo-titre')
    expect(document.getElementById('chantier-alerte-meteo-titre')?.textContent).toBe('🔔 Alerte météo par notification')
    expect(casePlacee.getAttribute('aria-describedby')).toBe('chantier-alerte-meteo-aide chantier-alerte-meteo-gps')
    expect(document.getElementById('chantier-alerte-meteo-aide')?.textContent).toContain('Pour un chantier exposé aux intempéries')
  })

  it('soumis à l’alerte sans position GPS : pastille grisée « sans GPS » dans la liste', async () => {
    etat.chantiers = [{ ...VILLA, alerteMeteo: true, latitude: null, longitude: null }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    const pastille = await screen.findByTitle('Alerte météo sans position GPS : aucune alerte ne part')
    expect(pastille.textContent).toBe('🔔 Météo — sans GPS')
    expect(pastille.className).toContain('v5-badge-gray')
    expect(screen.queryByTitle('Alerte météo par notification')).toBeNull()
  })

  it('en portugais', async () => {
    etat.locale = 'pt'
    etat.chantiers = [{ ...VILLA, alerteMeteo: true }]
    render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
    expect((await screen.findByTitle('Alerta meteorológico por notificação')).textContent).toBe('🔔 Meteorologia')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nova obra/ })) })
    const caseCochee = screen.getByRole('checkbox', { name: /Alerta meteorológico por notificação/ })
    fireEvent.click(caseCochee)
    expect(screen.getByRole('status').textContent).toContain('É necessária a posição GPS da obra para o alerta')
    expect(screen.getByRole('status').textContent).toContain('« Colocar na minha posição atual » (ecrã Registo de horas, separador Atribuições)')
  })
})
