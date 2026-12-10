import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ORIGINES_SIGNALEAU, champVisibleSignalEau, choisirOrigineSignalEau, cpVilleDejaEcritsSignalEau, etapesDeclareesSignalEau, etapesPartieInvitee,
  etapesSignalEau,
  partieAutre, partieResident, questionSignalEau, reponseVideSignalEau, reponsesVisiblesSignalEau, valeursInitialesSignalEau,
  type ChampSignalEau, type EtapeSignalEau, type ValeursSignalEau,
} from '@/lib/vitfixsignal/signaleau/modele'

// Référence : outil Signal'Eau (v2), app/v2/index.html — buildConstatSteps, partySteps, ORIG et startConstat. Les clés,
// les libellés et les conditions d'affichage sont relevés à la main dans ce fichier et écrits ici en clair.

const champs = (etapes: readonly EtapeSignalEau[]): ChampSignalEau[] => etapes.flatMap((e) => e.champs)
const champ = (etapes: readonly EtapeSignalEau[], id: string): ChampSignalEau => {
  const trouve = champs(etapes).find((c) => c.id === id)
  if (!trouve) throw new Error(`champ absent : ${id}`)
  return trouve
}
const etape = (etapes: readonly EtapeSignalEau[], cle: string): EtapeSignalEau => {
  const trouvee = etapes.find((e) => e.cle === cle)
  if (!trouvee) throw new Error(`étape absente : ${cle}`)
  return trouvee
}

/** Clés de champs de la v2, dans l'ordre de ses étapes (photos et récapitulatif n'en ont pas). */
const CLES_V2 = [
  's_adr', 's_cp', 's_ville', 's_date', 's_type', 's_moins10',
  'syn_nom', 'syn_adr', 'syn_tel',
  'a_nom', 'a_meme', 'a_adr', 'a_bat', 'a_etage', 'a_mail', 'a_tel',
  'a_ass', 'a_contrat', 'a_numsin', 'a_ag_nom', 'a_ag_tel', 'a_ag_adr',
  'a_habit', 'a_resil', 'a_meuble', 'a_qual', 'a_pr_nom', 'a_pr_adr', 'a_pr_tel', 'a_occ', 'a_dom', 'a_dom_nat',
  'b_nom', 'b_meme', 'b_adr', 'b_bat', 'b_etage', 'b_mail', 'b_tel',
  'b_ass', 'b_contrat', 'b_numsin', 'b_ag_nom', 'b_ag_tel', 'b_ag_adr',
  'b_habit', 'b_resil', 'b_meuble', 'b_qual', 'b_pr_nom', 'b_pr_adr', 'b_pr_tel', 'b_occ', 'b_dom', 'b_dom_nat',
  'c_rech', 'c_rech_par', 'c_ident', 'c_rep', 'c_orig', 'c_orig_prec',
  'n_canal', 'n_canal_t', 'n_canal_f', 'n_canal_a', 'n_app', 'n_chen', 'n_infil', 'n_infil_t', 'n_gel', 'n_autre', 'n_autre_p',
  't_oui', 't_pq', 't_nom', 't_adr',
  'sig_lieu', 'sig_date',
]

