// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument, PDFName } from 'pdf-lib'
import { lirePdf, type Texte } from '../helpers/lecture-pdf'
import { NOM_FICHIER_CONSTAT_DDE, type OperationConstatDde } from '@/lib/vitfixsignal/constat-dde/pdf'
import { CHEMIN_MODELE_CONSTAT_DDE, oublierModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'
import type { ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { planSignalEau, remplirSignalEau } from '@/lib/vitfixsignal/signaleau/pdf'

// Référence : outil Signal'Eau (v2), app/v2/index.html — offData (réponses → rubriques du modèle), addrSinistre,
// partyAddr, et l'ordre et les conditions d'écriture de pdfConstatOfficiel. Les opérations attendues ci-dessous sont
// relevées à la main en appliquant ce code au jeu fictif VALEURS, puis écrites ici en clair.

const MODELE = readFileSync(join(process.cwd(), 'public/modeles/constat-amiable-degat-des-eaux.pdf'))
/** PNG 1 × 1 transparent (signature de test). */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/** Jeu fictif complet, parties A et B ; quelques réponses gardées hors de leur condition (elles ne s'écrivent pas). */
const VALEURS: ValeursSignalEau = {
  origin: 'voisin', me: 'A',
  s_adr: '12 rue Fictive', s_cp: '75000', s_ville: 'Paris', s_date: '2026-12-08', s_type: 'copro', s_moins10: 'non',
  syn_nom: 'Cabinet Exemple', syn_adr: '1 place Fictive, 75000 Paris', syn_tel: '01 00 00 00 00',
  a_nom: 'Camille Exemple', a_meme: true, a_adr: 'Adresse non retenue', a_bat: 'B', a_etage: '3', a_mail: 'camille@exemple.test',
  a_tel: '06 00 00 00 01', a_ass: 'Assureur Fictif', a_contrat: 'CT-0001', a_numsin: 'SIN-0001', a_ag_nom: 'Agence Fictive',
  a_ag_tel: '01 00 00 00 02', a_ag_adr: '3 avenue Fictive', a_habit: 'oui', a_resil: 'non', a_meuble: 'non', a_qual: 'locataire',
  a_pr_nom: 'Propriétaire Fictif', a_pr_adr: '4 rue Fictive', a_pr_tel: '06 00 00 00 03', a_occ: 'occupant', a_dom: 'oui',
  a_dom_nat: 'Plafond taché',
  b_nom: 'Voisin Fictif', b_meme: false, b_adr: '12 rue Fictive, 4e étage', b_bat: 'B', b_etage: '4', b_mail: 'voisin@exemple.test',
  b_tel: '06 00 00 00 04', b_ass: 'Mutuelle Fictive', b_contrat: 'CT-0002', b_numsin: '', b_habit: 'oui', b_resil: 'non',
  b_meuble: 'oui', b_qual: 'proprietaire', b_pr_nom: 'Propriétaire non retenu', b_occ: 'occupant', b_dom: 'non',
  b_dom_nat: 'Dommages non retenus',
  c_rech: 'oui', c_rech_par: 'Plombier Fictif', c_ident: 'oui', c_rep: 'non', c_orig: 'B', c_orig_prec: 'Précision non retenue',
  n_canal: true, n_canal_t: 'privative', n_canal_f: 'evacuation', n_canal_a: 'non_accessible', n_app: false, n_chen: false,
  n_infil: true, n_infil_t: ['toiture', 'joint'], n_gel: false, n_autre: true, n_autre_p: 'Joint de baignoire usé',
  t_oui: 'oui', t_pq: 'Pose récente', t_nom: 'Entreprise Fictive', t_adr: '5 rue Fictive',
  sig_lieu: 'Paris', sig_date: '2026-12-09',
}

const texte = (cle: string, zone: string, valeur: string, dx = 0): OperationConstatDde => ({ genre: 'texte', cle, zone, texte: valeur, dx })
const kase = (groupe: string, valeur: string, dx = 0): OperationConstatDde => ({ genre: 'case', groupe, valeur, dx })
const B_TEXTE = 270.5
const B_CASE = 270.6

/** Ce que la v2 écrit pour VALEURS, dans l'ordre de pdfConstatOfficiel. */
const ATTENDU: OperationConstatDde[] = [
  texte('s_adr', 'adresse', '12 rue Fictive, 75000 Paris'),
  texte('syn_nom', 'syndic', 'Cabinet Exemple, 1 place Fictive, 75000 Paris'),
  texte('syn_tel', 'syndictel', '01 00 00 00 00'),
  { genre: 'date-sinistre', jour: '08', mois: '12', annee: '2026' },
  kase('type', 'copro'),
  kase('neuf', 'non'),
  // Partie A : « même adresse que le sinistre » coché, l'adresse du sinistre est reprise.
  texte('a_nom', 'nom', 'Camille Exemple'),
  texte('s_adr', 'adr', '12 rue Fictive, 75000 Paris'),
  texte('a_bat', 'bat', 'B'),
  texte('a_etage', 'etage', '3'),
  texte('a_mail', 'mail', 'camille@exemple.test'),
  texte('a_tel', 'tel', '06 00 00 00 01'),
  texte('a_ass', 'assureur', 'Assureur Fictif'),
  texte('a_contrat', 'contrat', 'CT-0001'),
  texte('a_numsin', 'sinistre', 'SIN-0001'),
  texte('a_ag_nom', 'agent', 'Agence Fictive'),
  texte('a_ag_tel', 'agenttel', '01 00 00 00 02'),
  texte('a_ag_adr', 'agentadr', '3 avenue Fictive'),
  kase('hab', 'oui'),
  kase('resil', 'non'),
  kase('meuble', 'non'),
  kase('qual', 'loc'),
  kase('dom', 'oui'),
  texte('a_pr_nom', 'proprio', 'Propriétaire Fictif, 4 rue Fictive, 06 00 00 00 03'),
  texte('a_dom_nat', 'domdesc', 'Plafond taché'),
  // Partie B : décalée vers la droite.
  texte('b_nom', 'nom', 'Voisin Fictif', B_TEXTE),
  texte('b_adr', 'adr', '12 rue Fictive, 4e étage', B_TEXTE),
  texte('b_bat', 'bat', 'B', B_TEXTE),
  texte('b_etage', 'etage', '4', B_TEXTE),
  texte('b_mail', 'mail', 'voisin@exemple.test', B_TEXTE),
  texte('b_tel', 'tel', '06 00 00 00 04', B_TEXTE),
  texte('b_ass', 'assureur', 'Mutuelle Fictive', B_TEXTE),
  texte('b_contrat', 'contrat', 'CT-0002', B_TEXTE),
  kase('hab', 'oui', B_CASE),
  kase('resil', 'non', B_CASE),
  kase('meuble', 'oui', B_CASE),
  kase('qual', 'prop', B_CASE),
  kase('dom', 'non', B_CASE),
  kase('occ', 'occ', B_CASE),
  // Cause, nature, tiers, lieu et date.
  kase('rech', 'oui'),
  texte('c_rech_par', 'rechqui', 'Plombier Fictif'),
  kase('ident', 'oui'),
  kase('repar', 'non'),
  kase('orig', 'B'),
  kase('nat', 'canal'),
  kase('nat', 'infil'),
  kase('nat', 'autre'),
  kase('canal1', 'privative'),
  kase('canal2', 'evac'),
  kase('canal3', 'nonacc'),
  kase('infil', 'toiture'),
  kase('infil', 'joint'),
  texte('n_autre_p', 'autretxt', 'Joint de baignoire usé'),
  kase('entr', 'oui'),
  texte('t_pq', 'entrpq', 'Pose récente'),
  texte('t_nom', 'entrnom', 'Entreprise Fictive, 5 rue Fictive'),
  texte('sig_lieu', 'faita', 'Paris'),
  { genre: 'date-signature', texte: '09/12/2026' },
]

describe('constat Signal’Eau : plan du document (port de offData)', () => {
  it('jeu complet A et B : mêmes rubriques, mêmes cases, même ordre que la v2', () => {
    expect(planSignalEau(VALEURS)).toEqual(ATTENDU)
  })

  it('réponses ponctuelles : qualité de A et de B, type d’immeuble, date du sinistre', () => {
    expect(planSignalEau({ a_qual: 'locataire' })).toEqual([kase('qual', 'loc', 0)])
    expect(planSignalEau({ b_qual: 'proprietaire' })).toEqual([kase('qual', 'prop', B_CASE)])
    expect(planSignalEau({ b_qual: 'syndic' })).toEqual([kase('qual', 'syndic', B_CASE)])
    expect(planSignalEau({ s_type: 'copro' })).toEqual([kase('type', 'copro')])
    expect(planSignalEau({ s_date: '2026-12-08' })).toEqual([{ genre: 'date-sinistre', jour: '08', mois: '12', annee: '2026' }])
  })

  it('dates hors du format aaaa-mm-jj : sinistre non écrit ; signatures écrites telles quelles (v2 fr)', () => {
    expect(planSignalEau({ s_date: '08/12/2026' })).toEqual([])
    expect(planSignalEau({ sig_date: '9 décembre' })).toEqual([{ genre: 'date-signature', texte: '9 décembre' }])
  })

  it('aucune réponse, ou réponses vides : aucune opération', () => {
    expect(planSignalEau({})).toEqual([])
    const vides: Record<string, string | boolean | readonly string[]> = {}
    for (const [cle, valeur] of Object.entries(VALEURS)) vides[cle] = typeof valeur === 'boolean' ? false : Array.isArray(valeur) ? [] : ''
    expect(planSignalEau(vides)).toEqual([])
    expect(planSignalEau({ a_nom: '   ', syn_nom: ' ', syn_adr: '', a_meme: true })).toEqual([])
  })

  it('une réponse dont la condition de la v2 n’est pas remplie ne s’écrit pas', () => {
    const plan = planSignalEau({
      ...VALEURS,
      a_qual: 'proprietaire', a_occ: 'non_occupant', a_dom: 'non', b_qual: 'locataire', b_pr_nom: 'Propriétaire Fictif B', b_dom: 'oui',
      c_rech: 'non', c_ident: 'non', c_rep: 'oui', c_orig: 'A', n_canal: false, n_infil: false, n_autre: false, t_oui: 'non',
    })
    const zones = plan.flatMap((o) => (o.genre === 'texte' ? [`${o.zone}@${o.dx}`] : []))
    const groupes = plan.flatMap((o) => (o.genre === 'case' ? [`${o.groupe}@${o.dx}`] : []))
    for (const zone of ['proprio@0', 'domdesc@0', 'rechqui@0', 'origprec@0', 'autretxt@0', 'entrpq@0', 'entrnom@0']) expect(zones).not.toContain(zone)
    for (const groupe of ['repar@0', 'canal1@0', 'canal2@0', 'canal3@0', 'infil@0', `occ@${B_CASE}`]) expect(groupes).not.toContain(groupe)
    // Les mêmes réponses, condition remplie, s'écrivent.
    expect(plan).toContainEqual(kase('occ', 'nonocc', 0))
    expect(plan).toContainEqual(texte('b_pr_nom', 'proprio', 'Propriétaire Fictif B', B_TEXTE))
    expect(plan).toContainEqual(texte('b_dom_nat', 'domdesc', 'Dommages non retenus', B_TEXTE))
    expect(planSignalEau({ c_orig: 'ailleurs', c_orig_prec: 'Colonne de l’immeuble voisin' }))
      .toEqual([kase('orig', 'ailleurs'), texte('c_orig_prec', 'origprec', 'Colonne de l’immeuble voisin')])
  })

  it('valeurs inconnues du modèle : aucune case inventée', () => {
    expect(planSignalEau({
      s_type: 'chateau', a_qual: 'gerant', b_occ: 'occupant', n_canal: true, n_canal_f: 'pluviale', n_canal_a: 'constructor',
      n_infil: true, n_infil_t: ['toiture', 'cave', 'toString'], c_orig: '__proto__',
    })).toEqual([kase('nat', 'canal'), kase('nat', 'infil'), kase('infil', 'toiture')])
  })

  it('clés étrangères au constat (jeton, preuve, origine) : jamais écrites', () => {
    expect(planSignalEau({ jeton: 'jeton-fictif-0123456789abcdef', preuve: 'preuve-fictive', origin: 'communes', me: 'B' })).toEqual([])
  })
})

describe('constat Signal’Eau : adresse du sinistre (addrSinistre)', () => {
  const adresse = (v: ValeursSignalEau) => planSignalEau(v).find((o) => o.genre === 'texte' && o.zone === 'adresse')

  it('numéro et rue, puis code postal et ville', () => {
    expect(adresse({ s_adr: '12 rue Fictive', s_cp: '75000', s_ville: 'Paris' })).toEqual(texte('s_adr', 'adresse', '12 rue Fictive, 75000 Paris'))
    expect(adresse({ s_adr: '12 rue Fictive', s_ville: 'Paris' })).toEqual(texte('s_adr', 'adresse', '12 rue Fictive, Paris'))
    expect(adresse({ s_cp: '75000', s_ville: 'Paris' })).toEqual(texte('s_cp', 'adresse', '75000 Paris'))
  })

  it('adresse entière dans s_adr (pré-remplissage), code postal et ville vides : ni virgule ni espace en trop', () => {
    const entiere = '12 rue Fictive, 75000 Paris'
    expect(adresse({ s_adr: entiere })).toEqual(texte('s_adr', 'adresse', entiere))
    expect(adresse({ s_adr: entiere, s_cp: '', s_ville: '' })).toEqual(texte('s_adr', 'adresse', entiere))
    expect(adresse({ s_adr: ` ${entiere}  `, s_cp: '  ', s_ville: ' ' })).toEqual(texte('s_adr', 'adresse', entiere))
  })

  it('adresse entière dans s_adr ET code postal et ville remplis : ils ne sont pas répétés (casse et espaces ignorés)', () => {
    const entiere = '12 rue Fictive, 75000 Paris'
    expect(adresse({ s_adr: entiere, s_cp: '75000', s_ville: 'Paris' })).toEqual(texte('s_adr', 'adresse', entiere))
    expect(adresse({ s_adr: entiere, s_cp: ' 75000 ', s_ville: 'PARIS' })).toEqual(texte('s_adr', 'adresse', entiere))
    expect(adresse({ s_adr: entiere, s_cp: '75000' })).toEqual(texte('s_adr', 'adresse', entiere))
    const plan = planSignalEau({ s_adr: entiere, s_cp: '75000', s_ville: 'Paris', a_meme: true })
    expect(plan).toContainEqual(texte('s_adr', 'adr', entiere))
  })

  it('code postal absent de s_adr : code postal et ville ajoutés, même si la ville paraît dans le nom de la rue', () => {
    expect(adresse({ s_adr: '12 rue de Paris', s_cp: '75001', s_ville: 'Paris' })).toEqual(texte('s_adr', 'adresse', '12 rue de Paris, 75001 Paris'))
    expect(adresse({ s_adr: '12 rue Fictive, 75000 Paris', s_cp: '69000', s_ville: 'Lyon' }))
      .toEqual(texte('s_adr', 'adresse', '12 rue Fictive, 75000 Paris, 69000 Lyon'))
  })

  it('code postal et ville comparés par mots entiers, jamais par morceau de mot', () => {
    // « Paris » n'est pas écrit dans « Parisienne », ni « 75000 » dans « 175000 » : rien n'est retiré.
    expect(adresse({ s_adr: '12 avenue Parisienne, BP 75000', s_cp: '75000', s_ville: 'Paris' }))
      .toEqual(texte('s_adr', 'adresse', '12 avenue Parisienne, BP 75000, 75000 Paris'))
    expect(adresse({ s_adr: '3 rue Fictive 175000', s_cp: '75000' })).toEqual(texte('s_adr', 'adresse', '3 rue Fictive 175000, 75000'))
    // Ville en plusieurs mots, après une virgule : écrite en entier, elle n'est pas répétée.
    const entiere = '5 rue Fictive, 93200 Saint-Denis'
    expect(adresse({ s_adr: entiere, s_cp: '93200', s_ville: 'saint-denis' })).toEqual(texte('s_adr', 'adresse', entiere))
    expect(adresse({ s_adr: '5 rue Fictive 13100 Aix en Provence', s_cp: '13100', s_ville: 'Aix-en-Provence' }))
      .toEqual(texte('s_adr', 'adresse', '5 rue Fictive 13100 Aix en Provence, 13100 Aix-en-Provence'))
  })

  it('« même adresse que le sinistre » : l’adresse d’une partie est celle du sinistre ; sinon la sienne', () => {
    const v: ValeursSignalEau = { s_adr: '12 rue Fictive, 75000 Paris', a_meme: true, a_adr: 'non retenue', b_adr: '7 rue Fictive' }
    const plan = planSignalEau(v)
    expect(plan).toContainEqual(texte('s_adr', 'adr', '12 rue Fictive, 75000 Paris'))
    expect(plan).toContainEqual(texte('b_adr', 'adr', '7 rue Fictive', B_TEXTE))
  })
})

const trouver = (page: Texte[], valeur: string): Texte | undefined => page.find((m) => m.str.includes(valeur))

describe('constat Signal’Eau : document produit', () => {
  beforeEach(() => {
    oublierModeleConstatDde()
    vi.stubGlobal('fetch', vi.fn((url: unknown) => (url === CHEMIN_MODELE_CONSTAT_DDE
      ? Promise.resolve(new Response(new Uint8Array(MODELE)))
      : Promise.reject(new Error('appel inattendu')))))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    oublierModeleConstatDde()
  })

  it('le modèle rempli garde ses trois exemplaires ; A à gauche, B décalée, aux positions du modèle', async () => {
    const { octets, coupes } = await remplirSignalEau(VALEURS, { A: PNG })
    expect(coupes).toEqual([])
    const pages = await lirePdf(octets)
    expect(pages).toHaveLength(3)
    for (const page of pages) {
      const nomA = trouver(page, 'Camille Exemple')
      const nomB = trouver(page, 'Voisin Fictif')
      expect(nomA?.x).toBeCloseTo(108, 0)
      expect(nomB?.x).toBeCloseTo(378.5, 0)
      expect(nomA?.y).toBeCloseTo(nomB?.y ?? 0, 1)
      expect(trouver(page, 'Cabinet Exemple, 1 place Fictive, 75000 Paris')).toBeDefined()
      expect(trouver(page, 'Propriétaire Fictif, 4 rue Fictive')).toBeDefined()
      expect(trouver(page, '09/12/2026')).toBeDefined()
      expect(trouver(page, 'non retenu')).toBeUndefined()
    }
  }, 60_000)

  it('nom du fichier et métadonnées neutres : ni jeton, ni preuve, ni cabinet, ni nom', async () => {
    const jeton = 'jeton-fictif-0123456789abcdef'
    const { octets } = await remplirSignalEau({ ...VALEURS, jeton, preuve: jeton })
    const doc = await PDFDocument.load(octets, { updateMetadata: false })
    expect(NOM_FICHIER_CONSTAT_DDE).toBe('constat-amiable-degat-des-eaux.pdf')
    expect(doc.getTitle()).toBe('Constat amiable dégât des eaux')
    expect(doc.getAuthor() ?? '').toBe('')
    expect(doc.getSubject() ?? '').toBe('')
    expect(doc.getKeywords() ?? '').toBe('')
    expect(doc.getCreator()).toBe('Vitfix Signal')
    expect(doc.getProducer()).toBe('Vitfix Signal')
    expect(doc.catalog.get(PDFName.of('Metadata'))).toBeUndefined()
    const [page] = await lirePdf(octets)
    expect(trouver(page, jeton)).toBeUndefined()
  }, 60_000)

  it('réponse trop longue pour sa case : rendue sous la clé de sa question Signal’Eau', async () => {
    const { coupes } = await remplirSignalEau({
      a_nom: 'Camille Exemple', a_ass: 'Compagnie Fictive d’Assurances Mutuelles du Grand Ouest et du Centre',
      b_contrat: 'CONTRAT-0000-1111-2222-3333-4444-5555',
    })
    expect(coupes).toEqual(['a_ass', 'b_contrat'])
  }, 60_000)

  it('modèle indisponible : un code, jamais une donnée', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('absent', { status: 404 }))))
    await expect(remplirSignalEau(VALEURS)).rejects.toThrow(/^modele_indisponible$/)
  })
})
