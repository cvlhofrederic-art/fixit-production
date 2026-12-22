import { describe, expect, it } from 'vitest'
import { bloque, motsEnCause } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import { creerRepertoireNoms, type NomsConnus } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Contrôle final qui bloque (décision du 19/12/2026, « bloquer si doute ») : lecture indépendante du remplacement.
 * Données fictives seulement.
 */

const NOMS: NomsConnus = {
  coproprietaires: ['Ondine Kervaliec', 'Jean Duffour', 'Minh Le', 'Anne Le', 'Basile Roc', 'Pierre Morlaix', 'Pierre de Kerlan'],
  prestataires: ['Atelier Brumaire SARL', 'A.B.C. Plomberie', 'L’Atelier du Zinc', 'Net Hall Propreté', 'Sécurité Incendie 92'],
  personnes: ['Solène Arzhuraz'],
  complets: [{ role: 'Copropriétaire', nom: 'SCI Les Tilleuls' }, { role: 'Personne', nom: 'TREVOUX YANNIG' }, { role: 'Personne', nom: 'TOTAL' }],
  proteges: ['Résidence Roc-sur-Mer', 'Résidence Les Tilleuls', 'Morlaix', 'Tribunal judiciaire de Morlaix'],
}
const repertoire = creerRepertoireNoms(NOMS)
const lus = (valeur: unknown) => motsEnCause(repertoire, valeur)
const refuse = (valeur: unknown) => lus(valeur).some(bloque)
const mots = (valeur: unknown) => lus(valeur).filter(bloque).map(({ mot }) => mot)

describe('contrôle final de l’envoi à l’IA', () => {
  it('mot distinctif d’un nom connu : bloque, en toute casse, avec ou sans accents, et rend le mot tel qu’il est enregistré', () => {
    for (const texte of ['Relance Kervaliec', 'relance kervaliec', 'RELANCE KERVALIEC', 'vu arzhuraz', 'Solene a appelé', 'M. Trevoux a payé', 'SCI Tilleuls']) {
      expect(refuse({ message: texte }), texte).toBe(true)
    }
    expect(mots({ message: 'solene puis KERVALIEC' })).toEqual(['Solène', 'Kervaliec'])
  })

  it('à travers tous les séparateurs, encodés compris, les balises en toute casse, les ligatures et les caractères invisibles', () => {
    const formes = [
      '2026-12-Kervaliec.pdf', 'Facture_kervaliec', 'x%20kervaliec%2Cy', 'x&nbsp;kervaliec', 'x<BR>kervaliec</P>', '<Kervaliec>', 'ker\u00ADvaliec', 'Du\uFB00our',
      'Sol&egrave;ne', 'Sol%C3%A8ne', String.raw`vu\nkervaliec`, String.raw`vu\tkervaliec`, String.raw`Sol\u00e8ne`, 'Relance de Ker-\nvaliec envoyée',
      'ondine\u4E2Dkervaliec', 'x%2520kervaliec', 'Ｋｅｒｖａｌｉｅｃ',
    ]
    for (const texte of formes) expect(refuse({ message: texte }), texte).toBe(true)
  })

  it('nom collé à d’autres lettres : coupe à la majuscule, mots d’un même nom collés', () => {
    for (const texte of ['FactureKervaliec.pdf', 'ondinekervaliec', 'kervaliecondine', 'leminh', 'ondine\u20DDkervaliec']) expect(refuse({ message: texte }), texte).toBe(true)
    // Limite écrite : nom collé en minuscules à un mot qui n'est pas du même nom.
    expect(refuse({ message: 'facturekervaliec' })).toBe(false)
  })

  it('suite de deux mots d’un nom, en tout ordre : bloque même si aucun des deux ne bloque seul', () => {
    for (const texte of ['anne le', 'Le, Anne', 'pierre / morlaix', 'Morlaix. Pierre']) expect(refuse({ message: texte }), texte).toBe(true)
    expect(lus({ message: 'vu Anne puis le lot' }).some(bloque)).toBe(false)
  })

  it('mots neutres, particules, prénoms courants et mots de métier : ne bloquent pas seuls', () => {
    for (const texte of ['le lot de la cave', 'une pierre de taille', 'Jean a appelé', 'devis de plomberie', 'l’atelier du plombier', 'SCI et SARL', 'un jean et une pierre']) {
      expect(refuse({ message: texte }), texte).toBe(false)
    }
    // Le prénom courant est signalé à part, pour la mesure (point à valider) : il ne bloque pas.
    expect(lus({ message: 'Jean a appelé' })).toEqual([{ mot: 'Jean', regle: 'prénom' }])
  })

  it('raison sociale : son seul mot propre bloque ; si elle en a plusieurs, il en faut deux voisins ; deux mots de métier sont du texte ordinaire', () => {
    for (const texte of ['Brumaire a livré', 'couverture en zinc', 'devis ABC', 'Net Hall a nettoyé', 'hall, net']) expect(refuse({ message: texte }), texte).toBe(true)
    for (const texte of ['Hall d’entrée (RDC)', 'prix net', 'contrôle sécurité incendie', 'atelier de plomberie']) expect(refuse({ message: texte }), texte).toBe(false)
    // Source « nom complet seulement » sans forme juridique : un mot seul ne bloque pas, deux mots voisins si.
    for (const texte of ['virement trevoux', 'Total des charges : 1 200 €', 'TOTAL HT']) expect(refuse({ message: texte }), texte).toBe(false)
    for (const texte of ['virement yannig trevoux', 'TREVOUX-YANNIG']) expect(refuse({ message: texte }), texte).toBe(true)
    // Signalé pour la mesure, sans bloquer.
    expect(lus({ message: 'Hall d’entrée' })).toEqual([{ mot: 'Hall', regle: 'mot', secondaire: true }])
  })

  it('nom protégé cité en entier (copropriété avec ou sans « Résidence », mot composé, ville, tribunal) : ne bloque pas', () => {
    for (const texte of ['Résidence Roc-sur-Mer : fuite', 'à Roc-sur-Mer jeudi', 'DEVIS ROC SUR MER', 'élaguer les tilleuls', 'des tilleuls', 'Résidence Les Tilleuls', 'audience à Morlaix', 'Tribunal judiciaire de Morlaix']) {
      expect(refuse({ message: texte }), texte).toBe(false)
    }
    // Hors de son nom protégé, le mot est celui d'une personne : doute, donc refus.
    for (const texte of ['un roc', 'Roc a payé', 'sur la mer, un roc']) expect(refuse({ message: texte }), texte).toBe(true)
  })

  it('lit toutes les chaînes et toutes les clés d’objet, à toute profondeur ; ignore les jetons de masquage', () => {
    expect(refuse({ contexte: { notes: [{ libelle: 'x', sous: { Kervaliec: 1 } }] } })).toBe(true)
    expect(refuse({ historique: [{ role: 'user', content: 'ok' }, { role: 'assistant', content: 'voir Arzhuraz' }] })).toBe(true)
    const zinc = creerRepertoireNoms({ ...NOMS, prestataires: ['EDF'] })
    expect(motsEnCause(zinc, { message: 'Écrire à <email:3edf9a01>' })).toEqual([])
  })

  it('un texte sans nom connu ne donne rien', () => {
    expect(lus({ message: 'Copropriétaire 1 doit 300 € ; Prestataire 2 a livré ; Personne 3 a écrit le 12/03.', nomFichier: 'Pièce 1.pdf' })).toEqual([])
  })
})
