/**
 * Règles de next.config.ts (rewrites et redirects) rejouées comme en production (OpenNext sur Cloudflare).
 *
 * OpenNext ne compile la destination d'une règle que si la source a capturé au moins un paramètre
 * (handleRewrites, appelé aussi par handleRedirects, dans @opennextjs/aws core/routing/matcher.js). Avec
 * « :path* » vide, la destination reste littérale : /servicos/ répondait « 308 Location: /pt/servicos/:path* »,
 * puis 404. `next start` ne reproduit pas ce défaut. Chaque redirection « /:path* » doit donc être précédée d'une
 * règle exacte pour sa racine (l'en-tête Location est public). Pour une réécriture, le test ne l'exige que si la
 * destination a une page racine ou un segment dynamique ; sinon la racine littérale répond 404, comme sous next start.
 *
 * Ordre en production : redirections → middleware (préfixe de locale forcé) → réécritures beforeFiles → pages.
 * Les gardes génériques ci-dessous vérifient aussi qu'une redirection aboutit sur une page, qu'elle ne masque
 * ni une réécriture ni une page publiée, et que chaque page racine de app/ est servie sous /fr/.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import configurationNext from '@/next.config'
import { getAllFrPageCombos, getAllFrUrgencyCombos } from '@/lib/data/fr-seo-pages-data'
import { getAllPtSitemapUrls } from '@/lib/sitemap-pt-pages'
import { SOURCE_IDENTIFIANT_CABINET_QR, cheminEspaceCabinetQr, cheminPublicCabinetQr } from '@/lib/vitfixsignal/chemin-cabinet'

// Même bibliothèque (et même version) que le routeur d'OpenNext : résolue depuis son fichier de routage.
const requireOpenNext = createRequire(createRequire(import.meta.url).resolve('@opennextjs/aws/core/routing/matcher.js'))
const { compile, match } = requireOpenNext('path-to-regexp') as typeof import('path-to-regexp')

type Regle = { source: string; destination: string; has?: unknown[]; missing?: unknown[] }
type Phase = 'redirect' | 'rewrite'

// Regex du routes-manifest, construite comme au build par Next : OpenNext la teste telle quelle, sans drapeau i.
const { buildCustomRoute } = createRequire(import.meta.url)('next/dist/lib/build-custom-route') as {
  buildCustomRoute: (phase: Phase, regle: Regle, cheminsReserves?: string[]) => { regex: string }
}
const PHASES = new WeakMap<Regle, Phase>()
const REGEX_MANIFESTE = new WeakMap<Regle, RegExp>()
function regexDuManifeste(regle: Regle): RegExp {
  let regex = REGEX_MANIFESTE.get(regle)
  if (!regex) {
    const phase = PHASES.get(regle) ?? 'rewrite'
    regex = new RegExp(buildCustomRoute(phase, regle, phase === 'redirect' ? ['/_next'] : undefined).regex)
    REGEX_MANIFESTE.set(regle, regex)
  }
  return regex
}
type Genre = 'réécriture' | 'redirection'
type RegleRacine = { genre: Genre; regle: Regle; racineSource: string; racineDestination: string; resolue: string | null }

const RACINE_DEPOT = process.cwd()
const PARAMETRE_FINAL = /\/:path\*\/?$/
const FICHIERS_PAGE = ['page.tsx', 'page.ts', 'page.jsx', 'page.js']

async function reecritures(): Promise<Regle[][]> {
  const regles = await configurationNext.rewrites?.()
  if (!regles || Array.isArray(regles)) throw new Error('rewrites() doit renvoyer { beforeFiles, afterFiles, fallback }')
  // OpenNext évalue chaque phase séparément : une règle exacte ne protège que les règles de sa propre phase.
  const phases = [regles.beforeFiles ?? [], regles.afterFiles ?? [], regles.fallback ?? []]
  phases.flat().forEach((regle) => PHASES.set(regle, 'rewrite'))
  return phases
}

async function redirections(): Promise<Regle[]> {
  const regles: Regle[] | undefined = await configurationNext.redirects?.()
  if (!regles) throw new Error('redirects() doit renvoyer une liste')
  regles.forEach((regle) => PHASES.set(regle, 'redirect'))
  return regles
}

/**
 * Résolution d'une URL comme le fait handleRewrites d'OpenNext (core/routing/matcher.js, appelé aussi pour les
 * redirections) : la règle est choisie par la regex du routes-manifest, sensible à la casse ; ses paramètres sont
 * extraits par match() de path-to-regexp, insensible à la casse ; sans paramètre, la destination part telle quelle.
 * La requête (?…) n'entre pas dans la comparaison.
 */
function resoudre(regles: Regle[], chemin: string): string | null {
  const [cheminSeul] = chemin.split('?')
  for (const regle of regles) {
    // Aucune règle conditionnelle (has / missing) aujourd'hui : en ajouter une demande d'étendre ce rejeu.
    if (regle.has?.length || regle.missing?.length) throw new Error(`règle conditionnelle non rejouée : ${regle.source}`)
    if (!regexDuManifeste(regle).test(cheminSeul)) continue
    const correspondance = match(regle.source)(cheminSeul)
    const parametres = (correspondance ? correspondance.params : {}) as Record<string, unknown>
    return Object.keys(parametres).length > 0 ? compile(regle.destination)(parametres) : regle.destination
  }
  return null
}

/**
 * Règles finissant par « /:path* », avec la résolution de leur racine. Le site est en trailingSlash : OpenNext
 * (comme Next) ajoute la barre finale avant d'évaluer les règles, la racine arrive donc toujours avec sa barre.
 */
function reglesRacine(regles: Regle[], genre: Genre): RegleRacine[] {
  return regles
    .filter((regle) => PARAMETRE_FINAL.test(regle.source))
    .map((regle) => {
      const racineSource = `${regle.source.replace(PARAMETRE_FINAL, '')}/`
      const racineDestination = regle.destination.replace(PARAMETRE_FINAL, '')
      return { genre, regle, racineSource, racineDestination, resolue: resoudre(regles, racineSource) }
    })
}

async function toutesLesReglesRacine(): Promise<RegleRacine[]> {
  const phases = await reecritures()
  return [
    ...phases.flatMap((phase) => reglesRacine(phase, 'réécriture')),
    ...reglesRacine(await redirections(), 'redirection'),
  ]
}

