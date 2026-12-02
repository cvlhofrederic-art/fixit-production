// tests/components/btp-obra-jours-travail.test.tsx — écran Obras (components/dashboard/ChantiersBTPV2.tsx), demandes de
// Frédéric du 29/11/2026 : « unicamente os dias úteis », samedis et dimanches au choix à la création ou après, « se o
// orçamento diz 7 dias tem que ser contado en dias úteis », et, dès la création, « quem vai estar na obra em que dias ».
// Réseau, Supabase et données BTP simulés ; données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  ajouts: [] as Array<{ table: string; objet: Record<string, unknown> }>,
  modifications: [] as Array<{ table: string; id: string; changes: Record<string, unknown> }>,
  /** Devis proposés à l'import (lecture du titulaire, colonnes calculées de raw_data comprises). */
  devis: [] as Array<Record<string, unknown>>,
  /** Colonnes demandées à chaque lecture de la table devis. */
  selections: [] as string[],
  locale: 'fr',
}))

vi.mock('@/lib/hooks/use-btp-data', async (importOriginal) => {
  const cache: Record<string, unknown> = {}
  return {
    ...(await importOriginal<typeof import('@/lib/hooks/use-btp-data')>()),
    useBTPData: ({ table }: { table: string }) => {
      if (!cache[table]) {
        cache[table] = {
          loading: false, error: null,
          add: async (objet: Record<string, unknown>) => { etat.ajouts.push({ table, objet }); return { id: 'neuf', ...objet } },
          update: async (id: string, changes: Record<string, unknown>) => { etat.modifications.push({ table, id, changes }); return true },
          remove: async () => true,
        }
      }
      const donnees = cache[table] as Record<string, unknown>
      donnees.items = etat.tables[table] ?? (etat.tables[table] = [])
      return donnees
    },
    useBTPSettings: () => ({ settings: REGLAGES, save: async () => true, loading: false }),
  }
})
vi.mock('@/lib/supabase', () => {
  const requete = (table: string) => {
    let colonnes = ''
    let rattaches = false
    const chaine: Record<string, unknown> = {}
    for (const m of ['eq', 'is', 'in', 'order', 'limit', 'update']) chaine[m] = () => chaine
    chaine.not = () => { rattaches = true; return chaine }
    chaine.select = (c: string) => { colonnes = c; if (table === 'devis') etat.selections.push(c); return chaine }
    chaine.then = (ok: (v: unknown) => unknown) => {
      const lignes = table === 'devis' && !rattaches && colonnes.includes('raw_data') ? etat.devis : []
      return Promise.resolve({ data: lignes, error: null }).then(ok)
    }
    return chaine
  }
  return { supabase: { from: requete, auth: { getSession: async () => ({ data: { session: null } }) } } }
})
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

const REGLAGES = vi.hoisted(() => ({ country: 'FR', company_type: 'sarl', cout_horaire_ouvrier: 20, charges_patronales_pct: 50, objectif_marge_pct: 20 }))

import { toast } from 'sonner'
import { ChantiersBTPV2 } from '@/components/dashboard/ChantiersBTPV2'

const artisan = { id: 'art-1', user_id: 'soc-a' } as unknown as React.ComponentProps<typeof ChantiersBTPV2>['artisan']

// Obra du lundi 30/11 au vendredi 04/12/2026 à Marseille (fériés français), deux employés.
const OBRA = {
  id: 'c-villa', titre: 'Villa Lilas', client: 'M. Martin', adresse: '1 rue des Lilas', ville: 'Marseille', codePostal: '13008',
  dateDebut: '2026-11-30', dateFin: '2026-12-04', budget: '10000', statut: 'En cours', description: '', equipe: '',
  latitude: null, longitude: null, geoRayonM: 100, membres_ids: ['m-paul', 'm-jean'], alerteMeteo: false, equipe_par_jour: {},
  joursTravail: {},
}
const MEMBRES = [
  { id: 'm-paul', prenom: 'Paul', nom: 'Durand', type_compte: 'ouvrier', cout_horaire: 20, charges_patronales_pct: 50, actif: true },
  { id: 'm-jean', prenom: 'Jean', nom: 'Petit', type_compte: 'ouvrier', cout_horaire: 30, charges_patronales_pct: 50, actif: true },
]
// Devis de toiture : 7 jours ouvrés à partir du lundi 21/12/2026 (Noël, le vendredi 25, est férié).
const DEVIS_TOITURE = {
  id: 'd-toit', numero: 'DEV-2026-007', client_name: 'Mme Roux', total_ht_cents: 700_000, items: [{ description: 'Réfection de toiture' }],
  created_at: '2026-11-20T10:00:00Z', status: 'accepted', chantier_id: null,
  lieu_intervention: null, adresse_client_devis: '5 rue du Port, 13002 Marseille',
  delai_execution: '7', unite_delai: 'ouvres', date_prestation: '2026-12-21',
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 2, 10, 0, 0) })
  etat.tables = { chantiers: [OBRA], depenses: [] }
  etat.ajouts = []
  etat.modifications = []
  etat.devis = [DEVIS_TOITURE]
  etat.selections = []
  etat.locale = 'fr'
  vi.mocked(toast.info).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    new Response(JSON.stringify(String(url).includes('table=membres') ? { membres: MEMBRES } : {})))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const monter = async () => {
  render(<ChantiersBTPV2 artisan={artisan} orgRole="pro_societe" />)
  // Premier chargement à froid du moteur de paie : plusieurs secondes sur un poste chargé.
  await screen.findByText('P. Durand', undefined, { timeout: 15_000 })
}
const cliquer = async (element: HTMLElement) => { await act(async () => { fireEvent.click(element) }) }
const saisir = async (element: HTMLElement, valeur: string) => { await act(async () => { fireEvent.change(element, { target: { value: valeur } }) }) }
const champ = (nom: string) => screen.getByLabelText(nom) as HTMLInputElement
const jourDeLObra = (nom: string) => within(screen.getByRole('group', { name: 'Jours de travail du chantier' })).getByRole('checkbox', { name: nom })
const jourDe = (employe: string, nom: string) =>
  within(screen.getByRole('group', { name: `Jours de ${employe} sur le chantier` })).getByRole('checkbox', { name: nom })
