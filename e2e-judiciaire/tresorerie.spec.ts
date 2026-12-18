// Écran « Banque et recouvrement » (#tresorerie) : import d'un relevé, relevé reconnu après rechargement, arrêté de
// rapprochement. L'écran lit et écrit la base locale dans les deux modes (démonstration comprise).
//
// Données réelles : copropriété créée à l'écran, compte créé avec l'IBAN des relevés de test (déjà publié dans le dépôt),
// relevé CFONB 120 envoyé comme un fichier (vrai FileReader du navigateur, ce que jsdom ne couvre pas). Le fichier de test
// porte aussi un second compte : ses lignes sont retirées, comme dans les tests Vitest de l'écran, sinon l'import est
// bloqué. Les relevés (30/09 au 06/10/2026) précèdent la date figée du 01/12/2026.
// Non couvert ici : l'annulation d'un relevé importé (motif à saisir), le relevé camt.053.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import {
  test,
  expect,
  attendreToast,
  champ,
  choisirCopro,
  COPRO_FICTIVE,
  creerCopropriete,
  ouvrirEcran,
  panneau,
  verifierCoproChoisie,
} from './fixtures'

const DOSSIER_RELEVES = join(__dirname, '..', 'tests', 'administrateur-judiciaire', 'fixtures', 'releves')
/** Relevés 1 et 3 du fichier CFONB : ceux du seul compte 12345 00010 00012345678 (4 mouvements, puis 1). */
const CFONB_UN_COMPTE = readFileSync(join(DOSSIER_RELEVES, 'releve-nominal.cfonb120.txt'), 'latin1')
  .replaceAll('\r\n', '\n')
  .split('\n')
  .filter((ligne) => !ligne.includes('00087654321'))
  .join('\n')
const FICHIER_CFONB = { name: 'releve-un-compte.cfonb120.txt', mimeType: 'text/plain', buffer: Buffer.from(CFONB_UN_COMPTE, 'latin1') }
/** IBAN du compte des relevés de test (tests/administrateur-judiciaire/fixtures/releves/). */
const IBAN_RELEVES = 'FR76 1234 5000 1000 0123 4567 849'

const titreEcran = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Banque et recouvrement', exact: true })

test.describe('Banque et recouvrement, démonstration', () => {
  test('« Exemple », analyse et import sur le compte fictif ; après rechargement, ses lignes sont des doublons écartés', async ({ page }) => {
    await ouvrirEcran(page, 'tresorerie', 'Banque et recouvrement')
    // Le compte fictif de la démonstration est sur « Le Clos des Vignes » (lib/administrateur-judiciaire/db/seed-demo.ts).
    await choisirCopro(page, 'Le Clos des Vignes')
    const importer = panneau(page, 'Importer un relevé')
    const boutonImporter = importer.getByRole('button', { name: /^Importer \d+ ligne/ })

    await importer.getByRole('button', { name: 'Exemple', exact: true }).click()
    await importer.getByRole('button', { name: 'Analyser' }).click()
    await expect(boutonImporter).toHaveText('Importer 2 lignes')
    await boutonImporter.click()
    await attendreToast(page, 'Relevé importé')

    await page.reload()
    await expect(titreEcran(page)).toBeVisible()
    await verifierCoproChoisie(page, 'Le Clos des Vignes')
    await importer.getByRole('button', { name: 'Exemple', exact: true }).click()
    await importer.getByRole('button', { name: 'Analyser' }).click()
    // Un CSV n'a pas d'empreinte de relevé : ses lignes déjà importées sont écartées une à une.
    await expect(importer.getByText('2 doublons déjà importés, écartés', { exact: true })).toBeVisible()
    await expect(boutonImporter).toHaveText('Importer 0 ligne')
    await expect(boutonImporter).toBeDisabled()
  })
})

