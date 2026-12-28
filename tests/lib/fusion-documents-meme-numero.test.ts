// tests/lib/fusion-documents-meme-numero.test.ts
//
// Fusion des listes de devis et factures (base + navigateur) quand DEUX documents distincts portent le même numéro
// (constat documents-cycle-1 de l'audit des fondations BTP du 11/11/2026) : facture A numérotée hors connexion par le
// navigateur, facture B numérotée par le serveur, même numéro FACT-2026-012.
//
// Avant : la fusion par numéro ne gardait qu'un des deux (result[idx] = d), puis le tableau de bord réécrivait le
// stockage du navigateur sans l'autre — une facture déjà remise au client disparaissait du logiciel, et le miroir
// serveur du stockage recopiait la perte sur les autres appareils.
// Désormais, pour une société BTP (option conserverIdsDistincts) : deux identifiants stables (UUID) différents sont
// deux documents, gardés tous les deux, dans la liste ET dans le stockage du navigateur.
// Inchangé : même identifiant → même document ; copie locale à identifiant historique (horodaté, non UUID) et copie
// de la base au même numéro → un seul document (incident des doublons du 05/06/2026) ; artisan : fusion d'origine.

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { dedupeDocsByIdentity, docIdentityKey, memeDocument, numeroPorteParUnAutreDocument, optionsFusionPourRole, versionSuivante } from '../../lib/devis-utils'
import { fusionnerDocumentsDeLaBase, persistEmittedDocsToCache } from '../../lib/document-sync'
import { cleDocument, cleDocumentBtp } from '../../components/dashboard/documents/OutilsListeDocuments'

const NUMERO = 'FACT-2026-012'
const A = { id: '6f1c2a34-0000-4000-8000-0000000000a1', docNumber: NUMERO, docType: 'facture', status: 'envoye', clientName: 'Client A' }
const B = { id: '6f1c2a34-0000-4000-8000-0000000000b1', docNumber: NUMERO, docType: 'facture', status: 'pending', clientName: 'Client B', _fromSupabase: true }
const BTP = { conserverIdsDistincts: true }
const AID = 'fiche-btp-1'
const CLE = `fixit_documents_${AID}`

beforeEach(() => { localStorage.clear() })

describe('dedupeDocsByIdentity — deux documents au même numéro', () => {
  it('BTP : identifiants stables différents → les deux documents restent', () => {
    expect(dedupeDocsByIdentity([A], [B], BTP)).toEqual([A, B])
  })

  it('BTP : rafraîchissement (liste et navigateur contiennent déjà les deux) → toujours deux', () => {
    expect(dedupeDocsByIdentity([A, B], [A, B], BTP)).toEqual([A, B])
  })

  it('BTP : même identifiant → la version entrante remplace l\'ancienne (inchangé)', () => {
    const Amaj = { ...A, clientName: 'Client A (modifié)' }
    expect(dedupeDocsByIdentity([A, B], [Amaj], BTP)).toEqual([Amaj, B])
  })

  it('BTP : copie locale à identifiant historique (non UUID) et copie de la base au même numéro → un seul document (inchangé)', () => {
    const { _fromSupabase: _base, ...copieLocale } = { ...B, id: '1779539827817' }
    expect(dedupeDocsByIdentity<Record<string, unknown>>([copieLocale], [B], BTP)).toEqual([B])
  })

  it('BTP : brouillons sans numéro, identité par identifiant (inchangé)', () => {
    const d1 = { id: '6f1c2a34-0000-4000-8000-0000000000d1', docNumber: '', status: 'brouillon' }
    const d2 = { id: '6f1c2a34-0000-4000-8000-0000000000d2', docNumber: '', status: 'brouillon' }
    expect(dedupeDocsByIdentity([d1], [d2, d1], BTP)).toEqual([d1, d2])
  })

  it('artisan (sans option) : fusion d\'origine par numéro, inchangée', () => {
    expect(dedupeDocsByIdentity([A], [B])).toEqual([B])
  })
})

