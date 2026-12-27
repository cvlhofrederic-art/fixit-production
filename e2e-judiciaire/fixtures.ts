/**
 * Fixtures communes des parcours E2E du module administrateur judiciaire (premier lot : Trésorerie, Appels de fonds,
 * Sinistres ; voie A, décision du 16/12/2026). Garde-fous : tests/securite/e2e-judiciaire-garde-fous.test.ts.
 *
 * - Session : cookie sb-127-auth-token (jeton opaque fictif, sans rôle : session-fictive.ts) posé dans le contexte ; le
 *   middleware du build de production le fait vérifier par le faux serveur d'authentification (faux-serveur-auth.mjs),
 *   jamais par une vraie base, et tient le rôle de sa seule réponse.
 * - Date figée par page.clock.setFixedTime, et non install : les minuteries de la base locale continuent de tourner.
 *   04/06/2026 en démonstration (date de la maquette), 01/12/2026 en données réelles (comme
 *   tests/administrateur-judiciaire/appels-de-fonds-ecran-reel.test.tsx). Langue fr-FR et fuseau Europe/Paris : config.
 * - Avant la page : cookies refusés (choix le plus protecteur) ; mode « reel » posé sous CLE_STOCKAGE_MODE, la clé que lit
 *   l'application (lib/administrateur-judiciaire/mode.ts, importée : elle ne peut plus dériver), rien en démonstration.
 * - CSP du site levée dans ces parcours seulement (bypassCSP de playwright.judiciaire.config.ts, décision du 22/12/2026) :
 *   le navigateur joint donc le faux serveur. Filet réseau : vers le faux serveur, seule la vérification du compte par
 *   ChargeurApplication (GET /auth/v1/user, getUser) passe ; son pré-vol CORS est rendu par Playwright. Toute autre
 *   requête hors de 127.0.0.1:3100 est interrompue et notée. /api/user-storage et /api/devis/sync, appelés par l'amorçage
 *   de la synchronisation monté sur tout le site, reçoivent 401 ; tout autre appel /api/** est interrompu et noté (les
 *   écrans parcourus n'en font aucun). Websockets, que page.route ne voit pas et que la CSP levée ne borne plus :
 *   page.routeWebSocket prend ceux de la page et de ses cadres, chacun est noté « WS <adresse> » (sans sa requête) parmi
 *   les requêtes tierces et fermé sans joindre de serveur (aucun n'est attendu) ; un websocket ouvert depuis un worker
 *   lui échappe. Seules erreurs de console admises : ces 401.
 * - Après chaque test : aucune requête tierce, aucun appel d'API imprévu, aucune erreur de page ni de console non admise,
 *   et le relevé du faux serveur vide (une requête qu'il n'attendait pas fait échouer le test).
 * - Aucune donnée semée par script : tout se saisit à l'écran, comme le ferait le gestionnaire.
 */