test.describe('Banque et recouvrement, données réelles', () => {
  test.use({ mode: 'reel' })

  test('compte du relevé, import CFONB 120 par fichier, relevé reconnu après rechargement, arrêté refusé puis abandonné', async ({ page }) => {
    await creerCopropriete(page)
    await ouvrirEcran(page, 'tresorerie', 'Banque et recouvrement')
    await verifierCoproChoisie(page, COPRO_FICTIVE.nom)

    // Compte bancaire du mandat, à l'IBAN des relevés de test.
    const comptes = panneau(page, 'Comptes bancaires du mandat')
    await comptes.getByRole('button', { name: 'Nouveau compte' }).click()
    const compte = page.getByRole('dialog', { name: 'Nouveau compte bancaire' })
    await champ(compte, 'Libellé').fill('Compte principal')
    await champ(compte, 'IBAN').fill(IBAN_RELEVES)
    await compte.getByRole('button', { name: 'Enregistrer' }).click()
    await attendreToast(page, 'Compte enregistré')
    await expect(compte).toBeHidden()
    // IBAN affiché par groupes de quatre (espaces ordinaires ou insécables).
    await expect(comptes.getByRole('table', { name: 'Comptes bancaires du mandat' })).toContainText(new RegExp(IBAN_RELEVES.replace(/ /g, '\\s?')))

    // Relevé CFONB 120 choisi comme fichier : 2 relevés, 5 lignes.
    const importer = panneau(page, 'Importer un relevé')
    const boutonImporter = importer.getByRole('button', { name: /^Importer \d+ ligne/ })
    await champ(importer, 'Fichier de relevé').setInputFiles(FICHIER_CFONB)
    await expect(champ(importer, 'Relevé bancaire')).not.toHaveValue('')
    await importer.getByRole('button', { name: 'Analyser' }).click()
    await expect(importer.getByText('Format lu : CFONB 120')).toBeVisible()
    await expect(boutonImporter).toHaveText('Importer 5 lignes')
    await boutonImporter.click()
    await attendreToast(page, 'Relevé importé')
    await expect(importer.getByRole('heading', { level: 4, name: 'Relevés importés (2)' })).toBeVisible()

    // Après rechargement : relevés gardés, et le même fichier est reconnu, rien à importer.
    await page.reload()
    await expect(titreEcran(page)).toBeVisible()
    await expect(importer.getByRole('heading', { level: 4, name: 'Relevés importés (2)' })).toBeVisible()
    await champ(importer, 'Fichier de relevé').setInputFiles(FICHIER_CFONB)
    await expect(champ(importer, 'Relevé bancaire')).not.toHaveValue('')
    await importer.getByRole('button', { name: 'Analyser' }).click()
    await expect(importer.getByText('2 relevés déjà importés', { exact: true })).toBeVisible()
    await expect(boutonImporter).toHaveText('Importer 0 ligne')
    await expect(boutonImporter).toBeDisabled()

    // Rapprochement : arrêté ouvert au 01/12/2026 avec un solde banque qui ne tombe pas juste, clôture refusée, abandon.
    await panneau(page, 'Rapprochement bancaire').getByRole('button', { name: 'Nouvel arrêté' }).click()
    const arrete = page.getByRole('dialog', { name: 'Nouvel arrêté — Compte principal' })
    await champ(arrete, 'Date de l’arrêté').fill('2026-12-01')
    await champ(arrete, 'Solde banque').fill('1000,00')
    await arrete.getByRole('button', { name: 'Enregistrer' }).click()
    await attendreToast(page, 'Arrêté ouvert')
    const rapprochement = panneau(page, 'Rapprochement au 01/12/2026')
    await expect(rapprochement).toBeVisible()

    await rapprochement.getByRole('button', { name: 'Clôturer l’arrêté du 01/12/2026' }).click()
    await attendreToast(page, 'Clôture refusée')

    await rapprochement.getByRole('button', { name: 'Abandonner l’arrêté du 01/12/2026' }).click()
    const abandon = page.getByRole('dialog', { name: 'Abandonner l’arrêté' })
    await abandon.getByRole('button', { name: 'Abandonner l’arrêté' }).click()
    await attendreToast(page, 'Arrêté abandonné')
    const apres = panneau(page, 'Rapprochement bancaire')
    await expect(apres.getByText('Aucun arrêté en cours ni clôturé pour ce compte.')).toBeVisible()
    await expect(apres.getByRole('table', { name: 'Arrêtés du compte' })).toContainText('Abandonné')
  })
})
