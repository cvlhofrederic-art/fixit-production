import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTOMATISATIONS_PAR_ROLE } from '@/components/administrateur-judiciaire/data/automatisations'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { SuiviDossiersModule } from '@/components/administrateur-judiciaire/modules/cabinet/SuiviDossiersModule'
import { RadarMandats } from '@/components/administrateur-judiciaire/modules/mandat/composants/EtatGeneralMandats'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { CoproprietesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/CoproprietesModule'
import { Fiche360CoproprieteModule } from '@/components/administrateur-judiciaire/modules/pilotage/Fiche360CoproprieteModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { SelecteurCoproGlobal } from '@/components/administrateur-judiciaire/shell/SelecteurCoproGlobal'
import { teinteEcheance } from '@/components/administrateur-judiciaire/ui/IndicateursMandat'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écrans du mandat, décision du 30/11/2026 (questions produit, F30) : le statut du mandat est une des cinq valeurs
 * Gestéam ; « Fin de mission proche », « Prorogation demandée » et « Notification en cours » s'affichent à côté, calculés,
 * et le filtre des missions lit l'indicateur.
 * Décision du 02/12/2026 (PR 927, point 3) : la pastille du mandat s'appelle « Fin de mission proche » sur tous les écrans
 * (« Échéance proche » reste le nom du suivi de la prochaine tâche, 5 jours) ; dans la fenêtre du dossier, la liste
 * s'appelle « État du dossier » et le pied donne l'état choisi dans cette liste, plus le statut du mandat.
 * Décision du 02/12/2026 (PR 927, point 4) : la pastille « Échéance » de la fiche « Détails » prend sa couleur de la
 * seule date de fin de mission. Décision du 03/12/2026 (#927 · c2 A) : un mandat « Archivé » n'affiche aucun indicateur
 * (aucun écran ne permet encore d'archiver : mandat archivé fictif, écrit dans la base ou dans la démonstration).
 * Décision du 07/12/2026 (réponses du référent métier, #960 · c1 B, c2 C, c3 A) : sur un mandat archivé, la pastille
 * « Échéance » est sans couleur ; Ordonnances & missions ne le compte plus dans le filtre « Échéance / prorogation », les
 * chiffres du haut et l'alerte, sans boutons d'action ; l'automatisation des notifications ne le compte plus ; un mandat
 * « Prospect » garde ses pastilles.
 * Réponses du référent métier du 14/12/2026 (#998 · c1 A, #999 · c1 B) : un mandat archivé n'a plus de compte à rebours
 * (en haut de page, le rappel de fin de mission disparaît, le code et l'article restent ; dans le radar du tableau de
 * bord, la carte reste, avec « Archivé » sans couleur) ; « Archivé » est sans couleur, sur fond crème, partout où le
 * statut du mandat s'affiche (carte, fiche « Détails », Ordonnances & missions, fiche 360, tableau de bord).
 * Démonstration : jour du 04/06/2026 ; Le Clos des Vignes (échéance le 22/07/2026), Les Tilleuls (prorogation demandée
 * le 20/04/2026, échéance du 05/05/2026 dépassée), Villa Montaigne (notification en cours, échéance du 28/01/2027),
 * Le Méridien (rien, échéance du 12/03/2027).
 */

const INDICATEURS = ['Fin de mission proche', 'Prorogation demandée', 'Notification en cours']

async function reinitialiser(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
}

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
      </ToastContext.Provider>,
    )
  })
}

/** Textes des pastilles (.pill) d'un bloc, dans l'ordre d'affichage. */
const pastilles = (bloc: Element): string[] => Array.from(bloc.querySelectorAll('.pill')).map((p) => p.textContent ?? '')

/** Plus petit bloc de l'écran (classe donnée) qui contient le texte. */
const blocDe = (texte: string, selecteur: string): HTMLElement => {
  const bloc = screen.getAllByText(texte)[0].closest(selecteur)
  if (!bloc) throw new Error(`Bloc « ${selecteur} » introuvable autour de « ${texte} »`)
  return bloc as HTMLElement
}

/** Fenêtre du dossier (écran « Suivi des dossiers », bouton « Ouvrir dossier »). */
async function ouvrirDossier(code: string): Promise<HTMLElement> {
  useSelectionDossier.setState({ code, coproprietaireId: null })
  await rendre(<SuiviDossiersModule />)
  fireEvent.click(screen.getAllByRole('button', { name: /Ouvrir dossier/ })[0])
  return screen.findByRole('dialog')
}

const listeEtat = (boite: HTMLElement) => within(boite).getByLabelText('État du dossier :') as HTMLSelectElement

/** Texte du pied de la fenêtre, à gauche des boutons. */
const pied = (boite: HTMLElement): string => boite.querySelector('.modal-foot > span')?.textContent ?? ''

/** Teintes du module (Pill) portées par la pastille « Échéance JJ/MM/AAAA » de la fiche « Détails ». */
const couleursEcheance = (boite: HTMLElement): string[] => {
  const echeance = Array.from(boite.querySelectorAll('.pill')).find((p) => /^Échéance \d/.test(p.textContent ?? ''))
  if (!echeance) throw new Error('Pastille « Échéance » introuvable')
  return ['sage', 'amber', 'rust', 'gold', 'navy', 'dark'].filter((teinte) => echeance.classList.contains(teinte))
}

/** Chiffre du haut (Kpis) dont le libellé correspond : nombre, ligne du dessous, badge (vide sans badge). */
const chiffre = (libelle: RegExp): { num: string; sub: string; trend: string } => {
  const carte = Array.from(document.querySelectorAll('.kpi')).find((k) => libelle.test(k.querySelector('.lbl')?.textContent ?? ''))
  if (!carte) throw new Error(`Chiffre ${String(libelle)} introuvable`)
  const texte = (selecteur: string) => carte.querySelector(selecteur)?.textContent ?? ''
  return { num: texte('.num'), sub: texte('.sub'), trend: texte('.trend') }
}

/** Ligne d'une mission (Ordonnances & missions) : fondement, statut, pastilles, RG et boutons. */
const ligneMission = (rg: string): HTMLElement => screen.getByText(`RG ${rg}`).parentElement as HTMLElement

/** Puce de filtre (Ordonnances & missions) ; son texte finit par le nombre de missions retenues. */
const puceFiltre = (libelle: RegExp): HTMLElement => screen.getByRole('button', { name: libelle })

/** RG des missions affichées, dans l'ordre de démonstration. */
const rgAffiches = (): string[] => ['26/00892', '25/03517', '24/04521', '26/01044'].filter((rg) => screen.queryByText(`RG ${rg}`) !== null)

/** Le mandat de démonstration de la copropriété reçoit les champs donnés ; le store relit la base. */
async function modifierMandat(coproprieteId: string, champs: Parameters<typeof repoMandats.update>[1]): Promise<void> {
  const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === coproprieteId)
  if (!mandat) throw new Error(`mandat de démonstration ${coproprieteId} introuvable`)
  await repoMandats.update(mandat.id, champs)
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

beforeEach(reinitialiser)

afterEach(() => {
  cleanup()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

describe('F30 — statut « En gestion » et indicateurs à côté du statut', () => {
  it('tableau de bord, « État des mandats » : un indicateur par mandat concerné, à côté de « En gestion »', async () => {
    await rendre(<TableauDeBordModule />)
    const panneau = blocDe('État des mandats', '.panel')
    const ligneDe = (nom: string) => pastilles(within(panneau).getByText(nom).closest('.list-row') as HTMLElement)
    expect(ligneDe('Résidence Le Méridien')).toEqual(['En gestion'])
    expect(ligneDe('Le Clos des Vignes')).toEqual(['En gestion', 'Fin de mission proche'])
    expect(ligneDe('Copropriété Les Tilleuls')).toEqual(['En gestion', 'Prorogation demandée'])
    expect(ligneDe('Villa Montaigne')).toEqual(['En gestion', 'Notification en cours'])
  })

  it('ordonnances et missions : statut, puis indicateurs ; rien n’est écrit dans le statut', async () => {
    await rendre(<OrdonnancesMissionsModule />)
    await waitFor(() => expect(screen.getAllByText('Villa Montaigne').length).toBeGreaterThan(0))
    const mission = (rg: string) => pastilles(screen.getByText(`RG ${rg}`).parentElement as HTMLElement)
    expect(mission('26/00892')).toEqual(['art. 46 — carence', 'En gestion'])
    expect(mission('25/03517')).toEqual(['art. 46 — carence', 'En gestion', 'Fin de mission proche'])
    expect(mission('24/04521')).toEqual(['art. 29-1 — difficulté', 'En gestion', 'Prorogation demandée'])
    expect(mission('26/01044')).toEqual(['art. 46 — carence', 'En gestion', 'Notification en cours'])
  })

  it('ordonnances et missions : le filtre « Échéance / prorogation » lit l’indicateur, plus le statut', async () => {
    // Le Méridien : échéance lointaine (12/03/2027), demande de prorogation datée → retenu par le filtre.
    const mandats = await repoMandats.list()
    const meridien = mandats.find((m) => m.coproprieteId === 'C1')
    const montaigne = mandats.find((m) => m.coproprieteId === 'C4')
    if (!meridien || !montaigne) throw new Error('mandats de démonstration introuvables')
    await repoMandats.update(meridien.id, { prorogationDemandeeLe: new Date(2026, 4, 20) })
    // Villa Montaigne : ancien état de la maquette resté dans le statut, sans demande datée → non retenu.
    await repoMandats.update(montaigne.id, { statut: 'Prorogation demandée' })
    useDonneesStore.setState({ loaded: false, loading: false })
    await useDonneesStore.getState().loadAll()
    await rendre(<OrdonnancesMissionsModule />)
    await waitFor(() => expect(screen.getAllByText('Villa Montaigne').length).toBeGreaterThan(0))
    const puce = screen.getByRole('button', { name: /Échéance \/ prorogation/ })
    expect(puce.textContent).toMatch(/3$/)
    fireEvent.click(puce)
    const affichees = ['Résidence Le Méridien', 'Le Clos des Vignes', 'Copropriété Les Tilleuls', 'Villa Montaigne'].filter(
      (nom) => screen.queryAllByText(nom).length > 0,
    )
    expect(affichees).toEqual(['Résidence Le Méridien', 'Le Clos des Vignes', 'Copropriété Les Tilleuls'])
  })

  it('portefeuille (Copropriétés) : chaque carte porte « En gestion », l’indicateur éventuel, puis le fondement', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    const carte = (nom: string) => pastilles(blocDe(nom, '.entity-card'))
    expect(carte('Résidence Le Méridien')).toEqual(['En gestion', 'art. 46 — carence'])
    expect(carte('Le Clos des Vignes')).toEqual(['En gestion', 'Fin de mission proche', 'art. 46 — carence'])
    expect(carte('Copropriété Les Tilleuls')).toEqual(['En gestion', 'Prorogation demandée', 'art. 29-1 — difficulté'])
    expect(carte('Villa Montaigne')).toEqual(['En gestion', 'Notification en cours', 'art. 46 — carence'])
  })

  it('fiche de la copropriété (Détails) : l’indicateur suit le statut, avant l’échéance', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    fireEvent.click(within(blocDe('Copropriété Les Tilleuls', '.entity-card')).getByRole('button', { name: 'Détails' }))
    const boite = await screen.findByRole('dialog')
    expect(pastilles(boite).slice(0, 3)).toEqual(['En gestion', 'Prorogation demandée', 'Échéance 05/05/2026'])
  })

  it('fiche de la copropriété (Détails) : la pastille « Échéance » prend sa couleur de la seule date (02/12/2026, point 4)', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    for (const [nom, couleur] of [
      ['Résidence Le Méridien', 'sage'], // 12/03/2027 : au-delà de 90 jours
      ['Le Clos des Vignes', 'amber'], // 22/07/2026 : 48 jours
      ['Copropriété Les Tilleuls', 'rust'], // 05/05/2026 : dépassée
      ['Villa Montaigne', 'sage'], // 28/01/2027 : au-delà de 90 jours ; « Notification en cours » ne la colore plus
    ] as const) {
      fireEvent.click(within(blocDe(nom, '.entity-card')).getByRole('button', { name: 'Détails' }))
      const boite = await screen.findByRole('dialog')
      expect(couleursEcheance(boite), nom).toEqual([couleur])
      fireEvent.click(within(boite).getAllByRole('button', { name: /Fermer/ })[0])
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
  })

  it('fiche 360 : ligne « Statut » du panneau « Mandat »', async () => {
    for (const [code, attendu] of [
      ['LM', ['En gestion']],
      ['CV', ['En gestion', 'Fin de mission proche']],
      ['TL', ['En gestion', 'Prorogation demandée']],
      ['VM', ['En gestion', 'Notification en cours']],
    ] as const) {
      useSelectionDossier.setState({ code, coproprietaireId: null })
      await rendre(<Fiche360CoproprieteModule />)
      await waitFor(() => expect(screen.getAllByText('Fondement saisi').length).toBeGreaterThan(0))
      const ligne = within(blocDe('Fondement saisi', '.panel')).getByText('Statut').parentElement as HTMLElement
      expect(pastilles(ligne), code).toEqual(attendu)
      cleanup()
    }
  })

  it('fenêtre de suivi du dossier : l’indicateur est à côté de l’état du dossier', async () => {
    for (const [code, attendu] of [
      ['LM', []],
      ['CV', ['Fin de mission proche']],
      ['TL', ['Prorogation demandée']],
      ['VM', ['Notification en cours']],
    ] as const) {
      const boite = await ouvrirDossier(code)
      // Même bloc que la liste « État du dossier : » (retour à la ligne ensemble), et non une pastille isolée plus loin.
      const blocEtat = listeEtat(boite).parentElement as HTMLElement
      expect(pastilles(blocEtat).filter((p) => INDICATEURS.includes(p)), code).toEqual(attendu)
      cleanup()
    }
  })

  it('fenêtre de suivi du dossier : la liste s’appelle « État du dossier » et garde ses quatre choix', async () => {
    const boite = await ouvrirDossier('CV')
    expect(within(boite).queryByLabelText('Statut :')).toBeNull()
    expect(Array.from(listeEtat(boite).options).map((o) => o.textContent)).toEqual([
      'En cours',
      'En attente de pièces',
      'À valider',
      'Clôturé',
    ])
  })

  it('fenêtre de suivi du dossier : le pied donne l’état choisi dans la liste, dès l’ouverture et après un choix', async () => {
    for (const code of ['LM', 'CV', 'TL', 'VM']) {
      const boite = await ouvrirDossier(code)
      expect(listeEtat(boite).value, code).toBe('En cours')
      expect(pied(boite), code).toMatch(/étapes · En cours$/)
      fireEvent.change(listeEtat(boite), { target: { value: 'À valider' } })
      expect(listeEtat(boite).value, code).toBe('À valider')
      expect(pied(boite), code).toMatch(/étapes · À valider$/)
      cleanup()
    }
  })

  it('fenêtre de suivi du dossier : « Échéance proche » ne désigne plus que la prochaine tâche (5 jours)', async () => {
    // Les Tilleuls : mission échue (aucune « fin proche »), tâche à 5 jours au plus. Le Clos des Vignes : l'inverse.
    for (const [code, mission, tache] of [
      ['TL', 0, 1],
      ['CV', 1, 0],
    ] as const) {
      const textes = pastilles(await ouvrirDossier(code))
      expect(textes.filter((p) => p === 'Fin de mission proche'), code).toHaveLength(mission)
      expect(textes.filter((p) => p === 'Échéance proche'), code).toHaveLength(tache)
      cleanup()
    }
  })

  it('automatisation « Notifier les ordonnances en attente » : compte les notifications en cours, pas un statut', () => {
    const automatisation = AUTOMATISATIONS_PAR_ROLE.find((a) => a.id === 'notif')
    expect(automatisation?.run()).toBe('1 notification(s) envoyée(s)')
  })
})

describe('pastille « Échéance » : couleur d’après la seule date (décision du 02/12/2026, PR 927, point 4)', () => {
  const JOUR = '2026-06-04'
  type Autres = { pill?: string; statut?: string; notifOrdonnance?: string; prorogationDemandeeLe?: string }
  const teinte = (echeance: string, autres: Autres = {}) => teinteEcheance({ echeance, pill: 'navy', ...autres }, JOUR)

  it('verte au-delà de 90 jours, orange à 90 jours ou moins (jour même compris), rouge une fois la date passée', () => {
    expect(teinte('12/03/2027')).toBe('sage')
    expect(teinte('03/09/2026')).toBe('sage') // 91 jours
    expect(teinte('02/09/2026')).toBe('amber') // 90 jours
    expect(teinte('04/06/2026')).toBe('amber') // jour même
    expect(teinte('03/06/2026')).toBe('rust') // veille
  })

  it('ni les indicateurs ni la couleur du statut ne la donnent plus', () => {
    expect(teinte('05/05/2026', { pill: 'sage' })).toBe('rust') // dépassée sans demande de prorogation : était verte
    expect(teinte('28/01/2027', { notifOrdonnance: 'En cours' })).toBe('sage') // était dorée
    expect(teinte('12/03/2027', { prorogationDemandeeLe: '20/04/2026' })).toBe('sage') // était rouge
  })

  it('mandat « Archivé » : sans couleur (fond crème), quelle que soit la date (décision du 07/12/2026, #960 · c1 B)', () => {
    for (const echeance of ['05/05/2026', '04/06/2026', '22/07/2026', '12/03/2027', '2026-06-01T08:00:00.000Z']) {
      expect(teinte(echeance, { statut: 'Archivé' }), echeance).toBe('')
      expect(teinte(echeance, { statut: '  Archivé ', pill: 'sage' }), echeance).toBe('')
    }
  })

  it('les autres statuts, « Prospect » compris, gardent la couleur de la date ; une valeur mal saisie aussi', () => {
    for (const statut of ['Prospect', 'En gestion', 'En clôture', 'archivé', 'Archivée', '']) {
      expect(teinte('05/05/2026', { statut }), statut).toBe('rust')
      expect(teinte('22/07/2026', { statut }), statut).toBe('amber')
      expect(teinte('12/03/2027', { statut }), statut).toBe('sage')
    }
  })

  it('sans date lisible (copropriété sans mandat : horodatage de création), la couleur reste celle d’avant', () => {
    expect(teinteEcheance({ echeance: '2026-06-01T08:00:00.000Z', pill: 'navy' }, JOUR)).toBe('navy')
  })
})

describe('décision du 03/12/2026 (#927 · c2 A) : un mandat « Archivé » n’affiche aucun indicateur', () => {
  /**
   * Le Clos des Vignes (C2, échéance proche) reçoit le statut donné, une demande de prorogation datée et une notification
   * en cours : les trois indicateurs s'affichent tant que le mandat n'est pas archivé (témoin).
   */
  async function preparerBase(statut: string): Promise<void> {
    const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === 'C2')
    if (!mandat) throw new Error('mandat de démonstration introuvable')
    await repoMandats.update(mandat.id, { statut, prorogationDemandeeLe: new Date(2026, 4, 20), notifOrdonnance: 'En cours' })
    useDonneesStore.setState({ loaded: false, loading: false })
    await useDonneesStore.getState().loadAll()
  }

  /** Même mandat fictif dans le jeu de démonstration (tableau de bord, fenêtre de suivi), remis en l'état ensuite. */
  async function avecDemo(statut: string, verifier: () => Promise<void>): Promise<void> {
    const copro = DEMO_COPROPRIETES.find((c) => c.code === 'CV')
    if (!copro) throw new Error('copropriété de démonstration introuvable')
    const avant = { ...copro }
    Object.assign(copro, { statut, prorogationDemandeeLe: '20/05/2026', notifOrdonnance: 'En cours' })
    try {
      await verifier()
    } finally {
      delete copro.prorogationDemandeeLe
      Object.assign(copro, avant)
    }
  }

  const CAS = [
    ['En gestion', INDICATEURS],
    ['Archivé', []],
  ] as const

  it('portefeuille (Copropriétés) : la carte ne porte plus que le statut et le fondement', async () => {
    for (const [statut, indicateurs] of CAS) {
      await preparerBase(statut)
      await rendre(<CoproprietesModule />)
      await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
      expect(pastilles(blocDe('Le Clos des Vignes', '.entity-card')), statut).toEqual([statut, ...indicateurs, 'art. 46 — carence'])
      cleanup()
    }
  })

  it('fiche de la copropriété (Détails) : aucun indicateur ; la pastille « Échéance » sans couleur (07/12/2026, #960 · c1 B)', async () => {
    for (const [statut, indicateurs] of CAS) {
      await preparerBase(statut)
      await rendre(<CoproprietesModule />)
      await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
      fireEvent.click(within(blocDe('Le Clos des Vignes', '.entity-card')).getByRole('button', { name: 'Détails' }))
      const boite = await screen.findByRole('dialog')
      expect(pastilles(boite).filter((p) => INDICATEURS.includes(p)), statut).toEqual(indicateurs)
      expect(pastilles(boite), statut).toContain('Échéance 22/07/2026')
      // En gestion : orange (48 jours) ; archivé : aucune teinte, fond crème de la pastille.
      expect(couleursEcheance(boite), statut).toEqual(statut === 'Archivé' ? [] : ['amber'])
      cleanup()
    }
  })

  it('tableau de bord, « État des mandats » : le statut seul', async () => {
    for (const [statut, indicateurs] of CAS) {
      await avecDemo(statut, async () => {
        await rendre(<TableauDeBordModule />)
        const panneau = blocDe('État des mandats', '.panel')
        const ligne = within(panneau).getByText('Le Clos des Vignes').closest('.list-row') as HTMLElement
        expect(pastilles(ligne), statut).toEqual([statut, ...indicateurs])
        cleanup()
      })
    }
  })

  it('ordonnances et missions, fiche 360, fenêtre de suivi du dossier : aucun indicateur non plus', async () => {
    for (const [statut, indicateurs] of CAS) {
      await preparerBase(statut)
      await rendre(<OrdonnancesMissionsModule />)
      await waitFor(() => expect(screen.getAllByText('Le Clos des Vignes').length).toBeGreaterThan(0))
      expect(pastilles(screen.getByText('RG 25/03517').parentElement as HTMLElement), statut).toEqual([
        'art. 46 — carence',
        statut,
        ...indicateurs,
      ])
      cleanup()

      useSelectionDossier.setState({ code: 'CV', coproprietaireId: null })
      await rendre(<Fiche360CoproprieteModule />)
      await waitFor(() => expect(screen.getAllByText('Fondement saisi').length).toBeGreaterThan(0))
      const ligneStatut = within(blocDe('Fondement saisi', '.panel')).getByText('Statut').parentElement as HTMLElement
      expect(pastilles(ligneStatut), statut).toEqual([statut, ...indicateurs])
      cleanup()

      await avecDemo(statut, async () => {
        const boite = await ouvrirDossier('CV')
        expect(pastilles(listeEtat(boite).parentElement as HTMLElement).filter((p) => INDICATEURS.includes(p)), statut).toEqual(indicateurs)
        cleanup()
      })
    }
  })
})