// Groupe de routes (« (commun) ») : absent de l'URL. Les pages communes sans locale y vivent, sous leur propre layout
// racine ; les dossiers de langue (app/pt, app/fr, …) gardent le leur.
const estGroupe = (nom: string) => nom.startsWith('(') && nom.endsWith(')')

/** Dossiers de app/ atteints par les segments littéraux d'un chemin, groupes de routes traversés à toute profondeur. */
function dossiersDuChemin(chemin: string): string[] {
  const avecGroupes = (dossier: string): string[] => [
    dossier,
    ...readdirSync(dossier, { withFileTypes: true })
      .filter((entree) => entree.isDirectory() && estGroupe(entree.name))
      .flatMap((entree) => avecGroupes(join(dossier, entree.name))),
  ]
  let dossiers = avecGroupes(join(RACINE_DEPOT, 'app'))
  for (const segment of chemin.split('/').filter(Boolean)) {
    dossiers = dossiers
      .map((dossier) => join(dossier, segment))
      .filter((dossier) => existsSync(dossier) && statSync(dossier).isDirectory())
      .flatMap(avecGroupes)
  }
  return dossiers
}

/** Une page sert-elle exactement ce chemin, sans segment dynamique ? (groupes de routes traversés) */
function pageExiste(chemin: string): boolean {
  return dossiersDuChemin(chemin).some((dossier) => FICHIERS_PAGE.some((fichier) => existsSync(join(dossier, fichier))))
}

/** Une page de app/ sert-elle ce chemin, segments dynamiques [param] compris ? (groupes de routes traversés) */
function routeExiste(chemin: string): boolean {
  const parcourir = (dossier: string, segments: string[]): boolean => {
    if (!existsSync(dossier)) return false
    const groupes = readdirSync(dossier).filter(estGroupe)
    if (groupes.some((nom) => parcourir(join(dossier, nom), segments))) return true
    if (!segments.length) return FICHIERS_PAGE.some((fichier) => existsSync(join(dossier, fichier)))
    const [tete, ...suite] = segments
    if (existsSync(join(dossier, tete)) && parcourir(join(dossier, tete), suite)) return true
    const dynamiques = readdirSync(dossier).filter((nom) => nom.startsWith('['))
    return dynamiques.some((nom) => parcourir(join(dossier, nom), suite))
  }
  return parcourir(join(RACINE_DEPOT, 'app'), chemin.split('/').filter(Boolean))
}

/** Le dossier de ce chemin a-t-il un segment dynamique [param] enfant ? (groupes de routes traversés) */
function segmentDynamique(chemin: string): boolean {
  return dossiersDuChemin(chemin).some((dossier) => readdirSync(dossier).some((nom) => nom.startsWith('[')))
}

/** Routes de toutes les pages de app/, segments dynamiques conservés (« /rfq/repondre/[token] »), groupes omis. */
function routesDesPages(dossier = join(RACINE_DEPOT, 'app'), prefixe = ''): string[] {
  const routes = FICHIERS_PAGE.some((fichier) => existsSync(join(dossier, fichier))) ? [prefixe || '/'] : []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    if (!entree.isDirectory()) continue
    routes.push(...routesDesPages(join(dossier, entree.name), estGroupe(entree.name) ? prefixe : `${prefixe}/${entree.name}`))
  }
  return routes
}

const decrire = ({ genre, racineSource, resolue }: RegleRacine) => `${genre} ${racineSource} → ${resolue}`
const sansBarreFinale = (chemin: string | null | undefined) => chemin?.replace(/\/$/, '')

describe('racine des règles « /:path* » sous OpenNext', () => {
  it('suppose un site en trailingSlash', () => {
    expect(configurationNext.trailingSlash).toBe(true)
  })

  it('contrôle des règles des deux genres', async () => {
    const genres = (await toutesLesReglesRacine()).map(({ genre }) => genre)
    expect(genres).toContain('réécriture')
    expect(genres).toContain('redirection')
  })

  it('aucune redirection ne renvoie un Location littéral', async () => {
    // L'en-tête Location est public : le littéral est un défaut même quand la destination n'a pas de page racine.
    const fautives = (await toutesLesReglesRacine()).filter(
      ({ genre, resolue }) => genre === 'redirection' && (resolue === null || resolue.includes(':')),
    )
    expect(fautives.map(decrire)).toEqual([])
  })

  it('la racine mène à la page racine de la destination quand elle existe', async () => {
    const fautives = (await toutesLesReglesRacine()).filter(
      ({ racineDestination, resolue }) => pageExiste(racineDestination) && sansBarreFinale(resolue) !== racineDestination,
    )
    expect(fautives.map(decrire)).toEqual([])
  })

  it('aucune racine de réécriture ne tombe en littéral sur une route dynamique', async () => {
    // /fr/tracking/ → « /tracking/:path* » était servi en 200 indexable par app/(commun)/tracking/[token] (jeton « :path* »).
    const fautives = (await toutesLesReglesRacine()).filter(
      ({ genre, racineDestination, resolue }) => genre === 'réécriture' && !!resolue?.includes(':') && segmentDynamique(racineDestination),
    )
    expect(fautives.map(decrire)).toEqual([])
  })

  it.each([
    // Pertes constatées en production le 4 octobre 2026 : la page racine de la destination existe.
    ['/servicos/', '/pt/servicos/'],
    ['/urgencia/', '/pt/urgencia/'],
    ['/cidade/', '/pt/cidade/'],
    ['/perto-de-mim/', '/pt/perto-de-mim/'],
    ['/precos/', '/pt/precos/'],
    // Destination sans page racine : page parente la plus proche, en un seul saut.
    ['/profissional/', '/pt/pesquisar/'],
    ['/artisan/', '/fr/recherche/'],
    ['/pt/marches/', '/pt/mercados/publicar/'],
  ])('%s redirige vers %s', async (chemin, attendu) => {
    expect(resoudre(await redirections(), chemin)).toBe(attendu)
    expect(routeExiste(attendu)).toBe(true)
  })

  it.each([
    // Racines de locale sans page (seulement [id] ou des sous-pages) : 404 en production jusqu'ici.
    ['/pt/profissional/', '/pt/pesquisar/'],
    ['/fr/artisan/', '/fr/recherche/'],
    ['/pt/mercados/', '/pt/mercados/publicar/'],
    ['/fr/marches/', '/fr/marches/publier/'],
  ])('racine sans page %s redirige vers %s', async (chemin, attendu) => {
    expect(resoudre(await redirections(), chemin)).toBe(attendu)
    expect(routeExiste(attendu)).toBe(true)
  })

  it('garde les règles exactes placées avant la règle générique', async () => {
    const regles = await redirections()
    expect(resoudre(regles, '/pt/marches/publier/')).toBe('/pt/mercados/publicar/')
    expect(resoudre(regles, '/pt/marches/gerer/')).toBe('/pt/mercados/gerir/')
  })
})

