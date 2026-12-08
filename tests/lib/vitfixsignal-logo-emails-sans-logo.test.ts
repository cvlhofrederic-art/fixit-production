// tests/lib/vitfixsignal-logo-emails-sans-logo.test.ts
//
// Logo d'un cabinet client (demande du 13/11/2026), non-régression des e-mails : SANS logo (cabinet qui n'en a
// pas, copropriété sans cabinet, migration 20261114 non appliquée), l'accusé de réception au déclarant et les e-mails
// de signalement aux destinataires sont OCTET POUR OCTET ceux d'avant le logo, et leur envoi est le même (mêmes champs,
// aucune pièce jointe). Les empreintes SHA-256 et les instantanés ci-dessous ont été écrits sur le code d'avant le logo
// (commit 055e7f24) : ils ne devaient plus bouger. Régénérés UNE fois le 02/12/2026 (nouvelle apparence des e-mails, maquette H :
// bandeau noir, logo en texte, couleurs du site) ; textes et destinataires inchangés. Le service d'e-mail est simulé ; données fictives.
// R70 du dossier téléphonie (14/11/2026, brouillon) : l'accusé d'un signalement URGENT porte en plus, en tête, la consigne
// d'appel aux secours (blocConsigneSecoursQr). Elle est vérifiée puis retirée avant le calcul des empreintes, qui restent
// celles d'avant : rien d'autre n'a changé dans l'accusé.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'node:crypto'

const h = vi.hoisted(() => ({
  sendEmail: vi.fn<(charge: unknown) => Promise<{ success: boolean; id?: string; error?: string }>>(async () => ({ success: true, id: 'mail-1' })),
  sendBatchEmails: vi.fn<(lot: unknown[]) => Promise<{ sent: number; failed: number; errors: string[] }>>(async (lot) => ({ sent: lot.length, failed: 0, errors: [] })),
}))
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail, sendBatchEmails: h.sendBatchEmails }))

const {
  blocConsigneSecoursQr, envoyerConfirmationQr, envoyerEmailsSignalementQr, templateConfirmationQr, templateSignalementQr,
} = await import('@/lib/vitfixsignal/email')
import type { DestinataireQr, SignalementQr } from '@/lib/vitfixsignal/types'

const empreinte = (texte: string): string => createHash('sha256').update(texte).digest('hex')

/** Accusé sans la consigne d'appel aux secours (R70), après avoir vérifié qu'elle y est une fois si et seulement si urgent. */
function sansConsigne(html: string, s: Pick<SignalementQr, 'priorite' | 'langue'>): string {
  const bloc = blocConsigneSecoursQr(s.langue)
  expect(html.split(bloc).length - 1).toBe(s.priorite === 'urgente' ? 1 : 0)
  return html.replace(bloc, '')
}

const signalement = (sur: Partial<SignalementQr> = {}): SignalementQr => ({
  id: '5f2c9a1e-1111-4222-8333-444444444444',
  coproprieteId: 'c1', coproprieteNom: 'Résidence Exemple',
  prenom: 'Prénom', nom: 'Déclarant', telephone: '06 00 00 00 00', email: 'declarant@exemple.test',
  batiment: 'B', etage: '4', numLot: '12', estPartieCommune: false, zoneSignalee: '',
  typeIntervention: 'Plomberie (fuite, colonne, robinetterie)', description: 'Fuite sous l’évier\n<b>texte</b>',
  priorite: 'urgente', statut: 'en_attente', langue: 'fr', emailEnvoyeLe: null, emailErreur: null,
  confirmationEnvoyeeLe: null, confirmationErreur: null,
  qualiteDeclarant: 'proprietaire', adresseProposee: '', signalementLieId: null,
  creeLe: '2026-11-04T13:05:00.000Z', misAJourLe: '2026-11-04T13:05:00.000Z',
  ...sur,
})

const POLITIQUE = { cabinet: 'Cabinet Exemple', url: 'https://cabinet-exemple.test/confidentialite' }

beforeEach(() => {
  h.sendEmail.mockClear()
  h.sendBatchEmails.mockClear()
})

describe('accusé de réception sans logo : HTML d’avant le logo', () => {
  it('FR (d’origine ; annonce et politique) et PT (parties communes, politique)', () => {
    const cas = [
      { s: signalement(), options: {} },
      { s: signalement(), options: { annoncerDiffusion: true, politique: POLITIQUE } },
      { s: signalement({ langue: 'pt', estPartieCommune: true, zoneSignalee: 'Escada', priorite: 'normale' }), options: { politique: POLITIQUE } },
    ]
    const sorties = cas.map(({ s, options }) => {
      const { subject, html: complet } = templateConfirmationQr({ copropriete: { nom: 'Résidence Exemple' }, signalement: s, ...options })
      const html = sansConsigne(complet, s)
      return { subject, html: empreinte(html), longueur: html.length }
    })
    expect(sorties).toMatchInlineSnapshot(`
      [
        {
          "html": "c239fc609c3ca972085278e68983854dbb488deb7b4f6c03f7b0249d415fd4c0",
          "longueur": 4939,
          "subject": "Votre signalement n° 5F2C9A1E a bien été enregistré — Résidence Exemple",
        },
        {
          "html": "554c8683147f07956c464af1fea216592008fd4f23c491412537262df241268c",
          "longueur": 5538,
          "subject": "Votre signalement n° 5F2C9A1E a bien été enregistré — Résidence Exemple",
        },
        {
          "html": "d67336b19aef0382f0e9aec798fb836904379b3d49a426e887506cb1623d679e",
          "longueur": 5328,
          "subject": "A sua ocorrência n.º 5F2C9A1E foi registada — Résidence Exemple",
        },
      ]
    `)
  })

  it('envoi : mêmes champs qu’avant, aucune pièce jointe', async () => {
    await envoyerConfirmationQr({ copropriete: { nom: 'Résidence Exemple' }, signalement: signalement() })
    expect(h.sendEmail).toHaveBeenCalledTimes(1)
    const charge = h.sendEmail.mock.calls[0][0] as Record<string, unknown>
    expect(Object.keys(charge).sort()).toEqual(['html', 'subject', 'tags', 'to'])
    expect({ ...charge, html: empreinte(sansConsigne(String(charge.html), signalement())) }).toMatchInlineSnapshot(`
      {
        "html": "c239fc609c3ca972085278e68983854dbb488deb7b4f6c03f7b0249d415fd4c0",
        "subject": "Votre signalement n° 5F2C9A1E a bien été enregistré — Résidence Exemple",
        "tags": [
          {
            "name": "type",
            "value": "vitfixsignal-confirmation",
          },
        ],
        "to": [
          "declarant@exemple.test",
        ],
      }
    `)
  })
})

