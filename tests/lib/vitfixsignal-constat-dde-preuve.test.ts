// @vitest-environment node
// tests/lib/vitfixsignal-constat-dde-preuve.test.ts
//
// Preuve de signalement du constat amiable dégât des eaux (plan Signal'Eau, tâche 2) : jeton signé que la route de
// dépôt rend quand le constat est proposé. Le lien d'invitation de la partie B et la demande de devis l'exigeront : le
// seul jeton du QR code, visible sur l'affiche, ne suffit pas.
//   - forme `<signalementId>.<coproprieteId>.<expiration en secondes, 10 chiffres>.<HMAC-SHA-256, 64 hex>`, valable
//     30 jours ; message signé JSON ['v1', signalementId, coproprieteId, expiration] ;
//   - clé HMAC dérivée par HKDF-SHA-256 (sel « vitfix », info « vitfixsignal-constat-preuve-v1 ») du secret des liens de
//     diffusion (VITFIXSIGNAL_CLE_LIENS_DIFFUSION), dont la dérivation est partagée avec les liens de désinscription
//     (lib/vitfixsignal/cle-hkdf.ts) ;
//   - vérification : expirée, altérée, signée par une autre clé, clé absente → null ; forme refusée avant tout calcul ;
//   - clé absente : aucune preuve signée ;
//   - client : envoyerSignalementQr rend la preuve reçue (preuveConstat), null sinon.
// Secrets de test passés dans un objet d'environnement ; identifiants fictifs.

import { createHmac, hkdfSync } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  FORMAT_PREUVE_CONSTAT_QR, VALIDITE_PREUVE_CONSTAT_JOURS, signerPreuveConstatQr, verifierPreuveConstatQr,
} from '@/lib/vitfixsignal/constat-dde/preuve'
import { envoyerSignalementQr } from '@/lib/vitfixsignal/api'
import { construireSaisieQr, VALEURS_INITIALES_QR } from '@/lib/vitfixsignal/formulaire'
import { ANCIENS_NOMS_VARIABLES_QR } from '@/lib/vitfixsignal/ancien-nom'

const CLE = 'cle-de-test-pour-la-preuve-du-constat-dde'
const AUTRE_CLE = 'autre-cle-de-test-pour-la-preuve-du-constat'
const ENV = { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: CLE }
const SIGNALEMENT = '5f2c9a1e-1111-4222-8333-444444444444'
const COPROPRIETE = '7c6b5a49-3827-4165-9504-a3b2c1d0e9f8'
/** 10/12/2026 09:00 UTC, multiple de 1 000 ms : l'expiration tombe sur une seconde ronde. */
const MAINTENANT = Date.UTC(2026, 11, 10, 9, 0, 0)
const JOUR_MS = 86_400_000
const EXPIRATION = MAINTENANT / 1000 + 30 * 86_400

/** Signature attendue, calculée par node:crypto (oracle indépendant de crypto.subtle). */
function hmacAttendu(secret: string, signalementId: string, coproprieteId: string, expiration: string): string {
  const cle = Buffer.from(hkdfSync('sha256', secret, 'vitfix', 'vitfixsignal-constat-preuve-v1', 32))
  return createHmac('sha256', cle).update(JSON.stringify(['v1', signalementId, coproprieteId, expiration])).digest('hex')
}

async function preuve(p: { signalementId?: string; coproprieteId?: string; maintenant?: number } = {}, env: Record<string, string | undefined> = ENV) {
  const r = await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE, maintenant: MAINTENANT, ...p }, env)
  if (!r) throw new Error('preuve non signée')
  return r
}

