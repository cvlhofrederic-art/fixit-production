import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SinistresModule } from '@/components/administrateur-judiciaire/modules/technique/SinistresModule'
import { SyntheseSinistre } from '@/components/administrateur-judiciaire/modules/technique/sinistres/SyntheseSinistre'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { controlerDelaiDeclaration } from '@/lib/administrateur-judiciaire/domain/declaration-sinistre'
import { creerSinistre, reperesDelaisSinistre, type FicheSinistre, type SaisieSinistre } from '@/lib/administrateur-judiciaire/domain/sinistres'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { saisieSinistreDeBase } from './saisie-sinistre-base'

/**
 * Écran de la fiche sinistre : champ facultatif « Date de publication au Journal officiel de l'arrêté de catastrophe
 * naturelle » (décision du 30/11/2026, partie C, F54 ; #759, point 9) et synthèse qui en tire le repère « publication
 * + 30 jours ». Le champ n'est montré que pour le type « Catastrophes naturelles », sous le type, dans le bloc
 * « Qualification ». Données fictives ; jour de la démonstration : 04/06/2026.
 */

vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return null
    },
}))

const AUJOURDHUI = '2026-06-04'
const LIBELLE = 'Date de publication au Journal officiel de l’arrêté de catastrophe naturelle'

const BASE: SaisieSinistre = saisieSinistreDeBase({
  coproprieteId: 'copro-fictive',
  type: 'Catastrophes naturelles',
  phase: 'Général',
  dateSurvenance: '2026-05-12',
  origine: 'Inondation par débordement',
  lieu: 'Sous-sol et caves',
  dommages: 'Caves inondées',
  assurance: { compagnie: 'Assureur (fictif)', courtier: null, contrat: null, numeroSinistre: null },
})

const fiche = (surcharge: Partial<SaisieSinistre> = {}): FicheSinistre => creerSinistre({ ...BASE, ...surcharge })
const controle = (f: FicheSinistre) => controlerDelaiDeclaration({ id: 'fiche', fiche: f }, [], { aujourdhui: AUJOURDHUI })
const bandeau = (synthese: HTMLElement) => synthese.querySelector('.alert') as HTMLElement

function rendreSynthese(f: FicheSinistre) {
  render(<SyntheseSinistre fiche={f} aujourdhui={AUJOURDHUI} />)
  return screen.getByRole('region', { name: 'Synthèse' })
}

afterEach(() => cleanup())

