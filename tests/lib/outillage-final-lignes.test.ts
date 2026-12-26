/** Ce que l'écran Outils et véhicules du design final calcule avant d'afficher (components/dashboard/final/outillage/lignes). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  VERIFICATIONS_LUES_AU_PLUS, aReparer, avecNomsCourts, bilanDe, derniereVerificationDe, etatAffiche, jourDeLaVerification, jourEcrit, lieuDeLOutil, lieuDisparu,
  nomDuGroupe, presentsA, quandVerifiee, repartitionParLieu, reponsesPossibles, titreDuChantier, tonDuBilan, type Lieux,
} from '@/components/dashboard/final/outillage/lignes'
import type { EtatVerification } from '@/lib/btp/outillage-regles'
import { AU_DEPOT, DANS_VIATURA, EN_PANNE, LOT, OBRA_A, OBRA_B, POINT, VIATURA, contexteDeLaGestion, element, ligneVerifiee, verification } from '../helpers/outillage'

const lieuxDe = (contexte = contexteDeLaGestion()): Lieux => ({ contexte, parId: new Map(contexte.outils.map((o) => [o.id, o])), isPt: true })
const droites = (texte: string) => texte.replaceAll('\u00a0', ' ')

describe('état de la vérification', () => {
  it.each<[EtatVerification, string, string, string]>([
    ['faite', 'Vérifiée', 'Verificada', 'ok'],
    ['a_faire', "À vérifier aujourd'hui", 'A verificar hoje', 'warn'],
    ['en_retard', 'En retard', 'Em atraso', 'bad'],
    ['prochaine', 'Prochaine : ven. 04/12', 'Próxima: sex. 04/12', 'info'],
    ['sans_outils', 'Aucun outil enregistré', 'Sem ferramentas registadas', 'mute'],
  ])('%s', (etat, fr, pt, ton) => {
    expect(droites(etatAffiche(etat, '2026-11-27', false).texte)).toBe(fr)
    expect(etatAffiche(etat, '2026-11-27', true)).toEqual({ texte: pt, ton })
  })

  it('le bilan accorde les mots', () => {
    const cas = [[0, 0], [1, 0], [2, 1]].map(([manquants, enPanne]) => [false, true].map((isPt) => bilanDe({ manquants, enPanne, lignes: [1] }, isPt)))
    expect(cas).toEqual([['Tout est présent', 'Tudo presente'], ['1 manquant', '1 em falta'], ['2 manquants · 1 en panne', '2 em falta · 1 avariada']])
  })

  it('sans aucun outil vérifié, ne dit pas que tout est présent', () => {
    const vide = { manquants: 0, enPanne: 0, lignes: [] }
    expect([bilanDe(vide, false), bilanDe(vide, true), tonDuBilan(vide)]).toEqual(['Aucun outil enregistré', 'Sem ferramentas registadas', 'mute'])
    expect([bilanDe({ ...vide, manquants: 2 }, false), tonDuBilan({ ...vide, manquants: 2 })]).toEqual(['2 manquants', 'bad'])
    expect([tonDuBilan({ ...vide, lignes: [1] }), tonDuBilan({ manquants: 0, enPanne: 1, lignes: [1] })]).toEqual(['ok', 'bad'])
  })

  it('les réponses gardées : celles qui dépassent la quantité, ou d’un outil parti, ne comptent plus', () => {
    const reponse = (presents: number | null) => ({ presents, enPanne: true, remarque: 'x' })
    const gardees = { a: reponse(4), b: reponse(2), c: reponse(null), parti: reponse(1) }
    expect(reponsesPossibles(gardees, [element('a', 'A', { quantite: 3 }), element('b', 'B', { quantite: 2 }), element('c', 'C'), element('d', 'D')])).toEqual(
      { a: reponse(null), b: reponse(2), c: reponse(null) })
  })

  it('le nombre de vérifications lues est celui du serveur', () => {
    const serveur = readFileSync('app/api/btp/outillage/route.ts', 'utf8')
    expect(serveur).toContain(`const MAX_VERIFICATIONS = ${VERIFICATIONS_LUES_AU_PLUS}\n`)
  })

  it('la dernière vérification : celle du vendredi en cours, sinon la plus récente lue', () => {
    const contexte = contexteDeLaGestion({ verifications: [verification({ id: 'v2', chantierId: OBRA_B }), verification(), verification({ id: 'v0' })] })
    expect(derniereVerificationDe(OBRA_A, contexte)?.id).toBe('v1')
    contexte.chantiers[0].derniere = verification({ id: 'v9' })
    expect(derniereVerificationDe(OBRA_A, contexte)?.id).toBe('v9')
    expect(derniereVerificationDe('inconnu', contexte)).toBeUndefined()
  })

  it('une date illisible ne casse rien', () => {
    expect([jourDeLaVerification('', true), quandVerifiee('demain', true), jourEcrit('2026-13-45'), jourEcrit('')]).toEqual(['', '—', '—', '—'])
    expect([jourDeLaVerification('2026-11-27T10:00:00Z', false), jourDeLaVerification('2026-11-27T10:00:00Z', true), jourEcrit('2026-11-27')]).toEqual(['Ven 27/11', 'Sex 27/11', '27/11/2026'])
  })
})

describe('noms des chantiers', () => {
  const lieu = (id: string, titre: string, client: string) => ({ id, titre, client, statut: 'En cours' })
  const titres = (...lieux: ReturnType<typeof lieu>[]) => avecNomsCourts(contexteDeLaGestion({ lieux })).lieux.map(({ titre }) => titre)

  it('le nom court suffit quand le client le précède', () => {
    expect(titres(lieu('a', 'Telhado · Rua Um', 'Cliente Um'), lieu('b', 'Muro · Rua Dois', ''))).toEqual(['Telhado', 'Muro · Rua Dois'])
  })
  it('deux chantiers que le nom court confondrait gardent leur nom entier', () => {
    expect(titres(lieu('a', 'Telhado · Bloco A', 'Cliente Um'), lieu('b', 'Telhado · Bloco B', 'Cliente Um'))).toEqual(['Telhado · Bloco A', 'Telhado · Bloco B'])
  })
  it('un chantier sans nom le dit', () => {
    expect([titreDuChantier('', false), titreDuChantier('', true), titreDuChantier('Obra', true)]).toEqual(['Chantier sans nom', 'Obra sem nome', 'Obra'])
  })
})

describe('où est le matériel', () => {
  it('un outil dans un véhicule : le véhicule, puis où il est', () => {
    const lieux = lieuxDe()
    const lieuDe = (id: string) => lieuDeLOutil(lieux.parId.get(id)!, lieux)
    expect(lieuDe(DANS_VIATURA)).toEqual({ nom: 'Carrinha Um', vehiculeA: 'Cliente Um · Obra Alfa' })
    expect(lieuDe(AU_DEPOT)).toEqual({ nom: 'Armazém', vehiculeA: undefined })
    expect(lieuDeLOutil(lieux.parId.get(AU_DEPOT)!, { ...lieux, isPt: false }).nom).toBe('Entrepôt')
  })

  it('compte les outils en unités, contenu des véhicules compris, et les véhicules à part', () => {
    const lieux = lieuxDe()
    expect(presentsA({ type: 'chantier', id: OBRA_A }, lieux)).toEqual({ unites: 6, vehicules: 1 })
    expect(presentsA({ type: 'point', id: POINT }, lieux)).toEqual({ unites: 1, vehicules: 0 })
    expect(presentsA({ type: 'viatura', id: VIATURA }, lieux)).toEqual({ unites: 1, vehicules: 0 })
  })

  it('répartit les unités par type de lieu, dans un ordre fixe', () => {
    const outils = contexteDeLaGestion().outils.filter(({ type }) => type === 'outil')
    expect([...repartitionParLieu(outils)]).toEqual([['chantier', 5], ['depot', 1], ['viatura', 1], ['point', 1]])
  })
})

describe('lieu supprimé entre-temps', () => {
  it.each([['', undefined], ['depot', undefined], [`chantier:${OBRA_A}`, undefined], [`point:${POINT}`, undefined], [`viatura:${VIATURA}`, undefined],
    ['chantier:parti', 'chantier'], ['point:parti', 'point'], ['viatura:parti', 'viatura']])('%s', (valeur, type) => {
    expect(lieuDisparu(valeur, lieuxDe())?.type).toBe(type)
  })
})

describe('à réparer', () => {
  it('la fiche en panne, et la panne signalée à la dernière vérification seulement', () => {
    const recente = verification({ vendredi: '2026-11-20', lignes: [ligneVerifiee(LOT, 'Escoras', { enPanne: true }), ligneVerifiee(AU_DEPOT, 'Martelo')] })
    const ancienne = verification({ id: 'v0', vendredi: '2026-11-13', lignes: [ligneVerifiee(AU_DEPOT, 'Martelo', { enPanne: true })] })
    const trouves = aReparer(contexteDeLaGestion({ verifications: [recente, ancienne] }))
    expect(trouves.map(({ element: { id }, signalee }) => [id, signalee])).toEqual([[EN_PANNE, undefined], [LOT, '2026-11-20']])
  })
  it('rien en panne', () => {
    expect(aReparer(contexteDeLaGestion({ outils: [element(LOT, 'Escoras')] }))).toEqual([])
  })
})

it('trois catégories ont un nom propre au design final, en français seulement', () => {
  expect([nomDuGroupe('main', false), nomDuGroupe('electroportatif', false), nomDuGroupe('machines', false)]).toEqual(['Outils à main', 'Outils électriques', 'Machines et équipements'])
  expect([nomDuGroupe('main', true), nomDuGroupe('securite', false)]).toEqual(['Ferramentas de mão', 'Sécurité et EPI'])
})
