import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { attendreMarqueur, espionnerFetch } from './aide-envoi-ia'
import {
  ATTENDUS,
  AU_MILIEU,
  FICHES,
  FICHIERS_INTACTS,
  FICHIERS_LIMITES,
  FIGURANTS,
  HORS_BASE,
  INTACTS,
  LIMITES,
  LISTES,
  NOMS_CORPUS,
  formesDe,
  pseudonymesDans,
  secretsDans,
  serrer,
  type FicheCorpus,
  type Forme,
} from './corpus-pseudonymes'
import { lireNomsConnus, oublierNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { ErreurPreparationLocale, posterIA, type ReponseIA, type RouteIA } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { CLE_LIAISON_COPRO_AJ } from '@/lib/liaison-copro-aj/stockage'

/**
 * Corpus d'invariants, envoi réel (cf. corpus-pseudonymes.ts) : `posterIA` lit les noms dans la base locale, `fetch` est
 * espionné, et c'est le corps réellement posté qui est contrôlé, dans chaque canal d'envoi.
 */

const SUIVI = { createdAt: '2026-06-01T08:00:00.000Z', updatedAt: '2026-06-01T08:00:00.000Z', createdBy: null, updatedBy: null }
const nomsDe = (source: FicheCorpus['source']) => FICHES.filter((fiche) => fiche.source === source).map(({ nom }) => nom)

/** Rang à deux chiffres : la base rend les lignes dans l'ordre de leur identifiant, celui du corpus. */
const rang = (i: number) => String(i).padStart(2, '0')

/** Base de l'essai : chaque fiche du corpus et chaque figurant dans sa table d'origine. */
async function remplirBase(): Promise<void> {
  const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
  for (const [i, nom] of [...nomsDe('copropriétaire'), ...FIGURANTS.coproprietaires].entries()) {
    await poser('coproprietaires', { id: `cp${rang(i)}`, lotId: `l${rang(i)}`, nom, tel: '', mail: '', solde: 0, statut: 'À jour' })
  }
  for (const [i, nom] of [...nomsDe('identité morale'), ...FIGURANTS.identitesMorales].entries()) {
    await poser('identites', { id: `i${rang(i)}`, nature: 'morale', nom, telecoms: [], adresses: [], groupes: [], representants: [] })
    await poser('positions', { id: `po${rang(i)}`, identiteId: `i${rang(i)}`, lotId: 'l00' })
  }
  const contacts = [
    ...nomsDe('contact avec civilité').map((nom) => ({ nom, civilite: 'Madame', fonction: 'Gérante' })),
    ...nomsDe('contact sans civilité').map((nom) => ({ nom, fonction: 'Dépannage' })),
  ]
  for (const [i, nom] of [...nomsDe('prestataire'), ...FIGURANTS.prestataires].entries()) {
    await poser('prestataires', { id: `pr${rang(i)}`, nom, metier: 'Couvreur', ville: 'Morlaix', siret: '', fiche: { contacts: i === 0 ? contacts : [] } })
  }
  await poser('coproprietes', { id: 'c1', code: 'RM', nom: 'Résidence Roc-sur-Mer', adresse: '', nbLots: 40 })
  await poser('coproprietes', { id: 'c2', code: 'LT', nom: 'Résidence Les Tilleuls', adresse: '', nbLots: 12 })
  await poser('coproprietes', { id: 'c3', code: 'GM', nom: 'Résidence Goélette Marine', adresse: '', nbLots: 8 })
  await poser('mandats', { id: 'm1', coproprieteId: 'c1', tribunal: 'Tribunal judiciaire de Morlaix', motif: '' })
  for (const [i, payeur] of [...nomsDe('payeur de relevé'), ...FIGURANTS.payeurs].entries()) {
    await poser('ecritures', { id: `e${rang(i)}`, journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur, beneficiaire: null } })
  }
}

