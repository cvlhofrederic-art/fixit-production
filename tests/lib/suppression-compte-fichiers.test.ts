// tests/lib/suppression-compte-fichiers.test.ts
//
// lib/suppression-compte-fichiers.ts seul, devant le stockage simulé (tests/helpers/stockage-simule.ts) et la base
// simulée (tests/helpers/vitfixsignal-base.ts) : fichiers d'un compte relevés avant sa suppression, puis effacés
// (DELETE /api/user/delete-account, 27/11/2026, puis relectures adverses du même jour).
// - dossiersDuCompte : les dossiers où seul le serveur écrit pour le compte, dans les trois seaux de dépôt, et son index
//   du suivi GPS ; tout dossier que /api/upload, les routes d'inscription, /api/artisan-photos et /api/save-logo peuvent
//   construire pour lui y est couvert ; jamais une racine syndic-*, jamais le dossier d'un autre ; un sous-compte SANS
//   fiche n'a pas les dépôts de logo et de photo, qui sont à la société ; avec sa fiche, il les a ; un identifiant qui
//   n'est pas un segment de chemin sûr est refusé ;
// - releverFichiersDuCompte : pagination, sous-dossiers bornés en profondeur, plafond d'appels (le relevé garde la
//   réserve de l'effacement), chemins protégés, seau absent, erreurs du stockage ; sessions de suivi retrouvées par
//   l'index du compte seulement, quel que soit leur âge, celles des autres jamais lues ; session disparue reconnue sur
//   la forme réelle de l'erreur de download() (storage-js 2.95.3 : « {} », réponse 400 au corps « not_found », ou
//   404), toute autre erreur faisant échouer le relevé (relecture adverse du 28/11/2026) ; colonnes du compte hors de ses
//   dossiers : à vérifier, avec leur colonne, seulement des objets qui existent, au format du stockage, non protégés ;
// - retirerFichiersDesignesAilleurs : un fichier qu'une autre fiche désigne n'est plus à vérifier, recoupé sur les seules
//   colonnes du schéma de la production (constat 2 du contrôle final de la quatrième passe : id_document_url, absente de
//   la production, faisait refuser chaque filtre) ;
// - effacerFichiersReleves et restesFichiers : lots de 100, lot refusé ou levé sans arrêter les suivants, plafond,
//   journal borné, un reste qui n'est jamais 0 ;
// - contrôle final du 27/11/2026 : une session de suivi qui reste (non vérifiée, lot refusé, plafond) garde son entrée
//   d'index ; journal à plat, une liste de chaînes par catégorie (Sentry normalise event.extra à la profondeur 3 et borne
//   chaque donnée à 16 ko), coupée au-delà de 100 entrées ou de TAILLE_LISTE_JOURNAL_MAX octets, la coupure dite.
// Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/logger', () => {
  const muet = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }
  return { logger: { ...muet, withTenant: () => muet } }
})

const M = await import('@/lib/suppression-compte-fichiers')
const { DOSSIERS_PROPRIETAIRE, DOSSIERS_RACINE, SEAUX_DEPOT } = await import('@/lib/storage/dossiers-depot')
const { StoragePathError } = await import('@/lib/security/storage-path')
const { appelsStockageQr, clientStockageQr, erreurTelechargementAbsentQr, objetsQr, poserObjetQr, reinitialiserStockageQr, stockageQr } = await import('../helpers/stockage-simule')
const { baseQr } = await import('../helpers/vitfixsignal-base')
const { COLONNES_PROFILES_ARTISAN_PRODUCTION } = await import('../helpers/colonnes-profiles-artisan')

const U = '0a000000-0000-4000-8000-000000000001'
const F = '0a000000-0000-4000-8000-0000000000f1'
const AUTRE = '0b000000-0000-4000-8000-000000000001'
const FICHE_AUTRE = '0b000000-0000-4000-8000-0000000000f1'
const AD = 'artisan-documents'
const PP = 'profile-photos'
const AP = 'artisan-photos'
const SUIVI = 'tracking'
const PROJET = 'https://projet-exemple.supabase.co'
const client = { storage: clientStockageQr } as never
const ARTISAN = { userId: U, ficheId: F, sousCompteSociete: false }
const urlPublique = (seau: string, chemin: string) => `${PROJET}/storage/v1/object/public/${seau}/${chemin}`

const cles = (dossiers: ReadonlyArray<{ seau: string; dossier: string }>) => dossiers.map((d) => `${d.seau}/${d.dossier}`)
const couvert = (dossiers: ReadonlyArray<{ seau: string; dossier: string }>, seau: string, chemin: string) =>
  dossiers.some((d) => d.seau === seau && chemin.startsWith(`${d.dossier}/`))

async function relever(
  compte: Parameters<typeof M.dossiersDuCompte>[0] = ARTISAN,
  budget = M.creerBudgetStockage(),
  options: Parameters<typeof M.releverFichiersDuCompte>[3] = {},
) {
  const resultat = await M.releverFichiersDuCompte(client, compte, budget, options)
  if (!resultat.ok) throw new Error(`relevé en échec : ${resultat.seau} ${resultat.operation}`)
  return resultat.releve
}
const aEffacer = (releve: Awaited<ReturnType<typeof relever>>, seau: string) => [...(releve.aEffacer.get(seau) ?? [])].sort((a, b) => a.localeCompare(b))
/** Fichiers à vérifier : « seau/chemin » → colonnes triées. */
const aVerifier = (releve: Awaited<ReturnType<typeof relever>>) => Object.fromEntries([...releve.aVerifier.entries()]
  .sort(([a], [b]) => a.localeCompare(b)).map(([cle, f]) => [cle, [...f.colonnes].sort((a, b) => a.localeCompare(b))]))
const releveVide = () => ({ aEffacer: new Map(), aVerifier: new Map(), nonParcourus: [] as string[], nomsRefuses: new Map(), suiviNonVerifie: [] as string[] })

