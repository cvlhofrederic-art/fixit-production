// tests/lib/vitfixsignal-constat-dde-liens.test.ts
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 3) : règles des liens d'invitation de l'autre partie, module pur
// partagé par le navigateur et le serveur (lib/vitfixsignal/constat-dde/liens.ts) :
//   - instantané montré à l'invité : ce qu'il voit avant de signer (la projection), plus l'origine du dégât et la partie
//     du résident ; ni réponse de la partie invitée, ni réponse masquée, ni « Fait à », ni « Le », ni signature, ni
//     photo (conception § 5.2 ; audit de sécurité du lot 2, M3) ; aucune adresse web dans ses textes (B5) ;
//   - signature de l'invité : un vrai PNG (en-tête, IHDR, dimensions de la zone de signature, types de couleur : B4) ;
//   - rôle « syndic » seulement quand la fuite vient des parties communes ;
//   - schémas des corps (création, réponse de l'invité, suivi par le résident) ;
//   - taille mesurée comme la base (octet_length du texte du jsonb : espace après chaque « : » et chaque « , ») ;
//   - preuve de signalement encore valable (expiration lue, signature non vérifiée : écrans seulement).
// Données fictives.

import { describe, expect, it } from 'vitest'
import {
  DUREE_LIEN_CONSTAT_JOURS, FORMAT_JETON_LIEN_CONSTAT, LIENS_MAX_PAR_SIGNALEMENT, ROLES_LIEN_CONSTAT, TAILLE_MAX_INSTANTANE,
  REFUS_ADRESSE_WEB, SIGNATURE_HAUTEUR_MAX, SIGNATURE_LARGEUR_MAX, TAILLE_MAX_REPONSE, contenuSigneChange, creationLienSchema, empreintePourLien,
  instantanePourLien, preuveConstatEncoreValide, projectionPourLien, reponseLienSchema, roleLienAutorise, signaturePngAdmiseQr, suiviLienSchema,
  tailleJsonEnBaseQr, texteStockableQr, texteUneLigneQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import { signerPreuveConstatQr } from '@/lib/vitfixsignal/constat-dde/preuve'
import { choisirOrigineSignalEau, valeursInitialesSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'

const CLE = 'cle-de-test-pour-les-liens-du-constat-dde'
const SIGNALEMENT = '5f000000-0000-4000-8000-000000000001'
const COPRO = 'c0000000-0000-4000-8000-000000000001'
const ID = 'd0000000-0000-4000-8000-000000000001'
const HEX_64 = 'ab'.repeat(32)
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAfbLI3wAAAABJRU5ErkJggg=='
const octets = (texte: string): number => new TextEncoder().encode(texte).length

/** Réponses des deux parties, résident en partie A (fuite venue de chez le voisin). */
const A_ET_B: ValeursSignalEau = {
  s_adr: '12 rue Fictive', s_type: 'copro', origin: 'voisin', me: 'A', sig_lieu: 'Paris', sig_date: '2026-12-09', c_orig: 'B',
  a_nom: 'Résident Exemple', a_meme: true, a_tel: '0600000000', n_infil: true, n_infil_t: ['toiture', 'facade'],
  b_nom: 'Voisin Exemple', b_meme: false, b_adr: '3 rue Fictive', b_qual: 'locataire',
}

const corps = (sur: Record<string, unknown> = {}) => ({
  preuve: 'preuve-verifiee-par-le-serveur', role: 'voisin', partie: 'B', createurNom: 'Résident Exemple',
  instantane: instantanePourLien(A_ET_B, 'B'), ...sur,
})

describe('liens du constat : bornes', () => {
  it('valeurs fixées par le plan', () => {
    expect(ROLES_LIEN_CONSTAT).toEqual(['voisin', 'syndic'])
    expect(DUREE_LIEN_CONSTAT_JOURS).toBe(30)
    expect(TAILLE_MAX_INSTANTANE).toBe(20_000)
    expect(TAILLE_MAX_REPONSE).toBe(80_000)
    expect(LIENS_MAX_PAR_SIGNALEMENT).toBe(3)
    expect(FORMAT_JETON_LIEN_CONSTAT.test(HEX_64)).toBe(true)
    for (const faux of [HEX_64.toUpperCase(), HEX_64.slice(1), `${HEX_64}0`, `${HEX_64.slice(1)}g`]) expect(FORMAT_JETON_LIEN_CONSTAT.test(faux)).toBe(false)
  })
})

describe('instantanePourLien : ce que l’invité voit', () => {
  it('partie B invitée : la projection, l’origine et la partie du résident ; aucune réponse « b_ », ni « Fait à », ni « Le » ; réponses reçues non modifiées', () => {
    const copie = structuredClone(A_ET_B)
    const instantane = instantanePourLien(A_ET_B, 'B')
    expect(Object.keys(instantane).filter((cle) => cle.startsWith('b_'))).toEqual([])
    expect(instantane).toEqual({
      s_adr: '12 rue Fictive', s_type: 'copro', origin: 'voisin', me: 'A', c_orig: 'B',
      a_nom: 'Résident Exemple', a_meme: true, a_tel: '0600000000', n_infil: true, n_infil_t: ['toiture', 'facade'],
    })
    expect(A_ET_B).toEqual(copie)
  })

  // Audit de sécurité du lot 2, M3 : rien de plus que ce que l'invité voit n'est envoyé, gardé en ligne, ni rendu.
  it('réponse masquée, « Fait à » et « Le » : jamais dans l’instantané', () => {
    const instantane = instantanePourLien({
      ...A_ET_B, a_qual: 'proprietaire', a_pr_nom: 'Propriétaire Exemple', a_pr_adr: '9 rue Fictive', a_pr_tel: '0622222222',
      a_adr: 'Ancienne adresse', t_oui: 'non', t_pq: 'Motif masqué', t_nom: 'Entreprise Exemple', t_adr: '5 rue Fictive',
      c_rech: 'non', c_rech_par: 'Réponse masquée',
    }, 'B')
    for (const cle of ['a_pr_nom', 'a_pr_adr', 'a_pr_tel', 'a_adr', 't_pq', 't_nom', 't_adr', 'c_rech_par', 'sig_lieu', 'sig_date']) {
      expect(instantane).not.toHaveProperty(cle)
    }
    expect(instantane).toMatchObject({ a_qual: 'proprietaire', t_oui: 'non', c_rech: 'non', origin: 'voisin', me: 'A' })
  })

  it.each(['A', 'B'] as const)('partie %s invitée : même périmètre que la projection ; réduire deux fois ne change rien, ni l’empreinte', (partie) => {
    const valeurs = { ...A_ET_B, a_qual: 'locataire', a_pr_nom: 'Propriétaire Exemple', b_meme: true, t_oui: 'oui', t_nom: 'Entreprise Exemple', c_rech_par: 'Masquée' }
    const instantane = instantanePourLien(valeurs, partie)
    const { origin, me, ...questions } = instantane
    expect([origin, me]).toEqual(['voisin', 'A'])
    expect(Object.entries(questions).sort(([a], [b]) => Number(a > b) - Number(a < b))).toEqual(projectionPourLien(valeurs, partie))
    expect(instantanePourLien(instantane, partie)).toEqual(instantane)
    expect(empreintePourLien(instantane, partie)).toBe(empreintePourLien(valeurs, partie))
  })

  it('origine ou partie du résident absente, vide ou qui n’est pas un texte : non posée', () => {
    expect(instantanePourLien({ s_adr: '12 rue Fictive' }, 'B')).toEqual({ s_adr: '12 rue Fictive' })
    expect(instantanePourLien({ s_adr: '12 rue Fictive', origin: '', me: true }, 'B')).toEqual({ s_adr: '12 rue Fictive' })
    expect(instantanePourLien({ origin: 'data:image/png;base64,AAAA', me: 'A' }, 'B')).toEqual({ me: 'A' })
  })

  // Correction du tour 1 (S3) : ces deux réponses ne sont pas des questions ; un texte libre y passait (2000 caractères).
  it('origine hors de celles de l’outil, partie du résident autre que A ou B : non posées', () => {
    for (const origin of ['constructor', 'Voisin', ' voisin', 'x'.repeat(2000)]) {
      expect(instantanePourLien({ s_adr: '12 rue Fictive', origin, me: 'A' }, 'B')).toEqual({ s_adr: '12 rue Fictive', me: 'A' })
    }
    for (const me of ['C', 'a', 'AB', 'x'.repeat(2000)]) {
      expect(instantanePourLien({ s_adr: '12 rue Fictive', origin: 'voisin', me }, 'B')).toEqual({ s_adr: '12 rue Fictive', origin: 'voisin' })
    }
    for (const origin of ['voisin', 'communes', 'chezmoi', 'inconnu']) {
      for (const me of ['A', 'B']) expect(instantanePourLien({ origin, me }, 'B')).toEqual({ origin, me })
    }
  })

  it('partie A invitée (résident en partie B) : aucune réponse « a_ », celles de B gardées', () => {
    const instantane = instantanePourLien(A_ET_B, 'A')
    expect(Object.keys(instantane).filter((cle) => cle.startsWith('a_'))).toEqual([])
    // Case décochée : réponse vide, comme à la saisie.
    expect(instantane).toMatchObject({ b_nom: 'Voisin Exemple', b_adr: '3 rue Fictive', origin: 'voisin', me: 'A' })
    expect(instantane).not.toHaveProperty('b_meme')
  })

  it('rien qui ressemble à une signature ou à une photo : clé qui la nomme ou image embarquée', () => {
    const instantane = instantanePourLien({
      ...A_ET_B, sigs: 'x', sig: 'x', sig_a: 'x', sigA: 'x', signature: 'x', a_signature: 'x', photos: ['x'], s_photo: 'x',
      a_croquis: PNG, n_autre_p: ['toiture', ' DATA:image/jpeg;base64,AAAA'],
    }, 'B')
    expect(Object.keys(instantane).sort((x, y) => x.localeCompare(y))).toEqual(
      Object.keys(instantanePourLien(A_ET_B, 'B')).sort((x, y) => x.localeCompare(y)),
    )
  })

  it('texte libre qui commence par « data: » sans être une data URL : gardé', () => {
    const valeurs = { ...A_ET_B, n_autre: true, n_autre_p: 'Data : voir avec le gardien', c_rech: 'oui', c_rech_par: 'data:non' }
    expect(instantanePourLien(valeurs, 'B')).toMatchObject({ n_autre_p: 'Data : voir avec le gardien', c_rech_par: 'data:non' })
    expect(creationLienSchema.safeParse(corps({ instantane: instantanePourLien(valeurs, 'B') })).success).toBe(true)
  })
})

// Tâche 14, correction du tour 2 (arbitrages 42 à 44) : ce que la partie invitée voit avant de signer. Le bloc des
// déclarations de sa page, le retrait de sa signature importée et l'empreinte du lien couvrent ce seul périmètre.
describe('projectionPourLien : ce que l’invité voit avant de signer, et son empreinte', () => {
  const PROJECTION_B = [
    ['a_meme', true], ['a_nom', 'Résident Exemple'], ['a_tel', '0600000000'], ['c_orig', 'B'], ['n_infil', true],
    ['n_infil_t', ['toiture', 'facade']], ['s_adr', '12 rue Fictive'], ['s_type', 'copro'],
  ]

  it('champs affichés des étapes déclarées, lus dans l’instantané, triés par clé : ni « Fait à », ni « Le », ni la partie invitée, ni origin', () => {
    expect(projectionPourLien(A_ET_B, 'B')).toEqual(PROJECTION_B)
    expect(projectionPourLien(A_ET_B, 'A').map(([cle]) => cle)).toEqual(['b_adr', 'b_nom', 'b_qual', 'c_orig', 'n_infil', 'n_infil_t', 's_adr', 's_type'])
    expect(projectionPourLien(A_ET_B, 'A')).toContainEqual(['b_adr', '3 rue Fictive'])
  })

  it('empreinte : la projection en texte canonique, indépendante de l’ordre des clés', () => {
    expect(empreintePourLien(A_ET_B, 'B')).toBe(JSON.stringify(PROJECTION_B))
    const inverse = Object.fromEntries(Object.entries(A_ET_B).reverse())
    expect(empreintePourLien(inverse, 'B')).toBe(empreintePourLien(A_ET_B, 'B'))
  })

  it.each<[string, ValeursSignalEau]>([
    ['« Fait à » et « Le »', { sig_lieu: 'Autre lieu', sig_date: '2026-12-31' }],
    ['réponses de la partie invitée', { b_nom: 'Autre nom', b_tel: '0611111111' }],
    ['réponse masquée qui le reste', { a_adr: 'Adresse masquée', c_rech_par: 'Réponse masquée', n_autre_p: 'Réponse masquée' }],
    ['réponses vides comme à la saisie', { c_rech: '', n_gel: false, a_mail: '' }],
    ['signature ou photo', { sig_a: 'data:image/png;base64,QUFB', a_croquis: PNG }],
  ])('rien de visible ne change (%s) : même empreinte', (_cas, ajout) => {
    expect(empreintePourLien({ ...A_ET_B, ...ajout }, 'B')).toBe(empreintePourLien(A_ET_B, 'B'))
  })

  it.each<[string, ValeursSignalEau]>([
    ['origine de la fuite', { c_orig: 'A' }],
    ['téléphone du résident', { a_tel: '0699999999' }],
    ['champ affiché par une autre réponse', { a_meme: false, a_adr: 'Adresse montrée' }],
    ['case décochée', { n_infil: false }],
    ['réponse ajoutée', { c_rech: 'non' }],
  ])('une réponse vue change (%s) : autre empreinte', (_cas, changement) => {
    expect(empreintePourLien({ ...A_ET_B, ...changement }, 'B')).not.toBe(empreintePourLien(A_ET_B, 'B'))
  })
})

describe('contenuSigneChange : retrait de la signature importée (arbitrages 40 et 43)', () => {
  it('« Fait à », « Le », réponse masquée qui le reste : rien ne change', () => {
    expect(contenuSigneChange('B', A_ET_B, { ...A_ET_B, sig_lieu: 'Autre lieu', sig_date: '2026-12-31' })).toBe(false)
    expect(contenuSigneChange('B', A_ET_B, { ...A_ET_B, c_rech_par: 'Réponse masquée', a_adr: 'Adresse masquée' })).toBe(false)
    expect(contenuSigneChange('B', { ...A_ET_B, b_meme: true }, { ...A_ET_B, b_meme: true, b_adr: 'Autre adresse masquée' })).toBe(false)
  })

  it('une réponse vue par l’invité, ou une des siennes telles qu’il les a envoyées : changement', () => {
    expect(contenuSigneChange('B', A_ET_B, { ...A_ET_B, c_orig: 'A' })).toBe(true)
    expect(contenuSigneChange('B', A_ET_B, { ...A_ET_B, a_tel: '0699999999' })).toBe(true)
    expect(contenuSigneChange('B', A_ET_B, { ...A_ET_B, b_nom: 'Voisin Exemple-Corrigé' })).toBe(true)
    expect(contenuSigneChange('B', A_ET_B, { ...A_ET_B, b_meme: true })).toBe(true)
  })
})

describe('roleLienAutorise : qui peut être invité', () => {
  it('le syndic seulement quand la fuite vient des parties communes', () => {
    expect(roleLienAutorise('syndic', { origin: 'voisin' })).toBe(false)
    expect(roleLienAutorise('syndic', { origin: 'chezmoi' })).toBe(false)
    expect(roleLienAutorise('syndic', { origin: 'inconnu' })).toBe(false)
    expect(roleLienAutorise('syndic', {})).toBe(false)
    expect(roleLienAutorise('syndic', { origin: 'communes' })).toBe(true)
    expect(roleLienAutorise('syndic', { origin: 'communes', me: 'A' })).toBe(true)
  })

  it('le syndic est la partie B des parties communes : résident en partie B → refusé', () => {
    expect(roleLienAutorise('syndic', { origin: 'communes', me: 'B' })).toBe(false)
    const communes = choisirOrigineSignalEau(valeursInitialesSignalEau({ adresseImmeuble: '12 rue Fictive', cabinetNom: 'Cabinet Exemple', cabinetAdresse: '' }), 'communes', '2026-12-09')
    expect(roleLienAutorise('syndic', communes)).toBe(true)
  })

  it('le voisin, quelle que soit l’origine', () => {
    for (const origin of ['voisin', 'communes', 'chezmoi', 'inconnu']) expect(roleLienAutorise('voisin', { origin })).toBe(true)
    expect(roleLienAutorise('voisin', {})).toBe(true)
  })
})

describe('creationLienSchema : corps de la création d’un lien', () => {
  it('corps attendu : accepté, nom rogné', () => {
    const r = creationLienSchema.safeParse(corps({ createurNom: '  Résident Exemple ' }))
    expect(r.success).toBe(true)
    expect(r.data?.createurNom).toBe('Résident Exemple')
    expect(creationLienSchema.safeParse(corps({ createurNom: 'x'.repeat(120) })).success).toBe(true)
  })

  it('partie invitée = l’autre partie que celle du résident (le résident peut être la partie B)', () => {
    expect(creationLienSchema.safeParse(corps({ partie: 'A' })).success).toBe(false)
    const residentB = choisirOrigineSignalEau(valeursInitialesSignalEau({ adresseImmeuble: '12 rue Fictive', cabinetNom: 'Cabinet Exemple', cabinetAdresse: '' }), 'chezmoi', '2026-12-09')
    expect(residentB.me).toBe('B')
    expect(creationLienSchema.safeParse(corps({ partie: 'A', instantane: { ...residentB, b_nom: 'Résident Exemple' } })).success).toBe(true)
    const refus = creationLienSchema.safeParse(corps({ partie: 'B', instantane: residentB }))
    expect(refus.success).toBe(false)
    expect(refus.error?.issues.map((i) => i.path.join('.'))).toEqual(['partie'])
  })

  it.each([
    ['clé de signature', { sigs: 'x' }],
    ['signature de la partie A', { a_signature: 'x' }],
    ['photo', { photos: ['x'] }],
    ['image embarquée', { a_croquis: PNG }],
    ['image embarquée dans une liste', { n_infil_t: ['toiture', 'data:image/jpeg;base64,AAAA'] }],
  ])('instantané avec %s : refusé (ni signature ni photo)', (_cas, ajout) => {
    expect(creationLienSchema.safeParse(corps({ instantane: { ...instantanePourLien(A_ET_B, 'B'), ...ajout } })).success).toBe(false)
  })

  it.each([
    ['nom de 121 caractères', { createurNom: 'x'.repeat(121) }],
    ['nom vide', { createurNom: '   ' }],
    ['nom sur deux lignes', { createurNom: 'Résident\nExemple' }],
    ['nom avec séparateur de ligne Unicode', { createurNom: 'Résident\u2028Exemple' }],
    ['nom avec séparateur de paragraphe Unicode', { createurNom: 'Résident\u2029Exemple' }],
    ['rôle inconnu', { role: 'gardien' }],
    ['partie inconnue', { partie: 'C' }],
    ['preuve absente', { preuve: undefined }],
    ['preuve démesurée', { preuve: 'x'.repeat(201) }],
    ['clé inconnue', { acteur: 'x' }],
    ['instantané absent', { instantane: undefined }],
    ['clé de réponse en majuscules', { instantane: { me: 'A', A_nom: 'x' } }],
    ['clé de réponse démesurée', { instantane: { me: 'A', [`a_${'x'.repeat(40)}`]: 'x' } }],
    ['nombre', { instantane: { me: 'A', s_cp: 75000 } }],
    ['objet imbriqué', { instantane: { me: 'A', s_adr: { rue: 'x' } } }],
    ['texte de 2 001 caractères', { instantane: { me: 'A', s_adr: 'x'.repeat(2001) } }],
    ['liste de 21 réponses', { instantane: { me: 'A', n_infil_t: Array.from({ length: 21 }, () => 'x') } }],
    ['caractère nul', { instantane: { me: 'A', s_adr: 'rue\u0000Fictive' } }],
    ['plus de 200 réponses', { instantane: Object.fromEntries([['me', 'A'], ...Array.from({ length: 200 }, (_, i) => [`p${i}`, 'x'])]) }],
  ])('%s : refusé', (_cas, sur) => {
    expect(creationLienSchema.safeParse(corps(sur)).success).toBe(false)
  })

  it('caractères accentués et emoji complets : acceptés', () => {
    expect(creationLienSchema.safeParse(corps({ instantane: { me: 'A', s_adr: 'Allée des Érables 🌳' } })).success).toBe(true)
    expect(creationLienSchema.safeParse(corps({ instantane: { me: 'A', s_adr: '🌳🌳x🌳' } })).success).toBe(true)
  })

  it.each([
    ['moitié basse en tête', '\ude00 rue', ' rue'],
    ['moitié haute en fin', 'rue \ud83d', 'rue '],
    ['deux moitiés hautes', '\ud83d\ud83d\ude00', '😀'],
    ['moitié basse de trop après un emoji', '🌳\ude00', '🌳'],
    ['demi-caractère isolé au milieu', 'rue \ud83d Fictive', 'rue  Fictive'],
  ])('%s : retiré (caractère invisible de la règle commune), le reste du texte gardé', (_cas, s_adr, attendu) => {
    const lu = creationLienSchema.safeParse(corps({ instantane: { me: 'A', s_adr } }))
    expect(lu.success).toBe(true)
    expect(lu.data?.instantane.s_adr).toBe(attendu)
    // Ce que la base peut garder dans un jsonb : plus aucune moitié isolée.
    expect(texteStockableQr(String(lu.data?.instantane.s_adr))).toBe(true)
  })

  // Vague de correction du lot 1 (10/12/2026) : règle des caractères invisibles de lib/vitfixsignal/regles-saisie.ts.
  it('caractères invisibles retirés du nom, des textes et des choix ; longueur comptée après le retrait', () => {
    const ZERO = String.fromCodePoint(0x200b)
    const INVERSION = String.fromCodePoint(0x202e)
    const lu = creationLienSchema.safeParse(corps({
      createurNom: `${INVERSION}Rési${ZERO}dent Exemple`,
      instantane: { me: 'A', s_adr: `12 rue${ZERO} Fictive`, n_infil_t: [`toi${INVERSION}ture`], a_meme: true },
    }))
    expect(lu.success).toBe(true)
    expect(lu.data?.createurNom).toBe('Résident Exemple')
    expect(lu.data?.instantane).toEqual({ me: 'A', s_adr: '12 rue Fictive', n_infil_t: ['toiture'], a_meme: true })
    expect(creationLienSchema.safeParse(corps({ createurNom: `${'n'.repeat(120)}${ZERO}` })).success).toBe(true)
    expect(creationLienSchema.safeParse(corps({ createurNom: `${ZERO}${INVERSION}` })).success).toBe(false)
    expect(creationLienSchema.safeParse(corps({ instantane: { me: 'A', s_adr: `${'x'.repeat(2000)}${ZERO}` } })).success).toBe(true)
  })
})

describe('nom du résident : aucune adresse web (tour 2 du lot 1)', () => {
  const INVISIBLE = String.fromCodePoint(0x200b)

  it.each([
    ['« :// »', 'Voir https://exemple.test'],
    ['« :// » sans protocole connu', 'x://y'],
    ['« www. »', 'Résident www.exemple.test'],
    ['« WWW. » en capitales', 'WWW.EXEMPLE.TEST'],
    ['« Www. » en casse mêlée', 'Résident Www.exemple.test'],
    ['« www. » coupé par un caractère invisible', `w${INVISIBLE}ww.exemple.test`],
    ['« :// » coupé par un caractère invisible', `https:${INVISIBLE}//exemple.test`],
  ])('%s : refusé, sur le champ createurNom', (_cas, createurNom) => {
    const r = creationLienSchema.safeParse(corps({ createurNom }))
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['createurNom'])
  })

  it.each(['Résident Exemple', 'M. et Mme Exemple', 'Exemple (3e étage) : porte 12', 'Résident Exemple-WWW', 'Exemple / Exemple'])('« %s » : accepté', (createurNom) => {
    expect(creationLienSchema.safeParse(corps({ createurNom })).success).toBe(true)
  })
})

// Audit de sécurité du lot 2, B5 : les réponses du résident sont montrées à l'invité sous l'en-tête du cabinet.
describe('réponses de l’instantané : aucune adresse web (audit du lot 2, B5)', () => {
  const INVISIBLE = String.fromCodePoint(0x200b)

  it.each<[string, string, ValeursSignalEau]>([
    ['« :// » dans un texte', 's_adr', { s_adr: '12 rue Fictive, voir https://exemple.test' }],
    ['« www. » dans un texte', 'a_nom', { a_nom: 'Résident www.exemple.test' }],
    ['« WWW. » en capitales', 'a_tel', { a_tel: 'WWW.EXEMPLE.TEST' }],
    ['« www. » dans une liste', 'n_infil_t', { n_infil_t: ['toiture', 'Www.exemple.test'] }],
    ['« www. » coupé par un caractère invisible', 's_adr', { s_adr: `w${INVISIBLE}ww.exemple.test` }],
    ['« :// » coupé par un caractère invisible', 's_adr', { s_adr: `x:${INVISIBLE}//y` }],
  ])('%s : refusé, sur la réponse concernée', (_cas, cle, ajout) => {
    const r = creationLienSchema.safeParse(corps({ instantane: { ...instantanePourLien(A_ET_B, 'B'), ...ajout } }))
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([[`instantane.${cle}`, REFUS_ADRESSE_WEB]])
  })

  it('deux réponses fautives : une erreur par réponse', () => {
    const r = creationLienSchema.safeParse(corps({ createurNom: 'www.exemple.test', instantane: { me: 'A', s_adr: 'x://y', a_nom: 'www.exemple.test', a_tel: '0600000000' } }))
    expect(r.error?.issues.map((i) => i.path.join('.')).sort((a, b) => a.localeCompare(b))).toEqual(['createurNom', 'instantane.a_nom', 'instantane.s_adr'])
    expect(new Set(r.error?.issues.map((i) => i.message))).toEqual(new Set([REFUS_ADRESSE_WEB]))
  })

  it.each(['Bât. A / 3e étage : porte 12', 'Voir avec le gardien (w.w.w)', 'contact@exemple.test', 'Résident Exemple-WWW'])('« %s » : accepté', (s_adr) => {
    expect(creationLienSchema.safeParse(corps({ instantane: { me: 'A', s_adr } })).success).toBe(true)
  })
})

describe('texteUneLigneQr : une ligne de texte saisie, bornée (tour 2 du lot 1)', () => {
  const INVISIBLE = String.fromCodePoint(0x202e)

  it('espaces de bord et caractères invisibles retirés, longueur comptée ensuite', () => {
    expect(texteUneLigneQr(5).parse(`  ab${INVISIBLE}c `)).toBe('abc')
    expect(texteUneLigneQr(5).safeParse(`abcde${INVISIBLE}`).success).toBe(true)
    expect(texteUneLigneQr(5).safeParse('abcdef').success).toBe(false)
  })

  it.each([
    ['vide', '   '],
    ['saut de ligne', 'a\nb'],
    ['tabulation', 'a\tb'],
    ['séparateur de ligne Unicode', `a${String.fromCodePoint(0x2028)}b`],
    ['caractère nul', `a${String.fromCodePoint(0)}b`],
    ['nombre', 12],
  ])('%s : refusé', (_cas, valeur) => {
    expect(texteUneLigneQr(20).safeParse(valeur).success).toBe(false)
  })
})

/** Data URL « image/png » de ces octets. */
const enPng = (octets: readonly number[]): string => `data:image/png;base64,${Buffer.from(octets).toString('base64')}`
const ENTETE_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const quatre = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const lettres = (nom: string): number[] => [...nom].map((c) => c.charCodeAt(0))
/** Un bloc de PNG : longueur (celle des données, ou `annoncee`), nom, données, contrôle (jamais vérifié : quatre zéros). */
const blocPng = (nom: string, donnees: readonly number[] = [], annoncee = donnees.length): number[] => [...quatre(annoncee), ...lettres(nom), ...donnees, 0, 0, 0, 0]
const IDAT = blocPng('IDAT', [1, 2, 3, 4, 5, 6])
const IEND = blocPng('IEND')
/**
 * Un PNG : en-tête, bloc IHDR (largeur, hauteur, profondeur, type de couleur, entrelacement), puis `suite` — par défaut
 * un bloc IDAT et le bloc IEND, comme tout PNG entier (les données d'image ne sont jamais décompressées par le contrôle).
 */
function pngDe(sur: Partial<{ largeur: number; hauteur: number; profondeur: number; couleur: number; entrelace: number; bloc: string; longueur: number; entete: number[]; suite: number[] }> = {}): string {
  const p = { largeur: 300, hauteur: 120, profondeur: 8, couleur: 6, entrelace: 0, bloc: 'IHDR', longueur: 13, entete: ENTETE_PNG, suite: [...IDAT, ...IEND], ...sur }
  return enPng([
    ...p.entete, ...quatre(p.longueur), ...lettres(p.bloc), ...quatre(p.largeur), ...quatre(p.hauteur),
    p.profondeur, p.couleur, 0, 0, p.entrelace, 0, 0, 0, 0, ...p.suite,
  ])
}

// Audit de sécurité du lot 2, B4 : la signature reçue de l'invité est affichée et posée dans le PDF du résident.
describe('signaturePngAdmiseQr : un vrai PNG, aux dimensions de la zone de signature', () => {
  it('PNG tracé dans la zone (RVBA, 8 bits) : admis, jusqu’aux dimensions maximales comprises', () => {
    expect(signaturePngAdmiseQr(PNG)).toBe(true)
    expect(signaturePngAdmiseQr(pngDe())).toBe(true)
    expect(signaturePngAdmiseQr(pngDe({ largeur: SIGNATURE_LARGEUR_MAX, hauteur: SIGNATURE_HAUTEUR_MAX }))).toBe(true)
    // Zone de 112 px de haut, large de l'outil au plus (480 px), à la densité d'écran 5 au plus (marge : 4 sur les téléphones).
    expect([SIGNATURE_LARGEUR_MAX, SIGNATURE_HAUTEUR_MAX]).toEqual([2400, 560])
  })

  it.each([
    ['texte sous l’étiquette PNG', `data:image/png;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>').toString('base64')}`],
    ['JPEG sous l’étiquette PNG', enPng([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 40 }, () => 0)])],
    ['GIF sous l’étiquette PNG', enPng([...[...'GIF89a'].map((c) => c.charCodeAt(0)), ...Array.from({ length: 40 }, () => 0)])],
    ['quatre caractères', 'data:image/png;base64,AAAA'],
    ['en-tête PNG seul', enPng(ENTETE_PNG)],
    ['en-tête abîmé', pngDe({ entete: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x00] })],
    ['premier bloc qui n’est pas IHDR', pngDe({ bloc: 'IDAT' })],
    ['IHDR d’une autre longueur', pngDe({ longueur: 14 })],
    ['autre type de fichier', 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgK'],
    ['data URL sans base64', 'data:image/png,AAAA'],
    ['vide', ''],
  ])('faux PNG (%s) : refusé', (_cas, image) => {
    expect(signaturePngAdmiseQr(image)).toBe(false)
  })

  it.each([
    ['trop large', { largeur: SIGNATURE_LARGEUR_MAX + 1 }],
    ['trop haut', { hauteur: SIGNATURE_HAUTEUR_MAX + 1 }],
    ['démesuré (bombe de décompression)', { largeur: 60_000, hauteur: 60_000 }],
    ['largeur au-delà de 2^31', { largeur: 0x80000001 }],
    ['largeur nulle', { largeur: 0 }],
    ['hauteur nulle', { hauteur: 0 }],
  ])('dimensions hors de la zone de signature (%s) : refusé', (_cas, sur) => {
    expect(signaturePngAdmiseQr(pngDe(sur))).toBe(false)
  })

  // Correction du tour 1 (S2) : un PNG sans données d'image ou sans fin passait, puis faisait échouer « Créer le PDF »
  // du résident tant que la signature n'était pas retirée. Les blocs sont parcourus, jamais décompressés.
  it.each([
    ['IHDR seul, puis quelques octets', [1, 2, 3, 4, 5, 6]],
    ['IHDR seul', []],
    ['sans IDAT', IEND],
    ['sans IEND', IDAT],
    ['IEND avant IDAT', [...IEND, ...IDAT]],
    ['octets après IEND', [...IDAT, ...IEND, 0]],
    ['IEND qui porte des données', [...IDAT, ...blocPng('IEND', [1])]],
    ['IDAT annoncé plus long que le fichier', [...blocPng('IDAT', [1, 2, 3], 4000), ...IEND]],
    ['IDAT annoncé à 4 Gio', [...blocPng('IDAT', [1, 2, 3], 0xffffffff), ...IEND]],
    ['dernier bloc coupé', [...IDAT, ...IEND.slice(0, 11)]],
  ])('PNG incomplet (%s) : refusé', (_cas, suite) => {
    expect(signaturePngAdmiseQr(pngDe({ suite }))).toBe(false)
  })

  it('PNG entier : plusieurs IDAT et d’autres blocs entre IHDR et IEND, admis ; quelle que soit la fin du base64', () => {
    const autres = [...blocPng('pHYs', [0, 0, 11, 19, 0, 0, 11, 19, 1]), ...blocPng('tEXt', lettres('Exemple'))]
    expect(signaturePngAdmiseQr(pngDe({ suite: [...autres, ...IDAT, ...IDAT, ...IEND] }))).toBe(true)
    expect(signaturePngAdmiseQr(pngDe({ suite: [...blocPng('IDAT'), ...IEND] }))).toBe(true)
    // Les trois fins possibles d'un base64 : sans « = », avec un, avec deux.
    const fins = [0, 1, 2].map((n) => pngDe({ suite: [...blocPng('IDAT', Array.from({ length: n }, () => 7)), ...IEND] }))
    expect(new Set(fins.map((image) => image.length - image.replace(/=+$/, '').length))).toEqual(new Set([0, 1, 2]))
    for (const image of fins) expect(signaturePngAdmiseQr(image)).toBe(true)
  })

  it('image plus lourde que la réponse qui peut être gardée : refusée sans être lue', () => {
    const lourde = pngDe({ suite: [...blocPng('IDAT', Array.from({ length: TAILLE_MAX_REPONSE }, () => 0)), ...IEND] })
    expect(lourde.length).toBeGreaterThan(TAILLE_MAX_REPONSE)
    expect(signaturePngAdmiseQr(lourde)).toBe(false)
  })

  it('types de couleur : RVBA, RVB, gris avec ou sans transparence, 8 bits, non entrelacé ; rien d’autre', () => {
    for (const couleur of [0, 2, 4, 6]) expect(signaturePngAdmiseQr(pngDe({ couleur }))).toBe(true)
    for (const couleur of [1, 3, 5, 7]) expect(signaturePngAdmiseQr(pngDe({ couleur }))).toBe(false)
    for (const profondeur of [1, 2, 4, 16]) expect(signaturePngAdmiseQr(pngDe({ profondeur }))).toBe(false)
    expect(signaturePngAdmiseQr(pngDe({ entrelace: 1 }))).toBe(false)
  })
})

