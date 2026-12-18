// tests/lib/btp-documents-salaries.test.ts — règles pures des documents des salariés BTP (04/12/2026) : mois de paie,
// chemins de rangement et leur garde, droit de retrait, heures du mois, noms dans l'archive « Tout télécharger », et
// accord entre le code et la migration 20261204 (catégories, types, taille), pour que la base n'en refuse aucune.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CATEGORIES_DOCUMENT,
  CATEGORIES_DU_SALARIE,
  CATEGORIES_ENTREPRISE,
  CATEGORIES_FICHE,
  DOSSIER_ENTREPRISE,
  LIBELLES_CATEGORIE,
  RUBRIQUES_DOCUMENTS,
  TAILLE_MAX_DOCUMENT,
  TYPES_DOCUMENT,
  cheminDeLaFiche,
  cheminDuDocument,
  comparerDocuments,
  depotSchema,
  dossierDansArchive,
  estCibleDocuments,
  ficheDeLaCible,
  heuresParMois,
  moisLisible,
  nomDansArchive,
  nomFichierPropre,
  periodeDuMois,
  peutRetirer,
  titreParDefaut,
  type DocumentSalarieEcran,
} from '@/lib/btp/documents-salaries'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'
import { droitsDuPays } from '@/lib/btp/droits-salaries'

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const AUTRE_SOCIETE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const MEMBRE = '11111111-1111-4111-8111-111111111111'
const AUTRE_MEMBRE = '22222222-2222-4222-8222-222222222222'
const DOC = '33333333-3333-4333-8333-333333333333'

const document = (champs: Partial<DocumentSalarieEcran>): DocumentSalarieEcran => ({
  id: DOC, membreId: MEMBRE, categorie: 'fiche_paie', titre: 'Fiche', periode: null, nomFichier: 'f.pdf',
  typeMime: 'application/pdf', taille: 10, deposeParSalarie: false, consulteLe: null, creeLe: '2026-12-01T10:00:00Z', ...champs,
})

describe('mois de paie', () => {
  it('« AAAA-MM » devient le premier jour du mois', () => {
    expect(periodeDuMois('2026-11')).toBe('2026-11-01')
    expect(periodeDuMois(' 2026-01 ')).toBe('2026-01-01')
  })
  it.each(['2026-13', '2026-00', '26-11', '2026-11-05', '', null, 202611, '1999-12'])('refuse %j', (mois) => {
    expect(periodeDuMois(mois)).toBeNull()
  })
  it('se lit en toutes lettres, en français et en portugais', () => {
    expect(moisLisible('2026-11-01', false)).toBe('novembre 2026')
    expect(moisLisible('2026-03', true)).toBe('março de 2026')
    expect(titreParDefaut('fiche_paie', '2026-11-01', false)).toBe('Fiche de paie — novembre 2026')
    expect(titreParDefaut('reglement', null, true)).toBe('Regulamento interno')
  })
})