beforeEach(() => {
  reinitialiserStockageQr()
  baseQr.reinitialiser()
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
})

describe('dossiersDuCompte', () => {
  it('artisan avec fiche : son compte et sa fiche dans les trois seaux de dépôt, photos et images de sa fiche, index du suivi', () => {
    const dossiers = cles(M.dossiersDuCompte(ARTISAN))
    for (const seau of SEAUX_DEPOT) {
      for (const d of [U, `misc/${U}`, `kbis/${U}`, `logos/${U}`, `clients/${U}`, `wallet/${U}`, `wallet/${F}`, `portfolio/${U}`, `portfolio/${F}`]) {
        expect(dossiers, `${seau}/${d}`).toContain(`${seau}/${d}`)
      }
    }
    for (const d of [`${AP}/${F}`, `${PP}/logos/${F}`, `${PP}/profiles/${F}`, `${SUIVI}/proprietaires/${U}`]) expect(dossiers, d).toContain(d)
    expect(dossiers.filter((d) => d.startsWith(`${SUIVI}/`))).toEqual([`${SUIVI}/proprietaires/${U}`])
    expect(dossiers.filter((d) => d.includes('syndic-'))).toEqual([])
    expect(dossiers.filter((d) => !d.includes(U) && !d.includes(F))).toEqual([])
    expect(new Set(dossiers).size).toBe(dossiers.length)
  })

  it('tout dossier que /api/upload, l’inscription, /api/artisan-photos et /api/save-logo construisent pour le compte est couvert', () => {
    const dossiers = M.dossiersDuCompte(ARTISAN)
    for (const seau of SEAUX_DEPOT) {
      for (const racine of DOSSIERS_RACINE.filter((r) => !r.startsWith('syndic-'))) {
        const proprietaires = DOSSIERS_PROPRIETAIRE.includes(racine) ? [U, F] : [U]
        for (const id of proprietaires) expect(couvert(dossiers, seau, `${racine}/${id}/sous/dossier/fichier.pdf`), `${seau}/${racine}/${id}`).toBe(true)
      }
      expect(couvert(dossiers, seau, `${U}/depot-direct.pdf`)).toBe(true) // règles d'accès du stockage (migration 044)
    }
    for (const piece of ['kbis', 'identity', 'identity-verso', 'insurance']) expect(couvert(dossiers, AD, `${U}/${piece}/piece.pdf`)).toBe(true)
    expect(couvert(dossiers, AP, `${F}/photo.jpg`)).toBe(true)
    for (const racine of ['logos', 'profiles']) expect(couvert(dossiers, PP, `${racine}/${F}/1764200000000_aaaaaaaa.png`)).toBe(true)
    expect(couvert(dossiers, SUIVI, `proprietaires/${U}/TRK-MIH2K3L4-AB12`)).toBe(true)
    // Jamais : les racines des syndics, le dossier d'un autre, un nom sans dossier de compte, une session à la racine.
    expect(couvert(dossiers, AD, `syndic-ged/${U}/document.pdf`)).toBe(false)
    expect(couvert(dossiers, AP, `${AUTRE}/photo.jpg`)).toBe(false)
    expect(couvert(dossiers, PP, 'logos/1764000000000_dddddddd.png')).toBe(false)
    expect(couvert(dossiers, SUIVI, `proprietaires/${AUTRE}/TRK-MIH2K3L4-AB12`)).toBe(false)
    expect(couvert(dossiers, SUIVI, 'TRK-MIH2K3L4-AB12.json')).toBe(false)
  })

  it('sous-compte sans fiche : ni ses dépôts de logo et de photo de profil (à la société), ni dossier de fiche', () => {
    const dossiers = cles(M.dossiersDuCompte({ userId: U, ficheId: null, sousCompteSociete: true }))
    expect(dossiers).not.toContain(`${PP}/logos/${U}`)
    expect(dossiers).not.toContain(`${PP}/profiles/${U}`)
    for (const d of [`${PP}/${U}`, `${PP}/clients/${U}`, `${AD}/logos/${U}`, `${AD}/wallet/${U}`, `${AD}/portfolio/${U}`, `${SUIVI}/proprietaires/${U}`]) {
      expect(dossiers, d).toContain(d)
    }
    expect(dossiers.filter((d) => d.includes(F))).toEqual([])
    // Le même compte, titulaire : ses dépôts de logo et de photo sont à lui.
    expect(cles(M.dossiersDuCompte({ userId: U, ficheId: null, sousCompteSociete: false }))).toContain(`${PP}/logos/${U}`)
  })

  it.each([
    // Fiches de paie, contrats et documents de l'entreprise sont rangés sous l'identifiant de la société.
    ['documents des salariés', 'documents-salaries'],
    // Justificatifs des contas de l'équipe (talões, recibos), rangés {société}/{conta}_….
    ['justificatifs des contas', 'contas-btp'],
    // Documents d'obra pour l'équipe (18/12/2026), rangés {société}/{obra}_….
    ['documents d’obra pour l’équipe', 'documents-obra'],
  ])('%s : le dossier de la société, jamais celui d’un sous-compte', (_, seau) => {
    expect(cles(M.dossiersDuCompte({ userId: U, ficheId: F, sousCompteSociete: false }))).toContain(`${seau}/${U}`)
    // Un salarié qui supprime son compte n'efface pas les pièces que son employeur doit conserver.
    expect(cles(M.dossiersDuCompte({ userId: U, ficheId: null, sousCompteSociete: true })).filter(d => d.startsWith(`${seau}/`))).toEqual([])
  })

  it('sous-compte qui a SA fiche : il n’écrit que sur elle, ses dépôts de logo et de photo sont les siens', () => {
    const dossiers = cles(M.dossiersDuCompte({ userId: U, ficheId: F, sousCompteSociete: true }))
    for (const d of [`${PP}/logos/${U}`, `${PP}/profiles/${U}`, `${PP}/logos/${F}`, `${PP}/profiles/${F}`, `${AP}/${F}`]) expect(dossiers, d).toContain(d)
  })

  it.each([['avec une barre', 'a/b'], ['remontée', '..'], ['vide', '']])('identifiant %s : refusé (StoragePathError)', (_cas, id) => {
    expect(() => M.dossiersDuCompte({ userId: id, ficheId: null, sousCompteSociete: false })).toThrow(StoragePathError)
    expect(() => M.dossiersDuCompte({ userId: U, ficheId: id, sousCompteSociete: false })).toThrow(StoragePathError)
  })
})

