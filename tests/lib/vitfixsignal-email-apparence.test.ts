// @vitest-environment node
// tests/lib/vitfixsignal-email-apparence.test.ts
//
// Les huit e-mails de Vitfix Signal alignés sur la maquette H du 02/12/2026 (décision du référent métier : tous dans le même
// lot, pour qu'un déclarant ne reçoive pas un accusé noir et jaune puis une diffusion bleu et doré) : bandeau noir, logo en
// texte (« VIT » jaune, « FIX » et « Signal » blancs), couleurs du site, plus aucune couleur de l'ancienne apparence.
// Exception voulue : la diffusion aux déclarants est écrite au nom du cabinet (aucune mention de Vitfix) : le nom du cabinet
// remplace le logo. Les polices du site ne se chargent que dans les messageries qui chargent les polices web (repli Arial).
// Données fictives.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(), sendBatchEmails: vi.fn(), sendBatchEmailsDetaille: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() } }))

import {
  templateAccesGestionnaireQr, templateAlerteAdministrateurQr, templateConfirmationAdresseQr, templateConfirmationQr,
  templateCopieCabinetDiffusionQr, templateDiffusionQr, templateSignalementQr, type DiffusionFigeeQr,
} from '@/lib/vitfixsignal/email'
import type { SignalementQr } from '@/lib/vitfixsignal/types'

const ANCIENNES = ['#0D1B2E', '#C9A84C', '#F7F4EE', '#E4DDD0', '#4A5E78', '#8A9BB0', '#9B2C20', 'VITFIX SIGNAL']
const COPRO = { nom: 'Résidence Exemple', adresse: '12 rue Exemple' }

const signalement = (sur: Partial<SignalementQr> = {}): SignalementQr => ({
  id: '5f2c9a1e-1111-4222-8333-444444444444', coproprieteId: 'c1', coproprieteNom: 'Résidence Exemple',
  prenom: 'Alex', nom: 'Exemple', telephone: '06 12 34 56 78', email: 'alex@exemple.test',
  batiment: 'B', etage: '4', numLot: '12', estPartieCommune: false, zoneSignalee: '',
  typeIntervention: 'Plomberie', description: 'Fuite', priorite: 'normale', statut: 'en_attente', langue: 'fr',
  emailEnvoyeLe: null, emailErreur: null, confirmationEnvoyeeLe: null, confirmationErreur: null,
  qualiteDeclarant: null, adresseProposee: '', signalementLieId: null,
  creeLe: '2026-11-04T13:05:00.000Z', misAJourLe: '2026-11-04T13:05:00.000Z', ...sur,
} as SignalementQr)

const diffusion: DiffusionFigeeQr = {
  id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a', langue: 'fr', modele: 'coupure_eau', cabinetNom: 'Cabinet Exemple', cabinetIdentifiant: 'cabinet-exemple',
  coproprieteNom: 'Résidence Exemple', contactEmail: 'contact@cabinet-exemple.test', politiqueUrl: 'https://cabinet-exemple.test/confidentialite',
  expediteur: '"Cabinet Exemple" <diffusion@envoi.exemple.test>', objet: 'Coupure d’eau le 14/11', texte: 'L’eau sera coupée le 14/11.',
  portee: 'batiment', libellePerimetre: 'Bâtiment B', creeLe: '2026-11-13T09:00:00.000Z', nbDestinataires: 12, acteurProfil: 'super_admin',
  instructionReference: 'courriel du 12/11/2026', instructionRecueLe: '2026-11-12',
}

const JETON = `${'a'.repeat(32)}.${'b'.repeat(64)}`
const PRODUIT: Array<[string, string]> = [
  ['signalement au gestionnaire', templateSignalementQr({ copropriete: COPRO, signalement: signalement() }).html],
  ['signalement urgent à l’administrateur', templateSignalementQr({ copropriete: COPRO, signalement: signalement({ priorite: 'urgente' }) }).html],
  ['accusé de réception FR', templateConfirmationQr({ copropriete: { nom: COPRO.nom }, signalement: signalement() }).html],
  ['accusé de réception PT', templateConfirmationQr({ copropriete: { nom: COPRO.nom }, signalement: signalement({ langue: 'pt' }) }).html],
  ['alerte à l’administrateur', templateAlerteAdministrateurQr({ objet: 'Objet', texte: 'Texte', lien: 'https://vitfix.io/fr/vitfixsignal/' }).html],
  ['confirmation d’adresse', templateConfirmationAdresseQr({ nomCourt: 'Alex E.', cabinet: 'Cabinet Exemple', lien: `https://vitfix.io/cabinet-exemple/confirmation-adresse/#${JETON}` }).html],
  ['copie de la diffusion au cabinet', templateCopieCabinetDiffusionQr(diffusion).html],
  ['ouverture de l’accès', templateAccesGestionnaireQr({ nomCourt: 'Alex E.', cabinet: 'Cabinet Exemple', lien: `https://vitfix.io/cabinet-exemple/invitation/#${JETON}` }).html],
]
const AU_NOM_DU_CABINET: Array<[string, string]> = [
  ['diffusion aux déclarants', templateDiffusionQr(diffusion, JETON).html],
]

describe('e-mails du produit : logo en texte sur bandeau noir', () => {
  it.each(PRODUIT)('%s', (_nom, html) => {
    expect(html).toContain('background:#0D0D0D;padding:24px 32px 26px')
    expect(html).toContain('role="img" aria-label="Vitfix Signal"')
    expect(html).toContain('<span style="color:#FFD600;">VIT</span>FIX')
    expect(html).toContain('background:#FAFAFA')
    expect(html).toContain("'DM Sans',Arial")
    expect(html).toContain("'Montserrat'")
    for (const ancienne of ANCIENNES) expect(html, ancienne).not.toContain(ancienne)
  })
})

describe('e-mails au nom du cabinet : bandeau noir, nom du cabinet, aucune mention de Vitfix', () => {
  it.each(AU_NOM_DU_CABINET)('%s', (_nom, html) => {
    expect(html).toContain('background:#0D0D0D;padding:24px 32px 26px')
    expect(html).toContain('Cabinet Exemple')
    expect(html).not.toContain('aria-label="Vitfix Signal"')
    // Le domaine vitfix.io n'apparaît que dans l'adresse technique des liens.
    expect(html.replace(/href="[^"]*"/g, '')).not.toMatch(/vitfix/i)
    for (const ancienne of ANCIENNES) expect(html, ancienne).not.toContain(ancienne)
  })
})

describe('boutons et pastilles des e-mails', () => {
  it('bouton d’action : jaune à texte noir (13,76:1), coins de 8 px', () => {
    const html = templateAccesGestionnaireQr({ nomCourt: 'Alex E.', cabinet: 'Cabinet Exemple', lien: `https://vitfix.io/cabinet-exemple/invitation/#${JETON}` }).html
    expect(html).toMatch(/background:#FFD600;color:#0D0D0D;padding:12px 22px;border-radius:8px/)
  })
  it('bloc « Description » en tuile (#FAFAFA, contour #EFEFEF, 14 px)', () => {
    const html = templateSignalementQr({ copropriete: COPRO, signalement: signalement() }).html
    expect(html).toContain('padding:14px 16px;background:#FAFAFA;border:1.5px solid #EFEFEF;border-radius:14px')
  })
})
