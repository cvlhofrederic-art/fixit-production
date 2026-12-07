import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import {
  aideSoldeBanque,
  saisieDuSolde,
  soldeSaisiVersCentimes,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { cloturerCompteBancaire, enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { cloturerArreteCompte, listerArretes, ouvrirArreteCompte } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import { estImportCsv, relevesStructures } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Banque et recouvrement », relevés importés gardés (décision du 26/11/2026 du référent métier, PR 799) :
 * - point 10 B : un relevé CFONB 120 ou camt.053 déjà importé sur le compte est reconnu à l'import suivant ; ses
 *   mouvements ne sont pas repris, un bandeau le dit (sur le modèle de « Import bloqué »), les autres relevés du
 *   fichier restent importables ;
 * - point 3 C : « Nouvel arrêté » propose comme solde banque le solde de clôture du dernier relevé importé du compte à
 *   la date de l'arrêté, avec sa source ; la saisie à la main reste possible.
 * Retours de la relecture du 27/11/2026 : un relevé gardé sur une autre fiche de compte de la copropriété est reconnu, et
 * la fiche est dite ; un relevé nouveau sans ligne à écrire s'enregistre (« Enregistrer le relevé ») ; un relevé de même
 * identifiant mais de contenu différent a son propre bandeau et sa propre pastille ; le bandeau des lignes sans relevé
 * gardé dit si elles sont de ce compte ou non rattachées à un compte.
 * Réponses du référent métier du 28/11/2026 : point #858 · 2 A, le bandeau « Relevé non repris, à vérifier » dit la marche
 * à suivre, et un relevé CFONB 120 de même compte et de même période qu'un relevé gardé, mais de soldes différents, y
 * figure aussi ; point #858 · 6 A, le bandeau « Lignes enregistrées sans relevé gardé » ne s'affiche que si une de ces
 * lignes est datée dans la période d'un relevé analysé.
 * Réponses du référent métier du 01/12/2026 : q858-07 B, ce bandeau ne s'affiche que pour la période des relevés
 * nouveaux ; q858-08 C, il lit aussi les lignes des autres fiches du même IBAN, et un CSV ne les reprend pas.
 * Décisions du 02/12/2026 : q858b-04 B, ce bandeau est masqué quand aucune ligne ne sera écrite ; q858b-01 A, un compte
 * clôturé puis recréé avec le même IBAN fait dire de saisir le solde d'ouverture de la fiche recréée, à sa création
 * (formulaire) et à l'analyse d'un relevé. Relecture du même jour : pas si son conseil serait refusé (arrêtés de la fiche
 * recréée, date après aujourd'hui).
 * Base de démonstration (Le Clos des Vignes, C2 ; date figée au 04/06/2026), fichiers fictifs.
 */

const dossier = join(__dirname, 'fixtures', 'releves')
const CFONB = readFileSync(join(dossier, 'releve-nominal.cfonb120.txt'), 'latin1').replaceAll('\r\n', '\n')
const CAMT = readFileSync(join(dossier, 'releve-nominal.camt053.xml'), 'utf8')
/** Relevés 1 et 3 du fichier CFONB : ceux du seul compte 12345 00010 00012345678 (4 mouvements, puis 1). */
const CFONB_UN_COMPTE = CFONB.split('\n')
  .filter((ligne) => !ligne.includes('00087654321'))
  .join('\n')
/** Relevé 1 du fichier camt.053 seul : le même relevé que le relevé 1 du fichier CFONB. */
const CAMT_UN_RELEVE = CAMT.slice(0, CAMT.lastIndexOf('<Stmt>')) + CAMT.slice(CAMT.lastIndexOf('</Stmt>') + '</Stmt>'.length)
/** Le même relevé daté avant le jour de la démonstration : du 30/04/2026 au 05/05/2026, solde de clôture 472,94 €. */
const CAMT_MAI = CAMT_UN_RELEVE.replaceAll('2026-10-', '2026-05-').replaceAll('2026-09-30', '2026-04-30')
const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'
const IBAN_AUTRE = 'FR76 3000 6000 0112 3456 7890 189'

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let banqueId: string

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  banqueId = (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
})

afterEach(() => cleanup())

let pushCourant: ReturnType<typeof vi.fn<ToastApi['push']>>

async function rendre() {
  pushCourant = vi.fn<ToastApi['push']>(() => undefined)
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: pushCourant, dismiss: vi.fn() }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

/** Importe un relevé structuré hors de l'écran, en entier, comme le ferait « Importer N lignes ». */
async function importerHorsEcran(texte: string, compteId = banqueId) {
  const releves = lireReleve(texte).releves.map((releve) => ({ releve, repris: releve.mouvements }))
  await importerReleveSurCompte(
    'C2',
    compteId,
    releves.flatMap((releve) => releve.repris),
    releves,
  )
}

const panneauImport = () => screen.getByRole('heading', { level: 3, name: 'Importer un relevé' }).closest('.panel') as HTMLElement
const dansImport = () => within(panneauImport())
const boutonImporter = () => dansImport().getByRole('button', { name: /^Importer \d+ ligne/ }) as HTMLButtonElement
/** Bouton d'un fichier sans ligne à écrire dont un relevé nouveau est à garder. */
const boutonEnregistrer = () => dansImport().getByRole('button', { name: /^Enregistrer / }) as HTMLButtonElement
const etatsRelevesLus = () => relevesLus().map((ligne) => within(ligne).getAllByRole('cell').at(-1)?.textContent)
const annonce = () => panneauImport().querySelector('.sr-only[aria-live="polite"]')?.textContent
const alertes = () => Array.from(panneauImport().querySelectorAll('.alert')) as HTMLElement[]
const titresAlertes = () => alertes().map((alerte) => alerte.querySelector('b')?.textContent ?? '')
const alerte = (titre: string) => alertes().find((candidate) => candidate.querySelector('b')?.textContent === titre)
const relevesLus = () => within(dansImport().getByRole('table', { name: 'Relevés lus' })).getAllByRole('row').slice(1)
const lignesDuCompte = async () => (await ajDb.ecritures.toArray()).filter((ecriture) => ecriture.compte === `512-${banqueId}`)

function analyser(texte: string) {
  fireEvent.change(dansImport().getByLabelText('Relevé bancaire'), { target: { value: texte } })
  fireEvent.click(dansImport().getByRole('button', { name: /Analyser/ }))
}

async function importerALEcran() {
  const avant = pushCourant.mock.calls.length
  await act(async () => {
    fireEvent.click(boutonImporter())
  })
  await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
  await patienter()
}

describe('Relevé déjà importé sur le compte (point 10 B)', () => {
  it('importé à l’écran, puis analysé de nouveau : reconnu, bandeau « déjà importés », rien à importer, rien compté deux fois', async () => {
    await rendre()
    analyser(CFONB_UN_COMPTE)
    expect(titresAlertes()).toEqual([])
    expect(boutonImporter()).toHaveTextContent('Importer 5 lignes')
    await importerALEcran()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Relevé importé' })
    expect(await lignesDuCompte()).toHaveLength(5)
    expect(await listerRelevesImportes('C2')).toHaveLength(2)

    // Second import du même fichier, sans recharger l'écran.
    analyser(CFONB_UN_COMPTE)
    expect(titresAlertes()).toEqual(['2 relevés déjà importés'])
    const bandeau = alerte('2 relevés déjà importés') as HTMLElement
    expect(bandeau).toHaveClass('rust')
    expect(bandeau.textContent).toContain(
      'Relevé 1 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : déjà importé sur ce compte le 04/06/2026, ses 4 mouvements ne sont pas repris.',
    )
    expect(bandeau.textContent).toContain(
      'Relevé 2 (RIB 12345 00010 00012345678 clé 49, du 05/10/2026 au 06/10/2026) : déjà importé sur ce compte le 04/06/2026, son mouvement n’est pas repris.',
    )
    expect(bandeau.textContent).toContain('Rien à importer : tous les relevés de ce fichier sont déjà enregistrés.')
    expect(relevesLus().map((ligne) => within(ligne).getAllByRole('cell').at(-1)?.textContent)).toEqual(['Déjà importé', 'Déjà importé'])
    // La cellule « État » porte la classe qui empêche la pastille de se couper (aj-correctifs.css).
    for (const ligne of relevesLus()) expect(within(ligne).getAllByRole('cell').at(-1)).toHaveClass('vfx-etat-releve')
    expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
    expect(boutonImporter()).toBeDisabled()
    expect(annonce()).toBe('Relevé analysé (CFONB 120) : 0 ligne retenue. 2 relevés déjà importés : leurs mouvements ne sont pas repris.')
    expect(await lignesDuCompte()).toHaveLength(5)
  })

  it('fichier qui porte un relevé déjà importé et un relevé nouveau : seul le nouveau est importé, puis gardé à son tour', async () => {
    // Relevé 1 importé en camt.053 ; le fichier CFONB le porte de nouveau, suivi d'un relevé nouveau.
    await importerHorsEcran(CAMT_UN_RELEVE)
    await rendre()
    analyser(CFONB_UN_COMPTE)
    expect(titresAlertes()).toEqual(['Relevé déjà importé'])
    const bandeau = alerte('Relevé déjà importé') as HTMLElement
    expect(bandeau.textContent).toContain('déjà importé sur ce compte le 04/06/2026, ses 4 mouvements ne sont pas repris.')
    expect(bandeau.textContent).not.toContain('Rien à importer')
    expect(relevesLus().map((ligne) => within(ligne).getAllByRole('cell').at(-1)?.textContent)).toEqual(['Déjà importé', 'Contrôlé'])
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
    expect(boutonImporter()).toBeEnabled()
    await importerALEcran()
    expect(await lignesDuCompte()).toHaveLength(5)
    expect(relevesStructures(await listerRelevesImportes('C2')).map((garde) => [garde.format, garde.dateCloture, garde.soldeClotureMineur])).toEqual([
      ['camt053', '2026-10-05', 47_294],
      ['cfonb120', '2026-10-06', -12_706],
    ])
    // Solde du compte : celui de clôture du dernier relevé, moins l'ancien solde du premier (aucune écriture d'ouverture).
    const panneauComptes = screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement
    expect(within(panneauComptes).getAllByRole('row')[1].textContent).toContain(formatEurosCentimes(-1377.06))
  })

  describe('relevé nouveau sans ligne à écrire (relevé du mois sans mouvement) : il s’enregistre quand même', () => {
    const lignes = CFONB_UN_COMPTE.split('\n'),
      releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1),
      // Relevé suivant du même compte, du 05/10 au 06/10/2026, sans aucun mouvement : même solde (472,94) aux deux bouts.
      sansMouvement = [lignes[releve1.length], lignes[releve1.length].replace(/^01/, '07').replace('051026', '061026')],
      // Puis celui du 06/10 au 07/10/2026, sans mouvement non plus.
      suivant = sansMouvement.map((ligne) => ligne.replace('061026', '071026').replace('051026', '061026')),
      PHRASE_SANS_LIGNE =
        'Aucune ligne à écrire. « Enregistrer le relevé » le garde : il sera reconnu au prochain import, et son solde de clôture pourra être repris dans un arrêté.',
      PHRASE_LIGNES = 'Les encaissements imputés mettent le solde du copropriétaire à jour et écrivent la contrepartie 450.'

    it('relevé déjà importé suivi d’un relevé nouveau sans mouvement : « Enregistrer le relevé » le garde, sans écrire de ligne', async () => {
      const fichier = [...releve1, ...sansMouvement].join('\n')
      await importerHorsEcran(releve1.join('\n'))
      await rendre()
      analyser(fichier)
      expect(titresAlertes()).toEqual(['Relevé déjà importé'])
      expect(etatsRelevesLus()).toEqual(['Déjà importé', 'Contrôlé'])
      expect(alerte('Relevé déjà importé')?.textContent).not.toContain('Rien à importer')
      // Aucune ligne à écrire, mais un relevé nouveau à garder : le bouton l'enregistre, et la phrase dit ce qu'il fait.
      expect(dansImport().queryByRole('button', { name: /^Importer \d+ ligne/ })).toBeNull()
      expect(boutonEnregistrer()).toHaveTextContent('Enregistrer le relevé')
      expect(boutonEnregistrer()).toBeEnabled()
      expect(panneauImport().textContent).toContain(PHRASE_SANS_LIGNE)
      expect(panneauImport().textContent).not.toContain(PHRASE_LIGNES)
      const avant = pushCourant.mock.calls.length
      await act(async () => {
        fireEvent.click(boutonEnregistrer())
      })
      await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
      await patienter()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toEqual({
        kind: 'success',
        title: 'Relevé enregistré',
        desc: '1 relevé enregistré sur « Compte principal », aucune ligne à écrire.',
      })
      // Aucune ligne de plus ; le relevé sans mouvement est gardé avec son solde de clôture.
      expect(await lignesDuCompte()).toHaveLength(4)
      expect(relevesStructures(await listerRelevesImportes('C2')).map((garde) => [garde.dateCloture, garde.soldeClotureMineur, garde.nombreMouvements])).toEqual([
        ['2026-10-05', 47_294, 4],
        ['2026-10-06', 47_294, 0],
      ])
      // Analysé de nouveau : reconnu à son tour, il ne repasse plus « Contrôlé ».
      analyser(fichier)
      expect(titresAlertes()).toEqual(['2 relevés déjà importés'])
      expect(etatsRelevesLus()).toEqual(['Déjà importé', 'Déjà importé'])
      expect(alerte('2 relevés déjà importés')?.textContent).toContain('déjà importé sur ce compte le 04/06/2026, aucun mouvement.')
      expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
      expect(boutonImporter()).toBeDisabled()
      expect(panneauImport().textContent).toContain(PHRASE_LIGNES)
    })

    it('fichier de deux relevés sans mouvement, jamais importés : « Enregistrer les 2 relevés »', async () => {
      await rendre()
      analyser([...sansMouvement, ...suivant].join('\n'))
      expect(titresAlertes()).toEqual([])
      expect(etatsRelevesLus()).toEqual(['Contrôlé', 'Contrôlé'])
      expect(boutonEnregistrer()).toHaveTextContent('Enregistrer les 2 relevés')
      expect(panneauImport().textContent).toContain(
        'Aucune ligne à écrire. « Enregistrer les 2 relevés » les garde : ils seront reconnus au prochain import, et leur solde de clôture pourra être repris dans un arrêté.',
      )
      const avant = pushCourant.mock.calls.length
      await act(async () => {
        fireEvent.click(boutonEnregistrer())
      })
      await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({
        title: 'Relevé enregistré',
        desc: '2 relevés enregistrés sur « Compte principal », aucune ligne à écrire.',
      })
      expect(await lignesDuCompte()).toEqual([])
      expect(await listerRelevesImportes('C2')).toHaveLength(2)
    })

    it('rien à garder (CSV sans ligne retenue, fichier bloqué, aucun compte) : le bouton reste « Importer 0 ligne », inactif', async () => {
      await importerReleveSurCompte('C2', banqueId, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
      await rendre()
      analyser('Date;Libellé;Montant\n10/05/2026;VIR CHARGES;450,00')
      expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
      expect(boutonImporter()).toBeDisabled()
      // Fichier bloqué par une erreur (relevé coupé : aucun enregistrement 07) : le relevé sans mouvement lu avant ne s'enregistre pas.
      analyser([...sansMouvement, suivant[0]].join('\n'))
      expect(titresAlertes()).toContain('Import bloqué')
      expect(etatsRelevesLus()).toEqual(['Contrôlé'])
      expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
      expect(boutonImporter()).toBeDisabled()
      expect(panneauImport().textContent).not.toContain(PHRASE_SANS_LIGNE)
    })
  })

  it('analyse faite avant qu’un autre import ne garde le relevé : refus à l’écriture, toast « Import impossible », rien n’est écrit', async () => {
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(boutonImporter()).toBeEnabled()
    await importerHorsEcran(CAMT_UN_RELEVE)
    await importerALEcran()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: 'warn',
      title: 'Import impossible',
      desc: expect.stringContaining('déjà importé sur ce compte. Analyser le fichier à nouveau.'),
    })
    expect(await lignesDuCompte()).toHaveLength(4)
    expect(await listerRelevesImportes('C2')).toHaveLength(1)
  })

  it('relevé gardé sur une autre fiche du même IBAN (fiche clôturée, puis recréée) : reconnu, la fiche est dite, rien à importer', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    await cloturerCompteBancaire(banqueId)
    const recree = await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte recréé', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })
    await rendre()
    // Seul compte actif : choisi d'office. Aucun avertissement du compte recréé : les lignes de la fiche clôturée sont
    // datées après le jour de la démonstration (relecture du 02/12/2026).
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Relevé déjà importé'])
    const bandeau = alerte('Relevé déjà importé') as HTMLElement
    expect(bandeau.textContent).toContain(
      'Relevé 1 (IBAN FR76 1234 5000 1000 0123 4567 849, du 30/09/2026 au 05/10/2026) : déjà importé le 04/06/2026 sur un autre compte de la copropriété (« Compte principal · …\u20607849 », clôturé), ses 4 mouvements ne sont pas repris.',
    )
    expect(bandeau.textContent).toContain('Rien à importer : tous les relevés de ce fichier sont déjà enregistrés.')
    expect(etatsRelevesLus()).toEqual(['Déjà importé'])
    expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
    expect(boutonImporter()).toBeDisabled()
    expect(annonce()).toBe('Relevé analysé (camt.053 (ISO 20022)) : 0 ligne retenue. Relevé déjà importé : ses mouvements ne sont pas repris.')
    expect((await ajDb.ecritures.toArray()).filter((ecriture) => ecriture.compte === `512-${recree.id}`)).toEqual([])
  })

  it('analyse périmée, relevé gardé entre-temps sur une autre fiche du même IBAN : refus à l’écriture, rien n’est écrit', async () => {
    // Seconde fiche active du même IBAN : refusée à la saisie depuis la réponse du 28/11/2026 (p858-07 A) ; écrite ici
    // hors de l'écran, comme une fiche en double enregistrée avant ce refus.
    const principal = await ajDb.banques.get(banqueId)
    if (!principal) throw new Error('Compte principal introuvable.')
    const double = { ...principal, id: 'banque-en-double', libelle: 'Compte en double' }
    await ajDb.banques.add(double)
    await rendre()
    fireEvent.change(dansImport().getByLabelText('Compte bancaire du relevé'), { target: { value: banqueId } })
    analyser(CAMT_UN_RELEVE)
    expect(boutonImporter()).toBeEnabled()
    await importerHorsEcran(CAMT_UN_RELEVE, double.id)
    await importerALEcran()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: 'warn',
      title: 'Import impossible',
      desc: expect.stringContaining('déjà importé sur un autre compte de la copropriété. Analyser le fichier à nouveau.'),
    })
    expect(await lignesDuCompte()).toEqual([])
    expect(await listerRelevesImportes('C2')).toHaveLength(1)
  })

  it('même identifiant qu’un relevé gardé, contenu différent : bandeau et pastille « à vérifier », jamais « déjà importé »', async () => {
    await importerHorsEcran(CAMT_UN_RELEVE)
    // Relevé gardé d'un contenu différent (comme un relevé corrigé depuis par la banque sous le même identifiant).
    await ajDb.relevesImportes.toCollection().modify((garde) => {
      if (!estImportCsv(garde)) garde.soldeClotureMineur = 1
    })
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Relevé non repris, à vérifier'])
    const bandeau = alerte('Relevé non repris, à vérifier') as HTMLElement
    expect(bandeau).toHaveClass('rust')
    expect(bandeau.textContent).toContain(
      'même identifiant « RELEVE-2026-10-05-A » qu’un relevé importé sur ce compte le 04/06/2026, mais période, soldes ou totaux différents ; relevé non repris, à vérifier.',
    )
    // Réponse du 28/11/2026, point #858 · 2 A : le bandeau dit quoi faire, une fois.
    expect(bandeau.textContent).toContain('Marche à suivre : demander à la banque un relevé sous un nouvel identifiant.')
    expect(bandeau.textContent?.match(/Marche à suivre/g)).toHaveLength(1)
    // Ce relevé n'est pas enregistré : le bandeau ne dit pas que tout l'est.
    expect(bandeau.textContent).not.toContain('Rien à importer')
    expect(etatsRelevesLus()).toEqual(['Non repris, à vérifier'])
    expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
    expect(boutonImporter()).toBeDisabled()
    expect(annonce()).toBe(
      'Relevé analysé (camt.053 (ISO 20022)) : 0 ligne retenue. Relevé non repris, à vérifier : même identifiant qu’un relevé déjà importé, contenu différent.',
    )
  })

  it('CFONB 120, même période qu’un relevé gardé mais autre solde (réponse du 28/11/2026, point #858 · 2 A) : bandeau « à vérifier » et marche à suivre de ce motif', async () => {
    await importerHorsEcran(CFONB_UN_COMPTE)
    // Relevé gardé de la période du 30/09 au 05/10/2026 avec un autre nouveau solde (comme un relevé corrigé depuis par la banque).
    await ajDb.relevesImportes.filter((garde) => garde.rang === 1).modify((garde) => {
      if (!estImportCsv(garde)) garde.soldeClotureMineur = 1
    })
    await rendre()
    analyser(CFONB_UN_COMPTE)
    expect(titresAlertes()).toEqual(['Relevé déjà importé', 'Relevé non repris, à vérifier'])
    const bandeau = alerte('Relevé non repris, à vérifier') as HTMLElement
    expect(bandeau).toHaveClass('rust')
    expect(bandeau.textContent).toContain(
      'Relevé 1 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : même période qu’un relevé importé sur ce compte le 04/06/2026, mais soldes ou totaux différents ; relevé non repris, à vérifier.',
    )
    expect(bandeau.textContent).toContain(
      'Marche à suivre : comparer les deux relevés et demander à la banque lequel est juste ; le relevé non repris ne remplace pas l’autre.',
    )
    expect(bandeau.textContent).not.toContain('nouvel identifiant')
    // Retours de la relecture du 28/11/2026 : ni « CFONB 120 » (le relevé analysé peut être un camt.053), ni « autre période ».
    expect(bandeau.textContent).not.toMatch(/CFONB|autre période/)
    expect(etatsRelevesLus()).toEqual(['Non repris, à vérifier', 'Déjà importé'])
    expect(alerte('Relevé déjà importé')?.textContent).not.toContain('Rien à importer')
    expect(boutonImporter()).toHaveTextContent('Importer 0 ligne')
    expect(boutonImporter()).toBeDisabled()
    expect(annonce()).toBe(
      'Relevé analysé (CFONB 120) : 0 ligne retenue. Relevé déjà importé : ses mouvements ne sont pas repris. ' +
        'Relevé non repris, à vérifier : même période qu’un relevé déjà importé, soldes ou totaux différents.',
    )
    // Rien n'est écrit : les 5 lignes du premier import, les 2 relevés gardés.
    expect(await lignesDuCompte()).toHaveLength(5)
    expect(await listerRelevesImportes('C2')).toHaveLength(2)
  })

  it('deux relevés du même fichier, même période et soldes différents (retour de la relecture du 28/11/2026) : le second a la pastille et le bandeau « à vérifier », jamais « Déjà dans le fichier »', async () => {
    const lignes = CFONB_UN_COMPTE.split('\n'),
      releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1),
      // Même compte et même période (du 30/09 au 05/10/2026), sans mouvement : nouveau solde 1 250,00 au lieu de 472,94.
      memePeriodeAutreSolde = [releve1[0], releve1[0].replace(/^01/, '07').replace('300926', '051026')]
    await rendre()
    analyser([...releve1, ...memePeriodeAutreSolde].join('\n'))
    expect(etatsRelevesLus()).toEqual(['Contrôlé', 'Non repris, à vérifier'])
    const bandeau = alerte('Relevé non repris, à vérifier') as HTMLElement
    expect(bandeau).toHaveClass('rust')
    expect(bandeau.textContent).toContain(
      'Relevé 2 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : même période qu’un relevé placé plus haut dans ce fichier, mais soldes ou totaux différents ; relevé non repris, à vérifier.',
    )
    expect(bandeau.textContent).toContain(
      'Marche à suivre : comparer les deux relevés et demander à la banque lequel est juste ; le relevé non repris ne remplace pas l’autre.',
    )
    // Dit une seule fois, et jamais « déjà importé » : aucun des deux relevés ne l'est.
    for (const autre of alertes().filter((candidate) => candidate !== bandeau)) expect(autre.textContent).not.toContain('même période')
    expect(panneauImport().textContent).not.toContain('qu’un relevé déjà importé')
    expect(titresAlertes()).not.toContain('Relevé déjà importé')
    // Le premier relevé reste importable.
    expect(boutonImporter()).toHaveTextContent('Importer 4 lignes')
    expect(boutonImporter()).toBeEnabled()
    expect(annonce()).toBe(
      'Relevé analysé (CFONB 120) : 4 lignes retenues. Relevé non repris, à vérifier : même période qu’un relevé placé plus haut dans ce fichier, soldes ou totaux différents.',
    )
    await importerALEcran()
    expect(await lignesDuCompte()).toHaveLength(4)
    expect(relevesStructures(await listerRelevesImportes('C2')).map((garde) => [garde.dateCloture, garde.soldeClotureMineur])).toEqual([['2026-10-05', 47_294]])
  })

  it('fichier d’un relevé déjà importé et d’un relevé à vérifier : deux bandeaux, et aucun ne dit que tout est déjà enregistré', async () => {
    // Second relevé du fichier camt.053 ramené sur le même compte : identifiant « RELEVE-2026-10-05-B », sans mouvement.
    const deuxReleves = CAMT.replace('FR7612345000100008765432121', 'FR7612345000100001234567849')
    await importerHorsEcran(deuxReleves)
    // Le relevé gardé sous cet identifiant a un autre contenu (comme un relevé corrigé depuis par la banque).
    await ajDb.relevesImportes
      .filter((garde) => !estImportCsv(garde) && garde.identifiant === 'RELEVE-2026-10-05-B')
      .modify((garde) => {
        if (!estImportCsv(garde)) garde.soldeClotureMineur = 1
      })
    await rendre()
    analyser(deuxReleves)
    // « 1 avertissement » : celui de la lecture (les soldes fictifs des deux relevés ne s'enchaînent pas), sans rapport.
    expect(titresAlertes()).toEqual(['Relevé déjà importé', 'Relevé non repris, à vérifier', '1 avertissement'])
    expect(alerte('1 avertissement')?.textContent).toContain('ancien solde 5 000,00 EUR différent du nouveau solde')
    expect(alerte('1 avertissement')?.textContent).not.toContain('même identifiant')
    expect(etatsRelevesLus()).toEqual(['Déjà importé', 'Non repris, à vérifier'])
    expect(alerte('Relevé déjà importé')?.textContent).not.toContain('Rien à importer')
    expect(alerte('Relevé non repris, à vérifier')?.textContent).toContain('même identifiant « RELEVE-2026-10-05-B »')
    expect(boutonImporter()).toBeDisabled()
    expect(annonce()).toBe(
      'Relevé analysé (camt.053 (ISO 20022)) : 0 ligne retenue. Relevé déjà importé : ses mouvements ne sont pas repris. ' +
        'Relevé non repris, à vérifier : même identifiant qu’un relevé déjà importé, contenu différent.',
    )
  })

  it('lignes non rattachées à un compte seulement (compte neuf) : le bandeau ne les attribue pas à ce compte', async () => {
    // Ligne « 512 » seule, importée avant le choix du compte, datée dans la période du relevé analysé.
    await useDonneesStore.getState().importerReleve('C2', [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Lignes enregistrées sans relevé gardé'])
    const texte = alerte('Lignes enregistrées sans relevé gardé')?.textContent ?? ''
    expect(texte).toContain(
      'Des lignes non rattachées à un compte viennent d’un CSV ou d’un import fait avant que les relevés soient gardés : un relevé qui les contient n’est pas reconnu. ' +
        'Vérifier la période avant d’importer : un relevé importé deux fois compterait deux fois dans le solde du compte.',
    )
    expect(texte).not.toContain('Des lignes de ce compte')
  })

  it('lignes de ce compte et lignes non rattachées sans relevé gardé : le bandeau dit les deux', async () => {
    await useDonneesStore.getState().importerReleve('C2', [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-03', libelle: 'VIR TRAVAUX', montant: 120 }])
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(alerte('Lignes enregistrées sans relevé gardé')?.textContent).toContain(
      'Des lignes de ce compte et des lignes non rattachées à un compte viennent d’un CSV ou d’un import fait avant que les relevés soient gardés : ',
    )
  })

  it('compte qui porte des lignes sans relevé gardé (CSV, import antérieur) : limite dite ; compte sans ligne : aucun bandeau', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Lignes enregistrées sans relevé gardé'])
    expect(alerte('Lignes enregistrées sans relevé gardé')?.textContent).toContain(
      'Des lignes de ce compte viennent d’un CSV ou d’un import fait avant que les relevés soient gardés : un relevé qui les contient n’est pas reconnu. ' +
        'Vérifier la période avant d’importer : un relevé importé deux fois compterait deux fois dans le solde du compte.',
    )
    expect(boutonImporter()).toBeEnabled()
    // CSV : pas de relevé, pas de limite à dire (son dédoublonnage par date, montant et libellé est inchangé).
    analyser('Date;Libellé;Montant\n02/10/2026;VIR CHARGES;450,00\n05/10/2026;VIR SEPA;350,00')
    expect(titresAlertes()).toEqual(['1 doublon déjà importé, écarté'])
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
  })

  it('lignes sans relevé gardé datées hors de la période du relevé analysé (réponse du 28/11/2026, point #858 · 6 A) : aucun bandeau', async () => {
    // Lignes du 10/05 et du 11/05/2026 ; relevé analysé du 30/09/2026 au 05/10/2026.
    await useDonneesStore.getState().importerReleve('C2', [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-05-11', libelle: 'VIR TRAVAUX', montant: 120 }])
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual([])
    expect(boutonImporter()).toHaveTextContent('Importer 4 lignes')
    expect(boutonImporter()).toBeEnabled()
    // Le même relevé daté de mai (du 30/04/2026 au 05/05/2026) : ses dates ne recouvrent pas non plus le 10/05 ni le 11/05.
    analyser(CAMT_MAI)
    expect(titresAlertes()).toEqual([])
  })

  it('ligne sans relevé gardé datée du dernier jour de la période (borne comprise) : le bandeau s’affiche', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-05', libelle: 'VIR TRAVAUX', montant: 120 }])
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Lignes enregistrées sans relevé gardé'])
  })
})

describe('réponses du référent métier du 01/12/2026 : période des relevés nouveaux (q858-07 B), fiches du même IBAN lues comme une seule (q858-08 C)', () => {
  const TEXTE_BANDEAU =
    'Des lignes de ce compte viennent d’un CSV ou d’un import fait avant que les relevés soient gardés : un relevé qui les contient n’est pas reconnu. ' +
    'Vérifier la période avant d’importer : un relevé importé deux fois compterait deux fois dans le solde du compte.'
  const CSV = 'Date;Libellé;Montant\n02/10/2026;VIR CHARGES;450,00\n05/10/2026;VIR SEPA;350,00'
  const lignesDe = async (compteId: string) => (await ajDb.ecritures.toArray()).filter((ecriture) => ecriture.compte === `512-${compteId}`)

  it('q858-07 B, relevé déjà importé et ligne sans relevé gardé datée dans sa période : seul le bandeau « Relevé déjà importé », rien ne sera importé', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await importerHorsEcran(CAMT_UN_RELEVE)
    await rendre()
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Relevé déjà importé'])
    expect(etatsRelevesLus()).toEqual(['Déjà importé'])
    expect(boutonImporter()).toBeDisabled()
  })

  it('q858-07 B, un relevé déjà importé et un relevé nouveau : le bandeau des lignes sans relevé ne s’affiche que pour la période du relevé nouveau', async () => {
    // Relevé 1 du 30/09 au 05/10/2026, importé ; relevé 2 du 05/10 au 06/10/2026, nouveau. Ligne sans relevé du 02/10/2026.
    const premier = lireReleve(CFONB_UN_COMPTE).releves[0]
    await importerReleveSurCompte('C2', banqueId, [...premier.mouvements], [{ releve: premier, repris: premier.mouvements }])
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    analyser(CFONB_UN_COMPTE)
    expect(etatsRelevesLus()).toEqual(['Déjà importé', 'Contrôlé'])
    expect(titresAlertes()).toEqual(['Relevé déjà importé'])
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
    expect(boutonImporter()).toBeEnabled()
  })

  it('q858-08 C, ligne sans relevé gardé sur la fiche clôturée du même IBAN, compte recréé : le bandeau s’affiche, texte inchangé ; un CSV ne reprend pas cette ligne', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await cloturerCompteBancaire(banqueId)
    const recree = await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte recréé', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })
    await rendre()
    // Seul compte actif : choisi d'office. Aucun avertissement du compte recréé : la ligne de la fiche clôturée est datée
    // après le jour de la démonstration (relecture du 02/12/2026).
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Lignes enregistrées sans relevé gardé'])
    expect(alerte('Lignes enregistrées sans relevé gardé')?.textContent).toContain(TEXTE_BANDEAU)
    expect(boutonImporter()).toHaveTextContent('Importer 4 lignes')
    expect(boutonImporter()).toBeEnabled()

    analyser(CSV)
    expect(titresAlertes()).toEqual(['1 doublon déjà importé, écarté'])
    expect(alerte('1 doublon déjà importé, écarté')?.textContent).toContain('02/10/2026 VIR CHARGES')
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
    await importerALEcran()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Relevé importé' })
    // Le mouvement du 02/10/2026 reste écrit une seule fois dans la copropriété, sur la fiche clôturée.
    expect((await lignesDe(recree.id)).map((ecriture) => ecriture.libelle)).toEqual(['VIR SEPA'])
    expect((await lignesDe(banqueId)).map((ecriture) => ecriture.libelle)).toEqual(['VIR CHARGES'])
  })

  it('q858-08 C, ligne sans relevé gardé sur une autre fiche active du même IBAN (fiche en double écrite avant le refus) : bandeau et doublon de même', async () => {
    const principal = await ajDb.banques.get(banqueId)
    if (!principal) throw new Error('Compte principal introuvable.')
    const double = { ...principal, id: 'banque-en-double', libelle: 'Compte en double' }
    await ajDb.banques.add(double)
    await importerReleveSurCompte('C2', double.id, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    fireEvent.change(dansImport().getByLabelText('Compte bancaire du relevé'), { target: { value: banqueId } })
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual(['Lignes enregistrées sans relevé gardé'])
    expect(alerte('Lignes enregistrées sans relevé gardé')?.textContent).toContain(TEXTE_BANDEAU)
    analyser(CSV)
    expect(titresAlertes()).toEqual(['1 doublon déjà importé, écarté'])
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
  })

  it('q858-08 C, IBAN de la fiche en double corrigé après l’analyse : l’analyse faite avec ses lignes est abandonnée ; analysé de nouveau, rien n’est écarté', async () => {
    const principal = await ajDb.banques.get(banqueId)
    if (!principal) throw new Error('Compte principal introuvable.')
    const double = { ...principal, id: 'banque-en-double', libelle: 'Compte en double' }
    await ajDb.banques.add(double)
    await importerReleveSurCompte('C2', double.id, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    fireEvent.change(dansImport().getByLabelText('Compte bancaire du relevé'), { target: { value: banqueId } })
    analyser(CSV)
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Compte en double' }))
    const boite = within(screen.getByRole('dialog'))
    fireEvent.change(boite.getByLabelText('IBAN'), { target: { value: IBAN_AUTRE } })
    const avant = pushCourant.mock.calls.length
    await act(async () => {
      fireEvent.click(boite.getByRole('button', { name: 'Enregistrer' }))
    })
    await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
    await patienter()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    // La ligne du 02/10/2026 n'est plus un doublon : l'analyse qui l'écartait ne peut plus être importée.
    expect(dansImport().queryByRole('button', { name: /^Importer \d+ ligne/ })).toBeNull()
    fireEvent.click(dansImport().getByRole('button', { name: /Analyser/ }))
    expect(titresAlertes()).toEqual([])
    expect(boutonImporter()).toHaveTextContent('Importer 2 lignes')
  })

  it('q858-08 C, fiche d’un autre IBAN : ses lignes ne comptent pas, ni bandeau ni doublon', async () => {
    const autre = await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Autre compte', intitule: null, iban: IBAN_AUTRE, bic: null, etablissement: null })
    await importerReleveSurCompte('C2', autre.id, [{ date: '2026-10-02', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    fireEvent.change(dansImport().getByLabelText('Compte bancaire du relevé'), { target: { value: banqueId } })
    analyser(CAMT_UN_RELEVE)
    expect(titresAlertes()).toEqual([])
    analyser(CSV)
    expect(titresAlertes()).toEqual([])
    expect(boutonImporter()).toHaveTextContent('Importer 2 lignes')
  })
})

describe('décision du 02/12/2026, q858b-04 B : bandeau « Lignes enregistrées sans relevé gardé » masqué quand aucune ligne ne sera écrite', () => {
  const lignes = CFONB_UN_COMPTE.split('\n'),
    releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1),
    sansMouvement = [lignes[releve1.length], lignes[releve1.length].replace(/^01/, '07').replace('051026', '061026')]

  it('relevé sans mouvement, ligne d’un CSV dans sa période : pas de bandeau ; « Enregistrer le relevé » et « Aucune ligne à écrire. » restent', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-05', libelle: 'VIR TRAVAUX', montant: 120 }])
    await rendre()
    analyser(sansMouvement.join('\n'))
    expect(titresAlertes()).toEqual([])
    expect(etatsRelevesLus()).toEqual(['Contrôlé'])
    expect(boutonEnregistrer()).toHaveTextContent('Enregistrer le relevé')
    expect(boutonEnregistrer()).toBeEnabled()
    expect(panneauImport().textContent).toContain('Aucune ligne à écrire.')
    // Même ligne, fichier avec des lignes à écrire : le bandeau revient.
    analyser([...releve1, ...sansMouvement].join('\n'))
    expect(titresAlertes()).toEqual(['Lignes enregistrées sans relevé gardé'])
    expect(boutonImporter()).toHaveTextContent('Importer 4 lignes')
  })
})

describe('décision du 02/12/2026, q858b-01 A : compte clôturé puis recréé avec le même IBAN, avertissement du solde d’ouverture à saisir', () => {
  const CSV_MAI = 'Date;Libellé;Montant\n05/05/2026;VIR CHARGES;1000,00\n12/05/2026;PRLV EAU;-300,00\n20/05/2026;VIR MAI;500,00'
  /** Guillemets recollés au nom par des espaces insécables (décision du 03/12/2026, point #934 · c4 A). */
  const g = (texte: string) => `«\u00A0${texte}\u00A0»`
  const TITRE = `Un compte clôturé a le même IBAN : ${g('Compte principal')}.`
  const CONSEIL =
    'L’argent resté sur lui ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque à la fin du 12/05/2026 (dernier jour connu du compte clôturé).'
  const panneauComptes = () => screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement
  const dialogue = () => within(screen.getByRole('dialog'))
  const alertesDialogue = () => Array.from(screen.getByRole('dialog').querySelectorAll('.alert')) as HTMLElement[]
  const saisir = (champ: string, valeur: string) => fireEvent.change(dialogue().getByLabelText(champ), { target: { value: valeur } })
  const enregistrer = async () => {
    const avant = pushCourant.mock.calls.length
    await act(async () => {
      fireEvent.click(dialogue().getByRole('button', { name: 'Enregistrer' }))
    })
    await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
    await patienter()
  }

  /** « Compte principal » clôturé avec deux lignes (700,00 en tout) ; recréé ou non. */
  async function cloturer() {
    await importerReleveSurCompte('C2', banqueId, [
      { date: '2026-05-05', libelle: 'VIR CHARGES', montant: 1000 },
      { date: '2026-05-12', libelle: 'PRLV EAU', montant: -300 },
    ])
    await cloturerCompteBancaire(banqueId)
  }
  const recreer = () => enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte recréé', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })
  /** « Modifier » de la fiche recréée ; ses arrêtés sont lus à l'ouverture du formulaire. */
  const ouvrirModifier = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Compte recréé' }))
    await patienter()
  }

  it('« Nouveau compte » : l’avertissement paraît avec l’IBAN du compte clôturé, et part quand montant et date sont saisis', async () => {
    await cloturer()
    await rendre()
    fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
    expect(alertesDialogue()).toEqual([])
    saisir('IBAN', IBAN_AUTRE)
    expect(alertesDialogue()).toEqual([])
    saisir('IBAN', IBAN_FIXTURE.toLowerCase())
    expect(alertesDialogue()).toHaveLength(1)
    const [avertissement] = alertesDialogue()
    expect(avertissement).toHaveClass('warn')
    expect(avertissement.querySelector('b')?.textContent).toBe(TITRE)
    expect(avertissement.querySelector('p')?.textContent).toBe(CONSEIL)
    // Annoncé aux lecteurs d'écran : il paraît pendant la saisie.
    expect(avertissement.closest('[aria-live="polite"]')).not.toBeNull()
    saisir('Solde d’ouverture', '700')
    expect(alertesDialogue()).toHaveLength(1)
    saisir('au', '2026-05-12')
    expect(alertesDialogue()).toEqual([])
    await enregistrer()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte enregistré' })
    // Compte créé avec son solde d'ouverture : rien de plus à dire à l'analyse ; avec la ligne du 20/05, 1 200,00.
    analyser(CSV_MAI)
    expect(titresAlertes()).toEqual(['2 doublons déjà importés, écartés'])
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
    await importerALEcran()
    const ligneRecree = within(panneauComptes()).getAllByRole('row').find((ligne) => ligne.textContent?.includes('dont ouverture'))
    expect(ligneRecree?.textContent).toContain(formatEurosCentimes(1200))
  })

  describe('fenêtre du compte : l’avertissement juste sous le champ « IBAN » (décision du 03/12/2026, point #934 · c1 B)', () => {
    const champ = (libelle: string) => dialogue().getByLabelText(libelle).closest('.field') as HTMLElement
    /** Zone annoncée aux lecteurs d'écran, seule de la fenêtre, toujours présente. */
    const zone = () => {
      const zones = Array.from(screen.getByRole('dialog').querySelectorAll('[aria-live="polite"]'))
      expect(zones).toHaveLength(1)
      return zones[0] as HTMLElement
    }
    const suit = (avant: HTMLElement, apres: HTMLElement) => Boolean(avant.compareDocumentPosition(apres) & Node.DOCUMENT_POSITION_FOLLOWING)

    it('« Modifier » : sous « IBAN », avant « BIC » et le solde d’ouverture ; même place pour le solde daté trop tôt', async () => {
      await cloturer()
      await recreer()
      await rendre()
      await ouvrirModifier()
      const [avertissement] = alertesDialogue()
      expect(avertissement.closest('[aria-live="polite"]')).toBe(zone())
      expect(champ('IBAN').nextElementSibling).toBe(zone())
      expect(suit(zone(), champ('BIC'))).toBe(true)
      expect(suit(zone(), champ('Solde d’ouverture'))).toBe(true)
      saisir('Solde d’ouverture', '1000')
      saisir('au', '2026-05-05')
      const [tropTot] = alertesDialogue()
      expect(tropTot.querySelector('b')?.textContent).toMatch(/^Solde d’ouverture daté avant/)
      expect(tropTot.closest('[aria-live="polite"]')).toBe(zone())
      expect(champ('IBAN').nextElementSibling).toBe(zone())
    })

    it('« Nouveau compte » : la zone est sous « IBAN » avant la saisie, vide ; l’avertissement y paraît', async () => {
      await cloturer()
      await rendre()
      fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
      expect(champ('IBAN').nextElementSibling).toBe(zone())
      expect(zone()).toBeEmptyDOMElement()
      saisir('IBAN', IBAN_FIXTURE)
      expect(alertesDialogue()).toHaveLength(1)
      expect(alertesDialogue()[0].closest('[aria-live="polite"]')).toBe(zone())
      expect(champ('IBAN').nextElementSibling).toBe(zone())
    })
  })

  it('l’avertissement ne bloque pas : le compte s’enregistre sans solde d’ouverture', async () => {
    await cloturer()
    await rendre()
    fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
    saisir('IBAN', IBAN_FIXTURE)
    expect(alertesDialogue()).toHaveLength(1)
    await enregistrer()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte enregistré' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('analyse sur la fiche recréée : avertissement parmi les autres, calcul inchangé ; « Modifier » le rappelle ; solde saisi, il part sans refaire l’analyse', async () => {
    await cloturer()
    await recreer()
    await rendre()
    analyser(CSV_MAI)
    expect(titresAlertes()).toEqual(['1 avertissement', '2 doublons déjà importés, écartés'])
    expect(alerte('1 avertissement')?.querySelector('p')?.textContent).toBe(
      `${TITRE} ${CONSEIL} Le faire avec ${g('Modifier')}, dans ${g('Comptes bancaires du mandat')}.`,
    )
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
    expect(boutonImporter()).toBeEnabled()
    await ouvrirModifier()
    expect(alertesDialogue().map((bloc) => bloc.querySelector('b')?.textContent)).toEqual([TITRE])
    saisir('Solde d’ouverture', '700,00')
    saisir('au', '2026-05-12')
    expect(alertesDialogue()).toEqual([])
    await enregistrer()
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    expect(titresAlertes()).toEqual(['2 doublons déjà importés, écartés'])
    expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
  })

  it('aucune ligne écartée (relevé qui suit la clôture) : l’avertissement est dit aussi, le solde de la fiche recréée est faux de même', async () => {
    await cloturer()
    await recreer()
    await rendre()
    analyser('Date;Libellé;Montant\n20/05/2026;VIR MAI;500,00')
    expect(titresAlertes()).toEqual(['1 avertissement'])
    expect(alerte('1 avertissement')?.textContent).toContain(TITRE)
  })

  it('compte clôturé qui n’a jamais servi, ou d’un autre IBAN : ni au formulaire ni à l’analyse', async () => {
    await cloturerCompteBancaire(banqueId)
    const autre = await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Autre compte', intitule: null, iban: IBAN_AUTRE, bic: null, etablissement: null })
    await importerReleveSurCompte('C2', autre.id, [{ date: '2026-05-05', libelle: 'VIR CHARGES', montant: 1000 }])
    await cloturerCompteBancaire(autre.id)
    await recreer()
    await rendre()
    analyser(CSV_MAI)
    expect(titresAlertes()).toEqual([])
    await ouvrirModifier()
    expect(alertesDialogue()).toEqual([])
  })

  describe('dit seulement si son conseil peut être suivi tel quel (relecture du 02/12/2026)', () => {
    const CSV_JUIN = 'Date;Libellé;Montant\n02/06/2026;VIR JUIN;50,00'
    /** Arrêté de la fiche, clôturé ou laissé en cours ; solde de banque égal au solde compta. */
    async function arreter(id: string, dateArrete: string, soldeBanqueCentimes: number, cloture = true) {
      const arrete = await ouvrirArreteCompte(id, { dateArrete, soldeBanqueCentimes })
      if (cloture) await cloturerArreteCompte(arrete.id)
    }

    it('arrêtés clôturés après le dernier jour connu de l’ancienne fiche : le solde est juste, rien à l’analyse ni dans « Modifier »', async () => {
      // Exemple de la relecture : l'ancienne fiche est à 0 le 12/03, la fiche recréée est arrêtée à 450,00 fin avril et fin mai.
      await importerReleveSurCompte('C2', banqueId, [
        { date: '2026-03-05', libelle: 'VIR CHARGES', montant: 1000 },
        { date: '2026-03-12', libelle: 'PRLV EAU', montant: -1000 },
      ])
      await cloturerCompteBancaire(banqueId)
      const { id } = await recreer()
      await importerReleveSurCompte('C2', id, [{ date: '2026-04-10', libelle: 'VIR AVRIL', montant: 450 }])
      await rendre()
      analyser(CSV_JUIN)
      expect(alerte('1 avertissement')?.textContent).toContain('à la fin du 12/03/2026')
      cleanup()

      await arreter(id, '2026-04-30', 45_000)
      await arreter(id, '2026-05-31', 45_000)
      await rendre()
      analyser(CSV_JUIN)
      expect(titresAlertes()).toEqual([])
      await ouvrirModifier()
      expect(alertesDialogue()).toEqual([])
    })

    it('arrêté en cours daté avant le dernier jour connu : rien, le conseil serait refusé ; daté d’après : dit, et le conseil suivi tel quel est enregistré', async () => {
      await cloturer()
      const { id } = await recreer()
      await arreter(id, '2026-05-11', 0, false)
      await rendre()
      analyser(CSV_JUIN)
      expect(titresAlertes()).toEqual([])
      await ouvrirModifier()
      expect(alertesDialogue()).toEqual([])
      saisir('Solde d’ouverture', '700,00')
      saisir('au', '2026-05-12')
      await enregistrer()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
      cleanup()

      await ajDb.rapprochements.where('bancaireId').equals(id).modify({ dateArrete: '2026-05-31' })
      await rendre()
      analyser(CSV_JUIN)
      expect(titresAlertes()).toEqual(['1 avertissement'])
      await ouvrirModifier()
      expect(alertesDialogue().map((bloc) => bloc.querySelector('p')?.textContent)).toEqual([CONSEIL])
      saisir('Solde d’ouverture', '700,00')
      saisir('au', '2026-05-12')
      await enregistrer()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    })

    it('arrêté illisible sur la fiche recréée : rien, l’enregistrement du solde d’ouverture serait refusé', async () => {
      await cloturer()
      const { id } = await recreer()
      await arreter(id, '2026-05-31', 0, false)
      await ajDb.rapprochements.where('bancaireId').equals(id).modify({ dateArrete: 'fin mai' })
      await rendre()
      analyser(CSV_JUIN)
      expect(titresAlertes()).toEqual([])
      await ouvrirModifier()
      expect(alertesDialogue()).toEqual([])
    })

    it('ligne de l’ancienne fiche datée après aujourd’hui : la date conseillée reste passée, et elle est acceptée', async () => {
      await importerReleveSurCompte('C2', banqueId, [{ date: '2026-10-05', libelle: 'VIR OCTOBRE', montant: 80 }])
      await cloturer()
      await rendre()
      fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
      saisir('IBAN', IBAN_FIXTURE)
      expect(alertesDialogue().map((bloc) => bloc.querySelector('p')?.textContent)).toEqual([CONSEIL])
      saisir('Solde d’ouverture', '700')
      saisir('au', '2026-05-12')
      await enregistrer()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte enregistré' })
    })

    it('« Nouveau compte » avec l’IBAN d’un compte actif et d’un compte clôturé : rien, la fiche serait refusée', async () => {
      await cloturer()
      await recreer()
      await rendre()
      fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
      saisir('IBAN', IBAN_FIXTURE)
      expect(alertesDialogue()).toEqual([])
      await enregistrer()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({
        kind: 'warn',
        desc: expect.stringMatching(/^IBAN déjà enregistré sur un autre compte actif/),
      })
    })
  })

  describe('solde d’ouverture daté avant le dernier jour connu du compte clôturé (décision du 03/12/2026, point #934 · c2 A)', () => {
    const TITRE_TOT = `Solde d’ouverture daté avant le dernier jour connu du compte clôturé ${g('Compte principal')} (12/05/2026).`
    const CONSEIL_TOT =
      'Les lignes du compte clôturé datées après le 05/05/2026 ne comptent pas ici. Remplacer ce solde par celui du relevé de la banque à la fin du 12/05/2026.'
    const FIN = `Le faire avec ${g('Modifier')}, dans ${g('Comptes bancaires du mandat')}.`
    const textesDialogue = () => alertesDialogue().map((bloc) => [bloc.querySelector('b')?.textContent, bloc.querySelector('p')?.textContent])
    const ditTropTot = () => alertes().some((bloc) => bloc.textContent?.includes('Solde d’ouverture daté avant'))
    /** Fiche recréée avec un solde d'ouverture de 1 000,00 au 05/05/2026 (trop tôt : le compte clôturé a une ligne le 12/05). */
    const recreerTropTot = () =>
      enregistrerCompteBancaire('C2', {
        nature: 'courant',
        libelle: 'Compte recréé',
        intitule: null,
        iban: IBAN_FIXTURE,
        bic: null,
        etablissement: null,
        soldeOuverture: { montant: '1000', au: '2026-05-05' },
      })
    async function arreter(id: string, dateArrete: string, soldeBanqueCentimes: number, cloture: boolean) {
      const arrete = await ouvrirArreteCompte(id, { dateArrete, soldeBanqueCentimes })
      if (cloture) await cloturerArreteCompte(arrete.id)
    }

    it('fenêtre « Modifier » : dit dès que le solde est daté avant le 12/05, sans bloquer ; rien au 12/05 ou après', async () => {
      await cloturer()
      await recreer()
      await rendre()
      await ouvrirModifier()
      saisir('Solde d’ouverture', '1000')
      expect(textesDialogue()).toEqual([[TITRE, CONSEIL]])
      saisir('au', '2026-05-05')
      expect(textesDialogue()).toEqual([[TITRE_TOT, CONSEIL_TOT]])
      const [avertissement] = alertesDialogue()
      expect(avertissement).toHaveClass('warn')
      expect(avertissement.closest('[aria-live="polite"]')).not.toBeNull()
      saisir('au', '2026-05-12')
      expect(alertesDialogue()).toEqual([])
      saisir('au', '2026-05-20')
      expect(alertesDialogue()).toEqual([])
      saisir('au', '2026-05-05')
      expect(textesDialogue()).toEqual([[TITRE_TOT, CONSEIL_TOT]])
      await enregistrer()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    })

    it('« Nouveau compte » avec l’IBAN du compte clôturé et un solde au 05/05 : dit de même', async () => {
      await cloturer()
      await rendre()
      fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
      saisir('IBAN', IBAN_FIXTURE)
      saisir('Solde d’ouverture', '1000')
      saisir('au', '2026-05-05')
      expect(textesDialogue()).toEqual([[TITRE_TOT, CONSEIL_TOT]])
    })

    it('analyse d’un relevé : dit, avec la même fin que l’autre avertissement, calcul inchangé ; corrigé dans « Modifier », il part', async () => {
      await cloturer()
      await recreerTropTot()
      await rendre()
      analyser(CSV_MAI)
      expect(titresAlertes()).toEqual(['1 avertissement', '2 doublons déjà importés, écartés'])
      expect(alerte('1 avertissement')?.querySelector('p')?.textContent).toBe(`${TITRE_TOT} ${CONSEIL_TOT} ${FIN}`)
      expect(boutonImporter()).toHaveTextContent('Importer 1 ligne')
      expect(boutonImporter()).toBeEnabled()
      await ouvrirModifier()
      expect(textesDialogue()).toEqual([[TITRE_TOT, CONSEIL_TOT]])
      saisir('Solde d’ouverture', '700,00')
      saisir('au', '2026-05-12')
      expect(alertesDialogue()).toEqual([])
      await enregistrer()
      expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte modifié' })
      expect(titresAlertes()).toEqual(['2 doublons déjà importés, écartés'])
      // Solde de la banque : 700,00 à la fin du 12/05, puis + 500,00 le 20/05.
      await importerALEcran()
      const ligneRecree = within(panneauComptes()).getAllByRole('row').find((ligne) => ligne.textContent?.includes('dont ouverture'))
      expect(ligneRecree?.textContent).toContain(formatEurosCentimes(1200))
    })

    it('arrêté en cours daté avant le 12/05 : rien, le conseil serait refusé ; daté d’après : dit', async () => {
      await cloturer()
      const { id } = await recreerTropTot()
      await arreter(id, '2026-05-10', 100_000, false)
      await rendre()
      analyser(CSV_MAI)
      expect(ditTropTot()).toBe(false)
      expect(titresAlertes()).toEqual(['2 doublons déjà importés, écartés'])
      await ouvrirModifier()
      expect(alertesDialogue()).toEqual([])
      cleanup()

      await ajDb.rapprochements.where('bancaireId').equals(id).modify({ dateArrete: '2026-05-31' })
      await rendre()
      analyser(CSV_MAI)
      expect(titresAlertes()).toEqual(['1 avertissement', '2 doublons déjà importés, écartés'])
      expect(ditTropTot()).toBe(true)
      await ouvrirModifier()
      expect(textesDialogue()).toEqual([[TITRE_TOT, CONSEIL_TOT]])
    })

    it('arrêté clôturé sur la fiche recréée : rien, ni à l’analyse ni dans « Modifier »', async () => {
      await cloturer()
      const { id } = await recreerTropTot()
      await arreter(id, '2026-05-31', 100_000, true)
      await rendre()
      analyser(CSV_MAI)
      expect(ditTropTot()).toBe(false)
      await ouvrirModifier()
      expect(alertesDialogue()).toEqual([])
    })
  })
})

describe('« Nouvel arrêté » : solde banque repris du dernier relevé importé (point 3 C)', () => {
  const panneau = () => screen.getByRole('heading', { level: 3, name: /^Rapprochement/ }).closest('.panel') as HTMLElement
  const dialogue = () => within(screen.getByRole('dialog'))
  const champSolde = () => dialogue().getByLabelText('Solde banque') as HTMLInputElement
  const champDate = () => dialogue().getByLabelText('Date de l’arrêté') as HTMLInputElement
  const aide = () => champSolde().closest('.field')?.querySelector('.field-hint')?.textContent ?? ''
  const ouvrir = () => fireEvent.click(within(panneau()).getByRole('button', { name: /Nouvel arrêté/ }))
  const AIDE_SANS_RELEVE = 'Solde du relevé de la banque à cette date ; négatif : découvert.'

  it('aucun relevé importé sur le compte : champ vide, comme avant', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await rendre()
    ouvrir()
    expect(champSolde().value).toBe('')
    expect(aide()).toBe(AIDE_SANS_RELEVE)
  })

  it('relevé clos avant la date proposée : solde de clôture pré-rempli, source dite avec la réserve ; date du relevé : sans réserve', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    ouvrir()
    expect(champDate().value).toBe(AUJOURDHUI_ISO)
    expect(champSolde().value).toBe('472,94')
    expect(aide()).toBe(
      'Solde de clôture du relevé du 05/05/2026, antérieur à la date de l’arrêté\u00A0: à vérifier, modifiable\u00A0; négatif\u00A0: découvert.',
    )
    fireEvent.change(champDate(), { target: { value: '2026-05-05' } })
    expect(champSolde().value).toBe('472,94')
    expect(aide()).toBe('Solde de clôture du relevé du 05/05/2026, modifiable\u00A0; négatif\u00A0: découvert.')
    // Avant la clôture du relevé : plus rien à proposer.
    fireEvent.change(champDate(), { target: { value: '2026-05-04' } })
    expect(champSolde().value).toBe('')
    expect(aide()).toBe(AIDE_SANS_RELEVE)
  })

  it('solde proposé enregistré tel quel : arrêté ouvert au solde de clôture du relevé', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    ouvrir()
    fireEvent.change(champDate(), { target: { value: '2026-05-05' } })
    const avant = pushCourant.mock.calls.length
    await act(async () => {
      fireEvent.click(dialogue().getByRole('button', { name: /Enregistrer/ }))
    })
    await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
    expect(pushCourant.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Arrêté ouvert' })
    const { arretes } = await listerArretes(banqueId)
    expect(arretes.map((arrete) => [arrete.dateArrete, arrete.soldeBanqueCentimes])).toEqual([['2026-05-05', 47_294]])
  })

  it('saisie à la main : elle remplace le solde proposé, reste quand la date change, et c’est elle qui est enregistrée', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    ouvrir()
    fireEvent.change(champSolde(), { target: { value: '500' } })
    expect(aide()).toBe(AIDE_SANS_RELEVE)
    fireEvent.change(champDate(), { target: { value: '2026-05-05' } })
    expect(champSolde().value).toBe('500')
    expect(aide()).toBe(AIDE_SANS_RELEVE)
    const avant = pushCourant.mock.calls.length
    await act(async () => {
      fireEvent.click(dialogue().getByRole('button', { name: /Enregistrer/ }))
    })
    await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
    expect((await listerArretes(banqueId)).arretes.map((arrete) => arrete.soldeBanqueCentimes)).toEqual([50_000])
  })

  it('champ vidé à la main : il reste vide (le solde proposé ne revient pas de lui-même)', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    ouvrir()
    fireEvent.change(champSolde(), { target: { value: '' } })
    expect(champSolde().value).toBe('')
    expect(aide()).toBe(AIDE_SANS_RELEVE)
  })

  it('relevé importé à l’écran, puis « Nouvel arrêté » sans recharger : son solde est proposé', async () => {
    await rendre()
    analyser(CAMT_MAI)
    await importerALEcran()
    ouvrir()
    expect(champSolde().value).toBe('472,94')
  })

  it('autre compte de la copropriété, sans relevé : rien n’est proposé pour lui', async () => {
    await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Second compte', intitule: null, iban: IBAN_AUTRE, bic: null, etablissement: null })
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    fireEvent.change(within(panneau()).getByLabelText('Compte rapproché'), { target: { value: (await ajDb.banques.toArray()).find((banque) => banque.id !== banqueId)?.id } })
    await patienter()
    ouvrir()
    expect(champSolde().value).toBe('')
    expect(aide()).toBe(AIDE_SANS_RELEVE)
  })
})