import { test as base, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { jetonFictif, NOM_COOKIE_SESSION, valeurCookieSession, type Role } from './session-fictive'

export { expect }
export { enTeteCookieSession, JETON_INCONNU, JETON_SYNDIC_HORS_LISTE, jetonFictif, type Role } from './session-fictive'

export const ORIGINE = 'http://127.0.0.1:3100'
export const CHEMIN_MODULE = '/fr/administrateur-judiciaire/'
const ORIGINE_FAUX_SERVEUR = 'http://127.0.0.1:54399'
const JOURNAL_FAUX_SERVEUR = 'http://127.0.0.1:54399/__journal'

/** Seul appel du navigateur admis vers le faux serveur : la vérification du compte par ChargeurApplication (getUser). */
const REQUETES_NAVIGATEUR_FAUX_SERVEUR: ReadonlySet<string> = new Set(['GET /auth/v1/user'])

const DATE_DEMONSTRATION = new Date('2026-06-04T09:00:00+02:00')
const DATE_REELLE = new Date('2026-12-01T09:00:00+01:00')

export type Mode = 'demonstration' | 'reel'

/** Appels de l'amorçage de la synchronisation (components/common/Providers.tsx), présents sur tout le site. */
const CHEMINS_AMORCAGE = new Set(['/api/user-storage', '/api/devis/sync'])

const ERREURS_CONSOLE_ADMISES: readonly RegExp[] = [
  // Réponses 401 de l'amorçage, données ci-dessus.
  /^Failed to load resource: the server responded with a status of 401\b/,
]

/** Chemin sans ses barres obliques finales (« /api/devis/sync/ » → « /api/devis/sync »), sans expression régulière. */
const sansBarresFinales = (chemin: string): string => {
  let fin = chemin.length
  while (fin > 0 && chemin[fin - 1] === '/') fin--
  return chemin.slice(0, fin)
}

interface Options {
  mode: Mode
  session: Role | null
}

// Le second paramètre des fixtures est nommé « utiliser » : « use » est pris pour un hook React par eslint-plugin-react-hooks.
export const test = base.extend<Options & { releveFauxServeur: void }>({
  mode: ['demonstration', { option: true }],
  session: ['syndic', { option: true }],

  page: async ({ page, context, mode, session }, utiliser) => {
    const notes = { tierces: [] as string[], apiImprevues: [] as string[], erreursPage: [] as string[], erreursConsole: [] as string[] }
    page.on('pageerror', (erreur) => notes.erreursPage.push(erreur.message.slice(0, 300)))
    page.on('console', (message) => {
      if (message.type() !== 'error') return
      const texte = message.text()
      if (!ERREURS_CONSOLE_ADMISES.some((motif) => motif.test(texte))) notes.erreursConsole.push(texte.slice(0, 300))
    })

    // Filet, enregistré AVANT la route des API : Playwright essaie les routes de la dernière enregistrée à la première.
    await page.route('**/*', (route) => {
      const requete = route.request()
      const url = new URL(requete.url())
      if (url.origin === ORIGINE) return route.continue()
      if (url.origin === ORIGINE_FAUX_SERVEUR && REQUETES_NAVIGATEUR_FAUX_SERVEUR.has(`${requete.method()} ${url.pathname}`)) return route.continue()
      notes.tierces.push(`${requete.method()} ${url.origin}${url.pathname}`)
      return route.abort()
    })
    await page.route('**/api/**', (route) => {
      const requete = route.request()
      const url = new URL(requete.url())
      const chemin = sansBarresFinales(url.pathname)
      if (url.origin === ORIGINE && CHEMINS_AMORCAGE.has(chemin)) {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Parcours E2E sans base' }) })
      }
      notes.apiImprevues.push(`${requete.method()} ${url.origin}${chemin}`)
      return route.abort()
    })
    // Websockets, que page.route ne voit pas : aucun n'est attendu, chacun est noté puis fermé sans joindre de serveur.
    await page.routeWebSocket(/.*/, (ws) => {
      const url = new URL(ws.url())
      notes.tierces.push(`WS ${url.origin}${url.pathname}`)
      return ws.close()
    })

    // La clé est passée en argument : le script tourne dans la page, où les imports des fixtures n'existent pas.
    await page.addInitScript(
      ({ modeReel, cleMode }: { modeReel: boolean; cleMode: string }) => {
        window.localStorage.setItem(
          'vitfix_cookie_consent',
          JSON.stringify({ performance: false, personalization: false, advertising: false, date: new Date().toISOString() }),
        )
        if (modeReel) window.localStorage.setItem(cleMode, 'reel')
      },
      { modeReel: mode === 'reel', cleMode: CLE_STOCKAGE_MODE },
    )
    await page.clock.setFixedTime(mode === 'reel' ? DATE_REELLE : DATE_DEMONSTRATION)
    if (session) {
      await context.addCookies([{ name: NOM_COOKIE_SESSION, value: valeurCookieSession(jetonFictif(session)), url: ORIGINE, sameSite: 'Lax' }])
    }

    await utiliser(page)

    expect(notes, 'requêtes tierces, appels d’API imprévus, erreurs de page ou de console').toEqual({
      tierces: [], apiImprevues: [], erreursPage: [], erreursConsole: [],
    })
  },

  releveFauxServeur: [
    async ({ request }, utiliser) => {
      await utiliser()
      const releve = await lireReleveFauxServeur(request)
      expect(releve, 'requêtes inattendues reçues par le faux serveur d’authentification').toEqual({ imprevues: [] })
    },
    { auto: true },
  ],
})

/**
 * Relevé du faux serveur, vidé à la lecture. Lu après chaque test (fixture ci-dessus) ; un test qui attend une requête
 * refusée (jeton inconnu) le lit lui-même et exige exactement celle-ci.
 */
export async function lireReleveFauxServeur(request: APIRequestContext): Promise<unknown> {
  const reponse = await request.get(JOURNAL_FAUX_SERVEUR)
  expect(reponse.status()).toBe(200)
  return reponse.json()
}

/** Ouvre un écran du module par son ancre et attend son titre (h1). */
export async function ouvrirEcran(page: Page, ancre: string, titre: string): Promise<void> {
  await page.goto(`${CHEMIN_MODULE}#${ancre}`)
  await expect(page.getByRole('heading', { level: 1, name: titre, exact: true })).toBeVisible()
}

const echapperRegex = (texte: string): string => texte.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)