describe('décision du 07/12/2026 (réponses du référent métier, #960 · c2 C et c3 A) : un mandat archivé n’est plus suivi', () => {
  it('Ordonnances & missions : le filtre « Échéance / prorogation » et son nombre ne retiennent plus un mandat archivé', async () => {
    // Le Méridien (RG 26/00892) : échéance lointaine (12/03/2027) ; seule sa demande de prorogation datée le retient.
    for (const [statut, nombre, retenues] of [
      ['En gestion', 3, ['26/00892', '25/03517', '24/04521']],
      ['Archivé', 2, ['25/03517', '24/04521']],
    ] as const) {
      await modifierMandat('C1', { statut, prorogationDemandeeLe: new Date(2026, 4, 20) })
      await rendre(<OrdonnancesMissionsModule />)
      await waitFor(() => expect(screen.getAllByText('Résidence Le Méridien').length).toBeGreaterThan(0))
      const puce = puceFiltre(/Échéance \/ prorogation/)
      expect(puce.textContent, statut).toMatch(new RegExp(`${nombre}$`))
      fireEvent.click(puce)
      expect(rgAffiches(), statut).toEqual(retenues)
      cleanup()
    }
  })

  it('Ordonnances & missions : une mission expirée archivée sort de « Mission expirée » et de l’alerte, sans « Demander la prorogation »', async () => {
    // Les Tilleuls (RG 24/04521, art. 29-1) : fin de mission passée (05/05/2026). Sa demande de prorogation datée est
    // retirée (témoin « En gestion »). Le bouton ne s'affiche plus, archivé ou non : il est retiré de l'écran (réponses
    // du référent métier du 14/12/2026, #986 · d1 A ; avant, il s'affichait tant que le mandat n'était pas archivé).
    for (const statut of ['En gestion', 'Archivé']) {
      const archive = statut === 'Archivé'
      await modifierMandat('C3', { statut, prorogationDemandeeLe: null })
      await rendre(<OrdonnancesMissionsModule />)
      await waitFor(() => expect(screen.getAllByText('Copropriété Les Tilleuls').length).toBeGreaterThan(0))
      const expirees = chiffre(/^Missions? expirées?$/)
      expect(expirees.num, statut).toBe(archive ? '0' : '1')
      expect(expirees.sub, statut).toEqual(archive ? 'aucune' : expect.stringContaining('Les Tilleuls'))
      expect(expirees.trend === '', statut).toBe(archive)
      const alertes = Array.from(document.querySelectorAll('.alert')).filter((a) => /Missions? expirées? :/.test(a.textContent ?? ''))
      expect(alertes, statut).toHaveLength(archive ? 0 : 1)
      expect(within(ligneMission('24/04521')).queryByRole('button', { name: 'Demander la prorogation' }), statut).toBeNull()
      // Il reste dans « Toutes », dans le filtre de son article et dans le nombre de mandats par article.
      expect(rgAffiches(), statut).toEqual(['26/00892', '25/03517', '24/04521', '26/01044'])
      expect(puceFiltre(/^Toutes/).textContent, statut).toMatch(/4$/)
      expect(chiffre(/^Mandats? art\. 29-1$/).num, statut).toBe('1')
      expect(puceFiltre(/Échéance \/ prorogation/).textContent, statut).toMatch(archive ? /1$/ : /2$/)
      const puce291 = puceFiltre(/Art\. 29-1 — difficulté/)
      expect(puce291.textContent, statut).toMatch(/1$/)
      fireEvent.click(puce291)
      expect(rgAffiches(), statut).toEqual(['24/04521'])
      cleanup()
    }
  })

  it('Ordonnances & missions : un mandat archivé avec sa requête datée ne compte pas dans la ventilation de la tuile ni dans l’alerte (décision du 08/12/2026, option C+)', async () => {
    // Les Tilleuls (RG 24/04521) garde sa requête du 20/04/2026, déposée avant le terme du 05/05/2026 ; Le Méridien
    // (RG 26/00892) expire le 01/05/2026, sans requête. Seul le statut des Tilleuls change (témoin « En gestion »).
    for (const statut of ['En gestion', 'Archivé']) {
      const archive = statut === 'Archivé'
      await modifierMandat('C1', { echeance: new Date(2026, 4, 1), prorogationDemandeeLe: null })
      await modifierMandat('C3', { statut })
      await rendre(<OrdonnancesMissionsModule />)
      await waitFor(() => expect(screen.getAllByText('Copropriété Les Tilleuls').length).toBeGreaterThan(0))
      const expirees = chiffre(/^Missions? expirées?$/)
      expect(expirees.num, statut).toBe(archive ? '1' : '2')
      if (archive) {
        expect(expirees.sub).toBe('Résidence Le Méridien')
        // Sans requête datée : « aucune requête datée » (#986 · d1 A, réponses du référent métier du 14/12/2026).
        expect(expirees.trend).toBe('aucune requête datée')
      } else {
        expect(expirees.sub).toContain('Les Tilleuls')
        expect(expirees.sub).toContain('dont 1 avec requête déposée avant le terme')
      }
      const alertes = Array.from(document.querySelectorAll('.alert')).filter((a) => /Missions? expirées? :/.test(a.textContent ?? ''))
      expect(alertes, statut).toHaveLength(1)
      expect(alertes[0].textContent?.includes('Les Tilleuls'), statut).toBe(!archive)
      expect(alertes[0].textContent?.includes('Résidence Le Méridien'), statut).toBe(true)
      expect(alertes[0].textContent?.includes('ordonnance attendue'), statut).toBe(!archive)
      // Pas de « Demander la prorogation » sur Les Tilleuls (requête datée), archivé ou non, ni sur Le Méridien (sans
      // requête) : le bouton est retiré de l'écran (#986 · d1 A, réponses du référent métier du 14/12/2026).
      expect(within(ligneMission('24/04521')).queryByRole('button', { name: 'Demander la prorogation' }), statut).toBeNull()
      expect(within(ligneMission('26/00892')).queryByRole('button', { name: 'Demander la prorogation' }), statut).toBeNull()
      expect(puceFiltre(/Échéance \/ prorogation/).textContent, statut).toMatch(archive ? /2$/ : /3$/)
      cleanup()
    }
  })

  it('Ordonnances & missions : « Échéance la plus proche » ne cite plus un mandat archivé, sa ligne n’a plus « Convoquer l’AG »', async () => {
    // Le Clos des Vignes (RG 25/03517, art. 46) : fin de mission dans 48 jours ; ensuite, Villa Montaigne (238 jours).
    for (const [statut, num, sub] of [
      ['En gestion', '48 j', 'Le Clos des Vignes'],
      ['Archivé', '238 j', 'Villa Montaigne'],
    ] as const) {
      await modifierMandat('C2', { statut })
      await rendre(<OrdonnancesMissionsModule />)
      await waitFor(() => expect(screen.getAllByText('Le Clos des Vignes').length).toBeGreaterThan(0))
      expect(chiffre(/^Échéance la plus proche$/), statut).toEqual({ num, sub, trend: 'AG à convoquer' })
      expect(within(ligneMission('25/03517')).queryByRole('button', { name: "Convoquer l'AG" }) === null, statut).toBe(
        statut === 'Archivé',
      )
      expect(within(ligneMission('25/03517')).getByRole('button', { name: 'Ouvrir le dossier' }), statut).toBeTruthy()
      expect(puceFiltre(/^Toutes/).textContent, statut).toMatch(/4$/)
      expect(chiffre(/^Mandats art\. 46 et 47$/).num, statut).toBe('3')
      const puce46 = puceFiltre(/Art\. 46 — carence/)
      expect(puce46.textContent, statut).toMatch(/3$/)
      fireEvent.click(puce46)
      expect(rgAffiches(), statut).toEqual(['26/00892', '25/03517', '26/01044'])
      cleanup()
    }
  })

  it('automatisation « Notifier les ordonnances en attente » : un mandat archivé n’est plus compté, comme dans le filtre', () => {
    const automatisation = AUTOMATISATIONS_PAR_ROLE.find((a) => a.id === 'notif')
    const copro = DEMO_COPROPRIETES.find((c) => c.code === 'CV')
    if (!copro) throw new Error('copropriété de démonstration introuvable')
    const avant = { ...copro }
    try {
      // Villa Montaigne et Le Clos des Vignes : notification de l'ordonnance « En cours ».
      for (const [statut, attendu] of [
        ['En gestion', 2],
        ['Prospect', 2],
        ['Archivé', 1],
        ['  Archivé ', 1],
      ] as const) {
        Object.assign(copro, { statut, notifOrdonnance: 'En cours' })
        expect(automatisation?.run(), statut).toBe(`${attendu} notification(s) envoyée(s)`)
      }
    } finally {
      Object.assign(copro, avant)
    }
  })

  it('un mandat « Prospect » garde ses pastilles, sa couleur d’échéance, sa place dans le filtre et ses boutons', async () => {
    // Le Clos des Vignes : fin de mission dans 48 jours, demande de prorogation datée, notification en cours.
    await modifierMandat('C2', { statut: 'Prospect', prorogationDemandeeLe: new Date(2026, 4, 20), notifOrdonnance: 'En cours' })
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    expect(pastilles(blocDe('Le Clos des Vignes', '.entity-card'))).toEqual(['Prospect', ...INDICATEURS, 'art. 46 — carence'])
    fireEvent.click(within(blocDe('Le Clos des Vignes', '.entity-card')).getByRole('button', { name: 'Détails' }))
    const boite = await screen.findByRole('dialog')
    expect(pastilles(boite).filter((p) => INDICATEURS.includes(p))).toEqual(INDICATEURS)
    expect(couleursEcheance(boite)).toEqual(['amber'])
    cleanup()

    await rendre(<OrdonnancesMissionsModule />)
    await waitFor(() => expect(screen.getAllByText('Le Clos des Vignes').length).toBeGreaterThan(0))
    expect(pastilles(ligneMission('25/03517'))).toEqual(['art. 46 — carence', 'Prospect', ...INDICATEURS])
    expect(within(ligneMission('25/03517')).getByRole('button', { name: "Convoquer l'AG" })).toBeTruthy()
    expect(chiffre(/^Échéance la plus proche$/).sub).toBe('Le Clos des Vignes')
    fireEvent.click(puceFiltre(/Échéance \/ prorogation/))
    expect(rgAffiches()).toContain('25/03517')
  })
})

