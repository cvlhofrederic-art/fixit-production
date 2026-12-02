import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SinistresModule } from '@/components/administrateur-judiciaire/modules/technique/SinistresModule'
import {
  evaluerFicheSinistre,
  ficheDeSynthese,
  retenirMontantLisible,
  valeursDepuisFiche,
} from '@/components/administrateur-judiciaire/modules/technique/sinistres/formulaire-sinistre'
import { SyntheseSinistre } from '@/components/administrateur-judiciaire/modules/technique/sinistres/SyntheseSinistre'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { AVERTISSEMENT_GRELE, controlerDelaiDeclaration } from '@/lib/administrateur-judiciaire/domain/declaration-sinistre'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import {
  controlerChronologieSinistre,
  creerSinistre,
  etapeSuiviSinistre,
  RAPPEL_DECLARATION_DES_CONNAISSANCE,
  reperesDelaisSinistre,
  type FicheSinistre,
  type SaisieSinistre,
} from '@/lib/administrateur-judiciaire/domain/sinistres'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Synthèse en tête de la fiche sinistre (plan § 6) : frise des étapes (etapeSuiviSinistre), indemnités
 * (indemnitesSinistre), repères de délai (reperesDelaisSinistre) et état du délai de déclaration
 * (controlerDelaiDeclaration). La plupart des attentes lisent ce que rend le domaine ; quelques-unes fixent
 * volontairement le texte attendu (messages de l'état du délai, anomalie de chronologie). Entrées non enregistrées :
 * délai du contrat (minimum légal), courriers de déclaration (aucun). La date de l'arrêté de catastrophe naturelle est un
 * champ de la fiche (décision du 30/11/2026, partie C, F54 : sinistres-arrete-catnat-ecran.test.tsx) ; vide : pas de
 * repère. Décision #699 : aucun délai entre étapes affiché par défaut.
 * Chronologie (controlerChronologieSinistre) signalée dans la synthèse dès l'ouverture, comme la maquette : la fiche ne
 * la montre qu'après un clic sur « Enregistrer ».
 */

vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return null
    },
}))

const AUJOURDHUI = '2026-06-04'

/** Fiche fictive : dégât des eaux déclaré trois jours après la survenance, expertise datée. */
const BASE: SaisieSinistre = {
  coproprieteId: 'copro-fictive',
  type: 'Dégât des eaux',
  phase: "Mission d'expertise",
  dateSurvenance: '2026-04-14',
  dateConnaissance: null,
  dateDeclaration: '2026-04-17',
  dateExpertise: '2026-05-04',
  dateRapport: null,
  dateReglement: null,
  dateCloture: null,
  partiesCommunesLesees: true,
  partiesCommunesResponsables: true,
  origine: 'Fuite sur colonne d’eau froide',
  lieu: 'Cage B, 3e étage',
  dommages: 'Plafond du palier',
  assurance: { compagnie: 'Assureur (fictif)', courtier: null, contrat: null, numeroSinistre: 'S-0000' },
  indemniteImmediateCentimes: 180_000,
  indemniteImmediateReglee: true,
  indemniteDiffereeCentimes: 64_000,
  indemniteDiffereeReglee: false,
  causesSupprimees: true,
  reparationsFaites: false,
}

const ETAPES = ['À déclarer', 'Déclaré', 'Expertise', 'Rapport', 'Réglé', 'Clos']

const fiche = (surcharge: Partial<SaisieSinistre> = {}): FicheSinistre => creerSinistre({ ...BASE, ...surcharge })

/** Repères de délai d'une fiche dont les dates de départ sont plausibles (null seulement pour une année improbable). */
function reperesDe(f: FicheSinistre) {
  const reperes = reperesDelaisSinistre(f)
  if (reperes === null) throw new Error('Repères attendus : dates de départ plausibles.')
  return reperes
}

/** Contrôle du délai tel que la synthèse le calcule : aucun courrier rattaché, aucune option enregistrée. */
const controle = (f: FicheSinistre) => controlerDelaiDeclaration({ id: 'fiche', fiche: f }, [], { aujourdhui: AUJOURDHUI })

function rendreSynthese(f: FicheSinistre) {
  render(<SyntheseSinistre fiche={f} aujourdhui={AUJOURDHUI} />)
  return screen.getByRole('region', { name: 'Synthèse' })
}