describe('Synthèse — catastrophe naturelle, date de l’arrêté lue sur la fiche', () => {
  it('date remplie : repère « publication + 30 jours », avec sa justification, sans « repère à confirmer »', () => {
    const f = fiche({ datePublicationArreteCatNat: '2026-05-20' })
    expect(controle(f)).toMatchObject({ etat: 'a_declarer', declarationAuPlusTard: '2026-06-19' })
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte.querySelector('b')?.textContent).toBe('Sinistre à déclarer, repère indicatif au 19/06/2026.')
    expect(alerte.textContent).toContain(
      "Publication de l'arrêté du 20/05/2026 + 30 jours calendaires, comptés du lendemain, sans report (C. assur. art. L. 125-2 et D. 125-6) : repère au 19/06/2026.",
    )
    expect(alerte.textContent).toContain(reperesDelaisSinistre(f)?.justificationDeclaration)
    expect(alerte.textContent).not.toContain('Repère à confirmer')
    expect(alerte.textContent).not.toContain('Pas de repère')
    expect(alerte.textContent).not.toContain('jours ouvrés')
    expect(alerte.textContent).toContain('Signal indicatif, jamais une déchéance')
    expect(alerte.textContent).toContain('Prescription, repère indicatif : Survenance du 12/05/2026 + 24 mois')
  })

  it('date remplie : les articles de la justification ne sont pas redits entre parenthèses (décision du 02/12/2026, #910 point 11)', () => {
    const f = fiche({ datePublicationArreteCatNat: '2026-05-20' })
    const { avertissement, fondements } = controle(f)
    expect(fondements).toEqual(['C. assur. art. L. 125-2', 'C. assur. art. D. 125-6'])
    const texte = bandeau(rendreSynthese(f)).textContent ?? ''
    expect(texte).toContain(avertissement)
    // Aucune parenthèse à la fin de l'avertissement, même réduite à un seul des deux articles.
    expect(texte).not.toContain(`${avertissement} (`)
    expect(texte.split('C. assur. art. L. 125-2')).toHaveLength(2)
  })

  it('date vide : sans justification, la parenthèse reste la seule citation complète (#910 point 11)', () => {
    const f = fiche()
    const { avertissement } = controle(f)
    expect(bandeau(rendreSynthese(f)).textContent).toContain(`${avertissement} (C. assur. art. L. 125-2 · C. assur. art. D. 125-6)`)
  })

  it('date remplie, repère dépassé sans déclaration : alerte de couleur rouille', () => {
    const f = fiche({ datePublicationArreteCatNat: '2026-05-04' })
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte).toHaveClass('rust')
    expect(alerte.querySelector('b')?.textContent).toBe('Sinistre non déclaré, repère indicatif du 03/06/2026 dépassé : déclarer sans attendre.')
  })

  it('30e jour un samedi : le premier jour ouvrable suivant est donné pour information, le repère reste au samedi', () => {
    const f = fiche({ datePublicationArreteCatNat: '2026-05-21' })
    const titre = bandeau(rendreSynthese(f)).querySelector('b')?.textContent
    expect(titre).toBe(
      'Sinistre à déclarer, repère indicatif au 20/06/2026. Premier jour ouvrable suivant : 22/06/2026 ; report non prévu par le texte : le repère reste au 20/06/2026.',
    )
  })

  it('date vide : « Pas de repère », comme avant le champ', () => {
    const alerte = bandeau(rendreSynthese(fiche()))
    expect(alerte.querySelector('b')?.textContent).toBe(
      "Catastrophe naturelle : le délai de trente jours court de la publication de l'arrêté interministériel, date non renseignée. Pas de repère.",
    )
    expect(alerte.textContent).not.toContain('Repère à confirmer')
  })

  it('date d’une année improbable : la synthèse s’affiche, sans repère, la date est à corriger', () => {
    const f = fiche({ datePublicationArreteCatNat: '9999-12-15' })
    const alerte = bandeau(rendreSynthese(f))
    // Pas de justification affichée : la parenthèse reste la seule citation complète (#910 point 11).
    expect(alerte.textContent).toContain(`${controle(f).avertissement} (C. assur. art. L. 125-2 · C. assur. art. D. 125-6)`)
    expect(alerte.querySelector('b')?.textContent).toBe(
      "Publication de l'arrêté datée du 15/12/9999 : année improbable (faute de frappe ?). Pas de repère : corriger la date.",
    )
    expect(alerte.textContent).not.toContain('Repère à confirmer')
  })
})

