import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DossierJugeModule } from '@/components/administrateur-judiciaire/modules/mandat/DossierJugeModule'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { EtenduePouvoirsModule } from '@/components/administrateur-judiciaire/modules/pilotage/EtenduePouvoirsModule'
import { RedressementModule } from '@/components/administrateur-judiciaire/modules/pilotage/Redressement'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { fonderVillaMontaigne, push, rendre } from './aide-villa-montaigne'

/**
 * Réponse du référent métier du 28/12/2026 (#1089, point 7, option A) : « Une PR à part, avec captures, pour les quatre
 * restes (a) à (d). » Pour un mandat que le logiciel ne reconnaît pas (mandat ad hoc, dont « art. 29-1 A à 29-1 C »,
 * fondement vide, administrateur ad hoc de l'art. 49) : (a) la note de la fiche d'une mission, (b) le sur-titre du rapport
 * et de l'aide-mémoire du « Dossier du juge », (d) le vérificateur et le chapeau d'« Étendue des pouvoirs ». (c) Le
 * sur-titre du « Plan d'apurement » de « Redressement », écran réservé à l'art. 29-1, ne dit plus « Syndic judiciaire ».
 * Les régimes reconnus gardent tous leurs autres textes, mot pour mot. Données fictives de la démonstration ; ce n'est
 * pas un avis juridique.
 */

const NON_RECONNUS = ['', 'Mandat ad hoc', 'Mandataire ad hoc (art. 29-1 A)', 'art. 29-1 C', 'Administrateur ad hoc (art. 49)']
const ART_46 = 'art. 46 — carence'
const ART_47 = 'Administrateur provisoire (art. 47)'
const ART_291 = 'art. 29-1 — difficulté'

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useSelectionDossier.setState({ code: 'VM', coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  push.mockClear()
  useDonneesStore.setState({ loaded: false, loading: false })
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

describe('#1089 · 7 (a) — note de la fiche d’une mission', () => {
  /** Texte de la fiche « dossier » de la mission de Villa Montaigne, dont le mandat reçoit ce fondement. */
  async function ficheMission(fondement: string): Promise<string> {
    await fonderVillaMontaigne(fondement)
    await rendre(<OrdonnancesMissionsModule />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }))
    return screen.getByRole('dialog').textContent ?? ''
  }
  const SYNDIC = 'Le syndic exerce les fonctions des articles 18 à 18-2 de la loi de 1965.'

  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s » : renvoi à l’ordonnance, sans les fonctions du syndic', async (fondement) => {
    const texte = await ficheMission(fondement)
    const debut = fondement ? `Mission fondée sur le fondement indiqué : ${fondement}.` : 'Fondement à compléter.'
    expect(texte).toContain(`${debut} Mission et pouvoirs : ceux que fixe l'ordonnance de désignation.`)
    expect(texte).not.toContain(SYNDIC)
    expect(texte).not.toContain('indiqué : .')
  })

  it.each([
    [ART_46, "l'article 46 du décret du 17 mars 1967 (carence de désignation)"],
    [ART_47, "l'article 47 du décret du 17 mars 1967 (syndicat dépourvu de syndic)"],
    [ART_291, 'les articles 29-1 et suivants de la loi du 10 juillet 1965 (copropriété en difficulté)'],
  ])('régime reconnu « %s » : note inchangée, mot pour mot', async (fondement, article) => {
    expect(await ficheMission(fondement)).toContain(`Mission fondée sur ${article}. ${SYNDIC}`)
  })
})

describe('#1089 · 7 (b) — Dossier du juge, sur-titre du rapport et de l’aide-mémoire', () => {
  it.each([
    ...NON_RECONNUS.map((f) => [f, 'Mandataire de justice']),
    [ART_46, 'Syndic judiciaire'],
    [ART_47, 'Administrateur provisoire'],
    [ART_291, 'Administrateur provisoire'],
  ])('fondement « %s » : « %s »', async (fondement, qualite) => {
    await fonderVillaMontaigne(fondement)
    await rendre(<DossierJugeModule />)
    const rapport = (await screen.findByRole('button', { name: 'Rapport au juge' })) as HTMLButtonElement
    await waitFor(() => expect(rapport.disabled).toBe(false))
    fireEvent.click(rapport)
    fireEvent.click(screen.getByRole('button', { name: "Aide-mémoire d'audience" }))
    expect(push.mock.calls.map(([{ title, eyebrow }]) => [title, eyebrow])).toEqual([
      ['Rapport au juge', `${qualite} · Cabinet Delaunay`],
      ["Aide-mémoire d'audience", `${qualite} · Cabinet Delaunay`],
    ])
  })
})

