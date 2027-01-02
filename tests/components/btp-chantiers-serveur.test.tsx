// tests/components/btp-chantiers-serveur.test.tsx — écran Obras (components/dashboard/ChantiersBTPV2.tsx) avec le vrai hook
// des données : ce que chaque bouton envoie au serveur (méthode, adresse, contenu exact), ce qui se passe quand le serveur
// refuse, tarde ou reçoit deux clics, et ce qui reste dans le navigateur. Écrits le 26/12/2026 sur l'écran d'avant la
// sortie de sa logique dans hooks/dashboard/. Réseau et Supabase simulés ; données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'fr',
  /** Lignes de chaque table, comme GET /api/btp les rend. */
  base: {} as Record<string, Array<Record<string, unknown>>>,
  /** Tout ce qui part, dans l'ordre : « GET /api/btp?table=… », « POST /api/btp {…} », « supabase devis.select(…)… ». */
  envois: [] as string[],
  /** Refus que le serveur oppose aux écritures ; null : elles passent. */
  refus: null as { status: number; error: string } | null,
  /** Réponse d'une requête Supabase, d'après son texte. */
  supabase: (_requete: string): unknown => [],
}))

vi.mock('@/lib/supabase', () => {
  const requete = (table: string) => {
    let texte = `supabase ${table}`
    const chaine: Record<string, unknown> = {}
    for (const methode of ['select', 'update', 'eq', 'is', 'not', 'order', 'limit']) {
      chaine[methode] = (...valeurs: unknown[]) => { texte += `.${methode}(${valeurs.map(v => JSON.stringify(v)).join(', ')})`; return chaine }
    }
    chaine.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
      etat.envois.push(texte)
      return Promise.resolve(etat.supabase(texte)).then(data => ({ data, error: null })).then(ok, ko)
    }
    return chaine
  }
  const auth = {
    getSession: async () => ({ data: { session: { access_token: 'jeton-essai', user: { id: 'u' } } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
  }
  return { supabase: { from: requete, auth } }
})
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { ChantiersBTPV2 } from '@/components/dashboard/ChantiersBTPV2'

type Proprietes = React.ComponentProps<typeof ChantiersBTPV2>

const VILLA = {
  id: 'c-villa', titre: 'Villa Lilas', client: 'M. Martin', adresse: '1 rue des Lilas', ville: 'Marseille', code_postal: '13008',
  date_debut: '2026-11-30', date_fin: '2026-12-04', budget: 10000, statut: 'En cours', description: 'Gros œuvre', equipe: null,
  latitude: null, longitude: null, geo_rayon_m: 100, membres_ids: ['m-paul', 'm-jean'], alerte_meteo: false, equipe_par_jour: {}, jours_travail: {},
}
// En retard depuis le vendredi 27/11 : la fenêtre « Prolonger » est proposée.
const GARAGE = {
  ...VILLA, id: 'c-garage', titre: 'Garage', client: 'Mme Roux', adresse: '8 quai Sud', date_debut: '2026-11-23', date_fin: '2026-11-27', membres_ids: [],
}
const TOIT = { ...VILLA, id: 'c-toit', titre: 'Toiture école', client: 'Mairie', adresse: '', statut: 'Terminé', membres_ids: [] }
const CAVE = { ...VILLA, id: 'c-cave', titre: 'Cave', client: '', adresse: '', statut: 'En attente', budget: null, membres_ids: [] }
const MEMBRES = [
  { id: 'm-paul', prenom: 'Paul', nom: 'Durand', type_compte: 'ouvrier', cout_horaire: 20, charges_patronales_pct: 50, actif: true },
  { id: 'm-jean', prenom: 'Jean', nom: 'Petit', type_compte: 'chef_chantier', cout_horaire: 30, charges_patronales_pct: 50, actif: true },
]
const PLATRE = { id: 'dep-1', chantier_id: 'c-villa', label: 'Plâtre', amount: 120, category: 'materiaux', date: '2026-12-01', notes: null }
const DEVIS_LIBRE = { id: 'd-1', numero: 'DEV-2026-001', client_name: 'M. Martin', total_ht_cents: 250_000, status: 'sent' }

// Le hook garde ses lectures en mémoire, compte par compte : un compte neuf à chaque essai.
let compte = 0
const FICHE = () => ({ id: `fiche-${compte}`, user_id: `soc-${compte}`, language: 'fr' }) as unknown as Proprietes['artisan']

beforeEach(() => {
  compte += 1
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 2, 10, 0, 0) })
  localStorage.clear()
  etat.locale = 'fr'
  etat.base = { chantiers: [VILLA], membres: MEMBRES, depenses: [PLATRE], pointages: [] }
  etat.envois = []
  etat.refus = null
  etat.supabase = () => []
  for (const f of Object.values(toast)) vi.mocked(f).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const { method = 'GET', body } = options ?? {}
    etat.envois.push(`${method} ${String(url)}${body ? ` ${String(body)}` : ''}`)
    if (method === 'GET') {
      const table = String(url).split('table=')[1]
      return Response.json(table === 'settings' ? { settings: { country: 'FR', cout_horaire_ouvrier: 20, charges_patronales_pct: 50 } } : { [table]: etat.base[table] ?? [] })
    }
    if (etat.refus) return Response.json({ error: etat.refus.error }, { status: etat.refus.status })
    return Response.json({ row: { id: 'c-neuf', ...JSON.parse(String(body)).data } })
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => undefined)
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const monter = async (props: Partial<Proprietes> = {}) => {
  const rendu = render(<ChantiersBTPV2 artisan={FICHE()} orgRole="pro_societe" pays="FR" {...props} />)
  // Premier chargement à froid du moteur de paie : plusieurs secondes sur un poste chargé.
  if (!props.lectureSeule && etat.base.chantiers.some(c => c.id === 'c-villa')) await screen.findByText('P. Durand', undefined, { timeout: 15_000 })
  return rendu
}
const cliquer = async (element: HTMLElement) => { await act(async () => { fireEvent.click(element) }) }
/** Deux clics à la suite, avant toute réponse du serveur : l'écran se redessine entre les deux, comme dans un navigateur. */
const cliquerDeuxFois = async (element: HTMLElement) => {
  fireEvent.click(element)
  fireEvent.click(element)
  await act(async () => undefined)
}
const saisir = async (element: HTMLElement, value: string) => { await act(async () => { fireEvent.change(element, { target: { value } }) }) }
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const fenetre = (nom: string) => screen.queryByRole('dialog', { name: nom })
const champ = (nom: string) => screen.getByLabelText<HTMLInputElement>(nom)
/** Écritures envoyées à /api/btp, dans l'ordre. */
const ecritures = () => etat.envois.filter(e => e.startsWith('POST ')).map(e => JSON.parse(e.slice('POST /api/btp '.length)))
const TITRE = 'ex: Immeuble R+3 — Gros oeuvre'
const lignes = () => screen.getAllByRole('row').slice(1).map(l => within(l).getAllByRole('cell').slice(0, 2).map(c => c.textContent).join(' | '))