describe('reponseLienSchema : réponse de l’invité', () => {
  it('ses réponses et sa signature (image PNG en data URL) : acceptées', () => {
    expect(reponseLienSchema.safeParse({ valeurs: { b_nom: 'Voisin Exemple', b_meme: true }, signature: PNG }).success).toBe(true)
  })

  it('signature qui n’est pas un vrai PNG, ou trop grande pour la zone de signature : refusée (B4)', () => {
    for (const signature of ['data:image/png;base64,AAAA', pngDe({ bloc: 'IDAT' }), pngDe({ largeur: SIGNATURE_LARGEUR_MAX + 1 })]) {
      expect(reponseLienSchema.safeParse({ valeurs: { b_nom: 'Voisin Exemple' }, signature }).success).toBe(false)
    }
    expect(reponseLienSchema.safeParse({ valeurs: { b_nom: 'Voisin Exemple' }, signature: pngDe() }).success).toBe(true)
  })

  it.each([
    ['signature JPEG', { signature: 'data:image/jpeg;base64,AAAA' }],
    ['signature hors base64', { signature: 'data:image/png;base64,AA AA' }],
    ['signature absente', { signature: undefined }],
    ['signature démesurée', { signature: `data:image/png;base64,${'A'.repeat(TAILLE_MAX_REPONSE)}` }],
    ['photo dans les réponses', { valeurs: { b_nom: 'x', b_photo: PNG } }],
    ['clé inconnue', { lien: 'x' }],
  ])('%s : refusée', (_cas, sur) => {
    expect(reponseLienSchema.safeParse({ valeurs: { b_nom: 'Voisin Exemple' }, signature: PNG, ...sur }).success).toBe(false)
  })
})