/** Remplace le caractère d'indice i par un autre de même alphabet. */
function alterer(texte: string, i: number): string {
  const autre = texte[i] === '0' ? '1' : '0'
  return `${texte.slice(0, i)}${autre}${texte.slice(i + 1)}`
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('signature de la preuve', () => {
  it('30 jours de validité', () => {
    expect(VALIDITE_PREUVE_CONSTAT_JOURS).toBe(30)
  })

  it('forme exacte : identifiants, expiration à 30 jours en secondes (10 chiffres), HMAC égal à l’oracle node:crypto', async () => {
    const p = await preuve()
    expect(p).toBe(`${SIGNALEMENT}.${COPROPRIETE}.${EXPIRATION}.${hmacAttendu(CLE, SIGNALEMENT, COPROPRIETE, String(EXPIRATION))}`)
    expect(p).toMatch(FORMAT_PREUVE_CONSTAT_QR)
    expect(p.split('.')[2]).toMatch(/^\d{10}$/)
  })

  it('même entrée, même clé → même preuve ; autre clé → autre preuve', async () => {
    expect(await preuve()).toBe(await preuve())
    expect(await preuve({}, { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: AUTRE_CLE })).not.toBe(await preuve())
  })

  it('identifiants en majuscules : ramenés en minuscules (forme de la base)', async () => {
    expect(await preuve({ signalementId: SIGNALEMENT.toUpperCase(), coproprieteId: COPROPRIETE.toUpperCase() })).toBe(await preuve())
  })

  it('clé absente, vide ou trop courte (moins de 32 caractères) → null', async () => {
    for (const env of [{}, { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: '' }, { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: 'x'.repeat(31) }]) {
      expect(await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE }, env)).toBeNull()
    }
  })

  it('identifiant hors format UUID → TypeError (rien d’autre n’entre dans la preuve)', async () => {
    await expect(signerPreuveConstatQr({ signalementId: 'abc', coproprieteId: COPROPRIETE }, ENV)).rejects.toThrow(TypeError)
    await expect(signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: `${COPROPRIETE}.x` }, ENV)).rejects.toThrow(TypeError)
  })

  it('environnement par défaut : process.env (nom actuel du secret, sinon son ancien nom)', async () => {
    vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', CLE)
    expect(await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE, maintenant: MAINTENANT })).toBe(await preuve())
    vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', '')
    vi.stubEnv(ANCIENS_NOMS_VARIABLES_QR.VITFIXSIGNAL_CLE_LIENS_DIFFUSION, CLE)
    expect(await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE, maintenant: MAINTENANT })).toBe(await preuve())
    vi.stubEnv(ANCIENS_NOMS_VARIABLES_QR.VITFIXSIGNAL_CLE_LIENS_DIFFUSION, '')
    expect(await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE })).toBeNull()
  })
})