interface Canal {
  nom: string
  route: RouteIA
  /** Phrase qui porte la forme, dans ce canal. */
  phrase: (nom: string) => string
  corps: (lignes: readonly string[]) => Record<string, unknown>
  /** Les mêmes lignes, relues dans le corps posté. */
  lignes: (corps: Record<string, unknown>) => string[]
}

const texteDe = (valeur: unknown) => (typeof valeur === 'string' ? valeur : '')
const listeDe = (valeur: unknown): unknown[] => (Array.isArray(valeur) ? valeur : [])
const champ = (valeur: unknown, nom: string) => texteDe((valeur as Record<string, unknown> | null)?.[nom])
const ENTETE_COURRIEL = 'Rédige un nouveau brouillon de réponse à ce courriel (copropriété : Résidence Roc-sur-Mer), objet « Relance ».\n\nFil de l’échange :\n'

/** Canaux où plusieurs lignes partent ensemble ; le nom du fichier d'une facture (un seul nom par envoi) est lu à part. */
const CANAUX: readonly Canal[] = [
  { nom: 'question', route: 'agent', phrase: AU_MILIEU, corps: (lignes) => ({ agent: 'lea', message: lignes.join('\n') }), lignes: (corps) => texteDe(corps.message).split('\n') },
  {
    nom: 'historique', route: 'agent', phrase: AU_MILIEU,
    corps: (lignes) => ({ agent: 'lea', message: 'Et ensuite ?', historique: lignes.map((content) => ({ role: 'assistant', content })) }),
    lignes: (corps) => listeDe(corps.historique).map((tour) => champ(tour, 'content')),
  },
  {
    nom: 'contexte', route: 'agent', phrase: AU_MILIEU,
    corps: (lignes) => ({ agent: 'lea', message: 'Et ensuite ?', contexte: { taches: lignes.map((libelle) => ({ libelle })) } }),
    lignes: (corps) => listeDe((corps.contexte as Record<string, unknown>).taches).map((tache) => champ(tache, 'libelle')),
  },
  {
    // L'expéditeur ouvre chaque ligne du fil, comme dans l'écran des courriels.
    nom: 'courriel d’Alfredo', route: 'agent', phrase: (nom) => `${nom} (10:02) : merci de me rappeler.`,
    corps: (lignes) => ({ agent: 'alfredo', message: ENTETE_COURRIEL + lignes.join('\n') }),
    lignes: (corps) => texteDe(corps.message).slice(ENTETE_COURRIEL.length).split('\n'),
  },
  {
    nom: 'texte de devis collé', route: 'outils', phrase: (nom) => `Client : ${nom} — devis n° 12`,
    corps: (lignes) => ({ tache: 'analyse-devis', texte: lignes.join('\n'), dateDuJour: '2026-06-04' }),
    lignes: (corps) => texteDe(corps.texte).split('\n'),
  },
  {
    nom: 'texte du projet de PV', route: 'outils', phrase: (nom) => `Désignation de ${nom} comme scrutateur`,
    corps: (lignes) => ({ tache: 'redaction-pv', copropriete: 'Résidence Roc-sur-Mer', dateDuJour: '2026-06-04', resolutions: lignes, contexte: { mandat: { motif: 'Carence du syndic' } } }),
    lignes: (corps) => listeDe(corps.resolutions).map(texteDe),
  },
]

const facture = (nomFichier: string) => ({ tache: 'saisie-facture', fichier: 'data:application/pdf;base64,JVBERi0xLjQK', nomFichier, coproprietes: [] })
const nomDeFichier = (forme: Forme) => (forme.texte.endsWith('.pdf') ? forme.texte : `Facture ${forme.texte}.pdf`)

/** Envoi tenté : la réponse, ou null si la préparation locale l'a bloqué (rien n'est alors parti). */
const tenter = (route: RouteIA, corps: Record<string, unknown>): Promise<ReponseIA | null> =>
  posterIA(route, corps).catch((err: unknown) => {
    if (err instanceof ErreurPreparationLocale) return null
    throw err
  })