const equipeDuJourAffichee = (libelle: string) =>
  within(screen.getByRole('list', { name: /Équipe par jour/ })).getAllByRole('listitem').find(li => li.textContent?.startsWith(libelle))?.textContent

const nouvelleObra = async () => {
  await cliquer(screen.getByRole('button', { name: /Nouveau chantier/ }))
  await act(async () => { await Promise.resolve() })
}
const importerDevis = async () => {
  const choix = await screen.findByRole('option', { name: /DEV-2026-007/ })
  await saisir(choix.closest('select') as HTMLElement, 'd-toit')
}

describe('Obras — import d’un devis : le délai compte en jours de travail', () => {
  it('7 jours ouvrés à partir du 21/12 : fin le 30/12 (week-end et Noël sautés), dit dans un message', async () => {
    await monter()
    await nouvelleObra()
    await importerDevis()
    expect(champ('Date de début').value).toBe('2026-12-21')
    expect(champ('Date de fin').value).toBe('2026-12-30')
    expect(champ('Durée :').value).toBe('7')
    expect(toast.info).toHaveBeenCalledWith('Délai du devis DEV-2026-007 : 7 jours ouvrés. Début le 21/12/2026, fin prévue le 30/12/2026.')
    // Délai et date de prestation lus dans le contenu du devis (la table devis n'a pas de colonne pour eux).
    expect(etat.selections.some(c => c.includes('delai_execution:raw_data->>executionDelayDays'))).toBe(true)
  })

  it('samedi coché ensuite : les 7 jours tombent plus tôt (samedi 26 compris), fin le 29/12', async () => {
    await monter()
    await nouvelleObra()
    await importerDevis()
    await cliquer(jourDeLObra('samedi'))
    expect(champ('Date de fin').value).toBe('2026-12-29')
    expect(champ('Durée :').value).toBe('7')
    expect(screen.getByText(/^jours de travail/)).toBeTruthy()
  })

  it('début repoussé d’un jour : la fin suit et garde les 7 jours ouvrés (31/12)', async () => {
    await monter()
    await nouvelleObra()
    await importerDevis()
    await saisir(champ('Date de début'), '2026-12-22')
    expect(champ('Date de fin').value).toBe('2026-12-31')
    expect(champ('Durée :').value).toBe('7')
    // Fin retouchée à la main : la durée se recalcule, la fin ne bouge plus d'elle-même.
    await saisir(champ('Date de fin'), '2027-01-05')
    expect(champ('Durée :').value).toBe('9')
  })

  it('début effacé puis retapé au clavier (valeur vide entre les deux) : la durée de 7 jours ouvrés est gardée', async () => {
    await monter()
    await nouvelleObra()
    await importerDevis()
    await saisir(champ('Date de début'), '')
    expect(champ('Date de fin').value).toBe('2026-12-30')
    await saisir(champ('Date de début'), '2026-12-22')
    expect(champ('Date de fin').value).toBe('2026-12-31')
    expect(champ('Durée :').value).toBe('7')
  })

  it('délai en jours calendaires : la fin promise au client (27/12) ; durée affichée en jours ouvrés', async () => {
    etat.devis = [{ ...DEVIS_TOITURE, unite_delai: 'calendaires' }]
    await monter()
    await nouvelleObra()
    await importerDevis()
    expect(champ('Date de fin').value).toBe('2026-12-27')
    expect(champ('Durée :').value).toBe('4')
    expect(toast.info).toHaveBeenCalledWith('Délai du devis DEV-2026-007 : 7 jours calendaires. Début le 21/12/2026, fin prévue le 27/12/2026 (4 jours ouvrés).')
  })

  it('devis sans délai : la fin reste à saisir, et le message le dit', async () => {
    etat.devis = [{ ...DEVIS_TOITURE, delai_execution: null, unite_delai: null }]
    await monter()
    await nouvelleObra()
    await importerDevis()
    expect(champ('Date de fin').value).toBe('')
    expect(toast.info).toHaveBeenCalledWith('Le devis DEV-2026-007 n’indique pas de délai d’exécution : indiquez la date de fin du chantier.')
  })

  it('délai impossible à placer (1 000 jours ouvrés, obra le vendredi seulement) : fin à saisir, le message le dit', async () => {
    etat.devis = [{ ...DEVIS_TOITURE, delai_execution: '1000' }]
    await monter()
    await nouvelleObra()
    for (const jour of ['lundi', 'mardi', 'mercredi', 'jeudi']) await cliquer(jourDeLObra(jour))
    await importerDevis()
    expect(champ('Date de fin').value).toBe('')
    expect(toast.info).toHaveBeenCalledWith('Délai du devis DEV-2026-007 : 1000 jours ouvrés, trop long pour le calendrier du chantier : indiquez la date de fin.')
  })

  it('en portugais : « 7 dias úteis » et la fin prevista', async () => {
    etat.locale = 'pt'
    etat.devis = [{ ...DEVIS_TOITURE, adresse_client_devis: 'Rua das Flores 10, 4050-262 Porto' }]
    await monter()
    await cliquer(screen.getByRole('button', { name: /Nova obra/ }))
    const choix = await screen.findByRole('option', { name: /DEV-2026-007/ })
    await saisir(choix.closest('select') as HTMLElement, 'd-toit')
    expect(toast.info).toHaveBeenCalledWith('Prazo do orçamento DEV-2026-007: 7 dias úteis. Início 21/12/2026, fim previsto 30/12/2026.')
  })
})

