import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  AUJOURDHUI,
  chargerModules,
  cliquerEtAttendre,
  compter,
  copro,
  dechargerModules,
  dernierToast,
  dialogue,
  ecrireVirement,
  installerBase,
  m,
  panneau,
  patienter,
  rendreEcran,
  retirerLExercice2027,
  saisir,
  segment,
  texteDe,
  vendreLeLot1,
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
const kpi = (libelle: string, partie = '.num'): string => texteDe(screen.getByText(libelle, { selector: '.kpi .lbl' }).closest('.kpi')?.querySelector(partie))
const boutonDetail = (rang: number) => within(lignesDuTableau()[rang]).getByRole('button', { name: 'Détail' })
/** Refus de la couche de données quand un avertissement de réimputation n'est pas confirmé (choix par défaut enc-24 B). */
const NON_CONFIRMEE = "Réimputation avec avertissement, non confirmée : rien n'est écrit. Lire l'avertissement dans l'aperçu, puis le confirmer."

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
    // Ce que les deux soldes ne comptent pas est dit sous l'indicateur (rien n'est additionné).
    expect(['Soldes débiteurs', 'Soldes créditeurs'].map((libelle) => kpi(libelle, '.sub'))).toEqual(['Hors comptes en écart et soldes repris', 'Hors comptes en écart et soldes repris'])
    expect((screen.getByRole('button', { name: /Saisir un encaissement/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('compte qui reçoit les paiements', async () => {
    await installerBase()
    await rendreEcran()
    const texte = texteDe(panneau('Compte qui reçoit les paiements'))
    expect(texte).toContain('Compte courant b1 (fictif)')
    expect(texte).toContain('FR14 2004 1010 0505 0001 3M02 606')
    // Aucun paiement encore reçu sur ce compte : le numéro est une proposition, que le premier paiement rendra définitive.
    expect(
      within(panneau('Compte qui reçoit les paiements')).getByText(
        'Compte 512 et journal proposés (numérotation provisoire) : ACAC.51200.00000.0 · B1. Ils deviennent définitifs au premier paiement enregistré.',
      ),
    ).toBeTruthy()
  })

  it('compte qui a déjà reçu un paiement : numéro et journal dits définitifs', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    expect(
      within(panneau('Compte qui reçoit les paiements')).getByText(
        'Compte 512 et journal (numérotation provisoire) : ACAC.51200.00000.0 · B1, définitifs depuis le premier paiement enregistré.',
      ),
    ).toBeTruthy()
  })

  it('mode compte centralisateur (enc-04 A) : motif affiché, « Saisir un encaissement » désactivé', async () => {
    await installerBase({ mode: 'centralisateur_cabinet' })
    await rendreEcran()
    expect(texteDe(panneau('Compte qui reçoit les paiements'))).toContain('Mode « Compte centralisateur du cabinet, sous-compte par mandat » : encaissement bloqué dans ce mode pour l’instant.')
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
    // Le motif se lit dans la colonne « Encaissement », pas dans une infobulle ; la pastille garde sa largeur sur la fiche du téléphone.
    expect(boutons.map((b) => b.title)).toEqual(['', '', ''])
    expect(lignes.map((l) => l.querySelector('.pill')?.parentElement?.className)).toEqual(['vfx-fiche-valeur', 'vfx-fiche-valeur', 'vfx-fiche-valeur'])
    // Le solde repris n'est pas additionné aux soldes : il se lit compte par compte.
    expect(texteDe(lignes[0])).toContain(eur(27_000 + 45_001 + 2_250))
  })

  it('aucun compte ne peut encaisser (tous au solde repris dû) : « Saisir un encaissement » désactivé', async () => {
    await installerBase({ reprise: true })
    for (const id of ['c1', 'c3'])
      await m().ajDb.comptesCoproprietaires.update(id, { reprise: { coproprietaireId: `f-${id}`, soldeDuCentimes: 5_000, statutFiche: 'Impayé', releveLe: '2026-11-01' } })
    await rendreEcran()
    // Un compte bancaire reçoit bien les paiements : seuls les comptes copropriétaires empêchent la saisie.
    expect(texteDe(panneau('Compte qui reçoit les paiements'))).toContain('ACAC.51200.00000.0 · B1')
    const encaisser = within(panneau('Comptes copropriétaires')).getAllByRole('button', { name: 'Encaisser' }) as HTMLButtonElement[]
    expect(encaisser.map((b) => b.disabled)).toEqual([true, true, true])
    expect((screen.getByRole('button', { name: /Saisir un encaissement/ }) as HTMLButtonElement).disabled).toBe(true)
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
    // Action impossible : désactivée, sa raison écrite en texte juste sous son bouton et reliée à lui (aria-describedby) ;
    // un bouton désactivé ne prend pas le focus et ne montre aucune infobulle au toucher. La raison ne répète pas le nom
    // du bouton qu'elle suit : elle tient en moins de lignes dans la colonne.
    const rejet = within(seconde).getByRole('button', { name: 'Rejet de la banque' }) as HTMLButtonElement
    expect(rejet.disabled).toBe(true)
    expect(rejet.title).toBe('')
    expect(texteDe(raisonSous(rejet))).toBe('Déjà annulé le 18/01/2027 (Virement retourné).')
    const erreur = within(seconde).getByRole('button', { name: 'Annuler la pièce pour erreur de saisie' }) as HTMLButtonElement
    expect(erreur.disabled).toBe(true)
    expect(erreur.title).toBe('')
    expect(texteDe(raisonSous(erreur))).toBe('Un encaissement de la pièce n° 4 est déjà annulé : la pièce ne se contre-passe plus entière.')
    expect(raisonSous(rejet)?.id).not.toBe(raisonSous(erreur)?.id)
    expect(within(seconde).queryByText(/impossible\./)).toBeNull()
    // Action possible : aucune raison, rien à relier.
    expect(within(premiere).getAllByRole('button').map((b) => b.getAttribute('aria-describedby'))).toEqual([null, null, null])
    expect(within(premiere).getAllByRole('cell')[9].querySelector('p')).toBeNull()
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

const bouton = (nom: string | RegExp) => dialogue().getByRole('button', { name: nom }) as HTMLButtonElement
/** Raison d'une action impossible : l'élément qui suit le bouton, et celui que son aria-describedby désigne (null sinon). */
function raisonSous(bouton: HTMLElement): HTMLElement | null {
  const id = bouton.getAttribute('aria-describedby')
  const suivant = bouton.nextElementSibling as HTMLElement | null
  return id !== null && suivant?.id === id ? suivant : null
}

const alertes = (): string[] => Array.from(screen.getAllByRole('dialog').at(-1)?.querySelectorAll('.alert') ?? []).map(texteDe)

/** Ouvre « Saisir un encaissement » et remplit la date, le compte, le montant, le mode et le numéro. */
async function ouvrirLaSaisie(champs: { date?: string; compte?: string; montant?: string; mode?: string; numero?: string } = {}) {
  await cliquerEtAttendre(/Saisir un encaissement/)
  expect(dialogue().getByRole('heading', { name: 'Saisir un encaissement' })).toBeTruthy()
  const { date = '2027-01-15', compte = 'c1', montant = '270,00', mode = 'Virement', numero = 'VIR-0001' } = champs
  saisir('Date', date)
  saisir('Compte copropriétaire', compte)
  saisir('Montant', montant)
  saisir('Mode', mode)
  saisir('N°', numero)
}

const voirLApercu = () => cliquerEtAttendre('Voir l’aperçu')
const apercuAffiche = () => waitFor(() => expect(dialogue().getByRole('table', { name: 'Imputation proposée' })).toBeTruthy())

describe('Encaissements — saisir un encaissement', () => {
  it('champs de la fenêtre, dans l’ordre', async () => {
    await installerBase({ reprise: true })
    await rendreEcran()
    await cliquerEtAttendre(/Saisir un encaissement/)
    const fenetre = screen.getByRole('dialog')
    expect(Array.from(fenetre.querySelectorAll('label')).map(texteDe)).toEqual([
      'Date',
      'Compte copropriétaire',
      'Montant',
      'Mode',
      'N°',
      'Banque émettrice',
      'Libellé',
      'Payeur',
      'Reliquat sur les appels à venir, à la demande du copropriétaire',
    ])
    // Téléphone : « Date » et « Compte copropriétaire » sur toute la largeur de la fenêtre (classe field-full, comme la
    // fenêtre « Nouvel appel de fonds »), la liste du compte n'est plus coupée à 375 px ; les autres champs restent par deux.
    expect(Array.from(fenetre.querySelectorAll('.field.field-full label')).map(texteDe)).toEqual(['Date', 'Compte copropriétaire'])
    // Décision du 20/11/2026 (F111) : la date de l'encaissement est celle de l'opération, pas celle écrite sur le chèque.
    expect(texteDe(fenetre.querySelector('#encaissement-date')?.closest('.field')?.querySelector('.field-hint'))).toBe('Date de l’opération sur le relevé ; pour un chèque, date de la remise')
    // Zone annoncée aux lecteurs d'écran, présente avant tout aperçu.
    expect(fenetre.querySelector('[aria-live="polite"]')).not.toBeNull()
    expect((dialogue().getByLabelText('Date') as HTMLInputElement).value).toBe(AUJOURDHUI)
    expect(Array.from((dialogue().getByLabelText('Mode') as HTMLSelectElement).options).map((o) => o.textContent)).toEqual(['Chèque', 'Virement', 'Prélèvement', 'TIP'])
    // Compte que l'écriture refuserait : option désactivée, avec son motif.
    const options = Array.from((dialogue().getByLabelText('Compte copropriétaire') as HTMLSelectElement).options)
    expect(options.map((o) => [o.value, o.disabled])).toEqual([
      ['', false],
      ['c1', false],
      ['c2', true],
      ['c3', false],
    ])
    expect(options[2].textContent).toMatch(/^00002 · Copropriétaire 2 \(fictif\) — Solde repris de /)
    expect(bouton('Valider').disabled).toBe(true)
  })

  it('aperçu puis validation', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie()
    const avant = await compter()
    await voirLApercu()
    await apercuAffiche()
    const lignes = within(dialogue().getByRole('table', { name: 'Imputation proposée' })).getAllByRole('row').slice(1)
    expect(lignes.map((l) => within(l).getAllByRole('cell').map(texteDe))).toEqual([['Provisions T4 2026 · lot 1', '01/10/2026', eur(27_000)]])
    expect(texteDe(screen.getByRole('dialog'))).toContain(`Reste à imputer : ${eur(0)}`)
    expect(dialogue().getByText('Pièce n° 3, si rien d’autre ne s’écrit entre-temps.')).toBeTruthy()
    // Premier paiement du compte bancaire : l'aperçu prévient que « Valider » rend le numéro définitif.
    expect(
      dialogue().getByText(
        'Compte 512 et journal (numérotation provisoire) : ACAC.51200.00000.0 · B1. Premier paiement reçu sur ce compte bancaire : « Valider » rend ce numéro et ce journal définitifs.',
      ),
    ).toBeTruthy()
    expect(dialogue().getByRole('table', { name: 'Imputation proposée' }).closest('[aria-live="polite"]')).not.toBeNull()
    expect(await compter()).toEqual(avant)
    expect(bouton('Valider').disabled).toBe(false)
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Encaissement enregistré', desc: 'Pièce n° 3' }))
    expect(await compter()).toMatchObject({ pieces: avant.pieces + 1, encaissements: avant.encaissements + 1 })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(lignesDuTableau()).toHaveLength(1))
    const [ecrit] = await m().ajDb.encaissements.toArray()
    expect(ecrit).toMatchObject({ compteId: 'c1', date: '2027-01-15', montantCentimes: 27_000, journal: { code: 'B1', banqueId: 'b1', compteEncaissement: 'ACAC.51200.00000.0' }, piece: { mode: 'Virement', numero: 'VIR-0001' } })
  })

  it('le toast reprend le numéro écrit', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie()
    await voirLApercu()
    await apercuAffiche()
    expect(dialogue().getByText(/^Pièce n° 3,/)).toBeTruthy()
    // Une autre pièce s'écrit entre l'aperçu et la validation : elle prend le n° 3.
    await ecrireVirement('c2', 1_000, '2027-01-15', 'enc-autre')
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', desc: 'Pièce n° 4' }))
  })

  it('aperçu refusé : message de la couche de données, rien n’est écrit', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ mode: 'Chèque', numero: '' })
    const avant = await compter()
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toContain('Chèque : numéro du chèque attendu (référence du paiement, arrêté du 14 mars 2005, art. 4).')
    expect(screen.getByRole('dialog').querySelector('.alert')?.closest('[aria-live="polite"]')).not.toBeNull()
    expect(dialogue().queryByRole('table', { name: 'Imputation proposée' })).toBeNull()
    expect(dialogue().queryByRole('button', { name: 'Ouvrir l’exercice' })).toBeNull()
    expect(bouton('Valider').disabled).toBe(true)
    expect(await compter()).toEqual(avant)
  })

  it('montant illisible : pas d’aperçu', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ montant: '12,345' })
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toContain('Montant illisible : en euros, au centime près (ex. 1\u00A0250,00).')
    expect(dialogue().queryByRole('table', { name: 'Imputation proposée' })).toBeNull()
    expect(bouton('Valider').disabled).toBe(true)
  })

  it('montant illisible et date hors des exercices : pas de « Ouvrir l’exercice » (enc-40 A : seulement après un refus de l’aperçu)', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2025-06-30', montant: '12,345' })
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toContain('Montant illisible')
    expect(dialogue().queryByRole('button', { name: 'Ouvrir l’exercice' })).toBeNull()
  })

  it('« Ouvrir l’exercice » refusé par la couche de données : message affiché mot pour mot, la fenêtre reste ouverte', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2025-06-30' })
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    await cliquerEtAttendre('Ouvrir l’exercice')
    const attendu = await m()
      .appelsDb.ouvrirExercice(copro().id, { ouverture: '2025-01-01', cloture: '2025-03-31', encaissement: { date: '2025-06-30', jour: 'encaissement' } })
      .then(
        () => 'exercice ouvert',
        (erreur: Error) => erreur.message,
      )
    expect(attendu).toMatch(/^L'exercice du 01\/01\/2025 au 31\/03\/2025 ne comprend pas /)
    const avant = await compter()
    saisir('Clôture', '2025-03-31')
    await cliquerEtAttendre('Enregistrer')
    await waitFor(() => expect(alertes()).toContain(`Exercice non ouvert${attendu}`))
    expect(await compter()).toEqual(avant)
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    expect(bouton('Enregistrer').disabled).toBe(false)
  })

  it('date hors des exercices : refus, puis « Ouvrir l’exercice » proposé sur douze mois', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2025-06-30' })
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toMatch(/Encaissement daté du 30\/06\/2025 : hors des exercices du syndicat ouverts dans VitFix/)
    const exercicesAvant = await m().ajDb.exercices.count()
    await cliquerEtAttendre('Ouvrir l’exercice')
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    expect(dialogue().getByRole('heading', { name: 'Ouvrir l’exercice' })).toBeTruthy()
    expect(dialogue().getByText(/^L’encaissement daté du 30\/06\/2025 doit y être compris/)).toBeTruthy()
    expect((dialogue().getByLabelText('Ouverture') as HTMLInputElement).value).toBe('2025-01-01')
    expect((dialogue().getByLabelText('Clôture') as HTMLInputElement).value).toBe('2025-12-31')
    // Téléphone : les deux dates l'une sous l'autre (classe field-full) ; côte à côte, elles rendaient la fenêtre plus large
    // qu'un écran de 320 px, le bouton de fermeture hors de l'écran.
    const fenetreExercice = screen.getAllByRole('dialog').at(-1) as HTMLElement
    expect(Array.from(fenetreExercice.querySelectorAll('.field.field-full label')).map(texteDe)).toEqual(['Ouverture', 'Clôture'])
    expect(alertes()).toEqual([])
    // Bornes changées : les deux avertissements, sans rien bloquer.
    saisir('Clôture', '2025-09-30')
    expect(alertes()).toHaveLength(2)
    expect(alertes()[0]).toContain('Exercice du 01/01/2025 au 30/09/2025 : l’exercice du syndicat couvre douze mois (décret n° 2005-240 du 14 mars 2005, art. 5).')
    expect(alertes()[1]).toContain('Bornes changées : l’exercice proposé allait du 01/01/2025 au 31/12/2025, calé sur la date de clôture des exercices déjà ouverts du syndicat. À vérifier avant d’ouvrir l’exercice.')
    saisir('Clôture', '2025-12-31')
    expect(alertes()).toEqual([])
    await cliquerEtAttendre('Enregistrer')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Exercice ouvert' }))
    expect(await m().ajDb.exercices.count()).toBe(exercicesAvant + 1)
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    // Le refus n'est plus affiché ; un nouvel aperçu est accepté.
    await waitFor(() => expect(alertes()).toEqual([]))
    // « Ouvrir l'exercice » a disparu avec le refus : le focus revient dans la fenêtre, sur « Voir l'aperçu ».
    expect(document.activeElement).toBe(bouton('Voir l’aperçu'))
    await voirLApercu()
    await apercuAffiche()
    expect(bouton('Valider').disabled).toBe(false)
  })

  it('date à venir : refus, sans « Ouvrir l’exercice » (ouvrir un exercice ne lèverait pas ce refus)', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2028-03-10' })
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toMatch(/Encaissement refusé : corriger la date\./)
    expect(dialogue().queryByRole('button', { name: 'Ouvrir l’exercice' })).toBeNull()
  })

  it('paiement saisi en retard : avant et après montrés, réimputation écrite seulement à la validation (enc-22 B)', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-janvier')
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2026-12-20', montant: '200,00', mode: 'Chèque', numero: '0001234' })
    await voirLApercu()
    await apercuAffiche()
    const fenetre = texteDe(screen.getByRole('dialog'))
    expect(fenetre).toContain('Paiement saisi en retard')
    expect(fenetre).toContain('Encaissement du 15/01/2027, pièce n° 3')
    expect(fenetre).toContain('pièce de reclassement n° 5')
    const avantApres = within(dialogue().getByRole('table', { name: /^Imputation avant et après, / })).getAllByRole('row').slice(1)
    expect(avantApres.map((l) => within(l).getAllByRole('cell').map(texteDe))).toEqual([
      ['Provisions T4 2026 · lot 1 · 01/10/2026', eur(27_000), eur(7_000)],
      ['Provisions T1 2027 · lot 1 · 01/01/2027', '—', eur(19_048)],
      ['Fonds de travaux T1 2027 · lot 1 · 01/01/2027', '—', eur(952)],
      ['Reste à imputer', eur(0), eur(0)],
    ])
    expect(dialogue().getByRole('table', { name: 'Imputation avant et après, Encaissement du 15/01/2027, pièce n° 3' })).toBeTruthy()
    // Le compte bancaire a déjà reçu un paiement : rien à prévenir sur son numéro.
    expect(dialogue().getByText('Compte 512 et journal (numérotation provisoire) : ACAC.51200.00000.0 · B1')).toBeTruthy()
    expect(alertes()).toEqual([])
    expect(dialogue().queryByRole('checkbox', { name: /J’ai lu/ })).toBeNull()
    expect(await m().ajDb.encaissements.get('enc-janvier')).not.toHaveProperty('reimputations')
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Encaissement enregistré', desc: 'Pièce n° 4' }))
    const reimpute = await m().ajDb.encaissements.get('enc-janvier')
    expect(reimpute?.reimputations).toHaveLength(1)
    expect(reimpute?.reimputations?.[0]).not.toHaveProperty('avertissementsConfirmes')
  })

  it('avertissement (lot vendu) : « Valider » inactif tant que la case n’est pas cochée ; la confirmation est gardée', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-janvier')
    await vendreLeLot1()
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2026-12-20', montant: '200,00', mode: 'Chèque', numero: '0001234' })
    await voirLApercu()
    await apercuAffiche()
    expect(alertes()).toHaveLength(1)
    expect(alertes()[0]).toContain(
      'Lot 1 : position sortie le 18/01/2027, après le 20/12/2026, date de l’encaissement en cause : changement de propriétaire pendant la période réimputée ; un état daté ou les comptes de la mutation ont pu reposer sur l’imputation d’avant.',
    )
    expect(alertes()[0]).toMatch(/^Avertissement/)
    expect(screen.getByRole('dialog').querySelector('.alert')?.className.trim()).toBe('alert warn')
    expect(bouton('Valider').disabled).toBe(true)
    fireEvent.click(dialogue().getByRole('checkbox', { name: 'J’ai lu ces avertissements et je confirme l’écriture' }))
    expect(bouton('Valider').disabled).toBe(false)
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Encaissement enregistré' }))
    expect((await m().ajDb.encaissements.get('enc-janvier'))?.reimputations?.[0].avertissementsConfirmes).toBe(true)
  })

  it('avertissement apparu entre l’aperçu et « Valider » : écriture refusée, rien n’est écrit ni gardé comme confirmé', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-janvier')
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2026-12-20', montant: '200,00', mode: 'Chèque', numero: '0001234' })
    await voirLApercu()
    await apercuAffiche()
    expect(alertes()).toEqual([])
    // Le lot est vendu après l'aperçu : l'avertissement n'a jamais été montré, donc jamais confirmé.
    await vendreLeLot1()
    const avant = await compter()
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toBe(`Encaissement refusé${NON_CONFIRMEE}`)
    expect(await compter()).toEqual(avant)
    expect(await m().ajDb.encaissements.get('enc-janvier')).not.toHaveProperty('reimputations')
    expect(dernierToast()?.kind).not.toBe('success')
  })

  it('nouvel aperçu : la case de confirmation est décochée, « Valider » redevient inactif', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-janvier')
    await vendreLeLot1()
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2026-12-20', montant: '200,00', mode: 'Chèque', numero: '0001234' })
    await voirLApercu()
    await apercuAffiche()
    const caseLue = () => dialogue().getByRole('checkbox', { name: 'J’ai lu ces avertissements et je confirme l’écriture' }) as HTMLInputElement
    fireEvent.click(caseLue())
    expect(bouton('Valider').disabled).toBe(false)
    saisir('Montant', '210,00')
    await voirLApercu()
    await apercuAffiche()
    expect(caseLue().checked).toBe(false)
    expect(bouton('Valider').disabled).toBe(true)
  })

  it('un champ changé après l’aperçu masque l’aperçu et désactive « Valider »', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie()
    await voirLApercu()
    await apercuAffiche()
    expect(bouton('Valider').disabled).toBe(false)
    saisir('Montant', '271,00')
    expect(dialogue().queryByRole('table', { name: 'Imputation proposée' })).toBeNull()
    expect(bouton('Valider').disabled).toBe(true)
    // La case « Imputer le reliquat » compte aussi.
    await voirLApercu()
    await apercuAffiche()
    fireEvent.click(dialogue().getByRole('checkbox', { name: 'Reliquat sur les appels à venir, à la demande du copropriétaire' }))
    expect(dialogue().queryByRole('table', { name: 'Imputation proposée' })).toBeNull()
    expect(bouton('Valider').disabled).toBe(true)
  })

  it('double clic sur « Valider » de la saisie : une seule écriture (garde commune aux trois fenêtres)', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie()
    await voirLApercu()
    await apercuAffiche()
    const avant = await compter()
    const valider = bouton('Valider')
    await act(async () => {
      fireEvent.click(valider)
      fireEvent.click(valider)
    })
    await patienter()
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Encaissement enregistré' }))
    await patienter()
    expect(await compter()).toMatchObject({ pieces: avant.pieces + 1, encaissements: avant.encaissements + 1 })
  })

  it('« Encaisser » sur la ligne d’un compte : la saisie s’ouvre sur ce compte', async () => {
    await installerBase()
    await rendreEcran()
    fireEvent.click(within(within(panneau('Comptes copropriétaires')).getAllByRole('row')[2]).getByRole('button', { name: 'Encaisser' }))
    expect((dialogue().getByLabelText('Compte copropriétaire') as HTMLSelectElement).value).toBe('c2')
  })
})