/** Requête en base pour les devis d'un titulaire, telle que l'écran l'écrit. */
const FILTRES_LIES = '.eq("artisan_id", "fiche").not("chantier_id", "is", null).is("deleted_at", null)'
const COLONNES_LIES = 'id, numero, client_name, total_ht_cents, status, chantier_id'
const DEVIS_A_IMPORTER = 'supabase devis.select("id, numero, client_name, total_ht_cents, items, created_at, status, chantier_id, '
  + 'lieu_intervention:raw_data->>interventionAddress, adresse_client_devis:raw_data->>clientAddress, delai_execution:raw_data->>executionDelayDays, '
  + 'unite_delai:raw_data->>executionDelayType, date_prestation:raw_data->>prestationDate")'
  + '.eq("artisan_id", "fiche").is("deleted_at", null).order("created_at", {"ascending":false}).limit(50)'
const DOCUMENTS_LIES = [`supabase devis.select("${COLONNES_LIES}")${FILTRES_LIES}`, `supabase factures.select("${COLONNES_LIES}")${FILTRES_LIES}`]
/** Tout ce qui est parti, sans le numéro du compte de l'essai. */
const envois = () => etat.envois.map(e => e.replaceAll(/(fiche|soc)-\d+/g, '$1'))
const LISTES = ['chantiers', 'settings', 'depenses', 'pointages'].map(t => `GET /api/btp?table=${t}`)
const EMPLOYES = 'GET /api/btp?table=membres'
const SOCIETE = 'GET /api/pro/documents/chantiers'

