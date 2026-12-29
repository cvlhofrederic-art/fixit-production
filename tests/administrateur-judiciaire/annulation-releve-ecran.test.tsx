import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { AnnulationReleveModal } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/AnnulationReleveModal'
import { enFileEcrituresTresorerie } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/file-ecritures'
import {
  DATE_DEBUT_CONSERVATION_CSV,
  descriptionAnnulation,
  lignesRelevesImportes,
  phrasesConfirmation,
  phrasesConfirmationImport,
  RELEVES_MONTRES,
  resultatAnnulationImport,
  textesAnnulationImport,
  textesAnnulationReleve,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { RelevesImportesListe } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/RelevesImportesListe'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { annulerReleveImporte } from '@/lib/administrateur-judiciaire/db/annulation-releve'
import { cloturerCompteBancaire, enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import type { ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Banque et recouvrement », panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A) : la liste des relevés importés gardés de la copropriété, et l'annulation d'un relevé importé par
 * erreur, avec sa confirmation et son motif. Base de démonstration (Le Clos des Vignes, C2 ; jour figé au 04/06/2026),
 * fichiers fictifs.
 */

const dossier = join(__dirname, 'fixtures', 'releves')
const CFONB = readFileSync(join(dossier, 'releve-nominal.cfonb120.txt'), 'latin1').replaceAll('\r\n', '\n')
const CAMT = readFileSync(join(dossier, 'releve-nominal.camt053.xml'), 'utf8')
/** Relevés 1 et 3 du fichier CFONB : ceux du seul compte 12345 00010 00012345678 (4 mouvements, puis 1). */
const CFONB_UN_COMPTE = CFONB.split('\n')
  .filter((ligne) => !ligne.includes('00087654321'))
  .join('\n')
const CAMT_UN_RELEVE = CAMT.slice(0, CAMT.lastIndexOf('<Stmt>')) + CAMT.slice(CAMT.lastIndexOf('</Stmt>') + '</Stmt>'.length)
/** Le même relevé daté avant le jour de la démonstration : du 30/04/2026 au 05/05/2026 (solde de clôture : 472,94 €). */
const CAMT_MAI = CAMT_UN_RELEVE.replaceAll('2026-10-', '2026-05-').replaceAll('2026-09-30', '2026-04-30')
const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'
const AUJOURDHUI_FR = AUJOURDHUI_ISO.split('-').reverse().join('/')
/** Jour depuis lequel un CSV importé est gardé, en JJ/MM/AAAA (lu dans la constante de l'écran, jamais recopié). */
const DEBUT_CONSERVATION_CSV_FR = DATE_DEBUT_CONSERVATION_CSV.split('-').reverse().join('/')

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let banqueId: string
let pushCourant: ReturnType<typeof vi.fn<ToastApi['push']>>
let fermerToast: ReturnType<typeof vi.fn<ToastApi['dismiss']>>
/** Arrête l'imitation de Chrome, si un test l'a demandée. */
let arreterImitation: () => void = () => undefined

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  banqueId = (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
})

afterEach(() => {
  arreterImitation()
  arreterImitation = () => undefined
  cleanup()
})

/**
 * Chrome retire le focus d'un bouton qui devient inactif (il passe à BODY) ; jsdom le lui laisse. Sans cette imitation, un
 * bouton désactivé au clic paraîtrait garder le focus.
 */
function focusCommeChrome(): void {
  const observateur = new MutationObserver(() => {
    const actif = document.activeElement
    if (!(actif instanceof HTMLButtonElement) || !actif.disabled) return
    const relais = document.createElement('input')
    document.body.append(relais)
    relais.focus()
    relais.remove()
  })
  observateur.observe(document.body, { attributes: true, attributeFilter: ['disabled'], subtree: true })
  arreterImitation = () => observateur.disconnect()
}

async function rendre() {
  pushCourant = vi.fn<ToastApi['push']>(() => pushCourant.mock.calls.length)
  fermerToast = vi.fn<ToastApi['dismiss']>()
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: pushCourant, dismiss: fermerToast }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

/** Importe un relevé structuré hors de l'écran, en entier, sans imputation. */
async function importerHorsEcran(texte: string, compteId = banqueId) {
  const releves = lireReleve(texte).releves.map((releve) => ({ releve, repris: releve.mouvements }))
  return importerReleveSurCompte(
    'C2',
    compteId,
    releves.flatMap((releve) => releve.repris),
    releves,
  )
}

const panneauImport = () => screen.getByRole('heading', { level: 3, name: 'Importer un relevé' }).closest('.panel') as HTMLElement
const dansImport = () => within(panneauImport())
const tableau = () => dansImport().getByRole('table', { name: 'Relevés importés' })
const lignes = () => within(tableau()).getAllByRole('row').slice(1)
const cellules = (ligne: HTMLElement) => within(ligne).getAllByRole('cell')
// Sans le joint insécable posé entre « … » et la fin de l'IBAN.
const textes = (ligne: HTMLElement) => cellules(ligne).map((cellule) => (cellule.textContent ?? '').replaceAll('⁠', ''))
const boutonsImport = () => dansImport().queryAllByRole('button', { name: /^Annuler tout l’import / }) as HTMLButtonElement[]
const boutonsAnnuler = () => dansImport().queryAllByRole('button', { name: /^Annuler le relevé du / }) as HTMLButtonElement[]
const fenetre = () => screen.getByRole('dialog', { name: 'Annuler le relevé' })
const fenetreImport = () => screen.getByRole('dialog', { name: 'Annuler tout l’import' })
const titreLignes = () => screen.getByRole('heading', { level: 3, name: /^Lignes de relevé/ }).textContent
const dernierToast = () => pushCourant.mock.calls.at(-1)?.[0]

/** Clic, puis attente d'un message : l'écriture ou le constat qui suit est fini. */
async function cliquer(element: HTMLElement, attendreMessage = false) {
  const avant = pushCourant.mock.calls.length
  await act(async () => {
    fireEvent.click(element)
  })
  if (attendreMessage) await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant), { timeout: 5000 })
  await patienter()
}

/** « Annuler ce relevé » du relevé de ce rang : le constat est lu dans la base, puis la confirmation s'ouvre. */
async function ouvrirConfirmation(rang = 0) {
  await cliquer(boutonsAnnuler()[rang])
  await screen.findByRole('dialog', { name: 'Annuler le relevé' }, { timeout: 5000 })
}

/** Bouton « Annuler le relevé » de la confirmation : attend le message de réussite ou de refus. */
const confirmer = () => cliquer(within(fenetre()).getByRole('button', { name: 'Annuler le relevé' }), true)

/** « Annuler tout l'import » : le constat est lu dans la base, puis la confirmation s'ouvre. */
async function ouvrirConfirmationImport() {
  await cliquer(boutonsImport()[0])
  await screen.findByRole('dialog', { name: 'Annuler tout l’import' }, { timeout: 5000 })
}

/** Bouton « Annuler tout l'import » de la confirmation : attend le message de réussite ou de refus. */
const confirmerImport = () => cliquer(within(fenetreImport()).getByRole('button', { name: 'Annuler tout l’import' }), true)