describe('fiche ou entreprise', () => {
  it('« entreprise » et un identifiant de fiche sont les seules cibles', () => {
    expect(estCibleDocuments(DOSSIER_ENTREPRISE)).toBe(true)
    expect(estCibleDocuments(MEMBRE)).toBe(true)
    for (const v of ['Entreprise', 'tous', '', null, `${MEMBRE}/..`]) expect(estCibleDocuments(v)).toBe(false)
    expect(ficheDeLaCible(DOSSIER_ENTREPRISE)).toBeNull()
    expect(ficheDeLaCible(MEMBRE)).toBe(MEMBRE)
  })

  it('le formulaire accepte une fiche ou « entreprise », jamais autre chose', () => {
    expect(depotSchema.safeParse({ membreId: MEMBRE, categorie: 'fiche_paie' }).success).toBe(true)
    expect(depotSchema.safeParse({ membreId: DOSSIER_ENTREPRISE, categorie: 'reglement' }).success).toBe(true)
    expect(depotSchema.safeParse({ membreId: 'autre', categorie: 'reglement' }).success).toBe(false)
    expect(depotSchema.safeParse({ membreId: MEMBRE, categorie: 'salaire' }).success).toBe(false)
    // Caractère invisible (inversion du sens d'écriture) refusé dans un titre.
    expect(depotSchema.safeParse({ membreId: MEMBRE, categorie: 'autre', titre: 'Contrat\u202Efdp.exe' }).success).toBe(false)
  })

  it('les catégories de l’entreprise et celles d’une fiche ne se mêlent que par « Autre document »', () => {
    const communes = CATEGORIES_ENTREPRISE.filter(c => CATEGORIES_FICHE.includes(c))
    expect(communes).toEqual(['autre'])
    for (const c of [...CATEGORIES_ENTREPRISE, ...CATEGORIES_FICHE, ...CATEGORIES_DU_SALARIE]) expect(CATEGORIES_DOCUMENT).toContain(c)
    expect(CATEGORIES_FICHE).not.toContain('justificatif')
    for (const c of CATEGORIES_DOCUMENT) expect(LIBELLES_CATEGORIE[c].fr && LIBELLES_CATEGORIE[c].pt).toBeTruthy()
  })
})

describe('chemins de rangement', () => {
  it('range une pièce sous la société et la fiche, ou sous « entreprise »', () => {
    expect(cheminDuDocument(SOCIETE, MEMBRE, DOC, 'pdf')).toBe(`${SOCIETE}/${MEMBRE}/${DOC}.pdf`)
    expect(cheminDuDocument(SOCIETE, null, DOC, 'jpg')).toBe(`${SOCIETE}/entreprise/${DOC}.jpg`)
  })
  it('refuse un identifiant ou une extension hors liste', () => {
    expect(() => cheminDuDocument(SOCIETE, '../x', DOC, 'pdf')).toThrow()
    expect(() => cheminDuDocument('societe', MEMBRE, DOC, 'pdf')).toThrow()
    expect(() => cheminDuDocument(SOCIETE, MEMBRE, DOC, 'exe')).toThrow()
  })
  it('la garde avant signature n’accepte que le dossier attendu', () => {
    const chemin = `${SOCIETE}/${MEMBRE}/${DOC}.pdf`
    expect(cheminDeLaFiche(chemin, SOCIETE, MEMBRE)).toBe(true)
    expect(cheminDeLaFiche(chemin, AUTRE_SOCIETE, MEMBRE)).toBe(false)
    expect(cheminDeLaFiche(chemin, SOCIETE, AUTRE_MEMBRE)).toBe(false)
    // Un document de fiche n'est pas un document de l'entreprise, et inversement.
    expect(cheminDeLaFiche(chemin, SOCIETE, null)).toBe(false)
    expect(cheminDeLaFiche(`${SOCIETE}/entreprise/${DOC}.pdf`, SOCIETE, null)).toBe(true)
    expect(cheminDeLaFiche(`${SOCIETE}/entreprise/${DOC}.pdf`, SOCIETE, MEMBRE)).toBe(false)
    for (const mauvais of [`${SOCIETE}/${MEMBRE}/../${DOC}.pdf`, `${SOCIETE}/${MEMBRE}/x/${DOC}.pdf`, `${SOCIETE}\\${MEMBRE}\\${DOC}.pdf`, `${SOCIETE}/${MEMBRE}/${DOC}.exe`, 42]) {
      expect(cheminDeLaFiche(mauvais, SOCIETE, MEMBRE)).toBe(false)
    }
  })
  it('le nom du fichier perd son chemin et ses caractères invisibles', () => {
    expect(nomFichierPropre('C:\\Users\\x\\recibo\u200B novembro.pdf', 'pdf')).toBe('recibo novembro.pdf')
    expect(nomFichierPropre('', 'png')).toBe('document.png')
  })
})