describe('barre finale des redirections « /:path* »', () => {
  // Sans barre finale dans la destination, chaque ancienne URL coûte un saut 308 de plus :
  // /servicos/canalizador-porto/ → /pt/servicos/canalizador-porto → /pt/servicos/canalizador-porto/.
  it('les sous-chemins arrivent en un seul saut, barre finale comprise', async () => {
    const regles = await redirections()
    const fautives = reglesRacine(regles, 'redirection')
      .map(({ racineSource, racineDestination }) => ({
        chemin: `${racineSource}sous/chemin/`,
        attendu: `${racineDestination}/sous/chemin/`,
        resolue: resoudre(regles, `${racineSource}sous/chemin/`),
      }))
      .filter(({ attendu, resolue }) => resolue !== attendu)
    expect(fautives).toEqual([])
  })

  it.each([
    ['/servicos/canalizador-porto/', '/pt/servicos/canalizador-porto/'],
    // Phase 2 SEO PT : /urgencia/… et /perto-de-mim/… sont traités par le middleware (un seul saut vers
    // /pt/servicos/…, cf. tests/seo/pt-phase-2-consolidation.test.ts) ; ici la variante « electricista ».
    ['/cidade/porto/', '/pt/cidade/porto/'],
    ['/pt/urgencia/electricista-urgente-porto/', '/pt/servicos/eletricista-porto/'],
    ['/artisan/dashboard/', '/fr/artisan/dashboard/'],
    // Dernier segment en forme de fichier : la requête arrive sans barre finale, la règle doit encore s'appliquer.
    ['/profissional/joao.silva', '/pt/profissional/joao.silva/'],
  ])('%s redirige vers %s', async (chemin, attendu) => {
    expect(resoudre(await redirections(), chemin)).toBe(attendu)
  })
})

describe('aboutissement des redirections', () => {
  it('toute redirection sans paramètre aboutit sur une page, en un seul saut', async () => {
    const regles = await redirections()
    const [avantFichiers] = await reecritures()
    const fautives = regles
      .filter(({ destination }) => destination.startsWith('/') && !destination.includes(':'))
      .flatMap(({ source, destination }) => {
        const enchainee = resoudre(regles, destination)
        if (enchainee !== null) return [`${source} → ${destination} → ${enchainee} (deux sauts)`]
        const servie = resoudre(avantFichiers, destination) ?? destination.split('?')[0]
        return routeExiste(servie) ? [] : [`${source} → ${destination} (aucune page)`]
      })
    expect(fautives).toEqual([])
  })

  it("/pt/reserver/ mène à la recherche (aucune page /pt/reservar/ n'a jamais existé)", async () => {
    expect(resoudre(await redirections(), '/pt/reserver/')).toBe('/pt/pesquisar/')
  })

  it('les sources sont écrites telles que le chemin arrive : encodé', async () => {
    // « /mês/ » ne se déclenchait jamais : navigateurs et robots envoient /m%C3%AAs/, comparé tel quel à la regex.
    const nonAscii = (await redirections()).map(({ source }) => source).filter((source) => /[^\x20-\x7e]/.test(source))
    expect(nonAscii).toEqual([])
  })

  it("/m%C3%AAs/ ne redirige plus vers /pt/ (phase 1 SEO PT : un chemin inconnu finit en 404, pas sur l'accueil)", async () => {
    expect(resoudre(await redirections(), '/m%C3%AAs/')).toBeNull()
  })

  // Phase 1 SEO PT, points 1.2 et 1.8 : anciens slugs du blog vers l'article équivalent, ancien contact vers /pt/contacto/.
  it.each([
    ['/pt/blog/humidade-paredes-solucoes/', '/pt/blog/humidade-parede-causas-reparacao/'],
    ['/pt/blog/como-desentupir-canos/', '/pt/blog/cano-entupido-como-resolver/'],
    ['/pt/blog/sinais-fuga-agua/', '/pt/blog/fuga-agua-como-agir/'],
    ['/pt/blog/iva-6-remodelacao-portugal/', '/pt/blog/iva-6-obras-remodelacao-portugal/'],
    ['/pt/contact/', '/pt/contacto/'],
  ])('%s redirige (308) vers %s', async (chemin, attendu) => {
    expect(resoudre(await redirections(), chemin)).toBe(attendu)
  })

  it("aucune redirection ne vise plus l'index /pt/blog/ (soft 404) : les articles supprimés répondent 410", async () => {
    expect((await redirections()).filter(({ destination }) => destination === '/pt/blog/')).toEqual([])
  })
})