describe('persistEmittedDocsToCache — stockage du navigateur réécrit après la fusion', () => {
  it('BTP : les deux documents au même numéro restent dans le stockage', () => {
    persistEmittedDocsToCache(AID, [A, B], BTP)
    expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual([A, B])
  })

  it('artisan (sans option) : réécriture d\'origine, inchangée', () => {
    persistEmittedDocsToCache(AID, [A, B])
    expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual([B])
  })
})

describe('fusionnerDocumentsDeLaBase — fusion du tableau de bord', () => {
  it('BTP : la facture locale A et la facture B de la base restent visibles et enregistrées', () => {
    localStorage.setItem(CLE, JSON.stringify([A]))
    const liste = fusionnerDocumentsDeLaBase(AID, [A], [B], optionsFusionPourRole('pro_societe'))
    expect(liste).toEqual([A, B])
    expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual([A, B])
  })

  it('artisan : fusion et réécriture d\'origine, inchangées', () => {
    localStorage.setItem(CLE, JSON.stringify([A]))
    const liste = fusionnerDocumentsDeLaBase(AID, [A], [B], optionsFusionPourRole('artisan'))
    expect(liste).toEqual([B])
    expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual([B])
  })

  it('l\'option n\'est donnée qu\'au rôle pro_societe', () => {
    expect(optionsFusionPourRole('pro_societe')).toEqual(BTP)
    for (const role of ['artisan', 'super_admin', 'pro_conciergerie', 'pro_gestionnaire', '', undefined]) {
      expect(optionsFusionPourRole(role)).toBeUndefined()
    }
  })

  it('tableau de bord : ses deux fusions (fiche société, compte sans fiche) passent l\'option du rôle', () => {
    const page = readFileSync(resolve(process.cwd(), 'app/(commun)/pro/dashboard/page.tsx'), 'utf8')
    expect(page.match(/fusionnerDocumentsDeLaBase\([^)]*optionsFusionPourRole\(role\)\)/g)).toHaveLength(2)
    expect(page).not.toMatch(/dedupeDocsByIdentity\(prev, sbDocs/)
  })
})

// Actions des listes Devis et Factures sur un document dont le numéro est porté par un autre (relecture adverse du lot,
// 16/11/2026) : même identité que la fusion BTP, et repérage du numéro en double avant une action que le serveur
// rattache au seul numéro (annulation, devis accepté ou refusé).
// Relecture du 09/12/2026 : un avoir (ou toute facture) dont seul le brouillon est en base — émission refusée par le
// serveur — était remplacé par ce brouillon au chargement suivant et disparaissait du navigateur (numéro consommé, PDF
// peut-être remis). L'émission est sans retour : pour une société BTP, la copie émise reste.
describe('brouillon de la base face au document émis du navigateur (même identifiant)', () => {
  const EMIS = { id: '6f1c2a34-0000-4000-8000-0000000000c1', docNumber: 'AV-2026-101', docType: 'facture', factureSubType: 'avoir', status: 'envoye' }
  const BROUILLON_BASE = { id: EMIS.id, docNumber: '', docType: 'facture', factureSubType: 'avoir', status: 'brouillon', _fromSupabase: true }

  it('BTP : le document émis reste, dans la liste et dans le stockage du navigateur', () => {
    localStorage.setItem(CLE, JSON.stringify([EMIS]))
    expect(fusionnerDocumentsDeLaBase(AID, [EMIS], [BROUILLON_BASE], BTP)).toEqual([EMIS])
    expect(JSON.parse(localStorage.getItem(CLE) || '[]')).toEqual([EMIS])
  })

  it('BTP : même règle pour le statut « draft » de la base et pour une copie brouillon du navigateur', () => {
    expect(dedupeDocsByIdentity([EMIS], [{ ...BROUILLON_BASE, status: 'draft' }], BTP)).toEqual([EMIS])
    expect(dedupeDocsByIdentity([EMIS, { ...BROUILLON_BASE, _fromSupabase: undefined }], [], BTP)).toEqual([EMIS])
  })

  it('BTP : le document émis de la base remplace toujours la copie locale, brouillon ou émise (inchangé)', () => {
    const emisBase = { ...EMIS, status: 'pending', _fromSupabase: true }
    expect(dedupeDocsByIdentity([BROUILLON_BASE], [emisBase], BTP)).toEqual([emisBase])
    expect(dedupeDocsByIdentity([EMIS], [emisBase], BTP)).toEqual([emisBase])
  })

  it('BTP : deux brouillons de même identifiant, la version entrante prime (inchangé)', () => {
    const autre = { ...BROUILLON_BASE, clientName: 'Nouveau' }
    expect(dedupeDocsByIdentity([BROUILLON_BASE], [autre], BTP)).toEqual([autre])
  })

  it('artisan (sans option) : la base prime, comme avant', () => {
    expect(dedupeDocsByIdentity([EMIS], [BROUILLON_BASE])).toEqual([BROUILLON_BASE])
  })
})