describe('#1089 · 7 (c) — Redressement, sur-titre du plan d’apurement', () => {
  it('art. 29-1, seul régime de l’écran : « Administrateur provisoire »', async () => {
    await fonderVillaMontaigne(ART_291)
    await rendre(<RedressementModule />)
    fireEvent.click(screen.getByRole('button', { name: /Plan d'apurement/ }))
    expect(push.mock.calls.map(([{ title, eyebrow }]) => [title, eyebrow])).toEqual([["Plan d'apurement", 'Administrateur provisoire · Cabinet Delaunay']])
  })
})

describe('#1089 · 7 (d) — Étendue des pouvoirs, chapeau et vérificateur', () => {
  const GARDE_FOU = "n'exerce que les pouvoirs conférés par l'ordonnance. Ce garde-fou évite l'excès de pouvoir (ultra vires) et sécurise chaque décision."

  /** Réponses du vérificateur « Puis-je décider seul ? », dans l'ordre de la liste : décision, verdict, couleur, motif. */
  async function reponses(fondement: string): Promise<string[][]> {
    await fonderVillaMontaigne(fondement)
    await rendre(<EtenduePouvoirsModule />)
    const liste = screen.getByRole('combobox', { name: 'Décision à vérifier' }) as HTMLSelectElement
    const panneau = liste.closest('.panel') as HTMLElement
    return Array.from(liste.options).map(({ value }) => {
      fireEvent.change(liste, { target: { value } })
      const pastille = panneau.querySelector('.pill') as HTMLElement
      expect(pastille.nextElementSibling?.textContent).toBe(value)
      return [value, pastille.textContent ?? '', pastille.className.replace(/\bpill\b|\bno-dot\b/g, '').trim(), panneau.querySelector('p')?.textContent ?? '']
    })
  }

  const SELON_ORDONNANCE = ['Selon ordonnance', 'gold', "Dépend des pouvoirs conférés par le juge dans l'ordonnance de désignation."]
  const HORS_POUVOIRS = ['AG requise', 'amber', "Décision de l'assemblée — hors pouvoirs propres du mandataire de justice."]
  const AMELIORATION = ["Travaux d'amélioration (art. 30)", 'AG requise', 'amber', "Décision de l'assemblée, sauf si expressément inclus dans la mission par l'ordonnance."]
  const ACTION = ['Action en justice au nom du syndicat', ...SELON_ORDONNANCE]

  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s » : rien d’« Autorisé » d’office, aucun article d’un autre régime', async (fondement) => {
    expect(await reponses(fondement)).toEqual([
      ["Gestion courante, contrats d'entretien", ...SELON_ORDONNANCE],
      ['Travaux urgents de sauvegarde', ...SELON_ORDONNANCE],
      ['Recouvrement des impayés / mise en demeure', ...SELON_ORDONNANCE],
      AMELIORATION,
      ['Emprunt collectif', ...HORS_POUVOIRS],
      ['Vente / constitution de droits réels (art. 26 a et b)', ...HORS_POUVOIRS],
      ACTION,
    ])
    expect(screen.getByText(`Le mandataire de justice ${GARDE_FOU}`)).toBeTruthy()
  })

  it.each([[ART_46], [ART_47], [ART_291]])('régime reconnu « %s » : réponses et chapeau inchangés, mot pour mot', async (fondement) => {
    expect(await reponses(fondement)).toEqual([
      ["Gestion courante, contrats d'entretien", 'Autorisé', 'sage', 'Relève des pouvoirs du syndic (art. 18 L. 1965).'],
      ['Travaux urgents de sauvegarde', 'Autorisé', 'sage', 'Mesures conservatoires nécessaires (art. 18 ; jurisprudence constante).'],
      ['Recouvrement des impayés / mise en demeure', 'Autorisé', 'sage', 'Pouvoir du syndic ; engagement des poursuites (art. 19, 10-1).'],
      AMELIORATION,
      ['Emprunt collectif', 'AG requise', 'amber', "Majorité spéciale de l'AG (art. 26) — hors pouvoirs propres de l'administrateur."],
      ['Vente / constitution de droits réels (art. 26 a et b)', 'Exclu', 'rust', "Expressément exclu des pouvoirs transférables à l'AP par l'art. 29-1."],
      ACTION,
    ])
    expect(screen.getByText(`L'administrateur ${GARDE_FOU}`)).toBeTruthy()
  })
})
