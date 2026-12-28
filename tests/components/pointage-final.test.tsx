/**
 * Écran Pointage des heures du design final (components/dashboard/final/pointage) : ce que voit chaque compte, ce que
 * l'écran compte, ce qu'il refuse de compter, et ce qu'il envoie. Ce que l'écran fait des heures d'un salarié est dans
 * pointage-comportement ; les règles de calcul, dans btp-pointages-indicateurs. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/serveur-chantiers')).baseSimulee())

import { toast } from 'sonner'
import { NOTE_A_REGULARISER } from '@/lib/btp/pointage-regles'
import { contexteRelie, DEPOT, VILLA } from '../helpers/banc-pointage'
import { bulles, indicateurs, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import {
  attendre, bouton, champ, chantier, cliquer, contexteDuGerant, demarrerLeServeur, ecritures, etat, membre, ouvrir, pointage, remplir, serveur,
} from '../helpers/pointage-final'

const ANA = ['m-ana', 'Ana Costa'] as const
const RUI = ['m-rui', 'Rui Lopes'] as const
const SUR_B = { chantier_id: 'c-b', chantier_nom: 'Chantier B' }
const SANS_DEPART = { heure_depart: null, heures_travaillees: 0 }

const onglet = async (nom: string) => {
  await cliquer(screen.getByRole('tab', { name: nom }))
  await attendre(100)
}
const alerte = () => propre(screen.queryByRole('alert')?.textContent)
const fenetre = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
const bilan = () => propre(document.querySelector('.rh-cap')?.textContent)
const carteDe = (titre: string) => screen.getByRole('heading', { name: titre }).closest('article')!
/** Ligne de la semaine d'une personne : les sept jours, puis le total. */
const semaine = () => [...document.querySelectorAll('.rh-sem tr')].slice(1).map((ligne) => [...ligne.children].map((c) => propre(c.textContent)))
const messages = () => vi.mocked(toast.error).mock.calls.map(([texte]) => String(texte))

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  demarrerLeServeur()
  etat.base = {
    chantiers: [chantier('c-a', 'Chantier A', { membres_ids: ['m-ana'] }), chantier('c-b', 'Chantier B', { date_debut: '2026-11-03' })],
    membres: [membre('m-ana', 'Ana', 'Costa'), membre('m-rui', 'Rui', 'Lopes', { salaire_net_mensuel: null }), membre('m-eva', 'Eva', 'Dias', { type_compte: 'secretaire' })],
    equipes: [{ id: 'e-1', nom: 'Équipe Une', metier: '', chantier_id: 'c-b', membreIds: ['m-rui'] }],
    pointages: [
      pointage('p-1', '2026-12-22', ANA), pointage('p-2', '2026-12-22', RUI, { ...SUR_B, mode: 'manuel', heures_travaillees: 4, heure_depart: '12:00:00', pause_minutes: 0 }),
      pointage('p-3', '2026-12-21', ANA, { mode: 'geo_confirme' }), pointage('p-4', '2026-12-15', ANA), pointage('p-5', '2026-12-14', RUI, { ...SUR_B, ...SANS_DEPART, notes: NOTE_A_REGULARISER }),
    ],
  }
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('le gérant suit les heures de sa société', () => {
  it('indicateurs, en français puis en portugais', async () => {
    const { container, unmount } = await ouvrir('fr')
    expect(indicateurs(container)).toEqual([
      'Présents le 22/12 2/2 sur 2 chantiers', 'Cette semaine 20 h 8 h la semaine passée', 'Ce mois-ci 28 h sur 2 chantiers', 'À régulariser 1 sortie non pointée',
    ])
    unmount()
    const pt = await ouvrir('pt')
    expect(indicateurs(pt.container)).toEqual([
      'Presentes a 22/12 2/2 em 2 obras', 'Esta semana 20 h 8 h na semana passada', 'Este mês 28 h em 2 obras', 'Por regularizar 1 saída não registada',
    ])
  })

  it('mini graphiques : chaque présent, chaque chantier et chaque jour se nomment', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir()
    const [presents, , mois, aRegulariser] = container.querySelectorAll('.kpi')
    expect(bulles(presents)).toEqual([['c-g', 'Ana Costa · CH-001'], ['c-g', 'Rui Lopes · CH-002']])
    expect(bulles(mois).map(([, texte]) => texte)).toEqual(['CH-001 · 24 h', 'CH-002 · 4 h'])
    expect(bulles(aRegulariser).map(([, texte]) => texte).slice(0, 3)).toEqual(['Lun 21/12 · complet', 'Mar 22/12 · complet', 'Mer 23/12 · aucun pointage'])
  })

  it('heures par jour : le même contenu en tableau pour un lecteur d’écran', async () => {
    await ouvrir()
    expect([...document.querySelectorAll('table.ax-sr tr, .ax-sr table tr')].map((ligne) => [...ligne.children].map((c) => propre(c.textContent)))).toEqual([
      ['Jour', 'CH-001', 'CH-002'], ['Lun 14/12', '0 h', '0 h'], ['Mar 15/12', '8 h', '0 h'], ['Lun 21/12', '8 h', '0 h'], ['Mar 22/12', '8 h', '4 h'],
    ])
  })

  it('main-d’œuvre : heures du mois au coût de chacun ; un coût inconnu se dit et ne compte pas pour zéro', async () => {
    await ouvrir()
    expect(propre(carteDe("Main-d'œuvre par chantier").textContent)).toBe("Main-d'œuvre par chantierMois en cours, coût chargé · 4 h sans coût connuCH-001Chantier A · 24 h392 €CH-002Chantier B · 4 h—")
  })

  it('main-d’œuvre : six barres au plus, et la carte dit combien de chantiers elle laisse', async () => {
    etat.base.pointages = Array.from({ length: 8 }, (_, n) => pointage(`p-${n}`, '2026-12-22', ANA, { chantier_id: null, chantier_nom: `Lieu ${n}`, heures_travaillees: n + 1 }))
    const { unmount } = await ouvrir()
    const carte = propre(carteDe("Main-d'œuvre par chantier").textContent)
    expect(carte).toContain('Mois en cours, coût chargé · 6 sur 8')
    expect(['Lieu 7', 'Lieu 2', 'Lieu 1'].map((nom) => carte?.includes(nom))).toEqual([true, true, false])
    unmount()
    await ouvrir('pt')
    expect(carteDe('Mão de obra por obra')).toHaveTextContent('Este mês, custo com encargos · 6 de 8')
  })

  it('équipe du dernier jour pointé, une ligne par personne', async () => {
    await ouvrir()
    const lignes = within(carteDe('Équipe sur les chantiers')).getAllByRole('row').slice(1)
    expect(lignes.map((ligne) => within(ligne).getAllByRole('cell').map((c) => propre(c.textContent)))).toEqual([
      ['ACAna Costa', 'CH-001', '08:00', '17:00', '8 h', 'Auto (GPS)'], ['RLRui Lopes', 'CH-002', '08:00', '12:00', '4 h', 'Manuel'],
    ])
  })

  it('toucher un chantier montre sa fiche et y mène', async () => {
    const ouvrirChantier = vi.fn()
    await ouvrir('fr', { ouvrirChantier })
    await cliquer(within(carteDe('Équipe sur les chantiers')).getByRole('button', { name: /^CH-002/ }))
    await cliquer(screen.getByRole('button', { name: 'Voir le chantier' }))
    expect(ouvrirChantier).toHaveBeenCalledWith('c-b')
  })

  it('personne n’a jamais pointé : ni chiffre ni graphique vide', async () => {
    etat.base.pointages = []
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([])
    expect(screen.queryByRole('heading', { name: 'Heures par jour' })).toBeNull()
    await onglet('Historique')
    expect(container).toHaveTextContent('Aucun pointage avec ces filtres.')
    expect(container).toHaveTextContent('Aucune heure cette semaine.')
    expect(screen.queryByRole('table')).toBeNull()
    expect(bouton('Exporter en CSV')).toBeDisabled()
  })

  it('aucun mot d’une langue dans l’autre', async () => {
    const tout = async (langue: 'fr' | 'pt', noms: readonly string[]) => {
      const { container, unmount } = await ouvrir(langue)
      const mots = paroles(container)
      for (const nom of noms) {
        await onglet(nom)
        mots.push(...paroles(container))
      }
      unmount()
      return mots
    }
    const enPortugais = new Set(await tout('pt', ['Atribuições', 'Histórico']))
    const communs = (await tout('fr', ['Affectations', 'Historique'])).filter((texte) => enPortugais.has(texte))
    expect([...new Set(communs.map(propre))].sort((a, b) => a!.localeCompare(b!))).toEqual([
      '0 min', '1 rue des Essais Ville-Essai', '1 rue des Essais, Ville-Essai', '60 min', 'AC', 'Ana Costa', 'Auto (GPS)', 'CH-001', 'CH-002', 'Chantier A', 'Chantier B',
      'Conforme', 'ED', 'Équipe Une', 'Eva Dias', 'RL', 'Rubrique', 'Rui Lopes', 'Total',
    ])
  })
})