describe('liste des relevés importés, dans le panneau « Importer un relevé »', () => {
  it('sans relevé gardé : la section n’est pas affichée', async () => {
    await rendre()
    expect(dansImport().queryByRole('table', { name: 'Relevés importés' })).toBeNull()
    expect(dansImport().queryByText(/^Relevés importés/)).toBeNull()
  })

  it('un relevé par ligne, dans l’ordre du fichier pour un même import : compte, période, format, lignes, soldes, jour de l’import, bouton', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    expect(dansImport().getByRole('heading', { level: 4, name: 'Relevés importés (2)' })).toBeInTheDocument()
    expect(
      dansImport().getByText(
        'Relevés CFONB 120, camt.053 et CSV gardés pour cette copropriété, du dernier importé au premier. ' +
          `Un CSV importé avant le ${DEBUT_CONSERVATION_CSV_FR} n’a pas été gardé : il n’apparaît pas ici.`,
      ),
    ).toBeInTheDocument()
    expect(tableau()).toHaveClass('tbl', 'vfx-fiches')
    expect(within(tableau()).getAllByRole('columnheader').map((entete) => entete.textContent)).toEqual([
      'Compte',
      'Période',
      'Format',
      'Lignes',
      'Ancien solde',
      'Nouveau solde',
      'Importé le',
      'État',
    ])
    expect(lignes()).toHaveLength(2)
    expect(textes(lignes()[0]).slice(0, 7)).toEqual([
      'Compte principal · …7849',
      'du 30/09/2026 au 05/10/2026',
      'CFONB 120',
      '4',
      '1\u00a0250,00\u00a0€',
      '472,94\u00a0€',
      AUJOURDHUI_FR,
    ])
    expect(textes(lignes()[1]).slice(1, 4)).toEqual(['du 05/10/2026 au 06/10/2026', 'CFONB 120', '1'])
    // Sur téléphone, chaque valeur porte son étiquette (fiches : classe vfx-fiches).
    expect(cellules(lignes()[0]).map((cellule) => cellule.dataset.label)).toEqual([
      'Compte',
      'Période',
      'Format',
      'Lignes',
      'Ancien solde',
      'Nouveau solde',
      'Importé le',
      'État',
    ])
    expect(boutonsAnnuler().map((bouton) => bouton.getAttribute('aria-label'))).toEqual([
      'Annuler le relevé du 30/09/2026 au 05/10/2026, Compte principal · …7849',
      'Annuler le relevé du 05/10/2026 au 06/10/2026, Compte principal · …7849',
    ])
    expect(boutonsAnnuler()[0]).toHaveTextContent('Annuler ce relevé')
  })

  it('fiche clôturée : dite ; relevé déjà annulé : « Annulé le … » et son motif, sans bouton', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, { motif: 'mauvaise_copropriete', precision: 'Fichier du syndicat voisin' })
    await cloturerCompteBancaire(banqueId)
    await rendre()
    const [ligne] = lignes()
    expect(textes(ligne)[0]).toBe('Compte principal · …7849 · clôturé')
    expect(textes(ligne)[2]).toBe('camt.053 (ISO 20022)')
    expect(textes(ligne)[7]).toBe(`Annulé le ${AUJOURDHUI_FR}Importé dans la mauvaise copropriété · Fichier du syndicat voisin`)
    expect(boutonsAnnuler()).toEqual([])
  })
})