describe('redirections et réécritures beforeFiles', () => {
  // Les redirections passent avant les réécritures (OpenNext comme Next) : une redirection qui capte la source
  // d'une réécriture la rend inopérante. /pt/artisan/dashboard/ partait ainsi vers la fiche /pt/profissional/dashboard/.
  it("aucune redirection ne capte la source exacte d'une réécriture", async () => {
    const [avantFichiers] = await reecritures()
    const regles = await redirections()
    const masquees = avantFichiers
      .map(({ source }) => source)
      .filter((source) => !source.includes(':') && source.endsWith('/'))
      .filter((source) => resoudre(regles, source) !== null)
    expect(masquees).toEqual([])
  })

  it('le tableau de bord artisan PT est servi, les anciennes fiches /pt/artisan/ restent redirigées', async () => {
    const [avantFichiers] = await reecritures()
    const regles = await redirections()
    expect(resoudre(regles, '/pt/artisan/dashboard/')).toBeNull()
    expect(sansBarreFinale(resoudre(avantFichiers, '/pt/artisan/dashboard/'))).toBe('/artisan/dashboard')
    expect(resoudre(regles, '/pt/artisan/joao-silva/')).toBe('/pt/profissional/joao-silva/')
    expect(resoudre(regles, '/pt/artisan/dashboard-joao/')).toBe('/pt/profissional/dashboard-joao/')
  })

  it.each(['/pt/artisan/DASHBOARD/', '/pt/artisan/Dashboard/'])("%s ne part jamais avec un Location littéral", async (chemin) => {
    // OpenNext choisit la règle par la regex du manifeste (sensible à la casse) puis extrait « :slug » sans casse.
    expect(resoudre(await redirections(), chemin) ?? '').not.toContain(':')
  })

  it("ramène vers le tableau de bord les navigateurs qui ont gardé en cache l'ancien 308 vers la fiche", async () => {
    // Le 308 /pt/artisan/dashboard/ → /pt/profissional/dashboard/ partait sans Cache-Control : les navigateurs le
    // gardent indéfiniment. Retour temporaire (jamais mis en cache), avec une requête qui évite l'entrée en cache.
    const regles = await redirections()
    expect(resoudre(regles, '/pt/profissional/dashboard/')).toBe('/pt/artisan/dashboard/?retour=1')
    expect(regles.find(({ source }) => source === '/pt/profissional/dashboard/')).toMatchObject({ permanent: false })
    const [avantFichiers] = await reecritures()
    expect(resoudre(regles, '/pt/artisan/dashboard/?retour=1')).toBeNull()
    expect(sansBarreFinale(resoudre(avantFichiers, '/pt/artisan/dashboard/?retour=1'))).toBe('/artisan/dashboard')
  })
})

describe('anciennes cibles cassées gardées en cache par les navigateurs', () => {
  // Les 308 corrigés partaient sans Cache-Control : un navigateur qui les a suivis retourne directement sur l'ancienne
  // cible. Le littéral « :path* » arrive tel quel (puis avec la barre finale ajoutée par la redirection de barre finale).
  it('chaque ancienne cible littérale « …/:path*/ » mène là où mène la racine', async () => {
    const regles = await redirections()
    const fautives = reglesRacine(regles, 'redirection')
      .map(({ regle, racineSource }) => ({
        litteral: regle.destination.replace(/\/?$/, '/'),
        attendu: resoudre(regles, racineSource),
      }))
      .map(({ litteral, attendu }) => ({ litteral, attendu, obtenu: resoudre(regles, litteral) }))
      .filter(({ attendu, obtenu }) => obtenu !== attendu)
    expect(fautives).toEqual([])
  })

  it('/pt/reservar/ (ancienne cible de /pt/reserver/, jamais créée) mène à la recherche', async () => {
    expect(resoudre(await redirections(), '/pt/reservar/')).toBe('/pt/pesquisar/')
  })
})

describe('pages publiées jamais masquées par une redirection', () => {
  // /fr/services/debouchage-canalisation-<ville>/ (19 pages du sitemap) et /pt/perto-de-mim/picheleiro/ étaient
  // redirigées alors que la page existe, est générée et figure au sitemap.
  it("aucune URL programmatique (sitemap PT, services et urgences FR) n'est captée", async () => {
    const regles = await redirections()
    const urls = [
      ...getAllPtSitemapUrls('').map(({ url }) => url),
      ...getAllFrPageCombos().map(({ slug }) => `/fr/services/${slug}/`),
      ...getAllFrUrgencyCombos().map(({ slug }) => `/fr/urgence/${slug}/`),
    ]
    expect(urls.length).toBeGreaterThan(1000)
    expect(urls.filter((url) => resoudre(regles, url) !== null)).toEqual([])
  })
})