describe('releverFichiersDuCompte', () => {
  it('relève les objets de ses dossiers, sous-dossiers compris, rien d’autre ; aucun effacement', async () => {
    poserObjetQr(AD, `${U}/kbis/piece.pdf`)
    poserObjetQr(AD, `wallet/${F}/rc_pro/attestation.pdf`)
    poserObjetQr(AD, `wallet/${F}/.emptyFolderPlaceholder`)
    poserObjetQr(AP, `${F}/a/b/c/photo.jpg`)
    poserObjetQr(AP, `${AUTRE}/photo.jpg`)
    poserObjetQr(PP, 'logos/1764000000000_dddddddd.png')
    const releve = await relever()
    expect(aEffacer(releve, AD)).toEqual([`${U}/kbis/piece.pdf`, `wallet/${F}/.emptyFolderPlaceholder`, `wallet/${F}/rc_pro/attestation.pdf`])
    expect(aEffacer(releve, AP)).toEqual([`${F}/a/b/c/photo.jpg`])
    expect(aEffacer(releve, PP)).toEqual([])
    expect(appelsStockageQr('remove')).toEqual([])
    expect(appelsStockageQr('list').every((a) => a.options?.limit === M.TAILLE_PAGE_LISTE)).toBe(true)
  })

  it('pagination : un dossier de 230 objets lu en trois pages', async () => {
    for (let i = 0; i < 230; i += 1) poserObjetQr(AP, `${F}/photo-${String(i).padStart(3, '0')}.jpg`)
    const releve = await relever()
    expect(aEffacer(releve, AP)).toHaveLength(230)
    expect(appelsStockageQr('list').filter((a) => a.seau === AP && a.chemin === F).map((a) => a.options?.offset)).toEqual([0, 100, 200])
  })

  it('profondeur : au-delà de PROFONDEUR_MAX niveaux, le dossier n’est pas parcouru et il est signalé', async () => {
    const profond = `${F}/${Array.from({ length: M.PROFONDEUR_MAX + 1 }, (_, i) => `n${i}`).join('/')}`
    poserObjetQr(AP, `${profond}/photo.jpg`)
    poserObjetQr(AP, `${F}/n0/photo.jpg`)
    const releve = await relever()
    expect(aEffacer(releve, AP)).toEqual([`${F}/n0/photo.jpg`])
    expect(releve.nonParcourus).toEqual([`${AP}/${profond}/`])
  })

  it('plafond : le relevé s’arrête avant la réserve de l’effacement, qui efface ce qui tient et rend le reste', async () => {
    for (let i = 0; i < 6; i += 1) poserObjetQr(AP, `${F}/d${i}/photo.jpg`)
    // Dossiers du compte (1 appel chacun, index du suivi compris), puis 4 des 6 sous-dossiers ; 1 appel gardé pour l'effacement.
    const releveMax = M.dossiersDuCompte(ARTISAN).length + 4
    const budget = M.creerBudgetStockage(releveMax + 1, 1)
    const releve = await relever(ARTISAN, budget)
    expect(budget.utilises).toBe(releveMax)
    expect(releve.nonParcourus).toHaveLength(2)
    const trouves = aEffacer(releve, AP)
    expect(trouves).toHaveLength(4)
    const bilan = await M.effacerFichiersReleves(client, releve, budget)
    expect(budget.utilises).toBe(releveMax + 1)
    expect(bilan.effaces).toBe(4)
    expect(objetsQr(AP)).toHaveLength(2)
    expect(releve.nonParcourus.every((d) => objetsQr(AP).some((c) => `${AP}/${c}`.startsWith(d)))).toBe(true)
    // Plus aucun appel possible : un second effacement rend tout au-delà du plafond.
    const second = await M.effacerFichiersReleves(client, releve, budget)
    expect(second.effaces).toBe(0)
    expect(second.horsPlafond).toHaveLength(4)
    expect(stockageQr.appels).toHaveLength(releveMax + 1)
  })

  it('chemins protégés (fiche de la société) : jamais relevés', async () => {
    poserObjetQr(AD, `portfolio/${U}/reference-societe.jpg`)
    poserObjetQr(AD, `portfolio/${U}/realisation.jpg`)
    const protegees = M.cheminsDesignesParFiches([{ portfolio_photos: [{ url: `${PROJET}/storage/v1/object/sign/${AD}/portfolio/${U}/reference-societe.jpg?token=x` }] }])
    const releve = await relever({ userId: U, ficheId: null, sousCompteSociete: true }, M.creerBudgetStockage(), { protegees })
    expect(aEffacer(releve, AD)).toEqual([`portfolio/${U}/realisation.jpg`])
  })

  describe('colonnes du compte hors de ses dossiers : à vérifier, jamais effacées', () => {
    it('objets qui existent, avec leur colonne ; sous ses dossiers, absents, hors du stockage ou d’un autre site : rien', async () => {
      const logo = 'logos/1764000000000_dddddddd.png'
      const kbis = 'kbis/1761000000000_abcd1234.pdf'
      const assurance = `${AUTRE}/insurance/attestation.pdf`
      const verso = 'identity-verso/1761000000000_efgh5678.jpg'
      poserObjetQr(PP, logo)
      poserObjetQr(AD, kbis)
      poserObjetQr(AD, assurance)
      poserObjetQr(AD, verso)
      poserObjetQr(PP, `profiles/${F}/1764200000000_aaaaaaaa.jpg`)
      const references = M.referencesDuCompte({
        logo_url: urlPublique(PP, logo), // ancien nom : à vérifier
        profile_photo_url: urlPublique(PP, `profiles/${F}/1764200000000_aaaaaaaa.jpg`), // ses dossiers : effacé par le parcours
        kbis_url: kbis, // chemin nu d'une pièce, ancien nom : à vérifier
        insurance_url: assurance, // sous le dossier d'un autre compte : à vérifier (le support recoupe)
        id_document_url: 'https://ailleurs.exemple.test/storage/v1/object/public/artisan-documents/identity/x.jpg', // autre site
        id_document_verso_url: `${PROJET}/storage/v1/object/sign/${AD}/${verso}?token=jeton`, // URL signée ancienne : à vérifier
        portfolio_photos: [{ url: urlPublique(PP, 'logos/1764000000001_absent00.png') }], // objet absent : rien
      }, { profile_photo_url: urlPublique(PP, logo) }) // même fichier, deuxième colonne
      const releve = await relever(ARTISAN, M.creerBudgetStockage(), { references })
      expect(aVerifier(releve)).toEqual({
        [`${AD}/${assurance}`]: ['insurance_url'],
        [`${AD}/${kbis}`]: ['kbis_url'],
        [`${AD}/${verso}`]: ['id_document_verso_url'],
        [`${PP}/${logo}`]: ['logo_url', 'user_metadata.profile_photo_url'],
      })
      expect(aEffacer(releve, PP)).toEqual([`profiles/${F}/1764200000000_aaaaaaaa.jpg`])
      expect(aEffacer(releve, AD)).toEqual([])
      // Existence vérifiée par un listage du dossier parent (search), jamais par un effacement.
      expect(appelsStockageQr('list').filter((a) => a.options?.search === '1764000000000_dddddddd.png').map((a) => `${a.seau}/${a.chemin}`)).toEqual([`${PP}/logos`])
      expect(appelsStockageQr('remove')).toEqual([])
    })

    it('valeur qui n’est pas un nom du stockage (adresse e-mail, texte, remontée) : jamais signalée ni cherchée', async () => {
      poserObjetQr(AD, 'jean.dupont@exemple.test')
      const references = M.referencesDuCompte({
        id_document_url: 'jean.dupont@exemple.test', kbis_url: 'Jean Dupont/kbis.pdf', insurance_url: 'kbis/../x.pdf',
      }, { profile_photo_url: 'clients/1771000000000_abc123.jpg' }) // chemin nu d'une colonne d'image : ignoré
      const releve = await relever(ARTISAN, M.creerBudgetStockage(), { references })
      expect(releve.aVerifier.size).toBe(0)
      expect(appelsStockageQr('list').filter((a) => a.options?.search !== undefined)).toEqual([])
    })

    it('chemin que désigne une fiche de la société (protegees) : ni effacé ni signalé', async () => {
      const logoSociete = 'logos/1764000000000_dddddddd.png'
      poserObjetQr(PP, logoSociete)
      const protegees = M.cheminsDesignesParFiches([{ logo_url: urlPublique(PP, logoSociete) }])
      const references = M.referencesDuCompte(null, { profile_photo_url: urlPublique(PP, logoSociete) })
      const releve = await relever({ userId: U, ficheId: null, sousCompteSociete: true }, M.creerBudgetStockage(), { references, protegees })
      expect(releve.aVerifier.size).toBe(0)
    })

    it('existence non vérifiable (stockage en erreur, plafond) : signalé par prudence, le relevé aboutit', async () => {
      const logo = 'logos/1764000000000_dddddddd.png'
      const references = M.referencesDuCompte({ logo_url: urlPublique(PP, logo) })
      stockageQr.echecs.push({ op: 'list', seau: PP, chemin: 'logos', fois: 1 })
      const enErreur = await M.releverFichiersDuCompte(client, ARTISAN, M.creerBudgetStockage(), { references })
      expect(enErreur.ok).toBe(true)
      if (enErreur.ok) expect(aVerifier(enErreur.releve)).toEqual({ [`${PP}/${logo}`]: ['logo_url'] })
      // Plafond : les dossiers du compte prennent tout le relevé, l'existence n'est pas vérifiée.
      reinitialiserStockageQr()
      const budget = M.creerBudgetStockage(M.dossiersDuCompte(ARTISAN).length + 1, 1)
      const horsPlafond = await relever(ARTISAN, budget, { references })
      expect(aVerifier(horsPlafond)).toEqual({ [`${PP}/${logo}`]: ['logo_url'] })
      expect(appelsStockageQr('list').filter((a) => a.options?.search !== undefined)).toEqual([])
    })
  })

  it('seau absent (« Bucket not found ») : rien à effacer, pas un échec', async () => {
    stockageQr.seauxIntrouvables = [...SEAUX_DEPOT, SUIVI]
    const resultat = await M.releverFichiersDuCompte(client, ARTISAN, M.creerBudgetStockage())
    expect(resultat.ok).toBe(true)
  })

  it.each([
    ['erreur rendue', { op: 'list' as const, seau: AD, prefixe: `wallet/${F}` }, { ok: false, seau: AD, operation: 'list', statut: '500' }],
    ['appel qui lève', { op: 'list' as const, seau: PP, lever: true }, { ok: false, seau: PP, operation: 'list', statut: null }],
    ['index du suivi illisible', { op: 'list' as const, seau: SUIVI }, { ok: false, seau: SUIVI, operation: 'list', statut: '500' }],
  ])('stockage en échec (%s) : { ok: false }, avec le seau et l’opération, sans chemin', async (_cas, echec, attendu) => {
    stockageQr.echecs.push(echec)
    expect(await M.releverFichiersDuCompte(client, ARTISAN, M.creerBudgetStockage())).toEqual(attendu)
  })

  describe('suivi GPS : par l’index du compte seulement', () => {
    // Format émis (lib/security/tracking-token.ts) : « TRK- » puis 32 caractères hexadécimaux.
    const jeton = (i: number) => `TRK-${String(i).padStart(32, '0')}`
    const session = (proprietaire?: string) => JSON.stringify({ token: 'TRK', lat: 48.85, lng: 2.35, ...(proprietaire ? { artisan_user_id: proprietaire } : {}) })
    const ilYA = (jours: number) => new Date(Date.now() - jours * 86_400_000).toISOString()

    it('ses sessions partent quel que soit leur âge, avec leur entrée ; celles des autres ne sont jamais lues, la racine jamais listée', async () => {
      for (const [i, age] of [[1, 0], [2, 30], [3, 400]] as const) {
        poserObjetQr(SUIVI, `${jeton(i)}.json`, { contenu: session(U), updated_at: ilYA(age) })
        poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(i)}`, { contenu: '{}' })
      }
      for (let i = 100; i < 130; i += 1) {
        poserObjetQr(SUIVI, `${jeton(i)}.json`, { contenu: session(AUTRE) })
        poserObjetQr(SUIVI, `proprietaires/${AUTRE}/${jeton(i)}`, { contenu: '{}' })
      }
      poserObjetQr(SUIVI, `${jeton(200)}.json`, { contenu: session(U), updated_at: ilYA(300) }) // écrite avant l'index
      const releve = await relever()
      expect(aEffacer(releve, SUIVI)).toEqual([1, 2, 3].flatMap((i) => [`${jeton(i)}.json`, `proprietaires/${U}/${jeton(i)}`]).sort((a, b) => a.localeCompare(b)))
      expect(appelsStockageQr('download').map((a) => a.chemin)).toEqual([1, 2, 3].map((i) => `${jeton(i)}.json`))
      expect(appelsStockageQr('list').filter((a) => a.seau === SUIVI).map((a) => a.chemin)).toEqual([`proprietaires/${U}`])
      expect(releve.suiviNonVerifie).toEqual([])
    })

    it('entrée vers une session reprise par un autre compte ou disparue : seule l’entrée part ; illisible : signalée, elle reste avec son entrée', async () => {
      poserObjetQr(SUIVI, `${jeton(1)}.json`, { contenu: session(AUTRE) })
      poserObjetQr(SUIVI, `${jeton(3)}.json`, { contenu: '{pas du json' })
      poserObjetQr(SUIVI, `${jeton(4)}.json`, { contenu: session() })
      for (const i of [1, 2, 3, 4]) poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(i)}`, { contenu: '{}' })
      const releve = await relever()
      // L'entrée de la session illisible n'est pas relevée : elle seule la rattache encore au compte.
      expect(aEffacer(releve, SUIVI)).toEqual([1, 2, 4].map((i) => `proprietaires/${U}/${jeton(i)}`))
      expect(releve.suiviNonVerifie).toEqual([`${SUIVI}/${jeton(3)}.json`])
      await M.effacerFichiersReleves(client, releve, M.creerBudgetStockage())
      expect(objetsQr(SUIVI)).toEqual([`${jeton(1)}.json`, `${jeton(3)}.json`, `${jeton(4)}.json`, `proprietaires/${U}/${jeton(3)}`].sort((a, b) => a.localeCompare(b)))
    })

    it('plafond atteint pendant la lecture des sessions : celles non lues sont signalées par leur chemin et gardent leur entrée d’index', async () => {
      for (let i = 0; i < 5; i += 1) {
        poserObjetQr(SUIVI, `${jeton(i)}.json`, { contenu: session(U) })
        poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(i)}`, { contenu: '{}' })
      }
      // Les dossiers du compte (un appel chacun), puis deux sessions ; deux appels gardés pour l'effacement.
      const budget = M.creerBudgetStockage(M.dossiersDuCompte(ARTISAN).length + 2 + 2, 2)
      const releve = await relever(ARTISAN, budget)
      expect(appelsStockageQr('download')).toHaveLength(2)
      expect(releve.suiviNonVerifie).toHaveLength(3)
      expect(releve.suiviNonVerifie.every((c) => /^tracking\/TRK-0{31}\d\.json$/.test(c))).toBe(true)
      const lues = aEffacer(releve, SUIVI).filter((c) => c.endsWith('.json')).map((c) => c.slice(0, -'.json'.length))
      expect(lues).toHaveLength(2)
      // Seules les entrées des deux sessions lues sont relevées.
      expect(aEffacer(releve, SUIVI).filter((c) => c.startsWith('proprietaires/'))).toEqual(lues.map((j) => `proprietaires/${U}/${j}`))
      await M.effacerFichiersReleves(client, releve, budget)
      // Chaque session restée a encore son entrée : rien ne reste sans trace.
      const restees = objetsQr(SUIVI).filter((c) => c.endsWith('.json'))
      expect(restees).toHaveLength(3)
      for (const s of restees) expect(objetsQr(SUIVI), s).toContain(`proprietaires/${U}/${s.slice(0, -'.json'.length)}`)
      expect(objetsQr(SUIVI)).toHaveLength(6)
      // Chaque session non vérifiée compte pour deux : elle et son entrée.
      expect(M.restesFichiers(releve, { effaces: 4, enEchec: [], horsPlafond: [] })?.restants).toBe(6)
    })

    it('lot de sessions refusé à l’effacement : leurs entrées d’index ne sont pas essayées, elles restent avec elles et sont rendues en échec', async () => {
      for (let i = 0; i < 3; i += 1) {
        poserObjetQr(SUIVI, `${jeton(i)}.json`, { contenu: session(U) })
        poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(i)}`, { contenu: '{}' })
      }
      poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(9)}`, { contenu: '{}' }) // session disparue : son entrée part
      const releve = await relever()
      stockageQr.echecs.push({ op: 'remove', seau: SUIVI, prefixe: 'TRK-' })
      const bilan = await M.effacerFichiersReleves(client, releve, M.creerBudgetStockage())
      const entrees = [0, 1, 2].map((i) => `proprietaires/${U}/${jeton(i)}`)
      // Les sessions d'abord, puis la seule entrée dont la session est partie.
      expect(appelsStockageQr('remove').map((a) => a.chemins)).toEqual([[0, 1, 2].map((i) => `${jeton(i)}.json`), [`proprietaires/${U}/${jeton(9)}`]])
      expect(objetsQr(SUIVI)).toEqual([...[0, 1, 2].map((i) => `${jeton(i)}.json`), ...entrees].sort((a, b) => a.localeCompare(b)))
      expect([...bilan.enEchec].sort((a, b) => a.localeCompare(b))).toEqual(objetsQr(SUIVI).map((c) => `${SUIVI}/${c}`))
      expect(bilan.effaces).toBe(1)
    })

    it('plafond atteint à l’effacement des sessions : leurs entrées restent avec elles, au-delà du plafond', async () => {
      poserObjetQr(SUIVI, `${jeton(1)}.json`, { contenu: session(U) })
      poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(1)}`, { contenu: '{}' })
      poserObjetQr(AP, `${F}/photo.jpg`)
      // Relevé : les dossiers du compte et la session ; effacement : un seul appel, pris par le seau des photos.
      const budget = M.creerBudgetStockage(M.dossiersDuCompte(ARTISAN).length + 1 + 1, 1)
      const releve = await relever(ARTISAN, budget)
      const bilan = await M.effacerFichiersReleves(client, releve, budget)
      expect(objetsQr(AP)).toEqual([])
      expect(bilan.horsPlafond.sort((a, b) => a.localeCompare(b))).toEqual([`${SUIVI}/${jeton(1)}.json`, `${SUIVI}/proprietaires/${U}/${jeton(1)}`].sort((a, b) => a.localeCompare(b)))
      expect(objetsQr(SUIVI)).toHaveLength(2)
    })

    it('lecture d’une session en erreur (autre que « absente ») : { ok: false }, rien n’est relevé', async () => {
      poserObjetQr(SUIVI, `${jeton(1)}.json`, { contenu: session(U) })
      poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(1)}`, { contenu: '{}' })
      stockageQr.echecs.push({ op: 'download', seau: SUIVI })
      expect(await M.releverFichiersDuCompte(client, ARTISAN, M.creerBudgetStockage()))
        .toEqual({ ok: false, seau: SUIVI, operation: 'download', statut: '500' })
    })

    // Forme réelle de download() avec storage-js 2.95.3 (relevée avec la vraie bibliothèque le 28/11/2026) : une
    // StorageUnknownError « {} », sans statut, la réponse du stockage dans originalError. Seul son corps dit l'absence.
    it('session disparue, erreur réelle de storage-js (« {} », réponse 400 au corps « not_found », ou réponse 404) : seule l’entrée part', async () => {
      for (const i of [1, 2]) poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(i)}`, { contenu: '{}' })
      stockageQr.echecs.push({ op: 'download', seau: SUIVI, chemin: `${jeton(2)}.json`, erreur: erreurTelechargementAbsentQr(404, {}) })
      const releve = await relever()
      expect(aEffacer(releve, SUIVI)).toEqual([1, 2].map((i) => `proprietaires/${U}/${jeton(i)}`))
      expect(releve.suiviNonVerifie).toEqual([])
      expect(appelsStockageQr('download').map((a) => a.chemin)).toEqual([1, 2].map((i) => `${jeton(i)}.json`))
    })

    it('réponse 400 pour une autre raison (droits : corps statusCode « 403 ») ou corps illisible : relevé en échec, statut de la réponse, rien n’est relevé', async () => {
      for (const corps of [{ statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }, null]) {
        reinitialiserStockageQr()
        poserObjetQr(SUIVI, `${jeton(1)}.json`, { contenu: session(U) })
        poserObjetQr(SUIVI, `proprietaires/${U}/${jeton(1)}`, { contenu: '{}' })
        const erreur = corps
          ? erreurTelechargementAbsentQr(400, corps)
          : { name: 'StorageUnknownError', message: '{}', originalError: new Response('pas du json', { status: 400 }) }
        stockageQr.echecs.push({ op: 'download', seau: SUIVI, erreur })
        expect(await M.releverFichiersDuCompte(client, ARTISAN, M.creerBudgetStockage()), JSON.stringify(corps))
          .toEqual({ ok: false, seau: SUIVI, operation: 'download', statut: '400' })
      }
    })
  })
})