/**
 * Champ nommé par son libellé exact. Le libellé d'un champ obligatoire porte un astérisque masqué aux lecteurs d'écran,
 * mais lu par getByLabel : il est toléré, sans quoi « Nom » trouverait aussi « Nombre de lots ».
 */
export const champ = (conteneur: Page | Locator, libelle: string): Locator =>
  conteneur.getByLabel(new RegExp(String.raw`^\s*${echapperRegex(libelle)}\s*\*?\s*$`))

/** Panneau du module (div.panel) nommé par son titre (h3). */
export const panneau = (page: Page, titre: string | RegExp): Locator =>
  page.locator('.panel').filter({
    has: page.getByRole('heading', typeof titre === 'string' ? { level: 3, name: titre, exact: true } : { level: 3, name: titre }),
  })

/** Attend le message (toast) du module dont le titre contient le texte donné. */
export async function attendreToast(page: Page, titre: string): Promise<void> {
  await expect(
    page.getByRole('region', { name: 'Notifications', exact: true }).locator('.vfx-toast__title').filter({ hasText: titre }).first(),
  ).toBeVisible()
}

/** Bandeau de mode en haut de page (MAQUETTE ou DONNÉES RÉELLES). */
export const bandeauMode = (page: Page): Locator => page.getByRole('status').filter({ hasText: /MAQUETTE|DONNÉES RÉELLES/ })

export interface CoproFictive {
  nom: string
  lots: string
  adresse: string
  rg: string
}

/** Copropriété fictive (nom déjà employé par les tests de l'écran : code « RA »). */
export const COPRO_FICTIVE: CoproFictive = {
  nom: 'Résidence des Acacias',
  lots: '3',
  adresse: '1 rue de l’Exemple, 75000 Paris',
  rg: 'RG 26/00001',
}

/** Données réelles (base vide) : crée la copropriété à l'écran « Copropriétés », comme le ferait le gestionnaire. */
export async function creerCopropriete(page: Page, copro: CoproFictive = COPRO_FICTIVE): Promise<void> {
  await ouvrirEcran(page, 'copros', 'Copropriétés')
  await page.getByRole('main', { name: 'Contenu principal' }).getByRole('button', { name: 'Ajouter', exact: true }).first().click()
  const boite = page.getByRole('dialog', { name: 'Nouvelle copropriété' })
  await champ(boite, 'Nom').fill(copro.nom)
  await champ(boite, 'Nombre de lots').fill(copro.lots)
  await champ(boite, 'Adresse').fill(copro.adresse)
  await champ(boite, 'Référence RG').fill(copro.rg)
  await champ(boite, 'Régime').selectOption('Syndic judiciaire (art. 46)')
  await boite.getByRole('button', { name: 'Enregistrer' }).click()
  await attendreToast(page, 'Copropriété créée')
  await expect(boite).toBeHidden()
}

/** Copropriété affichée dans le sélecteur du haut de page (écran d'une copropriété). */
export async function verifierCoproChoisie(page: Page, nom: string): Promise<void> {
  await expect(page.getByRole('combobox', { name: 'Copropriété affichée' })).toHaveValue(nom)
}

/** Choisit une copropriété dans le sélecteur du haut de page. */
export async function choisirCopro(page: Page, nom: string): Promise<void> {
  const champ = page.getByRole('combobox', { name: 'Copropriété affichée' })
  await champ.click()
  await page.getByRole('listbox', { name: 'Copropriétés' }).getByRole('option').filter({ hasText: nom }).first().click()
  await verifierCoproChoisie(page, nom)
}
