// Agents IA du design final : ce que l'écran présente à part dans une réponse, et les écrans qu'elle cite.
import { describe, expect, it } from 'vitest'
import { ecransCites, type EcranDuMenu } from '@/components/dashboard/final/agentes/ecransCites'
import { lireReponse, sansMarques, texteACopier } from '@/components/dashboard/final/agentes/reponse'

const genres = (texte: string, juridique = false) => lireReponse(texte, juridique).map(({ genre }) => genre)
const PROSE = 'Une phrase de courrier qui explique la situation du chantier au client. '.repeat(10)

describe('e-mail', () => {
  it('de la ligne d’objet au trait de séparation ; le texte autour reste du texte', () => {
    const texte = 'Voici le message :\n\n---\n\n**Objet :** Suite de notre visite\n\nBonjour **Madame**,\n\nTexte.\n\n---\n\nComplétez les crochets.'
    expect(lireReponse(texte, false)).toEqual([
      { genre: 'texte', texte: 'Voici le message :' },
      { genre: 'e-mail', objet: 'Objet : Suite de notre visite', corps: 'Bonjour Madame,\n\nTexte.' },
      { genre: 'texte', texte: 'Complétez les crochets.' },
    ])
  })

  it.each([
    ['**Objet : Relance**', 'Objet : Relance'], ['### Objet : Relance', 'Objet : Relance'], ['Objet\u00a0: Relance', 'Objet : Relance'],
    ['**Assunto:** Obra', 'Assunto: Obra'], ['assunto : Obra', 'Assunto: Obra'],
  ])('ligne « %s »', (ligne, objet) => {
    expect(lireReponse(`${ligne}\n\nCorps.`, false)).toEqual([{ genre: 'e-mail', objet, corps: 'Corps.' }])
  })

  it('deux versions : deux e-mails', () => {
    expect(genres('Objet : A\n\nUn.\n\nObjet : B\n\nDeux.')).toEqual(['e-mail', 'e-mail'])
  })

  it('entre ``` : c’est l’e-mail qui se copie, pas le bloc', () => {
    expect(genres('Voici :\n```\nAssunto: Obra\n\nBom dia,\n```\nFim.')).toEqual(['texte', 'e-mail', 'texte'])
  })

  it('un objet sans corps, ou le mot au milieu d’une phrase : du texte', () => {
    expect(genres('Objet : à préciser')).toEqual(['texte'])
    expect(genres('Quel est l’objet : une relance ?\nDites-le-moi.')).toEqual(['texte'])
  })

  it('copie : l’objet, une ligne vide, le corps', () => {
    expect(lireReponse('Objet : A\nBonjour,\n\n- un', false).map((morceau) => texteACopier(morceau))).toEqual(['Objet : A\n\nBonjour,\n\n- un'])
  })
})

describe('document', () => {
  it('bloc entre ```, même jamais refermé ; un bloc vide disparaît', () => {
    expect(lireReponse('```txt\nLigne 1\nLigne 2', false)).toEqual([{ genre: 'document', titre: '', corps: 'Ligne 1\nLigne 2' }])
    expect(genres('Avant\n```\n\n```')).toEqual(['texte'])
  })

  it('un seul titre suivi d’un long texte', () => {
    const [avant, document] = lireReponse(`Voici :\n\n## Compte rendu\n\n${PROSE}`, false)
    expect(avant).toEqual({ genre: 'texte', texte: 'Voici :' })
    expect(document).toEqual({ genre: 'document', titre: 'Compte rendu', corps: PROSE.trim() })
    expect(genres(`**Compte rendu**\n${PROSE}`)).toEqual(['document'])
  })

  it('texte court, plusieurs titres, liste ou réponse juridique : du texte', () => {
    expect(genres('## Titre\nCourt.')).toEqual(['texte'])
    expect(genres(`## Un\n${PROSE}\n## Deux\n${PROSE}`)).toEqual(['texte'])
    expect(genres(`## Titre\n${`- ${PROSE}\n`.repeat(3)}`)).toEqual(['texte'])
    expect(genres(`## Titre\n${PROSE}`, true)).toEqual(['texte'])
  })
})