describe('retirerFichiersDesignesAilleurs', () => {
  const logo = 'logos/1764000000000_dddddddd.png'
  const piece = `${AUTRE}/identity-verso/piece-identite-verso.jpg`
  const releveAvec = (...fichiers: Array<[string, string, string]>) => {
    const releve = releveVide()
    for (const [seau, chemin, colonne] of fichiers) releve.aVerifier.set(`${seau}/${chemin}`, { seau, chemin, colonnes: new Set([colonne]) })
    return releve
  }

  it('désigné par une autre fiche (URL publique ou chemin nu) : retiré ; par la seule fiche du compte : reste à vérifier', async () => {
    baseQr.etat.tables.profiles_artisan = [
      { id: F, user_id: U, logo_url: urlPublique(PP, logo), kbis_url: 'kbis/1761000000000_abcd1234.pdf' },
      { id: FICHE_AUTRE, user_id: AUTRE, logo_url: urlPublique(PP, logo), id_document_verso_url: piece },
    ]
    const releve = releveAvec([PP, logo, 'logo_url'], [AD, piece, 'id_document_verso_url'], [AD, 'kbis/1761000000000_abcd1234.pdf', 'kbis_url'])
    await M.retirerFichiersDesignesAilleurs(baseQr.client as never, releve, F)
    expect([...releve.aVerifier.keys()]).toEqual([`${AD}/kbis/1761000000000_abcd1234.pdf`])
    // Lecture seule.
    expect(baseQr.etat.ecritures).toEqual([])
  })

  // Constat 2 du contrôle final de la quatrième passe (28/11/2026) : COLONNES_RECOUPEES nommait id_document_url, absente
  // de la production ; PostgREST refusait alors chaque filtre (42703) et aucun fichier n'était jamais retiré.
  it('colonnes recoupées : toutes dans le schéma de la production (id_document_verso_url comprise, jamais id_document_url)', () => {
    expect(M.COLONNES_RECOUPEES.filter((c) => !COLONNES_PROFILES_ARTISAN_PRODUCTION.includes(c))).toEqual([])
    expect(M.COLONNES_RECOUPEES).toContain('id_document_verso_url')
    expect(M.COLONNES_RECOUPEES).not.toContain('id_document_url')
    // Chaque colonne de fichier de la fiche présente en production est recoupée.
    const presentes = M.COLONNES_FICHIERS_FICHE.map((c) => c.colonne).filter((c) => COLONNES_PROFILES_ARTISAN_PRODUCTION.includes(c))
    expect([...M.COLONNES_RECOUPEES].sort((a, b) => a.localeCompare(b))).toEqual(presentes.sort((a, b) => a.localeCompare(b)))
  })

  it('schéma de la production simulé (un filtre sur id_document_url y est refusé, 42703) : un fichier qu’une autre fiche désigne par id_document_verso_url ou logo_url est retiré', async () => {
    baseQr.etat.colonnesConnues.profiles_artisan = COLONNES_PROFILES_ARTISAN_PRODUCTION
    // Contre-épreuve : la base simulée refuse bien un filtre sur une colonne absente, comme PostgREST.
    type Lecture = { select: (colonnes: string) => { or: (expression: string) => PromiseLike<{ error: { code: string } | null }> } }
    const refus = await (baseQr.client.from('profiles_artisan') as unknown as Lecture).select('id').or('id_document_url.eq.x')
    expect(refus.error?.code).toBe('42703')
    baseQr.etat.tables.profiles_artisan = [
      { id: F, user_id: U },
      { id: FICHE_AUTRE, user_id: AUTRE, logo_url: urlPublique(PP, logo), id_document_verso_url: piece },
    ]
    const releve = releveAvec([PP, logo, 'logo_url'], [AD, piece, 'id_document_verso_url'], [AD, 'kbis/1761000000000_abcd1234.pdf', 'kbis_url'])
    await M.retirerFichiersDesignesAilleurs(baseQr.client as never, releve, F)
    expect([...releve.aVerifier.keys()]).toEqual([`${AD}/kbis/1761000000000_abcd1234.pdf`])
    // Une lecture par fichier, chacune aboutie : aucune n'a nommé une colonne absente de la production.
    expect(baseQr.etat.lectures.filter((l) => l.table === 'profiles_artisan')).toHaveLength(3)
  })

  it('compte sans fiche : toute fiche compte ; base en erreur : le fichier reste à vérifier', async () => {
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE_AUTRE, user_id: AUTRE, profile_photo_url: urlPublique(PP, logo) }]
    const sansFiche = releveAvec([PP, logo, 'user_metadata.profile_photo_url'])
    await M.retirerFichiersDesignesAilleurs(baseQr.client as never, sansFiche, null)
    expect(sansFiche.aVerifier.size).toBe(0)
    const enPanne = releveAvec([PP, logo, 'user_metadata.profile_photo_url'])
    baseQr.etat.erreursPonctuelles.profiles_artisan = { code: 'XX000', message: 'panne' }
    await M.retirerFichiersDesignesAilleurs(baseQr.client as never, enPanne, null)
    expect(enPanne.aVerifier.size).toBe(1)
  })
})

