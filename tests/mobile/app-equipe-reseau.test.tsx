/**
 * @vitest-environment jsdom
 *
 * Appli « Vitfix Equipa » sans réseau, ou avec un réseau qui ne répond pas. Aucune demande n'y attend plus de 15
 * secondes (apps/equipe/src/reseau.ts) : sans limite, un envoi attend dix minutes sur iPhone, et « A registar... », la
 * connexion et l'ouverture de l'appli restaient en attente, sans issue.
 *
 * L'appli est chargée neuve à chaque test, sous des minuteurs simulés : comme sur le téléphone, Supabase y rafraîchit la
 * session tout seul toutes les 30 secondes, et fait passer les lectures de la session l'une après l'autre.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fuseauValide, heureLocale, type ContextePointage, type PointageEcran } from '@/lib/btp/pointage-regles'

// Clé que Supabase prend par défaut : la changer déconnecterait les téléphones déjà connectés.
const CLE_SESSION = 'sb-projet-equipa-auth-token'
const SANS_RESEAU = 'Sem ligação. Verifique a rede e tente de novo.'
const SOURCES = join(process.cwd(), 'apps/equipe/src')
const HEURE = 3_600_000
const FUSEAU = Intl.DateTimeFormat().resolvedOptions().timeZone

// Heure de tous les tests : le salarié touche « Registar entrada » ou « Registar saída » à cet instant.
const APPUI = Date.parse('2026-12-18T16:00:00Z')

const EN_COURS: PointageEcran = {
  id: 'pointage',
  chantierId: 'obra-silva',
  chantierNom: 'Moradia Silva',
  date: '2026-12-18',
  heureArrivee: '08:00:00',
  heureDepart: null,
  heuresTravaillees: 0,
  mode: 'manuel',
}
const AILLEURS: PointageEcran = { ...EN_COURS, id: 'autre', chantierId: 'obra-norte', chantierNom: 'Armazém Norte' }
const VEILLE: PointageEcran = { ...EN_COURS, date: '2026-12-17', heureArrivee: '22:00:00' }
/** Le même pointage, fermé à cet instant : le serveur l'écrit à l'heure du téléphone. */
const ferme = (instant: number): PointageEcran => ({
  ...EN_COURS,
  heureDepart: heureLocale(instant, fuseauValide(FUSEAU)).heure,
  heuresTravaillees: 9,
})

/** L'écran tel que le serveur le rend, avec ces pointages dans son registre. */
const registre = (...lignes: PointageEcran[]): ContextePointage => ({
  gerant: false,
  rattachement: 'relie',
  moi: { id: 'membre-paulo', nom: 'Paulo' },
  chantiers: [{ id: 'obra-silva', titre: 'Moradia Silva', adresse: '', latitude: null, longitude: null, rayonM: 150 }],
  pointageEnCours: lignes.find(ligne => ligne.heureDepart === null) ?? null,
  pointagesOublies: [],
  historique: lignes,
  pointageAutoActive: false,
  reglageDisponible: true,
})
/** Pointage de la veille, encore ouvert : il n'est plus « em curso ». */
const oublie = (ligne: PointageEcran): ContextePointage => ({ ...registre(ligne), pointageEnCours: null, pointagesOublies: [ligne] })

const session = (dureeMs: number) => ({
  access_token: 'jeton',
  refresh_token: 'suite',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor((Date.now() + dureeMs) / 1000),
  user: { id: 'salarie' },
})
/** Session gardée par le téléphone, dont le jeton expire dans `dureeMs` (négatif : il a déjà expiré). */
const garderSession = (dureeMs: number) => localStorage.setItem(CLE_SESSION, JSON.stringify(session(dureeMs)))

// Le réseau, tel que fetch le rend : coupé, il échoue aussitôt ; bloqué, il ne répond jamais.
const envoi = vi.fn<typeof fetch>()
const coupe = () => Promise.reject(new TypeError('Load failed'))
const bloque = () => new Promise<Response>(() => undefined)