/** Type et libellé de chaque champ de la v2 (parcours du résident, partie A ; la partie B a les mêmes). */
const LIBELLES_V2: ReadonlyArray<readonly [string, ChampSignalEau['type'], string]> = [
  ['s_adr', 'text', 'Adresse (numéro et rue)'], ['s_cp', 'text', 'Code postal'], ['s_ville', 'text', 'Ville'],
  ['s_date', 'date', 'Date du sinistre'], ['s_type', 'radio', 'Type d’immeuble'], ['s_moins10', 'radio', 'Immeuble de moins de 10 ans ?'],
  ['syn_nom', 'text', 'Nom'], ['syn_adr', 'textarea', 'Adresse'], ['syn_tel', 'tel', 'Téléphone'],
  ['a_nom', 'text', 'Nom et prénom'], ['a_meme', 'check', 'Même adresse que le sinistre'], ['a_adr', 'textarea', 'Adresse'],
  ['a_bat', 'text', 'Bâtiment'], ['a_etage', 'text', 'Étage'], ['a_mail', 'email', 'Adresse e-mail'], ['a_tel', 'tel', 'Téléphone'],
  ['a_ass', 'text', 'Assureur'], ['a_contrat', 'text', 'N° de contrat'], ['a_numsin', 'text', 'N° de sinistre (s’il existe)'],
  ['a_ag_nom', 'text', 'Agent ou courtier : nom'], ['a_ag_tel', 'tel', 'Agent ou courtier : téléphone'],
  ['a_ag_adr', 'textarea', 'Agent ou courtier : adresse'],
  ['a_habit', 'radio', 'Le local est-il un local d’habitation ?'], ['a_resil', 'radio', 'Une résiliation du bail a-t-elle été demandée ?'],
  ['a_meuble', 'radio', 'Location meublée ou saisonnière ?'], ['a_qual', 'radio', 'Vous êtes'],
  ['a_pr_nom', 'text', 'Propriétaire : nom'], ['a_pr_adr', 'textarea', 'Propriétaire : adresse'], ['a_pr_tel', 'tel', 'Propriétaire : téléphone'],
  ['a_occ', 'radio', 'Le propriétaire est'], ['a_dom', 'radio', 'Dommages subis ?'], ['a_dom_nat', 'textarea', 'Nature des dommages'],
  ['c_rech', 'radio', 'Une recherche de fuite a-t-elle été faite ?'], ['c_rech_par', 'text', 'Par qui ?'],
  ['c_ident', 'radio', 'La cause est-elle identifiée ?'], ['c_rep', 'radio', 'La fuite est-elle réparée ?'],
  ['c_orig', 'radio', 'Origine de la fuite'], ['c_orig_prec', 'text', 'Préciser'],
  ['n_canal', 'check', 'Canalisation'], ['n_canal_t', 'radio', 'Canalisation'], ['n_canal_f', 'radio', 'Usage'], ['n_canal_a', 'radio', 'Accès'],
  ['n_app', 'check', 'Appareil à effet d’eau'], ['n_chen', 'check', 'Chéneaux ou gouttières'], ['n_infil', 'check', 'Infiltrations'],
  ['n_infil_t', 'checks', 'Infiltrations par'], ['n_gel', 'check', 'Gel'], ['n_autre', 'check', 'Autre cause'], ['n_autre_p', 'text', 'Préciser'],
  ['t_oui', 'radio', 'Un entrepreneur, un installateur ou un vendeur vous paraît-il être à l’origine du sinistre ?'], ['t_pq', 'textarea', 'Pourquoi ?'],
  ['t_nom', 'text', 'Nom'], ['t_adr', 'textarea', 'Adresse'],
  ['sig_lieu', 'text', 'Fait à'], ['sig_date', 'date', 'Le'],
]

const VOISIN: ValeursSignalEau = { origin: 'voisin', me: 'A' }
const CHEZ_MOI: ValeursSignalEau = { origin: 'chezmoi', me: 'B' }

/** Titres, libellés et options sont des données simples, prêtes à afficher : jamais une fonction. */
function attendreTextesResolus(etapes: readonly EtapeSignalEau[]): void {
  for (const e of etapes) {
    expect(typeof e.titre, e.cle).toBe('string')
    for (const c of e.champs) {
      expect(typeof c.libelle, c.id).toBe('string')
      if (c.options !== undefined) {
        expect(Array.isArray(c.options), c.id).toBe(true)
        for (const [valeur, libelle] of c.options) expect([typeof valeur, typeof libelle], c.id).toEqual(['string', 'string'])
      }
    }
  }
}