describe('Obras — dès la création : jours de travail, durée, qui vient quels jours', () => {
  it('début, durée de 7 jours ouvrés, samedi coché, Paul sans le mardi : tout part à la création', async () => {
    await monter()
    await nouvelleObra()
    await saisir(screen.getByPlaceholderText(/Immeuble R\+3/), 'Garage Roux')
    expect(champ('Durée :').disabled).toBe(true)
    await saisir(champ('Date de début'), '2026-12-07')
    await saisir(champ('Durée :'), '7')
    // Du lundi 7 au mardi 15 décembre : sept jours ouvrés.
    expect(champ('Date de fin').value).toBe('2026-12-15')
    await act(async () => { fireEvent.blur(champ('Durée :')) })
    await cliquer(jourDeLObra('samedi'))
    expect(champ('Date de fin').value).toBe('2026-12-14')

    await cliquer(screen.getByRole('checkbox', { name: /^Paul Durand/ }))
    await cliquer(jourDe('Paul Durand', 'mardi'))
    expect(equipeDuJourAffichee('mar. 08/12')).toContain('Personne')
    expect(equipeDuJourAffichee('mer. 09/12')).toContain('Paul D.')
    expect(equipeDuJourAffichee('sam. 12/12')).toContain('Paul D.')

    await cliquer(screen.getByRole('button', { name: /Créer le chantier/ }))
    expect(etat.ajouts).toHaveLength(1)
    expect(etat.ajouts[0].objet).toMatchObject({
      titre: 'Garage Roux', dateDebut: '2026-12-07', dateFin: '2026-12-14', membres_ids: ['m-paul'],
      joursTravail: { semaine: [1, 2, 3, 4, 5, 6], sauf: { 'm-paul': [2] } },
    })
  })
})