describe('« À vérifier » de Max', () => {
  it.each([
    ['**À vérifier :** le texte officiel.', 'À vérifier'], ['À vérifier : le texte officiel.', 'À vérifier'],
    ['« À vérifier » : le texte officiel.', 'À vérifier'], ['**A verificar**\nle texte officiel.', 'A verificar'],
  ])('« %s »', (ligne, mot) => {
    expect(lireReponse(`Réponse.\n\n${ligne}`, true)).toEqual([{ genre: 'texte', texte: 'Réponse.' }, { genre: 'à vérifier', mot, texte: 'le texte officiel.' }])
  })

  it('point d’une liste, phrase ordinaire, mot sans suite ou autre agent : du texte', () => {
    expect(genres('- À vérifier : les pentes', true)).toEqual(['texte'])
    expect(genres('À vérifier avant la réception des travaux.', true)).toEqual(['texte'])
    expect(genres('Réponse.\nÀ vérifier :', true)).toEqual(['texte'])
    expect(genres('À vérifier : le texte.', false)).toEqual(['texte'])
  })

  it('suivi d’une autre partie : du texte ; un modèle de clause avant lui reste un document', () => {
    expect(genres('À vérifier : la date.\n\n## Ensuite\n\nLa suite.', true)).toEqual(['texte'])
    expect(genres('Modèle :\n```\nArticle 1\n```\nÀ vérifier : le texte officiel.', true)).toEqual(['texte', 'document', 'à vérifier'])
  })

  it('copie avec la ponctuation de chaque langue', () => {
    expect(texteACopier({ genre: 'à vérifier', mot: 'À vérifier', texte: 'x' })).toBe('À vérifier : x')
    expect(texteACopier({ genre: 'à vérifier', mot: 'A verificar', texte: 'x' })).toBe('A verificar: x')
  })
})

it('texte à copier : sans gras, titres ni code', () => {
  expect(sansMarques('## Titre\n**Deux** chantiers, `CH`\n3 * 2 * 1')).toBe('Titre\nDeux chantiers, CH\n3 * 2 * 1')
})

describe('écrans cités', () => {
  const ECRANS: EcranDuMenu[] = [
    { vers: 'chantiers', noms: ['Chantiers'] }, { vers: 'gantt', noms: ['Planning Gantt', 'Planification Gantt'] }, { vers: 'rapports', noms: ['Rapports de chantier'] },
    { vers: 'devis', noms: ['Devis'] }, { vers: 'rfq_btp', noms: ['Devis fournisseurs'] }, { vers: 'factures', noms: ['Factures'] }, { vers: 'dpgf', noms: ["Appels d'offres"] },
  ]
  const cites = (texte: string) => ecransCites(texte, ECRANS).map(({ vers }) => vers)

  it.each([
    ['le gras', 'Ouvrez **Chantiers**.', ['chantiers']], ['les guillemets', 'Ouvrez « Chantiers ».', ['chantiers']],
    ['l’ancien nom', 'Voir **Planification Gantt**', ['gantt']], ['« l’écran … »', 'depuis l’écran Rapports de chantier, puis', ['rapports']],
    ['« ecrã … »', 'no ecrã **Devis**', ['devis']], ['le nom entier', 'dans l’écran Devis fournisseurs', ['rfq_btp']], ['l’apostrophe courbe', 'le module Appels d’offres', ['dpgf']],
    ['« les écrans … »', 'les écrans Devis, Factures et Chantiers', ['devis', 'factures', 'chantiers']],
  ])('par %s', (_cas, texte, attendus) => { expect(cites(texte)).toEqual(attendus) })

  it('un mot ordinaire n’ouvre rien', () => {
    expect(cites('Chantiers en retard : vos Devis et vos Factures.')).toEqual([])
    expect(cites('**Chantiers en retard**')).toEqual([])
    expect(cites('le module Devisage')).toEqual([])
  })

  it('trois au plus, dans l’ordre de la réponse, sans répéter', () => {
    expect(cites('**Factures**, « Devis », l’écran Factures, **Chantiers**, **Planning Gantt**')).toEqual(['factures', 'devis', 'chantiers'])
  })
})