/** Réponses à chaque lecture de l'écran, et à chaque entrée ou sortie, dans l'ordre ; ensuite le serveur ne répond plus. */
type Reponse = ContextePointage | { pointage: PointageEcran } | Response | 'sans réponse'
function serveur(lectures: Reponse[], envois: Reponse[] = []): void {
  envoi.mockImplementation((_adresse, options) => {
    const reponse = (options?.method === 'POST' ? envois : lectures).shift() ?? 'sans réponse'
    if (reponse === 'sans réponse') return bloque()
    return Promise.resolve(reponse instanceof Response ? reponse : Response.json(reponse))
  })
}
const refus = (statut: number, error: string) => Response.json({ error }, { status: statut })

/** La prochaine demande de l'appli attend que le test y réponde. */
function enAttente(): (reponse: unknown) => Promise<void> {
  let repondre: (reponse: Response) => void = () => undefined
  envoi.mockImplementationOnce(() => new Promise<Response>(suite => { repondre = suite }))
  return reponse => act(async () => { repondre(Response.json(reponse)) })
}
/** Entrées et sorties parties vers vitfix.io. */
const envoyees = () => envoi.mock.calls
  .filter(([adresse, options]) => options?.method === 'POST' && !String(adresse).includes('/auth/'))
  .map(([, options]) => JSON.parse(String(options?.body)))

const passer = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const bouton = (nom: string) => screen.getByRole('button', { name: nom })
const toucher = async (nom: string) => {
  fireEvent.click(bouton(nom))
  await passer(0)
}
/** Le téléphone retrouve le réseau : l'appli relit l'écran. */
const reseauRevenu = async () => {
  await act(async () => { window.dispatchEvent(new Event('online')) })
  await passer(0)
}

/** L'appli à son lancement. */
async function lancer(): Promise<void> {
  const { App } = await import('@/apps/equipe/src/App')
  render(<App />)
  await passer(0)
}
/** L'appli ouverte par un salarié connecté. */
async function ouvrir(): Promise<void> {
  garderSession(HEURE)
  await lancer()
}

/**
 * Jeton expiré : le salarié touche ce bouton, range son téléphone pendant que la session se rafraîchit, et le rouvre trois
 * heures plus tard. Les minuteurs de l'appli dorment avec le téléphone, seule l'heure avance.
 */
async function toucherPuisDormir(nom: string): Promise<void> {
  serveur([registre(EN_COURS)])
  await ouvrir()
  vi.setSystemTime(APPUI + 2 * HEURE)
  let rafraichir: (reponse: Response) => void = () => undefined
  envoi.mockImplementation(async adresse => String(adresse).includes('/auth/v1/token')
    ? new Promise<Response>(suite => { rafraichir = suite })
    : Response.json(registre(EN_COURS)))
  await toucher(nom)
  vi.setSystemTime(APPUI + 5 * HEURE)
  await act(async () => { rafraichir(Response.json(session(HEURE))) })
  await passer(0)
}