describe('Obras — obra existante', () => {
  it('Jean ne vient plus le jeudi : jeudi sans lui, les autres jours intacts, seul le calendrier s’enregistre', async () => {
    await monter()
    await cliquer(screen.getByRole('button', { name: 'Modifier' }))
    await cliquer(jourDe('Jean Petit', 'jeudi'))
    expect(equipeDuJourAffichee('jeu. 03/12')).toContain('Paul D.')
    expect(equipeDuJourAffichee('jeu. 03/12')).not.toContain('Jean P.')
    expect(equipeDuJourAffichee('lun. 30/11')).toContain('Paul D., Jean P.')
    await cliquer(screen.getByRole('button', { name: /Enregistrer/ }))
    expect(etat.modifications).toEqual([{ table: 'chantiers', id: 'c-villa', changes: { joursTravail: { sauf: { 'm-jean': [4] } } } }])
  })

  it('jours restés en base d’un employé sorti de l’équipe : remis, il vient tous les jours, et l’enregistrement les efface', async () => {
    // Jean ne venait que le lundi, puis a été retiré (onglet Affectations) : ses jours sont restés.
    etat.tables = { chantiers: [{ ...OBRA, membres_ids: ['m-paul'], joursTravail: { sauf: { 'm-jean': [2, 3, 4, 5] } } }], depenses: [] }
    await monter()
    await cliquer(screen.getByRole('button', { name: 'Modifier' }))
    await cliquer(screen.getByRole('checkbox', { name: /^Jean Petit/ }))
    expect(equipeDuJourAffichee('jeu. 03/12')).toContain('Paul D., Jean P.')
    await cliquer(screen.getByRole('button', { name: /Enregistrer/ }))
    expect(etat.modifications).toHaveLength(1)
    expect(etat.modifications[0].changes).toMatchObject({ membres_ids: ['m-paul', 'm-jean'], joursTravail: {} })
  })

  it('samedi coché sur une obra commencée : le samedi passé reste chômé, la fin avance, rien d’autre ne bouge', async () => {
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 0))
    etat.tables = { chantiers: [{ ...OBRA, dateFin: '2026-12-15' }], depenses: [] }
    await monter()
    await cliquer(screen.getByRole('button', { name: 'Modifier' }))
    await cliquer(jourDeLObra('samedi'))
    // Il restait 8, 9, 10, 11, 14 et 15 ; avec le samedi 12 : fin le lundi 14.
    expect(champ('Date de fin').value).toBe('2026-12-14')
    expect(equipeDuJourAffichee('sam. 05/12')).toContain('Personne')
    expect(equipeDuJourAffichee('sam. 12/12')).toContain('Paul D., Jean P.')
    await cliquer(screen.getByRole('button', { name: /Enregistrer/ }))
    expect(etat.modifications).toEqual([{ table: 'chantiers', id: 'c-villa', changes: {
      dateFin: '2026-12-14', joursTravail: { semaine: [1, 2, 3, 4, 5, 6] }, equipe_par_jour: { '2026-12-05': [] },
    } }])
  })

  it('le dernier jour de travail coché ne se décoche pas', async () => {
    etat.tables = { chantiers: [{ ...OBRA, joursTravail: { semaine: [3] } }], depenses: [] }
    await monter()
    await cliquer(screen.getByRole('button', { name: 'Modifier' }))
    expect((jourDeLObra('mercredi') as HTMLInputElement).disabled).toBe(true)
    expect((jourDeLObra('jeudi') as HTMLInputElement).disabled).toBe(false)
  })

  it('avancement en jours de travail : mercredi 02/12, deux jours faits sur cinq', async () => {
    await monter()
    expect(screen.getByText('40%')).toBeTruthy()
  })

  it('en retard et prolongée : jours ouvrés de retard, « +2 jours ouvrés » un lundi mènent au mercredi', async () => {
    vi.setSystemTime(new Date(2026, 11, 7, 10, 0, 0))
    await monter()
    // Fin vendredi 04/12, aujourd'hui lundi 07/12 : le week-end chômé n'est pas du retard, le lundi en est un.
    expect(screen.getByText(/1 jour ouvré de retard/)).toBeTruthy()
    await cliquer(screen.getByRole('button', { name: /Prolonger/ }))
    expect(screen.getByText(/Prévu : 5 jours ouvrés/)).toBeTruthy()
    expect(screen.getByText(/jours ouvrés de plus : fin le 09\/12\/2026/)).toBeTruthy()
    await cliquer(screen.getByRole('button', { name: /Prolonger de 2 jours ouvrés/ }))
    expect(etat.modifications).toEqual([{ table: 'chantiers', id: 'c-villa', changes: { dateFin: '2026-12-09' } }])
  })
})

// Relecture adverse du 30/11/2026 : le signe ⚠️ d'Obras suit la règle commune (Gantt, accueil, Agenda), valeur saisie ou non.
describe('Obras — signe « en retard » sans valeur saisie', () => {
  it.each([
    ['samedi après une fin le vendredi : pas de ⚠️', new Date(2026, 11, 5, 10), null],
    ['lundi : un jour de travail perdu, ⚠️', new Date(2026, 11, 7, 10), 'Villa Lilas ⚠️'],
  ])('%s', async (_cas, maintenant, titreAttendu) => {
    vi.setSystemTime(maintenant)
    etat.tables = { chantiers: [{ ...OBRA, budget: '' }], depenses: [] }
    await monter()
    if (titreAttendu) expect(screen.getByText(titreAttendu)).toBeTruthy()
    else expect(screen.queryByText('Villa Lilas ⚠️')).toBeNull()
  })
})