describe('ce que l’écran refuse d’inventer', () => {
  it('liste coupée : aucun total d’une période que le serveur n’a pas toute rendue', async () => {
    etat.coupees = ['pointages']
    // Le plus ancien jour rendu peut être incomplet : sa sortie oubliée ne compte pas dans « À régulariser ».
    etat.base.pointages = [...etat.base.pointages!.slice(0, 4), pointage('p-6', '2026-12-15', RUI, SANS_DEPART)]
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual(['Présents le 22/12 2/2 sur 2 chantiers', 'Cette semaine 20 h semaine passée : liste incomplète', 'Ce mois-ci — Liste incomplète', 'À régulariser 0 aucun depuis le 16/12/2026'])
    expect(carteDe("Main-d'œuvre par chantier")).toHaveTextContent('Liste incomplète')
    await onglet('Historique')
    expect(bilan()).toBe('7 derniers jours · 3 pointages · 20 h')
    await cliquer('Tout voir')
    expect(bilan()).toBe('Tous les pointages · 5 pointages · Liste incomplète')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:essai', revokeObjectURL: () => undefined }))
    await cliquer('Exporter en CSV')
    expect(toast.warning).toHaveBeenCalledWith("Export incomplet : des pointages d'avant le 16/12/2026 y manquent.")
  })

  it('liste coupée au milieu du dernier jour : même ce jour-là n’a pas de compte sûr', async () => {
    etat.coupees = ['pointages']
    etat.base.pointages = etat.base.pointages!.slice(0, 2)
    const { container } = await ouvrir()
    expect(indicateurs(container).slice(0, 2)).toEqual(['Présents le 22/12 — Liste incomplète', 'Cette semaine — Liste incomplète'])
  })

  it('pointages non lus : pas de zéro, une panne dite, puis relue', async () => {
    const lignes = etat.base.pointages
    etat.base.pointages = null
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Cette semaine — Non chargé')
    expect(alerte()).toBe("Les pointages n'ont pas pu être chargés.")
    etat.base.pointages = lignes
    await cliquer('Réessayer')
    await attendre(100)
    expect(indicateurs(container)[1]).toBe('Cette semaine 20 h 8 h la semaine passée')
  })

  it('lignes abîmées : l’écran tient, sans heure inventée', async () => {
    etat.base.pointages = [pointage('p-x', '', [null, ''], { chantier_id: null, chantier_nom: null, heure_arrivee: null, heure_depart: null, heures_travaillees: 'x', pause_minutes: null, mode: 'inconnu', notes: 3 }), pointage('p-1', '2026-12-22', ANA)]
    etat.base.membres = [membre('m-ana', 'Ana', 'Costa'), { id: 'm-x' }]
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Cette semaine 8 h 0 h la semaine passée')
    await onglet('Historique')
    await cliquer('Tout voir')
    expect(lignesDuTableauDesPointages().map((ligne) => ligne.slice(0, 9))).toEqual([
      ['Mar 22/12/2026', 'ACAna Costa', 'CH-001', '08:00', '17:00', '60 min', '8 h', 'Auto (GPS)', 'Conforme'], ['—', '—', '—', '—', '—', '—', '—', 'Manuel', '—'],
    ])
  })

  it('un chantier supprimé garde le nom noté par le pointage', async () => {
    etat.base.pointages = [pointage('p-1', '2026-12-22', ANA, { chantier_id: 'c-parti', chantier_nom: 'Vieux chantier' })]
    await ouvrir()
    await onglet('Historique')
    expect(lignesDuTableauDesPointages()[0][2]).toBe('Vieux chantier (Chantier supprimé)')
  })

  it('contexte illisible : rien d’autre que la panne, et un nouvel essai', async () => {
    Object.assign(serveur, { contexte: null, statut: 500 })
    const { container } = await ouvrir()
    expect(alerte()).toBe("Le pointage n'a pas pu être chargé.")
    expect(container.querySelector('.kpi')).toBeNull()
    Object.assign(serveur, { contexte: contexteDuGerant(), statut: 200 })
    await cliquer('Réessayer')
    await attendre(100)
    expect(indicateurs(container)).toHaveLength(4)
  })

  it('compte sans accès au module : un refus définitif, sans « Réessayer »', async () => {
    Object.assign(serveur, { contexte: null, statut: 403 })
    const { container } = await ouvrir('pt')
    expect(container).toHaveTextContent('Módulo reservado às empresas de construção.')
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  })
})