describe('Fiche sinistre — champ de la date de l’arrêté (démonstration)', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
    useSelectionDossier.setState({ code: null, coproprietaireId: null })
  })

  const push = vi.fn<ToastApi['push']>(() => undefined)
  function ouvrirDeclaration() {
    push.mockClear()
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <SinistresModule />
      </ToastContext.Provider>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Déclarer un sinistre/ }))
    return within(screen.getByRole('dialog'))
  }
  const choisirType = (boite: ReturnType<typeof within>, type: string) =>
    fireEvent.change(boite.getByRole('combobox', { name: 'Type de sinistre' }), { target: { value: type } })

  it('« Connaissance (si postérieure) » : le code des assurances cité sous la seule forme retenue (décision du 02/12/2026, #910 point 10)', () => {
    const boite = ouvrirDeclaration()
    expect(
      boite.getByText('VitFix, hors Gestéam : connaissance du sinistre par l’assuré, si elle suit la survenance (C. assur. art. L. 113-2).'),
    ).toBeInTheDocument()
  })

  it('absent tant que le type n’est pas « Catastrophes naturelles » ; présent, facultatif, dans « Qualification », sous le type', () => {
    const boite = ouvrirDeclaration()
    expect(boite.queryByLabelText(LIBELLE)).toBeNull()
    choisirType(boite, 'Dégât des eaux')
    expect(boite.queryByLabelText(LIBELLE)).toBeNull()
    choisirType(boite, 'Catastrophes naturelles')
    const champ = boite.getByLabelText(LIBELLE)
    expect(champ).toHaveAttribute('type', 'date')
    expect(champ).not.toHaveAttribute('aria-required')
    const qualification = boite.getByRole('region', { name: 'Qualification' })
    expect(qualification).toContainElement(champ)
    const type = boite.getByRole('combobox', { name: 'Type de sinistre' })
    expect(type.compareDocumentPosition(champ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(boite.getByLabelText('Origine, cause').compareDocumentPosition(champ) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    // L'indication dit à quoi sert la date, et qu'elle est facultative.
    const indication = champ.closest('.field')?.querySelector('.field-hint')?.textContent ?? ''
    expect(indication).toMatch(/^Facultatif/)
    expect(indication).toContain('publication + 30 jours')
    expect(indication).toContain('C. assur. art. L. 125-2 et D. 125-6')
  })

  it('la date saisie donne aussitôt le repère dans la synthèse ; effacée, « Pas de repère » revient', () => {
    const boite = ouvrirDeclaration()
    choisirType(boite, 'Catastrophes naturelles')
    fireEvent.change(boite.getByLabelText(/^Sinistre \(survenance\)/), { target: { value: '2026-05-12' } })
    const titre = () => bandeau(boite.getByRole('region', { name: 'Synthèse' })).querySelector('b')?.textContent
    expect(titre()).toMatch(/Pas de repère\.$/)
    fireEvent.change(boite.getByLabelText(LIBELLE), { target: { value: '2026-05-20' } })
    expect(titre()).toBe('Sinistre à déclarer, repère indicatif au 19/06/2026.')
    fireEvent.change(boite.getByLabelText(LIBELLE), { target: { value: '' } })
    expect(titre()).toMatch(/Pas de repère\.$/)
  })

  it('une année en cours de frappe (« 0202 ») ne fait pas planter la fiche ; « Enregistrer » la refuse, erreur sur le champ', () => {
    const boite = ouvrirDeclaration()
    choisirType(boite, 'Catastrophes naturelles')
    fireEvent.change(boite.getByLabelText(/^Sinistre \(survenance\)/), { target: { value: '2026-05-12' } })
    fireEvent.change(boite.getByLabelText(LIBELLE), { target: { value: '0202-05-20' } })
    expect(bandeau(boite.getByRole('region', { name: 'Synthèse' })).querySelector('b')?.textContent).toMatch(/année improbable/)
    fireEvent.click(boite.getByRole('button', { name: /Enregistrer/ }))
    const champ = boite.getByLabelText(LIBELLE)
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    expect(champ.closest('.field')?.querySelector('[role="alert"]')?.textContent).toMatch(/année improbable/)
  })

  it('changer de type masque le champ ; la date n’est pas enregistrée avec un autre type', () => {
    const boite = ouvrirDeclaration()
    choisirType(boite, 'Catastrophes naturelles')
    fireEvent.change(boite.getByLabelText(/^Sinistre \(survenance\)/), { target: { value: '2026-05-12' } })
    fireEvent.change(boite.getByLabelText(LIBELLE), { target: { value: '2026-05-20' } })
    choisirType(boite, 'Dégât des eaux')
    expect(boite.queryByLabelText(LIBELLE)).toBeNull()
    expect(bandeau(boite.getByRole('region', { name: 'Synthèse' })).textContent).toContain('+ 5 jours ouvrés')
    // Le type revient : la date tapée est encore dans le formulaire.
    choisirType(boite, 'Catastrophes naturelles')
    expect(boite.getByLabelText(LIBELLE)).toHaveValue('2026-05-20')
  })
})