/** I1 et I2 sur une ligne envoyée ; rend les manquements. */
function controler(forme: Forme, origine: string, envoyee: string, retablir: (texte: string) => string): string[] {
  const ou = `${forme.libelle} : « ${origine} » → « ${envoyee} »`
  const echecs: string[] = []
  if (secretsDans(forme.secrets, envoyee).length > 0) echecs.push(`I1, parti en clair — ${ou}`)
  const retabli = retablir(envoyee)
  const rendu = forme.email ? retabli === origine : serrer(retabli).includes(forme.rend)
  if (!rendu) echecs.push(`I2, « ${retabli} » — ${ou}`)
  return echecs
}

const formesParFiche = FICHES.map((fiche) => [fiche.nom, fiche, formesDe(fiche)] as const)

describe('corpus des pseudonymes — envoi réel, fetch espionné', () => {
  const debut = performance.now()
  let cas = 0

  beforeAll(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseLocale()
    await remplirBase()
    oublierNomsConnus()
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('la base de l’essai rend le répertoire du corpus, classé comme prévu', async () => {
    const tri = (liste: readonly string[]) => [...liste].sort()
    const noms = await lireNomsConnus()
    expect(tri(noms.coproprietaires)).toEqual(tri(NOMS_CORPUS.coproprietaires))
    expect(tri(noms.prestataires)).toEqual(tri(NOMS_CORPUS.prestataires))
    expect(tri(noms.personnes)).toEqual(tri(NOMS_CORPUS.personnes))
    expect(tri(noms.complets.map(({ role, nom }) => `${role} ${nom}`))).toEqual(tri(NOMS_CORPUS.complets.map(({ role, nom }) => `${role} ${nom}`)))
    expect(tri(noms.proteges)).toEqual(tri(NOMS_CORPUS.proteges))
  })

  it.each(formesParFiche)('%s : chaque forme dans chaque canal de texte (I1, I2, I4)', async (_nom, fiche, formes) => {
    const { appels } = espionnerFetch()
    const echecs: string[] = []
    const remplacees = formes.filter(({ limite }) => !limite)
    const limites = formes.filter(({ limite }) => limite)
    for (const canal of CANAUX) {
      const origines = remplacees.map((forme) => canal.phrase(forme.texte))
      const envoi = await tenter(canal.route, canal.corps(origines))
      cas += formes.length
      if (envoi === null) {
        echecs.push(`I4, envoi bloqué (${canal.nom})`)
        continue
      }
      const corps = appels.at(-1)?.corps ?? {}
      attendreMarqueur({ url: '', corps, signal: null })
      const envoyees = canal.lignes(corps)
      expect(envoyees).toHaveLength(origines.length)
      for (const [i, forme] of remplacees.entries()) echecs.push(...controler(forme, origines[i], envoyees[i], envoi.retablir).map((echec) => `${canal.nom} — ${echec}`))
      if (secretsDans(fiche.secrets, corps).length > 0 && echecs.length === 0) echecs.push(`I1, secret dans le corps posté (${canal.nom})`)
      // Limites attendues du gabarit (mots collés, mot seul en minuscules… ) : elles partent en clair, sans blocage.
      const collees = limites.map((forme) => canal.phrase(forme.texte))
      const envoiLimites = await tenter(canal.route, canal.corps(collees))
      if (envoiLimites === null) echecs.push(`limite devenue un blocage (${canal.nom})`)
      else {
        const parties = canal.lignes(appels.at(-1)?.corps ?? {})
        for (const [i, forme] of limites.entries()) {
          if (secretsDans(forme.secrets, parties[i]).length === 0) echecs.push(`limite ${forme.limite} qui n'en est plus une (${canal.nom}) — ${forme.libelle} : « ${parties[i]} »`)
        }
      }
    }
    expect(echecs).toEqual([])
  })

  it.each(formesParFiche)('%s : chaque forme dans le nom du fichier d’une facture (I1, I2, I4)', async (_nom, _fiche, formes) => {
    const { appels } = espionnerFetch()
    const echecs: string[] = []
    for (const forme of formes) {
      cas += 1
      const origine = nomDeFichier(forme)
      const envoi = await tenter('outils', facture(origine))
      if (envoi === null) {
        echecs.push(`${forme.limiteEnFichier ? `limite ${forme.limiteEnFichier} devenue un blocage` : 'I4, envoi bloqué'} — ${forme.libelle} : « ${origine} »`)
        continue
      }
      const corps = appels.at(-1)?.corps ?? {}
      const envoye = texteDe(corps.nomFichier)
      if (corps.fichier !== facture('').fichier) echecs.push(`pièce altérée — ${forme.libelle}`)
      if (forme.limiteEnFichier) {
        if (secretsDans(forme.secrets, envoye).length === 0) echecs.push(`limite ${forme.limiteEnFichier} qui n'en est plus une — ${forme.libelle} : « ${origine} » → « ${envoye} »`)
      } else echecs.push(...controler(forme, origine, envoye, envoi.retablir))
    }
    expect(echecs).toEqual([])
  })

  it.each(formesParFiche)('%s : chaque forme en clé d’objet — bloquée avant fetch (I1)', async (_nom, _fiche, formes) => {
    const { appels, espion } = espionnerFetch()
    const echecs: string[] = []
    for (const forme of formes) {
      cas += 1
      const avant = espion.mock.calls.length
      const envoi = await tenter('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { notes: { [AU_MILIEU(forme.texte)]: 'à rappeler' } } })
      const bloque = envoi === null && espion.mock.calls.length === avant
      if (forme.limiteEnCle) {
        if (bloque || secretsDans(forme.secrets, appels.at(-1)?.corps).length === 0) echecs.push(`limite ${forme.limiteEnCle} qui n'en est plus une (clé) — ${forme.libelle}`)
      } else if (!bloque) echecs.push(`I1, clé d'objet ni remplacée ni bloquée — ${forme.libelle} : « ${forme.texte} »`)
    }
    expect(echecs).toEqual([])
  })

  it('I3 : dans chaque canal, chaque fiche a son pseudonyme et il rend son nom', async () => {
    const { appels } = espionnerFetch()
    for (const canal of CANAUX) {
      const { retablir } = await posterIA(canal.route, canal.corps(FICHES.map(({ nom }) => canal.phrase(nom))))
      const pseudonymes = canal.lignes(appels.at(-1)?.corps ?? {}).map(pseudonymesDans)
      expect(pseudonymes.map((liste) => liste.length), canal.nom).toEqual(FICHES.map(() => 1))
      expect(new Set(pseudonymes.flat()).size, canal.nom).toBe(FICHES.length)
      expect(pseudonymes.map(([pseudonyme]) => retablir(pseudonyme)), canal.nom).toEqual(FICHES.map(({ nom }) => nom))
    }
  })

  it('I3, listes : dans chaque canal, chaque nom d’une liste garde son pseudonyme', async () => {
    const { appels } = espionnerFetch()
    for (const { quoi, texte, noms } of LISTES) {
      for (const canal of CANAUX.filter(({ nom }) => nom === 'question' || nom === 'texte du projet de PV')) {
        const { retablir } = await posterIA(canal.route, canal.corps([texte]))
        const envoyee = canal.lignes(appels.at(-1)?.corps ?? {}).join('\n')
        expect(pseudonymesDans(envoyee).map((pseudonyme) => retablir(pseudonyme)), `${quoi}, ${canal.nom} : ${envoyee}`).toEqual(noms)
        expect(retablir(envoyee), `${quoi}, ${canal.nom}`).toBe(texte.replace('TREMEUR YVES MARIE', 'Yves-Marie Trémeur'))
        cas += 1
      }
    }
  })

  it('I1, noms absents de la base : nom de l’écran, champ de nom du contexte, champ de nom entier — rien ne part', async () => {
    const { appels } = espionnerFetch()
    const ecran = await posterIA('agent', { agent: 'alfredo', message: HORS_BASE.ecran.message }, { nomsEcran: [HORS_BASE.ecran.nom] })
    expect(secretsDans(HORS_BASE.ecran.secrets, appels.at(-1)?.corps)).toEqual([])
    expect(ecran.retablir(texteDe(appels.at(-1)?.corps.message))).toBe(HORS_BASE.ecran.message.replace('rappeler Ploumarec', `rappeler ${HORS_BASE.ecran.nom}`).replace('PLOUMAREC NOLWENN', HORS_BASE.ecran.nom))
    // Sans le canal, le nom est inconnu de la base : il part (L4).
    await posterIA('agent', { agent: 'alfredo', message: HORS_BASE.ecran.message })
    expect(secretsDans(HORS_BASE.ecran.secrets, appels.at(-1)?.corps)).toEqual(HORS_BASE.ecran.secrets)

    await posterIA('agent', { agent: 'lea', message: HORS_BASE.contexte.message, contexte: { coproprietairesDebiteurs: [{ nom: HORS_BASE.contexte.nom, solde: -120 }] } })
    expect(secretsDans(HORS_BASE.contexte.secrets, appels.at(-1)?.corps)).toEqual([])
    expect(pseudonymesDans(JSON.stringify(appels.at(-1)?.corps))).toEqual(['Copropriétaire 1', 'Copropriétaire 1', 'Copropriétaire 1'])

    await posterIA('agent', { agent: 'lea', message: HORS_BASE.champEntier.message, contexte: { dossiersImpayes: [{ debiteur: HORS_BASE.champEntier.nom, montant: 300 }] } })
    expect(secretsDans(HORS_BASE.champEntier.secrets, appels.at(-1)?.corps)).toEqual([])
    cas += 4
  })

  it('I4 et I5 : textes sans nom de la base et noms de fichier sans nom connu, envoyés tels quels', async () => {
    const { appels } = espionnerFetch()
    for (const canal of CANAUX) {
      await posterIA(canal.route, canal.corps(INTACTS))
      expect(canal.lignes(appels.at(-1)?.corps ?? {}), canal.nom).toEqual(INTACTS)
    }
    for (const nomFichier of FICHIERS_INTACTS) {
      await posterIA('outils', facture(nomFichier))
      expect(appels.at(-1)?.corps.nomFichier).toBe(nomFichier)
    }
  })

  it.each(LIMITES.map((limite) => [limite.limite, limite.quoi, limite] as const))('limite attendue %s — %s : envoyée, non bloquée', async (_numero, _quoi, { texte, envoye }) => {
    const { appels } = espionnerFetch()
    await posterIA('agent', { agent: 'lea', message: texte })
    expect(appels.at(-1)?.corps.message).toBe(envoye)
  })

  it.each(FICHIERS_LIMITES.map((limite) => [limite.limite, limite.quoi, limite] as const))('limite attendue %s, nom de fichier — %s : envoyé, non bloqué', async (_numero, _quoi, { nomFichier, envoye }) => {
    const { appels } = espionnerFetch()
    await posterIA('outils', facture(nomFichier))
    expect(appels.at(-1)?.corps.nomFichier).toBe(envoye ?? nomFichier)
  })

  it.each(ATTENDUS.map((attendu) => [attendu.quoi, attendu] as const))('forme fixée — %s', async (_quoi, { texte, envoye, retabli }) => {
    const { appels } = espionnerFetch()
    const { retablir } = await posterIA('agent', { agent: 'lea', message: texte })
    expect(appels.at(-1)?.corps.message).toBe(envoye)
    expect(serrer(retablir(envoye))).toBe(serrer(retabli ?? texte))
  })

  it('durée : le corpus de l’envoi tient en quelques secondes', () => {
    const duree = performance.now() - debut
    console.info(`[corpus des pseudonymes, envoi réel] ${cas} cas en ${Math.round(duree)} ms`)
    expect(cas).toBeGreaterThan(70_000)
    // Seul : environ 10 s (mesure du 19/12/2026, tour 3). Borne large : la suite entière du module charge la machine.
    expect(duree).toBeLessThan(40_000)
  })
})