describe('pages partagées servies sous /fr et /pt', () => {
  // Le middleware préfixe toute URL par la locale : une page placée à la racine de app/ n'est joignable que par
  // une réécriture /fr/… (et /pt/…). Sans elle, la page RGPD, le parrainage et la réponse fournisseur étaient en 404.
  const EXCEPTIONS: Record<string, string> = {
    '/': "app/(commun)/page.tsx sert de composant aux pages d'accueil de locale ; « / » est redirigé par le middleware",
    '/simulateur': 'remplacée par /fr/simulateur-devis/ ; ouverture ou suppression à décider',
  }
  // cabinet : pages internes du chemin d'un cabinet client, servies depuis /<identifiant>/…, jamais sous /fr/.
  const HORS_PERIMETRE = /^\/(fr|pt|en|es|nl|api|admin|coproprietaire|syndic|cabinet)(\/|$)/ // locales, API, admin sans locale, zones dormantes

  it('toute page racine de app/ est servie sous /fr/', async () => {
    const [avantFichiers] = await reecritures()
    const injoignables = routesDesPages()
      .filter((route) => !HORS_PERIMETRE.test(route) && !(route in EXCEPTIONS))
      .filter((route) => {
        const exemple = route.replace(/\[[^\]]+\]/g, 'exemple')
        return sansBarreFinale(resoudre(avantFichiers, `/fr${exemple}/`)) !== exemple
      })
    expect(injoignables).toEqual([])
  })

  it.each(['/fr/confidentialite/mes-donnees/', '/fr/confidentialite/mes-donnees'])('%s est servie par la page « Mes données »', async (chemin) => {
    const [avantFichiers] = await reecritures()
    expect(pageExiste('/confidentialite/mes-donnees')).toBe(true)
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe('/confidentialite/mes-donnees')
  })

  it.each(['/fr/confidentialite/suppression-compte/', '/fr/confidentialite/suppression-compte'])('%s est servie par la page publique de suppression du compte (Google Play)', async (chemin) => {
    const [avantFichiers] = await reecritures()
    expect(pageExiste('/confidentialite/suppression-compte')).toBe(true)
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe('/confidentialite/suppression-compte')
    expect(resoudre(await redirections(), chemin)).toBeNull()
  })

  it('/pt/privacidade/eliminar-conta/ est servie par sa page de app/pt, sans réécriture ni redirection', async () => {
    const [avantFichiers] = await reecritures()
    expect(pageExiste('/pt/privacidade/eliminar-conta')).toBe(true)
    expect(resoudre(avantFichiers, '/pt/privacidade/eliminar-conta/')).toBeNull()
    expect(resoudre(await redirections(), '/pt/privacidade/eliminar-conta/')).toBeNull()
  })

  it('laisse /fr/confidentialite/ sur la politique de confidentialité', async () => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, '/fr/confidentialite/'))).toBe('/confidentialite')
  })

  it.each(['/fr/rejoindre/', '/fr/rejoindre', '/pt/rejoindre/', '/pt/rejoindre'])('%s est servie par la page de parrainage', async (chemin) => {
    // Lien des e-mails de parrainage : ${SITE_URL}/rejoindre?ref=CODE (lib/email-referral.ts).
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe('/rejoindre')
  })

  it.each(['/fr/rfq/repondre/abc123/', '/pt/rfq/repondre/abc123/'])('%s est servie par la page de réponse fournisseur', async (chemin) => {
    // Lien de l'e-mail d'appel d'offres BTP : ${BASE_URL}/rfq/repondre/<jeton> (lib/email-rfq.ts).
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe('/rfq/repondre/abc123')
    expect(routeExiste('/rfq/repondre/abc123')).toBe(true)
  })

  it('le suivi par jeton est servi, sa racine sans jeton ne reçoit plus le littéral', async () => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, '/fr/tracking/abc123/'))).toBe('/tracking/abc123')
    expect(resoudre(avantFichiers, '/pt/tracking/abc123/')?.replace(/\/$/, '')).toBe('/tracking/abc123')
    expect(resoudre(avantFichiers, '/fr/tracking/') ?? '').not.toContain(':')
    expect(resoudre(avantFichiers, '/pt/tracking/') ?? '').not.toContain(':')
  })

  it.each([
    ['en', '/rejoindre/', '/rejoindre'],
    ['nl', '/rejoindre/', '/rejoindre'],
    ['es', '/rejoindre/', '/rejoindre'],
    ['en', '/rfq/repondre/abc123/', '/rfq/repondre/abc123'],
    ['es', '/rfq/repondre/abc123/', '/rfq/repondre/abc123'],
    ['en', '/tracking/abc123/', '/tracking/abc123'],
    ['nl', '/tracking/abc123/', '/tracking/abc123'],
    // Lien de l'e-mail Supabase « mot de passe oublié » : route app/(commun)/auth/confirm/.
    ['fr', '/auth/confirm/', '/auth/confirm'],
    ['pt', '/auth/confirm/', '/auth/confirm'],
    ['en', '/auth/confirm/', '/auth/confirm'],
    ['nl', '/auth/confirm/', '/auth/confirm'],
    ['es', '/auth/confirm/', '/auth/confirm'],
    ['en', '/auth/confirm', '/auth/confirm'],
  ])('lien e-mail suivi en locale %s : %s est servi par %s', async (locale, chemin, page) => {
    // Le middleware préfixe un lien sans locale par la locale du cookie ou de l'Accept-Language, en/nl/es compris.
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, `/${locale}${chemin}`))).toBe(page)
  })

  it.each(['/fr/vitfixsignal/', '/fr/vitfixsignal', '/pt/vitfixsignal/', '/pt/vitfixsignal'])(
    '%s est servie par l’espace Vitfix Signal (règles exactes, sans « :path* »)',
    async (chemin) => {
      // Espace indépendant du super admin (10/11/2026) : une seule page, vues par ancre (#signalements…).
      const [avantFichiers] = await reecritures()
      expect(pageExiste('/vitfixsignal')).toBe(true)
      expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe('/vitfixsignal')
    },
  )

  it.each(['/fr/vitfixsignal/connexion/', '/fr/vitfixsignal/connexion', '/pt/vitfixsignal/connexion/', '/pt/vitfixsignal/connexion'])(
    '%s est servie par la page de connexion professionnelle de l’espace (règles exactes, sans « :path* »)',
    async (chemin) => {
      // Connexion professionnelle de l'espace (11/11/2026) : e-mail et mot de passe, sans choix Particulier / Pro.
      const [avantFichiers] = await reecritures()
      expect(pageExiste('/vitfixsignal/connexion')).toBe(true)
      expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe('/vitfixsignal/connexion')
    },
  )

  it('l’espace Vitfix Signal ne capte ni la page publique du QR code ni un autre sous-chemin', async () => {
    const [avantFichiers] = await reecritures()
    const jeton = '0123456789abcdef0123456789abcdef'
    expect(sansBarreFinale(resoudre(avantFichiers, `/fr/signalement/${jeton}/`))).toBe(`/signalement/${jeton}`)
    // Aucune règle « :path* » : pas de destination littérale possible ; chaque page a ses deux règles exactes.
    expect(resoudre(avantFichiers, '/fr/vitfixsignal/autre/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/vitfixsignal/connexion/autre/')).toBeNull()
    expect(avantFichiers.filter(({ source }) => source.includes('vitfixsignal')).map(({ source }) => source)).toEqual([
      '/fr/vitfixsignal', '/fr/vitfixsignal/', '/fr/vitfixsignal/connexion', '/fr/vitfixsignal/connexion/',
      '/pt/vitfixsignal', '/pt/vitfixsignal/', '/pt/vitfixsignal/connexion', '/pt/vitfixsignal/connexion/',
    ])
  })

  it('la page de connexion générale (/fr|pt/auth/login/) reste servie par sa règle habituelle', async () => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, '/fr/auth/login/'))).toBe('/auth/login')
    expect(sansBarreFinale(resoudre(avantFichiers, '/pt/auth/login/'))).toBe('/auth/login')
  })

  it('le lien « Avis » du Footer FR mène à une page', () => {
    expect(routeExiste('/fr/avis')).toBe(true)
  })
})

