/** Réponse de l'analyse d'un dossier d'appel d'offres (lib/btp/resultat-dce.ts) : ce qui se montre, quelle que soit sa forme. */
import { describe, expect, it } from 'vitest'
import { lireResultat, SECTIONS_DU_RESULTAT, type SectionDuResultat } from '@/lib/btp/resultat-dce'

const puces = (result: unknown, cle: SectionDuResultat, isPt = false) => lireResultat(result, isPt).sections.find((section) => section.cle === cle)?.puces
const noteDe = (noteGlobale: unknown) => lireResultat({ scoring: { noteGlobale } }, false).note
const probabiliteDe = (probabiliteGain: unknown) => lireResultat({ scoring: { probabiliteGain } }, false).probabilite

/** La forme demandée à l'assistant (consigne de app/api/dce-analyse/route.ts). */
const COMPLETE = {
  checklistPreDepot: { items: [{ categorie: 'Dépôt', element: 'Offre signée', obligatoire: true, statut: 'à_vérifier' }, { categorie: 'Prix', element: 'Bordereau rempli', obligatoire: 'oui' }] },
  analyseMarche: {
    nature: 'travaux', localisation: 'Ville A', complexite: 'moyenne', risquesPrincipaux: ['Délai court', 'Accès étroit'],
    criteresProbables: [{ critere: 'Prix', ponderationEstimee: '40 %' }], analyse: 'Projet simple.',
  },
  exigencesAdministratives: {
    documentsObligatoires: ['DC1'], certifications: ['Qualification exemple'], delais: { remise: '2030-01-08', validiteOffre: '90 jours', executionEstimee: '5 mois' },
    garanties: { type: 'Retenue', montant: '5 %', duree: '1 an' }, pointsVigilance: ['Visite obligatoire'],
  },
  strategieReponse: { axeTechnique: 'Équipe dédiée', axePrix: 'Prix moyen', axeDelais: 'Démarrage rapide', recommandations: ['Citer trois références'] },
  memoireTechnique: { sections: [{ titre: 'Planning', contenu: 'Par lot', pointsCles: ['jalons', 'marges'] }] },
  analyseFinanciere: { coherenceBPU: 'Cohérent', anomaliesPrix: ['Lot 2 trop bas'], margeRecommandee: '12 %', optimisations: ['Achats groupés'], risquesFinanciers: ['Hausse des matériaux'] },
  sousTraitance: { lotsAExternaliser: ['Échafaudage'], justification: 'Hors métier', documentRequis: 'DC4', precautions: ['Vérifier les assurances'] },
  scoring: { noteGlobale: 66, probabiliteGain: '48 %', forces: ['Références'], faiblesses: ['Effectif'], actionsAmelioratrices: ['Joindre des photos'] },
}

describe('réponse complète', () => {
  it('huit sections, toujours dans le même ordre, avec le mot qui explique chaque puce', () => {
    const lu = lireResultat(COMPLETE, false)
    expect(lu.sections.map(({ cle }) => cle)).toEqual(SECTIONS_DU_RESULTAT)
    expect(lu.note).toBe(66)
    expect(lu.probabilite).toEqual({ texte: '48 %', part: 48 })
    expect(puces(COMPLETE, 'analyseMarche')).toEqual([
      'Nature : travaux', 'Localisation : Ville A', 'Complexité : moyenne', 'Risque : Délai court', 'Risque : Accès étroit', 'Critère probable : Prix, 40 %', 'Projet simple.',
    ])
    expect(puces(COMPLETE, 'exigencesAdministratives')).toEqual([
      'DC1', 'Certification : Qualification exemple', 'Remise : 08/01/2030', "Validité de l'offre : 90 jours", 'Exécution estimée : 5 mois', 'Garantie : Retenue, 5 %, 1 an',
      'À surveiller : Visite obligatoire',
    ])
    expect(puces(COMPLETE, 'strategieReponse')).toEqual(['Technique : Équipe dédiée', 'Prix : Prix moyen', 'Délais : Démarrage rapide', 'Citer trois références'])
    expect(puces(COMPLETE, 'memoireTechnique')).toEqual(['Planning : Par lot · jalons, marges'])
    expect(puces(COMPLETE, 'analyseFinanciere')).toEqual([
      'Prix unitaires : Cohérent', 'Prix à vérifier : Lot 2 trop bas', 'Marge recommandée : 12 %', 'Achats groupés', 'Risque financier : Hausse des matériaux'])
    expect(puces(COMPLETE, 'sousTraitance')).toEqual(['À sous-traiter : Échafaudage', 'Hors métier', 'Document requis : DC4', 'Précaution : Vérifier les assurances'])
  })

  it('sans les repères internes de la liste de contrôle, ni les notes déjà dans leur carte', () => {
    expect(puces(COMPLETE, 'checklistPreDepot')).toEqual(['Dépôt : Offre signée', 'Prix : Bordereau rempli'])
    expect(puces(COMPLETE, 'scoring')).toEqual(['Point fort : Références', 'Point faible : Effectif', 'À améliorer : Joindre des photos'])
  })

  it.each([['faible', 'baixa'], ['Moyenne', 'média'], ['élevée', 'elevada'], ['très élevée', 'muito elevada'], ['média', 'média']])('complexité « %s », imposée en français par la consigne : « %s » en portugais', (ecrite, lue) => {
    expect(puces({ analyseMarche: { complexite: ecrite } }, 'analyseMarche', true)).toEqual([`Complexidade: ${lue}`])
  })

  it('en portugais, les mots ajoutés aussi, sans espace avant les deux-points', () => {
    expect(puces(COMPLETE, 'scoring', true)).toEqual(['Ponto forte: Références', 'Ponto fraco: Effectif', 'A melhorar: Joindre des photos'])
    expect(puces(COMPLETE, 'memoireTechnique', true)).toEqual(['Planning: Par lot · jalons, marges'])
  })
})

