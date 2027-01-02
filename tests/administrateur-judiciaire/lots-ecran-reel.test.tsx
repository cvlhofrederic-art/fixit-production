// Fuseau figé avant tout import de date ; base locale simulée (fake-indexeddb).
import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { retirerLeFocusDesBoutonsGrises } from './focus-bouton-grise'
import {
  chargerModules,
  cliquerEtAttendre,
  compter,
  copro,
  creerCleGenerale,
  dechargerModules,
  dernierToast,
  dialogue,
  ecrireUnAppel,
  installerBase,
  kpi,
  lignesDuTableau,
  m,
  ouvrirOnglet,
  patienter,
  personne,
  poserLot,
  rendreEcran,
  saisir,
  texteDe,
  toasts,
} from './aide-lots-ecran'

/**
 * Écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : lots du syndicat choisi en haut de page,
 * contrôles signalés, clés de répartition et leur verrou, rattachement minimal d'un lot à un copropriétaire, bandeau de
 * reprise des fiches commun avec l'écran « Appels de fonds ». Données fictives (aide-lots-ecran.ts).
 */

// Délai large : le chargement des modules de l'écran dépasse 10 s quand toute la suite tourne.
beforeAll(() => chargerModules('reel'), 60_000)
afterAll(() => dechargerModules())
beforeEach(() => installerBase())
afterEach(() => cleanup())

const MESSAGE_VERROU =
  'Clé utilisée par un appel écrit : ses lots et leurs tantièmes ne se corrigent plus ici. Pour une nouvelle répartition (décision d’assemblée ou de justice), créer une nouvelle clé et l’utiliser aux appels suivants. Ce n’est pas un avis juridique.'
/** À la lecture, aucune date n'est encore en jeu : la fenêtre ne dit pas « à cette date ». */
const REFUS_LOT_PRIS = 'Ce lot a déjà un copropriétaire : indivision, démembrement et vente ne se saisissent pas encore ici.'
const REFUS_LOT_TENU = 'Ce lot a déjà un copropriétaire en place à cette date : indivision, démembrement et vente ne se saisissent pas encore ici.'
const REFUS_DATE = 'Date d’entrée postérieure à ce jour (18/12/2026) : un copropriétaire à venir ne se rattache pas encore ici. Vérifier la date saisie.'
const PHRASE_CORRECTION =
  'Un rattachement ne se corrige pas : vérifier la personne et la date avant d’enregistrer. Fait par erreur, il s’annule sur la ligne du lot, tant que rien ne s’appuie sur lui ni sur son compte (appel écrit, encaissement, relance, courrier).'
/** Marge écrite au-dessus de l'encadré qui porte ce texte (décision du 28/12/2026, point 1109-8). */
const margeAuDessus = (texte: string | RegExp): string | undefined => (dialogue().getByText(texte).closest('.alert')?.parentElement as HTMLElement | null)?.style.marginTop
const PHRASE_GRILLE = 'Tantièmes de chaque lot dans la clé. Un lot laissé vide n’est pas dans la clé.'

/** Classes d'un indicateur : sa couleur (accent-gold, accent-amber, accent-rust, accent-sage). */
const classesDuKpi = (libelle: string): string[] => [...(screen.getByText(libelle, { selector: '.kpi .lbl' }).closest('.kpi')?.classList ?? [])]

/** Ancienne fiche copropriétaire du lot 3, pas encore reprise. */
const fiche = () =>
  m().ajDb.coproprietaires.add({
    id: 'F3',
    lotId: 'L3',
    nom: 'Personne 3',
    tantiemes: '200/1000',
    tel: '',
    mail: '',
    solde: 0,
    createdAt: '2026-12-02T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
    createdBy: null,
    updatedBy: null,
  } as never)

/** Valeur écrite en lecture (texte, pas de champ) sous un libellé de la fenêtre du dessus. */
const valeurLue = (libelle: string): string | null | undefined => dialogue().getByText(libelle, { selector: 'div' }).nextElementSibling?.textContent