describe('chemin public d’un cabinet client (vitfix.io/<identifiant>/…, Vitfix Signal)', () => {
  // Le middleware laisse passer ces chemins sans langue (motif figé de lib/vitfixsignal/chemin-cabinet.ts) ; les
  // réécritures beforeFiles les servent depuis les pages internes app/(commun)/cabinet/[identifiant]/…
  const jeton = '0123456789abcdef0123456789abcdef'
  const reglesCabinet = async () => (await reecritures())[0].filter(({ destination }) => destination.startsWith('/cabinet/'))

  it.each([
    [`/cabinet-exemple/signalement/${jeton}/`, `/cabinet/cabinet-exemple/signalement/${jeton}`],
    [`/cabinet-exemple/signalement/${jeton}`, `/cabinet/cabinet-exemple/signalement/${jeton}`],
    ['/cabinet-exemple/confirmation-adresse/', '/cabinet/cabinet-exemple/confirmation-adresse'],
    ['/cabinet-exemple/confirmation-adresse', '/cabinet/cabinet-exemple/confirmation-adresse'],
    // Ouverture de l'accès d'un gestionnaire (PR 2, lot 3) : paire exacte, comme la confirmation.
    ['/cabinet-exemple/invitation/', '/cabinet/cabinet-exemple/invitation'],
    ['/cabinet-exemple/invitation', '/cabinet/cabinet-exemple/invitation'],
    // Désinscription des messages de diffusion (PR 3, lot 6) : paire exacte ; page interne rangée dans app/(sans-coquille)/
    // (mise en page racine propre, sans la coquille de VitFix), même adresse interne /cabinet/<id>/….
    ['/cabinet-exemple/desinscription/', '/cabinet/cabinet-exemple/desinscription'],
    ['/cabinet-exemple/desinscription', '/cabinet/cabinet-exemple/desinscription'],
    [`/abc/signalement/${jeton}/`, `/cabinet/abc/signalement/${jeton}`],
  ])('%s est servi par %s', async (chemin, page) => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe(page)
    expect(routeExiste(page)).toBe(true)
    // Même reconnaissance que le middleware (qui passe avant).
    expect(cheminPublicCabinetQr(chemin)).not.toBeNull()
  })

  // Espace du cabinet (PR 2, lot 4) : connexion et suivi, paires exactes ; reconnus par le middleware (famille avec
  // session, identifiant valable seulement), qui passe avant. /<id>/ seul n'a pas de page : le middleware le redirige.
  it.each([
    ['/cabinet-exemple/connexion/', '/cabinet/cabinet-exemple/connexion'],
    ['/cabinet-exemple/connexion', '/cabinet/cabinet-exemple/connexion'],
    ['/cabinet-exemple/suivi/', '/cabinet/cabinet-exemple/suivi'],
    ['/cabinet-exemple/suivi', '/cabinet/cabinet-exemple/suivi'],
  ])('espace du cabinet : %s est servi par %s', async (chemin, page) => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe(page)
    expect(routeExiste(page)).toBe(true)
    expect(cheminEspaceCabinetQr(chemin)).not.toBeNull()
  })

  // Constat Signal'Eau (10/12/2026) : page de la partie invitée, jeton du lien après le « # » ; paire exacte, comme la
  // désinscription. Page interne rangée dans app/(sans-coquille)/ (tâche 14 du plan), même adresse interne /cabinet/<id>/….
  it.each([
    ['/cabinet-exemple/constat/', '/cabinet/cabinet-exemple/constat'],
    ['/cabinet-exemple/constat', '/cabinet/cabinet-exemple/constat'],
  ])('constat : %s est servi par %s', async (chemin, page) => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, chemin))).toBe(page)
    expect(routeExiste(page)).toBe(true)
    expect(cheminPublicCabinetQr(chemin)).not.toBeNull()
  })

  it.each([
    `/api/signalement/${jeton}/`,
    `/admin/signalement/${jeton}/`,
    `/ab/signalement/${jeton}/`,
    `/cabinet-exemple/signalement/${jeton.toUpperCase()}/`,
    `/Cabinet-Exemple/signalement/${jeton}/`,
    `/cabinet-exemple/signalement/${jeton}/autre/`,
    '/cabinet-exemple/suivi/autre/',
    '/cabinet-exemple/connexion/autre/',
    '/Cabinet-Exemple/suivi/',
    '/api/connexion/',
    '/admin/suivi/',
    '/cabinet-exemple/invitation/autre/',
    '/Cabinet-Exemple/invitation/',
    '/api/invitation/',
    '/cabinet-exemple/desinscription/autre/',
    '/Cabinet-Exemple/desinscription/',
    '/api/desinscription/',
    '/cabinet-exemple/constat/autre/',
    `/cabinet-exemple/constat/${jeton}${jeton}/`,
    '/Cabinet-Exemple/constat/',
    '/api/constat/',
    '/cabinet-exemple/',
    '/cabinet-exemple',
  ])('%s : aucune réécriture du chemin client', async (chemin) => {
    expect((await reglesCabinet()).map((regle) => resoudre([regle], chemin)).filter(Boolean)).toEqual([])
  })

  it('les anciens QR codes restent servis par l’ancienne page', async () => {
    const [avantFichiers] = await reecritures()
    expect(sansBarreFinale(resoudre(avantFichiers, `/fr/signalement/${jeton}/`))).toBe(`/signalement/${jeton}`)
    expect(sansBarreFinale(resoudre(avantFichiers, `/pt/signalement/${jeton}/`))).toBe(`/signalement/${jeton}`)
  })

  it('la connexion de l’espace global reste servie par sa page (#669), jamais par celle d’un cabinet', async () => {
    const [avantFichiers] = await reecritures()
    for (const langue of ['fr', 'pt']) {
      expect(sansBarreFinale(resoudre(avantFichiers, `/${langue}/vitfixsignal/connexion/`))).toBe('/vitfixsignal/connexion')
      expect(sansBarreFinale(resoudre(avantFichiers, `/${langue}/vitfixsignal/`))).toBe('/vitfixsignal')
    }
  })

  it('treize règles en tête de beforeFiles (QR code, puis paires exactes de la confirmation, de l’invitation, de la connexion, du suivi, de la désinscription et du constat) : jamais de destination littérale', async () => {
    const regles = await reglesCabinet()
    // En tête : next start enchaîne les règles beforeFiles ; après une règle de langue, une règle de cabinet captait le
    // chemin interne produit (/fr/vitfixsignal/connexion/ → /cabinet/vitfixsignal/connexion). Les deux moteurs sont
    // rejoués par tests/next-config-reecritures-enchainees.test.ts.
    expect((await reecritures())[0].slice(0, regles.length)).toEqual(regles)
    expect(regles.map(({ source }) => source)).toEqual([
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/signalement/:jeton([0-9a-f]{32})`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/confirmation-adresse`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/confirmation-adresse/`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/invitation`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/invitation/`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/connexion`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/connexion/`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/suivi`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/suivi/`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/desinscription`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/desinscription/`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat`,
      `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat/`,
    ])
    const exemples = [`/cabinet-exemple/signalement/${jeton}/`, '/cabinet-exemple/confirmation-adresse/', '/cabinet-exemple/confirmation-adresse',
      '/cabinet-exemple/invitation/', '/cabinet-exemple/invitation', '/cabinet-exemple/connexion/', '/cabinet-exemple/connexion',
      '/cabinet-exemple/suivi/', '/cabinet-exemple/suivi', '/cabinet-exemple/desinscription/', '/cabinet-exemple/desinscription',
      '/cabinet-exemple/constat/', '/cabinet-exemple/constat']
    for (const regle of regles) {
      for (const exemple of exemples) expect(resoudre([regle], exemple) ?? '').not.toContain(':')
    }
  })

  it('aucune redirection ne capte un chemin client (les redirections passent avant le middleware)', async () => {
    const regles = await redirections()
    for (const chemin of [
      `/cabinet-exemple/signalement/${jeton}/`, '/cabinet-exemple/confirmation-adresse/', '/cabinet-exemple/invitation/', '/cabinet-exemple/invitation',
      '/cabinet-exemple/', '/cabinet-exemple/connexion/', '/cabinet-exemple/suivi/', '/cabinet-exemple/desinscription/',
      '/cabinet-exemple/desinscription', '/cabinet-exemple/constat/', '/cabinet-exemple/constat',
    ]) {
      expect(resoudre(regles, chemin), chemin).toBeNull()
    }
  })

  it('les pages internes ne sont joignables par aucune autre adresse', async () => {
    const [avantFichiers] = await reecritures()
    expect(resoudre(avantFichiers, `/fr/cabinet/cabinet-exemple/signalement/${jeton}/`)).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet/cabinet-exemple/confirmation-adresse/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet/cabinet-exemple/invitation/')).toBeNull()
    expect(resoudre(avantFichiers, '/pt/cabinet-exemple/invitation/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet/cabinet-exemple/suivi/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet-exemple/connexion/')).toBeNull()
    expect(resoudre(avantFichiers, '/pt/cabinet-exemple/suivi/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet/cabinet-exemple/desinscription/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet-exemple/desinscription/')).toBeNull()
    expect(resoudre(avantFichiers, '/pt/cabinet-exemple/desinscription/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet/cabinet-exemple/constat/')).toBeNull()
    expect(resoudre(avantFichiers, '/fr/cabinet-exemple/constat/')).toBeNull()
  })
})