describe('Obras : ce que l’écran lit', () => {
  it('titulaire : listes, devis à importer et documents liés ; les réglages arrivés, employés et devis sont relus', async () => {
    await monter()
    expect(envois()).toEqual([EMPLOYES, ...DOCUMENTS_LIES, DEVIS_A_IMPORTER, ...LISTES, EMPLOYES, DEVIS_A_IMPORTER])
  })

  it('compte invité, « Nova obra » demandée : devis de la société par le serveur, jamais par le navigateur', async () => {
    await monter({ artisan: { ...FICHE(), fiche_societe_id: 'fiche-de-la-societe' } as unknown as Proprietes['artisan'], creationDemandee: true })
    // Réglages déjà en mémoire (essai précédent) : une seule lecture au montage, une autre pour la fiche demandée.
    expect(envois().filter(e => e.startsWith('supabase'))).toEqual([])
    expect(envois().filter(e => e === SOCIETE)).toHaveLength(2)
    expect(envois().filter(e => e === EMPLOYES)).toHaveLength(2)
    expect(fenetre('Nouveau chantier')).not.toBeNull()
  })

  it('liste non lue : l’écran le dit et reste vide ; salarié : ses chantiers, sans client ni montant', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => Response.json({ error: 'panne' }, { status: 500 }))
    etat.base.chantiers = []
    const { unmount } = await monter()
    expect(await screen.findByText('Aucun chantier')).toBeTruthy()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('n\'ont pas pu être chargées'), { id: 'btp-chargement' })
    unmount()
    await monter({ lectureSeule: true })
    expect(await screen.findByText(/Aucun chantier en cours ne vous est affecté/)).toBeTruthy()
  })
})

describe('Obras : la liste', () => {
  beforeEach(() => { etat.base.chantiers = [VILLA, GARAGE, TOIT, CAVE] })

  it('nombres, filtre et recherche ; le numéro CH- suit la place dans la liste affichée', async () => {
    const { container } = await monter()
    const [filtre] = container.querySelectorAll('select')
    expect(within(filtre).getAllByRole('option').map(o => o.textContent)).toEqual(['Tous (4)', 'En cours (2)', 'En attente (1)', 'Terminés (1)'])
    expect(screen.getByText('Gestion de vos chantiers — 2 actif(s)')).toBeTruthy()
    expect(lignes()).toEqual(['CH-001 | Villa Lilas 1 rue des Lilas', 'CH-002 | Garage ⚠️ 8 quai Sud', 'CH-003 | Toiture école', 'CH-004 | Cave'])
    await saisir(filtre, 'Terminés')
    expect(lignes()).toEqual(['CH-001 | Toiture école'])
    await saisir(filtre, 'Tous')
    // Titre, client ou adresse ; les espaces tapés comptent.
    const recherche = screen.getByPlaceholderText('Rechercher un chantier…')
    for (const [texte, trouvees] of [['ROUX', ['Garage ⚠️ 8 quai Sud']], ['quai', ['Garage ⚠️ 8 quai Sud']], ['toit', ['Toiture école']], ['  ', ['Villa Lilas 1 rue des Lilas', 'Garage ⚠️ 8 quai Sud', 'Toiture école', 'Cave']]] as const) {
      await saisir(recherche, texte)
      expect(lignes().map(l => l.split(' | ')[1])).toEqual(trouvees)
    }
    await saisir(recherche, 'rien de tel')
    expect(screen.getByText('Aucun chantier')).toBeTruthy()
  })

  it('chef : le premier employé coché ; budget vide : un tiret', async () => {
    await monter()
    const cellules = (titre: RegExp) => within(screen.getByRole('row', { name: titre })).getAllByRole('cell').map(c => c.textContent)
    expect(cellules(/Villa/).slice(2, 9)).toEqual(['M. Martin', 'P. DurandJ. Petit', '30/11', '04/12', '40%', 'En attenteEn coursTerminéAnnulé', '10\u202f000 €'])
    expect(cellules(/Cave/).slice(2, 9)).toEqual(['—', '—', '30/11', '04/12', '0%', 'En attenteEn coursTerminéAnnulé', '—'])
  })
})