describe('vérification de la preuve', () => {
  it('signe puis vérifie : identifiants et fin de validité (millisecondes, comme Date.now())', async () => {
    expect(await verifierPreuveConstatQr(await preuve(), ENV, MAINTENANT)).toEqual({
      signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE, expireLe: EXPIRATION * 1000,
    })
  })

  it('comparaison par crypto.subtle.verify (temps constant)', async () => {
    const p = await preuve()
    const verify = vi.spyOn(crypto.subtle, 'verify')
    expect(await verifierPreuveConstatQr(p, ENV, MAINTENANT)).not.toBeNull()
    expect(verify).toHaveBeenCalledTimes(1)
  })

  it('valable jusqu’à la seconde d’expiration comprise ; expirée ensuite, et à maintenant + 31 jours', async () => {
    const p = await preuve()
    expect(await verifierPreuveConstatQr(p, ENV, MAINTENANT + 29 * JOUR_MS)).not.toBeNull()
    expect(await verifierPreuveConstatQr(p, ENV, MAINTENANT + 30 * JOUR_MS)).not.toBeNull()
    expect(await verifierPreuveConstatQr(p, ENV, MAINTENANT + 30 * JOUR_MS + 1)).toBeNull()
    expect(await verifierPreuveConstatQr(p, ENV, MAINTENANT + 31 * JOUR_MS)).toBeNull()
  })

  it('instant illisible (NaN, infini) → null : jamais une preuve tenue pour non expirée faute de date', async () => {
    const p = await preuve()
    for (const instant of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(await verifierPreuveConstatQr(p, ENV, instant), String(instant)).toBeNull()
    }
  })

  it('environnement et instant par défaut : process.env et Date.now()', async () => {
    vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', CLE)
    const recente = await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE })
    expect(recente).not.toBeNull()
    expect(await verifierPreuveConstatQr(recente as string)).toMatchObject({ signalementId: SIGNALEMENT, coproprieteId: COPROPRIETE })
    expect(await verifierPreuveConstatQr(recente as string, undefined, Date.now() + 31 * JOUR_MS)).toBeNull()
  })

  it('un caractère du HMAC changé → null (chaque position testée)', async () => {
    const p = await preuve()
    const debutHmac = p.lastIndexOf('.') + 1
    for (let i = debutHmac; i < p.length; i += 1) expect(await verifierPreuveConstatQr(alterer(p, i), ENV, MAINTENANT)).toBeNull()
  })

  it('identifiants ou expiration changés, HMAC gardé → null (une preuve ne se recopie pas sur un autre signalement)', async () => {
    const p = await preuve()
    const [, copro, expiration, hmac] = p.split('.')
    const autreSignalement = '5f2c9a1e-1111-4222-8333-444444444445'
    expect(await verifierPreuveConstatQr(`${autreSignalement}.${copro}.${expiration}.${hmac}`, ENV, MAINTENANT)).toBeNull()
    expect(await verifierPreuveConstatQr(`${SIGNALEMENT}.${SIGNALEMENT}.${expiration}.${hmac}`, ENV, MAINTENANT)).toBeNull()
    expect(await verifierPreuveConstatQr(`${SIGNALEMENT}.${copro}.${Number(expiration) + 86_400}.${hmac}`, ENV, MAINTENANT)).toBeNull()
    // Identifiants échangés.
    expect(await verifierPreuveConstatQr(`${copro}.${SIGNALEMENT}.${expiration}.${hmac}`, ENV, MAINTENANT)).toBeNull()
  })

  it('signée par une autre clé, ou clé absente à la vérification → null', async () => {
    const p = await preuve({}, { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: AUTRE_CLE })
    expect(await verifierPreuveConstatQr(p, ENV, MAINTENANT)).toBeNull()
    expect(await verifierPreuveConstatQr(await preuve(), {}, MAINTENANT)).toBeNull()
  })

  it('HMAC de l’oracle sous un autre contexte HKDF (liens de désinscription) → null', async () => {
    const cle = Buffer.from(hkdfSync('sha256', CLE, 'vitfix', 'vitfixsignal-desinscription-v1', 32))
    const hmac = createHmac('sha256', cle).update(JSON.stringify(['v1', SIGNALEMENT, COPROPRIETE, String(EXPIRATION)])).digest('hex')
    expect(await verifierPreuveConstatQr(`${SIGNALEMENT}.${COPROPRIETE}.${EXPIRATION}.${hmac}`, ENV, MAINTENANT)).toBeNull()
  })

  it('forme invalide (« abc », 10 000 caractères, majuscules, séparateur en plus) → null sans aucun calcul', async () => {
    const valide = await preuve()
    const espions = (['importKey', 'deriveKey', 'deriveBits', 'sign', 'verify', 'digest'] as const).map((m) => vi.spyOn(crypto.subtle, m))
    const formes = [
      'abc', '', 'a'.repeat(10_000), `${valide}${'a'.repeat(10_000 - valide.length)}`, valide.toUpperCase(), `${valide}.`,
      ` ${valide}`, `${valide}\n`, valide.slice(0, -1), valide.replace(/\.(\d{10})\./, '.$1$1.'),
    ]
    for (const forme of formes) expect(await verifierPreuveConstatQr(forme, ENV, MAINTENANT), JSON.stringify(forme.slice(0, 40))).toBeNull()
    for (const espion of espions) expect(espion).not.toHaveBeenCalled()
  })

  it('forme : une regex sans retour arrière (classes de longueur fixe, aucun quantificateur imbriqué)', () => {
    expect(FORMAT_PREUVE_CONSTAT_QR.source).toBe(
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.\\d{10}\\.[0-9a-f]{64}$',
    )
    expect(FORMAT_PREUVE_CONSTAT_QR.flags).toBe('')
  })
})

describe('API cliente : dépôt, preuve du constat', () => {
  const saisie = construireSaisieQr({ ...VALEURS_INITIALES_QR, lieu: 'logement' }, '0123456789abcdef0123456789abcdef', 'fr')
  const signalement = { id: SIGNALEMENT, numero: '5F2C9A1E', creeLe: '2026-12-10T09:00:00.000Z', emailEnvoye: true, confirmationEnvoyee: true }
  const reponse = (corps: Record<string, unknown>) => (async () => new Response(JSON.stringify(corps), { status: 200 })) as unknown as typeof fetch

  it('constatDde.preuve reçue → preuveConstat', async () => {
    const p = await preuve()
    expect(await envoyerSignalementQr(saisie, reponse({ signalement, constatDde: { preuve: p } }))).toEqual({ ok: true, ...signalement, preuveConstat: p })
  })

  it('constatDde nul, absent (serveur d’avant) ou preuve hors forme → preuveConstat: null', async () => {
    for (const constatDde of [null, undefined, {}, { preuve: 42 }, { preuve: 'abc' }, { preuve: `${await preuve()} ` }]) {
      expect(await envoyerSignalementQr(saisie, reponse({ signalement, constatDde }))).toMatchObject({ ok: true, preuveConstat: null })
    }
  })
})
