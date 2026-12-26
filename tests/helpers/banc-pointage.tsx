/**
 * Banc de l'écran Pointage : horloge simulée, faux serveur de pointage, fausse localisation, fausse appli iPhone et
 * tables de la société en mémoire. Tout ce qui sort de l'écran (envois, messages, demandes de position, zones posées)
 * va dans un journal daté : deux écrans qui font la même chose écrivent le même journal. Données fictives.
 */
import { act } from '@testing-library/react'
import { vi } from 'vitest'
import type { ContextePointage, PointageEcran } from '@/lib/btp/pointage-regles'

/** Tirage au sort reproductible (mulberry32) : la même graine donne la même suite d'actions. */
export function tirage(graine: number): () => number {
  let etat = graine >>> 0
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0
    let t = etat
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

export const VILLA = { id: 'c-villa', titre: 'Villa', adresse: '1 rue des Essais', latitude: 43.3, longitude: 5.4, rayonM: 100 }
/** À 556 m de la villa. */
export const DEPOT = { id: 'c-depot', titre: 'Dépôt', adresse: '2 rue des Essais', latitude: 43.305, longitude: 5.4, rayonM: 150 }
export const CAVE = { id: 'c-cave', titre: 'Cave', adresse: '', latitude: null, longitude: null, rayonM: 100 }

export const contexteRelie = (surcharge: Partial<ContextePointage> = {}): ContextePointage => ({
  gerant: false, rattachement: 'relie', moi: { id: 'm-essai', nom: 'Rui Exemplo' },
  chantiers: [VILLA, DEPOT, CAVE], pointageEnCours: null, pointagesOublies: [], historique: [],
  pointageAutoActive: true, reglageDisponible: true, appareilArrierePlan: null, ...surcharge,
})

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')
export const jourDe = (d: Date): string => `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`
const heureDe = (d: Date): string => [d.getHours(), d.getMinutes(), d.getSeconds()].map(deuxChiffres).join(':')

type Ligne = Record<string, unknown> & { id: string }

class Banc {
  contexte = contexteRelie()
  journal: string[] = []
  /** Réponse à la place de la prochaine : un code de refus, ou 'reseau' (aucune réponse). */
  refus: string[] = []
  /** Délai de chaque réponse du serveur, en ms. */
  delai = 0
  relectureEnPanne = false
  tables: Record<string, Ligne[]> = {}
  /** Prochaines écritures refusées par /api/btp. */
  ecrituresRefusees = 0
  /** Position rendue par une adresse cherchée. */
  geocodage: { latitude: number; longitude: number; precise: boolean } | null = null
  autorisation: PermissionState = 'granted'
  zones = new Map<string, unknown>()
  /** Autorisation donnée à l'appli. */
  toujours = true
  private suivi: PositionCallback | null = null
  private echecDuSuivi: PositionErrorCallback | null = null
  private compteur = 0
  private abonnes = new Set<() => void>()

  noter(quoi: string, detail?: unknown): void {
    const instant = new Date(Date.now())
    this.journal.push(`${jourDe(instant)} ${heureDe(instant)} ${quoi}${detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`)
  }

  /** Envois seuls, sans leur heure. */
  envois(): Array<Record<string, unknown>> {
    return this.journal.flatMap((ligne) => (ligne.includes(' envoi ') ? [JSON.parse(ligne.slice(ligne.indexOf('{')))] : []))
  }

  /** À appeler avant chaque essai, puis `retirer` après. */
  installer(contexte: ContextePointage, instant: Date): void {
    // Tout repart de zéro, sauf les fonctions déjà données aux modules simulés : elles sont liées à ce banc.
    Object.assign(this, Object.fromEntries(Object.entries(new Banc()).filter(([, valeur]) => typeof valeur !== 'function')), { contexte: structuredClone(contexte) })
    vi.useFakeTimers()
    vi.setSystemTime(instant)
    localStorage.clear()
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      watchPosition: (suivi: PositionCallback, echec: PositionErrorCallback) => {
        this.suivi = suivi
        this.echecDuSuivi = echec
        this.noter('position suivie')
        return ++this.compteur
      },
      clearWatch: (id: number) => {
        this.noter('position arrêtée', id)
        this.suivi = null
      },
      getCurrentPosition: () => this.noter('position demandée'),
    } })
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: this.autorisation }) } })
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => this.repondre(String(url), init))
  }

  retirer(): void {
    vi.useRealTimers()
    vi.restoreAllMocks()
    localStorage.clear()
    delete (window as Window & { Capacitor?: unknown }).Capacitor
    for (const cle of ['geolocation', 'permissions']) delete (navigator as unknown as Record<string, unknown>)[cle]
    delete (document as unknown as Record<string, unknown>).visibilityState
  }

  // ── Serveur de pointage ────────────────────────────────────────────────────

  private async repondre(url: string, init?: RequestInit): Promise<Response> {
    const corps = init?.method === 'POST' ? JSON.parse(String(init.body)) as Record<string, unknown> : null
    this.noter(corps ? 'envoi' : 'lecture', corps ?? url)
    if (this.delai > 0) await new Promise((suite) => setTimeout(suite, this.delai))
    if (!corps && this.relectureEnPanne) throw new Error('réseau coupé')
    if (!corps) return new Response(JSON.stringify(this.contexte), { status: 200 })
    const refus = this.refus.shift()
    if (refus === 'reseau') throw new Error('réseau coupé')
    if (refus) return new Response(JSON.stringify({ error: refus }), { status: 409 })
    return new Response(JSON.stringify(this.appliquer(corps)), { status: 200 })
  }

  private appliquer(corps: Record<string, unknown>): Record<string, unknown> {
    const c = this.contexte
    if (corps.action === 'reglage_auto') c.pointageAutoActive = corps.actif === true
    if (corps.action === 'appareil') {
      c.appareilArrierePlan = `app-${++this.compteur}`
      return { appareil: c.appareilArrierePlan, jeton: `jeton-de-test-${'x'.repeat(29)}`, url: 'https://vitfix.io/api/btp/pointage/evenement' }
    }
    if (corps.action === 'appareil_retirer') {
      c.appareilArrierePlan = null
      return { retires: 1 }
    }
    if (corps.action === 'arrivee') this.ouvrir(String(corps.chantierId), String(corps.mode))
    if (corps.action === 'depart') this.fermer()
    return { pointage: null }
  }

  /** Ouvre un pointage, comme le ferait une arrivée (`mode` : à la main ou automatique). */
  ouvrir(chantierId: string, mode: string): void {
    this.fermer()
    const maintenant = new Date(Date.now())
    const chantierNom = [VILLA, DEPOT, CAVE].find(({ id }) => id === chantierId)?.titre ?? ''
    this.contexte.pointageEnCours = {
      id: `p-${++this.compteur}`, chantierId, chantierNom, date: jourDe(maintenant), heureArrivee: heureDe(maintenant),
      heureDepart: null, heuresTravaillees: 0, mode,
    }
    this.contexte.historique = [this.contexte.pointageEnCours, ...this.contexte.historique]
  }

  fermer(): void {
    const ouvert = this.contexte.pointageEnCours
    if (!ouvert) return
    const maintenant = new Date(Date.now())
    const heures = Math.max(0, (Date.now() - Date.parse(`${ouvert.date}T${ouvert.heureArrivee}`)) / 3_600_000)
    const ferme: PointageEcran = { ...ouvert, heureDepart: heureDe(maintenant), heuresTravaillees: Math.round(heures * 100) / 100 }
    this.contexte.pointageEnCours = null
    this.contexte.historique = this.contexte.historique.map((p) => (p.id === ouvert.id ? ferme : p))
  }

  // ── Téléphone ──────────────────────────────────────────────────────────────

  /** Le téléphone se trouve à `metres` au nord de la villa. */
  async position(metres: number, precision = 10): Promise<void> {
    await act(async () => {
      this.suivi?.({ coords: { latitude: VILLA.latitude + metres / 111_195, longitude: VILLA.longitude, accuracy: precision }, timestamp: Date.now() } as unknown as GeolocationPosition)
    })
  }

  /** 1 : localisation refusée ; 2 : position introuvable. */
  async echecPosition(code: 1 | 2): Promise<void> {
    await act(async () => { this.echecDuSuivi?.({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' } as GeolocationPositionError) })
  }

  async avancer(secondes: number): Promise<void> {
    await act(async () => { await vi.advanceTimersByTimeAsync(secondes * 1000) })
  }

  /** Téléphone en veille : l'heure passe, aucun minuteur ne tourne. */
  veille(minutes: number): void {
    vi.setSystemTime(Date.now() + minutes * 60_000)
  }

  async visible(oui: boolean): Promise<void> {
    Object.defineProperty(document, 'visibilityState', { value: oui ? 'visible' : 'hidden', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    })
  }

  /** L'appli Vitfix Pro, sur iPhone par défaut. */
  dansLAppli(plateforme: 'ios' | 'android' = 'ios'): void {
    Object.assign(window, { Capacitor: { isNativePlatform: () => true, getPlatform: () => plateforme, isPluginAvailable: (nom: string) => nom === 'BackgroundGeolocation' } })
  }

  /** Module natif de l'appli : `vi.mock('@capgo/background-geolocation', …)` rend `{ BackgroundGeolocation }`. */
  readonly natif = (): object => {
    const etats = () => ({ location: 'granted', backgroundLocation: this.toujours ? 'granted' : 'denied' })
    const methodes: Record<string, (...zones: Array<{ identifier: string }>) => unknown> = {
      requestPermissions: etats, checkPermissions: etats,
      getMonitoredGeofences: () => ({ regions: [...this.zones.keys()] }),
      removeAllGeofences: () => this.zones.clear(),
      addGeofence: (zone) => this.zones.set(zone.identifier, zone),
    }
    // Comme le vrai pont : toute propriété lue est une méthode.
    return new Proxy({}, { get: (_, nom) => (typeof nom === 'symbol' ? undefined : async (...args: Array<{ identifier: string }>) => {
      if (nom !== 'checkPermissions' && nom !== 'getMonitoredGeofences') this.noter(`appli ${nom}`)
      await Promise.resolve()
      return methodes[nom]?.(...args)
    }) })
  }

  /** Messages de l'écran : `vi.mock('sonner', …)`. */
  readonly messages = (): object => Object.fromEntries(['success', 'error', 'warning', 'info'].map((genre) => [genre, (texte: string) => this.noter(`message ${genre}`, texte)]))

  // ── Tables de la société (useBTPData) ──────────────────────────────────────

  abonner = (rappel: () => void): (() => void) => {
    this.abonnes.add(rappel)
    return () => this.abonnes.delete(rappel)
  }

  private ecrire(table: string, quoi: string, detail: unknown, lignes: () => Ligne[]): boolean {
    this.noter(`${quoi} ${table}`, detail)
    if (this.ecrituresRefusees > 0) {
      this.ecrituresRefusees -= 1
      return false
    }
    this.tables = { ...this.tables, [table]: lignes() }
    this.abonnes.forEach((rappel) => rappel())
    return true
  }

  lignes = (table: string): Ligne[] => (this.tables[table] ??= [])

  ecritures(table: string) {
    return {
      add: async (ligne: Record<string, unknown>) => {
        const neuve = { ...ligne, id: `n-${++this.compteur}` }
        return this.ecrire(table, 'ajout', ligne, () => [neuve, ...this.lignes(table)]) ? neuve : null
      },
      update: async (id: string, changements: Record<string, unknown>) => this.ecrire(table, 'modification', { id, ...changements },
        () => this.lignes(table).map((ligne) => (ligne.id === id ? { ...ligne, ...changements } : ligne))),
      remove: async (id: string) => this.ecrire(table, 'suppression', id, () => this.lignes(table).filter((ligne) => ligne.id !== id)),
    }
  }
}

/** Le banc de l'essai en cours. */
export const banc = new Banc()