describe('suiviLienSchema : suivi par le résident', () => {
  it('identifiant, clé de suivi et action : acceptés', () => {
    for (const action of ['lire', 'reprise', 'annuler']) expect(suiviLienSchema.safeParse({ id: ID, suivi: HEX_64, action }).success).toBe(true)
  })

  it.each([
    ['clé en majuscules', { suivi: HEX_64.toUpperCase() }],
    ['clé trop courte', { suivi: HEX_64.slice(2) }],
    ['identifiant hors format', { id: 'pas-un-uuid' }],
    ['action inconnue', { action: 'supprimer' }],
    ['clé inconnue', { jeton: HEX_64 }],
  ])('%s : refusé', (_cas, sur) => {
    expect(suiviLienSchema.safeParse({ id: ID, suivi: HEX_64, action: 'lire', ...sur }).success).toBe(false)
  })
})

describe('tailleJsonEnBaseQr : octets du texte du jsonb, comme la base les compte', () => {
  it('espace après chaque « : » et chaque « , », objets et listes', () => {
    expect(tailleJsonEnBaseQr({})).toBe(2)
    expect(tailleJsonEnBaseQr([])).toBe(2)
    expect(tailleJsonEnBaseQr({ a: 'x', b: true, c: ['1', '2'] })).toBe(octets('{"a": "x", "b": true, "c": ["1", "2"]}'))
    expect(tailleJsonEnBaseQr({ a: { b: [false, null] } })).toBe(octets('{"a": {"b": [false, null]}}'))
  })

  it('UTF-8 et échappements : comme le texte du jsonb', () => {
    expect(tailleJsonEnBaseQr({ s_adr: 'Allée « É » 🌳' })).toBe(octets('{"s_adr": "Allée « É » 🌳"}'))
    expect(tailleJsonEnBaseQr({ t: 'a"b\\c\nd\u0001' })).toBe(octets('{"t": "a\\"b\\\\c\\nd\\u0001"}'))
  })

  it('plus stricte que JSON.stringify : un octet de plus par séparateur', () => {
    const valeurs = instantanePourLien(A_ET_B, 'B')
    const separateurs = Object.keys(valeurs).length * 2 - 1 + 1 // n « : », n - 1 « , » entre les clés, 1 « , » dans n_infil_t
    expect(tailleJsonEnBaseQr(valeurs)).toBe(octets(JSON.stringify(valeurs)) + separateurs)
  })
})