describe('e-mails de signalement aux destinataires : HTML d’avant le logo (un lot, aucune pièce jointe)', () => {
  const destinataires: DestinataireQr[] = [
    { email: 'admin@exemple.test', type: 'administrateur', accesOuvert: false },
    { email: 'gestion@exemple.test', type: 'gestionnaire', accesOuvert: true },
    { email: 'cs@externe.test', type: 'saisi', accesOuvert: false },
  ]

  it('gabarits par type de destinataire', () => {
    const copropriete = { nom: 'Résidence Exemple', adresse: '1 rue Exemple, 13001 Marseille' }
    const sorties = (['administrateur', 'gestionnaire', 'saisi'] as const).map((destinataire) => {
      const { subject, html } = templateSignalementQr({ copropriete, signalement: signalement(), destinataire, lienSuivi: 'https://vitfix.io/cabinet-exemple/suivi/#signalements' })
      return { destinataire, subject, html: empreinte(html), longueur: html.length }
    })
    expect(sorties).toMatchInlineSnapshot(`
      [
        {
          "destinataire": "administrateur",
          "html": "e183d1d2ea71d413bb13a534d014a5270e0b4b1e6c4aa4094902d4b8a93db574",
          "longueur": 5651,
          "subject": "[Vitfix Signal] URGENT — n° 5F2C9A1E — Plomberie (fuite, colonne, robinetterie) — Résidence Exemple — lot 12",
        },
        {
          "destinataire": "gestionnaire",
          "html": "376dfa0c204ae9b1e52509fee1374e39e7a147ce127c91459b56e49fd1a8235d",
          "longueur": 5638,
          "subject": "[Vitfix Signal] URGENT — n° 5F2C9A1E — Plomberie (fuite, colonne, robinetterie) — Résidence Exemple — lot 12",
        },
        {
          "destinataire": "saisi",
          "html": "9327c2fb12884b4fc6881feb1ab484c51599a3fbd550b884a22ccb28500f88ad",
          "longueur": 5348,
          "subject": "[Vitfix Signal] URGENT — n° 5F2C9A1E — Plomberie (fuite, colonne, robinetterie) — Résidence Exemple — lot 12",
        },
      ]
    `)
  })

  it('envoi : un seul lot, mêmes champs qu’avant pour chaque message', async () => {
    await envoyerEmailsSignalementQr({
      destinataires, signalement: signalement(), copropriete: { nom: 'Résidence Exemple', adresse: '' },
      lienSuivi: 'https://vitfix.io/cabinet-exemple/suivi/#signalements',
    })
    expect(h.sendBatchEmails).toHaveBeenCalledTimes(1)
    expect(h.sendEmail).not.toHaveBeenCalled()
    const lot = h.sendBatchEmails.mock.calls[0][0] as Array<Record<string, unknown>>
    for (const m of lot) expect(Object.keys(m).sort()).toEqual(['html', 'replyTo', 'subject', 'tags', 'to'])
    expect(lot.map((m) => ({ ...m, html: empreinte(String(m.html)) }))).toMatchInlineSnapshot(`
      [
        {
          "html": "e306e8ebc78ff02b7adfc5d33d1bac4b9857709f6d894f6de1fb5800193f7c68",
          "replyTo": "declarant@exemple.test",
          "subject": "[Vitfix Signal] URGENT — n° 5F2C9A1E — Plomberie (fuite, colonne, robinetterie) — Résidence Exemple — lot 12",
          "tags": [
            {
              "name": "type",
              "value": "vitfixsignal",
            },
          ],
          "to": "admin@exemple.test",
        },
        {
          "html": "87cde1468218804f680487740ce747a1c9ee3da00975fa05a467e225c8aaf6e2",
          "replyTo": "declarant@exemple.test",
          "subject": "[Vitfix Signal] URGENT — n° 5F2C9A1E — Plomberie (fuite, colonne, robinetterie) — Résidence Exemple — lot 12",
          "tags": [
            {
              "name": "type",
              "value": "vitfixsignal",
            },
          ],
          "to": "gestion@exemple.test",
        },
        {
          "html": "00ad914c7bab498d3ecc72399c650e6722cf3f86765f9e63e030350c2fae991d",
          "replyTo": "declarant@exemple.test",
          "subject": "[Vitfix Signal] URGENT — n° 5F2C9A1E — Plomberie (fuite, colonne, robinetterie) — Résidence Exemple — lot 12",
          "tags": [
            {
              "name": "type",
              "value": "vitfixsignal",
            },
          ],
          "to": "cs@externe.test",
        },
      ]
    `)
  })
})