describe('états de l’écran', () => {
  it('sans copropriété choisie : en-tête, aucune action, « Aucune copropriété choisie. »', async () => {
    m().useSelectionDossier.setState({ code: null, coproprietaireId: null })
    await rendreEcran()
    expect(screen.getByRole('heading', { name: 'Lots & copropriétaires' })).toBeTruthy()
    expect(screen.getByText('Aucune copropriété choisie.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Saisir un lot' })).toBeNull()
  })

  it('syndicat sans lot : état vide qui renvoie à la reprise, et « Saisir un lot »', async () => {
    await installerBase({ lots: false })
    await rendreEcran()
    expect(screen.getByText('Aucun lot enregistré')).toBeTruthy()
    expect(screen.getByText(/L’import de la liste des copropriétaires, à l’écran « Reprise judiciaire », crée les lots/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Saisir un lot' })).toBeTruthy()
    await cliquerEtAttendre('Ouvrir la reprise judiciaire')
    expect(globalThis.location.hash).toBe('#reprise')
    globalThis.location.hash = ''
  })

  it('lots, titulaires et indicateurs ; afficher n’écrit rien', async () => {
    const avant = await compter()
    await rendreEcran()
    const lignes = lignesDuTableau('Lots')
    expect(lignes).toHaveLength(3)
    expect(texteDe(lignes[0])).toContain('450/1\u00A0000')
    expect(texteDe(lignes[0])).toContain('Personne 1 — Copropriétaire 1/1 · compte 00001')
    expect(texteDe(lignes[0])).toContain('Droits complets')
    expect(kpi('Lots enregistrés')).toBe('3')
    expect(kpi('Lots enregistrés', '.sub')).toBe('3 saisis sur la fiche de la copropriété')
    expect(kpi('Quotes-parts des parties communes')).toBe('1\u00A0000/1\u00A0000')
    expect(classesDuKpi('Quotes-parts des parties communes')).toContain('accent-gold')
    expect(kpi('Lots sans copropriétaire')).toBe('0')
    expect(kpi('Clés de répartition')).toBe('0')
    expect(document.querySelector('.alert')).toBeNull()
    expect(await compter()).toEqual(avant)
    expect(toasts()).toEqual([])
  })

  it('erreur de lecture : signalée par un message, écran sans tableau', async () => {
    const lecture = vi.spyOn(m().appelsDb, 'lireDonneesAppels').mockRejectedValue(new Error('Base locale indisponible.'))
    try {
      await rendreEcran()
      expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Lots illisibles', desc: 'Base locale indisponible.' })
      expect(screen.getByText('Données illisibles : Base locale indisponible.')).toBeTruthy()
      expect(screen.queryByRole('table', { name: 'Lots' })).toBeNull()
    } finally {
      lecture.mockRestore()
    }
  })
})

describe('alertes des contrôles', () => {
  it('somme différente de la base et nombre de lots', async () => {
    await poserLot('L4', '4', 100)
    await m().repos.repoPositions.create(
      m().d2.creerPosition({ id: 'p1-4', identiteId: 'i1', lotId: 'L4', compteId: 'c1', qualite: 'Copropriétaire', part: { numerateur: 1, denominateur: 1 }, statut: 'En place', dateEntree: '2020-01-01', dateSortie: null }),
      { id: 'p1-4' },
    )
    await rendreEcran()
    expect(screen.getByText('Les quotes-parts des parties communes totalisent 1 100/1 000 : lot manquant ou quote-part à corriger.')).toBeTruthy()
    // Ambre, comme l'alerte qui l'explique ; la rouille reste à ce qui bloque l'appel (décision du 22/12/2026).
    expect(kpi('Quotes-parts des parties communes')).toBe('1\u00A0100/1\u00A0000')
    expect(classesDuKpi('Quotes-parts des parties communes')).toContain('accent-amber')
    expect(classesDuKpi('Lots sans copropriétaire')).toContain('accent-sage')
    expect(screen.getByText('Nombre de lots à vérifier')).toBeTruthy()
    expect(
      screen.getByText(
        'Nombre de lots saisi : 3 ; liste des lots du syndicat : 4. Tous les lots comptent, caves et parkings compris (L. 1965 art. 1, I, et art. 29-1 A, al. 1 ; J67, R32) : vérifier le nombre saisi. Ce n’est pas un avis juridique.',
      ),
    ).toBeTruthy()
  })

  it('bases différentes', async () => {
    await m().ajDb.lots.update('L3', { tantiemes: { numerateur: 2000, denominateur: 10_000 } })
    await rendreEcran()
    expect(screen.getByText('Quotes-parts des parties communes sur des bases différentes (1 000, 10 000) : lot 3 sur 10 000.')).toBeTruthy()
    expect(kpi('Quotes-parts des parties communes')).toBe('Bases différentes')
    expect(classesDuKpi('Quotes-parts des parties communes')).toContain('accent-amber')
  })

  it('numéro de lot en double (import ou base ancienne) : alerte avec le nombre de lignes, pastille sur les deux lignes', async () => {
    await poserLot('L2bis', '2', 100)
    await rendreEcran()
    expect(screen.getByText('Numéros de lot en double : lot 2 (2 lignes).')).toBeTruthy()
    const marquees = lignesDuTableau('Lots').map((ligne) => texteDe(ligne).includes('Numéro en double'))
    expect(marquees).toEqual([false, true, true, false])
  })

  it('lot sans copropriétaire : pastille, indicateur et alerte', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rendreEcran()
    expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Sans copropriétaire')
    expect(kpi('Lots sans copropriétaire')).toBe('1')
    expect(screen.getByText('1 lot sans copropriétaire en place : lot 3.')).toBeTruthy()
    expect(screen.getByText('Il bloquera l’appel des clés qui le contiennent.')).toBeTruthy()
  })
})

