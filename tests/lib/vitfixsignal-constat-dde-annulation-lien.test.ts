// tests/lib/vitfixsignal-constat-dde-annulation-lien.test.ts
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 13, correction du tour 1, arbitrage 39) : annulation du lien de l'autre
// partie depuis la page du QR code, avant l'effacement du brouillon. Module SANS AUCUN IMPORT (il entre dans le paquet de
// la page) ; jamais d'exception ; vrai quand plus rien ne reste ouvert. Données fictives.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { annulerLienConstatQr, dateHeureLienConstatQr } from '@/lib/vitfixsignal/constat-dde/annulation-lien'

const ID = '11111111-2222-4333-8444-555555555555'
const SUIVI = 'd'.repeat(64)
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
const reponseDe = (corps: unknown, status = 200) => vi.fn(async () => json(corps, status)) as unknown as typeof fetch & ReturnType<typeof vi.fn>

describe('annulation du lien depuis la page du QR code', () => {
  it('POST de la route de suivi, action « annuler », sans cookie ni Referer, jamais en cache', async () => {
    const f = reponseDe({ etat: 'annule' })
    expect(await annulerLienConstatQr(ID, SUIVI, f)).toBe(true)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/vitfixsignal/constat/suivi')
    expect(init).toMatchObject({ method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' } })
    expect(JSON.parse(String(init.body))).toEqual({ id: ID, suivi: SUIVI, action: 'annuler' })
  })

  it.each([
    [200, { etat: 'annule' }, true],
    [200, { etat: 'repris' }, true],
    [200, { etat: 'expire' }, true],
    [404, { etat: 'introuvable' }, true],
    // Rien n'a été annulé : le lien reste utilisable.
    [200, { etat: 'en_attente' }, false],
    [200, { etat: 'repondu' }, false],
    [200, null, false],
    [429, { error: 'Too many requests. Please wait before retrying.' }, false],
    [500, { error: 'serveur' }, false],
    [404, { error: 'introuvable' }, false],
  ])('réponse %i %j : %s', async (status, corps, attendu) => {
    expect(await annulerLienConstatQr(ID, SUIVI, reponseDe(corps, status))).toBe(attendu)
  })

  it('réseau coupé : faux, sans exception', async () => {
    const coupe = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    await expect(annulerLienConstatQr(ID, SUIVI, coupe)).resolves.toBe(false)
  })

  it('échéance du lien : date et heure du téléphone ; date illisible : rien', () => {
    expect(dateHeureLienConstatQr('2027-01-08T09:00:00.000Z')).toBe(
      new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date('2027-01-08T09:00:00.000Z')),
    )
    expect(dateHeureLienConstatQr('pas une date')).toBe('')
  })

  it('module sans aucun import : il n’alourdit pas le paquet de la page du QR code', () => {
    const source = readFileSync(join(process.cwd(), 'lib/vitfixsignal/constat-dde/annulation-lien.ts'), 'utf8')
    expect(source).not.toMatch(/^\s*import\b/m)
    expect(source).not.toMatch(/\brequire\s*\(|\bimport\s*\(/)
  })
})