describe('Signal’Eau : étapes du constat (parcours du résident)', () => {
  it('les clés de champs sont exactement celles de la v2, dans son ordre, sans doublon', () => {
    const cles = champs(etapesSignalEau(VOISIN)).map((c) => c.id)
    expect(cles).toEqual(CLES_V2)
    expect(new Set(cles).size).toBe(cles.length)
  })

  it('titres, libellés et options rendus déjà résolus avec les réponses, en texte simple', () => {
    for (const v of [VOISIN, CHEZ_MOI, { origin: 'communes' }, { origin: 'inconnu' }, {}]) attendreTextesResolus(etapesSignalEau(v))
  })

  it('les étapes de la v2, sans celle des photos', () => {
    const etapes = etapesSignalEau(VOISIN)
    expect(etapes.map((e) => e.cle)).toEqual([
      'sinistre', 'syndic', 'a_identite', 'a_assurance', 'a_situation', 'b_identite', 'b_assurance', 'b_situation',
      'cause', 'nature', 'tiers', 'sign', 'recap',
    ])
    expect(etapes.map((e) => e.titre)).toEqual([
      'Le sinistre', 'Syndic ou gérant',
      'Partie A : chez moi — identité', 'Partie A : chez moi — assurance', 'Partie A : chez moi — situation',
      'Partie B : chez le voisin — identité', 'Partie B : chez le voisin — assurance', 'Partie B : chez le voisin — situation',
      'Cause du sinistre', 'Nature de la fuite', 'Tiers à l’origine du sinistre', 'Signatures', 'Récapitulatif et document',
    ])
    expect(etapes.map((e) => e.partie ?? null)).toEqual([null, null, 'A', 'A', 'A', 'B', 'B', 'B', null, null, null, null, null])
    expect(etape(etapes, 'nature').sousTitre).toBe('Plusieurs réponses possibles.')
    expect(etape(etapes, 'recap').champs).toHaveLength(0)
    expect(JSON.stringify(etapes).toLowerCase()).not.toContain('photo')
  })

  it('types et libellés repris de la v2', () => {
    const etapes = etapesSignalEau(VOISIN)
    for (const [id, type, libelle] of LIBELLES_V2) {
      const c = champ(etapes, id)
      expect([c.type, c.libelle], id).toEqual([type, libelle])
      if (id.startsWith('a_')) {
        const b = champ(etapes, `b_${id.slice(2)}`)
        expect(b.type, b.id).toBe(type)
        if (id !== 'a_qual') expect(b.libelle, b.id).toBe(libelle)
      }
    }
    expect(LIBELLES_V2.filter(([id]) => !id.startsWith('a_')).length + 2 * LIBELLES_V2.filter(([id]) => id.startsWith('a_')).length)
      .toBe(CLES_V2.length)
  })

  it('présentation : demi-largeur, colonne, clavier, remplissage automatique, exemple', () => {
    const etapes = etapesSignalEau(VOISIN)
    const demi = champs(etapes).filter((c) => c.demi).map((c) => c.id)
    expect(demi).toEqual(['s_cp', 's_ville', 'a_bat', 'a_etage', 'b_bat', 'b_etage', 'sig_lieu', 'sig_date'])
    expect(champs(etapes).filter((c) => c.colonne).map((c) => c.id)).toEqual(['s_type', 'c_orig'])
    expect(champs(etapes).filter((c) => c.clavier).map((c) => [c.id, c.clavier])).toEqual([['s_cp', 'numeric']])
    expect(champs(etapes).filter((c) => c.autocomplete).map((c) => [c.id, c.autocomplete])).toEqual([['a_nom', 'name'], ['b_nom', 'name']])
    expect(champs(etapes).filter((c) => c.exemple).map((c) => [c.id, c.exemple])).toEqual([
      ['a_dom_nat', 'Exemple : plafond de la salle de bains taché, peinture qui cloque, parquet gonflé'],
      ['b_dom_nat', 'Exemple : plafond de la salle de bains taché, peinture qui cloque, parquet gonflé'],
    ])
    expect(champs(etapes).filter((c) => c.aide)).toHaveLength(0)
  })

  it('options des questions à choix', () => {
    const etapes = etapesSignalEau(VOISIN)
    const options = (id: string) => champ(etapes, id).options ?? []
    const ouiNon = [['oui', 'Oui'], ['non', 'Non']]
    for (const id of ['s_moins10', 'a_habit', 'a_resil', 'a_meuble', 'a_dom', 'b_dom', 'c_rech', 'c_ident', 'c_rep', 't_oui']) {
      expect(options(id), id).toEqual(ouiNon)
    }
    expect(options('s_type')).toEqual([['maison', 'Maison particulière'], ['copro', 'Immeuble en copropriété'], ['locatif', 'Immeuble locatif']])
    expect(options('b_qual')).toEqual([['locataire', 'Locataire'], ['proprietaire', 'Propriétaire'], ['syndic', 'Syndic ou gérant']])
    expect(options('a_occ')).toEqual([['occupant', 'Occupant'], ['non_occupant', 'Non occupant']])
    expect(options('n_canal_t')).toEqual([['commune', 'Commune'], ['privative', 'Privative']])
    expect(options('n_canal_f')).toEqual([['alimentation', 'Alimentation'], ['evacuation', 'Évacuation']])
    expect(options('n_canal_a')).toEqual([['accessible', 'Accessible'], ['non_accessible', 'Non accessible']])
    expect(options('n_infil_t')).toEqual([['toiture', 'Toiture'], ['terrasse', 'Terrasse'], ['facade', 'Façade'], ['fenetre', 'Fenêtre'], ['joint', 'Joint']])
    expect(champ(etapes, 's_adr').options).toBeUndefined()
  })

  it('origine de la fuite : le lieu de chaque partie suit l’origine choisie', () => {
    const options = (v: ValeursSignalEau) => champ(etapesSignalEau(v), 'c_orig').options
    expect(options(VOISIN)).toEqual([['A', 'Chez A (chez moi)'], ['B', 'Chez B (chez le voisin)'], ['ailleurs', 'Ailleurs']])
    expect(options(CHEZ_MOI)).toEqual([['A', 'Chez A (chez le voisin)'], ['B', 'Chez B (chez moi)'], ['ailleurs', 'Ailleurs']])
    expect(options({ origin: 'communes' })).toEqual([['A', 'Chez A (chez moi)'], ['B', 'Chez B (parties communes)'], ['ailleurs', 'Ailleurs']])
    expect(options({ origin: 'inconnu' })).toEqual([['A', 'Chez A'], ['B', 'Chez B'], ['ailleurs', 'Ailleurs']])
    expect(options({})).toEqual([['A', 'Chez A'], ['B', 'Chez B'], ['ailleurs', 'Ailleurs']])
  })

  it('titres des parties : lieu selon l’origine, rien sans origine connue', () => {
    const titre = (cle: string, v: ValeursSignalEau) => etape(etapesSignalEau(v), cle).titre
    expect(titre('a_identite', CHEZ_MOI)).toBe('Partie A : chez le voisin — identité')
    expect(titre('b_situation', CHEZ_MOI)).toBe('Partie B : chez moi — situation')
    expect(titre('b_identite', { origin: 'communes' })).toBe('Partie B : parties communes — identité')
    expect(titre('a_assurance', { origin: 'inconnu' })).toBe('Partie A — assurance')
    expect(titre('b_assurance', {})).toBe('Partie B — assurance')
    expect(titre('a_identite', { origin: 'constructor' })).toBe('Partie A — identité')
  })

  it('« Vous êtes » pour la partie du résident, « Qualité » pour l’autre', () => {
    const qualites = (v: ValeursSignalEau) => [champ(etapesSignalEau(v), 'a_qual').libelle, champ(etapesSignalEau(v), 'b_qual').libelle]
    expect(qualites({ me: 'A' })).toEqual(['Vous êtes', 'Qualité'])
    expect(qualites({ me: 'B' })).toEqual(['Qualité', 'Vous êtes'])
    expect(qualites(VOISIN)).toEqual(['Vous êtes', 'Qualité'])
    expect(qualites(CHEZ_MOI)).toEqual(['Qualité', 'Vous êtes'])
    expect(qualites({})).toEqual(['Vous êtes', 'Qualité'])
  })
})