// ── PR 3, lot 6 : adresse un clic de l'en-tête List-Unsubscribe (RFC 8058), jamais redirigée ──────────────────────
// Le site est en trailingSlash : Next ajoute des redirections internes 308 (« /:notfile » → « /:notfile/ », « /:file/ » →
// « /:file »), sous next start comme sous OpenNext (routes-manifest). Une messagerie n'est pas tenue de suivre un 308 sur
// son POST un clic : l'opposition serait perdue. L'adresse produite (lib/vitfixsignal/diffusion-lien.ts) finit par le
// jeton, dont le point fait un « fichier » pour Next : aucune de ces redirections ne doit la capter.
describe('adresse un clic de désinscription : aucune redirection de barre finale (POST de la messagerie servi tel quel)', () => {
  it('l’adresse List-Unsubscribe n’est captée par aucune redirection, ni interne (barre finale) ni de next.config.ts', async () => {
    const requireDepot = createRequire(import.meta.url)
    const { default: chargerRegles } = requireDepot('next/dist/lib/load-custom-routes') as {
      default: (config: typeof configurationNext) => Promise<{ redirects: Array<Regle & { internal?: boolean }> }>
    }
    const { urlUnClicDesinscriptionQr } = await import('@/lib/vitfixsignal/diffusion-lien')
    const { redirects } = await chargerRegles(configurationNext)
    const internes = redirects.filter((r) => r.internal)
    // Les deux redirections de barre finale sont bien là (sinon la garde ne garderait rien).
    expect(internes.map((r) => r.source)).toEqual(expect.arrayContaining([expect.stringContaining(':notfile'), expect.stringContaining(':file')]))
    const regex = (r: Regle) => new RegExp(buildCustomRoute('redirect', r, ['/_next']).regex)
    const chemin = new URL(urlUnClicDesinscriptionQr(`${'a'.repeat(32)}.${'b'.repeat(64)}`)).pathname
    expect(redirects.filter((r) => regex(r).test(chemin)).map((r) => r.source)).toEqual([])
    // Contrôle de la garde : une route API sans point reçoit bien la barre finale (308), comme toute l'API.
    expect(internes.some((r) => regex(r).test('/api/vitfixsignal/desinscription/lecture'))).toBe(true)
  })
})