describe('Obras : statut, prolongation, suppression', () => {
  const statutDe = (titre: RegExp) => within(screen.getByRole('row', { name: titre })).getByRole<HTMLSelectElement>('combobox')

  it('statut : seul le statut part ; refusé, la raison du serveur s’affiche et l’ancien revient', async () => {
    await monter()
    await saisir(statutDe(/Villa/), 'Annulé')
    expect(ecritures()).toEqual([{ table: 'chantiers_btp', action: 'update', id: 'c-villa', data: { statut: 'Annulé' } }])
    etat.refus = { status: 403, error: 'Réservé au gérant.' }
    await saisir(statutDe(/Villa/), 'Terminé')
    expect(toast.error).toHaveBeenCalledWith('Réservé au gérant.', { id: 'btp-ecriture-chantiers_btp' })
    expect(statutDe(/Villa/).value).toBe('En cours')
  })

  it('prolonger : la date de fin seule, comptée en jours ouvrés depuis aujourd’hui ; refusée, la fenêtre et les jours restent', async () => {
    etat.base.chantiers = [VILLA, GARAGE]
    await monter()
    await cliquer(bouton('Prolonger'))
    await saisir(screen.getByRole('spinbutton'), '4')
    etat.refus = { status: 500, error: 'Erreur serveur' }
    await cliquer(bouton('Prolonger de 4 jours ouvrés'))
    expect(screen.getByRole<HTMLInputElement>('spinbutton').value).toBe('4')
    etat.refus = null
    await cliquer(bouton('Prolonger de 4 jours ouvrés'))
    const envoi = { table: 'chantiers_btp', action: 'update', id: 'c-garage', data: { date_fin: '2026-12-08' } }
    expect(ecritures()).toEqual([envoi, envoi])
    expect(fenetre('Votre chantier est-il fini ?')).toBeNull()
  })

  it('clôturer depuis « Prolonger » : le statut « Terminé » ; refusé, la fenêtre reste', async () => {
    etat.base.chantiers = [VILLA, GARAGE]
    await monter()
    await cliquer(bouton('Prolonger'))
    // Rouverte, la fenêtre repart de deux jours.
    expect(screen.getByRole<HTMLInputElement>('spinbutton').value).toBe('2')
    etat.refus = { status: 500, error: 'Erreur serveur' }
    await cliquer(bouton('Oui, clôturer le chantier'))
    expect(fenetre('Votre chantier est-il fini ?')).not.toBeNull()
    etat.refus = null
    await cliquer(bouton('Oui, clôturer le chantier'))
    expect(ecritures()[1]).toEqual({ table: 'chantiers_btp', action: 'update', id: 'c-garage', data: { statut: 'Terminé' } })
    expect(fenetre('Votre chantier est-il fini ?')).toBeNull()
  })

  it('supprimer : après confirmation ; refusée, la raison s’affiche, le chantier reste et la fenêtre se ferme', async () => {
    await monter()
    etat.refus = { status: 409, error: 'Ce chantier ne peut pas être supprimé : une facture y est rattachée.' }
    await cliquer(bouton('Supprimer'))
    const confirmation = fenetre('Confirmer la suppression') as HTMLElement
    expect(ecritures()).toEqual([])
    await cliquer(within(confirmation).getByRole('button', { name: 'Supprimer' }))
    expect(ecritures()).toEqual([{ table: 'chantiers_btp', action: 'delete', id: 'c-villa' }])
    expect(toast.error).toHaveBeenCalledWith(etat.refus.error, { id: 'btp-ecriture-chantiers_btp' })
    expect(fenetre('Confirmer la suppression')).toBeNull()
    expect(lignes()).toHaveLength(1)
  })

  it('deux clics rapides : la suppression et la prolongation partent deux fois (rien ne les retient aujourd’hui)', async () => {
    etat.base.chantiers = [GARAGE]
    await monter()
    await cliquer(await screen.findByRole('button', { name: 'Prolonger' }))
    await cliquerDeuxFois(bouton('Prolonger de 2 jours ouvrés'))
    await cliquer(bouton('Supprimer'))
    await cliquerDeuxFois(within(fenetre('Confirmer la suppression') as HTMLElement).getByRole('button', { name: 'Supprimer' }))
    expect(ecritures().map(({ action, data }) => [action, data?.date_fin])).toEqual([
      ['update', '2026-12-04'], ['update', '2026-12-04'], ['delete', undefined], ['delete', undefined],
    ])
  })
})

