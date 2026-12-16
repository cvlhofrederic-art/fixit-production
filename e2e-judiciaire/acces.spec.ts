// Accès au module administrateur judiciaire sur le build de production, session vérifiée par le faux serveur
// d'authentification (voie A, décision du 16/12/2026).
//
// Les règles d'accès elles-mêmes (rôles syndic, super_admin, autres rôles, langue) sont couvertes en Vitest
// (tests/administrateur-judiciaire/acces-middleware.test.ts). Ici, ce qui prouve le montage du faux serveur : sans cookie,
// redirection ; jeton artisan, renvoi vers /auth/login (le rôle vient bien du faux serveur) ; jeton syndic, page servie.
// Réserve : `next start` n'est pas le runtime OpenNext de la production (les en-têtes des 3xx y diffèrent).
// Requêtes sans navigateur, redirections non suivies : aucune page de l'espace Syndic (dormant) n'est chargée.

import { test, expect, bandeauMode, CHEMIN_MODULE, enTeteCookieSession, ORIGINE } from './fixtures'

const cheminDeRedirection = (location: string | undefined) => new URL(location ?? '', ORIGINE).pathname

test.describe('accès au module (middleware du build de production)', () => {
  test('sans session : redirection vers la connexion syndic', async ({ request }) => {
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0 })
    expect(reponse.status()).toBe(307)
    expect(cheminDeRedirection(reponse.headers()['location'])).toMatch(/^\/fr\/syndic\/login\/?$/)
  })

  test('compte artisan (rôle donné par le faux serveur) : renvoyé vers /auth/login', async ({ request }) => {
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0, headers: { cookie: enTeteCookieSession('artisan') } })
    expect(reponse.status()).toBe(307)
    expect(cheminDeRedirection(reponse.headers()['location'])).toMatch(/^\/fr\/auth\/login\/?$/)
  })

  test('compte syndic : page servie, jamais indexée, avec la CSP', async ({ request }) => {
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0, headers: { cookie: enTeteCookieSession('syndic') } })
    expect(reponse.status()).toBe(200)
    expect(reponse.headers()['x-robots-tag'] ?? '').toContain('noindex')
    expect(reponse.headers()['content-security-policy'] ?? '').toContain("default-src 'self'")
  })

  test('compte syndic dans le navigateur : le module s’ouvre en démonstration (bandeau MAQUETTE)', async ({ page }) => {
    const reponse = await page.goto(CHEMIN_MODULE)
    expect(reponse?.status()).toBe(200)
    await expect(bandeauMode(page)).toContainText('MAQUETTE')
    await expect(page.getByRole('main', { name: 'Contenu principal' })).toBeVisible()
  })
})