const lignesDuTableauDesPointages = () => within(screen.getByRole('table', { name: 'Pointages' })).getAllByRole('row').slice(1)
  .map((ligne) => within(ligne).getAllByRole('cell').map((c) => propre(c.textContent)))
const personnesDuTableau = () => lignesDuTableauDesPointages().map((ligne) => `${ligne[0]} ${ligne[1]}`)

// La maquette ne montre qu'un gérant sans fiche dans l'équipe. Relié, il pointe aussi, et le plus souvent sur son téléphone.
describe('le gérant qui pointe lui-même', () => {
  const relie = (surcharge: Parameters<typeof contexteDuGerant>[0] = {}) => contexteDuGerant({ rattachement: 'relie', moi: { id: 'm-ana', nom: 'Ana Costa' }, chantiers: [VILLA], ...surcharge })
  /** Blocs de l'écran, de haut en bas : le titre de chacun. */
  const blocs = () => [...document.querySelectorAll('.view .kpis, .view .eq-tabs, .view .card-t, .view .rh-not b, .view .rh-sem b, .view [role="status"]')]
    .map((e) => (e.matches('.kpis') && 'indicateurs') || (e.matches('.eq-tabs') && 'onglets') || propre(e.textContent))
  const SES_HEURES = ['Pointage : ce qui est enregistré', 'Pointage automatique', 'Mes chantiers en cours', 'Mes pointages (31 jours)']
  const CELLES_DE_L_EQUIPE = ['Heures par jour', "Main-d'œuvre par chantier", 'Équipe sur les chantiers']
  /** Les tables de la société répondent dès la demande, mais rien n'arrive ; rend de quoi libérer les réponses. */
  const listesEnAttente = () => {
    const { promise, resolve } = Promise.withResolvers<void>()
    const reseau = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const reponse = await reseau(url, init)
      if (String(url).includes('table=')) await promise
      return reponse
    })
    return resolve
  }

  it.each([
    ['au téléphone, juste sous les onglets', 390, [...SES_HEURES, ...CELLES_DE_L_EQUIPE]],
    ['à l’ordinateur, sous les blocs de la maquette', 1366, [...CELLES_DE_L_EQUIPE, ...SES_HEURES]],
  ])('%s', async (_, largeur, attendus) => {
    vi.stubGlobal('innerWidth', largeur)
    serveur.contexte = relie()
    await ouvrir()
    expect(blocs()).toEqual(['indicateurs', 'onglets', ...attendus])
  })

  it('sans fiche dans l’équipe, il ne pointe pas : au téléphone aussi, l’ordre de la maquette', async () => {
    vi.stubGlobal('innerWidth', 390)
    await ouvrir()
    expect(blocs()).toEqual(['indicateurs', 'onglets', ...CELLES_DE_L_EQUIPE, 'Pointage : ce qui est enregistré', 'Pointage indisponible'])
  })

  it('tablette que l’on tourne : l’ordre change, le pointage automatique en route continue', async () => {
    vi.stubGlobal('innerWidth', 1024)
    const arreter = vi.fn()
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition: () => 1, clearWatch: arreter } })
    serveur.contexte = relie()
    await ouvrir()
    await cliquer('Activer le pointage automatique')
    for (const [largeur, premier] of [[760, SES_HEURES[0]], [1024, CELLES_DE_L_EQUIPE[0]]] as const) {
      vi.stubGlobal('innerWidth', largeur)
      act(() => { window.dispatchEvent(new Event('resize')) })
      expect(blocs()[2]).toBe(premier)
      expect(bouton('Arrêter le pointage automatique')).toBeInTheDocument()
    }
    expect(arreter).not.toHaveBeenCalled()
    delete (navigator as unknown as Record<string, unknown>).geolocation
  })

  it('réseau lent : au téléphone il pointe sans attendre l’équipe, dont les heures arrivent ensuite', async () => {
    vi.stubGlobal('innerWidth', 390)
    serveur.contexte = relie()
    const liberer = listesEnAttente()
    await ouvrir()
    expect(blocs()).toEqual(['Chargement…'])
    await attendre(1500)
    expect(blocs()).toEqual(['Chargement…', ...SES_HEURES])
    await cliquer('Pointer ici Villa')
    expect(serveur.envois).toMatchObject([{ action: 'arrivee', chantierId: VILLA.id }])
    liberer()
    await attendre(100)
    expect(blocs()).toEqual(['indicateurs', 'onglets', ...SES_HEURES, ...CELLES_DE_L_EQUIPE])
  })

  it('réseau lent : s’il pointe avant l’arrivée des listes, les chiffres de l’équipe le comptent', async () => {
    vi.stubGlobal('innerWidth', 390)
    serveur.contexte = relie()
    const liberer = listesEnAttente()
    const { container } = await ouvrir()
    await attendre(1500)
    const arrivee = { id: 'p-6', chantierId: VILLA.id, chantierNom: 'Villa', date: '2026-12-23', heureArrivee: '08:00:00', heureDepart: null, heuresTravaillees: 0, mode: 'manuel' as const }
    etat.base.pointages = [pointage('p-6', '2026-12-23', ANA, SANS_DEPART), ...(etat.base.pointages ?? [])]
    serveur.contexte = relie({ pointageEnCours: arrivee, historique: [arrivee] })
    await cliquer('Pointer ici Villa')
    liberer()
    await attendre(100)
    expect(indicateurs(container)[0]).toBe("Présents aujourd'hui 1/2 sur 1 chantier")
  })

  // Chrome garde seul la place de ce qu'on lit ; Safari non, et « Pointer ici » part sans rien demander.
  it.each([
    ['en haut de l’écran : rien ne défile tout seul', 0, 0],
    ['l’écran déjà défilé : la page suit, ses chantiers restent sous son doigt', 300, 686],
  ])('réseau lent, les chiffres de l’équipe arrivent au-dessus de ses heures, %s', async (_, avant, apres) => {
    vi.stubGlobal('innerWidth', 390)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(() => (document.querySelector('.kpis') ? 486 : 100))
    serveur.contexte = relie()
    const liberer = listesEnAttente()
    const { container } = await ouvrir()
    container.className = 'v5-ct'
    await attendre(1500)
    container.scrollTop = avant
    liberer()
    await attendre(100)
    expect(blocs().slice(0, 3)).toEqual(['indicateurs', 'onglets', SES_HEURES[0]])
    expect(container.scrollTop).toBe(apres)
  })

  it.each([
    ['à l’ordinateur', 1366, relie()],
    ['au téléphone, sans fiche dans l’équipe', 390, contexteDuGerant()],
  ])('réseau lent, %s : l’écran s’ouvre d’un bloc', async (_, largeur, contexte) => {
    vi.stubGlobal('innerWidth', largeur)
    serveur.contexte = contexte
    const liberer = listesEnAttente()
    await ouvrir()
    await attendre(7000)
    expect(blocs()).toEqual(['Chargement…'])
    liberer()
    await attendre(100)
    expect(blocs().slice(0, 3)).toEqual(['indicateurs', 'onglets', CELLES_DE_L_EQUIPE[0]])
  })
})

