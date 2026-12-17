import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  AUJOURDHUI,
  chargerModules,
  compter,
  copro,
  dechargerModules,
  ecrireVirement,
  installerBase,
  m,
  panneau,
  rendreEcran,
  segment,
  texteDe,
} from './aide-encaissements-ecran'

/**
 * Écran « Encaissements » EN MODE DONNÉES RÉELLES, en brouillon (décision du 17/12/2026 du responsable du projet) :
 * paiement d'un copropriétaire, rejet de la banque, annulation d'une pièce pour erreur de saisie, avec un aperçu avant
 * chaque écriture, sur la base locale. Numéro 512 et journal : numérotation PROVISOIRE (qenc-04, option A). Mise en
 * place et données fictives : aide-encaissements-ecran.ts.
 */

beforeAll(chargerModules, 60_000)
afterAll(dechargerModules)
afterEach(() => cleanup())

const eur = (centimes: number): string => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(centimes / 100)
const lignesDuTableau = () => within(panneau('Encaissements du syndicat')).getAllByRole('row').slice(1)
const kpi = (libelle: string): string => texteDe(screen.getByText(libelle, { selector: '.kpi .lbl' }).closest('.kpi')?.querySelector('.num'))

describe('Encaissements — écran réel', () => {
  it('sans copropriété choisie : « Aucune copropriété choisie. »', async () => {
    await installerBase()
    m().useSelectionDossier.setState({ code: null, coproprietaireId: null })
    await rendreEcran()
    expect(screen.getByRole('heading', { level: 1, name: 'Encaissements' })).toBeTruthy()
    expect(screen.getByText('Aucune copropriété choisie.')).toBeTruthy()
    expect((screen.getByRole('button', { name: /Saisir un encaissement/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('en-tête et indicateurs', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    expect(screen.getByText('Comptabilité & finances').className).toBe('eyebrow')
    expect(screen.getByRole('heading', { level: 1, name: 'Encaissements' })).toBeTruthy()
    expect(segment()).toBe('ACAC')
    const { formatEurosCentimes } = await import('@/lib/administrateur-judiciaire/domain/format')
    expect(kpi('Encaissé sur l’exercice')).toBe(formatEurosCentimes(270))
    // Appelé : 600,00 + 1 000,01 + 50,00 ; réglé : 270,00. Aucun compte créditeur.
    expect(kpi('Soldes débiteurs')).toBe(formatEurosCentimes(1380.01))
    expect(kpi('Soldes créditeurs')).toBe(formatEurosCentimes(0))
    expect(kpi('Comptes en écart')).toBe('0')
    expect((screen.getByRole('button', { name: /Saisir un encaissement/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('compte qui reçoit les paiements', async () => {
    await installerBase()
    await rendreEcran()
    const texte = texteDe(panneau('Compte qui reçoit les paiements'))
    expect(texte).toContain('Compte courant b1 (fictif)')
    expect(texte).toContain('FR14 2004 1010 0505 0001 3M02 606')
    expect(within(panneau('Compte qui reçoit les paiements')).getByText('Compte 512 et journal (numérotation provisoire) : ACAC.51200.00000.0 · B1')).toBeTruthy()
  })

  it('mode compte centralisateur : motif affiché, « Saisir un encaissement » désactivé', async () => {
    await installerBase({ mode: 'centralisateur_cabinet' })
    await rendreEcran()
    expect(texteDe(panneau('Compte qui reçoit les paiements'))).toContain(
      'Sous-compte du compte centralisateur du cabinet : numéro de compte 512 et code de journal pas encore arrêtés pour cette nature de compte. Encaissement impossible pour l’instant.',
    )
    expect((screen.getByRole('button', { name: /Saisir un encaissement/ }) as HTMLButtonElement).disabled).toBe(true)
    for (const bouton of within(panneau('Comptes copropriétaires')).getAllByRole('button', { name: 'Encaisser' })) expect((bouton as HTMLButtonElement).disabled).toBe(true)
  })

  it('compte au solde repris dû : son motif s’affiche, sa saisie est désactivée', async () => {
    await installerBase({ reprise: true })
    await rendreEcran()
    const comptes = within(panneau('Comptes copropriétaires'))
    const lignes = comptes.getAllByRole('row').slice(1)
    expect(lignes).toHaveLength(3)
    const motif = `Solde repris de ${eur(12_000)} dû sur l’ancienne fiche (relevé du 01/11/2026), sans écriture au compte : encaissement refusé tant que ce solde n’est pas écrit.`
    expect(texteDe(lignes[1])).toContain(motif)
    const boutons = lignes.map((l) => within(l).getByRole('button', { name: 'Encaisser' }) as HTMLButtonElement)
    expect(boutons.map((b) => b.disabled)).toEqual([false, true, false])
    expect(boutons[1].title).toBe(motif)
    // Le solde repris n'est pas additionné aux soldes : il se lit compte par compte.
    expect(texteDe(lignes[0])).toContain(eur(27_000 + 45_001 + 2_250))
  })

  it('tableau « Encaissements du syndicat »', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-10', 'enc-1')
    await ecrireVirement('c1', 10_000, '2027-01-15', 'enc-2')
    await m().encaissementsDb.annulerEncaissementEcrit(copro().id, 'enc-2', { date: '2027-01-18', motif: 'Virement retourné', piece: 'AVIS-1', aujourdhui: AUJOURDHUI })
    await rendreEcran()
    const tableau = within(panneau('Encaissements du syndicat'))
    expect(tableau.getByRole('table', { name: 'Encaissements du syndicat' })).toBeTruthy()
    expect(tableau.getAllByRole('columnheader').map(texteDe)).toEqual(['Date', 'Pièce n°', 'Compte', 'Mode et n°', 'Montant', 'Imputé', 'Reste à imputer', 'Statut', 'Réimputé', 'Actions'])
    const [premiere, seconde] = lignesDuTableau()
    expect(within(premiere).getAllByRole('cell').slice(0, 9).map(texteDe)).toEqual(['10/01/2027', '3', '00001 · Copropriétaire 1 (fictif)', 'Virement · VIR-enc-1', eur(27_000), eur(27_000), eur(0), 'Enregistré', '—'])
    expect(texteDe(within(seconde).getAllByRole('cell')[7])).toBe('Annulé (rejet de la banque)')
    for (const nom of ['Détail', 'Rejet de la banque', 'Annuler la pièce pour erreur de saisie']) {
      const bouton = within(premiere).getByRole('button', { name: nom }) as HTMLButtonElement
      expect(bouton.disabled, nom).toBe(false)
      expect(bouton.className, nom).toBe('btn ghost sm')
    }
    // Action impossible : désactivée, sa raison en infobulle.
    const rejet = within(seconde).getByRole('button', { name: 'Rejet de la banque' }) as HTMLButtonElement
    expect(rejet.disabled).toBe(true)
    expect(rejet.title).toBe('Déjà annulé le 18/01/2027 (Virement retourné).')
    const erreur = within(seconde).getByRole('button', { name: 'Annuler la pièce pour erreur de saisie' }) as HTMLButtonElement
    expect(erreur.disabled).toBe(true)
    expect(erreur.title).toBe('Un encaissement de la pièce n° 4 est déjà annulé : la pièce ne se contre-passe plus entière.')
    expect((within(seconde).getByRole('button', { name: 'Détail' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('sans encaissement : « Aucun encaissement saisi pour ce syndicat. »', async () => {
    await installerBase()
    await rendreEcran()
    expect(within(panneau('Encaissements du syndicat')).getByText('Aucun encaissement saisi pour ce syndicat.')).toBeTruthy()
    expect(within(panneau('Encaissements du syndicat')).queryByRole('table')).toBeNull()
  })

  it('l’affichage n’écrit rien', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    const avant = await compter()
    await rendreEcran()
    await waitFor(() => expect(lignesDuTableau()).toHaveLength(1))
    expect(await compter()).toEqual(avant)
  })
})