const etapes = (synthese: HTMLElement) =>
  within(within(synthese).getByRole('list', { name: 'Étapes du suivi' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
const etapeCourante = (synthese: HTMLElement) => synthese.querySelector('[aria-current="step"]')?.textContent
/** Bandeau des repères de délai (Alert du module) : le premier de la synthèse. */
const bandeau = (synthese: HTMLElement) => synthese.querySelector('.alert') as HTMLElement
/** Alertes de chronologie (Alert « warn » de la maquette), dans l'ordre. */
const alertesChronologie = (synthese: HTMLElement) =>
  Array.from(synthese.querySelectorAll('.alert.warn')).map((alerte) => alerte.textContent)

afterEach(() => cleanup())

describe('Synthèse — frise des étapes', () => {
  it('étape tirée de la date la plus avancée : rapport daté sans expertise → « Rapport »', () => {
    const f = fiche({ dateExpertise: null, dateRapport: '2026-05-20', phase: 'Relances' })
    expect(etapeSuiviSinistre(f)).toBe('rapport')
    const synthese = rendreSynthese(f)
    expect(etapes(synthese)).toEqual(ETAPES)
    expect(etapeCourante(synthese)).toBe('Rapport')
    expect(synthese.querySelectorAll('[aria-current="step"]')).toHaveLength(1)
    expect(synthese.textContent).toContain('Phase Gestéam : Relances · Statut : En cours')
  })

  it('sans date de suivi : « À déclarer » ; « Clos le » daté : « Clos », statut « Terminé »', () => {
    expect(etapeCourante(rendreSynthese(fiche({ dateDeclaration: null, dateExpertise: null, phase: 'Général' })))).toBe(
      'À déclarer',
    )
    cleanup()
    const close = rendreSynthese(fiche({ dateRapport: '2026-05-20', dateReglement: '2026-05-25', dateCloture: '2026-05-30' }))
    expect(etapeCourante(close)).toBe('Clos')
    expect(close.textContent).toContain('Statut : Terminé')
  })

  it('phase et statut sur la ligne de la frise, comme la maquette (décision du 19/11, #759, écart 24)', () => {
    const synthese = rendreSynthese(fiche())
    const frise = within(synthese).getByRole('list', { name: 'Étapes du suivi' })
    const phase = within(synthese).getByText(/^Phase Gestéam/)
    expect(phase.parentElement).toBe(frise.parentElement)
    // jsdom ne calcule pas la mise en page : on vérifie les propriétés qui la donnent. Dans la fiche (720 px), la frise
    // et la phase ne tiennent pas côte à côte à leur largeur naturelle : la phase prend la place qui reste à droite de
    // la frise, son texte passe à la ligne dans cette place, aligné à droite. Base de 165 px : s'il reste moins de
    // place (fiche plus étroite), la phase passe sous la frise, sur la largeur de la ligne, au lieu de se tasser dans
    // une colonne étroite (jusqu'à six lignes avec une base nulle).
    expect(phase).toHaveStyle({
      flexGrow: '1',
      flexShrink: '1',
      flexBasis: '165px',
      textAlign: 'right',
      marginLeft: 'auto',
    })
  })
})

describe('Synthèse — bouton « Replier » des blocs de la fiche (décision du 19/11, #759, point 12)', () => {
  it('ouverte par défaut ; « Replier » ne laisse que son titre ; repliée, le bouton dit « Déplier » et la rouvre', () => {
    const synthese = rendreSynthese(fiche())
    const bouton = within(synthese).getByRole('button', { name: 'Replier le bloc Synthèse' })
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    expect(bouton.textContent).toBe('Replier')
    const contenu = document.getElementById(bouton.getAttribute('aria-controls') as string)
    expect(contenu).toContainElement(within(synthese).getByRole('list', { name: 'Étapes du suivi' }))
    expect(contenu).toContainElement(bandeau(synthese))

    fireEvent.click(bouton)
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(bouton).toHaveAccessibleName('Déplier le bloc Synthèse')
    // WCAG 2.5.3 : le nom accessible contient le texte visible du bouton.
    expect(bouton.textContent).toBe('Déplier')
    expect(screen.getByRole('region', { name: 'Synthèse' })).toBe(synthese)
    expect(within(synthese).queryByRole('list', { name: 'Étapes du suivi' })).toBeNull()
    expect(synthese.querySelector('.alert')).toBeNull()
    expect(synthese.textContent).not.toContain('Phase Gestéam')

    fireEvent.click(bouton)
    expect(bouton).toHaveAccessibleName('Replier le bloc Synthèse')
    expect(etapes(synthese)).toEqual(ETAPES)
  })
})

describe('Synthèse — indemnités', () => {
  it('total, réglé et reste à recevoir (indemnitesSinistre)', () => {
    const synthese = rendreSynthese(fiche())
    expect(synthese.textContent).toContain(`Total : ${formatEurosCentimes(2440)}`)
    expect(synthese.textContent).toContain(`Réglé : ${formatEurosCentimes(1800)}`)
    expect(synthese.textContent).toContain(`Reste à recevoir : ${formatEurosCentimes(640)}`)
  })
})

describe('Synthèse — repères de délai, présentés comme des signaux', () => {
  it('survenance d’une année improbable (9998) : la synthèse s’affiche, sans repère ni prescription, avec le message du contrôle', () => {
    const f = fiche({ dateSurvenance: '9998-03-01', dateDeclaration: null, dateExpertise: null })
    expect(reperesDelaisSinistre(f)).toBeNull()
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte.querySelector('b')?.textContent).toBe(controle(f).message)
    expect(alerte.textContent).not.toContain('Prescription, repère indicatif')
    expect(alerte.textContent).toContain('Signal indicatif, jamais une déchéance')
  })

  it('déclaration dans le repère : information, avec la justification du repère', () => {
    const f = fiche()
    const { message, etat } = controle(f)
    expect(etat).toBe('dans_le_delai')
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte).toHaveClass('alert', 'info')
    expect(alerte.querySelector('b')?.textContent).toBe(message)
    expect(alerte.textContent).toContain(reperesDe(f).justificationDeclaration)
    expect(alerte.textContent).toContain('Signal indicatif, jamais une déchéance')
  })

  it('vol déclaré après le repère de 2 jours ouvrés : alerte de couleur rouille', () => {
    const f = fiche({ type: 'Vol', phase: 'Déclaration', dateSurvenance: '2026-05-05', dateDeclaration: '2026-05-12', dateExpertise: null })
    expect(controle(f).etat).toBe('tardive')
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte).toHaveClass('alert', 'rust')
    expect(alerte.querySelector('b')?.textContent).toBe('Déclaration du 12/05/2026, postérieure au repère indicatif du 07/05/2026.')
    expect(alerte.textContent).toContain('Connaissance du 05/05/2026 + 2 jours ouvrés')
    expect(alerte.textContent).toContain('Signal indicatif, jamais une déchéance')
  })

  it('sinistre non déclaré, repère dépassé : alerte de couleur rouille', () => {
    const f = fiche({ dateDeclaration: null, dateExpertise: null, phase: 'Général' })
    expect(controle(f).etat).toBe('delai_depasse')
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte).toHaveClass('rust')
    expect(alerte.querySelector('b')?.textContent).toBe('Sinistre non déclaré, repère indicatif du 21/04/2026 dépassé : déclarer sans attendre.')
  })

  it('dommages-ouvrage : « dès la connaissance », sans date au plus tard', () => {
    const f = fiche({ type: 'Dommages Ouvrage', dateDeclaration: null, dateExpertise: null, phase: 'Général' })
    expect(reperesDe(f).desLaConnaissance).toBe(true)
    expect(controle(f).etat).toBe('sans_repere')
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte).toHaveClass('info')
    expect(alerte.textContent).toContain('à déclarer dès la connaissance')
    expect(alerte.textContent).toContain('Pas de repère, à confirmer.')
    expect(alerte.textContent).not.toContain('au plus tard le')
  })

  it('catastrophe naturelle sans date d’arrêté : pas de repère, sans « repère à confirmer » qui renverrait à une date absente', () => {
    const f = fiche({ type: 'Catastrophes naturelles', dateDeclaration: null, dateExpertise: null, phase: 'Général' })
    const reperes = reperesDe(f)
    expect(reperes.declarationAConfirmer).not.toBeNull()
    expect(controle(f).etat).toBe('sans_repere')
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte.querySelector('b')?.textContent).toBe(controle(f).message)
    expect(alerte.textContent).toContain('Pas de repère.')
    // La raison « à confirmer » du domaine qualifie la date à cinq jours ouvrés de reperesDelaisSinistre, que la
    // synthèse ne montre pas pour ce type : le contrôle n'a pas de repère sans la date de l'arrêté.
    expect(alerte.textContent).not.toContain('Repère à confirmer')
    expect(alerte.textContent).not.toContain('au plus tard le')
    expect(alerte.textContent).toContain(controle(f).avertissement)
  })

  it('tempête, grêle, neige : le second délai du domaine (grêle, quatre jours) suit le rappel du droit commun', () => {
    const f = fiche({ type: 'Tempête, Grêles, Neiges' })
    expect(controle(f).avertissement).toContain(AVERTISSEMENT_GRELE)
    const texte = bandeau(rendreSynthese(f)).textContent ?? ''
    expect(texte).toContain(RAPPEL_DECLARATION_DES_CONNAISSANCE)
    expect(texte).toContain(AVERTISSEMENT_GRELE)
    expect(texte.indexOf(AVERTISSEMENT_GRELE)).toBeGreaterThan(texte.indexOf(RAPPEL_DECLARATION_DES_CONNAISSANCE))
    expect(texte).toContain(reperesDe(f).justificationDeclaration)
    cleanup()
    // Les autres types du droit commun n'ont pas ce second délai.
    expect(bandeau(rendreSynthese(fiche())).textContent).not.toContain(AVERTISSEMENT_GRELE)
  })

  it('vandalisme : un vol a pu y être rangé, repère à confirmer (2 jours ouvrés s’il y a eu vol)', () => {
    const f = fiche({ type: 'Vandalisme' })
    expect(reperesDe(f).volPossible).toBe(true)
    expect(bandeau(rendreSynthese(f)).textContent).toContain("Repère à confirmer : 2 jours ouvrés s'il y a eu vol.")
  })

  it('délai du contrat non enregistré : le repère est le minimum légal', () => {
    const f = fiche()
    expect(reperesDe(f).delaiDuContrat).toBe(false)
    expect(bandeau(rendreSynthese(f)).textContent).toContain('(minimum légal, C. assur. art. L. 113-2, 4°)')
  })

  it('droit commun : un fondement déjà cité sous la même forme par le rappel n’est pas redit entre parenthèses (décision du 19/11, #759, point 20)', () => {
    for (const type of ['Dégât des eaux', 'Vol', 'Tempête, Grêles, Neiges'] as const) {
      const f = fiche({ type })
      const { avertissement, fondements } = controle(f)
      expect(fondements.length).toBeGreaterThan(0)
      expect(fondements.every((fondement) => avertissement.includes(fondement))).toBe(true)
      const texte = bandeau(rendreSynthese(f)).textContent ?? ''
      expect(texte).toContain(avertissement)
      expect(texte).not.toContain(`${avertissement} (`)
      // Deux fois, sous la même forme : dans la justification du repère et dans le rappel (textes du domaine) ; la
      // parenthèse de l'écran ne le redit pas une troisième fois.
      for (const fondement of fondements) expect(texte.split(fondement)).toHaveLength(3)
      cleanup()
    }
  })

  it('une seule forme pour citer le code des assurances, « C. assur. art. L. … » (accord du 30/11/2026, #759, point 20)', () => {
    for (const type of ['Dégât des eaux', 'Vol', 'Vandalisme', 'Tempête, Grêles, Neiges', 'Dommages Ouvrage', 'Catastrophes naturelles', 'Loyers Impayés'] as const) {
      const texte = rendreSynthese(fiche({ type })).textContent ?? ''
      expect(texte).toMatch(/C\. assur\. art\. [LD]\. \d/)
      expect(texte).not.toMatch(/C\. assur\. [LRDA]\. ?\d/)
      cleanup()
    }
  })

  it('sous le titre « repère indicatif », la justification dit « repère au JJ/MM/AAAA », plus « au plus tard le » (accord du 30/11/2026, #759, point 19)', () => {
    const f = fiche({ dateDeclaration: null, dateExpertise: null, phase: 'Général', dateSurvenance: '2026-06-02' })
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte.querySelector('b')?.textContent).toBe('Sinistre à déclarer, repère indicatif au 09/06/2026.')
    expect(alerte.textContent).toContain('(minimum légal, C. assur. art. L. 113-2, 4°) : repère au 09/06/2026.')
    cleanup()
    for (const type of ['Dégât des eaux', 'Vol', 'Vandalisme', 'Tempête, Grêles, Neiges', 'Dommages Ouvrage', 'Catastrophes naturelles', 'Loyers Impayés'] as const) {
      expect(rendreSynthese(fiche({ type })).textContent).not.toContain('au plus tard le')
      cleanup()
    }
  })

  it('dommages-ouvrage, et catastrophe naturelle sans date d’arrêté : fondements absents du texte, ajoutés entre parenthèses', () => {
    for (const type of ['Dommages Ouvrage', 'Catastrophes naturelles'] as const) {
      const f = fiche({ type, dateDeclaration: null, dateExpertise: null, phase: 'Général' })
      const { avertissement, fondements } = controle(f)
      expect(fondements.some((fondement) => avertissement.includes(fondement))).toBe(false)
      expect(bandeau(rendreSynthese(f)).textContent).toContain(`${avertissement} (${fondements.join(' · ')})`)
      cleanup()
    }
  })

  it('prescription au plus tôt, présentée comme un repère ; garantie impayés : à confirmer', () => {
    const f = fiche({ type: 'Charges Impayées' })
    const reperes = reperesDe(f)
    const texte = rendreSynthese(f).textContent
    expect(texte).toContain(`Prescription, repère indicatif : ${reperes.justificationPrescription}`)
    expect(texte).toContain(`Prescription à confirmer : ${reperes.prescriptionAConfirmer}.`)
    expect(texte).toContain(`Repère à confirmer : ${reperes.declarationAConfirmer}.`)
  })

  it('aucun repère n’est présenté comme un délai légal ni comme une déchéance certaine', () => {
    for (const type of ['Dégât des eaux', 'Vol', 'Dommages Ouvrage', 'Catastrophes naturelles', 'Loyers Impayés'] as const) {
      const texte = rendreSynthese(fiche({ type })).textContent ?? ''
      expect(texte).not.toMatch(/délai légal/i)
      expect(texte).toContain('jamais une déchéance')
      cleanup()
    }
  })

  it('seul le message de l’état du délai est annoncé poliment, pas les textes de loi', () => {
    const f = fiche()
    const alerte = bandeau(rendreSynthese(f))
    const annonces = alerte.querySelectorAll('[aria-live="polite"]')
    expect(annonces).toHaveLength(1)
    expect(annonces[0].textContent).toBe(controle(f).message)
  })
})

