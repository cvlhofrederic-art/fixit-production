import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PriseFonctionModule } from '@/components/administrateur-judiciaire/modules/pilotage/PriseFonction'
import { RepriseJudiciaireModule } from '@/components/administrateur-judiciaire/modules/pilotage/RepriseJudiciaireModule'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { REGLES_DELAIS_LEGAUX } from '@/lib/administrateur-judiciaire/domain/delais-legaux'
import { modelePriseDeFonction, modeleReprise } from '@/lib/administrateur-judiciaire/domain/modeles-etapes'
import { construireChecklistPriseFonction } from '@/lib/administrateur-judiciaire/domain/prise-de-fonction'
import { LIBELLE_DELAI_APUREMENT, PIECES_REPRISE, REGLE_MOTEUR_PAR_DELAI_PIECE } from '@/lib/administrateur-judiciaire/domain/reprise'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { enTeteDuModule } from './en-tete-module'

/**
 * Reste « après #741 » de J67, R29 : libellés de délais des listes de prise de fonction et de reprise. Textes relus sur
 * Légifrance le 01/12/2026 : D. 1967 art. 59 (en vigueur depuis le 01/01/2020) et art. 62-5 (01/01/2020) ; L. 1965
 * art. 18-2 et art. 18, II (11/04/2024) ; D. 1967 art. 46 (01/01/2020), art. 47 (04/07/2020) et art. 17 (04/07/2020).
 * Relecture du 02/12/2026 : D. 1967 art. 59 (01/01/2020) ne vise que « les cas prévus aux articles 46 à 48 » ; l'art. 49
 * (04/07/2020) fait désigner l'administrateur ad hoc par le président statuant en référé. Copropriétés fictives de la
 * maquette.
 */

const art = (fondement: string | null | undefined, id: number): string => {
  const diligence = construireChecklistPriseFonction({ code: 'X', fondement, impayes: 0 }).find((d) => d.id === id)
  if (!diligence) throw new Error(`Diligence ${id} absente.`)
  return diligence.art
}

const NOTIFICATION_ART_59 =
  'art. 59 décret 1967 · 1 mois après le prononcé ; les copropriétaires peuvent en référer au président du tribunal judiciaire dans les 15 jours de la notification'
// Décision du 08/12/2026, vérification de droit : régime non reconnu, l'art. 59 (cas des art. 46 à 48) n'est plus cité
const NOTIFICATION_A_COMPLETER = 'à compléter selon le fondement du mandat'
const REMISE_ART_18_2 =
  "art. 18-2 L. 1965 · à compter de la cessation des fonctions de l'ancien syndic : trésorerie et références bancaires sous 15 jours, archives sous 1 mois ; après mise en demeure restée infructueuse, référé sous astreinte"
const COMPTE_SEPARE_ART_46 =
  'art. 18 II L. 1965 · compte séparé sous 3 mois après la désignation ; nullité du mandat : effet pour un syndic désigné par le juge à confirmer'
// Décision du 08/12/2026, vérification de droit : régime non reconnu, « (à confirmer) » gardé, aucune nullité affirmée
const COMPTE_SEPARE_A_CONFIRMER =
  'art. 18 II L. 1965 · 3 mois après la désignation (à confirmer) ; sans objet si la mission ne comprend pas la gestion des fonds'
// Décision du 08/12/2026, vérification de droit : Cass. 3e civ., 14 janv. 2016, n° 14-23.898 (ancienne rédaction de l'art. 18)
const COMPTE_SEPARE_AP47 =
  "art. 47 D. 1967 · références bancaires à se faire remettre dans le délai de l'ordonnance ; pas de nullité du mandat (Cass. 3e civ., 14 janv. 2016, n° 14-23.898, rendu sous l'ancienne rédaction de l'art. 18)"