describe('Obras : la fiche', () => {
  it('création : toute la fiche part, en attente ; un champ vide part à null', async () => {
    await monter()
    await cliquer(bouton(/Nouveau chantier/))
    const creer = bouton(/Créer le chantier/)
    expect(creer).toHaveProperty('disabled', true)
    await saisir(screen.getByPlaceholderText(TITRE), 'Terrasse')
    await saisir(champ('Date de début'), '2026-12-07')
    await saisir(champ('Date de fin'), '2026-12-11')
    await saisir(screen.getByPlaceholderText('Marseille, Lyon...'), 'Aix')
    await cliquerDeuxFois(creer)
    expect(ecritures()).toEqual([{
      table: 'chantiers_btp', action: 'insert',
      data: {
        titre: 'Terrasse', client: null, adresse: null, ville: 'Aix', code_postal: null, latitude: null, longitude: null,
        date_debut: '2026-12-07', date_fin: '2026-12-11', budget: null, statut: 'En attente', description: null, equipe: null,
        geo_rayon_m: 100, membres_ids: [], alerte_meteo: false, equipe_par_jour: {}, jours_travail: {},
      },
    }])
    expect(fenetre('Nouveau chantier')).toBeNull()
  })

  it('modification : les champs changés seulement, sous leur nom en base', async () => {
    await monter()
    await cliquer(bouton('Modifier'))
    await saisir(screen.getByPlaceholderText(TITRE), 'Villa des Lilas')
    await saisir(screen.getByDisplayValue('10000'), '')
    await cliquer(bouton(/Enregistrer/))
    expect(ecritures()).toEqual([{ table: 'chantiers_btp', action: 'update', id: 'c-villa', data: { titre: 'Villa des Lilas', budget: null } }])
  })

  it('fermée sans enregistrer (croix, Annuler, Échap) : rien ne part, rien n’est gardé, la fiche suivante est vierge', async () => {
    await monter()
    const avant = JSON.stringify({ ...localStorage })
    const fermetures = [
      () => cliquer(within(fenetre('Nouveau chantier') as HTMLElement).getByRole('button', { name: '✕' })),
      () => cliquer(within(fenetre('Nouveau chantier') as HTMLElement).getByRole('button', { name: 'Annuler' })),
      () => act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) }),
    ]
    for (const fermer of fermetures) {
      await cliquer(bouton(/Nouveau chantier/))
      expect(screen.getByPlaceholderText<HTMLInputElement>(TITRE).value).toBe('')
      await saisir(screen.getByPlaceholderText(TITRE), 'Perdu')
      await fermer()
      expect(fenetre('Nouveau chantier')).toBeNull()
    }
    expect(ecritures()).toEqual([])
    expect(JSON.stringify({ ...localStorage })).toBe(avant)
  })

  it('devis importé : la fiche créée porte son contenu, puis le devis est rattaché s’il est encore libre', async () => {
    etat.supabase = requete => {
      if (requete.includes('.update(')) return [{ id: 'd-1' }]
      return requete.includes('raw_data') ? [{ ...DEVIS_LIBRE, items: JSON.stringify([{ description: 'Muret' }, { description: 'Enduit' }]), chantier_id: null }] : []
    }
    await monter()
    await cliquer(bouton(/Nouveau chantier/))
    await saisir((await screen.findByRole('option', { name: /DEV-2026-001/ })).closest('select') as HTMLElement, 'd-1')
    etat.envois = []
    await cliquer(bouton(/Créer le chantier/))
    expect(ecritures()[0].data).toMatchObject({
      titre: 'Muret', client: 'M. Martin', budget: 2500, description: 'Réf. devis: DEV-2026-001\n• Muret\n• Enduit', date_debut: '2026-12-02', date_fin: null,
    })
    expect(envois().slice(-3)).toEqual([
      'supabase devis.update({"chantier_id":"c-neuf"}).eq("id", "d-1").is("chantier_id", null).select("id")', ...DOCUMENTS_LIES,
    ])
  })
})

describe('Obras : dépenses d’une obra', () => {
  const ouvrir = async () => { await monter(); await cliquer(bouton('Modifier')) }

  it('ajout : enregistré tout de suite, hors TVA, une seule fois pour deux clics ; refusé, la saisie reste', async () => {
    await ouvrir()
    await saisir(champ('Description de la dépense'), ' Sable ')
    await saisir(champ('Montant payé (€)'), '1.234,56')
    etat.refus = { status: 500, error: 'Erreur serveur' }
    await cliquerDeuxFois(bouton(/Ajouter/))
    expect(ecritures()).toEqual([{
      table: 'depenses_btp', action: 'insert',
      data: { chantier_id: 'c-villa', label: 'Sable', amount: 1028.8, category: 'materiaux', date: '2026-12-02', notes: 'Montant payé (TTC, TVA 20 %) : 1\u202f234,56 €' },
    }])
    expect(champ('Description de la dépense').value).toBe(' Sable ')
    etat.refus = null
    await cliquer(bouton(/Ajouter/))
    expect([champ('Description de la dépense').value, champ('Montant payé (€)').value]).toEqual(['', ''])
  })

  it('suppression : après confirmation, par son identifiant', async () => {
    await ouvrir()
    vi.mocked(window.confirm).mockReturnValueOnce(false)
    await cliquer(bouton('Supprimer la dépense Plâtre'))
    expect(ecritures()).toEqual([])
    await cliquer(bouton('Supprimer la dépense Plâtre'))
    expect(ecritures()).toEqual([{ table: 'depenses_btp', action: 'delete', id: 'dep-1' }])
  })
})

