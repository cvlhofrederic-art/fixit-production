// Accès au module administrateur judiciaire sur le build de production, session vérifiée par le faux serveur
// d'authentification (voie A, décision du 16/12/2026).
//
// Les règles d'accès elles-mêmes (rôles syndic, super_admin, autres rôles, langue) sont couvertes en Vitest
// (tests/administrateur-judiciaire/acces-middleware.test.ts). Ici, ce qui prouve le montage du faux serveur et que le rôle
// ne vient que de lui (getUser), jamais du cookie (getSession, falsifiable) : le cookie d'une session ne porte aucun rôle,
// et un rôle syndic écrit dans le cookie n'ouvre rien, ni avec un jeton artisan ni avec un jeton inconnu. Accès réservé
// au cabinet (#1026) : un compte syndic hors de AJ_CABINETS_AUTORISES est renvoyé par le layout du module.
// Réserve : `next start` n'est pas le runtime OpenNext de la production (les en-têtes des 3xx y diffèrent).
// Requêtes sans navigateur, redirections non suivies : aucune page de l'espace Syndic (dormant) n'est chargée.

import {
  test,
  expect,
  bandeauMode,
  CHEMIN_MODULE,
  enTeteCookieSession,
  JETON_INCONNU,
  JETON_SYNDIC_HORS_LISTE,
  jetonFictif,
  lireReleveFauxServeur,
  ORIGINE,
} from './fixtures'

const cheminDeRedirection = (location: string | undefined) => new URL(location ?? '', ORIGINE).pathname

test.describe('accès au module (middleware et layout du build de production)', () => {
  test('sans session : redirection vers la connexion syndic', async ({ request }) => {
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0 })
    expect(reponse.status()).toBe(307)
    expect(cheminDeRedirection(reponse.headers()['location'])).toMatch(/^\/fr\/syndic\/login\/?$/)
  })

  test('jeton artisan, rôle syndic écrit dans le cookie : renvoyé vers /auth/login (rôle du faux serveur)', async ({ request }) => {
    const cookie = enTeteCookieSession(jetonFictif('artisan'), 'syndic')
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0, headers: { cookie } })
    expect(reponse.status()).toBe(307)
    expect(cheminDeRedirection(reponse.headers()['location'])).toMatch(/^\/fr\/auth\/login\/?$/)
  })

  test('jeton inconnu, rôle syndic écrit dans le cookie : redirection vers la connexion syndic', async ({ request }) => {
    const cookie = enTeteCookieSession(JETON_INCONNU, 'syndic')
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0, headers: { cookie } })
    expect(reponse.status()).toBe(307)
    expect(cheminDeRedirection(reponse.headers()['location'])).toMatch(/^\/fr\/syndic\/login\/?$/)
    // Le seul refus attendu de toute la suite : lu (et vidé) ici, exigé tel quel ; le relevé d'après test reste vide.
    expect(await lireReleveFauxServeur(request)).toEqual({ imprevues: ['GET /auth/v1/user (jeton absent ou inconnu)'] })
  })

  test('jeton syndic d’un cabinet hors liste (#1026) : renvoyé par le layout vers /fr/auth/login/, aucune requête imprévue', async ({ request }) => {
    // Le middleware laisse passer (rôle syndic) ; le layout du module refuse ce cabinet, absent de AJ_CABINETS_AUTORISES
    // du job, et renvoie vers la connexion générale (redirect('/fr/auth/login/') de son layout). Le cookie porte
    // l'identifiant du cabinet listé (session-fictive.ts) : le compte hors liste ne peut venir que du faux serveur (getUser).
    const cookie = enTeteCookieSession(JETON_SYNDIC_HORS_LISTE)
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0, headers: { cookie } })
    expect(reponse.status()).toBe(307)
    expect(cheminDeRedirection(reponse.headers()['location'])).toBe('/fr/auth/login/')
    expect(await lireReleveFauxServeur(request)).toEqual({ imprevues: [] })
  })

  test('jeton syndic, cookie sans rôle : page servie, jamais indexée, avec la CSP', async ({ request }) => {
    const cookie = enTeteCookieSession(jetonFictif('syndic'))
    const reponse = await request.get(CHEMIN_MODULE, { maxRedirects: 0, headers: { cookie } })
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