// 27/12/2026 : page rechargée avant que le dernier enregistrement n'arrive en base, l'ancienne version de la base remplaçait la
// dernière frappe, puis se réécrivait par-dessus. Et la vieille copie de ce navigateur revenait dans la liste, après la version
// d'un autre appareil. L'heure des appareils ne départage pas deux versions : le numéro, lui, augmente toujours.
describe('deux versions d’un même brouillon', () => {
  const [HIER, AUJOURDHUI] = ['2026-12-26T10:00:00.000Z', '2026-12-27T10:00:00.000Z']
  const version = (clientName: string, champs: object) => (
    { id: '6f1c2a34-0000-4000-8000-0000000000e1', docNumber: '', docType: 'devis', status: 'brouillon', clientName, ...champs })
  const ici = (champs: object) => version('Ici', champs)
  const enBase = (champs: object) => version('Base', { status: 'draft', _fromSupabase: true, ...champs })
  type Version = ReturnType<typeof version>
  const garde = (enPlace: Version, entrant: Version, options?: typeof BTP) => dedupeDocsByIdentity([enPlace], [entrant], options)

  it.each<[string, Version, Version, string]>([
    ['plus ancienne', ici({ versionBrouillon: 2 }), enBase({ versionBrouillon: 1 }), 'Ici'],
    ['plus récente', ici({ versionBrouillon: 1 }), enBase({ versionBrouillon: 2 }), 'Base'],
    ['la même', ici({ versionBrouillon: 1 }), enBase({ versionBrouillon: 1 }), 'Base'],
    ['d’avant le numéro', ici({ versionBrouillon: Date.parse(AUJOURDHUI) }), enBase({ savedAt: HIER }), 'Ici'],
    ['d’avant le numéro, enregistrée depuis par un autre appareil', ici({ versionBrouillon: Date.parse(HIER) }), enBase({ savedAt: AUJOURDHUI }), 'Base'],
    ['et copie d’ici sans numéro : sa date ne prouve rien', ici({ savedAt: AUJOURDHUI }), enBase({ savedAt: HIER }), 'Base'],
    ['émise entre-temps', ici({ versionBrouillon: 2 }), enBase({ status: 'sent', docNumber: 'DEV-1', versionBrouillon: 1 }), 'Base'],
  ])('BTP, version lue en base %s', (_cas, copie, lue, attendu) => {
    expect(garde(copie, lue, BTP).map((d) => d.clientName)).toEqual([attendu])
    // Artisan : la base prime, comme avant.
    expect(garde(copie, lue)).toEqual([lue])
  })

  it.each<[string, Version, Version, string]>([
    ['plus ancienne que la base', enBase({ versionBrouillon: 2 }), ici({ versionBrouillon: 1 }), 'Base'],
    ['plus récente que la base', enBase({ versionBrouillon: 1 }), ici({ versionBrouillon: 2 }), 'Ici'],
    // Le chantier a pu changer en base sans que le numéro bouge.
    ['au numéro de la base', enBase({ versionBrouillon: 1 }), ici({ versionBrouillon: 1 }), 'Base'],
    ['sans numéro, face à la base', enBase({ savedAt: HIER }), ici({ savedAt: AUJOURDHUI }), 'Base'],
    ['plus ancienne que la liste', version('Liste', { versionBrouillon: 2 }), ici({ versionBrouillon: 1 }), 'Liste'],
    ['au numéro de la liste', version('Liste', { versionBrouillon: 1 }), ici({ versionBrouillon: 1 }), 'Ici'],
    ['tirée d’un document de la base, sans en être un', version('Liste', { _fromSupabase: true, versionBrouillon: 2 }), ici({ _fromSupabase: true, versionBrouillon: 1 }), 'Liste'],
  ])('BTP, copie de ce navigateur %s', (_cas, liste, copie, attendu) => {
    expect(garde(liste, copie, BTP).map((d) => d.clientName)).toEqual([attendu])
    expect(garde(liste, copie)).toEqual([copie])
  })

  it('BTP, base relue : la dernière lecture remplace la précédente, même revenue à une version plus ancienne', () => {
    const relue = enBase({ versionBrouillon: 1 })
    expect(garde(version('Lue avant', { status: 'draft', _fromSupabase: true, versionBrouillon: 2 }), relue, BTP)).toEqual([relue])
  })

  it('BTP : la dernière frappe prend le chantier que l’écran Chantiers a donné au devis en base, jamais celui d’une vieille copie', () => {
    const derniere = ici({ versionBrouillon: 2, chantierId: 'chantier-avant' })
    expect(garde(derniere, enBase({ versionBrouillon: 1, chantierId: 'chantier-choisi' }), BTP)).toEqual([{ ...derniere, chantierId: 'chantier-choisi' }])
    expect(garde(derniere, enBase({ versionBrouillon: 1 }), BTP)).toEqual([derniere])
    expect(garde(derniere, ici({ versionBrouillon: 1, chantierId: 'chantier-ancien' }), BTP)).toEqual([derniere])
  })

  it('BTP : chantier reçu de la base à l’ouverture de la page ; la même version, relue dans ce navigateur, ne ramène pas l’ancien', () => {
    const copie = ici({ versionBrouillon: 2, chantierId: 'chantier-avant' })
    const [liste] = garde(copie, enBase({ versionBrouillon: 1, chantierId: 'chantier-choisi' }), BTP)
    expect(garde(liste, copie, BTP)).toEqual([{ ...copie, chantierId: 'chantier-choisi' }])
    // Chantier changé ensuite dans l'éditeur : c'est une nouvelle version.
    const suivante = ici({ versionBrouillon: 3, chantierId: 'chantier-nouveau' })
    expect(garde(liste, suivante, BTP)).toEqual([suivante])
    // Une copie sans chantier le reste : une fois réenregistrée, elle laisse celui de la base, qui a pu changer depuis.
    const sans = ici({ versionBrouillon: 2 })
    expect(garde(ici({ versionBrouillon: 2, chantierId: 'chantier-choisi' }), sans, BTP)).toEqual([sans])
    expect(garde(sans, copie, BTP)).toEqual([copie])
  })

  it('BTP : identifiant différent au même numéro, ce n’est pas une version de lui', () => {
    const [ancienne, lue] = [ici({ id: '1779539827817', docNumber: 'DEV-1', versionBrouillon: 2 }), enBase({ docNumber: 'DEV-1', versionBrouillon: 1 })]
    expect(garde(ancienne, lue, BTP)).toEqual([lue])
  })

  it('le numéro d’une version dépasse celui des versions qu’elle remplace, même quand l’heure de l’appareil retarde', () => {
    vi.useFakeTimers({ now: Date.parse(HIER) })
    try {
      expect(versionSuivante(undefined)).toBe(Date.parse(HIER))
      expect(versionSuivante({ savedAt: AUJOURDHUI })).toBe(Date.parse(AUJOURDHUI) + 1000)
      const demain = Date.parse(AUJOURDHUI) + 86_400_000
      expect(versionSuivante({ savedAt: HIER, versionBrouillon: demain }, { savedAt: AUJOURDHUI })).toBe(demain + 1000)
      expect(versionSuivante({ savedAt: 'illisible' })).toBe(Date.parse(HIER))
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('memeDocument — même document pour une action de la liste', () => {
  it('BTP : identifiants stables différents → deux documents, même au même numéro', () => {
    expect(memeDocument(A, B, BTP)).toBe(false)
    const Amaj = { ...A, clientName: 'Client A (modifié)' }
    expect(memeDocument(A, Amaj, BTP)).toBe(true)
  })

  it('BTP : copie à identifiant historique (non UUID) au même numéro → même document, comme la fusion', () => {
    expect(memeDocument({ ...B, id: '1779539827817' }, B, BTP)).toBe(true)
  })

  it('sans option (artisan) : identité d\'origine par numéro définitif, et jamais deux documents sans identité', () => {
    expect(memeDocument(A, B)).toBe(true)
    expect(memeDocument(A, B)).toBe(docIdentityKey(A) === docIdentityKey(B))
    expect(memeDocument({ docNumber: '' }, { docNumber: '' })).toBe(false)
  })
})

describe('numeroPorteParUnAutreDocument — numéro en double avant une action par numéro', () => {
  it('un autre document non annulé porte le numéro → vrai, pour chacun des deux', () => {
    expect(numeroPorteParUnAutreDocument(A, [A, B])).toBe(true)
    expect(numeroPorteParUnAutreDocument(B, [A, B])).toBe(true)
  })

  it('le document seul, ou une autre copie de lui-même (même identifiant) → faux', () => {
    expect(numeroPorteParUnAutreDocument(A, [A])).toBe(false)
    const copieDeA = { ...A, clientName: 'Client A (copie)' }
    expect(numeroPorteParUnAutreDocument(A, [copieDeA])).toBe(false)
  })

  it('l\'autre document est annulé (base ou navigateur) → faux : le serveur refuse déjà toute action sur lui', () => {
    expect(numeroPorteParUnAutreDocument(A, [A, { ...B, status: 'cancelled' }])).toBe(false)
    expect(numeroPorteParUnAutreDocument(A, [A, { ...B, status: 'annule' }])).toBe(false)
  })

  it('brouillon sans numéro définitif (vide ou BR-) → faux', () => {
    const brouillon = { id: '6f1c2a34-0000-4000-8000-0000000000d1', docNumber: '', status: 'brouillon' }
    expect(numeroPorteParUnAutreDocument(brouillon, [brouillon, { ...brouillon, id: '6f1c2a34-0000-4000-8000-0000000000d2' }])).toBe(false)
    const provisoire = { ...brouillon, docNumber: 'BR-1779539827817' }
    expect(numeroPorteParUnAutreDocument(provisoire, [provisoire, { ...provisoire, id: '6f1c2a34-0000-4000-8000-0000000000d2' }])).toBe(false)
  })
})

describe('cleDocumentBtp — case à cocher d\'un document', () => {
  it('BTP : une clé par identifiant stable, même au même numéro', () => {
    expect(cleDocumentBtp(A)).not.toBe(cleDocumentBtp(B))
  })

  it('sans identifiant stable : la clé commune (cleDocument), inchangée', () => {
    const historique = { id: '1779539827817', docNumber: NUMERO }
    expect(cleDocumentBtp(historique)).toBe(cleDocument(historique))
    expect(cleDocument(A)).toBe(cleDocument(B))
  })
})