describe('effacerFichiersReleves et restesFichiers', () => {
  it('lots de 100 ; un lot refusé ou levé n’arrête pas les suivants, ses chemins sont rendus en échec', async () => {
    for (let i = 0; i < 250; i += 1) poserObjetQr(AP, `${F}/photo-${String(i).padStart(3, '0')}.jpg`)
    poserObjetQr(AD, `${U}/kbis/piece.pdf`)
    const releve = await relever()
    stockageQr.echecs.push({ op: 'remove', seau: AP, prefixe: `${F}/photo-1`, lever: true, fois: 1 })
    const bilan = await M.effacerFichiersReleves(client, releve, M.creerBudgetStockage())
    expect(appelsStockageQr('remove').map((a) => `${a.seau} ${a.chemins?.length}`)).toEqual([`${AD} 1`, `${AP} 100`, `${AP} 100`, `${AP} 50`])
    expect(bilan.enEchec).toHaveLength(100)
    expect(bilan.enEchec.every((c) => c.startsWith(`${AP}/${F}/photo-1`))).toBe(true)
    expect(bilan.effaces).toBe(151)
    expect(objetsQr(AP)).toHaveLength(100)
    const restes = M.restesFichiers(releve, bilan)
    expect(restes?.restants).toBe(100)
    expect(restes?.journal.fichiersEnEchec).toHaveLength(M.CHEMINS_JOURNAL_MAX)
  })

  it('rien ne reste : null (la route répond 200)', async () => {
    poserObjetQr(AD, `${U}/kbis/piece.pdf`)
    const releve = await relever()
    const bilan = await M.effacerFichiersReleves(client, releve, M.creerBudgetStockage())
    expect(bilan).toEqual({ effaces: 1, enEchec: [], horsPlafond: [] })
    expect(M.restesFichiers(releve, bilan)).toBeNull()
    expect(M.nombreAEffacer(releve)).toBe(1)
  })

  it('journal à plat : un nombre ou une liste de chaînes par clé, borné à CHEMINS_JOURNAL_MAX entrées, la coupure dite, le nombre total toujours donné', () => {
    const releve = releveVide()
    for (let i = 0; i < 150; i += 1) {
      releve.aVerifier.set(`${PP}/logos/${String(i).padStart(3, '0')}_x.png`, { seau: PP, chemin: `logos/${String(i).padStart(3, '0')}_x.png`, colonnes: new Set(['user_metadata.profile_photo_url', 'logo_url']) })
    }
    releve.nonParcourus.push(`${AP}/${F}/profond/`)
    releve.nomsRefuses.set(`${AP}/${F}/`, 2)
    releve.suiviNonVerifie.push(`${SUIVI}/TRK-MIH2K001-AB12.json`)
    const restes = M.restesFichiers(releve, { effaces: 0, enEchec: [], horsPlafond: [`${AD}/${U}/a.pdf`] })
    // 1 hors plafond, 150 à vérifier, 2 noms refusés, 1 session et son entrée d'index, 1 dossier non parcouru.
    expect(restes?.restants).toBe(156)
    expect(restes).not.toBeNull()
    const { fichiersAVerifier, ...autres } = restes!.journal
    expect(autres).toEqual({
      fichiersRestants: 156, fichiersHorsPlafond: [`${AD}/${U}/a.pdf`], fichiersDossiersNonParcourus: [`${AP}/${F}/profond/`],
      fichiersNomsRefusesNombre: 2, fichiersNomsRefusesDossiers: [`${AP}/${F}/`],
      fichiersSessionsSuiviNonVerifiees: [`${SUIVI}/TRK-MIH2K001-AB12.json`],
    })
    // « seau/chemin (colonnes triées) », triés par chemin ; 100 entrées, puis la coupure.
    expect(fichiersAVerifier).toHaveLength(M.CHEMINS_JOURNAL_MAX + 1)
    expect(fichiersAVerifier?.[0]).toBe(`${PP}/logos/000_x.png (logo_url, user_metadata.profile_photo_url)`)
    expect(fichiersAVerifier?.[M.CHEMINS_JOURNAL_MAX - 1]).toBe(`${PP}/logos/099_x.png (logo_url, user_metadata.profile_photo_url)`)
    expect(fichiersAVerifier?.[M.CHEMINS_JOURNAL_MAX]).toBe('… et 50 de plus, non listés')
    // Aucun objet, à aucune profondeur : rien que Sentry ramènerait à « [Object] » (profondeur 3 sous extra).
    for (const valeur of Object.values(restes?.journal ?? {})) {
      expect(typeof valeur === 'number' || (Array.isArray(valeur) && valeur.every((v) => typeof v === 'string'))).toBe(true)
    }
  })

  it('liste du journal bornée en octets (16 ko par donnée complémentaire chez Sentry) : coupée avant TAILLE_LISTE_JOURNAL_MAX, la coupure dite', () => {
    const releve = releveVide()
    // 100 chemins de 300 caractères : 30 ko en tout.
    const long = (i: number) => `${F}/${'d'.repeat(250)}/photo-${String(i).padStart(3, '0')}.jpg`
    const bilan = { effaces: 0, enEchec: Array.from({ length: 100 }, (_, i) => `${AP}/${long(i)}`), horsPlafond: [] }
    const liste = M.restesFichiers(releve, bilan)?.journal.fichiersEnEchec ?? []
    const octets = new TextEncoder().encode(JSON.stringify(liste)).length
    expect(octets).toBeLessThanOrEqual(M.TAILLE_LISTE_JOURNAL_MAX + 100)
    expect(octets).toBeLessThan(16_000)
    expect(liste.length).toBeGreaterThan(10)
    expect(liste.length).toBeLessThan(100)
    expect(liste[liste.length - 1]).toBe(`… et ${100 - (liste.length - 1)} de plus, non listés`)
    expect(liste.slice(0, -1)).toEqual(bilan.enEchec.slice(0, liste.length - 1))
  })

  it.each([
    ['un dossier non parcouru', (r: ReturnType<typeof releveVide>) => { r.nonParcourus.push(`${AP}/${F}/`) }, 1],
    ['une session de suivi non vérifiée (elle et son entrée d’index)', (r: ReturnType<typeof releveVide>) => { r.suiviNonVerifie.push(`${SUIVI}/TRK-MIH2K001-AB12.json`) }, 2],
  ])('seul reste %s : restants vaut %i, jamais 0', (_cas, poser, attendu) => {
    const releve = releveVide()
    poser(releve)
    expect(M.restesFichiers(releve, { effaces: 0, enEchec: [], horsPlafond: [] })?.restants).toBe(attendu)
  })
})