describe('Synthèse — chronologie signalée, comme la maquette', () => {
  it('dates incohérentes : chaque anomalie de chronologie du domaine, en alerte, après le bandeau', () => {
    const f = fiche({ dateRapport: '2026-05-25', dateCloture: '2026-05-20' })
    const anomalies = controlerChronologieSinistre(f)
    expect(anomalies.length).toBeGreaterThan(0)
    const synthese = rendreSynthese(f)
    expect(alertesChronologie(synthese)).toEqual(anomalies.map((anomalie) => anomalie.message))
    expect(bandeau(synthese)).not.toHaveClass('warn')
    const premiere = synthese.querySelector('.alert.warn') as HTMLElement
    expect(bandeau(synthese).compareDocumentPosition(premiere) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('déclaration datée avant la survenance : « dans le repère » n’est jamais affiché sans le signal de chronologie', () => {
    const f = fiche({ dateDeclaration: '2026-04-01', dateExpertise: null })
    expect(controle(f).etat).toBe('dans_le_delai')
    const [anomalie] = controlerChronologieSinistre(f)
    expect(anomalie.champ).toBe('dateDeclaration')
    const synthese = rendreSynthese(f)
    expect(bandeau(synthese).querySelector('b')?.textContent).toBe(controle(f).message)
    expect(alertesChronologie(synthese)).toEqual([anomalie.message])
  })

  it('chronologie cohérente : aucune alerte de chronologie ; la zone des alertes, présente, est annoncée poliment', () => {
    const synthese = rendreSynthese(fiche())
    expect(alertesChronologie(synthese)).toEqual([])
    const zone = bandeau(synthese).nextElementSibling
    expect(zone).toHaveAttribute('aria-live', 'polite')
    expect(zone).toBeEmptyDOMElement()
    cleanup()
    const incoherente = rendreSynthese(fiche({ dateRapport: '2026-05-25', dateCloture: '2026-05-20' }))
    expect(incoherente.querySelector('.alert.warn')?.closest('[aria-live]')).toBe(bandeau(incoherente).nextElementSibling)
  })
})

// Une date CALCULÉE au-delà de l'an 9999 levait « Date ISO invalide » pendant le rendu de la fiche : ajouterMois et
// ajouterJours (dates.ts) rendent une année à cinq chiffres, que la relecture (decomposerDateIso) refuse.
// - Prescription = survenance + 24 mois : survenance en 9998 ou après.
// - Repère = connaissance + jours ouvrés : une connaissance de fin 9999, avec une survenance normale, suffisait.
// - Catastrophe naturelle : publication de l'arrêté + 30 jours, depuis une publication de décembre 9999.
// Corrigé dans le domaine par #757 (fusionnée le 20/11/2026) : une année après 2100 est une « année improbable », aucun
// repère ne se calcule depuis une telle date (accord du 30/11/2026, #759, point 15). Ce test remplace le rappel « à
// faire » gardé jusqu'à cette fusion.
describe('Synthèse — date calculée au-delà de l’an 9999 (#757 ; #759, point 15)', () => {
  const TYPES = ['Dégât des eaux', 'Vol', 'Vandalisme', 'Catastrophes naturelles', 'Loyers Impayés', 'Dommages Ouvrage'] as const
  const DEPARTS: readonly { cas: string; surcharge: Partial<SaisieSinistre>; datee: RegExp }[] = [
    { cas: 'survenance en 9998 (prescription en l’an 10000)', surcharge: { dateSurvenance: '9998-03-01' }, datee: /^Survenance datée du 01\/03\/9998/ },
    { cas: 'survenance du 31/12/9999', surcharge: { dateSurvenance: '9999-12-31' }, datee: /^Survenance datée du 31\/12\/9999/ },
    {
      cas: 'connaissance de fin 9999, survenance normale (repère en l’an 10000)',
      surcharge: { dateConnaissance: '9999-12-30' },
      datee: /^Connaissance datée du 30\/12\/9999/,
    },
  ]

  it.each(DEPARTS)('$cas : le domaine ne lève plus, la synthèse s’affiche sans repère ni prescription', ({ surcharge, datee }) => {
    for (const type of TYPES) {
      const f = fiche({ type, dateDeclaration: null, dateExpertise: null, phase: 'Général', ...surcharge })
      expect(() => reperesDelaisSinistre(f)).not.toThrow()
      expect(reperesDelaisSinistre(f)).toBeNull()
      expect(() => controle(f)).not.toThrow()
      expect(controle(f)).toMatchObject({ etat: 'sans_repere', declarationAuPlusTard: null })
      const synthese = rendreSynthese(f)
      expect(etapes(synthese)).toEqual(ETAPES)
      const alerte = bandeau(synthese)
      expect(alerte.querySelector('b')?.textContent).toBe(controle(f).message)
      // Dommages-ouvrage et catastrophe naturelle sans date d'arrêté n'ont déjà pas de repère : leur titre le dit.
      if (type !== 'Dommages Ouvrage' && type !== 'Catastrophes naturelles') {
        expect(controle(f).message).toMatch(datee)
        expect(controle(f).message).toMatch(/année improbable \(faute de frappe \?\)\. Pas de repère : corriger la date\.$/)
      }
      expect(alerte.textContent).not.toContain('Prescription, repère indicatif')
      expect(alerte.textContent).not.toMatch(/10000/)
      expect(alerte.textContent).toContain('jamais une déchéance')
      cleanup()
    }
  })

  it('catastrophe naturelle, arrêté publié en décembre 9999 (publication + 30 jours en l’an 10000) : même chose', () => {
    const f = fiche({ type: 'Catastrophes naturelles', dateDeclaration: null, dateExpertise: null, phase: 'Général', datePublicationArreteCatNat: '9999-12-15' })
    expect(() => reperesDelaisSinistre(f)).not.toThrow()
    expect(controle(f)).toMatchObject({ etat: 'sans_repere', declarationAuPlusTard: null })
    const alerte = bandeau(rendreSynthese(f))
    expect(alerte.querySelector('b')?.textContent).toBe(
      "Publication de l'arrêté datée du 15/12/9999 : année improbable (faute de frappe ?). Pas de repère : corriger la date.",
    )
    expect(alerte.textContent).not.toMatch(/10000/)
  })

  it('une date de suivi en 9999 ne lève pas non plus : aucun délai n’en part', () => {
    const f = fiche({ dateExpertise: '9999-12-31' })
    expect(() => rendreSynthese(f)).not.toThrow()
    expect(etapeCourante(screen.getByRole('region', { name: 'Synthèse' }))).toBe('Expertise')
  })
})

describe('Synthèse — délais entre étapes (décision #699)', () => {
  it('sans délai saisi par le cabinet : aucun délai affiché entre les étapes', () => {
    const synthese = rendreSynthese(fiche({ dateRapport: '2026-05-20' }))
    expect(etapes(synthese)).toEqual(ETAPES)
    expect(synthese.textContent).not.toMatch(/délai de gestion|délai entre/i)
  })
})

describe('Synthèse — calculée sur la saisie en cours du formulaire', () => {
  it('evaluerFicheSinistre rend la fiche lue, même quand une anomalie bloque l’enregistrement', () => {
    const incoherente = valeursDepuisFiche(fiche({ dateRapport: '2026-05-25', dateCloture: '2026-05-20' }))
    const evaluation = evaluerFicheSinistre(incoherente, { aujourdhui: AUJOURDHUI })
    expect(evaluation.saisie).toBeNull()
    expect(evaluation.fiche?.dateCloture).toBe('2026-05-20')
    expect(evaluerFicheSinistre({ ...incoherente, type: '' }, { aujourdhui: AUJOURDHUI }).fiche).toBeNull()
  })

  it('un montant en cours de frappe (« 1800, ») ne remplace pas le dernier montant lisible', () => {
    const derniers = { indemniteImmediate: '1800', indemniteDifferee: '640' }
    expect(retenirMontantLisible(derniers, 'indemniteImmediate', '1800,')).toBe(derniers)
    expect(retenirMontantLisible(derniers, 'indemniteImmediate', '1800,5')).toEqual({ ...derniers, indemniteImmediate: '1800,5' })
    expect(retenirMontantLisible(derniers, 'indemniteDifferee', '')).toEqual({ ...derniers, indemniteDifferee: '' })
  })

  it('fiche de la synthèse : montant illisible remplacé par le dernier lisible ; toujours nulle sans type', () => {
    const valeurs = { ...valeursDepuisFiche(fiche()), indemniteImmediate: '1800,' }
    const derniers = { indemniteImmediate: '1800', indemniteDifferee: '640' }
    expect(evaluerFicheSinistre(valeurs, { aujourdhui: AUJOURDHUI }).fiche).toBeNull()
    const lue = ficheDeSynthese(valeurs, derniers, { aujourdhui: AUJOURDHUI })
    expect(lue?.indemniteImmediateCentimes).toBe(180_000)
    expect(lue?.indemniteDiffereeCentimes).toBe(64_000)
    expect(ficheDeSynthese({ ...valeurs, type: '' }, derniers, { aujourdhui: AUJOURDHUI })).toBeNull()
    expect(ficheDeSynthese({ ...valeurs, dateSurvenance: '' }, derniers, { aujourdhui: AUJOURDHUI })).toBeNull()
  })
})

describe('Synthèse — dans la fiche sinistre (démonstration)', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
    useSelectionDossier.setState({ code: null, coproprietaireId: null })
  })

  function rendreEcran() {
    const push = vi.fn<ToastApi['push']>(() => undefined)
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <SinistresModule />
      </ToastContext.Provider>,
    )
  }
  const dialogue = () => screen.getByRole('dialog')
  const ouvrirDetails = (numero: string) => {
    const ligne = screen
      .queryAllByRole('row')
      .slice(1)
      .find((candidate) => candidate.textContent?.includes(numero))
    fireEvent.click(within(ligne as HTMLElement).getByRole('button', { name: 'Détails' }))
  }

  it('« Détails » : la synthèse est en tête de la fiche, avant les neuf blocs', () => {
    rendreEcran()
    ouvrirDetails('TL.00009')
    const regions = within(dialogue())
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-label'))
    expect(regions[0]).toBe('Synthèse')
    expect(regions).toHaveLength(10)
    expect(etapeCourante(within(dialogue()).getByRole('region', { name: 'Synthèse' }))).toBe('Expertise')
  })

  it('« Détails » : la synthèse a le bouton « Replier » des neuf autres blocs ; repliée, elle dit « Déplier », eux « Compléter »', () => {
    rendreEcran()
    ouvrirDetails('TL.00009')
    const boite = within(dialogue())
    const regions = boite.getAllByRole('region')
    expect(regions).toHaveLength(10)
    for (const region of regions)
      expect(within(region).getByRole('button', { name: `Replier le bloc ${region.getAttribute('aria-label')}` })).toHaveAttribute(
        'aria-expanded',
        'true',
      )
    fireEvent.click(boite.getByRole('button', { name: 'Replier le bloc Synthèse' }))
    fireEvent.click(boite.getByRole('button', { name: 'Replier le bloc Indemnités' }))
    expect(boite.getByRole('button', { name: 'Déplier le bloc Synthèse' })).toHaveAttribute('aria-expanded', 'false')
    expect(boite.getByRole('button', { name: 'Compléter le bloc Indemnités' })).toHaveAttribute('aria-expanded', 'false')
    // Repliée, la synthèse le reste pendant la saisie : seul le bouton la rouvre.
    fireEvent.change(boite.getByLabelText('Déclaration'), { target: { value: '2026-05-04' } })
    expect(within(boite.getByRole('region', { name: 'Synthèse' })).queryByRole('list', { name: 'Étapes du suivi' })).toBeNull()
  })

  it('déclaration : aucune synthèse tant que le type et la survenance manquent, puis elle apparaît', () => {
    rendreEcran()
    fireEvent.click(screen.getByRole('button', { name: /Déclarer un sinistre/ }))
    const boite = within(dialogue())
    expect(boite.queryByRole('region', { name: 'Synthèse' })).toBeNull()
    fireEvent.change(boite.getByRole('combobox', { name: 'Type de sinistre' }), { target: { value: 'Vol' } })
    fireEvent.change(boite.getByLabelText(/^Sinistre \(survenance\)/), { target: { value: '2026-06-02' } })
    const synthese = boite.getByRole('region', { name: 'Synthèse' })
    expect(etapeCourante(synthese)).toBe('À déclarer')
    expect(bandeau(synthese).querySelector('b')?.textContent).toMatch(/^Sinistre à déclarer, repère indicatif au /)
  })

  it('« Détails », tous les blocs ouverts : une survenance tapée en 9998, puis une connaissance de fin 9999, ne font plus planter la fiche (#757)', () => {
    rendreEcran()
    ouvrirDetails('TL.00009')
    const boite = within(dialogue())
    const titre = () => bandeau(boite.getByRole('region', { name: 'Synthèse' })).querySelector('b')?.textContent
    const survenance = boite.getByLabelText(/^Sinistre \(survenance\)/)
    const initiale = (survenance as HTMLInputElement).value
    fireEvent.change(survenance, { target: { value: '9998-03-01' } })
    expect(titre()).toMatch(/^Survenance datée du 01\/03\/9998 : année improbable/)
    // La fiche reste affichée, avec ses neuf blocs et le bloc Suivi (suggestion de forclusion : aucune).
    expect(boite.getAllByRole('region')).toHaveLength(10)
    expect(boite.getByLabelText('Forclusion')).toBeInTheDocument()
    fireEvent.change(survenance, { target: { value: initiale } })
    fireEvent.change(boite.getByLabelText(/^Connaissance/), { target: { value: '9999-12-30' } })
    expect(titre()).toMatch(/^Connaissance datée du 30\/12\/9999 : année improbable/)
    expect(boite.getAllByRole('region')).toHaveLength(10)
  })

  it('une date de déclaration modifiée change aussitôt l’état du délai, annoncé poliment', () => {
    rendreEcran()
    ouvrirDetails('TL.00009')
    const boite = within(dialogue())
    const synthese = () => boite.getByRole('region', { name: 'Synthèse' })
    const annonce = () => bandeau(synthese()).querySelector('[aria-live="polite"]')
    expect(bandeau(synthese())).toHaveClass('info')
    const avant = annonce()
    fireEvent.change(boite.getByLabelText('Déclaration'), { target: { value: '2026-05-04' } })
    expect(bandeau(synthese())).toHaveClass('rust')
    expect(bandeau(synthese()).querySelector('b')?.textContent).toMatch(/^Déclaration du 04\/05\/2026, postérieure au repère indicatif/)
    // Même zone annoncée, texte remplacé : le lecteur d'écran entend le nouvel état.
    expect(annonce()).toBe(avant)
    expect(annonce()?.textContent).toMatch(/^Déclaration du 04\/05\/2026, postérieure au repère indicatif/)
  })

  it('déclaration datée avant la survenance : la chronologie est signalée dans la synthèse avant tout « Enregistrer »', () => {
    rendreEcran()
    ouvrirDetails('TL.00009')
    const boite = within(dialogue())
    fireEvent.change(boite.getByLabelText('Déclaration'), { target: { value: '2026-04-01' } })
    const synthese = boite.getByRole('region', { name: 'Synthèse' })
    expect(alertesChronologie(synthese)).toEqual(['Déclaration datée avant une étape qui doit la précéder.'])
    // Le résumé des erreurs n'apparaît qu'après un clic sur « Enregistrer » : la synthèse est alors seule à le dire.
    expect(boite.queryByRole('group', { name: 'Erreurs de la fiche' })).toBeNull()
  })

  it('taper « 1800, » dans « Indemnité immédiate » ne retire pas la synthèse, qui garde le dernier montant lisible', () => {
    rendreEcran()
    ouvrirDetails('TL.00009')
    const boite = within(dialogue())
    const synthese = () => boite.getByRole('region', { name: 'Synthèse' })
    fireEvent.change(boite.getByLabelText(/^Indemnité différée/), { target: { value: '0' } })
    const immediate = boite.getByLabelText(/^Indemnité immédiate/)
    fireEvent.change(immediate, { target: { value: '1800' } })
    expect(synthese().textContent).toContain(`Total : ${formatEurosCentimes(1800)}`)
    fireEvent.change(immediate, { target: { value: '1800,' } })
    expect(synthese().textContent).toContain(`Total : ${formatEurosCentimes(1800)}`)
    fireEvent.change(immediate, { target: { value: '1800,5' } })
    expect(synthese().textContent).toContain(`Total : ${formatEurosCentimes(1800.5)}`)
    // Le type effacé, la synthèse disparaît : plus rien à lire.
    fireEvent.change(boite.getByRole('combobox', { name: 'Type de sinistre' }), { target: { value: '' } })
    expect(boite.queryByRole('region', { name: 'Synthèse' })).toBeNull()
  })
})