describe('retrait', () => {
  it('la gestion retire tout ; le salarié seulement un justificatif qu’il a envoyé', () => {
    const salarie = { gestion: false, userId: 'compte-salarie' }
    expect(peutRetirer({ depose_par: 'compte-gerant', depose_par_salarie: false }, { gestion: true, userId: 'compte-gerant' })).toBe(true)
    expect(peutRetirer({ depose_par: 'compte-salarie', depose_par_salarie: true }, salarie)).toBe(true)
    expect(peutRetirer({ depose_par: 'compte-gerant', depose_par_salarie: false }, salarie)).toBe(false)
    expect(peutRetirer({ depose_par: 'autre-salarie', depose_par_salarie: true }, salarie)).toBe(false)
  })
})

describe('ordre et heures', () => {
  it('la fiche de paie la plus récente d’abord, puis le dépôt le plus récent', () => {
    const liste = [
      document({ id: 'a', periode: '2026-10-01' }),
      document({ id: 'b', periode: '2026-11-01' }),
      document({ id: 'c', periode: null, creeLe: '2026-12-03T00:00:00Z' }),
      document({ id: 'd', periode: null, creeLe: '2026-12-04T00:00:00Z' }),
    ]
    expect([...liste].sort(comparerDocuments).map(d => d.id)).toEqual(['b', 'a', 'd', 'c'])
  })

  it('compte les heures et les jours du mois ; un pointage ouvert n’est pas encore compté', () => {
    expect(heuresParMois([
      { date: '2026-11-03', heures_travaillees: 8, heure_depart: '17:00' },
      { date: '2026-11-03', heures_travaillees: 1.5, heure_depart: '19:00' },
      { date: '2026-11-04', heures_travaillees: '7.25', heure_depart: '16:00' },
      { date: '2026-11-05', heures_travaillees: 0, heure_depart: null },
      { date: '2026-12-01', heures_travaillees: 8, heure_depart: '17:00' },
      { date: 'invalide', heures_travaillees: 99, heure_depart: '17:00' },
    ])).toEqual([
      { mois: '2026-12', heures: 8, jours: 1, ouverts: 0 },
      { mois: '2026-11', heures: 16.75, jours: 3, ouverts: 1 },
    ])
  })
})

describe('archive « Tout télécharger »', () => {
  it('nomme chaque fichier par son titre, sans caractère interdit, unique dans son dossier', () => {
    const pris = new Set<string>()
    expect(nomDansArchive({ titre: 'Fiche de paie — novembre 2026', typeMime: 'application/pdf' }, pris)).toBe('Fiche de paie — novembre 2026.pdf')
    expect(nomDansArchive({ titre: 'fiche de paie — NOVEMBRE 2026', typeMime: 'application/pdf' }, pris)).toBe('fiche de paie — NOVEMBRE 2026 (2).pdf')
    expect(nomDansArchive({ titre: 'Contrat 1/2 : "CDI"', typeMime: 'image/jpeg' }, pris)).toBe('Contrat 1-2 - -CDI-.jpg')
    expect(nomDansArchive({ titre: '   ', typeMime: 'image/png' }, pris)).toBe('document.png')
  })
  it('range chaque document dans sa rubrique, ou dans « Documents de l’entreprise »', () => {
    expect(dossierDansArchive({ categorie: 'fiche_paie', membreId: MEMBRE }, false)).toBe('Fiches de paie')
    expect(dossierDansArchive({ categorie: 'avenant', membreId: MEMBRE }, true)).toBe('Contrato de trabalho')
    expect(dossierDansArchive({ categorie: 'autre', membreId: null }, false)).toBe('Documents de l’entreprise')
    expect(dossierDansArchive({ categorie: 'reglement', membreId: null }, true)).toBe('Documentos da empresa')
  })
  it('chaque catégorie d’une fiche a sa rubrique à l’écran', () => {
    for (const c of [...CATEGORIES_FICHE, ...CATEGORIES_DU_SALARIE]) {
      expect(RUBRIQUES_DOCUMENTS.filter(r => r.categories.includes(c))).toHaveLength(1)
    }
  })
})

