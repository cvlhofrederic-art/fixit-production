// @vitest-environment node
// tests/lib/absences-artisan.test.ts
//
// lib/absences-artisan.ts — lecture des absences par le tableau de bord pro (artisan et société). La lecture
// publique de /api/artisan-absences ne renvoie plus que les dates : le motif et le libellé affichés dans l'agenda
// ne sont rendus qu'avec la session du propriétaire de la fiche. Les deux lectures du tableau de bord (ouverture de
// l'agenda, rafraîchissement après une action de l'assistant) passent donc par cette lecture avec jeton.
// Quand la session n'a pas pu être lue, rien n'est demandé ; non reconnue, la réponse ne porte que les dates : dans les
// deux cas, l'agenda garde les absences détaillées qu'il affiche déjà (absencesDetaillees).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const simul = vi.hoisted(() => ({ jetonAcces: vi.fn<() => Promise<string | null>>() }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: simul.jetonAcces }))

import { absencesDetaillees, fusionnerAbsences, lireAbsencesArtisan } from '@/lib/absences-artisan'

const FICHE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () => Response.json({ data: [] }))

beforeEach(() => {
  fetchMock.mockClear()
  simul.jetonAcces.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('lireAbsencesArtisan', () => {
  it('avec une session : la lecture porte le jeton du compte connecté', async () => {
    simul.jetonAcces.mockResolvedValue('jeton-xyz')
    const res = await lireAbsencesArtisan(FICHE)
    expect(res.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(`/api/artisan-absences?artisan_id=${FICHE}`, { headers: { Authorization: 'Bearer jeton-xyz' } })
  })

  // La lecture publique ne rend que les absences à venir (22/12/2026) : vide, elle effaçait de l'agenda les absences passées.
  it('sans jeton lisible : rien n’est demandé, l’agenda garde ce qu’il affiche', async () => {
    simul.jetonAcces.mockResolvedValue(null)
    const reponse = await lireAbsencesArtisan(FICHE)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(absencesDetaillees((await reponse.json()).data)).toBeNull()
  })

  it('identifiant de fiche encodé dans l’adresse', async () => {
    simul.jetonAcces.mockResolvedValue('jeton-xyz')
    await lireAbsencesArtisan('a b&c')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/artisan-absences?artisan_id=a%20b%26c')
  })
})

describe('absencesDetaillees — ce que l’agenda peut afficher à la place de ce qu’il montre déjà', () => {
  const DETAIL = [
    { id: 'abs-1', artisan_id: FICHE, start_date: '2026-12-01', end_date: '2026-12-05', reason: 'Maladie', label: '', created_at: '2026-11-10T08:00:00Z' },
    { id: 'abs-2', artisan_id: FICHE, start_date: '2026-12-20', end_date: '2026-12-22', reason: null, label: null, created_at: '2026-11-12T08:00:00Z' },
  ]
  const DATES_SEULES = DETAIL.map(({ id, artisan_id, start_date, end_date }) => ({ id, artisan_id, start_date, end_date }))

  it('réponse du propriétaire (motif et libellé présents, même vides) : la liste est rendue telle quelle', () => {
    expect(absencesDetaillees(DETAIL)).toEqual(DETAIL)
  })

  it('aucune absence sur le serveur : liste vide, comme avant', () => {
    expect(absencesDetaillees([])).toEqual([])
  })

  it('réponse « dates seules » (session non reconnue) : null, l’agenda garde ce qu’il affiche', () => {
    expect(absencesDetaillees(DATES_SEULES)).toBeNull()
  })

  it('une seule ligne sans détail suffit à écarter la réponse', () => {
    expect(absencesDetaillees([DETAIL[0], DATES_SEULES[1]])).toBeNull()
  })

  // Un cas par tableau : la valeur reçue à la place de la liste (les deux derniers sont des listes dont une ligne
  // n'est pas un objet).
  it.each<[unknown]>([[undefined], [null], ['erreur'], [{ error: 'Failed to fetch absences' }], [[null]], [['abs-1']]])('réponse inattendue (%j) : null', (donnees) => {
    expect(absencesDetaillees(donnees)).toBeNull()
  })
})

// Jusqu'au 28/11/2026, la création d'une absence échouait toujours et l'écran la gardait dans le navigateur seul : la
// première absence vraiment enregistrée ne doit pas faire disparaître ces saisies de l'agenda.
describe('fusionnerAbsences — absences de la base, puis les saisies gardées dans le navigateur seul', () => {
  const EN_BASE = { id: 'abs-base', artisan_id: FICHE, start_date: '2026-12-01', end_date: '2026-12-05', reason: 'Vacances', label: '' }
  const LOCALE = { id: 'abs-locale', artisan_id: FICHE, start_date: '2027-01-10', end_date: '2027-01-12', reason: 'Formation', label: '' }
  const SUPPRIMEE_AILLEURS = { id: 'abs-supprimee', artisan_id: FICHE, start_date: '2026-12-24', end_date: '2026-12-26', reason: 'Personnel', label: '', enBase: true }

  it('saisie gardée seulement dans le navigateur : toujours affichée, après celles de la base, qui sont repérées', () => {
    expect(fusionnerAbsences([EN_BASE], [LOCALE])).toEqual([{ ...EN_BASE, enBase: true }, LOCALE])
  })

  it('même identifiant : la version de la base remplace celle de l’écran', () => {
    const ancienne = { ...EN_BASE, label: 'ancien libellé' }
    expect(fusionnerAbsences([EN_BASE], [ancienne, LOCALE])).toEqual([{ ...EN_BASE, enBase: true }, LOCALE])
  })

  it('absence venue de la base et supprimée depuis (Fixy, autre appareil, collègue) : elle ne revient pas', () => {
    expect(fusionnerAbsences([EN_BASE], [SUPPRIMEE_AILLEURS, LOCALE])).toEqual([{ ...EN_BASE, enBase: true }, LOCALE])
    expect(fusionnerAbsences([], [SUPPRIMEE_AILLEURS, LOCALE])).toEqual([LOCALE])
  })

  it('rien à l’écran : la liste de la base telle quelle, repérée', () => {
    expect(fusionnerAbsences([EN_BASE], [])).toEqual([{ ...EN_BASE, enBase: true }])
  })
})

describe('tableau de bord pro : les absences se lisent avec la session', () => {
  const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8')

  it.each([
    'hooks/dashboard/useAvailability.ts',
    'app/(commun)/pro/dashboard/page.tsx',
  ])('%s lit les absences par lireAbsencesArtisan, plus par un fetch sans session', (fichier) => {
    const source = lire(fichier)
    expect(source).toMatch(/import \{[^}]*\blireAbsencesArtisan\b[^}]*\} from '@\/lib\/absences-artisan'/)
    expect(source).toMatch(/lireAbsencesArtisan\(/)
    expect(source, `${fichier} : lecture des absences sans session`).not.toMatch(/[^a-zA-Z]fetch\(`\/api\/artisan-absences\?/)
  })

  it('rafraîchissement du tableau de bord : une réponse sans détail ne remplace pas les absences affichées', () => {
    // L'ouverture de l'agenda est vérifiée par son comportement (tests/pro-dashboard/agenda-absences.test.tsx) ;
    // le rafraîchissement vit dans la page du tableau de bord, vérifiée ici par sa source.
    const source = lire('app/(commun)/pro/dashboard/page.tsx')
    expect(source).toMatch(/absencesDetaillees\(absJson\.data\)/)
    expect(source, 'réponse des absences reportée sans contrôle').not.toMatch(/setAbsences\(absJson\.data\)/)
  })

  it('rafraîchissement après Fixy (28/11/2026) : même fusion qu’à l’ouverture, fiche affichée, prestations par jour relues', () => {
    const source = lire('app/(commun)/pro/dashboard/page.tsx')
    expect(source).toMatch(/setAbsences\(prev => fusionnerAbsences\(absencesLues, prev\)\)/)
    expect(source).toMatch(/lireAbsencesArtisan\(ficheAgenda \?\? artisan\.id\)/)
    // La route rend { data } : l'ancienne lecture de `dayServices` ne relisait jamais rien.
    expect(source).toMatch(/setDayServices\(dsJson\.data\)/)
    expect(source).not.toMatch(/dsJson\.dayServices/)
  })
})