describe('réponses du référent métier du 14/12/2026 (#998 · c1 A, #999 · c1 B) : un mandat archivé, sans compte à rebours ni couleur', () => {
  /** Teintes du module (Pill) portées par une pastille. */
  const teintes = (pastille: Element): string[] =>
    ['sage', 'amber', 'rust', 'gold', 'navy', 'dark'].filter((teinte) => pastille.classList.contains(teinte))

  /** Pastille d'un bloc dont le texte vaut celui donné. */
  const pastilleDe = (bloc: Element, texte: string): Element => {
    const pastille = Array.from(bloc.querySelectorAll('.pill')).find((p) => p.textContent === texte)
    if (!pastille) throw new Error(`Pastille « ${texte} » introuvable`)
    return pastille
  }

  /** Le Clos des Vignes reçoit le statut donné dans le jeu de démonstration (tableau de bord), remis en l'état ensuite. */
  async function avecStatutDemo(statut: string, verifier: () => Promise<void>): Promise<void> {
    const copro = DEMO_COPROPRIETES.find((c) => c.code === 'CV')
    if (!copro) throw new Error('copropriété de démonstration introuvable')
    const avant = copro.statut
    copro.statut = statut
    try {
      await verifier()
    } finally {
      copro.statut = avant
    }
  }

  // Témoins : « En gestion » et « Prospect » gardent le vert de leur mandat (teinte « sage » de la démonstration).
  const CAS_STATUT = [
    ['En gestion', ['sage']],
    ['Prospect', ['sage']],
    ['Archivé', []],
  ] as const

  it('« Archivé » sans couleur, sur fond crème : carte, fiche « Détails », Ordonnances & missions et fiche 360 (#999 · c1 B)', async () => {
    for (const [statut, teinte] of CAS_STATUT) {
      await modifierMandat('C2', { statut })
      await rendre(<CoproprietesModule />)
      await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
      const carte = blocDe('Le Clos des Vignes', '.entity-card')
      expect(teintes(pastilleDe(carte, statut)), `carte, ${statut}`).toEqual(teinte)
      fireEvent.click(within(carte).getByRole('button', { name: 'Détails' }))
      const boite = await screen.findByRole('dialog')
      expect(pastilles(boite)[0], statut).toBe(statut)
      expect(teintes(pastilleDe(boite, statut)), `fiche « Détails », ${statut}`).toEqual(teinte)
      cleanup()

      await rendre(<OrdonnancesMissionsModule />)
      await waitFor(() => expect(screen.getAllByText('Le Clos des Vignes').length).toBeGreaterThan(0))
      expect(teintes(pastilleDe(ligneMission('25/03517'), statut)), `Ordonnances & missions, ${statut}`).toEqual(teinte)
      cleanup()

      useSelectionDossier.setState({ code: 'CV', coproprietaireId: null })
      await rendre(<Fiche360CoproprieteModule />)
      await waitFor(() => expect(screen.getAllByText('Fondement saisi').length).toBeGreaterThan(0))
      const ligneStatut = within(blocDe('Fondement saisi', '.panel')).getByText('Statut').parentElement as HTMLElement
      expect(teintes(pastilleDe(ligneStatut, statut)), `fiche 360, ${statut}`).toEqual(teinte)
      cleanup()
    }
  })

  it('« Archivé » sans couleur aussi dans « État des mandats » du tableau de bord (#999 · c1 B)', async () => {
    for (const [statut, teinte] of CAS_STATUT) {
      await avecStatutDemo(statut, async () => {
        await rendre(<TableauDeBordModule />)
        const panneau = blocDe('État des mandats', '.panel')
        const ligne = within(panneau).getByText('Le Clos des Vignes').closest('.list-row') as HTMLElement
        expect(teintes(pastilleDe(ligne, statut)), statut).toEqual(teinte)
        // Les autres mandats gardent leur vert.
        const autre = within(panneau).getByText('Villa Montaigne').closest('.list-row') as HTMLElement
        expect(teintes(pastilleDe(autre, 'En gestion')), statut).toEqual(['sage'])
        cleanup()
      })
    }
  })

  it('en haut de page, plus de rappel de fin de mission pour un mandat archivé ; le code et l’article restent (#998 · c1 A)', async () => {
    // Les Tilleuls (TL, art. 29-1) : fin de mission passée (« Retard 30 j ») ; Le Clos des Vignes (CV, art. 46) : J-48.
    for (const [coproprieteId, code, article, rappel] of [
      ['C3', 'TL', 'art. 29-1', 'Retard 30 j'],
      ['C2', 'CV', 'art. 46', 'J-48'],
    ] as const) {
      for (const statut of ['En gestion', 'Prospect', 'Archivé']) {
        await modifierMandat(coproprieteId, { statut })
        useSelectionDossier.setState({ code, coproprietaireId: null })
        const { container } = render(<SelecteurCoproGlobal route="tresorerie" />)
        const detail = container.querySelector('.vfx-selecteur-copro__detail') as HTMLElement
        expect(detail.querySelector('.mono')?.textContent, statut).toBe(code)
        expect(pastilles(detail), `${code}, ${statut}`).toEqual(
          statut === 'Archivé' ? [article] : [article, `Fin de mission : ${rappel}`],
        )
        expect(detail.textContent?.includes('Fin de mission'), `${code}, ${statut}`).toBe(statut !== 'Archivé')
        cleanup()
      }
    }
  })

  it('radar du tableau de bord : la carte d’un mandat archivé reste, avec « Archivé » sans couleur à la place du compte à rebours (#998 · c1 A)', async () => {
    /** Pastille de la carte du radar (bouton portant le nom et « Fin de mission · date »). */
    const pastilleRadar = (nom: string): Element => {
      const carte = screen
        .getAllByRole('button')
        .find((bouton) => bouton.textContent?.includes('Fin de mission · ') && bouton.textContent.includes(nom))
      if (!carte) throw new Error(`Carte du radar « ${nom} » introuvable`)
      const pastillesCarte = carte.querySelectorAll('.pill')
      expect(pastillesCarte, nom).toHaveLength(1)
      return pastillesCarte[0]
    }
    for (const [coproprieteId, nom, rappel, teinteRappel] of [
      ['C3', 'Copropriété Les Tilleuls', 'Retard 30 j', 'rust'],
      ['C2', 'Le Clos des Vignes', 'J-48', 'sage'],
    ] as const) {
      for (const statut of ['En gestion', 'Prospect', 'Archivé']) {
        const archive = statut === 'Archivé'
        await modifierMandat(coproprieteId, { statut })
        await rendre(<RadarMandats />)
        await waitFor(() => expect(screen.getAllByText(nom).length).toBeGreaterThan(0))
        const pastille = pastilleRadar(nom)
        expect(pastille.textContent, `${nom}, ${statut}`).toBe(archive ? 'Archivé' : rappel)
        expect(teintes(pastille), `${nom}, ${statut}`).toEqual(archive ? [] : [teinteRappel])
        // La carte garde la date de fin de mission ; les autres cartes gardent leur compte à rebours.
        expect(pastille.closest('button')?.textContent, `${nom}, ${statut}`).toContain('Fin de mission · ')
        expect(pastilleRadar('Villa Montaigne').textContent, statut).toMatch(/^J-\d+$/)
        cleanup()
      }
    }
  })
})