describe('J67, R29 — prise de fonction : libellés de délais selon le régime', () => {
  it('notification de l’ordonnance, régimes des art. 46 et 47 : le recours de quinze jours de l’art. 59 est cité', () => {
    for (const fondement of ['art. 46 — carence', 'Syndic judiciaire (art. 46)', 'D. 1967 art. 47', 'Administrateur provisoire (art. 47)'])
      expect(art(fondement, 1)).toBe(NOTIFICATION_ART_59)
  })

  it('notification, régime non reconnu (fondement vide, administrateur ad hoc de l’art. 49, mandat ad hoc) : libellé neutre, sans l’art. 59', () => {
    // D. 1967 art. 59 ne vise que « les cas prévus aux articles 46 à 48 » : ni son délai ni son recours ne sont affirmés
    // ailleurs (décision du 08/12/2026, vérification de droit)
    for (const fondement of [null, undefined, '', 'Administrateur ad hoc (art. 49)', 'Mandat ad hoc', 'Mandat conventionnel'])
      expect(art(fondement, 1)).toBe(NOTIFICATION_A_COMPLETER)
  })

  it('notification sous l’art. 29-1 : art. 62-5, inchangé (le recours de quinze jours de l’art. 59 n’y figure pas)', () => {
    expect(art('art. 29-1 — difficulté', 1)).toBe('art. 62-5 décret 1967 · 1 mois après le prononcé')
  })

  it('remise par l’ancien syndic : départ à la cessation de ses fonctions, référé après mise en demeure infructueuse (tous régimes)', () => {
    for (const fondement of ['art. 46 — carence', 'D. 1967 art. 47', 'art. 29-1 — difficulté', null]) expect(art(fondement, 2)).toBe(REMISE_ART_18_2)
  })

  it('compte séparé, syndic désigné par le juge (art. 46) : le délai de trois mois n’est plus « à confirmer », la sanction le reste', () => {
    expect(art('art. 46 — carence', 3)).toBe(COMPTE_SEPARE_ART_46)
    expect(art('Syndic judiciaire (art. 46)', 3)).toBe(COMPTE_SEPARE_ART_46)
  })

  it('compte séparé, administrateur de l’art. 47 : pas de nullité du mandat (décision du 08/12/2026, vérification de droit)', () => {
    for (const fondement of ['D. 1967 art. 47', 'Administrateur provisoire (art. 47)']) expect(art(fondement, 3)).toBe(COMPTE_SEPARE_AP47)
  })

  it('compte séparé, régime non reconnu : « (à confirmer) » gardé, sans nullité affirmée', () => {
    for (const fondement of [null, undefined, 'Mandat ad hoc']) expect(art(fondement, 3)).toBe(COMPTE_SEPARE_A_CONFIRMER)
  })

  it('compte séparé sous l’art. 29-1 : inchangé (J37)', () => {
    expect(art('art. 29-1 — difficulté', 3)).toBe('art. 18 L. 1965')
  })

  it('les autres diligences, les statuts et les services ne changent pas', () => {
    const liste = construireChecklistPriseFonction({ code: 'VM', fondement: 'art. 46 — carence', impayes: 0 })
    expect(liste.map((d) => d.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(liste.slice(3).map((d) => d.art)).toEqual(['décret 2001-477', 'gestion de la trésorerie reprise', 'art. 9-1 L. 1965', 'loi ALUR · L.711-2 CCH', 'continuité de gestion'])
    expect(liste.map((d) => d.statut)).toEqual(['En cours', 'En cours', 'À faire', 'En cours', 'Fait', 'À faire', 'À faire', 'En cours'])
    expect(liste.map((d) => d.role)).toEqual(['Secrétariat', 'Direction', 'Comptabilité', 'Gestion', 'Comptabilité', 'Comptabilité', 'Juridique', 'Secrétariat'])
  })

  it('le modèle « Prise de fonction » recopie ces libellés en instructions', () => {
    const etapes = modelePriseDeFonction({ fondement: 'art. 46 — carence' }).etapes
    expect(etapes.slice(0, 3).map((e) => e.instructions)).toEqual([NOTIFICATION_ART_59, REMISE_ART_18_2, COMPTE_SEPARE_ART_46])
    // sans fondement (modèle par défaut) : régime non reconnu, l'art. 59 n'est pas affirmé
    expect(modelePriseDeFonction().etapes[0].instructions).toBe(NOTIFICATION_A_COMPLETER)
    expect(modelePriseDeFonction({ fondement: 'D. 1967 art. 47' }).etapes[2].instructions).toBe(COMPTE_SEPARE_AP47)
  })
})

describe('J67, R29 — reprise : bases et délai d’apurement', () => {
  const piece = (cle: string) => {
    const trouvee = PIECES_REPRISE.find((p) => p.cle === cle)
    if (!trouvee) throw new Error(`Pièce ${cle} absente.`)
    return trouvee
  }

  it('registre des procès-verbaux et carnet d’entretien : le délai d’un mois vient de l’art. 18-2', () => {
    expect(piece('registre_pv')).toMatchObject({ base: 'L. 1965 art. 18-2 (délai) ; D. 1967 art. 17 (registre)', delai: '1 mois' })
    expect(piece('carnet')).toMatchObject({ base: 'L. 1965 art. 18-2 (délai) ; art. 8-2 et 18 (carnet, fiche synthétique)', delai: '1 mois' })
  })

  it('état des comptes : deux mois après l’expiration du délai d’un mois, lecture du moteur, à confirmer', () => {
    expect(LIBELLE_DELAI_APUREMENT).toBe("2 mois après l'expiration du délai d'un mois (cessation + 3 mois, lecture du moteur, à confirmer)")
    // La clé « apurement » et sa règle du moteur ne changent pas ; la règle reste « à confirmer » (cessation + 3 mois).
    expect(piece('comptes').delai).toBe('apurement')
    expect(REGLE_MOTEUR_PAR_DELAI_PIECE.apurement).toBe('ancien-syndic-etat-comptes')
    expect(REGLES_DELAIS_LEGAUX.find((r) => r.id === 'ancien-syndic-etat-comptes')).toMatchObject({ certitude: 'A_CONFIRMER', delai: { valeur: 3, unite: 'mois' } })
  })

  it('garde : la mention « à confirmer » du libellé d’apurement suit la certitude de la règle du moteur', () => {
    // LIBELLE_DELAI_APUREMENT porte la mention en dur : si la règle passe en certitude TEXTE, ce test échoue et le
    // libellé (écran de reprise et modèle « Reprise ») doit être revu avec elle.
    const regle = REGLES_DELAIS_LEGAUX.find((r) => r.id === REGLE_MOTEUR_PAR_DELAI_PIECE.apurement)
    expect(regle).toBeDefined()
    expect(LIBELLE_DELAI_APUREMENT.includes('à confirmer')).toBe(regle?.certitude !== 'TEXTE')
  })

  it('les autres pièces ne changent pas (clés, bases, délais)', () => {
    expect(PIECES_REPRISE.map((p) => `${p.cle}|${p.base}|${p.delai}`)).toEqual([
      'tresorerie|L. 1965 art. 18-2|15 jours',
      'archives|L. 1965 art. 18-2|1 mois',
      'comptes|L. 1965 art. 18-2|apurement',
      'registre_pv|L. 1965 art. 18-2 (délai) ; D. 1967 art. 17 (registre)|1 mois',
      'reglement|archives|1 mois',
      'contrats|archives|1 mois',
      'carnet|L. 1965 art. 18-2 (délai) ; art. 8-2 et 18 (carnet, fiche synthétique)|1 mois',
      'sinistres|archives|1 mois',
      'personnel|archives|1 mois',
      'immatriculation|CCH art. L. 711-1|pratique',
      'cles|pratique|pratique',
      'compteurs|pratique|pratique',
    ])
  })

  it('le modèle « Reprise » cite le même délai d’apurement, sans doubler « à confirmer »', () => {
    const instructions = (cle: string) => modeleReprise().etapes.find((e) => e.etapeType === `reprise.${cle}`)?.instructions
    expect(instructions('comptes')).toBe(`Base : L. 1965 art. 18-2 · délai légal cité : ${LIBELLE_DELAI_APUREMENT}`)
    expect(instructions('registre_pv')).toBe('Base : L. 1965 art. 18-2 (délai) ; D. 1967 art. 17 (registre) · délai légal cité : 1 mois')
    expect(instructions('archives')).toBe('Base : L. 1965 art. 18-2 · délai légal cité : 1 mois')
  })

  it('en-tête de modeles-etapes.ts : la question n° 4 est fermée par J67, R29', () => {
    const { texte } = enTeteDuModule('modeles-etapes')
    expect(texte).toMatch(/4\. Fermée par J67, R29 \(décision du 17\/11\/2026 ; reste « après la PR #741 », fait le 01\/12\/2026\)/)
    expect(texte).not.toMatch(/sont recopiés tels quels en instructions, sans revérification/)
  })
})

describe('J67, R29 — écrans : les libellés affichés sont ceux du domaine', () => {
  const rendre = (element: ReactElement) => render(<ToastContext.Provider value={{ push: vi.fn(() => undefined), dismiss: vi.fn() }}>{element}</ToastContext.Provider>)

  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
  })
  afterEach(() => cleanup())

  it('Prise de fonction, « Villa Montaigne » (art. 46) : recours de quinze jours, cessation des fonctions, compte séparé', () => {
    useSelectionDossier.setState({ code: 'VM', coproprietaireId: null })
    rendre(<PriseFonctionModule />)
    const texte = screen.getByRole('heading', { level: 3, name: 'Check-list de reprise de mission' }).closest('.panel')?.textContent ?? ''
    expect(texte).toContain(NOTIFICATION_ART_59)
    expect(texte).toContain(REMISE_ART_18_2)
    expect(texte).toContain(COMPTE_SEPARE_ART_46)
    expect(texte).not.toContain('sous peine de nullité du mandat (à confirmer)')
  })

  it('Prise de fonction, « Copropriété Les Tilleuls » (art. 29-1) : art. 62-5 et art. 18 inchangés', () => {
    useSelectionDossier.setState({ code: 'TL', coproprietaireId: null })
    rendre(<PriseFonctionModule />)
    const texte = screen.getByRole('heading', { level: 3, name: 'Check-list de reprise de mission' }).closest('.panel')?.textContent ?? ''
    expect(texte).toContain('art. 62-5 décret 1967 · 1 mois après le prononcé')
    expect(texte).not.toContain('dans les 15 jours de la notification')
    expect(texte).toContain(REMISE_ART_18_2)
  })

  it('Reprise judiciaire : délai d’apurement et bases du registre et du carnet', () => {
    useSelectionDossier.setState({ code: 'VM', coproprietaireId: null })
    rendre(<RepriseJudiciaireModule />)
    const texte = screen.getByRole('heading', { level: 3, name: /Pièces à obtenir de l'ancien syndic/ }).closest('.panel')?.textContent ?? ''
    expect(texte).toContain(`L. 1965 art. 18-2 · ${LIBELLE_DELAI_APUREMENT}`)
    expect(texte).not.toContain("deux mois après le délai d'un mois")
    expect(texte).toContain('L. 1965 art. 18-2 (délai) ; D. 1967 art. 17 (registre) · sous 1 mois')
    expect(texte).toContain('L. 1965 art. 18-2 (délai) ; art. 8-2 et 18 (carnet, fiche synthétique) · sous 1 mois')
  })
})