describe('un salarié', () => {
  it('ne voit que ses heures : ni onglets, ni chiffres de la société, ni lecture de ses tables', async () => {
    serveur.contexte = contexteRelie({ chantiers: [VILLA, DEPOT] })
    const { container } = await ouvrir('fr')
    expect(container.querySelector('.kpi')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(container).toHaveTextContent('Mes chantiers en cours')
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((url) => url.includes('table='))).toEqual([])
  })

  it('aucune position dans une bulle, un nom lu ou un attribut, même suivi activé', async () => {
    serveur.contexte = contexteRelie({ chantiers: [VILLA, DEPOT] })
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      watchPosition: (suivi: PositionCallback) => { suivi({ coords: { latitude: 43.3003, longitude: 5.4, accuracy: 8 }, timestamp: Date.now() } as unknown as GeolocationPosition); return 1 },
      clearWatch: () => undefined,
    } })
    const { container } = await ouvrir('fr')
    await cliquer('Activer le pointage automatique')
    await attendre(31_000)
    expect(serveur.envois).toHaveLength(1)
    expect(`${container.innerHTML}${JSON.stringify(serveur.envois)}`).not.toMatch(/43\.3|latitude|longitude/)
    delete (navigator as unknown as Record<string, unknown>).geolocation
  })

  it('sans chantier, il sait à qui demander', async () => {
    serveur.contexte = contexteRelie({ chantiers: [] })
    const { container } = await ouvrir('fr')
    expect(container.querySelector('.vazio')).toHaveTextContent('Aucun chantier en cours ne vous est affecté. Votre responsable vous affecte depuis Pointage › Affectations.')
  })
})