describe('Encaissements — appels désignés par le copropriétaire', () => {
  const imputation = () =>
    within(dialogue().getByRole('table', { name: 'Imputation proposée' }))
      .getAllByRole('row')
      .slice(1)
      .map((l) => within(l).getAllByRole('cell').map(texteDe))
  const designes = () => within(dialogue().getByRole('group', { name: 'Appels désignés par le copropriétaire' }))

  it('appel désigné : l’imputation proposée le règle d’abord', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ montant: '100,00' })
    await patienter()
    expect(designes().getAllByRole('checkbox').map((c) => texteDe(c.closest('label')))).toEqual([
      'Provisions T4 2026 · lot 1 · 01/10/2026',
      'Provisions T1 2027 · lot 1 · 01/01/2027',
      'Fonds de travaux T1 2027 · lot 1 · 01/01/2027',
    ])
    expect(dialogue().queryByRole('checkbox', { name: 'Paiement partiel des appels désignés accepté' })).toBeNull()
    fireEvent.click(designes().getByRole('checkbox', { name: 'Fonds de travaux T1 2027 · lot 1 · 01/01/2027' }))
    await voirLApercu()
    await apercuAffiche()
    expect(imputation()).toEqual([
      ['Fonds de travaux T1 2027 · lot 1', '01/01/2027', eur(2_250)],
      ['Provisions T4 2026 · lot 1', '01/10/2026', eur(7_750)],
    ])
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Encaissement enregistré' }))
    const [ecrit] = await m().ajDb.encaissements.toArray()
    expect(ecrit.imputation.lignes.map((l) => l.montantCentimes)).toEqual([2_250, 7_750])
  })

  it('désignation partielle non acceptée : l’aperçu dit « Désignation partielle refusée : imputation légale à la place »', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ montant: '100,00' })
    await patienter()
    fireEvent.click(designes().getByRole('checkbox', { name: 'Provisions T1 2027 · lot 1 · 01/01/2027' }))
    await voirLApercu()
    await apercuAffiche()
    expect(texteDe(screen.getByRole('dialog'))).toContain('Désignation partielle refusée : imputation légale à la place')
    expect(imputation()).toEqual([['Provisions T4 2026 · lot 1', '01/10/2026', eur(10_000)]])
    // Paiement partiel accepté : la désignation joue ; l'aperçu d'avant ne vaut plus.
    fireEvent.click(dialogue().getByRole('checkbox', { name: 'Paiement partiel des appels désignés accepté' }))
    expect(dialogue().queryByRole('table', { name: 'Imputation proposée' })).toBeNull()
    await voirLApercu()
    await apercuAffiche()
    expect(texteDe(screen.getByRole('dialog'))).not.toContain('Désignation partielle refusée')
    expect(imputation()).toEqual([['Provisions T1 2027 · lot 1', '01/01/2027', eur(10_000)]])
  })

  it('changer de compte efface la désignation', async () => {
    await installerBase()
    await rendreEcran()
    await ouvrirLaSaisie({ montant: '100,00' })
    await patienter()
    fireEvent.click(designes().getByRole('checkbox', { name: 'Fonds de travaux T1 2027 · lot 1 · 01/01/2027' }))
    saisir('Compte copropriétaire', 'c3')
    await patienter()
    expect(designes().getAllByRole('checkbox').map((c) => (c as HTMLInputElement).checked)).toEqual([false, false, false])
    await voirLApercu()
    await apercuAffiche()
    expect(imputation()).toEqual([['Provisions T4 2026 · lot 3', '01/10/2026', eur(10_000)]])
  })

  it('compte à deux lots : les postes d’un même appel se distinguent par leur lot', async () => {
    const erreurs = vi.spyOn(console, 'error')
    await installerBase({ lot3AuCompte1: true })
    // Lots 1 (270,00 €) et 3 (120,00 €) du compte c1 : l'appel du 01/10/2026 est soldé.
    await ecrireVirement('c1', 39_000, '2027-01-15', 'enc-janvier')
    await rendreEcran()
    await ouvrirLaSaisie({ date: '2026-12-20', montant: '200,00', mode: 'Chèque', numero: '0001234' })
    await patienter()
    const cases = designes().getAllByRole('checkbox').map((c) => texteDe(c.closest('label')))
    expect(cases).toEqual([
      'Provisions T1 2027 · lot 1 · 01/01/2027',
      'Provisions T1 2027 · lot 3 · 01/01/2027',
      'Fonds de travaux T1 2027 · lot 1 · 01/01/2027',
      'Fonds de travaux T1 2027 · lot 3 · 01/01/2027',
    ])
    await voirLApercu()
    await apercuAffiche()
    const postes = within(dialogue().getByRole('table', { name: /^Imputation avant et après, / }))
      .getAllByRole('row')
      .slice(1)
      .map((l) => texteDe(within(l).getAllByRole('cell')[0]))
    expect(new Set(postes).size).toBe(postes.length)
    expect(postes.filter((p) => p.startsWith('Provisions T4 2026'))).toEqual(['Provisions T4 2026 · lot 1 · 01/10/2026', 'Provisions T4 2026 · lot 3 · 01/10/2026'])
    expect(erreurs.mock.calls.filter(([message]) => /same key/.test(String(message)))).toEqual([])
    erreurs.mockRestore()
  })
})

