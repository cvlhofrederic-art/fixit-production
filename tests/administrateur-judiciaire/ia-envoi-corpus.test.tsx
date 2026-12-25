import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { attendreMarqueur, espionnerFetch } from './aide-envoi-ia'
import {
  AU_MILIEU,
  FICHES,
  FICHES_SANS_INDICE,
  FIGURANTS,
  FIXES,
  HORS_BASE,
  LIMITES,
  LISTES,
  MENTIONS_DE_LOT,
  NOMS_CORPUS,
  ORDINAIRES,
  PRESTATAIRES_MOT_ORDINAIRE,
  PRESTATAIRES_PAYES,
  formesDe,
  pseudonymesDans,
  retabliAttendu,
  secretsDans,
  serrer,
  type FicheCorpus,
  type Forme,
} from './corpus-pseudonymes'
import { lireNomsConnus, oublierNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { ErreurPreparationLocale, posterIA, precisionEnvoiRefuse, type ChoixNom, type Confirmer, type ReponseIA, type RouteIA } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { CLE_LIAISON_COPRO_AJ } from '@/lib/liaison-copro-aj/stockage'

/**
 * Corpus d'invariants, envoi réel (cf. corpus-pseudonymes.ts) : `posterIA` lit les noms dans la base locale, `fetch` est
 * espionné, et c'est le corps réellement posté qui est contrôlé, dans chaque canal d'envoi. Un envoi refusé ne doit
 * avoir appelé `fetch` à aucun moment.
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
    ...[...nomsDe('contact sans civilité'), ...FIGURANTS.contactsSansCivilite].map((nom) => ({ nom, fonction: 'Dépannage' })),
  ]
  for (const [i, nom] of [...nomsDe('prestataire'), ...FIGURANTS.prestataires].entries()) {
    await poser('prestataires', { id: `pr${rang(i)}`, nom, metier: 'Couvreur', ville: 'Morlaix', siret: '', fiche: { contacts: i === 0 ? contacts : [] } })
  }
  await poser('coproprietes', { id: 'c1', code: 'RM', nom: 'Résidence Roc-sur-Mer', adresse: '', nbLots: 40 })
  await poser('coproprietes', { id: 'c2', code: 'LT', nom: 'Résidence Les Tilleuls', adresse: '', nbLots: 12 })
  await poser('coproprietes', { id: 'c3', code: 'GM', nom: 'Résidence Goélette Marine', adresse: '', nbLots: 8 })
  await poser('coproprietes', { id: 'c4', code: 'AM', nom: 'Résidence Armel Moulin', adresse: '', nbLots: 8 })
  await poser('coproprietes', { id: 'c5', code: 'HO', nom: 'Résidence Horizon', adresse: '', nbLots: 8 })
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
    // Pas de « de » devant le nom : le rétablissement l'élide selon l'initiale (essayé dans ia-pseudonymes.test.ts), et
    // l'invariant I2 compare ici la ligne entière.
    nom: 'texte du projet de PV', route: 'outils', phrase: (nom) => `Scrutateur désigné : ${nom}, à l’unanimité`,
    corps: (lignes) => ({ tache: 'redaction-pv', copropriete: 'Résidence Roc-sur-Mer', dateDuJour: '2026-06-04', resolutions: lignes, contexte: { mandat: { motif: 'Carence du syndic' } } }),
    lignes: (corps) => listeDe(corps.resolutions).map(texteDe),
  },
]

const facture = (nomFichier: string) => ({ tache: 'saisie-facture', fichier: 'data:application/pdf;base64,JVBERi0xLjQK', nomFichier, coproprietes: [] })

/** Envoi tenté : la réponse, ou null si la préparation locale l'a bloqué (rien n'est alors parti). */
const tenter = (route: RouteIA, corps: Record<string, unknown>): Promise<ReponseIA | null> =>
  posterIA(route, corps).catch((err: unknown) => {
    if (err instanceof ErreurPreparationLocale) return null
    throw err
  })

/** I1 et I2 sur une ligne envoyée ; rend les manquements. */
function controler(forme: Forme, phrase: (nom: string) => string, origine: string, envoyee: string, retablir: (texte: string) => string): string[] {
  const ou = `${forme.libelle} : « ${origine} » → « ${envoyee} »`
  const echecs: string[] = []
  if (secretsDans(forme.secrets, envoyee).length > 0) echecs.push(`I1, parti en clair — ${ou}`)
  const retabli = retablir(envoyee)
  // I2 : la ligne rétablie entière, pas seulement le nom.
  const rendu = forme.email ? retabli === origine : serrer(retabli) === retabliAttendu(phrase, forme)
  if (!rendu) echecs.push(`I2, « ${retabli} » — ${ou}`)
  return echecs
}

const TOUTES = FICHES

/** Noms de la base de l'essai, serrés (fiches et figurants). */
const NOMS_SERRES = [...NOMS_CORPUS.coproprietaires, ...NOMS_CORPUS.prestataires, ...NOMS_CORPUS.personnes, ...NOMS_CORPUS.complets.map(({ nom }) => nom)].map(serrer)

/**
 * Reprise n° 2 du contrôle adverse (M3) : noms d'autres fiches que le texte rétabli porte à la place de celui de la
 * fiche, absents du texte d'origine. Les noms qu'il contient (« Jean Duffour », « Atelier Brumaire ») n'en sont pas ;
 * ni ceux d'une liste de porteurs qui porte aussi le sien (C2 : « Copropriétaire 1 ou Copropriétaire 2 » pour un prénom
 * partagé, rétabli « Erwan Charpentier ou Erwan Legoff »). Reprise n° 3 du contrôle adverse (R1) : un nom qui contient
 * celui de la fiche (« Yves-Marie Trémeur » pour « Marie Trémeur ») en est un, si le texte d'origine ne le porte pas ;
 * avant, il cachait le nom de la fiche absent du texte rétabli.
 */
const autresNoms = (nomDeLaFiche: string, origine: string, retabli: string): string[] => {
  const siens = serrer(nomDeLaFiche)
  const avant = serrer(origine)
  const apres = serrer(retabli)
  const autres = NOMS_SERRES.filter((nom) => nom !== siens && apres.includes(nom) && !avant.includes(nom))
  const sansLesEnglobants = autres.filter((nom) => nom.includes(siens)).reduce((reste, nom) => reste.replaceAll(nom, '\u0000'), apres)
  if (sansLesEnglobants.includes(siens)) return []
  return autres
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

  it.each(formesParFiche)('%s : formes sûres, ensemble, dans chaque canal de texte — remplacées, l’envoi part (I1, I2, I4)', async (_nom, fiche, formes) => {
    const { appels } = espionnerFetch()
    const echecs: string[] = []
    const sures = formes.filter(({ issue }) => issue === 'remplacé')
    for (const canal of CANAUX) {
      const origines = sures.map((forme) => canal.phrase(forme.texte))
      const envoi = await tenter(canal.route, canal.corps(origines))
      cas += sures.length
      if (envoi === null) {
        echecs.push(`I4, envoi refusé (${canal.nom})`)
        continue
      }
      const corps = appels.at(-1)?.corps ?? {}
      attendreMarqueur({ url: '', corps, signal: null })
      const envoyees = canal.lignes(corps)
      expect(envoyees).toHaveLength(origines.length)
      for (const [i, forme] of sures.entries()) echecs.push(...controler(forme, canal.phrase, origines[i], envoyees[i], envoi.retablir).map((echec) => `${canal.nom} — ${echec}`))
      if (secretsDans(fiche.secrets, corps).length > 0 && echecs.length === 0) echecs.push(`I1, secret dans le corps posté (${canal.nom})`)
    }
    expect(echecs).toEqual([])
  })

  it.each(formesParFiche)('%s : chaque autre forme, seule, dans un canal de texte — jamais en clair, ou intacte si elle ne désigne personne (I1, I4)', async (_nom, _fiche, formes) => {
    const { appels, espion } = espionnerFetch()
    const echecs: string[] = []
    for (const [i, forme] of formes.filter(({ issue }) => issue !== 'remplacé').entries()) {
      cas += 1
      // Une forme par envoi (un refus arrête tout l'envoi) ; les canaux tournent.
      const canal = CANAUX[i % CANAUX.length]
      const origine = canal.phrase(forme.texte)
      const avant = espion.mock.calls.length
      const envoi = await tenter(canal.route, canal.corps([origine]))
      const ou = `${canal.nom} — ${forme.libelle} : « ${origine} »`
      if (envoi === null) {
        if (espion.mock.calls.length !== avant) echecs.push(`refus après un appel réseau — ${ou}`)
        if (forme.issue === 'part') echecs.push(`I4, envoi refusé — ${ou}`)
        continue
      }
      const [envoyee] = canal.lignes(appels.at(-1)?.corps ?? {})
      if (forme.issue === 'part' ? envoyee !== origine : secretsDans(forme.secrets, appels.at(-1)?.corps).length > 0) echecs.push(`${forme.issue === 'part' ? 'I4, altéré' : 'I1, parti en clair'} — ${ou} → « ${envoyee} »`)
    }
    expect(echecs).toEqual([])
  })

  it.each(formesParFiche)('%s : nom du fichier d’une pièce — jamais envoyé, remplacé par un nom neutre', async (_nom, fiche, formes) => {
    const { appels } = espionnerFetch()
    const echecs: string[] = []
    for (const forme of formes) {
      cas += 1
      const origine = forme.texte.endsWith('.pdf') ? forme.texte : `Facture ${forme.texte}.pdf`
      const envoi = await tenter('outils', facture(origine))
      const corps = appels.at(-1)?.corps ?? {}
      if (envoi === null) echecs.push(`envoi refusé — « ${origine} »`)
      else if (corps.nomFichier !== 'Pièce 1.pdf' || corps.fichier !== facture('').fichier || secretsDans([...fiche.secrets, ...forme.secrets], corps).length > 0) echecs.push(`« ${origine} » → « ${texteDe(corps.nomFichier)} »`)
    }
    expect(echecs).toEqual([])
  })

  it('nom du fichier d’une pièce : extension d’un format accepté gardée, toute autre fin retirée, nom vide laissé vide', async () => {
    const { appels } = espionnerFetch()
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Facture_Kervaliec.PDF', 'Pièce 1.pdf'], ['scan Ondine Kervaliec.jpeg', 'Pièce 1.jpeg'], ['photo.Kervaliec', 'Pièce 1'], ['devis.kervaliec.png', 'Pièce 1.png'],
      ['2026-12_facture.v2.webp', 'Pièce 1.webp'], ['Kervaliec', 'Pièce 1'], ['', ''], ['   ', ''],
    ]
    for (const [choisi, envoye] of cas) {
      await posterIA('outils', facture(choisi))
      expect(appels.at(-1)?.corps.nomFichier, choisi).toBe(envoye)
    }
  })

  it.each(formesParFiche)('%s : chaque forme en clé d’objet — refusée avant fetch, sauf un mot qui ne désigne personne (I1)', async (_nom, _fiche, formes) => {
    const { espion } = espionnerFetch()
    const echecs: string[] = []
    for (const forme of formes) {
      cas += 1
      const avant = espion.mock.calls.length
      const envoi = await tenter('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { notes: { [AU_MILIEU(forme.texte)]: 'à rappeler' } } })
      const refuse = envoi === null && espion.mock.calls.length === avant
      if (refuse === (forme.issue === 'part')) echecs.push(`${refuse ? 'I4, refusée' : 'I1, clé d’objet ni remplacée ni refusée'} — ${forme.libelle} : « ${forme.texte} »`)
    }
    expect(echecs).toEqual([])
  })

  it('I3 : dans chaque canal, chaque fiche a son pseudonyme et il rend son nom', async () => {
    const { appels } = espionnerFetch()
    // Une fiche sans forme sûre (prestataire d'un seul mot) n'est jamais remplacée dans un texte : elle fait refuser l'envoi.
    const FICHES = TOUTES.filter(({ graphies }) => graphies.length > 0)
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
    expect(ecran.retablir(texteDe(appels.at(-1)?.corps.message))).toBe(HORS_BASE.ecran.message.replace('rappeler Mme Ploumarec', `rappeler ${HORS_BASE.ecran.nom}`).replace('PLOUMAREC NOLWENN', HORS_BASE.ecran.nom))
    // Sans le canal, le nom est inconnu de la base : sans civilité, il part (L4).
    await posterIA('agent', { agent: 'alfredo', message: HORS_BASE.ecran.message })
    expect(secretsDans(HORS_BASE.ecran.secrets, appels.at(-1)?.corps)).toEqual(HORS_BASE.ecran.secrets)

    await posterIA('agent', { agent: 'lea', message: HORS_BASE.contexte.message, contexte: { coproprietairesDebiteurs: [{ nom: HORS_BASE.contexte.nom, solde: -120 }] } })
    expect(secretsDans(HORS_BASE.contexte.secrets, appels.at(-1)?.corps)).toEqual([])
    expect(pseudonymesDans(JSON.stringify(appels.at(-1)?.corps))).toEqual(['Copropriétaire 1', 'Copropriétaire 1', 'Copropriétaire 1'])

    await posterIA('agent', { agent: 'lea', message: HORS_BASE.champEntier.message, contexte: { dossiersImpayes: [{ debiteur: HORS_BASE.champEntier.nom, montant: 300 }] } })
    expect(secretsDans(HORS_BASE.champEntier.secrets, appels.at(-1)?.corps)).toEqual([])
    cas += 4
  })

  it('I4 et I5 : une phrase ordinaire part INTACTE dans chaque canal, ou l’envoi est refusé avant fetch — jamais altérée', async () => {
    const { appels, espion } = espionnerFetch()
    const intactes = ORDINAIRES.filter(({ refus }) => refus === null).map(({ texte }) => texte)
    for (const canal of CANAUX) {
      await posterIA(canal.route, canal.corps(intactes))
      expect(canal.lignes(appels.at(-1)?.corps ?? {}), canal.nom).toEqual(intactes)
      for (const { texte, refus } of ORDINAIRES.filter((ordinaire) => ordinaire.refus !== null)) {
        const avant = espion.mock.calls.length
        const erreur = await posterIA(canal.route, canal.corps([texte])).then(() => null, (err: unknown) => err)
        expect(erreur, `${canal.nom} : ${texte}`).toBeInstanceOf(ErreurPreparationLocale)
        // Le refus dit pourquoi : les mots en cause, pour l'écran seulement (jamais dans le message de l'erreur).
        expect((erreur as ErreurPreparationLocale).motsEnCause, texte).toEqual(refus)
        expect(espion.mock.calls.length).toBe(avant)
        cas += 1
      }
    }
  })

  it('civilité devant un nom encodé ou coupé, dans chaque canal : refusé avant fetch (reprise n° 4)', async () => {
    const { espion } = espionnerFetch()
    const formes = [
      'Mme Tr&eacute;guidel', 'M. Tr=E9guidel', String.raw`M. M\u00e9dard`, 'Mme TrÃ©guidel', 'Mme Tre´guidel', 'Mme Ker<b>valiec</b>', 'Mme Tré-\nguidel', 'Madame Lef&egrave;bvre',
      'Maître Besan&ccedil;on', 'Mme Ker&shy;valiec', 'Mme Tr=C3=A9guidel', 'Mme Tr&#233;guidel', 'Mme Ker valiec',
    ]
    const echecs: string[] = []
    for (const canal of CANAUX) {
      for (const forme of formes) {
        const envoi = await tenter(canal.route, canal.corps([canal.phrase(forme)]))
        if (envoi !== null) echecs.push(`${canal.nom} — « ${forme} »`)
        cas += 1
      }
      // Témoin : une personne citée absente de la base part sous un pseudonyme, dans le même canal.
      expect(await tenter(canal.route, canal.corps([canal.phrase('Mme Velasque')])), canal.nom).not.toBeNull()
    }
    expect(echecs).toEqual([])
    expect(espion).toHaveBeenCalledTimes(CANAUX.length)
  })

  it('COMPORTEMENT FIGÉ (points P1-h, L14) : un prestataire d’un seul mot qui est aussi le nom d’une personne bloque la conversation dès qu’une réponse le cite', async () => {
    const { appels, espion } = espionnerFetch()
    const contexte = { prestataires: [{ nom: 'Petit', metier: 'Couvreur', ville: 'Morlaix' }] }
    const premier = await posterIA('agent', { agent: 'lea', message: 'Qui entretient la toiture ?', contexte })
    // Dans le contexte, le champ entier est remplacé : le modèle répond avec le pseudonyme, l'écran affiche le nom.
    expect(JSON.stringify(appels.at(-1)?.corps)).toContain('"nom":"Prestataire 1"')
    const reponse = premier.retablir('Prestataire 1 passe jeudi.')
    expect(reponse).toBe('Petit passe jeudi.')
    // La réponse revient dans l'historique : « Petit » y est aussi le nom d'une copropriétaire (« Rose Petit »), il n'est
    // pas remplacé (doute), et la question suivante est refusée — comme toutes celles de cette conversation.
    const suite = { agent: 'lea', message: 'Et ensuite ?', contexte, historique: [{ role: 'user', content: 'Qui entretient la toiture ?' }, { role: 'assistant', content: reponse }] }
    const erreur = (await posterIA('agent', suite).then(() => null, (err: unknown) => err)) as ErreurPreparationLocale
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect(erreur.origine).toBe('conversation')
    expect(erreur.motsEnCause).toEqual(['Petit'])
    expect(espion).toHaveBeenCalledTimes(1)
    // Témoin : avec un prestataire d'un seul mot qui n'est le mot d'aucun autre nom de la base (« Orange »), la
    // conversation continue. Reprise n° 5 du 23/12/2026 : « Kone » ne l'est plus, un payeur de la base est « KONE SA ».
    // Tour 6 (décision du 23/12/2026) : texte du témoin changé (« Orange passe jeudi. » → « Le technicien Orange passe
    // jeudi. ») — en tête de phrase, le mot n'est plus une forme sûre (essai « tour 6, prestataire d'un seul mot »).
    const autre = { prestataires: [{ nom: 'Orange', metier: 'Opérateur', ville: 'Morlaix' }] }
    await posterIA('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: autre, historique: [{ role: 'assistant', content: 'Le technicien Orange passe jeudi.' }] })
    expect(espion).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(appels.at(-1)?.corps)).not.toMatch(/orange/i)
  })

  it('refus : le message de l’erreur ne porte aucun nom, les mots en cause ne se sérialisent pas', async () => {
    espionnerFetch()
    const erreur = (await posterIA('agent', { agent: 'lea', message: 'Relance Kervaliec, puis yves-marie' }).then(() => null, (err: unknown) => err)) as ErreurPreparationLocale
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    // Reprise n° 3 du contrôle adverse (R5) : « Marie », aussi nom de famille répandu, bloque seul (fiche « Marie Trémeur »).
    expect(erreur.motsEnCause).toEqual(['Kervaliec', 'Yves Marie', 'Marie'])
    expect(precisionEnvoiRefuse(erreur)).toBe(' Rien n’a été envoyé : « Kervaliec », « Yves Marie », « Marie » sont aussi des noms de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.')
    expect(precisionEnvoiRefuse(new ErreurPreparationLocale('noms'))).toBe('')
    expect(precisionEnvoiRefuse(new Error('réseau'))).toBe('')
    for (const trace of [erreur.message, String(erreur), JSON.stringify(erreur), JSON.stringify(Object.entries(erreur)), erreur.stack ?? '']) {
      expect(serrer(trace)).not.toMatch(/kervaliec|yves|marie/)
    }
  })

  it.each(LIMITES.map((limite) => [limite.limite, limite.quoi, limite] as const))('limite attendue %s — %s : envoyée, non refusée', async (_numero, _quoi, { texte, envoye }) => {
    const { appels } = espionnerFetch()
    await posterIA('agent', { agent: 'lea', message: texte })
    expect(appels.at(-1)?.corps.message).toBe(envoye)
  })

  it.each(FIXES.map((fixe) => [fixe.quoi, fixe] as const))('forme fixée — %s', async (_quoi, { texte, envoye, retabli }) => {
    const { appels, espion } = espionnerFetch()
    const envoi = await tenter('agent', { agent: 'lea', message: texte })
    if (envoye === null) {
      expect(envoi).toBeNull()
      expect(espion).not.toHaveBeenCalled()
      return
    }
    expect(appels.at(-1)?.corps.message).toBe(envoye)
    expect(serrer(envoi?.retablir(envoye) ?? '')).toBe(serrer(retabli ?? texte))
  })

  it('durée : le corpus de l’envoi tient en quelques secondes', () => {
    const duree = performance.now() - debut
    console.info(`[corpus des pseudonymes, envoi réel] ${cas} cas en ${Math.round(duree)} ms`)
    expect(cas).toBeGreaterThan(90_000)
    // Mesuré les 24 et 25/12/2026 pour 105 000 cas : 33 à 84 s seul, 217 s dans la série complète, où chaque calcul est
    // ralenti. Borne large, relevée de 180 à 400 s : elle arrête un corpus qui s'emballe, pas un poste chargé.
    expect(duree).toBeLessThan(400_000)
  })
})