describe('saisir et corriger un lot', () => {
  it('saisir un lot : base proposée, ligne affichée, message, base écrite', async () => {
    await rendreEcran()
    await cliquerEtAttendre('Saisir un lot')
    expect((dialogue().getByLabelText(/^Base/) as HTMLInputElement).value).toBe('1000')
    saisir(/^Numéro du lot/, '4')
    saisir(/^Quote-part des parties communes/, '100')
    saisir('Nature', 'Cave')
    saisir(/^Usage/, 'habitation')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Lot enregistré', desc: 'Lot 4\u00A0: 100/1\u00A0000.' })
    expect(screen.queryByRole('dialog')).toBeNull()
    // L'écran relit la base après son message : la ligne est attendue, pas lue après un délai fixe (30 ms ne suffisent pas à un poste chargé).
    await waitFor(() => expect(lignesDuTableau('Lots')).toHaveLength(4))
    const lignes = lignesDuTableau('Lots')
    expect(texteDe(lignes[3])).toContain('Cave')
    expect(texteDe(lignes[3])).toContain('Habitation')
    expect(texteDe(lignes[3])).toContain('Sans copropriétaire')
    const enBase = await m().ajDb.lots.where('coproprieteId').equals(copro().id).toArray()
    expect(enBase.find((l) => l.numero === '4')).toMatchObject({ tantiemes: { numerateur: 100, denominateur: 1000 }, type: 'Cave', usageEtatDescriptif: 'habitation' })
  })

  it('numéro déjà pris : refus affiché, fenêtre gardée, rien d’écrit', async () => {
    await rendreEcran()
    const avant = await compter()
    await cliquerEtAttendre('Saisir un lot')
    saisir(/^Numéro du lot/, ' 2 ')
    saisir(/^Quote-part des parties communes/, '100')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Lot non enregistré', desc: 'Le lot «\u00A02\u00A0» existe déjà dans ce syndicat\u00A0: un numéro de lot ne sert qu’une fois.' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(await compter()).toEqual(avant)
  })

  it('quote-part illisible : refus, rien d’écrit', async () => {
    await rendreEcran()
    const avant = await compter()
    await cliquerEtAttendre('Saisir un lot')
    saisir(/^Numéro du lot/, '4')
    saisir(/^Quote-part des parties communes/, '12,5')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Lot non enregistré' })
    expect(String(dernierToast()?.desc)).toContain('Quote-part des parties communes invalide')
    expect(await compter()).toEqual(avant)
  })

  it('corriger la quote-part quand la clé 001 existe : la fenêtre dit que la clé n’est pas modifiée ; écart signalé ensuite', async () => {
    await creerCleGenerale()
    await rendreEcran()
    expect(texteDe(lignesDuTableau('Lots')[0])).toContain('Droits complets')
    await cliquerEtAttendre('Corriger le lot 1', document.body)
    // Le titre porte le numéro, comme « Rattacher un copropriétaire au lot 3 » (décision du 22/12/2026).
    expect(screen.getByRole('dialog', { name: 'Corriger le lot 1' })).toBeTruthy()
    expect((dialogue().getByLabelText(/^Numéro du lot/) as HTMLInputElement).value).toBe('1')
    expect(dialogue().getByText(/La clé 001 n’est pas modifiée/)).toBeTruthy()
    saisir(/^Quote-part des parties communes/, '440')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Lot enregistré', desc: 'Lot 1\u00A0: 440/1\u00A0000.' })
    await waitFor(() => expect(texteDe(lignesDuTableau('Lots')[0])).toContain('440/1\u00A0000'))
    expect(texteDe(lignesDuTableau('Lots')[0])).toContain('Écart avec la clé 001')
    expect(screen.getByText('1 écart entre la quote-part des parties communes et la clé 001')).toBeTruthy()
    const [cle] = await m().ajDb.clesRepartition.toArray()
    expect(cle.lots.map((l) => l.tantiemes)).toEqual([450, 350, 200])
  })

  it('sans clé 001 : pas d’avertissement sur la clé dans la fenêtre', async () => {
    await rendreEcran()
    await cliquerEtAttendre('Corriger le lot 1', document.body)
    expect(dialogue().queryByText(/La clé 001 n’est pas modifiée/)).toBeNull()
  })
})