describe('preuveConstatEncoreValide : expiration lue par les écrans', () => {
  const env = { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: CLE }
  const DEPOT = Date.UTC(2026, 11, 9, 10, 0, 0)
  const JOUR = 86_400_000

  it('valable jusqu’à la seconde d’expiration comprise (30 jours après le dépôt)', async () => {
    const preuve = await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPRO, maintenant: DEPOT }, env)
    expect(preuve).not.toBeNull()
    expect(preuveConstatEncoreValide(preuve, DEPOT)).toBe(true)
    expect(preuveConstatEncoreValide(preuve, DEPOT + 30 * JOUR)).toBe(true)
    expect(preuveConstatEncoreValide(preuve, DEPOT + 30 * JOUR + 1000)).toBe(false)
  })

  it('maintenant par défaut : l’horloge du moment', async () => {
    const preuve = await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPRO }, env)
    expect(preuveConstatEncoreValide(preuve)).toBe(true)
  })

  it('signature non vérifiée (le serveur la vérifie) ; forme fausse, absente ou instant illisible : non valable', async () => {
    const preuve = await signerPreuveConstatQr({ signalementId: SIGNALEMENT, coproprieteId: COPRO, maintenant: DEPOT }, env) ?? ''
    expect(preuveConstatEncoreValide(`${preuve.slice(0, -1)}${preuve.endsWith('0') ? '1' : '0'}`, DEPOT)).toBe(true)
    expect(preuveConstatEncoreValide(null, DEPOT)).toBe(false)
    expect(preuveConstatEncoreValide('', DEPOT)).toBe(false)
    expect(preuveConstatEncoreValide(preuve.toUpperCase(), DEPOT)).toBe(false)
    expect(preuveConstatEncoreValide(`${preuve}0`, DEPOT)).toBe(false)
    expect(preuveConstatEncoreValide(preuve, Number.NaN)).toBe(false)
  })
})