describe("réponse d'une autre forme", () => {
  it.each([null, undefined, 'texte', 12, [], [1, 2], {}, { autre: 'section' }, { analyseMarche: null, scoring: [] }])('rien à montrer dans %j', (result) => {
    expect(lireResultat(result, false)).toEqual({ note: null, probabilite: null, sections: [] })
  })

  it('un texte à la place des champs : une puce par ligne, sans son tiret', () => {
    expect(puces({ analyseMarche: '- Un\n\n• Deux\n* Trois' }, 'analyseMarche')).toEqual(['Un', 'Deux', 'Trois'])
  })

  it('un nombre négatif garde son signe ; le gras de l\'assistant ne se voit pas', () => {
    expect(puces({ analyseMarche: ['-5 % sur le lot 2', '**Prix** : 40 %', '– Trois'] }, 'analyseMarche')).toEqual(['-5 % sur le lot 2', 'Prix : 40 %', 'Trois'])
  })

  it('valeurs vides, nulles ou illisibles : elles disparaissent', () => {
    expect(puces({ analyseMarche: [null, '', '  ', true, Number.NaN, 1.5, 'Vu'] }, 'analyseMarche')).toEqual(['1,5', 'Vu'])
    expect(puces({ analyseMarche: { nature: '', risquesPrincipaux: [null, ''] } }, 'analyseMarche')).toBeUndefined()
  })

  it('un champ inconnu garde son contenu, un objet sans fin ne bloque pas', () => {
    expect(puces({ analyseMarche: { nouveauChamp: 'Utile' } }, 'analyseMarche')).toEqual(['Utile'])
    const sansFin: Record<string, unknown> = { nature: 'travaux' }
    sansFin.suite = sansFin
    expect(puces({ analyseMarche: sansFin }, 'analyseMarche')?.[0]).toBe('Nature : travaux')
  })
})

describe('notes', () => {
  it.each([[66, 66], [65.6, 66], ['66', 66], ['66/100', 66], [' 66,5 / 100 ', 66], ['66 %', 66], [0, 0], [100, 100]])('note %j : %j', (ecrite, lue) => {
    expect(noteDe(ecrite)).toBe(lue)
  })

  it('une note illisible ou hors de 100 se lit en puce, jamais en carte', () => {
    expect(noteDe('7/10')).toBeNull()
    expect(noteDe(140)).toBeNull()
    expect(noteDe(-3)).toBeNull()
    expect(puces({ scoring: { noteGlobale: '7/10' } }, 'scoring')).toEqual(['Note globale : 7/10'])
  })

  it('probabilité : le texte tel quel ; une barre seulement pour un nombre unique', () => {
    expect(probabiliteDe(62)).toEqual({ texte: '62 %', part: 62 })
    expect(probabiliteDe('40 à 50 %')).toEqual({ texte: '40 à 50 %', part: null })
    expect(probabiliteDe('élevée')).toEqual({ texte: 'élevée', part: null })
    expect(probabiliteDe('250 %')).toEqual({ texte: '250 %', part: null })
    expect(probabiliteDe('')).toBeNull()
  })

  it.each(['Élevée si le prix baisse de 5 %', 'Bonne, avec 3 concurrents'])('« %s » : ce nombre n\'est pas la probabilité', (texte) => {
    expect(probabiliteDe(texte)).toBeNull()
    expect(puces({ scoring: { probabiliteGain: texte } }, 'scoring')).toEqual([`Probabilité : ${texte}`])
  })

  it('un nombre court d\'autre chose reste un texte, sans barre', () => {
    expect(probabiliteDe('3 concurrents')).toEqual({ texte: '3 concurrents', part: null })
  })

  it('probabilité longuement expliquée : son nombre en carte, son texte en puce', () => {
    const texte = '48 % si le dossier est complet'
    expect(probabiliteDe(texte)).toEqual({ texte: '48 %', part: 48 })
    expect(puces({ scoring: { probabiliteGain: texte } }, 'scoring')).toEqual([`Probabilité : ${texte}`])
    expect(probabiliteDe('entre 40 et 50 %, selon le prix')).toBeNull()
    expect(probabiliteDe('Environ 48 %, si le dossier est complet')).toEqual({ texte: '48 %', part: 48 })
  })
})