describe('clés de répartition', () => {
  it('saisir une clé : code et libellé proposés, préremplissage, rien d’écrit avant « Enregistrer »', async () => {
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    expect(screen.getByText('Aucune clé de répartition')).toBeTruthy()
    const avant = await compter()
    await cliquerEtAttendre('Saisir une clé')
    expect((dialogue().getByLabelText(/^Code/) as HTMLInputElement).value).toBe('001')
    expect((dialogue().getByLabelText(/^Libellé/) as HTMLInputElement).value).toBe('Charges communes générales')
    expect((dialogue().getByLabelText('Tantièmes du lot 1') as HTMLInputElement).value).toBe('')
    await cliquerEtAttendre('Reprendre les quotes-parts des parties communes')
    expect((dialogue().getByLabelText('Tantièmes du lot 1') as HTMLInputElement).value).toBe('450')
    expect((dialogue().getByLabelText('Tantièmes du lot 3') as HTMLInputElement).value).toBe('200')
    expect(dialogue().getByText('3 lots, 1 000 tantièmes')).toBeTruthy()
    expect(await compter()).toEqual(avant)
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Clé enregistrée', desc: 'Clé 001 «\u00A0Charges communes générales\u00A0»\u00A0: 3 lots, 1\u00A0000 tantièmes.' })
    await waitFor(() => expect(lignesDuTableau('Clés de répartition')).toHaveLength(1))
    const [ligne] = lignesDuTableau('Clés de répartition')
    expect(texteDe(ligne)).toContain('001')
    expect(texteDe(ligne)).toContain('Charges communes générales')
    const [cle] = await m().ajDb.clesRepartition.toArray()
    expect(cle).toMatchObject({ code: '001', totalTantiemes: 1000, lots: [{ lotId: 'L1', tantiemes: 450 }, { lotId: 'L2', tantiemes: 350 }, { lotId: 'L3', tantiemes: 200 }] })
    expect(kpi('Clés de répartition')).toBe('1')
  })

  it('clé spéciale sur une partie des lots, avec base déclarée : écart avec la base signalé', async () => {
    await creerCleGenerale()
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    await cliquerEtAttendre('Saisir une clé')
    expect((dialogue().getByLabelText(/^Code/) as HTMLInputElement).value).toBe('002')
    saisir(/^Libellé/, 'Ascenseur')
    saisir(/^Base déclarée/, '1000')
    saisir('Tantièmes du lot 1', '500')
    saisir('Tantièmes du lot 2', '300')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Clé enregistrée', desc: 'Clé 002 «\u00A0Ascenseur\u00A0»\u00A0: 2 lots, 800 tantièmes.' })
    await waitFor(() => expect(lignesDuTableau('Clés de répartition')).toHaveLength(2))
    expect(texteDe(lignesDuTableau('Clés de répartition')[1])).toContain('Écart avec la base déclarée')
  })

  it('clé 001 : un lot laissé vide est signalé avant l’enregistrement ; rien pour une autre clé ; total différent de la base signalé', async () => {
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    await cliquerEtAttendre('Saisir une clé')
    const AVIS_LOTS = 'Clé 001 : lot 3 absent de la clé ; sa part serait appelée aux autres lots. Un appel sur cette clé est refusé tant qu’un lot du syndicat en est absent.'
    const AVIS_BASE = 'Total différent de la base déclarée : un appel sur cette clé est refusé tant que l’écart n’est pas levé.'
    saisir('Tantièmes du lot 1', '450')
    saisir('Tantièmes du lot 2', '350')
    expect(dialogue().getByText(AVIS_LOTS)).toBeTruthy()
    expect(dialogue().queryByText(AVIS_BASE)).toBeNull()
    saisir(/^Base déclarée/, '1000')
    expect(dialogue().getByText(AVIS_BASE)).toBeTruthy()
    saisir('Tantièmes du lot 3', '200')
    expect(dialogue().queryByText(AVIS_LOTS)).toBeNull()
    expect(dialogue().queryByText(AVIS_BASE)).toBeNull()
    saisir('Tantièmes du lot 3', '')
    saisir(/^Code/, '002')
    expect(dialogue().queryByText(AVIS_LOTS)).toBeNull()
  })

  it('clé : une base déclarée illisible ne déclenche pas l’avertissement d’écart', async () => {
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    await cliquerEtAttendre('Saisir une clé')
    const AVIS_BASE = 'Total différent de la base déclarée : un appel sur cette clé est refusé tant que l’écart n’est pas levé.'
    saisir('Tantièmes du lot 1', '450')
    saisir(/^Base déclarée/, '1000')
    expect(dialogue().getByText(AVIS_BASE)).toBeTruthy()
    saisir(/^Base déclarée/, 'abc,')
    expect(dialogue().queryByText(AVIS_BASE)).toBeNull()
  })

  it('clé sans lot : refus affiché, rien d’écrit', async () => {
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    const avant = await compter()
    await cliquerEtAttendre('Saisir une clé')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Clé non enregistrée' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(await compter()).toEqual(avant)
  })

  it('clé libre : un tantième se corrige', async () => {
    await creerCleGenerale()
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    await cliquerEtAttendre('Corriger la clé 001', document.body)
    // Le code d'une clé existante est écrit en texte, pas dans un champ désactivé qui ressemblerait à un champ actif.
    expect(dialogue().queryAllByLabelText(/^Code/)).toEqual([])
    expect(valeurLue('Code')).toBe('001')
    expect(dialogue().getByText('Le code d’une clé ne se modifie pas.')).toBeTruthy()
    expect(dialogue().getByText(PHRASE_GRILLE)).toBeTruthy()
    saisir('Tantièmes du lot 1', '460')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Clé enregistrée' })
    const [cle] = await m().ajDb.clesRepartition.toArray()
    expect(cle.lots.map((l) => l.tantiemes)).toEqual([460, 350, 200])
  })

  it('clé verrouillée par un appel écrit : pastille, grille en lecture, message du verrou ; le libellé reste corrigible', async () => {
    await ecrireUnAppel()
    await rendreEcran()
    expect(kpi('Clés de répartition', '.sub')).toBe('dont 1 verrouillée par un appel écrit')
    await ouvrirOnglet(/Clés de répartition/)
    expect(texteDe(lignesDuTableau('Clés de répartition')[0])).toContain('Verrouillée par un appel écrit')
    await cliquerEtAttendre('Corriger la clé 001', document.body)
    expect(dialogue().getByText(MESSAGE_VERROU)).toBeTruthy()
    // Grille et code en lecture : du texte, aucun champ désactivé qui ressemblerait à un champ actif ; la phrase sur les lots
    // laissés vides ne vaut que pour une grille qui se saisit.
    expect(dialogue().queryAllByLabelText(/^Tantièmes/)).toEqual([])
    expect(dialogue().queryAllByLabelText(/^Code/)).toEqual([])
    expect(dialogue().getAllByRole('textbox').map((champ) => champ.getAttribute('name'))).toEqual(['cle-base', 'cle-libelle'])
    expect(valeurLue('Code')).toBe('001')
    expect(['Tantièmes du lot 1', 'Tantièmes du lot 2', 'Tantièmes du lot 3'].map(valeurLue)).toEqual(['450', '350', '200'])
    expect(dialogue().queryByText(PHRASE_GRILLE)).toBeNull()
    expect(dialogue().getByText('3 lots, 1 000 tantièmes')).toBeTruthy()
    expect(dialogue().queryByRole('button', { name: 'Reprendre les quotes-parts des parties communes' })).toBeNull()
    saisir(/^Libellé/, 'Charges générales')
    await cliquerEtAttendre('Enregistrer')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Clé enregistrée' })
    const [cle] = await m().ajDb.clesRepartition.toArray()
    expect(cle).toMatchObject({ libelle: 'Charges générales', totalTantiemes: 1000 })
  })

  it('clé verrouillée : un lot créé après le verrou se lit « Absent de la clé » dans la grille en lecture', async () => {
    await ecrireUnAppel()
    await poserLot('L4', '4', 100)
    await rendreEcran()
    await ouvrirOnglet(/Clés de répartition/)
    await cliquerEtAttendre('Corriger la clé 001', document.body)
    expect(['Tantièmes du lot 1', 'Tantièmes du lot 2', 'Tantièmes du lot 3', 'Tantièmes du lot 4'].map(valeurLue)).toEqual(['450', '350', '200', 'Absent de la clé'])
    expect(dialogue().queryAllByLabelText(/^Tantièmes/)).toEqual([])
    expect(dialogue().getByText('3 lots, 1 000 tantièmes')).toBeTruthy()
  })
})