describe('Signal’Eau : conditions d’affichage', () => {
  const etapes = etapesSignalEau(VOISIN)
  const visible = (id: string, v: ValeursSignalEau) => champVisibleSignalEau(champ(etapes, id), v)

  it('b_pr_nom (et le reste du propriétaire) seulement si B est locataire', () => {
    for (const id of ['b_pr_nom', 'b_pr_adr', 'b_pr_tel']) {
      expect(visible(id, { b_qual: 'locataire' }), id).toBe(true)
      expect(visible(id, { b_qual: 'proprietaire' }), id).toBe(false)
      expect(visible(id, { b_qual: 'syndic' }), id).toBe(false)
      expect(visible(id, { a_qual: 'locataire' }), id).toBe(false)
      expect(visible(id, {}), id).toBe(false)
    }
  })

  it('les autres conditions de la v2', () => {
    const cas: ReadonlyArray<readonly [string, ValeursSignalEau, ValeursSignalEau]> = [
      ['a_adr', { a_meme: false }, { a_meme: true }], ['b_adr', {}, { b_meme: true }],
      ['a_pr_nom', { a_qual: 'locataire' }, { a_qual: 'syndic' }],
      ['a_occ', { a_qual: 'proprietaire' }, { a_qual: 'locataire' }], ['b_occ', { b_qual: 'proprietaire' }, {}],
      ['a_dom_nat', { a_dom: 'oui' }, { a_dom: 'non' }], ['b_dom_nat', { b_dom: 'oui' }, { a_dom: 'oui' }],
      ['c_rech_par', { c_rech: 'oui' }, { c_rech: 'non' }], ['c_rep', { c_ident: 'oui' }, { c_ident: 'non' }],
      ['c_orig_prec', { c_orig: 'ailleurs' }, { c_orig: 'A' }],
      ['n_canal_t', { n_canal: true }, { n_canal: false }], ['n_canal_f', { n_canal: true }, {}], ['n_canal_a', { n_canal: true }, {}],
      ['n_infil_t', { n_infil: true }, { n_infil: false }], ['n_autre_p', { n_autre: true }, {}],
      ['t_pq', { t_oui: 'oui' }, { t_oui: 'non' }], ['t_nom', { t_oui: 'oui' }, {}], ['t_adr', { t_oui: 'oui' }, {}],
    ]
    for (const [id, oui, non] of cas) {
      expect(visible(id, oui), `${id} visible`).toBe(true)
      expect(visible(id, non), `${id} caché`).toBe(false)
    }
    const conditionnels = champs(etapes).filter((c) => c.visible).map((c) => c.id)
    expect([...conditionnels].sort((x, y) => x.localeCompare(y))).toEqual(
      ['a_adr', 'a_pr_nom', 'a_pr_adr', 'a_pr_tel', 'a_occ', 'a_dom_nat', 'b_adr', 'b_pr_nom', 'b_pr_adr', 'b_pr_tel', 'b_occ', 'b_dom_nat',
        'c_rech_par', 'c_rep', 'c_orig_prec', 'n_canal_t', 'n_canal_f', 'n_canal_a', 'n_infil_t', 'n_autre_p', 't_pq', 't_nom', 't_adr']
        .sort((x, y) => x.localeCompare(y)),
    )
  })
})

