// @vitest-environment node
// tests/worker/chemins-refuses.test.ts — requêtes refusées (404) par le Worker avant son cache et OpenNext
// (worker/chemins-refuses.ts) : requêtes de données du Pages Router sous toutes leurs écritures, paramètre __nextDataReq,
// /cdn-cgi/image/ venu de la bordure Cloudflare ; tout autre chemin passe, inchangé ; et le branchement dans le point
// d'entrée worker/index.ts.

import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { avecCheminsRefuses, cheminRefuse } from '@/worker/chemins-refuses'
import type { ContexteExecution } from '@/worker/cache-pages-publiques'

const ctx: ContexteExecution = { waitUntil: () => undefined }
const BORDURE = { 'cf-ray': '8f1a2b3c4d5e6f70-LIS' }
const requete = (chemin: string, init: RequestInit = {}) => new Request(`https://vitfix.io${chemin}`, init)

describe('cheminRefuse : requêtes de données du Pages Router (aucun dossier pages/)', () => {
  it.each([
    '/_next/data/b1d2c3/fr/page.json',
    '/_next/data/b1d2c3/fr/rubrique/page.json',
    '/_next/data/b1d2c3fr/page.json',
    '/_next/data/b1d2c3/fr/page/x/..json',
    '/_next/data',
    '/_next/data/',
    '/_next/%64ata/b1d2c3/fr/page.json',
    '/_next/%64%61%74%61/b1d2c3/fr.json',
    '/%5Fnext/data/b1d2c3/fr.json',
    '/_next%2Fdata/b1d2c3/fr.json',
    '/_NEXT/Data/b1d2c3/fr.json',
    '/fr/../_next/data/b1d2c3/fr.json',
    '/fr/%2e%2e/_next/data/b1d2c3/fr.json',
  ])('refuse %s, en GET comme en POST, avec ou sans cf-ray', (chemin) => {
    expect(cheminRefuse(requete(chemin))).toBe(true)
    expect(cheminRefuse(requete(chemin, { method: 'POST', body: '{}', headers: { 'next-action': 'a1b2' } }))).toBe(true)
    expect(cheminRefuse(requete(chemin, { headers: BORDURE }))).toBe(true)
  })
})

describe('cheminRefuse : paramètre __nextDataReq (posé par OpenNext après le Worker, jamais par un client)', () => {
  it.each([
    '/pt/servicos/canalizador-porto?__nextDataReq=1',
    '/pt/servicos/canalizador-porto/?__nextDataReq=1',
    '/fr?%5F%5FnextDataReq=1',
    '/fr/?%5F%5FnextDataReq=1',
    '/pt?a=1&__nextDataReq=0',
    '/pt/?a=1&__nextDataReq=0',
    '/api/health?__nextDataReq=',
  ])('refuse %s, avec ou sans cf-ray', (chemin) => {
    expect(cheminRefuse(requete(chemin))).toBe(true)
    expect(cheminRefuse(requete(chemin, { headers: BORDURE }))).toBe(true)
  })

  it.each(['/pt/?nextDataReq=1', '/pt/?a=__nextDataReq', '/pt/?utm_source=__nextDataReq%3D1'])(
    'laisse passer %s (autre nom, ou valeur seulement)',
    (chemin) => {
      expect(cheminRefuse(requete(chemin))).toBe(false)
    },
  )
})

describe('cheminRefuse : /cdn-cgi/image/ (traité par la bordure en production)', () => {
  it.each([
    '/cdn-cgi/image/width=64/https://exemple.test/a.png',
    '/fr/../cdn-cgi/image/width=64/https://exemple.test/a.png',
    '/cdn-cgi/%69mage/width=64/https://exemple.test/a.png',
    '/CDN-CGI/IMAGE/width=64/https://exemple.test/a.png',
  ])('refuse %s venu de la bordure (cf-ray)', (chemin) => {
    expect(cheminRefuse(requete(chemin, { headers: BORDURE }))).toBe(true)
  })

  it('laisse /cdn-cgi/image/ sans cf-ray à OpenNext (développement local)', () => {
    expect(cheminRefuse(requete('/cdn-cgi/image/width=64/logo.png'))).toBe(false)
  })

  it('laisse les autres adresses /cdn-cgi/, même venues de la bordure', () => {
    expect(cheminRefuse(requete('/cdn-cgi/challenge-platform/h/b/orchestrate/jsch/v1', { headers: BORDURE }))).toBe(false)
  })
})

describe('cheminRefuse : chemins servis par Vitfix, laissés passer', () => {
  it.each([
    '/',
    '/fr/',
    '/pt/servicos/canalizador-porto/',
    '/fr/pro/dashboard/',
    '/api/health/',
    '/api/btp/pointage',
    '/_next/static/chunks/main.js',
    '/_next/image/?url=%2Flogo.png&w=64&q=75',
    '/pt/blog/next-data/',
    '/fr/%5Fnext/data/',
  ])('%s', (chemin) => {
    expect(cheminRefuse(requete(chemin, { headers: BORDURE }))).toBe(false)
  })
})

describe('avecCheminsRefuses', () => {
  it('répond 404 sans appeler le gestionnaire enveloppé', async () => {
    const fetch = vi.fn(async () => new Response('page', { status: 200 }))
    const reponse = await avecCheminsRefuses({ fetch }).fetch(requete('/_next/data/b1d2c3/fr/page.json'), {}, ctx)
    expect(reponse.status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('passe toute autre requête telle quelle et rend la réponse du gestionnaire', async () => {
    const reponseOrigine = new Response('page', { status: 200 })
    const fetch = vi.fn(async () => reponseOrigine)
    const r = requete('/fr/pro/dashboard/', { headers: BORDURE })
    const env = { VITFIX_BUILD_ID: 'b1d2c3' }
    expect(await avecCheminsRefuses({ fetch }).fetch(r, env, ctx)).toBe(reponseOrigine)
    expect(fetch).toHaveBeenCalledWith(r, env, ctx)
  })
})

describe('worker/index.ts', () => {
  // Le point d'entrée importe .open-next/worker.js, produit par le build : il ne se charge pas ici. Le build OpenNext
  // l'assemble ; ce test garde le branchement.
  it('passe chaque requête par avecCheminsRefuses avant le cache et OpenNext', () => {
    const source = readFileSync(join(__dirname, '..', '..', 'worker', 'index.ts'), 'utf8')
    expect(source).toMatch(/^\s*fetch: avecCheminsRefuses\(gestionnaire\)\.fetch,\s*$/m)
    expect(source).toMatch(/^const gestionnaire = creerGestionnaireAvecCache\(openNext as /m)
  })
})