/** Ouvre la fenêtre d'une action depuis la ligne du tableau (rang à partir de 0). */
async function ouvrirDepuisLaLigne(rang: number, action: string) {
  const origine = within(lignesDuTableau()[rang]).getByRole('button', { name: action })
  // Comme un vrai clic : le bouton prend le focus, la fenêtre le lui rendra en se fermant.
  origine.focus()
  await act(async () => {
    fireEvent.click(origine)
  })
  await patienter()
}
const statutDeLaLigne = (rang: number): string => texteDe(within(lignesDuTableau()[rang]).getAllByRole('cell')[7])
const texteDeLaFenetre = (): string => texteDe(screen.getAllByRole('dialog').at(-1))
/** « Fermer » du pied de la fenêtre (la croix de l'en-tête porte le même nom). */
async function fermerParLePied() {
  const fermer = within(screen.getAllByRole('dialog').at(-1)?.querySelector('.modal-foot') as HTMLElement).getByRole('button', { name: 'Fermer' })
  await act(async () => {
    fireEvent.click(fermer)
  })
  await patienter()
}

describe('Encaissements — rejet de la banque', () => {
  async function ouvrirLeRejet(rang = 0, champs: { date?: string; motif?: string; reference?: string } = {}) {
    await ouvrirDepuisLaLigne(rang, 'Rejet de la banque')
    expect(dialogue().getByRole('heading', { name: 'Rejet de la banque' })).toBeTruthy()
    const { date, motif = 'Virement retourné', reference = 'AVIS-0001' } = champs
    if (date) saisir('Date du débit de la banque', date)
    saisir('Motif', motif)
    saisir('Référence de l’avis de la banque', reference)
  }
  const apercuDuRejet = () => waitFor(() => expect(texteDeLaFenetre()).toMatch(/Pièce d’annulation n° \d+, si rien d’autre ne s’écrit entre-temps\./))

  it('aperçu puis validation : statut « Annulé (rejet de la banque) »', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirDepuisLaLigne(0, 'Rejet de la banque')
    expect(Array.from(screen.getByRole('dialog').querySelectorAll('label')).map(texteDe)).toEqual(['Date du débit de la banque', 'Motif', 'Référence de l’avis de la banque'])
    expect((dialogue().getByLabelText('Date du débit de la banque') as HTMLInputElement).value).toBe(AUJOURDHUI)
    expect((dialogue().getByLabelText('Motif') as HTMLInputElement).placeholder).toBe('Chèque impayé')
    expect(texteDeLaFenetre()).toContain(`Encaissement du 15/01/2027, pièce n° 3 · 00001 · Copropriétaire 1 (fictif) · Virement · VIR-enc-1 · ${eur(27_000)}`)
    saisir('Motif', 'Virement retourné')
    saisir('Référence de l’avis de la banque', 'AVIS-0001')
    expect(bouton('Valider').disabled).toBe(true)
    const avant = await compter()
    await voirLApercu()
    await apercuDuRejet()
    expect(texteDeLaFenetre()).toContain('Pièce d’annulation n° 4, si rien d’autre ne s’écrit entre-temps.')
    expect(dialogue().queryByRole('table', { name: /^Imputation avant et après, / })).toBeNull()
    expect(await compter()).toEqual(avant)
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Rejet de la banque enregistré', desc: 'Pièce n° 4' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(statutDeLaLigne(0)).toBe('Annulé (rejet de la banque)'))
    // « Rejet de la banque », d'où l'on venait, est maintenant désactivé : le focus va sur « Détail » de la même ligne.
    expect((within(lignesDuTableau()[0]).getByRole('button', { name: 'Rejet de la banque' }) as HTMLButtonElement).disabled).toBe(true)
    expect(document.activeElement).toBe(boutonDetail(0))
    expect(await m().ajDb.encaissements.get('enc-1')).toMatchObject({ statut: 'Annulé', annulation: { le: AUJOURDHUI, motif: 'Virement retourné', piece: 'AVIS-0001' } })
  })

  it('refus de la couche de données affiché (motif vide), rien n’est écrit', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirLeRejet(0, { motif: '' })
    const avant = await compter()
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(screen.getByRole('dialog').querySelector('.alert')?.className.trim()).toBe('alert rust')
    expect(alertes()[0]).toMatch(/^Annulation refusée/)
    expect(screen.getByRole('dialog').querySelector('.alert')?.closest('[aria-live="polite"]')).not.toBeNull()
    expect(dialogue().queryByRole('button', { name: 'Ouvrir l’exercice' })).toBeNull()
    expect(bouton('Valider').disabled).toBe(true)
    expect(await compter()).toEqual(avant)
  })

  it('suivant réimputé avec avertissement : case à cocher exigée, confirmation gardée', async () => {
    await installerBase()
    await ecrireVirement('c1', 20_000, '2027-01-10', 'enc-a')
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-b')
    await vendreLeLot1()
    await rendreEcran()
    await ouvrirLeRejet(0, { date: '2027-01-19' })
    await voirLApercu()
    await apercuDuRejet()
    expect(texteDeLaFenetre()).toContain('Rejet de la banque · Encaissement du 15/01/2027, pièce n° 4 : pièce de reclassement n° 6')
    expect(dialogue().getByRole('table', { name: /^Imputation avant et après, / })).toBeTruthy()
    expect(alertes()).toHaveLength(1)
    expect(alertes()[0]).toMatch(/^AvertissementLot 1 : position sortie le 18\/01\/2027, après le 10\/01\/2027/)
    expect(bouton('Valider').disabled).toBe(true)
    fireEvent.click(dialogue().getByRole('checkbox', { name: 'J’ai lu ces avertissements et je confirme l’écriture' }))
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Rejet de la banque enregistré', desc: 'Pièce n° 5' }))
    expect((await m().ajDb.encaissements.get('enc-b'))?.reimputations?.[0].avertissementsConfirmes).toBe(true)
    await waitFor(() => expect(texteDe(within(lignesDuTableau()[1]).getAllByRole('cell')[8])).toBe('1 fois'))
  })

  it('avertissement apparu entre l’aperçu et « Valider » : rejet refusé, rien n’est écrit', async () => {
    await installerBase()
    await ecrireVirement('c1', 20_000, '2027-01-10', 'enc-a')
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-b')
    await rendreEcran()
    await ouvrirLeRejet(0, { date: '2027-01-19' })
    await voirLApercu()
    await apercuDuRejet()
    expect(alertes()).toEqual([])
    await vendreLeLot1()
    const avant = await compter()
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toBe(`Annulation refusée${NON_CONFIRMEE}`)
    expect(await compter()).toEqual(avant)
    expect((await m().ajDb.encaissements.get('enc-a'))?.statut).not.toBe('Annulé')
    expect(await m().ajDb.encaissements.get('enc-b')).not.toHaveProperty('reimputations')
  })

  it('débit hors des exercices : refus, « Ouvrir l’exercice » pour la date du débit', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2026-12-15', 'enc-1')
    await retirerLExercice2027()
    await rendreEcran()
    await ouvrirLeRejet(0, { date: '2027-01-19' })
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toMatch(/Débit de la banque daté du 19\/01\/2027 : hors des exercices du syndicat ouverts dans VitFix/)
    const exercicesAvant = await m().ajDb.exercices.count()
    await cliquerEtAttendre('Ouvrir l’exercice')
    expect(texteDeLaFenetre()).toContain('Le débit de la banque daté du 19/01/2027 doit y être compris')
    expect((dialogue().getByLabelText('Ouverture') as HTMLInputElement).value).toBe('2027-01-01')
    expect((dialogue().getByLabelText('Clôture') as HTMLInputElement).value).toBe('2027-12-31')
    await cliquerEtAttendre('Enregistrer')
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    expect(await m().ajDb.exercices.count()).toBe(exercicesAvant + 1)
    expect(document.activeElement).toBe(bouton('Voir l’aperçu'))
    await voirLApercu()
    await apercuDuRejet()
    expect(bouton('Valider').disabled).toBe(false)
  })

  it('suivants non réimputés : alerte affichée, le rejet s’écrit', async () => {
    await installerBase()
    await ecrireVirement('c1', 20_000, '2027-01-10', 'enc-a')
    await ecrireVirement('c1', 1_000, '2027-01-15', 'enc-b')
    // Vente du lot 1 datée d'avant l'appel du 01/01/2027 déjà écrit : le compte 1 passe en écart.
    await vendreLeLot1('2026-12-15')
    const suivant = await m().ajDb.encaissements.get('enc-b')
    await rendreEcran()
    await ouvrirLeRejet(0)
    await voirLApercu()
    await apercuDuRejet()
    expect(alertes()).toHaveLength(1)
    expect(alertes()[0]).toMatch(/^Encaissements suivants non réimputés/)
    expect(alertes()[0]).toMatch(/série 00001, appel n° 2/)
    expect(alertes()[0]).toContain('Encaissement du 15/01/2027, pièce n° 4')
    expect(screen.getByRole('dialog').querySelector('.alert')?.className.trim()).toBe('alert warn')
    expect(dialogue().queryByRole('checkbox')).toBeNull()
    expect(bouton('Valider').disabled).toBe(false)
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Rejet de la banque enregistré' }))
    expect((await m().ajDb.encaissements.get('enc-a'))?.statut).toBe('Annulé')
    expect(await m().ajDb.encaissements.get('enc-b')).toEqual(suivant)
  })

  it('double clic sur « Valider » : l’écriture n’est demandée qu’une fois', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirLeRejet()
    await voirLApercu()
    await apercuDuRejet()
    // La couche de données refuserait de toute façon un second rejet : c'est le nombre de demandes qui prouve la garde.
    const ecriture = vi.spyOn(m().encaissementsDb, 'annulerEncaissementEcrit')
    const avant = await compter()
    const valider = bouton('Valider')
    await act(async () => {
      fireEvent.click(valider)
      fireEvent.click(valider)
    })
    await patienter()
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Rejet de la banque enregistré' }))
    await patienter()
    expect(await compter()).toMatchObject({ pieces: avant.pieces + 1, encaissements: avant.encaissements })
    expect(ecriture).toHaveBeenCalledTimes(1)
    ecriture.mockRestore()
  })
})

