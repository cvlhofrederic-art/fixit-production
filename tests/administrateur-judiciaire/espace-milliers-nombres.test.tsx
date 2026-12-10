import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_COPROPRIETAIRES, type CoproprietaireDemo } from '@/components/administrateur-judiciaire/data/coproprietaires'
import { ImpayesRecouvrementModule } from '@/components/administrateur-judiciaire/modules/finances/ImpayesRecouvrementModule'
import { CalculateurMajorite } from '@/components/administrateur-judiciaire/modules/mandat/CalculateurMajorite'
import { CoproprietesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/CoproprietesModule'
import { FicheLotDetail } from '@/components/administrateur-judiciaire/modules/patrimoine/FicheLotDetail'
import { LotsCoproprietairesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/LotsCoproprietairesModule'
import { RepriseJudiciaireModule } from '@/components/administrateur-judiciaire/modules/pilotage/RepriseJudiciaireModule'
import { AnalyseDevisFacturesModule } from '@/components/administrateur-judiciaire/modules/technique/AnalyseDevisFacturesModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { acteExpressProcesVerbalAg } from '@/lib/administrateur-judiciaire/domain/actes/actes-express'
import { formatTantiemes, formatTantiemesTexte } from '@/lib/administrateur-judiciaire/domain/format'
import { avertissementLibelleTronque } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { lireReleveCfonb120 } from '@/lib/administrateur-judiciaire/domain/import/releve-cfonb'
import { calculerMajoriteAG } from '@/lib/administrateur-judiciaire/domain/majorites-ag'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Espace des milliers dans les autres nombres du module, réponses du référent métier du 09/12/2026, #990 · c4, choix B :
 * « l'espace des montants dans tous les autres nombres du module : tous les tantièmes (« 308/10 000 », « 10 000 »), les
 * surfaces et la limite de caractères ». Avant : trois écritures pour un même nombre de tantièmes, sans espace
 * (« 308/10000 » du recouvrement et du registre), avec l'espace fine U+202F presque invisible de toLocaleString
 * (« 308 / 10 000 » en tête de la fiche d'un lot, surfaces, « 30 000 caractères » de l'analyse des devis) ou avec une
 * espace ordinaire, sécable (« 10 000 » du chiffre « Tantièmes (total) »). Espace attendue : U+00A0, celle des montants
 * (SEPARATEUR_MILLIERS, #990). Les tantièmes de démonstration et ceux d'une donnée (liste importée, fiche saisie) sont
 * mis en forme à l'affichage : les textes enregistrés ne changent pas.
 */

const RACINE = resolve(__dirname, '../..')
const DOSSIERS = ['components/administrateur-judiciaire', 'lib/administrateur-judiciaire']

/** Rend visibles les espaces d'un texte : « ⍽ » pour U+00A0, « ⎵ » pour U+202F, « · » pour l'espace ordinaire. */
const espaces = (texte: string | null | undefined) =>
  (texte ?? '').replaceAll('\u00a0', '⍽').replaceAll('\u202f', '⎵').replaceAll(' ', '·')

function fichiersDuModule(dossier: string, trouves: string[] = []): string[] {
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) fichiersDuModule(chemin, trouves)
    else if (/\.tsx?$/.test(entree.name)) trouves.push(chemin)
  }
  return trouves
}

const etat = () => useDonneesStore.getState()

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

/** Rend l'écran sous un fournisseur de toasts espion. */
async function rendre(element: ReactElement) {
  const push = vi.fn<ToastApi['push']>(() => undefined)
  await act(async () => {
    render(<ToastContext.Provider value={{ push, dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
  return { push }
}

const bloc = (racine: HTMLElement, nom: string) => within(racine).getByRole('region', { name: nom })
const ligne = (racine: HTMLElement, debut: string) => within(racine).getByText(debut).closest('tr') as HTMLElement
const cellules = (rangee: HTMLElement) => Array.from(rangee.querySelectorAll('td')).map((td) => espaces(td.textContent))
const valeurSous = (racine: HTMLElement, libelle: string) => espaces(within(racine).getByText(libelle).nextElementSibling?.textContent)

describe('#990 · c4 — mise en forme des tantièmes', () => {
  it('formatTantiemes : « 308/10 000 », séparateur U+00A0 des deux côtés', () => {
    expect(espaces(formatTantiemes({ numerateur: 308, denominateur: 10_000 }))).toBe('308/10⍽000')
    expect(espaces(formatTantiemes({ numerateur: 1_250, denominateur: 100_000 }))).toBe('1⍽250/100⍽000')
    expect(formatTantiemes({ numerateur: 58, denominateur: 1_000 })).toBe('58/1\u00a0000')
    expect(formatTantiemes(null)).toBe('·')
  })

  it('formatTantiemesTexte : tantièmes écrits en texte (démonstration, saisie) regroupés à l’affichage', () => {
    expect(espaces(formatTantiemesTexte('308/10000'))).toBe('308/10⍽000')
    expect(espaces(formatTantiemesTexte('58/1000'))).toBe('58/1⍽000')
    expect(espaces(formatTantiemesTexte('10 000'))).toBe('10⍽000')
    expect(espaces(formatTantiemesTexte('10\u202f000'))).toBe('10⍽000')
    expect(espaces(formatTantiemesTexte('1 000'))).toBe('1⍽000')
    expect(espaces(formatTantiemesTexte('412 / 10000'))).toBe('412·/·10⍽000')
    expect(espaces(formatTantiemesTexte('Total 10000.'))).toBe('Total·10⍽000.')
    expect(espaces(formatTantiemesTexte('5200, 3000 ; 1250)'))).toBe('5⍽200,·3⍽000·;·1⍽250)')
    expect(formatTantiemesTexte('0,12345 et 1.2345')).toBe('0,12345 et 1.2345')
    expect(formatTantiemesTexte('36')).toBe('36')
    expect(formatTantiemesTexte('1/1')).toBe('1/1')
    expect(formatTantiemesTexte('relevés')).toBe('relevés')
    expect(formatTantiemesTexte('')).toBe('')
  })
})

describe('#990 · c4 — textes calculés', () => {
  const VOTE = { voixTotales: 10_000, membresTotaux: 40, pour: 5_200, contre: 3_000, abstention: 1_800, membresPour: 22 }

  it('calculateur de majorité : voix (tantièmes) avec l’espace des milliers', () => {
    expect(espaces(calculerMajoriteAG(VOTE, 'art24').detail)).toBe(
      'Pour·5⍽200,·contre·3⍽000·:·63.4·%·des·voix·exprimées·(abstentions·1⍽800·non·comptées).',
    )
    expect(espaces(calculerMajoriteAG(VOTE, 'art25').detail)).toBe(
      'Pour·5⍽200·sur·10⍽000·voix·de·tous·les·copropriétaires·:·52.0·%·(majorité·absolue·requise).',
    )
    expect(espaces(calculerMajoriteAG(VOTE, 'art26').detail)).toContain('voix·pour·5⍽200·sur·10⍽000·:')
    expect(espaces(calculerMajoriteAG(VOTE, 'unanimite').detail)).toBe(
      'Unanimité·de·tous·les·copropriétaires·:·pour·5⍽200·sur·10⍽000.',
    )
  })

  it('procès-verbal express : « / 10 000 tantièmes »', () => {
    const pv = acteExpressProcesVerbalAg({
      nom: 'Résidence fictive',
      adresse: '',
      fondement: '',
      tribunal: '',
      ordonnance: '',
      rg: '',
      echeance: '',
      dureeMois: 12,
      motif: '',
    })
    expect(espaces(pv.body)).toContain('/·10⍽000·tantièmes')
  })

  it('relevés : « libellé limité à 1 000 caractères » et longueur d’un fichier sans séparateur', () => {
    expect(espaces(avertissementLibelleTronque('Relevé 1, ligne 2'))).toBe(
      'Relevé·1,·ligne·2·:·libellé·limité·à·1⍽000·caractères,·textes·suivants·omis.',
    )
    expect(lireReleveCfonb120('0'.repeat(1_250)).erreurs.map(espaces)).toContain(
      'Fichier·sans·séparateur·de·ligne·de·1⍽250·caractères·:·pas·un·multiple·de·120,·fichier·tronqué·?',
    )
  })
})

describe('#990 · c4 — écrans', () => {
  it('Lots & copropriétaires : chiffre « Tantièmes (total) » et colonne « Tantièmes » du registre', async () => {
    await rendre(<LotsCoproprietairesModule />)
    const kpi = screen.getByText('Tantièmes (total)').parentElement as HTMLElement
    expect(espaces(kpi.textContent)).toContain('10⍽000')
    expect(cellules(ligne(document.body, 'Laurent Mercier'))).toContain('412/10⍽000')
  })

  it('fiche d’un lot : en-tête « 412 / 10 000 », total des tantièmes par clé', async () => {
    await rendre(<LotsCoproprietairesModule />)
    fireEvent.click(screen.getByRole('button', { name: 'Lot 12 — Apt B3' }))
    const fiche = screen.getByRole('dialog', { name: 'Lot 12 — Apt B3' })
    expect(espaces(fiche.textContent)).toContain('412·/·10⍽000')
    expect(cellules(ligne(bloc(fiche, 'Tantièmes par clé'), 'Charges générales')).slice(0, 3)).toEqual([
      'Charges·générales',
      '412',
      '10⍽000',
    ])
  })

  it('fiche d’un lot : surface et loi Carrez à partir de 1 000 m²', async () => {
    const source = DEMO_COPROPRIETAIRES[0]
    const coproprietaire: CoproprietaireDemo = {
      ...source,
      fiche: {
        ...source.fiche,
        lots: source.fiche.lots.map((lot, index) =>
          index === 0 ? { ...lot, detail: { ...lot.detail, surfaceM2: 1_250, carrezM2: 1_180.5 } } : lot,
        ),
      },
    }
    await rendre(
      <FicheLotDetail lot={{ coproprietaire, index: 0 }} onClose={vi.fn()} onFicheCoproprietaire={vi.fn()} onModifier={vi.fn()} />,
    )
    const fiche = screen.getByRole('dialog', { name: 'Lot 12 — Apt B3' })
    expect(valeurSous(fiche, 'Surface')).toBe('1⍽250·m²')
    expect(valeurSous(fiche, 'Loi Carrez')).toBe('1⍽180,5·m²')
  })

  it('fiche du copropriétaire : tantièmes par clé', async () => {
    await rendre(<LotsCoproprietairesModule />)
    fireEvent.click(screen.getByText('Laurent Mercier'))
    const fiche = screen.getByRole('dialog', { name: 'Laurent Mercier' })
    expect(cellules(ligne(fiche, 'Charges générales'))).toEqual(['Charges·générales', '412/10⍽000'])
    expect(cellules(ligne(fiche, 'Ascenseur bât. B'))).toEqual(['Ascenseur·bât.·B', '58/1⍽000'])
  })

  it('recouvrement : colonne « Tantièmes » et fiche du débiteur', async () => {
    await rendre(<ImpayesRecouvrementModule />)
    const rangee = ligne(document.body, 'Sophie Garnier')
    expect(cellules(rangee)).toContain('308/10⍽000')
    fireEvent.click(rangee)
    expect(valeurSous(screen.getByRole('dialog', { name: 'Sophie Garnier' }), 'Tantièmes')).toBe('308/10⍽000')
  })

  it('fiche d’une copropriété : tantièmes des clés de répartition', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
    const carte = screen.getByText('Résidence Le Méridien', { selector: '.entity-card__title' }).closest('.panel') as HTMLElement
    fireEvent.click(within(carte).getByRole('button', { name: 'Détails' }))
    const cles = bloc(screen.getByRole('dialog', { name: 'Résidence Le Méridien' }), 'Clés de répartition')
    expect(cellules(ligne(cles, '001'))).toEqual(['001', 'Charges·communes·générales·(principale)', '10⍽000'])
    expect(cellules(ligne(cles, '007'))).toEqual(['007', 'Charges·escalier', '1⍽000'])
  })

  it('fiche d’une assemblée : tantièmes de la présence', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
    const carte = screen.getByText('Résidence Le Méridien', { selector: '.entity-card__title' }).closest('.panel') as HTMLElement
    fireEvent.click(within(carte).getByRole('button', { name: 'Détails' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Résidence Le Méridien' })).getByRole('button', { name: 'AG du 18/04/2026' }))
    const presence = bloc(screen.getByRole('dialog', { name: /^Assemblée générale du / }), 'Présence')
    expect(cellules(ligne(presence, 'Présents'))[2]).toBe('4⍽031')
    expect(cellules(ligne(presence, 'Absents'))[2]).toBe('4⍽072')
  })

  it('calculateur de majorité : « 10 000 voix »', async () => {
    await rendre(<CalculateurMajorite voixTotales={10_000} membresTotaux={40} />)
    expect(espaces(document.body.textContent)).toContain('10⍽000·voix·')
  })

  it('reprise judiciaire : tantièmes enregistrés, contrôle et aperçu de la liste importée', async () => {
    await rendre(<RepriseJudiciaireModule />)
    const kpi = screen.getByText('Tantièmes enregistrés').parentElement as HTMLElement
    expect(espaces(kpi.textContent)).toMatch(/\d\/10⍽000/)
    expect(espaces(document.body.textContent)).toContain('nombre·sur·10⍽000)')
    fireEvent.click(screen.getByRole('button', { name: 'Exemple' }))
    fireEvent.click(screen.getByRole('button', { name: /Analyser/ }))
    expect(espaces(screen.getByText('Contrôle de la liste').parentElement?.textContent)).toContain(
      '970·tantièmes·sur·10⍽000·(écart·-9⍽030)',
    )
    expect(cellules(ligne(document.body, 'Garnier Sophie'))).toContain('308/10⍽000')
  })

  it('analyse des devis : « Collez au plus 30 000 caractères »', async () => {
    const { push } = await rendre(<AnalyseDevisFacturesModule />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Contenu du devis ou de la facture' }), {
      target: { value: 'x'.repeat(30_001) },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Analyser/ }))
    })
    const descriptions = push.mock.calls.map(([options]) => ('desc' in options && typeof options.desc === 'string' ? options.desc : ''))
    expect(descriptions.map((desc) => espaces(desc))).toContain(
      'Collez·au·plus·30⍽000·caractères·(le·détail·des·postes·et·les·totaux·suffisent).',
    )
  })

  it('aucun nombre du module mis en forme par toLocaleString (espace fine U+202F)', () => {
    const appels = fichiersDuModule(join(RACINE, DOSSIERS[0]))
      .concat(fichiersDuModule(join(RACINE, DOSSIERS[1])))
      .flatMap((fichier) =>
        readFileSync(fichier, 'utf8')
          .split('\n')
          .map((texte, index) => ({ texte, ligne: index + 1 }))
          .filter(({ texte }) => /\.toLocaleString\('fr-FR'\)/.test(texte))
          .map(({ ligne: numero }) => `${relative(RACINE, fichier).split('\\').join('/')}:${numero}`),
      )
    expect(appels).toEqual([])
  })
})