describe('Signal’Eau : partie remplie par la personne invitée', () => {
  it('etapesPartieInvitee(B) : les trois étapes de B puis la signature, rien que des champs b_', () => {
    const etapes = etapesPartieInvitee('B', VOISIN)
    attendreTextesResolus(etapes)
    expect(etapes.map((e) => e.cle)).toEqual(['b_identite', 'b_assurance', 'b_situation', 'recvsign'])
    const ids = champs(etapes).map((c) => c.id)
    expect(ids).toEqual(CLES_V2.filter((id) => id.startsWith('b_')))
    expect(ids.every((id) => id.startsWith('b_'))).toBe(true)
    // Tâche 16 : « chez le voisin » est le lieu vu de chez le résident ; la personne invitée lit sa partie par sa lettre.
    expect(etapes.map((e) => e.titre)).toEqual(['Partie B — identité', 'Partie B — assurance', 'Partie B — situation', 'Signature'])
    expect(etape(etapes, 'recvsign').champs).toHaveLength(0)
  })

  it('etapesPartieInvitee(A) : rien que des champs a_ ; « parties communes », vrai pour tous, reste dans les titres', () => {
    const etapes = etapesPartieInvitee('A', CHEZ_MOI)
    attendreTextesResolus(etapes)
    expect(champs(etapes).map((c) => c.id)).toEqual(CLES_V2.filter((id) => id.startsWith('a_')))
    expect(etapes.map((e) => e.titre)).toEqual(['Partie A — identité', 'Partie A — assurance', 'Partie A — situation', 'Signature'])
    for (const v of [VOISIN, CHEZ_MOI, { origin: 'communes', me: 'A' }, { origin: 'inconnu' }, {}]) {
      for (const partie of ['A', 'B'] as const) {
        expect(JSON.stringify(etapesPartieInvitee(partie, v).map((e) => e.titre))).not.toMatch(/chez moi|chez le voisin/)
      }
    }
    expect(etapesPartieInvitee('B', { origin: 'communes', me: 'A' }).map((e) => e.titre)).toEqual([
      'Partie B : parties communes — identité', 'Partie B : parties communes — assurance', 'Partie B : parties communes — situation', 'Signature',
    ])
  })

  it('la personne invitée lit « Vous êtes », quelle que soit la partie du résident', () => {
    for (const v of [VOISIN, CHEZ_MOI, {}]) {
      expect(champ(etapesPartieInvitee('B', v), 'b_qual').libelle).toBe('Vous êtes')
      expect(champ(etapesPartieInvitee('A', v), 'a_qual').libelle).toBe('Vous êtes')
    }
  })

  it('regard neutre (déclarations du résident montrées à la personne invitée, arbitrage 41) : mêmes étapes et champs, ni lieu vu de chez le résident ni « Vous êtes »', () => {
    for (const v of [VOISIN, CHEZ_MOI, {}]) {
      const neutres = etapesSignalEau(v, 'neutre')
      attendreTextesResolus(neutres)
      expect(neutres.map((e) => e.cle)).toEqual(etapesSignalEau(v).map((e) => e.cle))
      expect(champs(neutres).map((c) => c.id)).toEqual(CLES_V2)
      const textes = JSON.stringify(neutres.map((e) => [e.titre, e.champs.map((c) => [c.libelle, c.options ?? []])]))
      expect(textes).not.toMatch(/chez moi|chez le voisin|parties communes|Vous êtes/)
      expect(neutres.filter((e) => e.partie).map((e) => e.titre)).toEqual([
        'Partie A — identité', 'Partie A — assurance', 'Partie A — situation', 'Partie B — identité', 'Partie B — assurance', 'Partie B — situation',
      ])
      expect(champ(neutres, 'c_orig').options).toEqual([['A', 'Chez A'], ['B', 'Chez B'], ['ailleurs', 'Ailleurs']])
      expect([champ(neutres, 'a_qual').libelle, champ(neutres, 'b_qual').libelle]).toEqual(['Qualité', 'Qualité'])
    }
    // Tâche 16 : « parties communes » n'est pas un lieu vu de chez le résident ; il reste, « chez moi » non.
    const communes = etapesSignalEau({ origin: 'communes', me: 'A' }, 'neutre')
    attendreTextesResolus(communes)
    expect(communes.filter((e) => e.partie).map((e) => e.titre)).toEqual([
      'Partie A — identité', 'Partie A — assurance', 'Partie A — situation',
      'Partie B : parties communes — identité', 'Partie B : parties communes — assurance', 'Partie B : parties communes — situation',
    ])
    expect(champ(communes, 'c_orig').options).toEqual([['A', 'Chez A'], ['B', 'Chez B (parties communes)'], ['ailleurs', 'Ailleurs']])
    expect(JSON.stringify(communes.map((e) => [e.titre, e.champs.map((c) => [c.libelle, c.options ?? []])]))).not.toMatch(/chez moi|chez le voisin|Vous êtes/)
    // Correction du tour 1 : la personne invitée lit la question du tiers sous « Ce que … a indiqué » ; « vous » y serait faux.
    expect(champ(etapesSignalEau(VOISIN, 'neutre'), 't_oui').libelle).toBe('Un entrepreneur, un installateur ou un vendeur lui paraît-il être à l’origine du sinistre ?')
    // Le regard du résident, par défaut, ne change pas.
    expect(champ(etapesSignalEau(VOISIN), 'a_qual').libelle).toBe('Vous êtes')
    expect(champ(etapesSignalEau(VOISIN), 't_oui').libelle).toBe('Un entrepreneur, un installateur ou un vendeur vous paraît-il être à l’origine du sinistre ?')
  })
})