describe('solde proposé : texte du champ et aide (fonctions pures)', () => {
  it('centimes → saisie relue par le contrôle du formulaire, au centime près, découvert compris', () => {
    expect(saisieDuSolde(47_294)).toBe('472,94')
    expect(saisieDuSolde(-12_706)).toBe('-127,06')
    expect(saisieDuSolde(0)).toBe('0,00')
    expect(saisieDuSolde(-5)).toBe('-0,05')
    expect(saisieDuSolde(123_456_789)).toBe('1234567,89')
    for (const centimes of [47_294, -12_706, 0, -5, 5, 100, 123_456_789, -99]) expect(soldeSaisiVersCentimes(saisieDuSolde(centimes))).toBe(centimes)
  })

  it('aide : source « relevé du JJ/MM/AAAA », réserve quand le relevé est clos avant la date de l’arrêté', () => {
    expect(aideSoldeBanque(null)).toBe('Solde du relevé de la banque à cette date ; négatif : découvert.')
    expect(aideSoldeBanque({ centimes: 1, dateReleve: '2026-05-05', anterieur: false })).toBe(
      'Solde de clôture du relevé du 05/05/2026, modifiable\u00A0; négatif\u00A0: découvert.',
    )
    expect(aideSoldeBanque({ centimes: 1, dateReleve: '2026-05-05', anterieur: true })).toBe(
      'Solde de clôture du relevé du 05/05/2026, antérieur à la date de l’arrêté\u00A0: à vérifier, modifiable\u00A0; négatif\u00A0: découvert.',
    )
  })
})