describe('corpus des pseudonymes — reprise n° 5, chaque fiche seule dans sa base, envoi réel', () => {
  /** Base de l'essai réduite à ces lignes ; la lecture des noms est refaite. */
  async function seulesDansLaBase(lignes: { coproprietaire?: string; prestataire?: string; payeur?: string }): Promise<void> {
    await viderBaseLocale()
    if (lignes.coproprietaire) await ajDb.table('coproprietaires').put({ ...SUIVI, id: 'cp00', lotId: 'l00', nom: lignes.coproprietaire, tel: '', mail: '', solde: 0, statut: 'À jour' })
    if (lignes.prestataire) await ajDb.table('prestataires').put({ ...SUIVI, id: 'pr00', nom: lignes.prestataire, metier: 'Couvreur', ville: 'Morlaix', siret: '', fiche: { contacts: [] } })
    if (lignes.payeur) await ajDb.table('ecritures').put({ ...SUIVI, id: 'e00', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: lignes.payeur, beneficiaire: null } })
    oublierNomsConnus()
  }

  beforeAll(() => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it.each(FICHES_SANS_INDICE.map((cas) => [cas.fiche, cas] as const))('%s : le mot cité seul est refusé avant fetch dans chaque canal et en clé d’objet (I1)', async (_fiche, { fiche, mot }) => {
    await seulesDansLaBase({ coproprietaire: fiche })
    const { espion } = espionnerFetch()
    const echecs: string[] = []
    for (const ecrit of [mot, mot.toLowerCase()]) {
      for (const canal of CANAUX) if ((await tenter(canal.route, canal.corps([canal.phrase(ecrit)]))) !== null) echecs.push(`${canal.nom} : « ${canal.phrase(ecrit)} »`)
      if ((await tenter('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { notes: { [AU_MILIEU(ecrit)]: 'à rappeler' } } })) !== null) echecs.push(`clé d’objet : « ${ecrit} »`)
    }
    expect(echecs).toEqual([])
    expect(espion).not.toHaveBeenCalled()
  })

  it.each(PRESTATAIRES_PAYES.map((cas) => [`${cas.prestataire} + ${cas.payeur} : ${cas.texte}`, cas] as const))('%s — jamais réécrit : refusé avant fetch dans chaque canal (I4)', async (_quoi, { prestataire, payeur, texte }) => {
    await seulesDansLaBase({ prestataire, payeur })
    const { espion } = espionnerFetch()
    const partis: string[] = []
    for (const canal of CANAUX) if ((await tenter(canal.route, canal.corps([canal.phrase(texte)]))) !== null) partis.push(canal.nom)
    expect(partis).toEqual([])
    expect(espion).not.toHaveBeenCalled()
  })

  // Tour 6 (décision du 23/12/2026) : attentes inversées dans MENTIONS_DE_LOT, l'exception du mot d'un lot est retirée.
  it.each(MENTIONS_DE_LOT.map((cas) => [`${cas.fiche} : ${cas.texte}`, cas] as const))('mot d’un lot — %s', async (_quoi, { fiche, texte, refus }) => {
    await seulesDansLaBase({ coproprietaire: fiche })
    const { appels } = espionnerFetch()
    for (const canal of CANAUX) {
      const origine = canal.phrase(texte)
      const envoi = await tenter(canal.route, canal.corps([origine]))
      if (refus === null) expect(canal.lignes(appels.at(-1)?.corps ?? {}), `${canal.nom} : ${origine}`).toEqual([origine])
      else expect(envoi, `${canal.nom} : ${origine}`).toBeNull()
    }
  })

  it.each(PRESTATAIRES_MOT_ORDINAIRE.map((cas) => [`${cas.prestataire} : ${JSON.stringify(cas.texte)}`, cas] as const))('tour 6, prestataire d’un seul mot — %s : jamais réécrit, refusé avant fetch dans chaque canal ; témoin remplacé (I4)', async (_quoi, { prestataire, texte, envoye }) => {
    await seulesDansLaBase({ prestataire })
    const { appels, espion } = espionnerFetch()
    const echecs: string[] = []
    for (const canal of CANAUX) {
      // Le texte tel quel, sans la phrase du canal : la place du mot (tête de phrase, de ligne) est celle du cas.
      const envoi = await tenter(canal.route, canal.corps([texte]))
      if (envoye === null) {
        if (envoi !== null) echecs.push(`${canal.nom} : parti — ${JSON.stringify(canal.lignes(appels.at(-1)?.corps ?? {}))}`)
        continue
      }
      const envoyees = canal.lignes(appels.at(-1)?.corps ?? {})
      if (envoi === null || JSON.stringify(envoyees) !== JSON.stringify([envoye]) || envoi.retablir(envoye) !== texte) echecs.push(`${canal.nom} : témoin — ${JSON.stringify(envoyees)}`)
    }
    expect(echecs).toEqual([])
    if (envoye === null) expect(espion).not.toHaveBeenCalled()
  })
})

/**
 * Contrôle adverse du 23/12/2026 : avec la fenêtre, chaque forme « jamais en clair » du corpus (un canal par forme, ils
 * tournent). « C'est un nom » sur chaque ligne : l'envoi est refusé, ou aucun fragment du nom ne part (I1). Si la fenêtre
 * a montré deux mots d'un même nom (ligne « suite »), de nouveau, la suite tranchée « C'est un nom » et chacun de ses
 * mots « Mot ordinaire » : de même — le mot seul ne doit pas rester en clair à côté du pseudonyme. Un refus avant la
 * fenêtre ne dépend pas des choix : il n'est pas rejoué. Reprise n° 2 du contrôle adverse (M3) : le rétablissement ne
 * porte le nom d'aucune autre fiche de la base (« PIERRESTERVINOU » rendu « Pierre Morlaix »).
 */
describe('corpus des pseudonymes — fenêtre de confirmation, envoi réel', () => {
  beforeAll(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseLocale()
    await remplirBase()
    oublierNomsConnus()
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  /** Fenêtre qui tranche chaque ligne « C'est un nom », ou seulement les lignes « suite » (« Mot ordinaire » pour les autres). */
  const fenetre = (ordinaireHorsSuite: boolean) =>
    vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }): [string, ChoixNom] => [ecrit, ordinaireHorsSuite && !nomSeulement ? 'ordinaire' : 'nom'])))

  it.each(formesParFiche)('%s : « C’est un nom » sur chaque ligne, ou sur la seule suite — refus, ou aucun fragment du nom ne part (I1), ni ne revient sous un autre nom', async (_nom, fiche, formes) => {
    const { appels, espion } = espionnerFetch()
    const echecs: string[] = []
    for (const [i, forme] of formes.filter(({ issue }) => issue === 'jamais en clair').entries()) {
      const canal = CANAUX[i % CANAUX.length]
      const origine = canal.phrase(forme.texte)
      let suiteMontree = false
      for (const horsSuite of [false, true]) {
        if (horsSuite && !suiteMontree) break
        const confirmer = fenetre(horsSuite)
        const avant = espion.mock.calls.length
        const envoi = await posterIA(canal.route, canal.corps([origine]), { confirmer }).catch((err: unknown) => {
          if (err instanceof ErreurPreparationLocale) return null
          throw err
        })
        suiteMontree = confirmer.mock.calls.some(([doutes]) => doutes.some(({ nomSeulement }) => nomSeulement))
        if (envoi === null) {
          if (espion.mock.calls.length !== avant) echecs.push(`refus après un appel réseau — ${canal.nom} — ${forme.libelle}`)
          continue
        }
        const partis = secretsDans(forme.secrets, appels.at(-1)?.corps)
        if (partis.length > 0) echecs.push(`${horsSuite ? 'suite seule' : 'tout'} « C’est un nom », ${canal.nom} — ${forme.libelle} : « ${origine} » → ${JSON.stringify(canal.lignes(appels.at(-1)?.corps ?? {}))}`)
        for (const autre of autresNoms(fiche.nom, origine, canal.lignes(appels.at(-1)?.corps ?? {}).map(envoi.retablir).join('\n'))) {
          echecs.push(`rétabli sous le nom d’une autre fiche (${autre}), ${canal.nom} — ${forme.libelle} : « ${origine} » → ${JSON.stringify(canal.lignes(appels.at(-1)?.corps ?? {}))}`)
        }
      }
    }
    expect(echecs).toEqual([])
    // Reprise n° 2 du contrôle adverse (m-6) : chaque forme refait jusqu'à deux envois réels avec la fenêtre. Mesuré seul
    // le 23/12/2026, machine chargée : 6,0 à 7,2 s pour « A.B.C. Plomberie », 14,8 s au plus (« Ondine Kervaliec ») ;
    // 35,3 s pour « A.B.C. Plomberie » quand une autre suite tournait en même temps, au-delà des 30 s par défaut. Garder
    // le premier passage d'un envoi d'un essai à l'autre (`essaisDe`) n'y change rien (7,2 s contre 7,2 s) : délai
    // relevé plutôt que travail réduit. Ce délai n'est pas une borne de durée : ce bloc n'en a pas (celle de l'essai
    // « durée » ne compte que le bloc d'avant).
  }, 120_000)

  // Reprise n° 2 du contrôle adverse (M3) : un mot collé lu par sa tête (« PIERRESTERVINOU » lu « Pierre ») désignait la
  // première fiche de ce prénom, et le rétablissement rendait le nom d’une autre personne. Reprise n° 3 (R1) : le nom
  // retenu est celui dont les mots sont exactement les morceaux du mot collé (« MARIETREMEUR » était lu « Yves-Marie
  // Trémeur », enregistrée avant « Marie Trémeur ») ; un refus dans un canal est un manquement (l'essai passait à vide).
  it.each([
    ['PIERRESTERVINOU', 'Pierre Stervinou', 'Pierre Stervinou'],
    ['pierrestervinou', 'Pierre Stervinou', 'Pierre Stervinou'],
    ['Facture_PIERRESTERVINOU.pdf', 'Pierre Stervinou', 'Facture_Pierre Stervinou.pdf'],
    ['JEANLOZACH', 'Jean Lozach Couvreur', 'Jean Lozach Couvreur'],
    ['ERWANCHARPENTIER', 'Erwan Charpentier', 'Erwan Charpentier'],
    ['ATELIERBRUMAIRESARL', 'Atelier Brumaire SARL', 'Atelier Brumaire SARL'],
    ['MARIETREMEUR', 'Marie Trémeur', 'Marie Trémeur'],
    ['marietremeur.pdf', 'Marie Trémeur', 'Marie Trémeur.pdf'],
    ['TREMEURMARIE', 'Marie Trémeur', 'Marie Trémeur'],
    ['YVESMARIETREMEUR', 'Yves-Marie Trémeur', 'Yves-Marie Trémeur'],
    ['MORLAIXPIERRE', 'Pierre Morlaix', 'Pierre Morlaix'],
  ])('reprise n° 2 du contrôle adverse (M3) : « %s » tranché « C’est un nom » — un seul pseudonyme, rétabli « %s » et sous aucun autre nom', async (ecrit, nom, rendu) => {
    const { appels } = espionnerFetch()
    const constats: string[] = []
    for (const canal of CANAUX) {
      const origine = canal.phrase(ecrit)
      const envoi = await posterIA(canal.route, canal.corps([origine]), { confirmer: fenetre(false) }).catch((err: unknown) => {
        if (err instanceof ErreurPreparationLocale) return null
        throw err
      })
      if (envoi === null) {
        constats.push(`${canal.nom} : refusé — « ${origine} »`)
        continue
      }
      const [envoyee] = canal.lignes(appels.at(-1)?.corps ?? {})
      const retabli = envoi.retablir(envoyee)
      if (pseudonymesDans(envoyee).length !== 1 || retabli !== canal.phrase(rendu)) constats.push(`${canal.nom} : « ${envoyee} » → « ${retabli} »`)
      for (const autre of autresNoms(nom, origine, retabli)) constats.push(`${canal.nom} : rétabli sous « ${autre} » — « ${envoyee} » → « ${retabli} »`)
    }
    expect(constats).toEqual([])
  })
})
