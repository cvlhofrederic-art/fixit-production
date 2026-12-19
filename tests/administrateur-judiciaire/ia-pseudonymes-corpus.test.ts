import { describe, expect, it } from 'vitest'
import {
  AU_MILIEU,
  FICHES,
  HOMONYMES,
  INTACTS,
  LIMITES,
  NOMS_CORPUS,
  PLACES,
  formesDe,
  pseudonymesDans,
  secretsDans,
  serrer,
} from './corpus-pseudonymes'
import { contientNomComplet, creerRepertoireNoms, pseudonymiserAvecRepertoire } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Corpus d'invariants, module pur (cf. corpus-pseudonymes.ts). Les adresses e-mail sont masquées par la couche d'envoi :
 * elles sont lues par ia-envoi-corpus.test.tsx.
 */

const repertoire = creerRepertoireNoms(NOMS_CORPUS)
const lire = (message: string) => pseudonymiserAvecRepertoire({ message }, repertoire)

describe('corpus des pseudonymes — module pur', () => {
  const debut = performance.now()
  let cas = 0

  it.each(FICHES.map((fiche) => [fiche.nom, fiche] as const))('%s : chaque forme, à chaque place (I1, I2, I4) et en clé d’objet', (_nom, fiche) => {
    const echecs: string[] = []
    for (const forme of formesDe(fiche).filter(({ email }) => !email)) {
      for (const [place, phrase] of PLACES) {
        cas += 1
        const texte = phrase(forme.texte)
        const { donnees, retablir } = lire(texte)
        const fuite = secretsDans(fiche, donnees.message).length > 0
        const vu = contientNomComplet(repertoire, donnees)
        const enCle = contientNomComplet(repertoire, { [texte]: 1 })
        const ou = `${forme.libelle}, ${place} : « ${texte} » → « ${donnees.message} »`
        if (forme.limite) {
          // Limite attendue : la forme part en clair, sans blocage. Une limite levée doit sortir de la table.
          if (!fuite || vu || enCle) echecs.push(`limite ${forme.limite} qui n'en est plus une — ${ou}`)
          continue
        }
        if (fuite) echecs.push(`I1, ni remplacé${vu ? '' : ' ni bloqué'} — ${ou}`)
        if (vu) echecs.push(`I4, bloqué après remplacement — ${ou}`)
        if (!enCle) echecs.push(`I1, clé d'objet non vue par le contrôle final — ${ou}`)
        if (!serrer(retablir(donnees.message)).includes(serrer(fiche.nom))) echecs.push(`I2, « ${retablir(donnees.message)} » — ${ou}`)
      }
    }
    expect(echecs).toEqual([])
  })

  it('I3 : chaque fiche a son pseudonyme, quelles que soient la casse et la jointure ; il rend son nom', () => {
    const jointures = [' ', '-', '_', '.']
    const casses = [(t: string) => t, (t: string) => t.toUpperCase(), (t: string) => t.toLowerCase()]
    for (const jointure of jointures) {
      for (const casse of casses) {
        const segments = FICHES.map((fiche) => AU_MILIEU(casse(fiche.graphies[0].join(jointure))))
        const { donnees, retablir } = lire(segments.join('\n'))
        const pseudonymes = donnees.message.split('\n').map(pseudonymesDans)
        expect(pseudonymes.map((liste) => liste.length), donnees.message).toEqual(FICHES.map(() => 1))
        expect(new Set(pseudonymes.flat()).size).toBe(FICHES.length)
        expect(pseudonymes.map(([pseudonyme]) => retablir(pseudonyme))).toEqual(FICHES.map(({ nom }) => nom))
      }
    }
  })

  it('I3 : le nom exact d’une fiche n’est jamais pris par la variante d’une autre, dans les deux ordres', () => {
    const vide = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
    for (const { role, noms } of HOMONYMES) {
      for (const ordre of [noms, [noms[1], noms[0]]]) {
        const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: `${noms[0]} doit 10 € ; ${noms[1]} doit 20 €` }, creerRepertoireNoms({ ...vide, [role]: ordre }))
        const [a, b] = pseudonymesDans(donnees.message)
        expect(a, `${ordre.join(' | ')} : ${donnees.message}`).not.toBe(b)
        expect([retablir(a), retablir(b)]).toEqual(noms)
      }
    }
  })

  it('I5 : noms protégés et mots courants intacts', () => {
    for (const texte of INTACTS) {
      expect(lire(texte).donnees.message).toBe(texte)
      expect(contientNomComplet(repertoire, { texte })).toBe(false)
    }
  })

  it.each(LIMITES.map((limite) => [limite.limite, limite.quoi, limite] as const))('limite attendue %s — %s', (_numero, _quoi, { texte, envoye }) => {
    const { donnees } = lire(texte)
    expect(donnees.message).toBe(envoye)
    expect(contientNomComplet(repertoire, donnees)).toBe(false)
  })

  it('durée : le corpus du module tient en quelques secondes', () => {
    const duree = performance.now() - debut
    console.info(`[corpus des pseudonymes, module pur] ${cas} cas en ${Math.round(duree)} ms`)
    expect(cas).toBeGreaterThan(5000)
    expect(duree).toBeLessThan(5000)
  })
})