describe('historique', () => {
  it('s’ouvre sur les sept derniers jours ; un filtre cherche dans toute la liste', async () => {
    await ouvrir()
    await onglet('Historique')
    expect(personnesDuTableau()).toEqual(['Mar 22/12/2026 ACAna Costa', 'Mar 22/12/2026 RLRui Lopes', 'Lun 21/12/2026 ACAna Costa'])
    expect(bilan()).toBe('7 derniers jours · 3 pointages · 20 h')
    remplir('Mode', 'manuelle')
    expect(bilan()).toBe('1 pointage · 4 h')
    remplir('Mode', 'automatique')
    remplir('Date', '2026-12-15')
    expect(personnesDuTableau()).toEqual(['Mar 15/12/2026 ACAna Costa'])
    await cliquer('Tout voir')
    expect(bilan()).toBe('Tous les pointages · 5 pointages · 28 h')
    expect([champ('Date').value, champ('Mode').value]).toEqual(['', ''])
  })

  it('l’export ne contient que les pointages montrés', async () => {
    const creer = vi.fn((_fichier: Blob) => 'blob:essai')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: creer, revokeObjectURL: () => undefined }))
    await ouvrir()
    await onglet('Historique')
    remplir('Mode', 'manuelle')
    await cliquer('Exporter en CSV')
    const lignes = (await creer.mock.calls[0][0].text()).trim().split('\n')
    expect(lignes).toHaveLength(2)
    expect(lignes[1]).toMatch(/2026-12-22.*Rui Lopes.*Chantier B/)
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('après « Tout voir », un filtre reprend la main', async () => {
    await ouvrir()
    await onglet('Historique')
    await cliquer('Tout voir')
    remplir('Date', '2026-12-15')
    remplir('Date', '')
    expect(bilan()).toBe('7 derniers jours · 3 pointages · 20 h')
  })

  it('« Conforme » seulement avec une sortie, des heures et aucune remarque', async () => {
    etat.base.pointages = [
      pointage('p-1', '2026-12-23', ANA, SANS_DEPART), pointage('p-2', '2026-12-22', ANA), pointage('p-3', '2026-12-21', ANA, SANS_DEPART),
      pointage('p-4', '2026-12-20', ANA, { heures_travaillees: 0 }), pointage('p-5', '2026-12-19', ANA, { heures_travaillees: 0, notes: NOTE_A_REGULARISER }),
    ]
    await ouvrir('pt')
    await onglet('Histórico')
    const etats = within(screen.getByRole('table', { name: 'Registos de horas' })).getAllByRole('row').slice(1).map((ligne) => propre(within(ligne).getAllByRole('cell')[8].textContent))
    expect(etats).toEqual([
      'Em curso', 'Conforme', 'A regularizar. Para corrigir: elimine este registo e registe as horas manualmente.', '—',
      'A regularizar. Para corrigir: elimine este registo e registe as horas manualmente.Saída não registada: a regularizar.',
    ])
  })

  it('semaine de chacun, avec le total de chaque jour ; deux homonymes ne sont pas confondus', async () => {
    etat.base.membres!.push(membre('m-ana2', 'Ana', 'Costa'))
    etat.base.pointages!.push(pointage('p-6', '2026-12-21', ['m-ana2', 'Ana Costa'], { heures_travaillees: 3 }))
    await ouvrir()
    await onglet('Historique')
    expect(semaine()).toEqual([
      ['ACAna Costa', '8 h', '8 h', '—', '—', '—', '—', '—', '16 h'], ['ACAna Costa', '3 h', '—', '—', '—', '—', '—', '—', '3 h'],
      ['RLRui Lopes', '—', '4 h', '—', '—', '—', '—', '—', '4 h'], ['Total', '11 h', '12 h', '—', '—', '—', '—', '—', '23 h'],
    ])
  })

  it('supprimer demande d’abord ; un refus laisse le pointage et se dit', async () => {
    await ouvrir()
    await onglet('Historique')
    await cliquer(screen.getAllByRole('button', { name: /^Supprimer le pointage d'Ana Costa/ })[0])
    expect(fenetre()).toHaveTextContent("Supprimer le pointage d'Ana Costa (Mar 22/12/2026, CH-001, 08:00 à 17:00) ? Ses 8 h ne compteront plus dans les totaux.")
    expect(ecritures()).toEqual([])
    etat.refus = 'erreur'
    await cliquer('Supprimer')
    expect(fenetre()).not.toBeNull()
    expect(personnesDuTableau()).toHaveLength(3)
    etat.refus = null
    await cliquer('Supprimer')
    expect(fenetre()).toBeNull()
    expect(ecritures()[ecritures().length - 1]).toMatchObject({ table: 'pointages_btp', action: 'delete', id: 'p-1' })
    expect(personnesDuTableau()).toEqual(['Mar 22/12/2026 RLRui Lopes', 'Lun 21/12/2026 ACAna Costa'])
  })
})

describe('saisie à la main', () => {
  const ouvrirLaSaisie = async () => {
    await ouvrir()
    await onglet('Historique')
    await cliquer('Pointer manuellement')
  }
  /** L'historique, derrière la fenêtre, a ses propres listes. */
  const liste = (nom: RegExp) => within(fenetre()!).getByLabelText<HTMLSelectElement>(nom)
  const choisir = (nom: RegExp, value: string) => fireEvent.change(liste(nom), { target: { value } })

  it('le total suit les horaires, et l’envoi garde la personne et le chantier', async () => {
    await ouvrirLaSaisie()
    choisir(/^Collaborateur/, 'm-ana')
    choisir(/^Chantier/, 'c-a')
    remplir(/^Départ/, '16:30')
    expect(fenetre()).toHaveTextContent('Heures : 7,5 h')
    await cliquer('Enregistrer')
    expect(ecritures()).toHaveLength(1)
    expect(ecritures()[0]).toMatchObject({ table: 'pointages_btp', action: 'insert', data: {
      membre_id: 'm-ana', employe: 'Ana Costa', chantier_id: 'c-a', chantier_nom: 'Chantier A', date: '2026-12-23', heure_arrivee: '08:00', heure_depart: '16:30', pause_minutes: 60, heures_travaillees: 7.5,
    } })
    expect(fenetre()).toBeNull()
  })

  it.each([['vide', ''], ['avant l’arrivée', '07:00']])('départ %s : refusé, rien ne part', async (_, depart) => {
    await ouvrirLaSaisie()
    choisir(/^Collaborateur/, 'm-ana')
    remplir(/^Départ/, depart)
    await act(async () => { fireEvent.submit(fenetre()!) })
    expect(ecritures()).toEqual([])
    expect(fenetre()).toHaveTextContent('Heures : —')
  })

  it.each([
    ['sans personne', '', {}, 'Choisissez un collaborateur.'],
    ['sans date', 'm-ana', { Date: '' }, 'Indiquez la date du pointage.'],
    ['sans arrivée', 'm-ana', { Arrivée: '' }, "Le départ doit être postérieur à l'arrivée, pause déduite."],
    ['avec une pause négative', 'm-ana', { 'Pause (min)': '-60' }, 'La pause est un nombre entier de minutes, 0 ou plus.'],
  ])('%s : refusé, la raison se dit et rien ne part', async (_, personne, valeurs, raison) => {
    await ouvrirLaSaisie()
    choisir(/^Collaborateur/, personne)
    for (const [nom, valeur] of Object.entries(valeurs)) fireEvent.change(within(fenetre()!).getByLabelText(nom, { exact: false }), { target: { value: valeur } })
    await cliquer('Enregistrer')
    expect(ecritures()).toEqual([])
    expect(within(fenetre()!).getByRole('alert')).toHaveTextContent(raison)
    expect(document.activeElement).toHaveAttribute('aria-invalid', 'true')
  })

  it('la raison d’un refus s’efface dès qu’on corrige', async () => {
    await ouvrirLaSaisie()
    await cliquer('Enregistrer')
    choisir(/^Collaborateur/, 'm-ana')
    expect(within(fenetre()!).queryByRole('alert')).toBeNull()
    expect(liste(/^Collaborateur/)).not.toHaveAttribute('aria-invalid')
  })

  it('envoi refusé : la fenêtre reste, la saisie aussi, et un second essai marche', async () => {
    await ouvrirLaSaisie()
    choisir(/^Collaborateur/, 'm-rui')
    etat.refus = 'erreur'
    await cliquer('Enregistrer')
    expect(fenetre()).toHaveTextContent("Le pointage n'a pas été enregistré.")
    expect(liste(/^Collaborateur/).value).toBe('m-rui')
    etat.refus = null
    await cliquer('Enregistrer')
    expect(fenetre()).toBeNull()
  })

  it('double clic pendant l’envoi : un seul pointage', async () => {
    await ouvrirLaSaisie()
    choisir(/^Collaborateur/, 'm-ana')
    let repondre = () => {}
    etat.attente = new Promise((suite) => { repondre = suite })
    await cliquer('Enregistrer')
    await act(async () => { fireEvent.submit(fenetre()!) })
    fireEvent.keyDown(fenetre()!, { key: 'Escape' })
    expect(fenetre()).not.toBeNull()
    repondre()
    await attendre()
    expect(ecritures()).toHaveLength(1)
  })

  it('« Registar horas » de la recherche rapide : l’historique s’ouvre, saisie prête, et la demande est servie', async () => {
    const saisieServie = vi.fn()
    await ouvrir('pt', { saisieDemandee: true, saisieServie })
    expect(fenetre()).toHaveTextContent('Registar manualmente')
    expect(screen.getByRole('tab', { name: 'Histórico' })).toHaveAttribute('aria-selected', 'true')
    expect(saisieServie).toHaveBeenCalled()
  })
})

describe('affectations', () => {
  const coche = (titre: string, nom: string) => within(carteDe(titre)).getByRole<HTMLInputElement>('checkbox', { name: new RegExp(nom) })

  it('cocher puis enregistrer : la liste entière part, après relecture', async () => {
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(coche('Chantier A', 'Rui Lopes'))
    await cliquer('Enregistrer Chantier A')
    expect(ecritures()).toMatchObject([{ table: 'chantiers_btp', action: 'update', id: 'c-a', data: { membres_ids: ['m-ana', 'm-rui'] } }])
    expect(toast.success).toHaveBeenCalledWith('Affectations enregistrées')
  })

  it('un collègue a changé la liste entre-temps : rien ne part, sa modification et celle de l’écran restent', async () => {
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(coche('Chantier A', 'Rui Lopes'))
    etat.base.chantiers![0].membres_ids = ['m-ana', 'm-eva']
    await cliquer('Enregistrer Chantier A')
    expect(ecritures()).toEqual([])
    expect(messages()).toEqual(["Les affectations de ce chantier ont changé entre-temps : rien n'a été enregistré. Vérifiez-les, puis enregistrez de nouveau."])
    expect(['Ana Costa', 'Rui Lopes', 'Eva Dias'].map((nom) => coche('Chantier A', nom).checked)).toEqual([true, true, true])
    await cliquer('Enregistrer Chantier A')
    expect(ecritures()).toMatchObject([{ data: { membres_ids: ['m-ana', 'm-eva', 'm-rui'] } }])
  })

  it('les affectations relues pendant qu’une carte est modifiée gardent les changements des autres', async () => {
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(coche('Chantier A', 'Rui Lopes'))
    // Entre-temps, un collègue ajoute Eva au chantier A ; enregistrer une autre carte relit les chantiers.
    etat.base.chantiers![0].membres_ids = ['m-ana', 'm-eva']
    fireEvent.click(coche('Chantier B', 'Rui Lopes'))
    await cliquer('Enregistrer Chantier B')
    expect(coche('Chantier A', 'Eva Dias').checked).toBe(true)
    etat.ecritures = []
    fireEvent.click(coche('Chantier A', 'Ana Costa'))
    await cliquer('Enregistrer Chantier A')
    expect(ecritures()).toMatchObject([{ table: 'chantiers_btp', id: 'c-a', data: { membres_ids: ['m-eva', 'm-rui'] } }])
  })

  it('une équipe déplacée par une carte n’est pas reprise par l’autre, encore modifiée', async () => {
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(coche('Chantier B', 'Ana Costa'))
    fireEvent.click(coche('Chantier A', 'Équipe Une'))
    await cliquer('Enregistrer Chantier A')
    expect(ecritures()).toMatchObject([{ table: 'equipes_btp', id: 'e-1', data: { chantier_id: 'c-a' } }])
    etat.ecritures = []
    await cliquer('Enregistrer Chantier B')
    expect(ecritures()).toMatchObject([{ table: 'chantiers_btp', id: 'c-b', data: { membres_ids: ['m-ana'] } }])
    expect(ecritures()).toHaveLength(1)
  })

  it('relecture impossible : rien ne part et les coches restent', async () => {
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(coche('Chantier A', 'Rui Lopes'))
    etat.base.chantiers = null
    await cliquer('Enregistrer Chantier A')
    expect(ecritures()).toEqual([])
    expect(messages()).toContain("Les affectations n'ont pas pu être vérifiées : rien n'a été enregistré. Réessayez.")
    expect(coche('Chantier A', 'Rui Lopes').checked).toBe(true)
  })

  it('quitter l’onglet avec des changements : la question d’abord ; « Annuler » garde tout', async () => {
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(coche('Chantier A', 'Rui Lopes'))
    await onglet('Historique')
    expect(fenetre()).toHaveTextContent('seront perdus')
    await cliquer(within(fenetre()!).getByRole('button', { name: 'Annuler' }))
    expect(coche('Chantier A', 'Rui Lopes').checked).toBe(true)
    await onglet('Historique')
    await cliquer('Quitter sans enregistrer')
    expect(screen.getByRole('table', { name: 'Pointages' })).toBeInTheDocument()
  })

  it('relocaliser un chantier déjà placé demande d’abord', async () => {
    await ouvrir()
    await onglet('Affectations')
    await cliquer("Relocaliser l'adresse Chantier A")
    expect(fenetre()).toHaveTextContent('Chantier A')
    await cliquer(within(fenetre()!).getByRole('button', { name: 'Annuler' }))
    expect(ecritures()).toEqual([])
  })

  it('qui ne peut pas encore pointer se voit : sans compte, invité ; comptes illisibles, rien n’est dit', async () => {
    serveur.contexte = contexteDuGerant({ comptes: { 'm-ana': 'actif', 'm-rui': 'invitation' } })
    const { unmount } = await ouvrir()
    await onglet('Affectations')
    const fonctions = () => [...carteDe('Chantier A').querySelectorAll('.ck-c small')].slice(0, 3).map((s) => propre(s.textContent))
    expect(coche('Chantier A', 'Ana Costa')).toHaveAccessibleName(/^Ana Costa, Compte actif, ?Ouvrier$/)
    expect(fonctions()).toEqual(['Ouvrier', 'Assistant(e) administratif(ve) · sans compte', 'Ouvrier · invitation envoyée'])
    unmount()
    serveur.contexte = contexteDuGerant({ comptesIncertains: true })
    await ouvrir()
    await onglet('Affectations')
    expect(fonctions()).toEqual(['Ouvrier', 'Assistant(e) administratif(ve)', 'Ouvrier'])
  })

  it.each([
    ['portugaise', { language: 'pt', legal_form: 'lda' }, /Código do Trabalho|Code du travail portugais/, /\bCSE\b/],
    ['française', { language: 'fr', legal_form: 'sarl' }, /\bCSE\b/, /Código do Trabalho|Code du travail portugais/],
  ])('société %s : sa loi, dans les deux langues, et l’activation attend la confirmation', async (_, societe, sienne, autre) => {
    for (const langue of ['fr', 'pt'] as const) {
      serveur.contexte = contexteDuGerant({ pointageAutoActive: false })
      const { container, unmount } = await ouvrir(langue, {}, societe)
      await onglet(langue === 'pt' ? 'Atribuições' : 'Affectations')
      const reglage = container.querySelector('.at-leg')!
      expect(reglage).toHaveTextContent(sienne)
      expect(reglage).not.toHaveTextContent(autre)
      expect(screen.getByRole('switch')).toBeDisabled()
      unmount()
    }
    expect(serveur.envois).toEqual([])
  })

  it('activer : la confirmation part avec le réglage', async () => {
    serveur.contexte = contexteDuGerant({ pointageAutoActive: false })
    await ouvrir()
    await onglet('Affectations')
    fireEvent.click(document.querySelector('.at-conf input')!)
    await cliquer(screen.getByRole('switch'))
    expect(serveur.envois).toMatchObject([{ action: 'reglage_auto', actif: true, confirmation: true }])
  })

  it.each([
    ['fr', 'Affectations', "J'ai informé mes salariés et accompli les formalités", 'ci-dessus'],
    ['pt', 'Atribuições', 'Informei os meus trabalhadores e cumpri as formalidades', 'acima'],
  ] as const)('%s : la case ne renvoie au rappel que lorsqu’il est affiché', async (langue, nom, phrase, renvoi) => {
    for (const pointageAutoActive of [false, true]) {
      serveur.contexte = contexteDuGerant({ pointageAutoActive })
      const { container, unmount } = await ouvrir(langue)
      await onglet(nom)
      const reglage = container.querySelector('.at-leg')!
      expect(propre(reglage.querySelector('.at-conf')?.textContent)).toBe(pointageAutoActive ? `${phrase}.` : `${phrase} ${renvoi}.`)
      expect(reglage.querySelectorAll('.at-sw ~ div > p').length > 0).toBe(!pointageAutoActive)
      unmount()
    }
  })
})