describe('rattacher un copropriétaire', () => {
  it('proposé seulement pour un lot sans copropriétaire en place', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rendreEcran()
    expect(screen.queryByRole('button', { name: 'Rattacher un copropriétaire au lot 1' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Rattacher un copropriétaire au lot 3' })).toBeTruthy()
  })

  it('personne sans compte : compte créé avec la série suivante ; la pastille « Sans copropriétaire » disparaît', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i3' } })
    await patienter()
    expect(await dialogue().findByText('Un compte copropriétaire sera créé dans ce syndicat, série 00003.')).toBeTruthy()
    expect(margeAuDessus('Un compte copropriétaire sera créé dans ce syndicat, série 00003.')).toBe('14px')
    saisir(/^Date d’entrée/, '2026-12-01')
    await cliquerEtAttendre('Rattacher')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Copropriétaire rattaché', desc: 'Personne 3, lot 3, à compter du 01/12/2026\u00A0; compte 00003 créé.' })
    await waitFor(() => expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Personne 3 — Copropriétaire 1/1 · compte 00003'))
    expect(texteDe(lignesDuTableau('Lots')[2])).not.toContain('Sans copropriétaire')
    expect(kpi('Lots sans copropriétaire')).toBe('0')
  })

  it('personne déjà seule titulaire d’un autre lot du syndicat : son compte est repris', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i1' } })
    await patienter()
    expect(await dialogue().findByText('Cette personne tient déjà le compte 00001 dans ce syndicat : la position prend ce compte.')).toBeTruthy()
    expect(margeAuDessus(/^Cette personne tient déjà le compte/)).toBe('14px')
    saisir(/^Date d’entrée/, '2026-12-01')
    await cliquerEtAttendre('Rattacher')
    expect(dernierToast()).toMatchObject({ kind: 'success', desc: 'Personne 1, lot 3, à compter du 01/12/2026\u00A0; compte 00001 repris.' })
    expect(await m().ajDb.comptesCoproprietaires.count()).toBe(2)
  })

  it('recherche par nom : la liste se réduit aux personnes trouvées', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    const liste = () => within(dialogue().getByLabelText(/^Personne enregistrée/)).getAllByRole('option')
    expect(liste().map(texteDe)).toEqual(['Choisir…', 'Personne 1', 'Personne 2'])
    saisir('Rechercher par nom', 'personne 2')
    expect(liste().map(texteDe)).toEqual(['Choisir…', 'Personne 2'])
  })

  it('date d’entrée postérieure au jour : refus dit dès la saisie, sans annonce de compte ni clic possible ; la fenêtre dit qu’un rattachement ne se corrige pas, et quand il s’annule', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    await rendreEcran()
    const avant = await compter()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    expect(await dialogue().findByText(PHRASE_CORRECTION)).toBeTruthy()
    expect((dialogue().getByLabelText(/^Date d’entrée/) as HTMLInputElement).max).toBe('2026-12-18')
    const ANNONCE = 'Un compte copropriétaire sera créé dans ce syndicat, série 00003.'
    const rattacher = () => dialogue().getByRole('button', { name: 'Rattacher' }) as HTMLButtonElement
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i3' } })
    await patienter()
    expect(dialogue().getByText(ANNONCE)).toBeTruthy()
    expect(rattacher().disabled).toBe(false)
    // Dite sous le champ, sans clic : ni annonce contredite, ni bouton qui redirait le même refus (décision du 22/12/2026).
    saisir(/^Date d’entrée/, '2062-12-18')
    expect(dialogue().getByRole('alert').textContent?.replaceAll('\u00A0', ' ')).toBe(REFUS_DATE)
    expect(dialogue().getByLabelText(/^Date d’entrée/).getAttribute('aria-invalid')).toBe('true')
    expect(dialogue().queryByText(ANNONCE)).toBeNull()
    expect(rattacher().disabled).toBe(true)
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i1' } })
    await patienter()
    expect(dialogue().queryByText(/Cette personne tient déjà le compte/)).toBeNull()
    // Le jour même : plus de refus, l'annonce revient, le bouton aussi.
    saisir(/^Date d’entrée/, '2026-12-18')
    expect(dialogue().queryByRole('alert')).toBeNull()
    expect(dialogue().getByText(/Cette personne tient déjà le compte 00001/)).toBeTruthy()
    expect(rattacher().disabled).toBe(false)
    expect(toasts()).toEqual([])
    expect(await compter()).toEqual(avant)
  })

  it('refus déjà affiché (ancienne fiche non reprise) : « Rattacher » désactivé', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await fiche()
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    saisir(/^Date d’entrée/, '2026-12-01')
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i1' } })
    await patienter()
    expect(dialogue().getByText(/^Une ancienne fiche de ce lot n’est pas encore reprise/)).toBeTruthy()
    expect(margeAuDessus(/^Une ancienne fiche de ce lot n’est pas encore reprise/)).toBe('14px')
    expect((dialogue().getByRole('button', { name: 'Rattacher' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sans date d’entrée : refus affiché, rien d’écrit', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rendreEcran()
    const avant = await compter()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i1' } })
    await patienter()
    await cliquerEtAttendre('Rattacher')
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Rattachement impossible', desc: 'Date d’entrée attendue.' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    // Ce refus-là n'est pas affiché dans la fenêtre : le bouton reste actif, la date se saisit.
    expect((dialogue().getByRole('button', { name: 'Rattacher' }) as HTMLButtonElement).disabled).toBe(false)
    expect(await compter()).toEqual(avant)
  })

  it('lot qui a pris un copropriétaire entre-temps : refus affiché, rien d’écrit ; l’écran et la fenêtre relisent la base', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i3' } })
    await patienter()
    saisir(/^Date d’entrée/, '2026-12-01')
    expect(dialogue().getByText(/^Un compte copropriétaire sera créé/)).toBeTruthy()
    expect(kpi('Lots sans copropriétaire')).toBe('1')
    // Un autre onglet rattache le lot pendant que la fenêtre est ouverte.
    await act(async () => {
      await m().repos.repoPositions.create(
        m().d2.creerPosition({ id: 'p2-3', identiteId: 'i2', lotId: 'L3', compteId: 'c2', qualite: 'Copropriétaire', part: { numerateur: 1, denominateur: 1 }, statut: 'En place', dateEntree: '2020-01-01', dateSortie: null }),
        { id: 'p2-3' },
      )
    })
    const avant = await compter()
    const grise = retirerLeFocusDesBoutonsGrises()
    try {
      await cliquerEtAttendre('Rattacher')
    } finally {
      grise.arreter()
    }
    // Un seul message : celui du refus, que la relecture ne remplace pas.
    expect(toasts()).toHaveLength(1)
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Rattachement impossible' })
    expect(String(dernierToast()?.desc).replaceAll('\u00A0', ' ')).toBe(REFUS_LOT_TENU)
    expect(await compter()).toEqual(avant)
    // La fenêtre reste ouverte, dit le refus et n'annonce plus de compte ; derrière, le lot montre son copropriétaire
    // (décision du 22/12/2026).
    expect(dialogue().queryByText(/^Un compte copropriétaire sera créé/)).toBeNull()
    expect(dialogue().getByText(REFUS_LOT_PRIS)).toBeTruthy()
    const rattacher = dialogue().getByRole('button', { name: 'Rattacher' }) as HTMLButtonElement
    expect(rattacher.disabled).toBe(true)
    expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Personne 2 — Copropriétaire 1/1')
    expect(kpi('Lots sans copropriétaire')).toBe('0')
    // Le bouton se grise en ayant le focus : Chrome le laisserait tomber sur la page derrière.
    expect(grise.retraits()).toBeGreaterThan(0)
    expect(document.activeElement).toBe(dialogue().getByRole('button', { name: 'Annuler' }))
  })

  it('relecture des personnes en échec après un refus : la liste déjà lue reste, le formulaire aussi', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i1' } })
    await patienter()
    const lecture = vi.spyOn(m().ajDb.identites, 'toArray').mockRejectedValue(new Error('Base fermée'))
    try {
      await cliquerEtAttendre('Rattacher')
      await patienter()
    } finally {
      lecture.mockRestore()
    }
    expect(toasts().map((t) => t.title)).toEqual(['Rattachement impossible', 'Personnes illisibles'])
    expect(dialogue().queryByText(/Aucune personne enregistrée/)).toBeNull()
    expect((dialogue().getByLabelText(/^Personne enregistrée/) as HTMLSelectElement).value).toBe('i1')
    expect(dialogue().getByRole('button', { name: 'Rattacher' })).toBeTruthy()
  })

  it('aucune personne enregistrée : la fenêtre renvoie à la reprise', async () => {
    await installerBase({ titulaires: [] })
    await rendreEcran()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 1', document.body)
    await patienter()
    expect(await dialogue().findByText(/Aucune personne enregistrée/)).toBeTruthy()
    expect(dialogue().queryByRole('button', { name: 'Rattacher' })).toBeNull()
  })
})