// Garde des textes étendue au modèle (tâche 16, points reportés des tâches 12 et 15) : les règles de fond des textes du
// constat (tests/lib/vitfixsignal-constat-dde-textes.test.ts) valent aussi pour les titres, libellés, aides, exemples et
// options des questions, quels que soient l'origine et le regard, et pour toute chaîne écrite dans modele.ts.
describe('Signal’Eau : textes du modèle', () => {
  const ORIGINES: ValeursSignalEau[] = [VOISIN, CHEZ_MOI, { origin: 'communes', me: 'A' }, { origin: 'inconnu' }, {}]
  const textesEtapes = (etapes: readonly EtapeSignalEau[]): string[] => etapes.flatMap((e) => [
    e.titre, e.sousTitre ?? '', ...e.champs.flatMap((c) => [c.libelle, c.aide ?? '', c.exemple ?? '', ...(c.options ?? []).map(([, libelle]) => libelle)]),
  ]).filter((t) => t !== '')
  const AFFICHES = Array.from(new Set([
    ...Object.values(ORIGINES_SIGNALEAU).flatMap((o) => [o.titre, o.A, o.B]),
    ...ORIGINES.flatMap((v) => [
      ...textesEtapes(etapesSignalEau(v)), ...textesEtapes(etapesSignalEau(v, 'neutre')),
      ...textesEtapes(etapesPartieInvitee('A', v)), ...textesEtapes(etapesPartieInvitee('B', v)),
    ]),
  ])).filter((t) => t !== '')
  // Chaînes écrites dans le fichier, commentaires retirés (les apostrophes des textes sont typographiques).
  const source = readFileSync(join(process.cwd(), 'lib/vitfixsignal/signaleau/modele.ts'), 'utf8')
  const sansCommentaires = source.split('*/').map((bloc) => bloc.split('/*')[0]).join('\n').split('\n').map((ligne) => ligne.split('//')[0]).join('\n')
  const ECRITES = Array.from(sansCommentaires.matchAll(/'([^'\n]*)'/g), (m) => m[1])

  it('la garde lit bien les textes : questions de toutes les étapes, chaînes du fichier', () => {
    expect(AFFICHES.length).toBeGreaterThan(80)
    expect(AFFICHES).toEqual(expect.arrayContaining(['Syndic ou gérant', 'Récapitulatif et document', 'Tiers à l’origine du sinistre', 'Vous êtes', 'Qualité', 'Chez B (parties communes)']))
    expect(ECRITES).toEqual(expect.arrayContaining(['Nom et prénom', 'Assureur', 'Signature']))
    // Tout texte affiché vient d'une chaîne du fichier (ou d'un gabarit résolu, lu par AFFICHES).
    expect(ECRITES.length).toBeGreaterThan(150)
  })

  it('ni devis, ni promesse d’envoi, ni partenaire, ni statistique, ni convention, ni seuil ; jamais « effacées automatiquement »', () => {
    for (const t of [...AFFICHES, ...ECRITES]) {
      expect(t).not.toMatch(/devis/i)
      expect(t).not.toMatch(/partenaire|artisan recommandé|statisti/i)
      expect(t).not.toMatch(/nous (envoyons|transmettons)|sera (envoyé|transmis)|rien n[’']est envoyé|n[’']envoie rien/i)
      expect(t).not.toMatch(/effacées? automatiquement|sans modification/)
      expect(t).not.toMatch(/irsi|convention|€|euros?\b/i)
      expect(t).not.toMatch(/sous 5 jours|dans les 5 jours/)
    }
  })

  it('le cabinet n’y est jamais nommé « syndic » : le mot ne reste que dans la rubrique « Syndic ou gérant »', () => {
    for (const t of AFFICHES) if (/syndic/i.test(t)) expect(t).toBe('Syndic ou gérant')
  })
})