beforeEach(() => {
  vi.useFakeTimers({ now: APPUI })
  vi.resetModules()
  vi.stubGlobal('__SUPABASE_URL__', 'https://projet-equipa.supabase.co')
  vi.stubGlobal('__SUPABASE_ANON_KEY__', 'cle-publique')
  vi.stubGlobal('__BASE_API__', 'https://vitfix.io')
  envoi.mockReset()
  vi.stubGlobal('fetch', envoi)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('ouverture de l’appli, jeton expiré (plus d’une heure sans s’en servir)', () => {
  it.each([
    { cas: 'réseau coupé', reseau: coupe },
    { cas: 'réseau bloqué', reseau: bloque },
  ])('$cas : « Sem ligação » en 15 secondes, et jamais la connexion à un salarié connecté', async ({ reseau }) => {
    garderSession(-HEURE)
    envoi.mockImplementation(reseau)
    await lancer()
    await passer(15_000)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)

    await passer(5 * 60_000)
    await toucher('Tentar de novo')
    await passer(5 * 60_000)
    expect(bouton('Tentar de novo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrar' })).not.toBeInTheDocument()
    expect(localStorage.getItem(CLE_SESSION)).not.toBeNull()
  })

  it('le réseau revient : l’appli s’ouvre toute seule', async () => {
    garderSession(-HEURE)
    envoi.mockImplementation(bloque)
    await lancer()
    await passer(20_000)
    envoi.mockImplementation(async adresse => Response.json(String(adresse).includes('/auth/v1/token') ? session(HEURE) : registre()))
    await passer(40_000)
    expect(bouton('Registar entrada')).toBeEnabled()
  })

  it('la session arrive juste avant la limite, sa lecture attend encore : l’appli reste ouverte', async () => {
    garderSession(-HEURE)
    envoi.mockImplementation(async () => Response.json(registre()))
    const rafraichir = enAttente()
    const { supabase } = await import('@/apps/equipe/src/supabase')
    vi.spyOn(supabase.auth, 'getSession').mockReturnValueOnce(new Promise<never>(() => undefined))
    await lancer()
    await passer(14_000)
    await rafraichir(session(HEURE))
    await passer(1_000)
    expect(bouton('Registar entrada')).toBeEnabled()
  })

  // Téléphone verrouillé pendant l'attente : au réveil, Supabase rend son échec sans attendre la limite.
  it('échec réseau rendu avant la limite : « Sem ligação » aussi', async () => {
    garderSession(-HEURE)
    envoi.mockImplementation(coupe)
    const { supabase } = await import('@/apps/equipe/src/supabase')
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Load failed', 0) })
    await lancer()
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
  })

  it('session fermée par le serveur : la connexion', async () => {
    garderSession(-HEURE)
    envoi.mockImplementation(async () => Response.json({ code: 'refresh_token_not_found', message: 'x' }, { status: 400 }))
    await lancer()
    await passer(0)
    expect(bouton('Entrar')).toBeInTheDocument()
  })

  it('téléphone jamais connecté : la connexion, même sans réseau', async () => {
    envoi.mockImplementation(coupe)
    await lancer()
    expect(bouton('Entrar')).toBeInTheDocument()
  })
})

describe('connexion', () => {
  it('sans réponse : « Sem ligação » en 15 secondes, et « Entrar » se touche de nouveau', async () => {
    envoi.mockImplementation(bloque)
    await lancer()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'salarie@example.com' } })
    fireEvent.change(screen.getByLabelText('Palavra-passe'), { target: { value: 'x' } })
    fireEvent.click(bouton('Entrar'))
    await passer(14_999)
    expect(bouton('A entrar...')).toBeDisabled()

    await passer(1)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
    expect(bouton('Entrar')).toBeEnabled()
  })
})