describe('lignes de la liste (fonctions pures)', () => {
  const releve = (id: string, champs: Partial<ReleveImporte & { createdAt: string }> = {}): ReleveImporte & { createdAt: string } => ({
    id,
    coproprieteId: 'C2',
    banqueId: 'B1',
    format: 'cfonb120',
    rang: 1,
    decimales: 2,
    nombreMouvements: 12,
    nombreMouvementsRepris: 12,
    dateImport: '2026-11-20',
    createdAt: '2026-11-20T10:00:00.000Z',
    compte: { iban: 'FR7612345000100001234567849', rib: null, autreIdentifiant: null, titulaire: null },
    devise: 'EUR',
    identifiant: null,
    numeroSequence: null,
    dateOuverture: '2026-10-01',
    dateCloture: '2026-10-31',
    soldeOuvertureMineur: 100_000,
    soldeClotureMineur: -2_550,
    totalCreditsMineur: 0,
    totalDebitsMineur: 0,
    ...champs,
  })

  it('tri : dernier import d’abord, puis les relevés d’un même import dans l’ordre du fichier', () => {
    const lus = [
      releve('ancien', { dateImport: '2026-11-18', createdAt: '2026-11-18T09:00:00.000Z' }),
      // Un même import : chaque relevé a son propre instant d'enregistrement, le rang 1 est écrit en premier.
      releve('matin-1', { importId: 'I1', rang: 1, createdAt: '2026-11-20T08:00:00.001Z' }),
      releve('matin-2', { importId: 'I1', rang: 2, createdAt: '2026-11-20T08:00:00.002Z' }),
      releve('soir-1', { importId: 'I2', rang: 1, createdAt: '2026-11-20T18:00:00.001Z' }),
      releve('soir-2', { importId: 'I2', rang: 2, createdAt: '2026-11-20T18:00:00.002Z' }),
    ]
    expect(lignesRelevesImportes(lus, []).map((ligne) => ligne.id)).toEqual(['soir-1', 'soir-2', 'matin-1', 'matin-2', 'ancien'])
  })

  it('libellés : relevé repris en partie, sans ligne, solde négatif, fiche inconnue', () => {
    const [partiel, vide] = lignesRelevesImportes(
      [releve('p', { importId: 'I1', nombreMouvements: 12, nombreMouvementsRepris: 10 }), releve('v', { importId: 'I1', nombreMouvements: 0, nombreMouvementsRepris: 0, rang: 2 })],
      [],
    )
    expect([partiel.lignes, vide.lignes]).toEqual(['10 sur 12', 'aucune'])
    expect(partiel.compte).toBe('Compte inconnu')
    expect([partiel.ancienSolde, partiel.nouveauSolde]).toEqual(['1\u00a0000,00\u00a0€', '-25,50\u00a0€'])
    expect(RELEVES_MONTRES).toBe(10)
  })

  // Décision du 02/12/2026 (point 913 · 4, choix A).
  it('« Annuler tout l’import » : une fois par fichier, sur son premier relevé en place, s’il en reste au moins deux', () => {
    const annulation = { le: '2026-11-21', motif: 'autre' as const, precision: 'Essai', lignes: 12, aVentiler: 0 }
    const proposes = (lus: Parameters<typeof lignesRelevesImportes>[0]) =>
      lignesRelevesImportes(lus, [])
        .filter((ligne) => ligne.importEntier !== null)
        .map((ligne) => [ligne.id, ligne.importEntier?.importId, ligne.importEntier?.nomBouton])
    const trois = [1, 2, 3].map((rang) => releve(`t${rang}`, { importId: 'I1', rang }))
    expect(proposes(trois)).toEqual([['t1', 'I1', 'Annuler tout l’import du 20/11/2026, 3 relevés du 01/10/2026 au 31/10/2026, Compte inconnu']])
    // Le premier est déjà annulé : le bouton passe au suivant, et ne compte que les relevés en place.
    expect(proposes([{ ...trois[0], annulation }, trois[1], trois[2]])).toEqual([
      ['t2', 'I1', 'Annuler tout l’import du 20/11/2026, 2 relevés du 01/10/2026 au 31/10/2026, Compte inconnu'],
    ])
    expect(proposes([{ ...trois[0], annulation }, { ...trois[1], annulation }, trois[2]])).toEqual([])
    // Un seul relevé par fichier, ou relevés gardés avant l'identifiant d'import : jamais proposé.
    expect(proposes([releve('a', { importId: 'I1' }), releve('b', { importId: 'I2' })])).toEqual([])
    expect(proposes([releve('a'), releve('b')])).toEqual([])
    // Deux fichiers : un bouton chacun.
    expect(proposes([...trois, ...[1, 2].map((rang) => releve(`u${rang}`, { importId: 'I2', rang }))]).map(([id]) => id).sort()).toEqual(['t1', 'u1'])
  })

  // Retour de la relecture du 02/12/2026 : même jour, même compte, même nombre de relevés.
  it('deux imports du même jour sur le même compte : deux noms de bouton et deux annonces, par la période des relevés en place', () => {
    const jours = (importId: string, debuts: readonly string[]) =>
      debuts.map((debut, rang) => releve(`${importId}-${rang}`, { importId, rang: rang + 1, dateOuverture: debut, dateCloture: debut }))
    const mars = jours('I1', ['2026-03-03', '2026-03-01', '2026-03-02']),
      avril = jours('I2', ['2026-04-01', '2026-04-02'])
    // Le relevé du 03/03 est déjà annulé : la période est celle des relevés en place.
    mars[0] = { ...mars[0], annulation: { le: '2026-11-21', motif: 'autre', precision: 'Essai', lignes: 12, aVentiler: 0 } }
    const noms = lignesRelevesImportes([...mars, ...avril], []).flatMap((ligne) => (ligne.importEntier ? [ligne.importEntier.nomBouton] : []))
    expect([...noms].sort()).toEqual([
      'Annuler tout l’import du 20/11/2026, 2 relevés du 01/03/2026 au 02/03/2026, Compte inconnu',
      'Annuler tout l’import du 20/11/2026, 2 relevés du 01/04/2026 au 02/04/2026, Compte inconnu',
    ])
    const annonce = (releves: readonly ReturnType<typeof releve>[]) =>
      resultatAnnulationImport(
        {
          lignes: 4,
          lignesDansLeSolde: 4,
          aVentiler: 0,
          refus: null,
          arreteEnCours: null,
          lignesArreteEnCours: 0,
          repriseEnPartie: false,
          dejaAnnules: 0,
          releves: releves.map((unReleve) => ({
            releve: unReleve,
            constat: { lignes: 2, lignesDansLeSolde: 2, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false },
          })),
        },
        [],
        { releves: releves.length, lignes: 4 },
      ).annonce
    expect(annonce(mars.slice(1))).toBe('Import du 20/11/2026 annulé\u00A0: 2 relevés du 01/03/2026 au 02/03/2026.')
    expect(annonce(avril)).toBe('Import du 20/11/2026 annulé\u00A0: 2 relevés du 01/04/2026 au 02/04/2026.')
  })

  // Retour de la relecture du 02/12/2026 : « 5 lignes (repris en partie) » ne disait pas combien de relevés.
  it('résumé de tout un import : le nombre de relevés repris en partie est dit', () => {
    const entier = { nombreMouvements: 3, nombreMouvementsRepris: 3 },
      partiel = { nombreMouvements: 5, nombreMouvementsRepris: 3 }
    const resume = (champs: readonly Partial<ReleveImporte>[]) => {
      const constat = { lignes: 3, lignesDansLeSolde: 3, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false },
        releves = champs.map((champ, rang) => ({ releve: releve(`p${rang}`, { rang: rang + 1, ...champ }), constat }))
      return textesAnnulationImport({ ...constat, lignes: 3 * champs.length, lignesDansLeSolde: 3 * champs.length, dejaAnnules: 0, releves }, []).resume
    }
    expect(resume([entier, entier])).toBe('CFONB 120 · 2 relevés, du 01/10/2026 au 31/10/2026 · 6 lignes')
    expect(resume([entier, partiel])).toBe('CFONB 120 · 2 relevés, du 01/10/2026 au 31/10/2026 · 6 lignes · dont 1 relevé repris en partie')
    expect(resume([partiel, entier, partiel])).toBe('CFONB 120 · 3 relevés, du 01/10/2026 au 31/10/2026 · 9 lignes · dont 2 relevés repris en partie')
  })

  // Décision du 03/12/2026 (point 913 · b5, choix A) : le même joint que la liste (textePourEcran).
  it('nom court d’un compte : « … » et les quatre chiffres sont joints dans la fenêtre et dans les messages de réussite', () => {
    const fiche = { id: 'B1', libelle: 'Compte principal', iban: 'FR7612345000100001234567849', actif: true } as Parameters<typeof lignesRelevesImportes>[1][number],
      JOINT = 'Compte principal · …\u20607849'
    const constat = { lignes: 4, lignesDansLeSolde: 4, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false },
      deux = ['a', 'b'].map((id) => ({ releve: releve(id), constat })),
      duFichier = { ...constat, releves: deux, dejaAnnules: 0 }
    const [uneLigne] = lignesRelevesImportes([releve('a')], [fiche])
    expect(descriptionAnnulation(uneLigne, 4)).toContain(JOINT)
    expect(resultatAnnulationImport(duFichier, [fiche], { releves: 2, lignes: 4 }).desc).toContain(JOINT)
    for (const textesFenetre of [textesAnnulationReleve(uneLigne, constat), textesAnnulationImport(duFichier, [fiche])]) {
      render(<AnnulationReleveModal textes={textesFenetre} onClose={() => undefined} onConfirmer={async () => false} />)
      expect(screen.getByRole('dialog').textContent).toContain(`${textesFenetre.objet} · ${JOINT}`)
      cleanup()
    }
    // Fiche non lue : rien à joindre.
    expect(descriptionAnnulation({ ...uneLigne, compte: 'Compte inconnu' }, 4)).not.toContain('\u2060')
  })

  // Retour de la relecture du 02/12/2026 : les lignes du jour du solde d'ouverture ou d'avant n'entrent pas dans le solde du compte.
  it('lignes déjà comprises dans le solde d’ouverture : la confirmation ne dit pas que le solde change', () => {
    const constat = { lignes: 4, lignesDansLeSolde: 4, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false },
      deux = ['a', 'b'].map((id) => ({ releve: releve(id), constat }))
    const unReleve = (lignesDansLeSolde: number, lignes = 4) => phrasesConfirmation({ ...constat, lignes, lignesDansLeSolde })[0].split(' Le relevé reste')[0]
    expect(unReleve(4)).toBe(
      'Les 4 lignes de ce relevé sont annulées par des écritures contraires. Elles ne comptent plus dans le solde du compte et ne sont plus affichées.',
    )
    expect(unReleve(3)).toBe(
      'Les 4 lignes de ce relevé sont annulées par des écritures contraires. Elles ne sont plus affichées\u00A0; 3 d’entre elles ne comptent plus dans le solde du compte. ' +
        'L’autre n’y comptait pas\u00A0: elle est tenue pour déjà comprise dans le solde d’ouverture.',
    )
    expect(unReleve(1)).toBe(
      'Les 4 lignes de ce relevé sont annulées par des écritures contraires. Elles ne sont plus affichées\u00A0; 1 d’entre elles ne compte plus dans le solde du compte. ' +
        'Les 3 autres n’y comptaient pas\u00A0: elles sont tenues pour déjà comprises dans le solde d’ouverture.',
    )
    expect(unReleve(0)).toBe(
      'Les 4 lignes de ce relevé sont annulées par des écritures contraires. Elles ne sont plus affichées. ' +
        'Elles ne comptaient pas dans le solde du compte\u00A0: elles sont tenues pour déjà comprises dans le solde d’ouverture.',
    )
    // Deux lignes, une de chaque sorte : les deux accords au singulier.
    expect(unReleve(1, 2)).toBe(
      'Les 2 lignes de ce relevé sont annulées par des écritures contraires. Elles ne sont plus affichées\u00A0; 1 d’entre elles ne compte plus dans le solde du compte. ' +
        'L’autre n’y comptait pas\u00A0: elle est tenue pour déjà comprise dans le solde d’ouverture.',
    )
    expect(unReleve(1, 1)).toBe('La ligne de ce relevé est annulée par des écritures contraires. Elle ne compte plus dans le solde du compte et n’est plus affichée.')
    expect(unReleve(0, 1)).toBe(
      'La ligne de ce relevé est annulée par des écritures contraires. Elle n’est plus affichée. ' +
        'Elle ne comptait pas dans le solde du compte\u00A0: elle est tenue pour déjà comprise dans le solde d’ouverture.',
    )
    const toutLImport = (lignesDansLeSolde: number, lignes = 8) =>
      phrasesConfirmationImport({ ...constat, lignes, lignesDansLeSolde, releves: deux, dejaAnnules: 0 })[0].split(' Les relevés restent')[0]
    const debut = 'Les 2 relevés de cet import sont annulés en une fois. Leurs 8 lignes sont annulées par des écritures contraires.'
    expect(toutLImport(8)).toBe(`${debut} Elles ne comptent plus dans le solde du compte et ne sont plus affichées.`)
    expect(toutLImport(5)).toBe(
      `${debut} Elles ne sont plus affichées\u00A0; 5 d’entre elles ne comptent plus dans le solde du compte. ` +
        'Les 3 autres n’y comptaient pas\u00A0: elles sont tenues pour déjà comprises dans le solde d’ouverture.',
    )
    expect(toutLImport(0)).toBe(
      `${debut} Elles ne sont plus affichées. ` +
        'Elles ne comptaient pas dans le solde du compte\u00A0: elles sont tenues pour déjà comprises dans le solde d’ouverture.',
    )
    expect(toutLImport(0, 1)).toBe(
      'Les 2 relevés de cet import sont annulés en une fois. Leur seule ligne est annulée par des écritures contraires. Elle n’est plus affichée. ' +
        'Elle ne comptait pas dans le solde du compte\u00A0: elle est tenue pour déjà comprise dans le solde d’ouverture.',
    )
    // L’exemple de la page de validation (décision du 03/12/2026, point 913 · b3, choix B) : 7 lignes, dont 3 dans le solde.
    expect(toutLImport(3, 7)).toContain(
      'Elles ne sont plus affichées\u00A0; 3 d’entre elles ne comptent plus dans le solde du compte. ' +
        'Les 4 autres n’y comptaient pas\u00A0: elles sont tenues pour déjà comprises dans le solde d’ouverture.',
    )
    // Toutes comptent, ou aucune ligne : rien de plus.
    for (const texte of [unReleve(4), unReleve(1, 1), toutLImport(8), unReleve(0, 0), toutLImport(0, 0)]) expect(texte).not.toContain('solde d’ouverture')
    // Arrêté en cours : « sera recalculé » seulement si une ligne sort de son solde compta.
    const arreteEnCours = '2026-11-30',
      sansRecalcul = 'Un arrêté est en cours sur ce compte, au 30/11/2026. Vérifier son solde banque.',
      avecRecalcul = 'Un arrêté est en cours sur ce compte, au 30/11/2026\u00A0: son solde compta sera recalculé. Vérifier son solde banque.'
    expect(phrasesConfirmation({ ...constat, arreteEnCours })[1]).toBe(sansRecalcul)
    expect(phrasesConfirmation({ ...constat, arreteEnCours, lignesArreteEnCours: 1 })[1]).toBe(avecRecalcul)
    expect(phrasesConfirmationImport({ ...constat, arreteEnCours, releves: deux, dejaAnnules: 0 })[1]).toBe(sansRecalcul)
    expect(phrasesConfirmationImport({ ...constat, arreteEnCours, lignesArreteEnCours: 2, releves: deux, dejaAnnules: 0 })[1]).toBe(avecRecalcul)
  })

  it('phrases de la confirmation de tout un import', () => {
    const parReleve = { lignes: 6, lignesDansLeSolde: 6, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false },
      deux = ['a', 'b'].map((id) => ({ releve: releve(id), constat: parReleve })),
      constat = { ...parReleve, lignes: 12, lignesDansLeSolde: 12, releves: deux, dejaAnnules: 0 }
    expect(phrasesConfirmationImport(constat)).toEqual([
      'Les 2 relevés de cet import sont annulés en une fois. Leurs 12 lignes sont annulées par des écritures contraires. ' +
        'Elles ne comptent plus dans le solde du compte et ne sont plus affichées. Les relevés restent dans la liste, marqués «\u00A0Annulé\u00A0». ' +
        'Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.',
    ])
    expect(phrasesConfirmationImport({ ...constat, lignes: 1, lignesDansLeSolde: 1, lignesArreteEnCours: 1, arreteEnCours: '2026-11-30', repriseEnPartie: true, dejaAnnules: 1 })).toEqual([
      'Les 2 relevés de cet import sont annulés en une fois. Leur seule ligne est annulée par des écritures contraires. ' +
        'Elle ne compte plus dans le solde du compte et n’est plus affichée. Les relevés restent dans la liste, marqués «\u00A0Annulé\u00A0». ' +
        'Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.',
      '1 relevé de cet import est déjà annulé\u00A0: il ne change pas.',
      'Un arrêté est en cours sur ce compte, au 30/11/2026\u00A0: son solde compta sera recalculé. Vérifier son solde banque.',
      'Un autre relevé de ce compte a été repris en partie\u00A0: ses mouvements déjà venus de cet import ne seront pas rétablis. ' +
        'Pour les retrouver\u00A0: annuler aussi cet autre relevé, puis importer de nouveau les deux fichiers.',
    ])
    const vides = phrasesConfirmationImport({ ...constat, lignes: 0, lignesDansLeSolde: 0, arreteEnCours: '2026-11-30', dejaAnnules: 2 })
    expect(vides[0]).toMatch(/^Les 2 relevés de cet import n’ont aucune ligne\. Leurs soldes de clôture ne seront plus proposés dans «\u00A0Nouvel arrêté\u00A0»\. Les relevés restent/)
    expect(vides.slice(1)).toEqual([
      '2 relevés de cet import sont déjà annulés\u00A0: ils ne changent pas.',
      'Un arrêté est en cours sur ce compte, au 30/11/2026. Vérifier son solde banque.',
    ])
  })

  it('plus de dix relevés : dix montrés, puis tous sur demande ; boutons inactifs pendant un import', () => {
    const douze = Array.from({ length: 12 }, (_, rang) => releve(`r${String(rang).padStart(2, '0')}`, { importId: 'I1', rang: rang + 1 }))
    const annuler = vi.fn(),
      annulerImport = vi.fn()
    const { rerender } = render(
      <RelevesImportesListe lignes={lignesRelevesImportes(douze, [])} occupe={false} enPause={false} onAnnuler={annuler} onAnnulerImport={annulerImport} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Annuler tout l’import du 20/11/2026, 12 relevés du 01/10/2026 au 31/10/2026, Compte inconnu' }))
    expect(annulerImport.mock.calls[0]).toEqual(['I1'])
    expect(screen.getByRole('heading', { level: 4, name: 'Relevés importés (12)' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(1 + 10)
    fireEvent.click(screen.getAllByRole('button', { name: /^Annuler le relevé du / })[1])
    expect(annuler.mock.calls[0][0]).toMatchObject({ id: 'r01' })
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 12 relevés' }))
    expect(screen.getAllByRole('row')).toHaveLength(1 + 12)
    expect(screen.queryByRole('button', { name: /^Voir les/ })).toBeNull()
    rerender(<RelevesImportesListe lignes={lignesRelevesImportes(douze, [])} occupe enPause={false} onAnnuler={annuler} onAnnulerImport={annulerImport} />)
    expect(screen.getByRole('button', { name: /^Annuler tout l’import / })).toBeDisabled()
    for (const bouton of screen.getAllByRole('button', { name: /^Annuler le relevé du / })) expect(bouton).toBeDisabled()
  })

  it('phrases de la confirmation selon le cas', () => {
    const constat = { lignes: 12, lignesDansLeSolde: 12, aVentiler: 3, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false }
    expect(phrasesConfirmation(constat)).toEqual([
      'Les 12 lignes de ce relevé sont annulées par des écritures contraires. Elles ne comptent plus dans le solde du compte et ne sont plus affichées. ' +
        'Le relevé reste dans la liste, marqué « Annulé ». Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.',
    ])
    expect(phrasesConfirmation({ ...constat, lignes: 0, lignesDansLeSolde: 0, aVentiler: 0, arreteEnCours: '2026-11-30', repriseEnPartie: true })).toEqual([
      'Ce relevé n’a aucune ligne. Son solde de clôture ne sera plus proposé dans « Nouvel arrêté ». Le relevé reste dans la liste, marqué « Annulé ». ' +
        'Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.',
      'Un arrêté est en cours sur ce compte, au 30/11/2026. Vérifier son solde banque.',
      'Un autre relevé de ce compte a été repris en partie : ses mouvements déjà venus de ce relevé-ci ne seront pas rétablis. ' +
        'Pour les retrouver : annuler aussi cet autre relevé, puis importer de nouveau les deux fichiers.',
    ])
    expect(phrasesConfirmation({ ...constat, lignes: 1, lignesDansLeSolde: 1, arreteEnCours: '2026-11-30', lignesArreteEnCours: 1 })[1]).toBe(
      'Un arrêté est en cours sur ce compte, au 30/11/2026 : son solde compta sera recalculé. Vérifier son solde banque.',
    )
  })
})

describe('« Annuler ce relevé » : confirmation, motif, résultat', () => {
  it('fenêtre de confirmation ; « Retour » n’écrit rien ; le motif est obligatoire', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    const nombre = await ajDb.ecritures.count()
    await ouvrirConfirmation()
    const dialogue = within(fenetre())
    expect(fenetre().textContent).toContain('Relevé du 30/09/2026 au 05/10/2026 · Compte principal · …\u20607849')
    expect(fenetre().textContent).toContain(`CFONB 120 · 4 lignes · importé le ${AUJOURDHUI_FR}`)
    expect(fenetre().textContent).toContain('Les 4 lignes de ce relevé sont annulées par des écritures contraires.')
    const confirmer = dialogue.getByRole('button', { name: 'Annuler le relevé' }) as HTMLButtonElement
    expect(confirmer).toBeDisabled()
    expect(within(dialogue.getByLabelText(/^Motif/)).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Choisir le motif…',
      'Importé sur la mauvaise fiche de compte',
      'Importé dans la mauvaise copropriété',
      'Autre erreur',
    ])
    // « Autre erreur » : la précision devient obligatoire.
    fireEvent.change(dialogue.getByLabelText(/^Motif/), { target: { value: 'autre' } })
    expect(confirmer).toBeDisabled()
    fireEvent.change(dialogue.getByLabelText(/^Précision/), { target: { value: 'Relevé de test' } })
    expect(confirmer).toBeEnabled()
    await cliquer(dialogue.getByRole('button', { name: 'Retour' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await ajDb.ecritures.count()).toBe(nombre)
    expect((await listerRelevesImportes('C2')).every((releve) => releve.annulation == null)).toBe(true)
  })

  it('confirmation : relevé marqué « Annulé », lignes retirées de « Lignes de relevé » et des indicateurs, message, annonce', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    expect(titreLignes()).toBe('Lignes de relevé (5)')
    await ouvrirConfirmation()
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await confirmer()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(dernierToast()).toEqual({
      kind: 'success',
      title: 'Relevé annulé',
      desc: 'Relevé du 30/09/2026 au 05/10/2026 : 4 lignes annulées sur «\u00A0Compte principal · …\u20607849\u00A0». Il reste dans la liste, marqué « Annulé ».',
    })
    await waitFor(() => expect(textes(lignes()[0])[7]).toBe(`Annulé le ${AUJOURDHUI_FR}Importé sur la mauvaise fiche de compte`))
    expect(boutonsAnnuler()).toHaveLength(1)
    expect(titreLignes()).toBe('Lignes de relevé (1)')
    expect(screen.getByText('Lignes de relevé enregistrées').closest('.kpi')?.textContent).toContain('1')
    expect(Array.from(panneauImport().querySelectorAll('.sr-only[aria-live="polite"]')).map((zone) => zone.textContent)).toContain('Relevé du 30/09/2026 au 05/10/2026 annulé.')
    // En base : écritures contraires, rien de supprimé.
    const enBase = await ajDb.ecritures.toArray()
    expect(enBase.filter((ecriture) => ecriture.annulation)).toHaveLength(6)
    expect(enBase.filter((ecriture) => ecriture.compte === `512-${banqueId}` && !ecriture.annulation)).toHaveLength(5)
  })

  it('analyse en cours abandonnée après une annulation ; le même fichier s’analyse alors comme nouveau', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    await rendre()
    fireEvent.change(dansImport().getByLabelText('Relevé bancaire'), { target: { value: CAMT_UN_RELEVE } })
    fireEvent.click(dansImport().getByRole('button', { name: /Analyser/ }))
    expect(dansImport().getByRole('table', { name: 'Relevés lus' })).toBeInTheDocument()
    expect(panneauImport().textContent).toContain('déjà importé sur ce compte')
    await ouvrirConfirmation()
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await confirmer()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(dansImport().queryByRole('table', { name: 'Relevés lus' })).toBeNull()
    await patienter()
    fireEvent.click(dansImport().getByRole('button', { name: /Analyser/ }))
    expect(panneauImport().textContent).not.toContain('déjà importé sur ce compte')
    expect(dansImport().getByRole('button', { name: 'Importer 4 lignes' })).toBeEnabled()
  })

  // Retour de la relecture du 01/12/2026 : seule la fonction du domaine (dernierReleveAu) était testée.
  it('« Nouvel arrêté » après une annulation, sans recharger : ni le solde de clôture du relevé annulé, ni ses lignes dans le solde compta', async () => {
    const rapprochement = () => screen.getByRole('heading', { level: 3, name: /^Rapprochement/ }).closest('.panel') as HTMLElement
    const nouvelArrete = () => within(screen.getByRole('dialog', { name: /^Nouvel arrêté/ }))
    const champSolde = () => nouvelArrete().getByLabelText('Solde banque') as HTMLInputElement
    const aide = () => champSolde().closest('.field')?.querySelector('.field-hint')?.textContent ?? ''
    const soldeCompta = () => nouvelArrete().getByText(/^Solde compta du sous-compte 512 au /).querySelector('b')?.textContent ?? ''
    const ouvrir = () => cliquer(within(rapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
    await importerHorsEcran(CAMT_MAI)
    await rendre()

    // Avant : le solde de clôture du relevé gardé est proposé, ses lignes sont dans le solde compta.
    await ouvrir()
    expect(champSolde().value).toBe('472,94')
    expect(aide()).toContain('Solde de clôture du relevé du 05/05/2026')
    const soldeAvant = soldeCompta()
    expect(soldeAvant).not.toBe('')
    await cliquer(nouvelArrete().getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    await ouvrirConfirmation()
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await confirmer()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Après : rien n'est proposé, et le solde compta ne compte plus les lignes annulées.
    await ouvrir()
    expect(champSolde().value).toBe('')
    expect(aide()).toBe('Solde du relevé de la banque à cette date ; négatif : découvert.')
    expect(soldeCompta()).not.toBe(soldeAvant)
    expect(soldeCompta().replaceAll(/\s/g, ' ')).toBe('0,00 €')
  })

  // Solde d'ouverture (PR 848) et relevé annulé : 01/05 et 02/05 sont « déjà comprises » dans le solde d'ouverture du 02/05.
  it('compte avec un solde d’ouverture : après l’annulation, son solde est le solde d’ouverture, sans ligne « déjà comprise » signalée', async () => {
    await enregistrerCompteBancaire(
      'C2',
      {
        nature: 'courant',
        libelle: 'Compte principal',
        intitule: null,
        iban: IBAN_FIXTURE,
        bic: null,
        etablissement: null,
        soldeOuverture: { montant: '365,44', au: '2026-05-02' },
      },
      { id: banqueId },
    )
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    const tableauComptes = () => screen.getByRole('table', { name: 'Comptes bancaires du mandat' })
    const solde = () => tableauComptes().querySelector('td[data-label="Solde"] .mono')?.textContent?.replaceAll(/\s/g, ' ')
    const dejaComprises = () => screen.queryByText(/lignes? de relevé datées? au plus tard du 02\/05\/2026, date du solde d’ouverture\./)
    expect(solde()).toBe('472,94 €')
    expect(dejaComprises()?.textContent).toContain('2 lignes de relevé datées')

    await ouvrirConfirmation()
    expect(fenetre().textContent).toContain(
      'Les 4 lignes de ce relevé sont annulées par des écritures contraires. Elles ne sont plus affichées\u00A0; 2 d’entre elles ne comptent plus dans le solde du compte. ' +
        'Les 2 autres n’y comptaient pas\u00A0: elles sont tenues pour déjà comprises dans le solde d’ouverture.',
    )
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await confirmer()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(solde()).toBe('365,44 €')
    expect(dejaComprises()).toBeNull()
  })

  it('refus au clic (encaissement imputé) : message « Annulation refusée », la fenêtre ne s’ouvre pas', async () => {
    const [virement] = await importerHorsEcran(CAMT_UN_RELEVE)
    const etat = useDonneesStore.getState()
    const lots = new Set(etat.lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
    const personne = etat.coproprietaires.find((candidate) => lots.has(candidate.lotId)) as { id: string }
    await etat.imputerEncaissement(virement.id, personne.id, AUJOURDHUI_ISO)
    await rendre()
    await cliquer(boutonsAnnuler()[0], true)
    expect(screen.queryByRole('dialog')).toBeNull()
    // Seul endroit qui dit ce qui bloque : le message reste jusqu'à sa fermeture (×).
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Annulation refusée', duration: 0 })
    expect((dernierToast() as { desc?: string } | undefined)?.desc).toMatch(/^1 encaissement de ce relevé est imputé à un copropriétaire/)
    expect((await listerRelevesImportes('C2'))[0].annulation ?? null).toBeNull()
  })

  it('refus à l’écriture (relevé annulé entre-temps ailleurs) : message, fenêtre gardée, liste relue', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    await rendre()
    await ouvrirConfirmation()
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    // Un autre onglet annule le relevé pendant que la fenêtre est ouverte.
    await annulerReleveImporte('C2', garde.id, { motif: 'mauvaise_fiche' })
    await confirmer()
    expect(dernierToast()).toEqual({ kind: 'warn', title: 'Annulation refusée', desc: `Relevé déjà annulé le ${AUJOURDHUI_FR}.`, duration: 0 })
    expect(screen.getByRole('dialog', { name: 'Annuler le relevé' })).toBeInTheDocument()
    await waitFor(() => expect(textes(lignes()[0])[7]).toContain(`Annulé le ${AUJOURDHUI_FR}`))
  })
})

// Décision du 02/12/2026 (point 913 · 4, choix A).
describe('« Annuler tout l’import » : tous les relevés d’un fichier, en une fois', () => {
  it('bouton dans la cellule « État » du premier relevé, sous « Annuler ce relevé »', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    expect(boutonsImport()).toHaveLength(1)
    const [bouton] = boutonsImport()
    expect(bouton).toHaveTextContent('Annuler tout l’import')
    expect(bouton.getAttribute('aria-label')).toBe(`Annuler tout l’import du ${AUJOURDHUI_FR}, 2 relevés du 30/09/2026 au 06/10/2026, Compte principal · …7849`)
    expect(bouton.closest('td')?.dataset.label).toBe('État')
    expect(bouton.closest('tr')).toBe(lignes()[0])
    expect(bouton.compareDocumentPosition(boutonsAnnuler()[0]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    // Atteint au clavier : un vrai bouton, qui garde sa place dans l'ordre de tabulation.
    bouton.focus()
    expect(document.activeElement).toBe(bouton)
    expect(bouton.tabIndex).toBe(0)
  })

  it('fichier d’un seul relevé : pas de bouton', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    expect(await listerRelevesImportes('C2')).toHaveLength(1)
    await rendre()
    expect(boutonsImport()).toEqual([])
    expect(boutonsAnnuler()).toHaveLength(1)
  })

  it('fichier de deux relevés dont il ne reste qu’un en place : pas de bouton', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    const [premier] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', premier.id, { motif: 'mauvaise_fiche' })
    await rendre()
    expect(boutonsImport()).toEqual([])
    expect(boutonsAnnuler()).toHaveLength(1)
  })

  it('confirmation : relevés, lignes et compte dits ; « Retour » n’écrit rien ; un seul motif pour tous', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    const nombre = await ajDb.ecritures.count()
    await ouvrirConfirmationImport()
    const texte = fenetreImport().textContent ?? ''
    expect(texte).toContain(`Import du ${AUJOURDHUI_FR} · Compte principal · …\u20607849`)
    expect(texte).toContain('CFONB 120 · 2 relevés, du 30/09/2026 au 06/10/2026 · 5 lignes')
    expect(texte).toContain('Les 2 relevés de cet import sont annulés en une fois. Leurs 5 lignes sont annulées par des écritures contraires.')
    expect(within(fenetreImport()).getByRole('button', { name: 'Annuler tout l’import' })).toBeDisabled()
    expect(within(fenetreImport()).getByLabelText(/^Motif/)).toBeInTheDocument()
    expect(within(fenetreImport()).getByLabelText(/^Précision/)).toBeInTheDocument()
    await cliquer(within(fenetreImport()).getByRole('button', { name: 'Retour' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await ajDb.ecritures.count()).toBe(nombre)
    expect((await listerRelevesImportes('C2')).every((releve) => releve.annulation == null)).toBe(true)
  })

  it('confirmée : tous les relevés « Annulé », plus aucune ligne ni bouton, message, annonce', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    await ouvrirConfirmationImport()
    fireEvent.change(within(fenetreImport()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await confirmerImport()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(dernierToast()).toEqual({
      kind: 'success',
      title: 'Import annulé',
      desc: `Import du ${AUJOURDHUI_FR}\u00A0: 2 relevés annulés (5 lignes) sur «\u00A0Compte principal · …\u20607849\u00A0». Ils restent dans la liste, marqués «\u00A0Annulé\u00A0».`,
    })
    await waitFor(() => {
      for (const ligne of lignes()) expect(textes(ligne)[7]).toBe(`Annulé le ${AUJOURDHUI_FR}Importé sur la mauvaise fiche de compte`)
    })
    expect([boutonsAnnuler(), boutonsImport()]).toEqual([[], []])
    expect(titreLignes()).toBe('Lignes de relevé (0)')
    expect(Array.from(panneauImport().querySelectorAll('.sr-only[aria-live="polite"]')).map((zone) => zone.textContent)).toContain(
      `Import du ${AUJOURDHUI_FR} annulé\u00A0: 2 relevés du 30/09/2026 au 06/10/2026.`,
    )
  })

  it('refus au clic (un encaissement imputé) : message qui nomme le relevé, la fenêtre ne s’ouvre pas, rien n’est annulé', async () => {
    const [virement] = await importerHorsEcran(CFONB_UN_COMPTE)
    const etat = useDonneesStore.getState()
    const lots = new Set(etat.lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
    const personne = etat.coproprietaires.find((candidat) => lots.has(candidat.lotId)) as { id: string }
    await etat.imputerEncaissement(virement.id, personne.id, AUJOURDHUI_ISO)
    await rendre()
    await cliquer(boutonsImport()[0], true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Annulation refusée', duration: 0 })
    expect((dernierToast() as { desc?: string } | undefined)?.desc).toMatch(
      /^Aucun relevé de cet import n’est annulé, à cause du relevé du 30\/09\/2026 au 05\/10\/2026\. 1 encaissement de ce relevé est imputé/,
    )
    expect((await listerRelevesImportes('C2')).every((releve) => releve.annulation == null)).toBe(true)
  })

  it('refus à l’écriture (un relevé annulé entre-temps ailleurs, il n’en reste qu’un) : message, fenêtre gardée, liste relue', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    const [premier] = await listerRelevesImportes('C2')
    await rendre()
    await ouvrirConfirmationImport()
    fireEvent.change(within(fenetreImport()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await annulerReleveImporte('C2', premier.id, { motif: 'mauvaise_fiche' })
    await confirmerImport()
    expect(dernierToast()).toEqual({
      kind: 'warn',
      title: 'Annulation refusée',
      desc: 'Il ne reste qu’un relevé à annuler dans cet import\u00A0: utiliser «\u00A0Annuler ce relevé\u00A0».',
      duration: 0,
    })
    expect(fenetreImport()).toBeInTheDocument()
    await waitFor(() => expect(textes(lignes()[0])[7]).toContain(`Annulé le ${AUJOURDHUI_FR}`))
    expect(boutonsImport()).toEqual([])
  })
})

// Retours de la relecture du 02/12/2026.
describe('clavier : où va le focus', () => {
  const titre = () => dansImport().getByRole('heading', { level: 4, name: /^Relevés importés/ })
  const BOUTONS = [
    { nom: 'Annuler ce relevé', bouton: () => boutonsAnnuler()[0] },
    { nom: 'Annuler tout l’import', bouton: () => boutonsImport()[0] },
  ]
  const FERMETURES: { nom: string; fermer: (dialogue: HTMLElement) => void }[] = [
    { nom: '« Retour »', fermer: (dialogue) => fireEvent.click(within(dialogue).getByRole('button', { name: 'Retour' })) },
    { nom: 'Échap', fermer: () => fireEvent.keyDown(document, { key: 'Escape' }) },
    { nom: 'la croix', fermer: (dialogue) => fireEvent.click(within(dialogue).getByRole('button', { name: 'Fermer' })) },
  ]
  /** Clic au clavier : le bouton a le focus. Attend la confirmation. */
  async function ouvrirAuClavier(bouton: HTMLButtonElement) {
    bouton.focus()
    await cliquer(bouton)
    return screen.findByRole('dialog', {}, { timeout: 5000 })
  }

  it('l’imitation de Chrome retire bien le focus d’un bouton qui devient inactif', async () => {
    focusCommeChrome()
    const { container } = render(<button type="button">Essai</button>)
    const bouton = container.querySelector('button') as HTMLButtonElement
    bouton.focus()
    expect(document.activeElement).toBe(bouton)
    bouton.disabled = true
    await patienter()
    expect(document.activeElement).toBe(document.body)
  })

  for (const { nom, bouton } of BOUTONS)
    for (const fermeture of FERMETURES)
      it(`« ${nom} », puis ${fermeture.nom} : le focus revient sur le bouton`, async () => {
        await importerHorsEcran(CFONB_UN_COMPTE)
        await rendre()
        focusCommeChrome()
        const clique = bouton()
        const dialogue = await ouvrirAuClavier(clique)
        expect(dialogue.contains(document.activeElement)).toBe(true)
        await act(async () => fermeture.fermer(dialogue))
        await patienter()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(document.activeElement).toBe(clique)
      })

  for (const { nom, bouton } of BOUTONS) {
    it(`« ${nom} » refusé au clic : le focus reste sur le bouton`, async () => {
      const [virement] = await importerHorsEcran(CFONB_UN_COMPTE)
      const etat = useDonneesStore.getState()
      const lots = new Set(etat.lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
      const personne = etat.coproprietaires.find((candidat) => lots.has(candidat.lotId)) as { id: string }
      await etat.imputerEncaissement(virement.id, personne.id, AUJOURDHUI_ISO)
      await rendre()
      focusCommeChrome()
      const clique = bouton()
      clique.focus()
      await cliquer(clique, true)
      expect(dernierToast()).toMatchObject({ title: 'Annulation refusée' })
      expect(document.activeElement).toBe(clique)
    })

    it(`« ${nom} » réussi : le focus va au titre « Relevés importés »`, async () => {
      await importerHorsEcran(CFONB_UN_COMPTE)
      await rendre()
      focusCommeChrome()
      const dialogue = await ouvrirAuClavier(bouton())
      fireEvent.change(within(dialogue).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
      const confirmation = within(dialogue).getByRole('button', { name: /^Annuler/ })
      confirmation.focus()
      await cliquer(confirmation, true)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      await waitFor(() => expect(textes(lignes()[0])[7]).toContain('Annulé le'))
      expect(document.activeElement).toBe(titre())
      expect(titre().tabIndex).toBe(-1)
    })
  }

  it('refus à l’écriture : le focus reste dans la fenêtre ; son bouton ayant disparu de la liste, « Retour » mène au titre', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    const [garde] = await listerRelevesImportes('C2')
    await rendre()
    focusCommeChrome()
    const dialogue = await ouvrirAuClavier(boutonsAnnuler()[0])
    fireEvent.change(within(dialogue).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await annulerReleveImporte('C2', garde.id, { motif: 'mauvaise_fiche' })
    const confirmation = within(dialogue).getByRole('button', { name: 'Annuler le relevé' })
    confirmation.focus()
    await cliquer(confirmation, true)
    expect(document.activeElement).toBe(confirmation)
    await waitFor(() => expect(boutonsAnnuler()).toEqual([]))
    await cliquer(within(dialogue).getByRole('button', { name: 'Retour' }))
    expect(document.activeElement).toBe(titre())
  })

  it('pendant la confirmation, les boutons de la liste sont dits inactifs et un clic n’y fait rien', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    await rendre()
    await ouvrirAuClavier(boutonsAnnuler()[0])
    for (const bouton of [...boutonsAnnuler(), ...boutonsImport()]) {
      expect(bouton.getAttribute('aria-disabled')).toBe('true')
      expect(bouton.disabled).toBe(false)
    }
    await cliquer(boutonsImport()[0])
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(fenetre()).toBeInTheDocument()
  })

  it('double clic sur un bouton de la liste : un seul constat, une seule fenêtre, un seul message de refus', async () => {
    const [virement] = await importerHorsEcran(CAMT_UN_RELEVE)
    const etat = useDonneesStore.getState()
    const lots = new Set(etat.lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
    const personne = etat.coproprietaires.find((candidat) => lots.has(candidat.lotId)) as { id: string }
    await etat.imputerEncaissement(virement.id, personne.id, AUJOURDHUI_ISO)
    await rendre()
    const [bouton] = boutonsAnnuler()
    await act(async () => {
      bouton.click()
      bouton.click()
    })
    await waitFor(() => expect(pushCourant).toHaveBeenCalled(), { timeout: 5000 })
    await patienter()
    expect(pushCourant).toHaveBeenCalledTimes(1)
  })

  it('le message d’un refus est fermé à la demande suivante : il ne reste pas à côté d’une réussite', async () => {
    const [virement] = await importerHorsEcran(CFONB_UN_COMPTE)
    const etat = useDonneesStore.getState()
    const lots = new Set(etat.lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id))
    const personne = etat.coproprietaires.find((candidat) => lots.has(candidat.lotId)) as { id: string }
    await etat.imputerEncaissement(virement.id, personne.id, AUJOURDHUI_ISO)
    await rendre()
    await cliquer(boutonsImport()[0], true)
    expect(fermerToast).not.toHaveBeenCalled()
    // Le second relevé, lui, s'annule seul.
    await ouvrirConfirmation(1)
    expect(fermerToast.mock.calls).toEqual([[pushCourant.mock.results[0].value]])
  })
})

describe('pendant l’écriture, la fenêtre ne se ferme pas', () => {
  const TEXTES = { titre: 'Annuler le relevé', objet: 'Relevé', comptes: 'Compte', resume: 'Résumé', phrases: [] }
  const boutonDe = (nom: string) => screen.getByRole('button', { name: nom }) as HTMLButtonElement
  /** Fenêtre seule, confirmée, dont l'écriture attend `finir`. */
  async function enEcriture() {
    let finir: (fermer: boolean) => void = () => undefined
    const onClose = vi.fn(),
      onConfirmer = vi.fn(() => new Promise<boolean>((resoudre) => { finir = resoudre }))
    render(<AnnulationReleveModal textes={TEXTES} onClose={onClose} onConfirmer={onConfirmer} />)
    fireEvent.change(screen.getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    return { onClose, onConfirmer, finir: (fermer: boolean) => act(async () => finir(fermer)) }
  }

  it('« Retour », Échap, la croix et le fond ne font rien ; après un refus, ils ferment de nouveau', async () => {
    const { onClose, onConfirmer, finir } = await enEcriture()
    await cliquer(boutonDe('Annuler le relevé'))
    expect(onConfirmer).toHaveBeenCalledTimes(1)
    expect(boutonDe('Retour')).toBeDisabled()
    expect(boutonDe('Annuler le relevé').getAttribute('aria-disabled')).toBe('true')
    const fermetures = [
      () => fireEvent.click(boutonDe('Retour')),
      () => fireEvent.keyDown(document, { key: 'Escape' }),
      () => fireEvent.click(boutonDe('Fermer')),
      () => fireEvent.click(screen.getByRole('dialog').parentElement as HTMLElement),
    ]
    for (const fermer of fermetures) fermer()
    expect(onClose).not.toHaveBeenCalled()
    await finir(false)
    expect(boutonDe('Retour')).toBeEnabled()
    for (const fermer of fermetures) fermer()
    expect(onClose).toHaveBeenCalledTimes(4)
  })

  it('double clic sur la confirmation : une seule écriture', async () => {
    const { onConfirmer } = await enEcriture()
    const confirmation = boutonDe('Annuler le relevé')
    await act(async () => {
      confirmation.click()
      confirmation.click()
    })
    fireEvent.click(confirmation)
    expect(onConfirmer).toHaveBeenCalledTimes(1)
  })

  it('à l’écran : écriture en attente derrière une autre, « Retour » sans effet, puis une seule annulation', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    await rendre()
    await ouvrirConfirmation()
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    let liberer: () => void = () => undefined
    const devant = enFileEcrituresTresorerie(() => new Promise<void>((resoudre) => { liberer = resoudre }))
    await cliquer(within(fenetre()).getByRole('button', { name: 'Annuler le relevé' }))
    await cliquer(within(fenetre()).getByRole('button', { name: 'Retour' }))
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(fenetre()).toBeInTheDocument()
    expect((await listerRelevesImportes('C2'))[0].annulation ?? null).toBeNull()
    await act(async () => {
      liberer()
      await devant
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 5000 })
    expect(pushCourant.mock.calls.map(([message]) => (message as { title?: unknown }).title)).toEqual(['Relevé annulé'])
    expect((await ajDb.ecritures.toArray()).filter((ecriture) => ecriture.annulation)).toHaveLength(6)
  })
})