describe('Signal’Eau : réponses de départ', () => {
  const PRE = { adresseImmeuble: ' 12 rue des Tilleuls ', cabinetNom: ' Cabinet Exemple ', cabinetAdresse: '1 place Fictive, 75000 Paris' }

  it('adresse de l’immeuble, immeuble en copropriété, nom et adresse du cabinet : rien d’autre', () => {
    expect(valeursInitialesSignalEau(PRE)).toEqual({
      s_adr: '12 rue des Tilleuls', s_type: 'copro', syn_nom: 'Cabinet Exemple', syn_adr: '1 place Fictive, 75000 Paris',
    })
  })

  it('adresse de l’immeuble vide : s_adr n’est pas posé', () => {
    const valeurs = valeursInitialesSignalEau({ ...PRE, adresseImmeuble: '  ' })
    expect('s_adr' in valeurs).toBe(false)
    expect(valeursInitialesSignalEau({ adresseImmeuble: '', cabinetNom: '', cabinetAdresse: '' })).toEqual({ s_type: 'copro' })
  })

  it('aucune clé hors des quatre permises', () => {
    const permises = ['s_adr', 's_type', 'syn_nom', 'syn_adr']
    for (const pre of [PRE, { adresseImmeuble: 'x', cabinetNom: '', cabinetAdresse: 'y' }]) {
      expect(Object.keys(valeursInitialesSignalEau(pre)).filter((cle) => !permises.includes(cle))).toEqual([])
    }
  })
})

describe('Signal’Eau : origine du dégât', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('les quatre origines de la v2, dans son ordre, avec la partie du résident', () => {
    expect(Object.keys(ORIGINES_SIGNALEAU)).toEqual(['voisin', 'communes', 'chezmoi', 'inconnu'])
    expect(Object.values(ORIGINES_SIGNALEAU).map((o) => [o.titre, o.A, o.B, o.resident])).toEqual([
      ['De chez un voisin', 'chez moi', 'chez le voisin', 'A'],
      ['Des parties communes', 'chez moi', 'parties communes', 'A'],
      ['De chez moi', 'chez le voisin', 'chez moi', 'B'],
      ['Je ne sais pas', '', '', 'A'],
    ])
  })

  it('partie du résident et autre partie', () => {
    expect([partieResident({}), partieAutre({})]).toEqual(['A', 'B'])
    expect([partieResident({ me: 'A' }), partieAutre({ me: 'A' })]).toEqual(['A', 'B'])
    expect([partieResident({ me: 'B' }), partieAutre({ me: 'B' })]).toEqual(['B', 'A'])
  })

  it('choisir l’origine pose origin, me, sig_date et ce que la v2 en déduit', () => {
    const depart = valeursInitialesSignalEau({ adresseImmeuble: '12 rue des Tilleuls', cabinetNom: 'Cabinet Exemple', cabinetAdresse: '' })
    const le = '2026-12-09'
    const sans = (v: ValeursSignalEau) => Object.fromEntries(Object.entries(v).filter(([cle]) => !(cle in depart)))
    expect(sans(choisirOrigineSignalEau(depart, 'voisin', le))).toEqual({ origin: 'voisin', me: 'A', sig_date: le, c_orig: 'B' })
    expect(sans(choisirOrigineSignalEau(depart, 'communes', le))).toEqual({ origin: 'communes', me: 'A', sig_date: le, b_qual: 'syndic', c_orig: 'B' })
    expect(sans(choisirOrigineSignalEau(depart, 'chezmoi', le))).toEqual({ origin: 'chezmoi', me: 'B', sig_date: le, c_orig: 'B' })
    expect(sans(choisirOrigineSignalEau(depart, 'inconnu', le))).toEqual({ origin: 'inconnu', me: 'A', sig_date: le, c_ident: 'non' })
    // La v2 pose aussi « immeuble en copropriété » pour les parties communes, même si la réponse de départ était autre.
    expect(choisirOrigineSignalEau({ s_type: 'maison' }, 'communes', le).s_type).toBe('copro')
    expect(choisirOrigineSignalEau({ s_type: 'maison' }, 'voisin', le).s_type).toBe('maison')
    // Les réponses de départ restent.
    expect(choisirOrigineSignalEau(depart, 'voisin', le)).toMatchObject(depart)
  })

  it('ne modifie pas les réponses reçues ; origine inconnue : réponses inchangées', () => {
    const depart: ValeursSignalEau = Object.freeze({ s_type: 'copro' })
    expect(() => choisirOrigineSignalEau(depart, 'communes', '2026-12-09')).not.toThrow()
    expect(depart).toEqual({ s_type: 'copro' })
    expect(choisirOrigineSignalEau(depart, 'constructor', '2026-12-09')).toEqual({ s_type: 'copro' })
    expect(choisirOrigineSignalEau(depart, '', '2026-12-09')).toEqual({ s_type: 'copro' })
  })

  it('sans date donnée : la date du jour, heure locale', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 9, 23, 45))
    expect(choisirOrigineSignalEau({}, 'voisin').sig_date).toBe('2026-12-09')
    vi.setSystemTime(new Date(2027, 0, 3, 0, 5))
    expect(choisirOrigineSignalEau({}, 'voisin').sig_date).toBe('2027-01-03')
  })
})