describe('entrée ou sortie sans réponse du serveur', () => {
  it.each([
    { envoye: 'Registar entrada', avant: registre(), apres: registre(EN_COURS), propose: 'Registar saída' },
    { envoye: 'Registar saída', avant: registre(EN_COURS), apres: registre(ferme(APPUI)), propose: 'Registar entrada' },
    // L'heure est celle du serveur : ici le téléphone avance d'une minute.
    { envoye: 'Registar saída', avant: registre(EN_COURS), apres: registre(ferme(APPUI - 60_000)), propose: 'Registar entrada' },
  ])('« $envoye » pourtant enregistrée : l’écran relu le montre, sans dire de recommencer', async ({ envoye, avant, apres, propose }) => {
    serveur([avant, apres])
    await ouvrir()
    await toucher(envoye)
    await passer(14_999)
    expect(bouton('A registar...')).toBeDisabled()

    await passer(1)
    expect(bouton(propose)).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    { envoye: 'Registar entrada', avant: registre(), relu: 'rien en cours', apres: registre(), propose: 'Registar entrada' },
    { envoye: 'Registar entrada', avant: registre(), relu: 'une autre obra en cours', apres: registre(AILLEURS), propose: 'Registar saída' },
    { envoye: 'Registar entrada', avant: registre(), relu: 'service en panne', apres: refus(503, ''), propose: 'Registar entrada' },
    { envoye: 'Registar entrada', avant: registre(ferme(APPUI - 60_000)), relu: 'la sortie d’il y a une minute', apres: registre(ferme(APPUI - 60_000)), propose: 'Registar entrada' },
    { envoye: 'Registar saída', avant: registre(EN_COURS), relu: 'toujours en cours', apres: registre(EN_COURS), propose: 'Registar saída' },
    { envoye: 'Registar saída', avant: registre(EN_COURS), relu: 'fermé plus tôt par le gérant', apres: registre(ferme(APPUI - HEURE)), propose: 'Registar entrada' },
    { envoye: 'Registar saída', avant: registre(VEILLE), relu: 'refermé sans heures, minuit passé', apres: registre({ ...VEILLE, heureDepart: VEILLE.heureArrivee }), propose: 'Registar entrada' },
    { envoye: 'Registar saída', avant: registre(VEILLE), relu: 'oublié la veille', apres: oublie(VEILLE), propose: 'Registar entrada' },
  ])('« $envoye » sans trace à l’écran relu ($relu) : « Sem ligação »', async ({ envoye, avant, apres, propose }) => {
    serveur([avant, apres])
    await ouvrir()
    await toucher(envoye)
    await passer(15_000)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
    expect(bouton(propose)).toBeEnabled()
  })

  it('relecture sans réponse elle aussi : l’échec se dit au bout de 30 secondes', async () => {
    serveur([registre()])
    await ouvrir()
    await toucher('Registar entrada')
    await passer(29_999)
    expect(bouton('A registar...')).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await passer(1)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)

    await toucher('Registar entrada')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // La demande tombe n'importe quand entre deux rafraîchissements automatiques de la session.
  it.each([0, 10, 20])('jeton expiré entre-temps, réseau bloqué (%i s après un rafraîchissement) : 30 secondes aussi', async decalage => {
    serveur([registre()])
    await ouvrir()
    vi.setSystemTime(APPUI + 2 * HEURE)
    await passer(30_000 + decalage * 1000)
    await toucher('Registar entrada')
    await passer(29_999)
    expect(bouton('A registar...')).toBeDisabled()

    await passer(1)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
  })

  it('téléphone rangé pendant l’attente, rouvert trois heures plus tard : la sortie ne part pas toute seule, à la mauvaise heure', async () => {
    await toucherPuisDormir('Registar saída')
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
    expect(bouton('Registar saída')).toBeEnabled()
    expect(envoyees()).toEqual([])
  })

  it('le message reste quand l’écran est relu tout seul, et part avec « Atualizar »', async () => {
    serveur([registre(), registre(), registre(), registre()])
    await ouvrir()
    await toucher('Registar entrada')
    await passer(15_000)
    await reseauRevenu()
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)

    await toucher('Atualizar')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('une relecture partie avant l’échec n’efface pas son message', async () => {
    serveur([registre(), 'sans réponse', registre()])
    await ouvrir()
    await toucher('Registar entrada')
    await passer(5_000)
    const repondre = enAttente()
    await reseauRevenu()
    await passer(10_000)
    expect(bouton('A registar...')).toBeDisabled()
    await repondre(registre())
    await passer(15_000)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
  })

  it('arrivée en retard au serveur : dès que l’écran relu la montre, le message part', async () => {
    serveur([registre(EN_COURS), registre(EN_COURS), registre(ferme(APPUI + 16_000))])
    await ouvrir()
    await toucher('Registar saída')
    await passer(15_000)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)

    await reseauRevenu()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(bouton('Registar entrada')).toBeEnabled()
  })

  it('arrivée en retard, et recommencée : pas de « Nenhum registo em curso. » pour une sortie enregistrée', async () => {
    serveur(
      [registre(EN_COURS), registre(EN_COURS), registre(ferme(APPUI + 16_000))],
      ['sans réponse', refus(404, 'aucun_pointage_en_cours')],
    )
    await ouvrir()
    await toucher('Registar saída')
    await passer(10 * 60_000)
    await toucher('Registar saída')
    expect(bouton('Registar entrada')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('« Atualizar » entre les deux essais efface le message, pas l’heure du premier', async () => {
    serveur(
      [registre(EN_COURS), registre(EN_COURS), registre(EN_COURS), registre(ferme(APPUI + 16_000))],
      ['sans réponse', refus(404, 'aucun_pointage_en_cours')],
    )
    await ouvrir()
    await toucher('Registar saída')
    await passer(15_000)
    await toucher('Atualizar')
    await passer(10 * 60_000)
    await toucher('Registar saída')
    expect(bouton('Registar entrada')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('l’heure d’une entrée sans réponse ne compte pas pour la sortie d’une autre obra', async () => {
    const fermeeEntreTemps = { ...ferme(APPUI + 20 * 60_000), id: AILLEURS.id }
    serveur([registre(), registre(AILLEURS), registre(fermeeEntreTemps)], ['sans réponse', refus(404, 'aucun_pointage_en_cours')])
    await ouvrir()
    await toucher('Registar entrada')
    await passer(40 * 60_000)
    await toucher('Registar saída')
    expect(screen.getByRole('alert')).toHaveTextContent('Nenhum registo em curso.')
  })

  it('le réseau revient pendant l’attente : l’écran relu montre l’entrée, l’abandon de la demande ne dit plus rien', async () => {
    serveur([registre(), registre(EN_COURS), 'sans réponse', registre(ferme(APPUI + HEURE))])
    await ouvrir()
    await toucher('Registar entrada')
    await passer(10_000)
    await reseauRevenu()
    await passer(60_000)
    expect(bouton('Registar saída')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // Ni plus tard, quand le gérant ferme ce pointage.
    await reseauRevenu()
    expect(bouton('Registar entrada')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('entrée ou sortie à laquelle le serveur a répondu', () => {
  it.each([
    { envoye: 'Registar entrada', action: 'arrivee', avant: registre(), rendu: EN_COURS, propose: 'Registar saída', heures: '08:00 — …' },
    { envoye: 'Registar saída', action: 'depart', avant: registre(EN_COURS), rendu: { ...EN_COURS, heureDepart: '17:00:00', heuresTravaillees: 9 }, propose: 'Registar entrada', heures: '08:00 — 17:00' },
  ])('« $envoye » enregistrée, puis plus de réseau : l’écran la montre, sans dire de recommencer', async ({ envoye, action, avant, rendu, propose, heures }) => {
    serveur([avant], [{ pointage: rendu }])
    await ouvrir()
    await toucher(envoye)
    expect(envoyees()).toEqual([{ action, mode: 'manuel', chantierId: 'obra-silva', fuseau: FUSEAU }])
    await passer(15_000)
    expect(bouton(propose)).toBeEnabled()
    expect(screen.getByRole('listitem')).toHaveTextContent(heures)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('enregistrée : l’écran est relu, sans l’oubli de la veille que le serveur a régularisé', async () => {
    const veille = { ...VEILLE, id: 'veille' }
    serveur([oublie(veille), registre(EN_COURS, { ...veille, heureDepart: veille.heureArrivee })], [{ pointage: EN_COURS }])
    await ouvrir()
    expect(screen.getByText('Saídas não registadas, a regularizar com o seu responsável')).toBeInTheDocument()

    await toucher('Registar entrada')
    expect(bouton('Registar saída')).toBeEnabled()
    expect(screen.queryByText('Saídas não registadas, a regularizar com o seu responsável')).not.toBeInTheDocument()
  })

  it('une relecture partie avant la sortie, arrivée après, ne remet pas « A trabalhar desde »', async () => {
    serveur([registre(EN_COURS)], [{ pointage: ferme(APPUI) }])
    await ouvrir()
    const repondre = enAttente()
    await toucher('Atualizar')
    await toucher('Registar saída')
    await repondre(registre(EN_COURS))
    await passer(15_000)
    expect(bouton('Registar entrada')).toBeEnabled()
    expect(screen.queryByText(/A trabalhar desde/)).not.toBeInTheDocument()
  })

  it('une relecture ratée pendant l’envoi, ou juste après, ne laisse pas son message sur une sortie enregistrée', async () => {
    serveur([registre(EN_COURS), refus(503, ''), 'sans réponse', refus(503, '')])
    await ouvrir()
    const repondre = enAttente()
    await toucher('Registar saída')
    await reseauRevenu()
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await repondre({ pointage: ferme(APPUI) })
    expect(screen.queryByText(/A trabalhar desde/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await reseauRevenu()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await passer(15_000)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('refusée faute de session, mais l’écran se relit ensuite : la session est bonne, seule la sortie est à refaire', async () => {
    serveur([registre(EN_COURS), registre(EN_COURS)], [refus(401, 'Non autorisé')])
    await ouvrir()
    await toucher('Registar saída')
    expect(screen.getByRole('alert')).toHaveTextContent('A sua sessão terminou. Entre de novo.')
    expect(bouton('Entrar de novo')).toBeEnabled()

    await reseauRevenu()
    expect(screen.getByRole('alert')).toHaveTextContent('O registo não foi guardado. Tente novamente.')
    expect(bouton('Atualizar')).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Entrar de novo' })).not.toBeInTheDocument()
  })

  it('sortie refusée : le message du serveur reste, même si l’écran relu ne montre plus rien en cours', async () => {
    serveur([registre(EN_COURS), registre(ferme(APPUI - HEURE)), registre(ferme(APPUI - HEURE))], [refus(404, 'aucun_pointage_en_cours')])
    await ouvrir()
    await toucher('Registar saída')
    await reseauRevenu()
    expect(screen.getByRole('alert')).toHaveTextContent('Nenhum registo em curso.')
    expect(bouton('Registar entrada')).toBeEnabled()
  })
})

describe('relecture de l’écran', () => {
  it('son échec se dit, puis s’efface dès que l’écran est relu ou qu’une entrée est envoyée', async () => {
    serveur([registre(), refus(503, ''), registre(), refus(503, '')])
    await ouvrir()
    await toucher('Atualizar')
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    await reseauRevenu()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await toucher('Atualizar')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await toucher('Registar entrada')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('téléphone rangé pendant une relecture, rouvert trois heures plus tard : elle aboutit, sans message', async () => {
    await toucherPuisDormir('Atualizar')
    expect(bouton('Atualizar')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('le réseau revient pendant une relecture bloquée : l’abandon de celle-ci ne dit plus « Sem ligação »', async () => {
    garderSession(HEURE)
    envoi.mockImplementation(async () => Response.json(registre()))
    await lancer()
    envoi.mockImplementationOnce(bloque)
    fireEvent.click(bouton('Atualizar'))
    await passer(10_000)
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await passer(60_000)
    expect(bouton('Registar entrada')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('la session ne se lit pas (verrou de Supabase tenu plus de 10 secondes) : « Sem ligação », pas une autre erreur', async () => {
    garderSession(HEURE)
    envoi.mockImplementation(async () => Response.json(registre()))
    await lancer()
    const { supabase } = await import('@/apps/equipe/src/supabase')
    vi.spyOn(supabase.auth, 'getSession').mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError'))
    fireEvent.click(bouton('Atualizar'))
    await passer(0)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
  })

  it('échec réseau rendu par Supabase : « Sem ligação », pas « a sua sessão terminou »', async () => {
    garderSession(HEURE)
    envoi.mockImplementation(async () => Response.json(registre()))
    await lancer()
    const { supabase } = await import('@/apps/equipe/src/supabase')
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Load failed', 0) })
    fireEvent.click(bouton('Atualizar'))
    await passer(0)
    expect(screen.getByRole('alert')).toHaveTextContent(SANS_RESEAU)
    expect(bouton('Sair')).toBeInTheDocument()
  })
})

describe('« Sair »', () => {
  // Rechargée, l'appli repart de ce que le téléphone garde : ce qui attendait encore disparaît avec l'ancien écran.
  const recharger = vi.fn(() => { vi.clearAllTimers() })

  /** Appli ouverte et connectée, puis « Sair » touché quand le réseau n'est plus le même. */
  async function sortir(reseau: () => Promise<Response>, jetonExpire: boolean): Promise<void> {
    recharger.mockClear()
    vi.stubGlobal('location', { href: location.href, reload: recharger })
    garderSession(HEURE)
    envoi.mockImplementation(async () => Response.json(registre()))
    await lancer()
    envoi.mockImplementation(reseau)
    if (jetonExpire) {
      vi.setSystemTime(Date.now() + 2 * HEURE)
      await passer(30_000)
    }
    fireEvent.click(bouton('Sair'))
  }

  it.each([
    { cas: 'réseau coupé', reseau: coupe, jetonExpire: false, attente: 0 },
    { cas: 'réseau bloqué', reseau: bloque, jetonExpire: false, attente: 15_000 },
    { cas: 'réseau coupé et jeton expiré', reseau: coupe, jetonExpire: true, attente: 15_000 },
    { cas: 'réseau bloqué et jeton expiré', reseau: bloque, jetonExpire: true, attente: 15_000 },
  ])('$cas : ce téléphone est quand même déconnecté, en 15 secondes au plus', async ({ reseau, jetonExpire, attente }) => {
    await sortir(reseau, jetonExpire)
    await passer(attente)
    expect(recharger).toHaveBeenCalledOnce()

    cleanup()
    vi.resetModules()
    await lancer()
    expect(bouton('Entrar')).toBeInTheDocument()
    expect(localStorage.getItem(CLE_SESSION)).toBeNull()
  })

  it('une seule action à la fois : ni « Sair » pendant l’envoi d’une entrée, ni entrée pendant la déconnexion', async () => {
    vi.stubGlobal('location', { href: location.href, reload: recharger })
    serveur([registre()])
    await ouvrir()
    await toucher('Registar entrada')
    expect(bouton('Sair')).toBeDisabled()

    await passer(30_000)
    await toucher('Sair')
    expect(bouton('Sair')).toBeDisabled()
    expect(bouton('Registar entrada')).toBeDisabled()
  })

  it('« Entrar de novo » depuis la fiche d’une obra : rien ne part non plus pendant la déconnexion', async () => {
    vi.stubGlobal('scrollTo', vi.fn())
    serveur([registre(EN_COURS), refus(401, 'Non autorisé')])
    await ouvrir()
    fireEvent.click(screen.getByRole('tab', { name: 'Obras' }))
    await toucher('Moradia Silva')
    await toucher('Entrar de novo')
    await toucher('Voltar às obras')
    expect(bouton('Moradia Silva')).toBeDisabled()
    expect(bouton('Sair')).toBeDisabled()
    fireEvent.click(screen.getByRole('tab', { name: 'Horas' }))
    expect(bouton('Registar saída')).toBeDisabled()
  })

  it('avec du réseau : le serveur ferme la session de ce téléphone, et d’elle seule', async () => {
    await sortir(async () => new Response(null, { status: 204 }), false)
    await passer(0)
    expect(String(envoi.mock.lastCall?.[0])).toBe('https://projet-equipa.supabase.co/auth/v1/logout?scope=local')
    expect(bouton('Entrar')).toBeInTheDocument()
    expect(localStorage.getItem(CLE_SESSION)).toBeNull()
    expect(recharger).not.toHaveBeenCalled()
  })
})

describe('apps/equipe/src/reseau.ts', () => {
  it('une réponse arrivée à temps est rendue telle quelle, et la limite est levée', async () => {
    const { demander } = await import('@/apps/equipe/src/reseau')
    const reponse = new Response('{}')
    envoi.mockResolvedValue(reponse)
    await expect(demander('https://vitfix.io/api/btp/pointage', { method: 'POST' })).resolves.toBe(reponse)
    expect(envoi).toHaveBeenCalledWith('https://vitfix.io/api/btp/pointage', { method: 'POST' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aucune demande de l’appli ne part sans cette limite', () => {
    const appelants = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
      .filter(nom => /\.tsx?$/.test(nom))
      .filter(nom => /(?<![\w.])fetch\(/.test(readFileSync(join(SOURCES, nom), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')))
    expect(appelants).toEqual(['reseau.ts'])
  })
})