describe('Encaissements — annulation pour erreur de saisie et détail', () => {
  const TITRE = 'Annulation d’encaissement pour erreur de saisie'
  const fermerDuPied = () => within(screen.getAllByRole('dialog').at(-1)?.querySelector('.modal-foot') as HTMLElement).getByRole('button', { name: 'Fermer' })
  const ACTION = 'Annuler la pièce pour erreur de saisie'
  async function ouvrirLAnnulation(champs: { motif?: string; explication?: string } = {}) {
    await ouvrirDepuisLaLigne(0, ACTION)
    expect(dialogue().getByRole('heading', { name: TITRE })).toBeTruthy()
    const { motif = 'montant', explication = 'Le chèque était de 720,00 €, pas de 270,00 €.' } = champs
    saisir('Motif', motif)
    saisir('Explication', explication)
  }
  const apercuDeLAnnulation = () => waitFor(() => expect(texteDeLaFenetre()).toMatch(/Pièce d’annulation n° \d+, si rien d’autre ne s’écrit entre-temps\./))

  it('aperçu puis validation : statut « Annulé (erreur de saisie) »', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirDepuisLaLigne(0, ACTION)
    expect(Array.from(screen.getByRole('dialog').querySelectorAll('label')).map(texteDe)).toEqual(['Motif', 'Explication'])
    expect(Array.from((dialogue().getByLabelText('Motif') as HTMLSelectElement).options).map((o) => [o.value, o.textContent])).toEqual([
      ['montant', 'Montant erroné'],
      ['compte', 'Mauvais compte copropriétaire'],
      ['doublon', 'Paiement saisi deux fois'],
    ])
    expect(texteDeLaFenetre()).toContain(`Encaissement du 15/01/2027, pièce n° 3 · 00001 · Copropriétaire 1 (fictif) · Virement · VIR-enc-1 · ${eur(27_000)}`)
    saisir('Explication', 'Le virement était de 720,00 €, pas de 270,00 €.')
    const avant = await compter()
    await voirLApercu()
    await apercuDeLAnnulation()
    expect(texteDeLaFenetre()).toContain('Pièce d’annulation n° 4, si rien d’autre ne s’écrit entre-temps.')
    expect(await compter()).toEqual(avant)
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Annulation enregistrée', desc: 'Pièce n° 4' }))
    expect(await compter()).toMatchObject({ pieces: avant.pieces + 1, encaissements: avant.encaissements })
    await waitFor(() => expect(statutDeLaLigne(0)).toBe('Annulé (erreur de saisie)'))
    // « Valider » a disparu avec le pied de l'aperçu : le focus reste dans la fenêtre, sur « Fermer ».
    expect(document.activeElement).toBe(fermerDuPied())
    await fermerParLePied()
    // L'action d'où l'on venait est maintenant désactivée : le focus va sur « Détail » de la même ligne.
    expect(document.activeElement).toBe(boutonDetail(0))
    expect((await m().ajDb.encaissements.get('enc-1'))?.annulation).toMatchObject({ nature: 'erreur-saisie', le: AUJOURDHUI })
  })

  it('explication vide : refus de la couche de données affiché, rien n’est écrit', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirLAnnulation({ explication: '  ' })
    const avant = await compter()
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toBe('Annulation refuséeAnnulation pour erreur de saisie : explication attendue (ce qui est faux) ; elle fait la note de correction (arrêté du 14 mars 2005, art. 4).')
    expect(screen.getByRole('dialog').querySelector('.alert')?.closest('[aria-live="polite"]')).not.toBeNull()
    expect(screen.getByRole('dialog').querySelector('.alert')?.className.trim()).toBe('alert rust')
    expect(dialogue().queryByRole('button', { name: 'Ouvrir l’exercice' })).toBeNull()
    expect(bouton('Valider').disabled).toBe(true)
    expect(await compter()).toEqual(avant)
  })

  it('jour de la saisie hors des exercices : refus, « Ouvrir l’exercice » pour ce jour', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2026-12-15', 'enc-1')
    await retirerLExercice2027()
    await rendreEcran()
    await ouvrirLAnnulation()
    await voirLApercu()
    await waitFor(() => expect(alertes()).toHaveLength(1))
    expect(alertes()[0]).toMatch(/Correction datée du 20\/01\/2027, jour de la saisie : hors des exercices du syndicat ouverts dans VitFix/)
    await cliquerEtAttendre('Ouvrir l’exercice')
    expect(texteDeLaFenetre()).toContain('Le jour de la saisie, le 20/01/2027, doit y être compris')
    await cliquerEtAttendre('Enregistrer')
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    expect(document.activeElement).toBe(bouton('Voir l’aperçu'))
    await voirLApercu()
    await apercuDeLAnnulation()
    expect(bouton('Valider').disabled).toBe(false)
  })

  it('pièce pointée au rapprochement : action désactivée avec sa raison', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await m().ajDb.encaissements.update('enc-1', { statut: 'Rapproché' })
    await rendreEcran()
    const action = within(lignesDuTableau()[0]).getByRole('button', { name: ACTION }) as HTMLButtonElement
    expect(action.disabled).toBe(true)
    expect(texteDe(raisonSous(action))).toBe('Encaissement de la pièce n° 3 pointé au rapprochement bancaire : ce n’est pas une erreur de saisie à annuler.')
    expect(statutDeLaLigne(0)).toBe('Rapproché')
  })

  it('« Ressaisir » après une erreur de montant : saisie préremplie ; rien pour un doublon', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await ecrireVirement('c2', 12_345, '2027-01-16', 'enc-2')
    await rendreEcran()
    await ouvrirLAnnulation()
    await voirLApercu()
    await apercuDeLAnnulation()
    expect(dialogue().queryByRole('button', { name: 'Ressaisir' })).toBeNull()
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Annulation enregistrée' }))
    expect(texteDeLaFenetre()).toContain('Pièce n° 3 annulée par la pièce n° 5.')
    expect(dialogue().queryByRole('button', { name: 'Valider' })).toBeNull()
    await cliquerEtAttendre('Ressaisir')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(dialogue().getByRole('heading', { name: 'Saisir un encaissement' })).toBeTruthy()
    const valeur = (libelle: string) => (dialogue().getByLabelText(libelle) as HTMLInputElement).value
    expect(['Date', 'Compte copropriétaire', 'Montant', 'Mode', 'N°'].map(valeur)).toEqual(['2027-01-15', 'c1', '270,00', 'Virement', 'VIR-enc-1'])
    await cliquerEtAttendre('Annuler')
    expect(screen.queryByRole('dialog')).toBeNull()
    // La ressaisie abandonnée : le focus revient sur « Détail » de la ligne annulée.
    expect(document.activeElement).toBe(boutonDetail(0))
    // Doublon : rien à ressaisir.
    await ouvrirDepuisLaLigne(1, ACTION)
    saisir('Motif', 'doublon')
    saisir('Explication', 'Virement déjà saisi la veille.')
    await voirLApercu()
    await apercuDeLAnnulation()
    await cliquerEtAttendre('Valider')
    await waitFor(() => expect(texteDeLaFenetre()).toContain('Pièce n° 4 annulée par la pièce n° 6.'))
    expect(dialogue().queryByRole('button', { name: 'Ressaisir' })).toBeNull()
    await fermerParLePied()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('double clic sur « Valider » : l’écriture n’est demandée qu’une fois', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirLAnnulation()
    await voirLApercu()
    await apercuDeLAnnulation()
    // La couche de données refuserait de toute façon une seconde annulation : c'est le nombre de demandes qui prouve la garde.
    const ecriture = vi.spyOn(m().encaissementsDb, 'annulerPieceEncaissementsPourErreur')
    const avant = await compter()
    const valider = bouton('Valider')
    await act(async () => {
      fireEvent.click(valider)
      fireEvent.click(valider)
    })
    await patienter()
    await waitFor(() => expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Annulation enregistrée' }))
    await patienter()
    expect(await compter()).toMatchObject({ pieces: avant.pieces + 1 })
    expect(ecriture).toHaveBeenCalledTimes(1)
    ecriture.mockRestore()
  })

  it('détail d’un encaissement : champs de la ligne', async () => {
    await installerBase()
    await ecrireVirement('c1', 30_000, '2027-01-15', 'enc-1')
    await rendreEcran()
    await ouvrirDepuisLaLigne(0, 'Détail')
    expect(dialogue().getByRole('heading', { name: 'Encaissement du 15/01/2027' })).toBeTruthy()
    const texte = texteDeLaFenetre()
    for (const attendu of ['Pièce n°3', 'Compte00001 · Copropriétaire 1 (fictif)', 'Mode et n°Virement · VIR-enc-1', `Montant${eur(30_000)}`, `Imputé${eur(30_000)}`, `Reste à imputer${eur(0)}`, 'StatutEnregistré', 'RéimputationsAucune'])
      expect(texte).toContain(attendu)
    await fermerParLePied()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('détail d’un encaissement réimputé avec pièce : cause, pièce, avertissement et « Avertissement confirmé »', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-janvier')
    await vendreLeLot1()
    await m().encaissementsDb.ecrireEncaissements(copro().id, [{ id: 'enc-retard', compteId: 'c1', montantCentimes: 20_000, piece: { mode: 'Chèque', numero: '0001234' } }], {
      date: '2026-12-20',
      mandatId: copro().mandatId,
      journal: { code: 'B1', banqueId: 'b1', compteEncaissement: 'ACAC.51200.00000.0' },
      aujourdhui: AUJOURDHUI,
      reimputerDansLOrdreDesDates: true,
      avertissementsConfirmes: true,
    })
    await rendreEcran()
    await ouvrirDepuisLaLigne(1, 'Détail')
    const texte = texteDeLaFenetre()
    expect(texte).toContain('20/01/2027 · Paiement saisi en retard · Pièce n° 5')
    expect(texte).toContain('Lot 1 : position sortie le 18/01/2027, après le 20/12/2026')
    expect(texte).toContain('Avertissement confirmé')
    expect(texte).not.toContain('Mise à jour sans pièce')
  })

  it('détail d’un encaissement réimputé sans pièce : « Mise à jour sans pièce »', async () => {
    await installerBase()
    await ecrireVirement('c1', 27_000, '2027-01-15', 'enc-1')
    const ecrit = await m().ajDb.encaissements.get('enc-1')
    // Historique posé en base : la mise à jour sans pièce (question 18) ne naît que d'un déplacement entre les lots d'un même appel.
    await m().ajDb.encaissements.update('enc-1', {
      reimputations: [
        { traitementId: null, le: '2027-01-18', cause: { type: 'rejet-de-la-banque', encaissementIds: ['enc-0'], traitementId: 'P0', date: '2027-01-10', annulationId: 'P9' }, avant: ecrit!.imputation, mouvements: [], mention: 'Fictif' },
      ],
    })
    await rendreEcran()
    expect(texteDe(within(lignesDuTableau()[0]).getAllByRole('cell')[8])).toBe('1 fois')
    await ouvrirDepuisLaLigne(0, 'Détail')
    const texte = texteDeLaFenetre()
    expect(texte).toContain('18/01/2027 · Rejet de la banque · Mise à jour sans pièce')
    expect(texte).not.toContain('Avertissement confirmé')
  })
})