describe('cheminsDesignesParFiches', () => {
  it('URL publiques, signées ou transformées, références du portfolio ; un chemin nu est protégé dans les trois seaux', () => {
    const designes = M.cheminsDesignesParFiches([
      {
        logo_url: `${PROJET}/storage/v1/object/public/${PP}/logos/${U}/logo.png`,
        profile_photo_url: `${PROJET}/storage/v1/render/image/public/${PP}/profiles/${U}/photo.jpg?width=200`,
        kbis_url: `${AUTRE}/kbis/piece.pdf`,
        portfolio_photos: [{ url: `${PROJET}/storage/v1/object/sign/${AD}/portfolio/${U}/ref.jpg?token=x` }, null, { titre: 'sans adresse' }],
      },
      { logo_url: 'https://ailleurs.exemple.test/logo.png', insurance_url: null },
    ])
    expect([...(designes.get(PP) ?? [])].sort((a, b) => a.localeCompare(b))).toEqual([`${AUTRE}/kbis/piece.pdf`, `logos/${U}/logo.png`, `profiles/${U}/photo.jpg`])
    expect([...(designes.get(AD) ?? [])].sort((a, b) => a.localeCompare(b))).toEqual([`${AUTRE}/kbis/piece.pdf`, `portfolio/${U}/ref.jpg`])
    expect([...(designes.get(AP) ?? [])]).toEqual([`${AUTRE}/kbis/piece.pdf`])
  })
})