// ── Compatibilité avec l'ancien nom du produit (décision du 26/11/2026, lib/vitfixsignal/ancien-nom.ts, blocs A et B) ──
// Les routes d'API d'avant le renommage sont RÉÉCRITES vers les nouvelles (beforeFiles), jamais redirigées : le POST
// « un clic » de l'en-tête List-Unsubscribe (RFC 8058) d'un message déjà envoyé vient d'une messagerie, qui n'est pas
// tenue de suivre une redirection ; une page restée ouverte dans un navigateur pendant le déploiement appelle encore les
// anciennes routes. Les anciennes PAGES, elles, sont redirigées (308) par le middleware (tests/securite/
// acces-middleware-vitfixsignal.test.ts) : aucune règle de next.config.ts ne doit les capter avant lui.
describe('anciennes routes d’API de Vitfix Signal : réécrites vers les nouvelles, jamais redirigées', () => {
  const JETON_UN_CLIC = `${'a'.repeat(32)}.${'b'.repeat(64)}`
  const UUID = '3f2b8c1d-4e5a-4b6c-8d7e-9f0a1b2c3d4e'
  const avant = async () => (await reecritures())[0]

  /** Fichiers route.ts sous un dossier de app/api, avec le chemin d'URL d'exemple de chacun ([param] → valeur). */
  function routesApi(dossier: string, prefixe: string): string[] {
    return readdirSync(dossier, { withFileTypes: true }).flatMap((entree) => {
      if (entree.isDirectory()) {
        const segment = entree.name === '[jeton]' ? JETON_UN_CLIC : entree.name.startsWith('[') ? UUID : entree.name
        return routesApi(join(dossier, entree.name), `${prefixe}/${segment}`)
      }
      return entree.name === 'route.ts' ? [prefixe] : []
    })
  }

  /** Un fichier route.ts sert-il ce chemin d'API, segments dynamiques compris ? */
  function routeApiExiste(chemin: string): boolean {
    const parcourir = (dossier: string, segments: string[]): boolean => {
      if (!existsSync(dossier)) return false
      if (segments.length === 0) return existsSync(join(dossier, 'route.ts'))
      const [segment, ...reste] = segments
      return readdirSync(dossier, { withFileTypes: true })
        .filter((e) => e.isDirectory() && (e.name === segment || e.name.startsWith('[')))
        .some((e) => parcourir(join(dossier, e.name), reste))
    }
    return parcourir(join(RACINE_DEPOT, 'app'), chemin.split('/').filter(Boolean))
  }

  it.each([
    ['/api/aj-signalement/tableau', '/api/vitfixsignal/tableau'],
    ['/api/aj-signalement/tableau/', '/api/vitfixsignal/tableau'],
    ['/api/aj-signalement/signalements', '/api/vitfixsignal/signalements'],
    [`/api/aj-signalement/coproprietes/${UUID}/diffusions`, `/api/vitfixsignal/coproprietes/${UUID}/diffusions`],
    ['/api/aj-signalement/desinscription/lecture', '/api/vitfixsignal/desinscription/lecture'],
    [`/api/aj-signalement/desinscription/un-clic/${JETON_UN_CLIC}`, `/api/vitfixsignal/desinscription/un-clic/${JETON_UN_CLIC}`],
    ['/api/aj-signalement/logo/cabinet-exemple', '/api/vitfixsignal/logo/cabinet-exemple'],
    ['/api/cron/aj-diffusion-reprise', '/api/cron/vitfixsignal-diffusion-reprise'],
    ['/api/cron/aj-diffusion-reprise/', '/api/cron/vitfixsignal-diffusion-reprise'],
  ])('%s est servie par la route %s', async (ancienne, nouvelle) => {
    const resolue = resoudre(await avant(), ancienne)
    expect(sansBarreFinale(resolue)).toBe(nouvelle)
    expect(resolue).not.toContain(':')
    expect(routeApiExiste(nouvelle)).toBe(true)
  })

  it('CHAQUE route d’API de Vitfix Signal reste jointe sous son ancienne adresse (aucune oubliée, aucune destination littérale)', async () => {
    const regles = await avant()
    const routes = routesApi(join(RACINE_DEPOT, 'app/api/vitfixsignal'), '/api/vitfixsignal')
    expect(routes.length).toBeGreaterThan(40)
    expect(routes).toContain(`/api/vitfixsignal/desinscription/un-clic/${JETON_UN_CLIC}`)
    const fautives = routes.filter((route) => resoudre(regles, route.replace('/api/vitfixsignal', '/api/aj-signalement')) !== route)
    expect(fautives).toEqual([])
  })

  it('la requête (?…) suit la réécriture : OpenNext la reprend telle quelle', async () => {
    // resoudre() ne compare que le chemin, comme handleRewrites : la requête d'origine est recopiée sur l'adresse réécrite.
    expect(resoudre(await avant(), '/api/aj-signalement/similaires?jeton=abc')).toBe('/api/vitfixsignal/similaires')
  })

  it('aucune redirection ne capte une ancienne route d’API : ni de next.config.ts, ni de barre finale pour l’adresse un clic', async () => {
    const regles = await redirections()
    for (const chemin of ['/api/aj-signalement/tableau', '/api/aj-signalement/tableau/', '/api/cron/aj-diffusion-reprise',
      `/api/aj-signalement/desinscription/un-clic/${JETON_UN_CLIC}`]) {
      expect(resoudre(regles, chemin), chemin).toBeNull()
    }
    // Redirections internes de barre finale de Next (routes-manifest) : l'ancienne adresse un clic, qui finit par le jeton
    // (un « fichier » pour Next, à cause de son point), n'en reçoit aucune, comme la nouvelle.
    const { default: chargerRegles } = createRequire(import.meta.url)('next/dist/lib/load-custom-routes') as {
      default: (config: typeof configurationNext) => Promise<{ redirects: Array<Regle & { internal?: boolean }> }>
    }
    const { redirects } = await chargerRegles(configurationNext)
    const regex = (r: Regle) => new RegExp(buildCustomRoute('redirect', r, ['/_next']).regex)
    const unClic = `/api/aj-signalement/desinscription/un-clic/${JETON_UN_CLIC}`
    expect(redirects.filter((r) => regex(r).test(unClic)).map((r) => r.source)).toEqual([])
  })

  it('sous next start (règles beforeFiles enchaînées) : la destination n’est reprise par aucune autre règle', async () => {
    const regles = await avant()
    for (const destination of ['/api/vitfixsignal/tableau', `/api/vitfixsignal/desinscription/un-clic/${JETON_UN_CLIC}`,
      '/api/cron/vitfixsignal-diffusion-reprise', '/api/cron/vitfixsignal-diffusion-reprise/']) {
      expect(resoudre(regles, destination), destination).toBeNull()
    }
  })

  it.each([
    '/api/aj-signalements/tableau', '/api/AJ-SIGNALEMENT/tableau', '/api/x/aj-signalement/tableau', '/api/cron/aj-diffusion-reprise/x',
    '/api/cron/run-automations', '/api/webhooks/resend', '/fr/api/aj-signalement/tableau',
  ])('%s (autre route) : aucune réécriture', async (chemin) => {
    expect(resoudre(await avant(), chemin)).toBeNull()
  })

  it('les anciennes PAGES ne sont captées par aucune règle de next.config.ts : le middleware les redirige (308)', async () => {
    const [regles, redirs] = [await avant(), await redirections()]
    for (const chemin of ['/fr/aj-signalement/', '/fr/aj-signalement/connexion/', '/pt/aj-signalement/', '/en/aj-signalement/', '/aj-signalement/',
      '/aj-signalement/connexion/']) {
      expect(resoudre(redirs, chemin), chemin).toBeNull()
    }
    // Sous une langue, aucune réécriture non plus. Sans langue, « /<x>/connexion/ » correspond au motif large des chemins
    // d'un cabinet (comme /vitfixsignal/connexion/) : le middleware, qui passe avant, a déjà redirigé.
    for (const chemin of ['/fr/aj-signalement/', '/fr/aj-signalement/connexion/', '/pt/aj-signalement/', '/en/aj-signalement/', '/aj-signalement/']) {
      expect(resoudre(regles, chemin), chemin).toBeNull()
    }
  })
})