// Tâche 14, correction du tour 2 (arbitrage 43) : un seul périmètre pour le bloc des déclarations de la page de
// l'invité, le retrait de sa signature importée et l'empreinte du lien. Le modèle en donne les deux briques : les étapes
// déclarées, et les réponses affichées d'une liste d'étapes.
describe('Signal’Eau : déclarations montrées à la partie invitée (arbitrages 41 et 43)', () => {
  it('etapesDeclareesSignalEau : tout le constat en regard neutre, sans les étapes de la partie invitée, ni signatures (« Fait à », « Le »), ni récapitulatif', () => {
    expect(etapesDeclareesSignalEau('B', { origin: 'voisin', me: 'A' }).map((e) => e.cle)).toEqual(
      ['sinistre', 'syndic', 'a_identite', 'a_assurance', 'a_situation', 'cause', 'nature', 'tiers'],
    )
    expect(etapesDeclareesSignalEau('A', { origin: 'chezmoi', me: 'B' }).map((e) => e.cle)).toEqual(
      ['sinistre', 'syndic', 'b_identite', 'b_assurance', 'b_situation', 'cause', 'nature', 'tiers'],
    )
    const declarees = etapesDeclareesSignalEau('B', { origin: 'voisin', me: 'A' })
    expect(champ(declarees, 'a_qual').libelle).toBe('Qualité')
    expect(champs(declarees).map((c) => c.id)).not.toContain('sig_lieu')
    expect(champs(declarees).map((c) => c.id)).not.toContain('sig_date')
  })

  it('reponseVideSignalEau : texte vide, case décochée, aucun choix (règle de la saisie)', () => {
    for (const vide of ['', false, []]) expect(reponseVideSignalEau(vide), JSON.stringify(vide)).toBe(true)
    for (const pleine of [' ', 'non', true, ['toiture']]) expect(reponseVideSignalEau(pleine), JSON.stringify(pleine)).toBe(false)
  })

  it('reponsesVisiblesSignalEau : champs affichés seulement, réponses vides retirées comme à la saisie, dans l’ordre des étapes', () => {
    const v: ValeursSignalEau = {
      c_rech: 'non', c_rech_par: 'Réponse masquée', c_ident: 'oui', c_rep: '', n_canal: true, n_canal_t: 'commune',
      n_infil: false, n_infil_t: ['toiture'], n_autre_p: 'Réponse masquée', t_oui: 'non', sig_lieu: 'Lieu de signature',
    }
    const etapes = etapesSignalEau(v, 'neutre').filter((e) => e.cle === 'cause' || e.cle === 'nature' || e.cle === 'tiers')
    expect(reponsesVisiblesSignalEau(etapes, v)).toEqual([
      ['c_rech', 'non'], ['c_ident', 'oui'], ['n_canal', true], ['n_canal_t', 'commune'], ['t_oui', 'non'],
    ])
  })

  it('questionSignalEau : « titre de l’étape : question » d’une réponse, jamais son identifiant ; null si la question n’est pas dans ces étapes', () => {
    const etapes = etapesSignalEau({ origin: 'voisin', me: 'A' })
    expect(questionSignalEau(etapes, 's_adr')).toBe('Le sinistre : Adresse (numéro et rue)')
    expect(questionSignalEau(etapes, 'a_nom')).toBe(`${etape(etapes, 'a_identite').titre} : Nom et prénom`)
    expect(questionSignalEau(etapes, 'inconnue')).toBeNull()
    expect(questionSignalEau([], 's_adr')).toBeNull()
  })

  // Revue finale de la branche (D1) : contrôle unique, pour le PDF, le message au voisin, la page de l'invité et le devis.
  it('cpVilleDejaEcritsSignalEau : code postal (exigé) et ville déjà écrits dans « numéro et rue », par mots entiers, sans casse', () => {
    const entiere = '12 rue Fictive, 75000 Paris'
    expect(cpVilleDejaEcritsSignalEau(entiere, '75000', 'Paris')).toBe(true)
    expect(cpVilleDejaEcritsSignalEau(entiere, '75000', 'PARIS')).toBe(true)
    expect(cpVilleDejaEcritsSignalEau(entiere, '75000', '')).toBe(true)
    expect(cpVilleDejaEcritsSignalEau('3 rue Fictive, 13100 Aix-en-Provence', '13100', 'aix-en-provence')).toBe(true)
    // Le code postal est exigé : une ville seule peut être le nom de la rue.
    expect(cpVilleDejaEcritsSignalEau('12 rue de Paris', '', 'Paris')).toBe(false)
    expect(cpVilleDejaEcritsSignalEau('12 rue de Paris', '75001', 'Paris')).toBe(false)
    expect(cpVilleDejaEcritsSignalEau(entiere, '69000', 'Lyon')).toBe(false)
    expect(cpVilleDejaEcritsSignalEau(entiere, '75000', 'Lyon')).toBe(false)
    // Par mots entiers, jamais par morceau de mot.
    expect(cpVilleDejaEcritsSignalEau('12 avenue Parisienne, BP 175000', '75000', 'Paris')).toBe(false)
    expect(cpVilleDejaEcritsSignalEau('', '75000', 'Paris')).toBe(false)
  })
})