/**
 * Décision du 22/12/2026 (point 1043 · Q26, choix A) : un rattachement fait par erreur s'annule sur la ligne du lot, tant
 * que rien ne s'appuie dessus. Règles : rattachement-annulation.test.ts ; base : lots-annulation-db.test.ts.
 */
describe('annuler un rattachement', () => {
  const ANNULER_LOT_3 = 'Annuler le rattachement du lot 3'
  const textes = () => texteDe(screen.getByRole('dialog')).replaceAll('\u00A0', ' ')
  /** Rattachement fait à cet écran, posé en base avant l'affichage. */
  const rattacher = (n: string, lotId: string) => m().lotsDb.rattacherCoproprietaire(copro().id, { lotId, identiteId: `i${n}`, dateEntree: '2026-12-01' }, { aujourdhui: '2026-12-18' })
  const ouvrir = async (nom = ANNULER_LOT_3) => {
    await screen.findByRole('button', { name: nom })
    await cliquerEtAttendre(nom)
  }

  it('proposé pour le lot rattaché à cet écran, pas pour les positions venues d’ailleurs ; le focus reste sur la ligne', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    await rendreEcran()
    expect(screen.queryByRole('button', { name: /^Annuler le rattachement/ })).toBeNull()
    await cliquerEtAttendre('Rattacher un copropriétaire au lot 3', document.body)
    await patienter()
    fireEvent.change(dialogue().getByLabelText(/^Personne enregistrée/), { target: { value: 'i3' } })
    await patienter()
    saisir(/^Date d’entrée/, '2026-12-01')
    await cliquerEtAttendre('Rattacher')
    const annuler = await screen.findByRole('button', { name: ANNULER_LOT_3 })
    expect(annuler.textContent).toBe('Annuler le rattachement')
    expect(screen.getAllByRole('button', { name: /^Annuler le rattachement/ })).toHaveLength(1)
    // Le bouton « Rattacher… » a disparu avec le focus : il passe au bouton voisin, pas sur la page.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Corriger le lot 3' }))
  })

  it('compte créé : la fenêtre dit ce qui sera retiré ; « Retour » et Échap n’écrivent rien ; la confirmation retire tout', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    await rattacher('3', 'L3')
    await rendreEcran()
    const avant = await compter()
    await ouvrir()
    expect(dialogue().getByRole('heading', { name: ANNULER_LOT_3 })).toBeTruthy()
    expect(textes()).toContain('Personne 3, lot 3, à compter du 01/12/2026.')
    expect(textes()).toContain('Sa position sur le lot 3 et le compte 00003, créé par ce rattachement, seront retirés. Le numéro 00003 ne sera pas redonné.')
    expect(textes()).toContain('La personne reste enregistrée ; le lot 3 n’aura plus de copropriétaire.')

    // Sans confirmer : rien n'est écrit, le focus revient au bouton cliqué.
    await cliquerEtAttendre('Retour')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ANNULER_LOT_3 }))
    await ouvrir()
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ANNULER_LOT_3 }))
    expect(await compter()).toEqual(avant)
    expect(toasts()).toEqual([])

    await ouvrir()
    await cliquerEtAttendre('Annuler le rattachement')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toasts()).toHaveLength(1)
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Rattachement annulé', desc: 'Personne 3, lot 3\u00A0; compte 00003 retiré.' })
    // Le bouton est devenu « Rattacher un copropriétaire » sans perdre le focus.
    const rattacherDeNouveau = await screen.findByRole('button', { name: 'Rattacher un copropriétaire au lot 3' })
    expect(document.activeElement).toBe(rattacherDeNouveau)
    expect(screen.queryByRole('button', { name: ANNULER_LOT_3 })).toBeNull()
    expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Sans copropriétaire')
    expect(kpi('Lots sans copropriétaire')).toBe('1')
    expect(await compter()).toEqual({ ...avant, positions: avant.positions - 1, comptes: avant.comptes - 1, journal: avant.journal + 2 })
    expect(await m().ajDb.identites.count()).toBe(3)
  })

  it('compte repris : la fenêtre et le message disent qu’il reste', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await rattacher('1', 'L3')
    await rendreEcran()
    await ouvrir()
    expect(textes()).toContain('Sa position sur le lot 3 sera retirée. Le compte 00001 reste : il existait avant ce rattachement.')
    await cliquerEtAttendre('Annuler le rattachement')
    expect(dernierToast()).toMatchObject({ kind: 'success', desc: 'Personne 1, lot 3\u00A0; compte 00001 conservé.' })
    expect(await m().ajDb.comptesCoproprietaires.count()).toBe(2)
  })

  it('compte créé par ce rattachement mais utilisé pour un autre lot : la fenêtre dit qu’il reste', async () => {
    await installerBase({ titulaires: ['1'] })
    await personne('2')
    await rattacher('2', 'L2')
    await rattacher('2', 'L3')
    await rendreEcran()
    await ouvrir('Annuler le rattachement du lot 2')
    expect(textes()).toContain('Sa position sur le lot 2 sera retirée. Le compte 00002 reste : il sert aussi à un autre lot.')
  })

  it('annulé depuis un autre onglet pendant que la fenêtre est ouverte : refus dit, fenêtre fermée, écran relu', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    const { position } = await rattacher('3', 'L3')
    await rendreEcran()
    await ouvrir()
    await act(async () => {
      await m().lotsDb.annulerRattachement(copro().id, position.id)
    })
    const avant = await compter()
    await cliquerEtAttendre('Annuler le rattachement')
    expect(toasts()).toHaveLength(1)
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Annulation impossible', desc: 'Ce rattachement n’existe plus\u00A0: il a déjà été annulé.' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(await screen.findByRole('button', { name: 'Rattacher un copropriétaire au lot 3' }))
    expect(await compter()).toEqual(avant)
  })

  it('un encaissement arrivé entre-temps : refus dit, rien n’est retiré, l’action n’est plus proposée, le focus reste sur la ligne', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    const { compte } = await rattacher('3', 'L3')
    await rendreEcran()
    await ouvrir()
    await act(async () => {
      await m().ajDb.encaissements.add({ id: 'E1', coproprieteId: copro().id, compteId: compte.id } as never)
    })
    const avant = await compter()
    await cliquerEtAttendre('Annuler le rattachement')
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Annulation impossible', desc: 'Un encaissement porte déjà sur le compte 00003.' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(screen.queryByRole('button', { name: ANNULER_LOT_3 })).toBeNull())
    expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Annulation impossibleUn encaissement porte déjà sur le compte 00003.')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Corriger le lot 3' }))
    expect(await compter()).toEqual(avant)
  })

  it('après un appel écrit sur le lot : l’action n’est pas proposée, la ligne dit pourquoi ; rien pour un copropriétaire venu d’ailleurs', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await personne('3')
    await rattacher('3', 'L3')
    await ecrireUnAppel()
    await rendreEcran()
    await waitFor(() => expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Annulation impossibleUn appel déjà écrit, exigible le 01/01/2027, porte sur ce lot.'))
    expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Personne 3 — Copropriétaire 1/1')
    expect(screen.queryByRole('button', { name: ANNULER_LOT_3 })).toBeNull()
    // Lots 1 et 2 : positions posées hors de cet écran, l'annulation n'y a jamais été proposée.
    for (const rangee of lignesDuTableau('Lots').slice(0, 2)) expect(texteDe(rangee)).not.toContain('Annulation impossible')
  })
})

describe('bandeau de reprise des fiches', () => {
  it('même texte que sur l’écran « Appels de fonds » ; le clic reprend les fiches et l’écran est relu', async () => {
    await installerBase({ titulaires: ['1', '2'] })
    await fiche()
    await rendreEcran()
    expect(screen.getByText('1 fiche copropriétaire non reprise en identités, comptes et positions (D2)')).toBeTruthy()
    expect(screen.getByText(/Des fiches restent à reprendre : la reprise peut leur donner un copropriétaire\./)).toBeTruthy()
    await cliquerEtAttendre('Reprendre les fiches de toutes les copropriétés')
    await patienter()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Fiches reprises' })
    await waitFor(() => expect(screen.queryByText(/fiche copropriétaire non reprise/)).toBeNull())
    expect(texteDe(lignesDuTableau('Lots')[2])).toContain('Personne 3 — Copropriétaire 1/1')
    expect(kpi('Lots sans copropriétaire')).toBe('0')
  })
})