describe('Obras : lier un devis', () => {
  it('titulaire : devis libres du compte, puis le rattachement ; deux clics le demandent deux fois', async () => {
    etat.supabase = requete => (requete.includes('.is("chantier_id", null)') || requete.includes('.update(') ? [DEVIS_LIBRE] : [])
    await monter()
    etat.envois = []
    await cliquer(bouton('+ Lier un devis'))
    expect(envois()).toEqual([
      'supabase devis.select("id, numero, client_name, total_ht_cents, status").eq("artisan_id", "fiche").is("chantier_id", null).is("deleted_at", null).order("created_at", {"ascending":false}).limit(50)',
    ])
    etat.envois = []
    await cliquerDeuxFois(await screen.findByRole('button', { name: /DEV-2026-001/ }))
    const liaison = 'supabase devis.update({"chantier_id":"c-villa"}).eq("id", "d-1").select("id")'
    expect(envois()).toEqual([liaison, liaison, ...DOCUMENTS_LIES, ...DOCUMENTS_LIES])
    expect(fenetre('Lier un devis à ce chantier')).toBeNull()
  })

  it('la liste d’avant reste affichée pendant la lecture suivante ; une réponse en retard remplace la plus récente', async () => {
    const reponses: Array<(devis: unknown) => void> = []
    etat.supabase = requete => (requete.includes('.is("chantier_id", null)') ? new Promise(ok => { reponses.push(ok) }) : [])
    await monter()
    const ouvrir = () => cliquer(bouton('+ Lier un devis'))
    const fermer = () => cliquer(within(fenetre('Lier un devis à ce chantier') as HTMLElement).getByRole('button', { name: '✕' }))
    await ouvrir()
    expect(screen.getByText('Aucun devis disponible (non liés à un chantier)')).toBeTruthy()
    await fermer()
    await ouvrir()
    await act(async () => { reponses[1]([DEVIS_LIBRE]) })
    expect(screen.getByRole('button', { name: /DEV-2026-001/ })).toBeTruthy()
    await act(async () => { reponses[0]([{ ...DEVIS_LIBRE, numero: 'DEV-ANCIEN' }]) })
    await waitFor(() => expect(screen.getByRole('button', { name: /DEV-ANCIEN/ })).toBeTruthy())
  })

  it('documents liés : numéro, client, montant hors taxe et statut ; une ligne sans chantier est ignorée', async () => {
    etat.supabase = requete => {
      if (!requete.includes('.not(')) return []
      return requete.includes('factures')
        ? [{ id: 'f-1', numero: 'FACT-2026-004', client_name: null, total_ht_cents: null, status: null, chantier_id: 'c-villa' }]
        : [{ ...DEVIS_LIBRE, chantier_id: 'c-villa' }, { ...DEVIS_LIBRE, id: 'd-2', chantier_id: null }]
    }
    const { container } = await monter()
    await screen.findByText('FACT-2026-004')
    expect([...container.querySelectorAll('.chant-docs > div:nth-child(2) > div')].map(l => [...l.children].map(c => c.textContent))).toEqual([
      ['📋', 'DEV-2026-001', 'M. Martin', '2\u202f500 €', 'sent'], ['🧾', 'FACT-2026-004', '', ''],
    ])
  })
})

describe('Obras en portugais : ce qui s’enregistre reste le même', () => {
  it('statut choisi « Concluída », dépense notée en portugais, taux de la fiche', async () => {
    etat.locale = 'pt'
    await monter()
    await saisir(within(screen.getByRole('row', { name: /Villa/ })).getByRole('combobox'), 'Terminé')
    await cliquer(bouton('Editar'))
    await saisir(champ('Valor pago (€)'), '12')
    await cliquer(bouton(/Adicionar/))
    expect(ecritures().map(e => e.data)).toEqual([
      { statut: 'Terminé' },
      { chantier_id: 'c-villa', label: 'Materiais', amount: 10, category: 'materiaux', date: '2026-12-02', notes: 'Valor pago (com IVA 20%): 12,00 €' },
    ])
  })
})