describe('la migration 20261204 accepte exactement ce que le code écrit', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261204_documents_salaries_btp.sql'), 'utf8')
  const liste = (motif: RegExp) => {
    const trouve = motif.exec(sql)
    if (!trouve) throw new Error(`motif introuvable : ${motif}`)
    return [...trouve[1].matchAll(/'([^']+)'/g)].map(m => m[1]).sort()
  }

  it('catégories', () => {
    expect(liste(/categorie\s+TEXT NOT NULL CHECK \(categorie IN \(([^)]*)\)\)/)).toEqual([...CATEGORIES_DOCUMENT].sort())
  })
  it('catégories d’un document de l’entreprise', () => {
    expect(liste(/membre_id IS NOT NULL\s+OR \(categorie IN \(([^)]*)\)/)).toEqual([...CATEGORIES_ENTREPRISE].sort())
  })
  it('types de fichier, taille et seau', () => {
    expect(liste(/type_mime\s+TEXT NOT NULL CHECK \(type_mime IN \(([^)]*)\)\)/)).toEqual(Object.keys(TYPES_DOCUMENT).sort())
    expect(sql).toContain(`taille <= ${TAILLE_MAX_DOCUMENT}`)
    expect(sql).toMatch(new RegExp(`VALUES \\('documents-salaries', 'documents-salaries', false, ${TAILLE_MAX_DOCUMENT},`))
  })
  it('ni policy ni droit pour les sessions du navigateur', () => {
    expect(sql).not.toMatch(/CREATE POLICY/i)
    expect(sql).toContain('REVOKE ALL ON public.documents_salaries_btp FROM anon;')
    expect(sql).toContain('REVOKE ALL ON public.documents_salaries_btp FROM authenticated;')
  })
})

describe('messages et droits affichés', () => {
  // Chaque refus que les routes rendent et que l'écran peut montrer a son message, en français et en portugais.
  const routes = [
    'app/api/btp/documents-salaries/route.ts',
    'app/api/btp/documents-salaries/[id]/route.ts',
    'app/api/btp/espace-salarie/route.ts',
    'lib/btp/documents-salaries-serveur.ts',
  ].map(f => readFileSync(join(process.cwd(), f), 'utf8')).join('\n')
  const codes = [...new Set([...routes.matchAll(/refus\(\d+, '([a-z_]+)'\)/g)].map(m => m[1]))]
  // Codes d'un appel mal formé (l'écran ne les envoie jamais) : le message général suffit.
  const TECHNIQUES = new Set(['membre_invalide', 'document_invalide', 'formulaire_invalide', 'chemin_invalide', 'erreur_serveur'])

  it.each(codes.filter(c => !TECHNIQUES.has(c)))('« %s » a un message', (code) => {
    const general = messageDocumentsSalaries('code-inconnu', false)
    expect(messageDocumentsSalaries(code, false)).not.toBe(general)
    expect(messageDocumentsSalaries(code, true)).not.toBe(messageDocumentsSalaries('code-inconnu', true))
  })

  it('chaque droit cite son texte, et chaque pays a son propre contenu', () => {
    const pt = droitsDuPays('PT')
    const fr = droitsDuPays('FR')
    expect(pt).not.toBe(fr)
    for (const droits of [pt, fr]) {
      expect(droits.rubriques.length).toBeGreaterThan(0)
      for (const r of droits.rubriques) for (const regle of r.regles) expect(regle.source.trim()).not.toBe('')
      for (const lien of droits.liens) expect(lien.url).toMatch(/^https:\/\//)
    }
    expect(pt.avertissement).toContain('Código do Trabalho')
    expect(fr.avertissement).toContain('Code du travail')
  })
})
