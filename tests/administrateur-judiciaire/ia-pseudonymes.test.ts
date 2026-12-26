import './fuseau-paris'
import { describe, expect, it } from 'vitest'

import type { CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import type { Coproprietaire, Impaye, Lot, NotificationLocale, Prestataire } from '@/lib/administrateur-judiciaire/db/schema'
import { construireContexteAgent } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { CHAMPS_NOMS_CONTEXTE, nomsDuContexteAuFormat } from '@/lib/administrateur-judiciaire/ia/format-pseudonymes'
import { bloque, motsEnCause } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import {
  CHAMPS_NOMS,
  completerRepertoire,
  contientNomComplet,
  creerRepertoireNoms,
  pseudonymiserAvecRepertoire,
  pseudonymiserNoms,
  type NomsConnus,
  type OptionsPseudonymes,
  type RepertoireNoms,
} from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Pseudonymes des personnes avant l'envoi au modèle d'IA (décision du 20/11/2026) : aucun nom du contexte ne part
 * au modèle, les vrais noms reviennent dans la réponse affichée. Tous les noms sont inventés pour ce test.
 */

const CONTEXTE = {
  dateDuJour: '2026-06-04',
  coproprieteSelectionnee: "Les Jardins d'Ondine",
  coproprietes: [{ code: 'JO', nom: "Les Jardins d'Ondine", lots: 40 }],
  coproprietairesDebiteurs: [
    { nom: 'Ondine Kervaliec', lot: '12', copropriete: "Les Jardins d'Ondine", solde: -4200, statut: 'Mise en demeure' },
    { nom: 'Noé Kervaliec', lot: '14', copropriete: "Les Jardins d'Ondine", solde: -1800, statut: 'Relance' },
    { nom: 'Éloïse Darnetal-Quérec', lot: '3', copropriete: "Les Jardins d'Ondine", solde: -950, statut: 'Relance' },
    { nom: 'M. Basile Roc', lot: '7', copropriete: "Les Jardins d'Ondine", solde: -300, statut: 'Amiable' },
    { nom: 'SCI Vallombreuse', lot: '21', copropriete: "Les Jardins d'Ondine", solde: -120, statut: 'Amiable' },
    { nom: 'Ondine Kervaliec', lot: '13', copropriete: "Les Jardins d'Ondine", solde: -60, statut: 'Amiable' },
  ],
  dossiersImpayes: [{ debiteur: 'Ondine Kervaliec', montant: 4200, statut: 'Action en justice' }],
  prestataires: [
    { nom: 'Plomberie Kervaliec', metier: 'Plombier', ville: 'Roc-sur-Mer', note: 3 },
    { nom: 'Atelier Brumaire SARL', metier: 'Couvreur', ville: 'Rocheville', note: 4 },
  ],
  contrats: [{ copropriete: "Les Jardins d'Ondine", prestataire: 'Atelier Brumaire SARL', type: 'Entretien toiture' }],
  notificationsRecentes: [
    { titre: 'Relance envoyée', description: 'Relance de Mme Kervaliec (lot 12) ; appel de Mme Pelagnier au sujet du Rocher' },
  ],
}

/** Fragments de noms qui ne doivent jamais partir au modèle (« Ondine » figure aussi dans le nom de la copropriété). */
const FRAGMENTS_INTERDITS = ['kervaliec', 'darnetal', 'querec', 'eloise', 'noe ', 'basile', 'vallombreuse', 'brumaire', 'pelagnier']

/** Texte replié (minuscules, sans accents) pour chercher un nom quelle que soit sa graphie. */
const replier = (texte: string) => texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const nomsQuiFuient = (valeur: unknown): string[] => {
  const texte = replier(JSON.stringify(valeur))
  const fuites = FRAGMENTS_INTERDITS.filter((fragment) => texte.includes(fragment))
  // « Roc » seul est un nom ; « Rocher », « Rocheville » et « Roc-sur-Mer » n'en sont pas.
  if (/(?<![\p{L}-])roc(?![\p{L}-])/u.test(texte)) fuites.push('roc')
  return fuites
}

const envoyer = (message: string, historique: Array<{ role: string; content: string }> = []) =>
  pseudonymiserNoms({ contexte: CONTEXTE, historique, message }, CONTEXTE)

/**
 * Décision du 19/12/2026 (« bloquer si doute ») : seules les formes sûres d'un nom sont remplacées ; ce qui ressemble
 * encore à un nom après le remplacement fait refuser l'envoi par le contrôle final (ia/controle-envoi.ts). Les essais
 * de ce fichier lisent donc CE QUI PARTIRAIT : le texte traité, ou REFUS quand rien ne partirait.
 */
const REFUS = 'ENVOI REFUSÉ'
const VIDE: NomsConnus = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }

/** Vrai si le contrôle final refuserait d'envoyer ces données traitées (même lecture que ia/envoi-ia.ts). */
const refuse = (repertoire: RepertoireNoms, donnees: unknown) => contientNomComplet(repertoire, donnees) || motsEnCause(repertoire, donnees).some(bloque)

/** Ce qui partirait : les données traitées, ou REFUS. */
function partirait<T>(donnees: T, repertoire: RepertoireNoms, options: OptionsPseudonymes = {}): T | typeof REFUS {
  const traite = pseudonymiserAvecRepertoire(donnees, repertoire, options).donnees
  return refuse(completerRepertoire(repertoire, options), traite) ? REFUS : traite
}

/** Question seule : ce qui en partirait avec ce répertoire. */
const lecteur = (repertoire: RepertoireNoms, options: OptionsPseudonymes = {}) => (message: string): string => {
  const parti = partirait({ message }, repertoire, options)
  return parti === REFUS ? REFUS : parti.message
}

/** Question seule, avec le contexte de référence : ce qui en partirait. */
const question = (message: string): string => {
  const parti = partirait({ contexte: CONTEXTE, historique: [], message }, creerRepertoireNoms(VIDE), { contexte: CONTEXTE })
  return parti === REFUS ? REFUS : parti.message
}

describe('pseudonymiserNoms — rien ne part au modèle', () => {
  it('contexte, historique et question : aucun nom de personne ni de prestataire', () => {
    const { donnees } = envoyer('Où en est Éloïse Darnetal-Quérec ? Et M. Roc, et la SCI Vallombreuse ?', [
      { role: 'user', content: 'Qui doit le plus ?' },
      { role: 'assistant', content: 'Ondine Kervaliec (lot 12) doit 4 200 € ; Atelier Brumaire SARL intervient jeudi.' },
    ])
    expect(nomsQuiFuient(donnees)).toEqual([])
    expect(donnees.contexte.coproprietairesDebiteurs.map((d) => d.nom)).toEqual([
      'Copropriétaire 1',
      'Copropriétaire 2',
      'Copropriétaire 3',
      'Copropriétaire 4',
      'Copropriétaire 5',
      'Copropriétaire 1',
    ])
    expect(donnees.contexte.dossiersImpayes[0].debiteur).toBe('Copropriétaire 1')
    expect(donnees.contexte.prestataires.map((p) => p.nom)).toEqual(['Prestataire 1', 'Prestataire 2'])
    expect(donnees.contexte.contrats[0].prestataire).toBe('Prestataire 2')
    expect(donnees.message).toBe('Où en est Copropriétaire 3 ? Et Copropriétaire 4, et la Copropriétaire 5 ?')
    expect(donnees.historique[1].content).toBe('Copropriétaire 1 (lot 12) doit 4 200 € ; Prestataire 2 intervient jeudi.')
  })

  it('les autres données restent intactes (copropriété, montants, lots, métiers, villes)', () => {
    const { contexte } = envoyer('Bonjour').donnees
    expect(contexte.coproprieteSelectionnee).toBe("Les Jardins d'Ondine")
    expect(contexte.coproprietes).toEqual(CONTEXTE.coproprietes)
    expect(contexte.coproprietairesDebiteurs[0]).toEqual({ ...CONTEXTE.coproprietairesDebiteurs[0], nom: 'Copropriétaire 1' })
    expect(contexte.prestataires[0]).toEqual({ ...CONTEXTE.prestataires[0], nom: 'Prestataire 1' })
    expect(contexte.dateDuJour).toBe('2026-06-04')
  })

  it('personne citée avec sa civilité dans une note ou la question, inconnue des listes : « Personne N »', () => {
    const { donnees, retablir } = envoyer('Faut-il rappeler M. Ystarion Velasque ?')
    expect(donnees.contexte.notificationsRecentes[0].description).toBe(
      'Relance de Copropriétaire 1 ou Copropriétaire 2 (lot 12) ; appel de Personne 1 au sujet du Rocher',
    )
    expect(donnees.message).toBe('Faut-il rappeler Personne 2 ?')
    expect(retablir('Personne 1 a appelé ; Personne 2 aussi.')).toBe('Mme Pelagnier a appelé ; M. Ystarion Velasque aussi.')
  })

  it('personne citée en fin de ligne : le mot qui ouvre la ligne suivante ne fait pas partie de son nom', () => {
    expect(question('Gérant : M. Ystarion Velasque\nClient : la copropriété')).toBe('Gérant : Personne 2\nClient : la copropriété')
  })

  it('personne citée avec une particule, « Melle », « M » sans point, « Vve » ou « MM. X et Y » : rien ne part', () => {
    // « Personne 1 » est la personne de la note du contexte (Mme Pelagnier).
    for (const [texte, attendu] of [
      ['Appeler M. de la Morvenne demain', 'Appeler Personne 2 demain'],
      ['Courrier de Mme de l’Estravel reçu', 'Courrier de Personne 2 reçu'],
      ['Rappeler M. da Corvelha puis M. dos Varelhos', 'Rappeler Personne 2 puis Personne 3'],
      ['Lot de Mme Van der Lorst', 'Lot de Personne 2'],
      ['Melle Ondrevac a appelé', 'Personne 2 a appelé'],
      ['M Ondrevac a appelé', 'Personne 2 a appelé'],
      ['Vve Ondrevac, lot 8', 'Personne 2, lot 8'],
      ['Élection de MM. Ondrevac et Ystarion Velasque, scrutateurs', 'Élection de MM. Personne 2 et Personne 3, scrutateurs'],
      // Liste qui mêle un nom des listes et une personne inconnue : aucun des deux ne part.
      ['Élection de MM. Kervaliec et Ondrevac', 'Élection de MM. Copropriétaire 1 ou Copropriétaire 2 et Personne 2'],
      // Civilité au pluriel devant un nom des listes écrit en minuscules : reconnu grâce à elle, comme au singulier.
      ['Et MM. kervaliec ?', 'Et MM. Copropriétaire 1 ou Copropriétaire 2 ?'],
      ['Et Mmes ondine kervaliec et Ondrevac ?', 'Et Mmes Copropriétaire 1 et Personne 2 ?'],
    ]) {
      expect(question(texte), texte).toBe(attendu)
    }
    const { donnees, retablir } = envoyer('Élection de MM. Ondrevac et Ystarion Velasque ; M. de la Morvenne absent')
    expect(retablir(donnees.message)).toBe('Élection de MM. Ondrevac et Ystarion Velasque ; M. de la Morvenne absent')
  })

  it('champ de nom du contexte : remplacé en entier, même quand sa graphie échappe à la lecture du texte', () => {
    // Nom d'un seul mot saisi en minuscules, nom réduit à une particule élidée et un mot.
    const contexte = {
      coproprietairesDebiteurs: [{ nom: 'quillevar', lot: '2' }, { nom: 'd’Arvenoc', lot: '5' }],
      dossiersImpayes: [{ debiteur: 'quillevar', montant: 300 }],
    }
    expect(pseudonymiserNoms(contexte, contexte).donnees).toEqual({
      coproprietairesDebiteurs: [{ nom: 'Copropriétaire 1', lot: '2' }, { nom: 'Copropriétaire 2', lot: '5' }],
      dossiersImpayes: [{ debiteur: 'Copropriétaire 1', montant: 300 }],
    })
  })

  it('formules de politesse et fonctions sans nom : rien n’est remplacé', () => {
    const texte = 'Madame, Monsieur, M. le Président et Mme la juge ont reçu le courrier.'
    expect(question(texte)).toBe(texte)
  })

  it('le résultat ne porte que les données et deux fermetures, rétablissement et relecture des personnes citées (table jamais sérialisable)', () => {
    const resultat = envoyer('Où en est Ondine Kervaliec ? Mme Velasque a écrit.')
    // Reprise n° 4 du 23/12/2026 : `citees`, fermeture lue par le contrôle final, s'ajoute à `retablir`.
    expect(Object.keys(resultat).sort()).toEqual(['citees', 'donnees', 'retablir'])
    expect(nomsQuiFuient(resultat)).toEqual([])
    expect(nomsQuiFuient(String(resultat.retablir))).toEqual([])
    expect(nomsQuiFuient(String(resultat.citees))).toEqual([])
    expect(JSON.stringify(resultat)).not.toMatch(/velasque/i)
  })

  it('contexte réel construit par construireContexteAgent : aucun nom ne part', () => {
    const copro = { id: 'c1', mandatId: 'm1', code: 'JO', nom: "Les Jardins d'Ondine", adresse: '', lots: 40 } as unknown as CoproprieteVue
    const lots = [{ id: 'l1', coproprieteId: 'c1', numero: '12' }, { id: 'l2', coproprieteId: 'c1', numero: '3' }] as unknown as Lot[]
    const coproprietaires = [
      { id: 'p1', lotId: 'l1', nom: 'Ondine Kervaliec', tel: '', mail: '', solde: -4200, statut: 'Mise en demeure' },
      { id: 'p2', lotId: 'l2', nom: 'Éloïse Darnetal-Quérec', tel: '', mail: '', solde: -950, statut: 'Relance' },
    ] as unknown as Coproprietaire[]
    const prestataires = [{ id: 'pr1', nom: 'Atelier Brumaire SARL', metier: 'Couvreur', ville: 'Rocheville' }] as unknown as Prestataire[]
    const impayes = [{ id: 'i1', coproprietaireId: 'p1', montant: 4200, statut: 'Action en justice' }] as unknown as Impaye[]
    const notifications = [
      { id: 'n1', titre: 'Relance', description: 'Relance de Ondine Kervaliec envoyée', date: new Date(2026, 5, 1), lu: false },
    ] as unknown as NotificationLocale[]
    const contexte = construireContexteAgent({
      aujourdhui: '2026-06-04', mode: 'reel', coproprieteSelectionnee: "Les Jardins d'Ondine", copros: [copro], lots,
      coproprietaires, prestataires, echeances: [], taches: [], notifications, contrats: [], impayes,
    })
    const { donnees } = pseudonymiserNoms({ contexte, message: 'Relancer Éloïse Darnetal-Quérec ?' }, contexte)
    expect(nomsQuiFuient(donnees)).toEqual([])
    expect(donnees.message).toBe('Relancer Copropriétaire 2 ?')
    // Un prénom seul n'est plus une forme sûre (décision du 19/12/2026) : il n'est pas remplacé, l'envoi est refusé.
    expect(partirait({ contexte, message: 'Relancer Éloïse ?' }, creerRepertoireNoms(VIDE), { contexte })).toBe(REFUS)
  })
})

describe('pseudonymiserNoms — réponse affichée', () => {
  it('rétablit les vrais noms (gras Markdown, minuscule, « n° »)', () => {
    const { retablir } = envoyer('Point des impayés')
    expect(retablir('**Copropriétaire 3** doit 950 € ; contacter Prestataire 2.')).toBe(
      '**Éloïse Darnetal-Quérec** doit 950 € ; contacter Atelier Brumaire SARL.',
    )
    expect(retablir('Relancer le copropriétaire 4 puis Copropriétaire n° 5.')).toBe(
      'Relancer le copropriétaire M. Basile Roc puis SCI Vallombreuse.',
    )
  })

  it('autres graphies du numéro : « numéro », « n°1 », « # », espace insécable, capitales', () => {
    const { retablir } = envoyer('Point des impayés')
    expect(retablir('Copropriétaire numéro 3, Prestataire #1, Copropriétaire 1 et COPROPRIÉTAIRE N°2.')).toBe(
      'Éloïse Darnetal-Quérec, Plomberie Kervaliec, Ondine Kervaliec et Noé Kervaliec.',
    )
  })

  it('déterminant devant le pseudonyme : le rôle reste un nom commun, suivi du vrai nom', () => {
    const { retablir } = envoyer('Point des impayés')
    expect(retablir('Le dossier du Copropriétaire 1 ; écrire à la copropriétaire 3 et au prestataire 2.')).toBe(
      'Le dossier du copropriétaire Ondine Kervaliec ; écrire à la copropriétaire Éloïse Darnetal-Quérec et au prestataire Atelier Brumaire SARL.',
    )
    expect(retablir('Les Copropriétaires 1 et 3 sont en retard.')).toBe(
      'Les copropriétaires Ondine Kervaliec et Éloïse Darnetal-Quérec sont en retard.',
    )
  })

  it('élision : « de » ou « d’ », « que » ou « qu’ » devant un pseudonyme suivent l’initiale du vrai nom', () => {
    const { retablir } = envoyer('Point des impayés')
    expect(retablir('Le lot de Copropriétaire 3, celui de Copropriétaire 4 ; bien que Copropriétaire 1 conteste.')).toBe(
      'Le lot d’Éloïse Darnetal-Quérec, celui de M. Basile Roc ; bien qu’Ondine Kervaliec conteste.',
    )
    expect(retablir('Le devis d’Prestataire 2, puis celui d’Prestataire 1. De Copropriétaire 3 : rien.')).toBe(
      'Le devis d’Atelier Brumaire SARL, puis celui de Plomberie Kervaliec. D’Éloïse Darnetal-Quérec : rien.',
    )
    // « de » à la fin d'un autre mot n'est pas une préposition.
    expect(retablir('Commande Copropriétaire 3')).toBe('Commande Éloïse Darnetal-Quérec')
  })

  it('civilité écrite par le modèle devant le pseudonyme : jamais en double avec celle du vrai nom', () => {
    const { retablir } = envoyer('Point des appels')
    expect(
      retablir('Bonjour Madame Personne 1, M. Copropriétaire 4 et Mme Copropriétaire 3 sont prévenus ; MM. Copropriétaire 1 et Copropriétaire 2 aussi.'),
    ).toBe('Bonjour Mme Pelagnier, M. Basile Roc et Mme Éloïse Darnetal-Quérec sont prévenus ; MM. Ondine Kervaliec et Noé Kervaliec aussi.')
  })

  it('« personne » en minuscules est un nom commun : jamais rétabli', () => {
    const { retablir } = envoyer('Point des appels')
    expect(retablir('15 € par personne 1 fois par an ; Personne 1 a rappelé.')).toBe(
      '15 € par personne 1 fois par an ; Mme Pelagnier a rappelé.',
    )
  })

  it('nombre qui compte autre chose (durée, fois, montant, ordinal, décimal) : jamais pris pour un pseudonyme', () => {
    const { retablir } = envoyer('Point des impayés')
    const texte =
      'Relancer le copropriétaire 2 jours après la mise en demeure, chaque prestataire 1 fois par an ; ' +
      'le copropriétaire 3 mois plus tard ; Copropriétaire 2e relance ; prestataire 1,5 jour ; Copropriétaire 4 % ; ' +
      'les copropriétaires 1 et 2 semaines.'
    expect(retablir(texte)).toBe(texte)
    expect(retablir('Copropriétaire 3 : 2 relances. Copropriétaire 1 annonce un virement ; le copropriétaire 2 joue le jeu.')).toBe(
      'Éloïse Darnetal-Quérec : 2 relances. Ondine Kervaliec annonce un virement ; le copropriétaire Noé Kervaliec joue le jeu.',
    )
  })

  it('liste au pluriel : chaque numéro est rétabli', () => {
    const { retablir } = envoyer('Point des impayés')
    expect(retablir('Copropriétaires 1 et 3 sont en retard.')).toBe('Ondine Kervaliec et Éloïse Darnetal-Quérec sont en retard.')
    expect(retablir('Copropriétaires 1, 2 ou 3 ?')).toBe('Ondine Kervaliec, Noé Kervaliec ou Éloïse Darnetal-Quérec ?')
  })

  it('pseudonyme absent ou inconnu de la table : laissé tel quel, aucun nom attribué au hasard', () => {
    const { retablir } = envoyer('Point des impayés')
    expect(retablir('Aucun débiteur cité.')).toBe('Aucun débiteur cité.')
    expect(retablir('Copropriétaire 9 et Prestataire 7.')).toBe('Copropriétaire 9 et Prestataire 7.')
    expect(retablir('Copropriétaire 12 doit 300 €.')).toBe('Copropriétaire 12 doit 300 €.')
    expect(retablir('Copropriétaires 1 et 9.')).toBe('Copropriétaires 1 et 9.')
    expect(retablir('Copropriétaire 1, 2 000 € restent dus.')).toBe('Ondine Kervaliec, 2 000 € restent dus.')
  })

  it('aller-retour : la réponse qui reprend la question pseudonymisée affiche la question d’origine', () => {
    const { donnees, retablir } = envoyer('Préparer une relance pour Éloïse Darnetal-Quérec et Mme Pelagnier')
    expect(retablir(donnees.message)).toBe('Préparer une relance pour Éloïse Darnetal-Quérec et Mme Pelagnier')
    const elision = envoyer('Le lot d’Ondine Kervaliec, puis qu’Éloïse Darnetal-Quérec rappelle')
    expect(elision.retablir(elision.donnees.message)).toBe('Le lot d’Ondine Kervaliec, puis qu’Éloïse Darnetal-Quérec rappelle')
  })

  it('pseudonyme déjà écrit dans la question ou l’historique : jamais attribué à une personne', () => {
    const { donnees, retablir } = envoyer('Le copropriétaire 2 du lot 9 et le Prestataire 1 ont-ils répondu ? Et Noé Kervaliec ?', [
      { role: 'assistant', content: 'Copropriétaires 4 et 5 : pas de nouvelles.' },
    ])
    expect(donnees.contexte.coproprietairesDebiteurs.map((d) => d.nom)).toEqual([
      'Copropriétaire 1',
      'Copropriétaire 3',
      'Copropriétaire 6',
      'Copropriétaire 7',
      'Copropriétaire 8',
      'Copropriétaire 1',
    ])
    expect(donnees.contexte.prestataires.map((p) => p.nom)).toEqual(['Prestataire 2', 'Prestataire 3'])
    expect(donnees.message).toBe('Le copropriétaire 2 du lot 9 et le Prestataire 1 ont-ils répondu ? Et Copropriétaire 3 ?')
    expect(retablir('Le copropriétaire 2, le Prestataire 1 et les Copropriétaires 4 et 5 : rien reçu. Copropriétaire 3 : relancé.')).toBe(
      'Le copropriétaire 2, le Prestataire 1 et les Copropriétaires 4 et 5 : rien reçu. Noé Kervaliec : relancé.',
    )
  })
})

describe('pseudonymiserNoms — cas limites', () => {
  it('homonymes : nom de famille partagé → les deux pseudonymes ; nom complet → la bonne personne', () => {
    expect(question('Combien doit Kervaliec ?')).toBe(REFUS)
    expect(question('Et Mme Kervaliec ?')).toBe('Et Copropriétaire 1 ou Copropriétaire 2 ?')
    expect(question('Et Noé Kervaliec ?')).toBe('Et Copropriétaire 2 ?')
    // Deux fiches au même nom (deux lots) : une seule personne pour le modèle, les lots restent distincts.
    const { contexte } = envoyer('Bonjour').donnees
    expect(contexte.coproprietairesDebiteurs[5]).toMatchObject({ nom: 'Copropriétaire 1', lot: '13' })
  })

  it('prestataire qui porte le nom d’une personne : nom complet du prestataire, pas un mélange', () => {
    expect(question('Appeler Plomberie Kervaliec')).toBe('Appeler Prestataire 1')
    expect(question('Appeler plomberie kervaliec')).toBe('Appeler Prestataire 1')
  })

  it('prestataire cité sans sa forme juridique : même pseudonyme (le modèle relie la question au contexte)', () => {
    expect(question('Le devis d’Atelier Brumaire est-il signé ?')).toBe('Le devis de Prestataire 2 est-il signé ?')
    expect(question('Atelier Brumaire SARL et atelier brumaire')).toBe('Prestataire 2 et Prestataire 2')
    // Un seul mot sans la forme juridique : trop courant pour être lu comme le prestataire.
    const contexte = { prestataires: [{ nom: 'Plomberie SARL' }] }
    expect(pseudonymiserNoms('Plomberie SARL ; plomberie du hall', contexte).donnees).toBe('Prestataire 1 ; plomberie du hall')
  })

  it('noms composés et accents : toutes les graphies de la même personne', () => {
    for (const graphie of [
      'Éloïse Darnetal-Quérec',
      'eloise darnetal querec',
      'ÉLOÏSE DARNETAL-QUÉREC',
      'Mme Darnetal-Quérec',
      'E\u0301loi\u0308se Darnetal-Que\u0301rec',
    ]) {
      expect(question(`Relancer ${graphie} demain`), graphie).toBe('Relancer Copropriétaire 3 demain')
    }
    // Décision du 19/12/2026 : une partie du nom citée sans civilité (nom de famille, un de ses mots, prénom rare) n'est
    // plus remplacée ; l'envoi est refusé.
    for (const graphie of ['Darnetal-Quérec', 'Darnetal Quérec', 'Darnetal', 'Quérec', 'Querec', 'Éloïse']) {
      expect(question(`Relancer ${graphie} demain`), graphie).toBe(REFUS)
    }
    expect(question('Kervaliec Ondine, lot 12')).toBe('Copropriétaire 1, lot 12')
    // Élision devant un nom : forme pleine devant le pseudonyme (« d’Copropriétaire » ne se lit pas).
    expect(question('Le lot d’Ondine Kervaliec, puis qu’Éloïse rappelle')).toBe(REFUS)
  })

  it('nom contenu dans un autre mot : jamais remplacé', () => {
    for (const texte of ['Fissure au Rocher', 'La Brocante du hall', 'Livraison à Roc-sur-Mer', 'Rocheville']) {
      expect(question(texte), texte).toBe(texte)
    }
    // Reprise du 22/12/2026 : le pluriel d'un nom de famille est lu par le contrôle final, l'envoi est refusé.
    expect(question('Les Kervaliecs du quartier')).toBe(REFUS)
    expect(question('Relancer Roc et M. Roc')).toBe(REFUS)
  })

  it('mot isolé écrit en minuscules : jamais remplacé ; s’il est aussi le nom de quelqu’un, l’envoi est refusé (faux refus connu)', () => {
    expect(question('Le mur est solide comme un roc')).toBe(REFUS)
    expect(question('Le mur est solide comme un rocher')).toBe('Le mur est solide comme un rocher')
  })

  it('plusieurs mots du nom en minuscules, ou un mot en minuscules suivi d’un mot à majuscule : remplacés ensemble', () => {
    expect(question('voir darnetal quérec demain')).toBe(REFUS)
    expect(question('voir darnetal Quérec demain')).toBe(REFUS)
    expect(question('relancer kervaliec ondine')).toBe('relancer Copropriétaire 1')
  })

  it('noms de la base avec ponctuation, particule élidée, mention « née » ou « & Fils »', () => {
    const contexte = {
      coproprietairesDebiteurs: [{ nom: 'MME LANDRIEC (née Ploumar)' }, { nom: "Maëlys d'Orvalec" }, { nom: 'Indivision Trégastel & Fils' }],
    }
    const { donnees } = pseudonymiserNoms(
      [
        'Mme Landriec, née Ploumar ; Ploumar ; LANDRIEC',
        "Le dossier d'Orvalec, celui de Maëlys d'Orvalec, puis Orvalec",
        'Trégastel & Fils ; Trégastel ; Fils de copropriétaire',
      ],
      contexte,
    )
    // Décision du 19/12/2026 : la civilité devant le nom et le nom entier restent remplacés ; « née Ploumar », le nom seul
    // et le nom sans « Indivision » ne le sont plus, et font refuser l'envoi.
    expect(donnees).toEqual([
      'Copropriétaire 1, née Ploumar ; Ploumar ; LANDRIEC',
      "Le dossier d'Orvalec, celui de Copropriétaire 2, puis Orvalec",
      'Trégastel & Fils ; Trégastel ; Fils de copropriétaire',
    ])
    expect(refuse(completerRepertoire(creerRepertoireNoms(VIDE), { contexte }), donnees)).toBe(true)
  })

  it('mot qui figure aussi dans le nom d’une copropriété : remplacé seulement avec le nom complet ou la civilité', () => {
    expect(question("Budget des Jardins d'Ondine")).toBe("Budget des Jardins d'Ondine")
    expect(question('Ondine Kervaliec et Mme Ondine')).toBe('Copropriétaire 1 et Copropriétaire 1')
  })

  it('forme juridique : « SCI » seul n’est pas un nom', () => {
    expect(question('La SCI paie par virement')).toBe('La SCI paie par virement')
    expect(question('Vallombreuse a payé')).toBe(REFUS)
  })

  it('nom très long (indivision de nombreuses personnes) : traité sans explosion du temps de calcul', () => {
    // 60 mots : les parties du nom croissaient comme le cube du nombre de mots (une minute de calcul).
    const lettres = 'abcdefghijklmnopqrstuvwxyz'
    const mots = Array.from({ length: 60 }, (_, i) => `Kerv${lettres[i % 26]}${lettres[Math.floor(i / 26)]}`)
    const nom = `Indivision ${mots.join(' ')}`
    const contexte = { coproprietairesDebiteurs: [{ nom }, { nom: 'Ondine Kervaliec' }] }
    const debut = performance.now()
    const { donnees } = pseudonymiserNoms({ contexte, message: `Où en sont Kervcb et ${mots[3]} ${mots[4]} ? Et Ondine Kervaliec ?` }, contexte)
    expect(performance.now() - debut).toBeLessThan(5000)
    expect(donnees.contexte.coproprietairesDebiteurs.map((d) => d.nom)).toEqual(['Copropriétaire 1', 'Copropriétaire 2'])
    expect(donnees.message).toBe('Où en sont Kervcb et Kervda Kervea ? Et Copropriétaire 2 ?')
  }, 30_000)

  it('contexte au plus volumineux accepté (50 noms de 100 mots) : traité en un temps borné', () => {
    // 40 000 caractères, sous la limite de la route : 49 secondes de calcul avec une seule expression pour tous les noms.
    const lettres = 'abcdefghijklmnopqrstuvwxyz'
    const mot = (i: number) => `Kerv${lettres[i % 26]}${lettres[Math.floor(i / 26) % 26]}${lettres[Math.floor(i / 676) % 26]}`
    const nom = (k: number) => Array.from({ length: 100 }, (_, i) => mot(k * 100 + i)).join(' ')
    const contexte = {
      coproprietairesDebiteurs: Array.from({ length: 25 }, (_, k) => ({ nom: nom(k) })),
      dossiersImpayes: Array.from({ length: 25 }, (_, k) => ({ debiteur: nom(25 + k) })),
    }
    const debut = performance.now()
    const { donnees } = pseudonymiserNoms({ contexte, message: `Où en est ${mot(4210)} ?` }, contexte)
    expect(performance.now() - debut).toBeLessThan(10_000)
    expect(donnees.message).toBe('Où en est Kervyfg ?')
  }, 30_000)

  it('nom démesuré : l’erreur du moteur d’expressions ne recopie aucun nom (elle peut atteindre le journal ou Sentry)', () => {
    const nom = Array.from({ length: 8000 }, (_, i) => `Kerv${i.toString(36)}`).join(' ')
    const contexte = { coproprietairesDebiteurs: [{ nom }] }
    // Un mot du nom dans la question : seules ses parties sont lues, rien n'échoue.
    expect(pseudonymiserNoms({ contexte, message: 'Où en est Kerv1z ?' }, contexte).donnees.message).toBe('Où en est Kerv1z ?')
    // Le nom entier dans la question : expression trop grande pour le moteur, dont le message la recopie.
    let erreur: unknown = null
    try {
      pseudonymiserNoms({ contexte, message: `Où en est ${nom} ?` }, contexte)
    } catch (err) {
      erreur = err
    }
    expect(erreur).toBeInstanceOf(Error)
    const texte = erreur instanceof Error ? `${erreur.message} ${erreur.stack ?? ''} ${String(erreur.cause ?? '')}` : ''
    // Ni le nom en clair, ni l'expression qui l'épelle lettre à lettre (« [k][eéèêë][r][v] »).
    expect(texte).not.toMatch(/kerv|\[k\]/i)
  }, 30_000)

  it('caractères réservés aux jetons provisoires dans la question : retirés, sans effet', () => {
    expect(question('Bonjour \uE0000\uE001 Roc')).toBe(REFUS)
  })

  it('contexte sans aucun nom : données inchangées et rétablissement neutre', () => {
    const { donnees, retablir } = pseudonymiserNoms({ message: 'Échéances de la semaine ?' }, { coproprietes: [] })
    expect(donnees.message).toBe('Échéances de la semaine ?')
    expect(retablir('Copropriétaire 1 doit 10 €')).toBe('Copropriétaire 1 doit 10 €')
  })
})

/**
 * Répertoire explicite (décision du 18/12/2026) : les pseudonymes sont posés dans le navigateur avec tous les noms de
 * la base locale, et non plus avec les seules listes du contexte. Tous les noms sont inventés pour ce test.
 */
const NOMS_BASE: NomsConnus = {
  coproprietaires: ['Ondine Kervaliec', 'Noé Kervaliec', 'Maëlle Trévignon', 'Gwenaël Lostanvec', 'M. Basile Roc'],
  prestataires: ['Atelier Brumaire SARL'],
  personnes: ['Solène Arzhuraz', 'Corentin Vaudrimey', 'Azilis Kerlouarn', 'Tugdual Penhoadic', 'Enora Maréchal'],
  complets: [
    { role: 'Personne', nom: 'TREVOUX YANNIG' },
    { role: 'Copropriétaire', nom: 'Indivision Lostanvec Pradigou' },
    { role: 'Prestataire', nom: 'Cabinet Morvézen Courtage' },
  ],
  proteges: ["Les Jardins d'Ondine", 'Couvreur', 'Rocheville', 'Tribunal judiciaire de Morlaix', 'Résidence du Maréchal'],
}

const FRAGMENTS_BASE = [
  'kervaliec', 'trevignon', 'maelle', 'lostanvec', 'gwenael', 'basile', 'brumaire', 'arzhuraz', 'solene', 'vaudrimey',
  'corentin', 'kerlouarn', 'azilis', 'penhoadic', 'tugdual', 'trevoux', 'yannig', 'pradigou', 'morvezen',
]
const fuitesBase = (valeur: unknown) => FRAGMENTS_BASE.filter((fragment) => replier(JSON.stringify(valeur)).includes(fragment))

describe('pseudonymiserAvecRepertoire — noms de toute la base', () => {
  const repertoire = creerRepertoireNoms(NOMS_BASE)
  const lire = lecteur(repertoire)

  it('copropriétaire à jour, absent du contexte, cité sans civilité dans une notification : nom complet remplacé ; nom de famille seul, envoi refusé', () => {
    const contexte = {
      coproprietairesDebiteurs: [{ nom: 'Ondine Kervaliec', solde: -4200 }],
      notificationsRecentes: [{ titre: 'Dossier', description: 'Maëlle Trévignon a déposé un dossier ; Trévignon rappelle demain' }],
    }
    const { donnees, retablir } = pseudonymiserAvecRepertoire({ contexte, message: 'Que faire ?' }, repertoire, { contexte })
    // Décision du 19/12/2026 : le nom de famille seul n'est plus remplacé. Tant que la notification le porte, l'envoi
    // est refusé, quelle que soit la question posée à l'agent (point à valider).
    expect(donnees.contexte.notificationsRecentes[0].description).toBe('Copropriétaire 2 a déposé un dossier ; Trévignon rappelle demain')
    expect(partirait({ contexte, message: 'Que faire ?' }, repertoire, { contexte })).toBe(REFUS)
    expect(retablir('Rappeler Copropriétaire 2.')).toBe('Rappeler Maëlle Trévignon.')
  })

  it('tâche, objet d’une échéance, motif du mandat et notification de l’ordonnance : noms complets remplacés ; nom de famille seul, envoi refusé', () => {
    const contexte = {
      coproprietes: [
        { nom: "Les Jardins d'Ondine", mandat: { motif: 'Carence signalée par Gwenaël Lostanvec', notificationOrdonnance: 'Notifiée à Lostanvec le 02/06' } },
      ],
      echeances: [{ objet: 'Rendez-vous avec Solène Arzhuraz', base: 'Ordonnance de Corentin Vaudrimey' }],
      taches: [{ libelle: 'Rappeler Maëlle Trévignon' }],
    }
    const { donnees } = pseudonymiserAvecRepertoire({ contexte }, repertoire, { contexte })
    // Seul « Lostanvec », cité sans prénom ni civilité, reste en clair : il fait refuser l'envoi (décision du 19/12/2026).
    expect(fuitesBase(donnees)).toEqual(['lostanvec'])
    expect(partirait({ contexte }, repertoire, { contexte })).toBe(REFUS)
    expect(donnees.contexte.coproprietes[0].nom).toBe("Les Jardins d'Ondine")
    expect(donnees.contexte.coproprietes[0].mandat).toEqual({ motif: 'Carence signalée par Copropriétaire 1', notificationOrdonnance: 'Notifiée à Lostanvec le 02/06' })
    expect(donnees.contexte.echeances[0]).toEqual({ objet: 'Rendez-vous avec Personne 1', base: 'Ordonnance de Personne 2' })
    expect(donnees.contexte.taches[0].libelle).toBe('Rappeler Copropriétaire 2')
  })

  it('identité : « prénom nom », « nom prénom », « Mme nom » remplacés ; nom seul, envoi refusé ; rôle selon la liste', () => {
    expect(lire('Maëlle Trévignon, Trévignon Maëlle puis Mme Trévignon')).toBe('Copropriétaire 1, Copropriétaire 1 puis Copropriétaire 1')
    // Le nom de famille seul, même avec sa majuscule, n'est plus remplacé : l'envoi est refusé (décision du 19/12/2026).
    expect(lire('Maëlle Trévignon, puis Trévignon')).toBe(REFUS)
    // Identité sans position (contact, magistrat, collaborateur, notaire) : « Personne N ».
    expect(lire('Azilis Kerlouarn, Me Penhoadic et Vaudrimey Corentin')).toBe('Personne 1, Personne 2 et Personne 3')
  })

  it('source « nom complet seulement » (payeur d’un relevé, libellé de compte) : un mot seul du nom n’est pas remplacé', () => {
    expect(lire('Virement de Trevoux Yannig reçu')).toBe('Virement de Personne 1 reçu')
    expect(lire('Virement de trevoux yannig reçu')).toBe('Virement de Personne 1 reçu')
    expect(lire('La ville de Trevoux et Yannig, le voisin')).toBe('La ville de Trevoux et Yannig, le voisin')
    expect(lire('Compte Indivision Lostanvec Pradigou soldé ; Pradigou absent')).toBe('Compte Copropriétaire 1 soldé ; Pradigou absent')
    expect(lire('Courtier : Cabinet Morvézen Courtage')).toBe('Courtier : Prestataire 1')
  })

  it('nom de famille porté par quatre personnes : un seul « Personne N », rétabli tel qu’il a été écrit', () => {
    const famille = creerRepertoireNoms({
      coproprietaires: ['Ondine Kervaliec', 'Noé Kervaliec', 'Lubin Kervaliec', 'Sterenn Kervaliec'],
      prestataires: [], personnes: [], complets: [], proteges: [],
    })
    const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: 'Combien doit Noé Kervaliec ? Et Mme Kervaliec ?' }, famille)
    expect(donnees.message).toBe('Combien doit Copropriétaire 1 ? Et Personne 1 ?')
    expect(retablir('Copropriétaire 1 doit 10 €. Personne 1 : inconnue.')).toBe('Noé Kervaliec doit 10 €. Mme Kervaliec : inconnue.')
    // Sans civilité, le nom de famille n'est plus remplacé : l'envoi est refusé (décision du 19/12/2026).
    expect(lecteur(famille)('Combien doit Kervaliec ?')).toBe(REFUS)
    expect(lire('Combien doit Kervaliec ?')).toBe(REFUS)
    // Porté par deux personnes, après une civilité : le modèle voit les deux candidats (inchangé).
    expect(lire('Combien doit Mme Kervaliec ?')).toBe('Combien doit Copropriétaire 1 ou Copropriétaire 2 ?')
  })

  it('numéros à la première apparition : contexte, puis historique, puis question, quelle que soit la taille de la base', () => {
    const grand = creerRepertoireNoms({
      ...NOMS_BASE,
      coproprietaires: [...Array.from({ length: 1000 }, (_, i) => `Prénom${i} Kerfictif${i}`), ...NOMS_BASE.coproprietaires],
    })
    expect(pseudonymiserAvecRepertoire({ message: 'Où en est Maëlle Trévignon ?' }, grand).donnees.message).toBe('Où en est Copropriétaire 1 ?')
    const contexte = { coproprietairesDebiteurs: [{ nom: 'Gwenaël Lostanvec' }] }
    // L'ordre des clés de l'envoi ne compte pas : le contexte est lu d'abord, puis l'historique, puis le reste.
    const { donnees } = pseudonymiserAvecRepertoire(
      { message: 'Et Maëlle Trévignon ?', historique: [{ role: 'user', content: 'Ondine Kervaliec ?' }], contexte },
      grand,
      { contexte },
    )
    expect(Object.keys(donnees)).toEqual(['message', 'historique', 'contexte'])
    expect(donnees.contexte.coproprietairesDebiteurs[0].nom).toBe('Copropriétaire 1')
    expect(donnees.historique[0].content).toBe('Copropriétaire 2 ?')
    expect(donnees.message).toBe('Et Copropriétaire 3 ?')
  })

  it('un même répertoire sert deux appels de suite : numéros indépendants, rien ne passe de l’un à l’autre', () => {
    const premier = pseudonymiserAvecRepertoire({ message: 'Ondine Kervaliec puis Mme Ystarion' }, repertoire)
    const second = pseudonymiserAvecRepertoire({ message: 'Maëlle Trévignon puis M. Velasque' }, repertoire)
    expect(premier.donnees.message).toBe('Copropriétaire 1 puis Personne 1')
    expect(second.donnees.message).toBe('Copropriétaire 1 puis Personne 1')
    expect(premier.retablir('Copropriétaire 1 et Personne 1')).toBe('Ondine Kervaliec et Mme Ystarion')
    expect(second.retablir('Copropriétaire 1 et Personne 1')).toBe('Maëlle Trévignon et M. Velasque')
    expect(second.retablir('Copropriétaire 2')).toBe('Copropriétaire 2')
  })

  it('noms de l’écran (expéditeur d’un courriel) : remplacés dans la question et le fil', () => {
    const { donnees, retablir } = pseudonymiserAvecRepertoire(
      { message: 'Réponds au courriel de Nolwenn Ploumarec.\nNolwenn Ploumarec (10:02) : merci.\nCabinet : bien reçu, Mme Ploumarec.' },
      repertoire,
      { nomsEcran: ['Nolwenn Ploumarec'] },
    )
    expect(donnees.message).toBe('Réponds au courriel de Personne 1.\nPersonne 1 (10:02) : merci.\nCabinet : bien reçu, Personne 1.')
    expect(retablir('Bonjour Personne 1,')).toBe('Bonjour Nolwenn Ploumarec,')
  })

  it('champ de nom du contexte absent de la base : ajouté au répertoire le temps de l’appel', () => {
    const contexte = { ecransDemonstration: { ordresDeService: [{ presta: 'Serrurerie Quélennec' }] } }
    const { donnees } = pseudonymiserAvecRepertoire({ contexte, message: 'Relancer Serrurerie Quélennec' }, repertoire, { contexte })
    expect(donnees.contexte.ecransDemonstration.ordresDeService[0].presta).toBe('Prestataire 1')
    expect(donnees.message).toBe('Relancer Prestataire 1')
    // Rien n'en reste dans le répertoire commun.
    expect(lire('Relancer Serrurerie Quélennec')).toBe('Relancer Serrurerie Quélennec')
  })

  it('nom de la base identique à un nom protégé (copropriété aussi saisie comme identité) : jamais un pseudonyme', () => {
    const avecSyndicat = creerRepertoireNoms({ ...NOMS_BASE, complets: [{ role: 'Copropriétaire', nom: "Les Jardins d'Ondine" }] })
    expect(pseudonymiserAvecRepertoire({ message: "Budget des Jardins d'Ondine ? Les Jardins d'Ondine sont à jour." }, avecSyndicat).donnees.message).toBe(
      "Budget des Jardins d'Ondine ? Les Jardins d'Ondine sont à jour.",
    )
  })

  it('nom seul et mot courant qui est aussi un nom : envoi refusé ; nom hors base sans civilité : il part (L4)', () => {
    // Un nom seul, en minuscules ou non, n'est pas remplacé : l'envoi est refusé. Plusieurs mots du nom, même en minuscules, sont remplacés.
    expect(lire('trévignon doit combien ?')).toBe(REFUS)
    expect(lire('maëlle trévignon doit combien ?')).toBe('Copropriétaire 1 doit combien ?')
    // L4 : nom absent de la base, sans civilité : il part.
    expect(lire('Appeler Ystarion Velasque demain')).toBe('Appeler Ystarion Velasque demain')
    // Mot courant qui est aussi un nom de famille : plus jamais remplacé à tort ; l'envoi est refusé (faux refus connu).
    expect(lire('Roc a appelé. Un roc est tombé.')).toBe(REFUS)
    // Mot qui figure aussi dans un nom protégé (« Résidence du Maréchal ») : hors de ce nom cité en entier, il fait refuser l'envoi.
    expect(lire('Le Maréchal a signé ; Mme Maréchal aussi ; Enora Maréchal enfin')).toBe(REFUS)
    expect(lire('Résidence du Maréchal : Mme Maréchal a signé ; Enora Maréchal aussi')).toBe('Résidence du Maréchal : Personne 1 a signé ; Personne 1 aussi')
  })

  it('contrôle final : dit si un nom complet connu figure encore, sans jamais le rendre', () => {
    expect(contientNomComplet(repertoire, { a: ['Dossier de maëlle  TRÉVIGNON'] })).toBe(true)
    expect(contientNomComplet(repertoire, { texte: 'atelier brumaire' })).toBe(true)
    expect(contientNomComplet(repertoire, { 'Trevoux Yannig': 1 })).toBe(true)
    expect(contientNomComplet(repertoire, { texte: 'Copropriétaire 1, Trévignon. Maëlle ! Trévignon et le Rocher' })).toBe(false)
    // Une virgule ne relie plus les mots d'un nom pour le remplacement ; le contrôle final entier, lui, voit le nom.
    expect(contientNomComplet(repertoire, { texte: 'Copropriétaire 1, Trévignon, Maëlle. Trévignon et le Rocher' })).toBe(false)
    expect(refuse(repertoire, { texte: 'Copropriétaire 1, Trévignon, Maëlle. Trévignon et le Rocher' })).toBe(true)
    const { donnees } = pseudonymiserAvecRepertoire({ message: 'Maëlle Trévignon, Atelier Brumaire et Trevoux Yannig' }, repertoire)
    expect(contientNomComplet(repertoire, donnees)).toBe(false)
  })

  it('borne de temps : 1 000 noms, envoi d’environ 180 000 caractères avec un nom par phrase', () => {
    // Initiales variées, comme dans une vraie base (les noms d'un fichier ne commencent pas tous par la même lettre).
    const initiale = (i: number) => 'ABCDEFGHIJKLMNOPRSTUVY'[i % 21]
    const personnes = Array.from({ length: 800 }, (_, i) => `${initiale(i * 7)}rénom${i} ${i % 3 === 0 ? 'de ' : ''}${initiale(i)}erfictif${i}`)
    const prestataires = Array.from({ length: 200 }, (_, i) => `${initiale(i * 5)}ntreprise Fictive${i} SARL`)
    const debutRepertoire = performance.now()
    const grand = creerRepertoireNoms({ coproprietaires: personnes, prestataires, personnes: [], complets: [], proteges: ['Rocheville'] })
    expect(performance.now() - debutRepertoire).toBeLessThan(1000)
    const phrase = (i: number) => `${personnes[i % 800]} doit 120 € et ${prestataires[i % 200]} intervient jeudi. `
    const texte = (taille: number, depart: number) => {
      let sortie = ''
      // Coupé à une fin de phrase : un nom tronqué (« Kerfictif3 » pour « Kerfictif37 ») n'est le nom de personne.
      for (let i = depart; sortie.length + phrase(i).length <= taille; i++) sortie += phrase(i)
      return sortie
    }
    const envoi = {
      contexte: { notificationsRecentes: Array.from({ length: 55 }, (_, i) => ({ description: texte(1000, i * 13) })) },
      historique: Array.from({ length: 20 }, (_, i) => ({ role: 'user', content: texte(6000, i * 101) })),
      message: texte(4000, 7),
    }
    expect(JSON.stringify(envoi).length).toBeGreaterThan(170_000)
    const debut = performance.now()
    const { donnees, retablir } = pseudonymiserAvecRepertoire(envoi, grand, { contexte: envoi.contexte })
    expect(performance.now() - debut).toBeLessThan(5000)
    const debutControle = performance.now()
    expect(refuse(grand, donnees)).toBe(false)
    // Mesuré le 25/12/2026 : 0,4 s seul, 0,55 s dans la série complète. Borne large : elle arrête un calcul qui
    // s'emballe, pas un poste chargé.
    expect(performance.now() - debutControle).toBeLessThan(4000)
    expect(JSON.stringify(donnees)).not.toMatch(/erfictif\d|Fictive\d/)
    const reponse = Array.from({ length: 400 }, (_, i) => `Copropriétaire ${i + 1} doit payer. `).join('').slice(0, 8000)
    const debutRetour = performance.now()
    expect(retablir(reponse)).toMatch(/erfictif\d/)
    expect(performance.now() - debutRetour).toBeLessThan(100)
  }, 30_000)
})

describe('champs de nom du contexte — une seule liste pour le navigateur et pour le serveur', () => {
  it('le contrôle du serveur (format-pseudonymes) vise exactement les champs que le navigateur remplace', () => {
    expect(CHAMPS_NOMS_CONTEXTE).toEqual(CHAMPS_NOMS.map(({ liste, champ }) => ({ liste, champ })))
  })

  it('champ de nom réduit à une civilité ou à une forme juridique : remplacé quand même (le serveur le refuserait en clair)', () => {
    const contexte = { coproprietairesDebiteurs: [{ nom: 'Mme' }, { nom: 'SCI' }, { nom: '—' }, { nom: '' }] }
    const { donnees } = pseudonymiserNoms({ contexte, message: 'La SCI et Mme la juge' }, contexte)
    expect(donnees.contexte.coproprietairesDebiteurs).toEqual([{ nom: 'Copropriétaire 1' }, { nom: 'Copropriétaire 2' }, { nom: '—' }, { nom: '' }])
    expect(donnees.message).toBe('La SCI et Mme la juge')
    expect(nomsDuContexteAuFormat(donnees.contexte)).toBe(true)
    expect(nomsDuContexteAuFormat(contexte)).toBe(false)
  })
})

describe('pseudonymiserAvecRepertoire — signes diacritiques hors du français', () => {
  it('nom tchèque, roumain, turc ou polonais : reconnu avec ou sans ses signes, en entier comme par un mot', () => {
    const repertoire = creerRepertoireNoms({
      coproprietaires: ['Bohumil Dvořáček', 'Ionuț Șerbănescu', 'Gülşen Yıldırımoğlu', 'Łukasz Wiśniowiecki'],
      prestataires: ['Zámečnictví Kopřiva SARL'], personnes: [], complets: [], proteges: [],
    })
    const lire = lecteur(repertoire)
    expect(lire('Bohumil Dvořáček puis Dvořáček, puis bohumil dvoracek')).toBe(REFUS)
    expect(lire('Ionuț Șerbănescu, Mme Serbanescu et Gülşen Yıldırımoğlu')).toBe('Copropriétaire 1, Copropriétaire 1 et Copropriétaire 2')
    expect(lire('Łukasz Wiśniowiecki et Zámečnictví Kopřiva')).toBe('Copropriétaire 1 et Prestataire 1')
    expect(refuse(repertoire, 'BOHUMIL DVOŘÁČEK')).toBe(true)
  })
})

/**
 * Corrections de la relecture du 19/12/2026. Tous les noms sont inventés pour ce test.
 */
describe('pseudonymiserAvecRepertoire — corrections de la relecture du 19/12/2026', () => {
  const noms: NomsConnus = {
    coproprietaires: ['Jean Duffour', 'Ondine Kervaliec'],
    prestataires: ['Atelier Brumaire SARL'],
    personnes: [],
    complets: [
      // Personne morale (civilité « S.C.I. », nom d'un seul mot), payeur d'un relevé, libellé d'un compte 450.
      { role: 'Copropriétaire', nom: 'KERZAOUEN' },
      { role: 'Personne', nom: 'PLOUGONVEN' },
      { role: 'Copropriétaire', nom: 'Succession Guivarch' },
      { role: 'Copropriétaire', nom: 'Indivision Lostanvec Pradigou' },
      // Contacts d'entreprise sans civilité : des services, pas des personnes.
      { role: 'Personne', nom: 'Service dépannage' },
      { role: 'Personne', nom: 'Centre de relation clients' },
    ],
    proteges: ['Couvreur', 'Rocheville'],
  }
  const repertoire = creerRepertoireNoms(noms)
  const lire = lecteur(repertoire)

  it('source « nom complet seulement » d’un seul mot distinctif : reconnu écrit comme un nom propre ou après une civilité', () => {
    expect(lire('La SCI Kerzaouen doit 3 000 € ; relancer KERZAOUEN.')).toBe(REFUS)
    expect(lire('Virement de PLOUGONVEN reçu ; Plougonven rappelle.')).toBe('Virement de PLOUGONVEN reçu ; Plougonven rappelle.')
    expect(lire('Écrire à mme plougonven')).toBe('Écrire à Personne 1')
    // Un seul mot distinctif derrière « Succession », « Indivision », « SCI »… : même règle.
    expect(lire('Guivarch a payé ; compte Succession Guivarch soldé')).toBe(REFUS)
    const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: 'Relancer Kerzaouen' }, repertoire)
    expect(refuse(repertoire, donnees)).toBe(false)
    expect(retablir('Relance de Copropriétaire 1 faite.')).toBe('Relance de Copropriétaire 1 faite.')
  })

  it('limites figées de cette règle : mot seul en minuscules (L1) ; plusieurs mots distinctifs, aucun n’est reconnu seul', () => {
    expect(lire('un plougonven, puis kerzaouen')).toBe('un plougonven, puis kerzaouen')
    expect(lire('Pradigou absent ; Lostanvec aussi')).toBe('Pradigou absent ; Lostanvec aussi')
  })

  it('contact d’entreprise sans civilité (« Service dépannage ») : ses mots ne sont jamais remplacés seuls', () => {
    expect(lire('Dépannage ascenseur. Service de nettoyage. Centre de tri, relation suivie, clients absents.')).toBe(
      'Dépannage ascenseur. Service de nettoyage. Centre de tri, relation suivie, clients absents.',
    )
    // Reprise du 22/12/2026 : un libellé sans mot propre n'est plus remplacé dans un texte (il abîmait une phrase ordinaire).
    expect(lire('Appeler le service dépannage')).toBe('Appeler le service dépannage')
  })

  it('texte collé depuis un PDF : ligature (« ﬀ », « ﬁ ») et césure invisible dans un nom, reconnus ; le contrôle final lit de même', () => {
    expect(lire('Client : Jean Du\uFB00our')).toBe('Client : Copropriétaire 1')
    expect(lire('Client : Ondine Ker\u00ADvaliec, puis Kerva\u200Bliec')).toBe(REFUS)
    expect(lire('Devis de Du\uFB03our ? Non : de Du\uFB00our.')).toBe(REFUS)
    expect(refuse(repertoire, 'Client : JEAN DU\uFB00OUR')).toBe(true)
    expect(refuse(repertoire, { 'Ondine Ker\u00ADvaliec': 1 })).toBe(true)
    // Rien d'autre ne change dans le texte envoyé : exposant, espace insécable, points de suspension.
    expect(lire('120 m² × 95,00\u00A0€… n° 3')).toBe('120 m² × 95,00\u00A0€… n° 3')
  })

  it('contexte dont un prestataire a un métier ou une ville vide : le répertoire de la base sert tel quel (rien n’est reconstruit)', () => {
    const contexte = (ville: string, metier: string) => ({ prestataires: [{ nom: 'Atelier Brumaire SARL', metier, ville }] })
    expect(completerRepertoire(repertoire, { contexte: contexte('Rocheville', 'Couvreur') })).toBe(repertoire)
    expect(completerRepertoire(repertoire, { contexte: contexte('', 'Couvreur') })).toBe(repertoire)
    expect(completerRepertoire(repertoire, { contexte: contexte('—', ' ') })).toBe(repertoire)
    expect(completerRepertoire(repertoire, { contexte: contexte('Trémazan', 'Couvreur') })).not.toBe(repertoire)
  })
})

/**
 * Corrections du contrôle final du 19/12/2026. Tous les noms sont inventés pour ce test.
 */
describe('pseudonymiserAvecRepertoire — corrections du contrôle final du 19/12/2026', () => {
  const LIGATURE = 'Jean Du\uFB00our'
  const CESURE = 'Ondine Ker\u00ADvaliec'

  it('nom enregistré dans la base avec une ligature ou une césure invisible : reconnu, que le texte les porte ou non', () => {
    const repertoire = creerRepertoireNoms({ coproprietaires: [LIGATURE, CESURE], prestataires: [], personnes: [], complets: [], proteges: [] })
    const lire = lecteur(repertoire)
    expect(lire('Jean Duffour doit 120 € ; Duffour rappelle ; M. Du\uFB00our aussi')).toBe(REFUS)
    expect(lire(`${LIGATURE} doit 120 €`)).toBe('Copropriétaire 1 doit 120 €')
    expect(lire('Ondine Kervaliec, puis Kervaliec, puis Mme Ker\u00ADvaliec')).toBe(REFUS)
    expect(lire(CESURE)).toBe('Copropriétaire 1')
    // Contrôle final : vrai sur un nom resté en clair, avec ou sans la ligature ou la césure.
    expect(refuse(repertoire, { texte: 'Relance de JEAN DUFFOUR' })).toBe(true)
    expect(refuse(repertoire, { texte: `Relance de ${LIGATURE}` })).toBe(true)
    expect(refuse(repertoire, { 'ondine kervaliec': 1 })).toBe(true)
    // Le vrai nom rétabli est celui de la fiche, tel qu'il est enregistré.
    const { retablir } = pseudonymiserAvecRepertoire({ message: 'Jean Duffour' }, repertoire)
    expect(retablir('Écrire à Copropriétaire 1.')).toBe(`Écrire à ${LIGATURE}.`)
  })

  it('champ de nom du contexte écrit avec une ligature ou une césure : remplacé par un pseudonyme seul, au format attendu par le serveur', () => {
    const contexte = {
      coproprietairesDebiteurs: [{ nom: LIGATURE, solde: -120 }, { nom: CESURE, solde: -60 }],
      notificationsRecentes: [{ titre: 'Relance', description: 'Relance de Jean Duffour, puis de Mme Kervaliec' }],
    }
    const { donnees } = pseudonymiserNoms({ contexte, message: 'M. Duffour a-t-il payé ?' }, contexte)
    expect(donnees.contexte.coproprietairesDebiteurs.map(({ nom }) => nom)).toEqual(['Copropriétaire 1', 'Copropriétaire 2'])
    expect(nomsDuContexteAuFormat(donnees.contexte)).toBe(true)
    expect(donnees.contexte.notificationsRecentes[0].description).toBe('Relance de Copropriétaire 1, puis de Copropriétaire 2')
    expect(donnees.message).toBe('Copropriétaire 1 a-t-il payé ?')
    const vide = creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] })
    expect(refuse(completerRepertoire(vide, { contexte }), donnees)).toBe(false)
    expect(refuse(completerRepertoire(vide, { contexte }), { texte: 'jean duffour' })).toBe(true)
  })

  it('nom de l’écran écrit avec une ligature (expéditeur d’un courriel) : reconnu dans le texte', () => {
    const vide = creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] })
    const { donnees } = pseudonymiserAvecRepertoire({ message: 'Répondre à Jean Duffour ; M. Duffour attend' }, vide, { nomsEcran: [LIGATURE] })
    expect(donnees.message).toBe('Répondre à Personne 1 ; Personne 1 attend')
    // Nom de l'écran cité seul, sans civilité : pas remplacé, l'envoi est refusé (décision du 19/12/2026).
    expect(lecteur(vide, { nomsEcran: [LIGATURE] })('Duffour attend')).toBe(REFUS)
  })

  it('mot unique d’une source secondaire déjà porté par une personne de la base : un seul pseudonyme, pas « A ou B »', () => {
    const repertoire = creerRepertoireNoms({
      coproprietaires: ['Ondine Kervaliec'],
      prestataires: [],
      personnes: [],
      // Payeur d'un relevé, libellé d'un compte 450.
      complets: [{ role: 'Personne', nom: 'MME KERVALIEC' }, { role: 'Copropriétaire', nom: 'M. et Mme KERVALIEC' }, { role: 'Personne', nom: 'PLOUGONVEN' }],
      proteges: [],
    })
    const lire = lecteur(repertoire)
    expect(lire('Virement de Mme Kervaliec ; Ondine Kervaliec confirme')).toBe('Virement de Copropriétaire 1 ; Copropriétaire 1 confirme')
    // Le mot seul n'est plus remplacé : l'envoi est refusé (décision du 19/12/2026).
    expect(lire('KERVALIEC a payé, Plougonven aussi')).toBe(REFUS)
  })

  it('limites figées (L7, L12) : contact sans civilité cité par son nom de famille, libellé de service ou payeur d’un seul mot courant', () => {
    const repertoire = creerRepertoireNoms({
      coproprietaires: [],
      prestataires: [],
      personnes: [],
      // Contacts d'un prestataire saisis sans civilité (une personne, un service), payeurs d'un relevé.
      complets: [
        { role: 'Personne', nom: 'Gurvan Lesneven' },
        { role: 'Personne', nom: 'Accueil' },
        { role: 'Personne', nom: 'TOTAL' },
        { role: 'Personne', nom: 'ORANGE' },
      ],
      proteges: [],
    })
    const lire = lecteur(repertoire)
    // L12 : la personne de contact n'est reconnue que par son nom complet ; son nom de famille seul part en clair.
    expect(lire('Gurvan Lesneven a rappelé ; Lesneven repasse jeudi ; M. Lesneven confirme')).toBe(
      'Personne 1 a rappelé ; Lesneven repasse jeudi ; Personne 2 confirme',
    )
    // Libellé de service ou payeur d'un seul mot courant : plus jamais remplacé seul, et il ne fait pas refuser l'envoi (L12).
    expect(lire('Accueil fermé le lundi ; un accueil chaleureux')).toBe('Accueil fermé le lundi ; un accueil chaleureux')
    expect(lire('Total des charges : 1 200 € ; le total est juste. Orange a prélevé 30 €.')).toBe('Total des charges : 1 200 € ; le total est juste. Orange a prélevé 30 €.')
  })
})

describe('pseudonymiserAvecRepertoire — corrections du second contrôle du 19/12/2026', () => {
  const repertoire = creerRepertoireNoms({
    coproprietaires: ['Jean Duffour', 'Ondine Kervaliec'],
    prestataires: ['Plomberie Lostanvec SARL'],
    personnes: [],
    complets: [],
    proteges: [],
  })
  const lire = lecteur(repertoire)

  it('nom complet de plusieurs mots bordé d’un trait d’union, ou relié par un tiret bas : remplacé, et vu par le contrôle final', () => {
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Pièce Facture-Jean-Duffour.pdf', 'Pièce Facture-Copropriétaire 1.pdf'],
      ['releve-Ondine-Kervaliec.pdf', 'releve-Copropriétaire 1.pdf'],
      ['Ondine-Kervaliec-releve.pdf', 'Copropriétaire 1-releve.pdf'],
      ['Devis-Plomberie-Lostanvec.pdf', 'Devis-Prestataire 1.pdf'],
      ['Facture_Plomberie_Lostanvec.pdf', 'Facture_Prestataire 1.pdf'],
      ['Relance de Jean_Duffour', 'Relance de Copropriétaire 1'],
      ['Dossier Duffour_Jean-2026', 'Dossier Copropriétaire 1-2026'],
    ]
    for (const [texte, attendu] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(refuse(repertoire, { [texte]: 1 }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
      expect(refuse(repertoire, { texte: lire(texte) }), texte).toBe(false)
    }
    const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: 'Facture-Jean-Duffour.pdf' }, repertoire)
    expect(retablir(`Pièce lue : ${donnees.message}`)).toBe('Pièce lue : Facture-Jean Duffour.pdf')
  })

  it('mot seul relié par un trait d’union, nom collé à un mot par sa majuscule, dans un texte libre : pas remplacés, envoi refusé', () => {
    // Anciennes limites L1 : ces formes ne sont toujours pas remplacées, mais elles ne partent plus (décision du 19/12/2026).
    for (const texte of ['2026-12-Duffour.pdf', 'FactureDuffour.pdf', 'Livraison à Lostanvec-sur-Mer']) {
      expect(lire(texte), texte).toBe(REFUS)
    }
    // Ce qui précède le trait d'union reste collé au pseudonyme ; la réponse se rétablit avec le nom de la fiche.
    expect(lire('Marie-Jean Duffour a écrit')).toBe('Marie-Copropriétaire 1 a écrit')
    // Mots du nom qui ne se suivent pas dans le nom enregistré (un prénom entre eux) : pas remplacés, l'envoi est refusé.
    const troisMots = creerRepertoireNoms({ coproprietaires: ['Jean Pierre Duffour'], prestataires: [], personnes: [], complets: [], proteges: [] })
    expect(pseudonymiserAvecRepertoire({ message: 'jean duffour doit ; Jean Duffour doit' }, troisMots).donnees.message).toBe('jean duffour doit ; Jean Duffour doit')
    expect(refuse(troisMots, { texte: 'jean duffour' })).toBe(true)
  })

  it('nom enregistré avec une initiale intercalée : reconnu sans elle, quelle que soit la casse, et vu par le contrôle final', () => {
    const avecInitiale = creerRepertoireNoms({ coproprietaires: ['Jean P. Duffour', 'J. Kervaliec'], prestataires: [], personnes: [], complets: [], proteges: [] })
    const lireAvec = lecteur(avecInitiale)
    expect(lireAvec('jean duffour doit 120 € ; DUFFOUR JEAN aussi ; Jean P. Duffour ; jean p duffour')).toBe(
      'Copropriétaire 1 doit 120 € ; Copropriétaire 1 aussi ; Copropriétaire 1 ; Copropriétaire 1',
    )
    expect(refuse(avecInitiale, { texte: 'relance de jean duffour' })).toBe(true)
    expect(refuse(avecInitiale, { texte: 'relance de duffour jean' })).toBe(true)
    // Une initiale et un seul autre mot : le mot seul n'est pas remplacé, l'envoi est refusé.
    expect(lireAvec('kervaliec doit ; Kervaliec doit')).toBe(REFUS)
    expect(refuse(avecInitiale, { texte: 'kervaliec' })).toBe(true)
  })

  it('effets figés (L12) : libellé secondaire seul dans un champ, puis dans une phrase ; deux libellés au même mot', () => {
    const base = creerRepertoireNoms({
      coproprietaires: ['Ondine Kervaliec'],
      prestataires: [],
      personnes: [],
      complets: [{ role: 'Personne', nom: 'MME KERVALIEC' }, { role: 'Personne', nom: 'MME PRADIGOU' }, { role: 'Personne', nom: 'M. PRADIGOU' }],
      proteges: [],
    })
    const { donnees, retablir } = pseudonymiserAvecRepertoire({ releve: 'MME KERVALIEC', message: 'Virement de Mme Kervaliec reçu ? Mme Pradigou a payé' }, base)
    // Le champ entier garde le pseudonyme du libellé ; dans la phrase, le même nom prend celui du copropriétaire.
    expect(donnees).toEqual({ releve: 'Personne 1', message: 'Virement de Copropriétaire 1 reçu ? Personne 2 a payé' })
    expect(retablir('Copropriétaire 1 a payé ; Personne 1 aussi ; Personne 2 aussi')).toBe('Ondine Kervaliec a payé ; MME KERVALIEC aussi ; MME PRADIGOU aussi')
    // Sans civilité, le mot du libellé n'est plus remplacé : l'envoi est refusé (décision du 19/12/2026).
    expect(lecteur(base)('Pradigou a payé')).toBe(REFUS)
  })
})

describe('pseudonymiserAvecRepertoire — corrections du contrôle du 19/12/2026 (points, chiffres, priorité du nom exact)', () => {
  const vide = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
  const lireAvec = (noms: Partial<NomsConnus>) => {
    const repertoire = creerRepertoireNoms({ ...vide, ...noms })
    return {
      repertoire,
      lire: lecteur(repertoire),
      aller: (message: string) => pseudonymiserAvecRepertoire({ message }, repertoire),
    }
  }

  it('nom enregistré avec des points, cité sans eux, avec d’autres ou sans sa forme juridique pointée : remplacé, et vu par le contrôle final', () => {
    const { repertoire, lire } = lireAvec({ prestataires: ['Ets. Lostanvec', 'A.B.C. Plomberie', 'Atelier Brumaire S.A.R.L.', 'DEF Toiture', 'Sté Pradivel'] })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Devis Ets. Lostanvec reçu', 'Devis Prestataire 1 reçu'],
      ['Devis Ets Lostanvec reçu', 'Devis Prestataire 1 reçu'],
      ['devis ets lostanvec reçu', 'devis Prestataire 1 reçu'],
      ['Facture A.B.C. Plomberie.', 'Facture Prestataire 1.'],
      ['Facture A.B.C Plomberie', 'Facture Prestataire 1'],
      ['Facture ABC Plomberie', 'Facture Prestataire 1'],
      ['Facture A B C Plomberie', 'Facture Prestataire 1'],
      ['Facture abc plomberie', 'Facture Prestataire 1'],
      ['Relancer Atelier Brumaire S.A.R.L. demain', 'Relancer Prestataire 1 demain'],
      ['Relancer Atelier Brumaire SARL demain', 'Relancer Prestataire 1 demain'],
      ['Relancer Atelier Brumaire demain', 'Relancer Prestataire 1 demain'],
      // Sigle enregistré en capitales, cité avec des points.
      ['Devis D.E.F. Toiture', 'Devis Prestataire 1'],
      ['Devis DEF Toiture', 'Devis Prestataire 1'],
      // Abréviation enregistrée sans point, citée avec son point.
      ['Devis Sté. Pradivel reçu', 'Devis Prestataire 1 reçu'],
      ['Devis ste pradivel reçu', 'Devis Prestataire 1 reçu'],
    ]
    for (const [texte, attendu] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
      expect(refuse(repertoire, { texte: lire(texte) }), texte).toBe(false)
    }
    // Un seul prestataire, quelle que soit la graphie, et le nom enregistré au retour.
    const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: 'A.B.C. Plomberie, ABC Plomberie puis A B C Plomberie' }, repertoire)
    expect(donnees.message).toBe('Prestataire 1, Prestataire 1 puis Prestataire 1')
    expect(retablir('Prestataire 1 a répondu')).toBe('A.B.C. Plomberie a répondu')
  })

  it('mots du nom reliés par un point (« jean.duffour ») : remplacés quelle que soit la casse, et vus par le contrôle final', () => {
    const { repertoire, lire } = lireAvec({ coproprietaires: ['Jean Duffour'], personnes: ['Jean P. Kervaliec'] })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['dossier jean.duffour en cours', 'dossier Copropriétaire 1 en cours'],
      ['Dossier Jean.Duffour.', 'Dossier Copropriétaire 1.'],
      ['DUFFOUR.JEAN', 'Copropriétaire 1'],
      ['pièce jean.p.kervaliec.pdf', 'pièce Personne 1.pdf'],
      ['pièce jean.kervaliec.pdf', 'pièce Personne 1.pdf'],
    ]
    for (const [texte, attendu] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(refuse(repertoire, { [texte]: 1 }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
    }
  })

  it('nom complet collé à un chiffre : remplacé, une espace gardée entre le pseudonyme et le chiffre ; nom seul collé à un chiffre : envoi refusé', () => {
    const { repertoire, lire, aller } = lireAvec({ coproprietaires: ['Jean Duffour'], prestataires: ['Plomberie 2000', 'Lostanvec'] })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Jean Duffour2026.pdf', 'Copropriétaire 1 2026.pdf'],
      ['2026Jean Duffour', '2026 Copropriétaire 1'],
      ['12duffour_jean34', '12 Copropriétaire 1 34'],
      ['Devis Plomberie 2000.pdf', 'Devis Prestataire 1.pdf'],
    ]
    // Reprise du 22/12/2026 : un prestataire d'un seul mot n'est plus remplacé dans un texte ; cité, il fait refuser l'envoi.
    expect(lire('Lostanvec2026')).toBe(REFUS)
    for (const [texte, attendu] of cas) {
      expect(lire(texte), texte).toBe(attendu)
      expect(refuse(repertoire, { texte: lire(texte) }), texte).toBe(false)
    }
    expect(refuse(repertoire, { texte: 'jean duffour2026' })).toBe(true)
    // Un nom qui finit par un chiffre n'est pas lu dans un nombre plus long ; un nom reste illisible collé à une lettre.
    expect(lire('Devis Plomberie 20001 ; Duffourcade')).toBe('Devis Plomberie 20001 ; Duffourcade')
    // Le nom de famille seul, collé à un chiffre ou à un mot par sa majuscule : pas remplacé, l'envoi est refusé.
    for (const texte of ['Duffour2026.pdf', 'FactureDuffour']) expect(lire(texte), texte).toBe(REFUS)
    const { donnees, retablir } = aller('Pièce Jean Duffour2026.pdf')
    expect(retablir(`Lu : ${donnees.message}`)).toBe('Lu : Pièce Jean Duffour 2026.pdf')
  })

  it('le nom exact d’une fiche l’emporte sur la variante d’une autre, dans les deux ordres d’enregistrement', () => {
    const paires: ReadonlyArray<readonly [string, string, string]> = [
      // [nom dont une variante est le nom exact de l'autre, cet autre nom, texte]
      ['Jean P. Duffour', 'Jean Duffour', 'Jean P. Duffour doit 10 € ; Jean Duffour doit 20 € ; jean duffour aussi'],
      ['Jean P. Duffour', 'Duffour Jean', 'Jean P. Duffour doit 10 € ; Duffour Jean doit 20 € ; duffour jean aussi'],
    ]
    for (const [avecInitiale, exact, texte] of paires) {
      for (const coproprietaires of [[avecInitiale, exact], [exact, avecInitiale]]) {
        const { aller } = lireAvec({ coproprietaires })
        const { donnees, retablir } = aller(texte)
        // Les numéros suivent l'ordre du texte, pas celui de la base : mêmes attentes dans les deux ordres d'enregistrement.
        const [a, b] = ['Copropriétaire 1', 'Copropriétaire 2']
        expect(donnees.message, coproprietaires.join(' | ')).toBe(`${a} doit 10 € ; ${b} doit 20 € ; ${b} aussi`)
        expect(retablir(`${a} / ${b}`)).toBe(`${avecInitiale} / ${exact}`)
      }
    }
    // Prestataires : « Atelier Brumaire » n'est pas « Atelier Brumaire SARL » s'il a sa propre fiche.
    for (const prestataires of [['Atelier Brumaire SARL', 'Atelier Brumaire'], ['Atelier Brumaire', 'Atelier Brumaire SARL']]) {
      const { aller } = lireAvec({ prestataires })
      const { donnees, retablir } = aller('Atelier Brumaire SARL facture ; Atelier Brumaire aussi')
      expect(donnees.message).toBe('Prestataire 1 facture ; Prestataire 2 aussi')
      expect(retablir('Prestataire 1 / Prestataire 2')).toBe('Atelier Brumaire SARL / Atelier Brumaire')
    }
  })
})

describe('pseudonymiserAvecRepertoire — corrections du tour 2 du 19/12/2026 (fermer la classe)', () => {
  const vide = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
  const lireAvec = (noms: Partial<NomsConnus>) => {
    const repertoire = creerRepertoireNoms({ ...vide, ...noms })
    return {
      repertoire,
      lire: lecteur(repertoire),
      aller: (message: string) => pseudonymiserAvecRepertoire({ message }, repertoire),
    }
  }
  const personne = (nom: string) => ({ role: 'Personne' as const, nom })

  it('civilité collée à un chiffre, ou collée au nom par son point : la personne citée est remplacée', () => {
    const { lire, aller } = lireAvec({ complets: [personne('Gurvan Lesneven'), personne('TREVOUX YANNIG')], prestataires: ['Ets. Lostanvec'] })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['20261203Mme Trevoux.pdf', '20261203 Personne 1.pdf'],
      ['2026M. Lesneven.pdf', '2026 Personne 1.pdf'],
      ['2026M.Lesneven.pdf', '2026 Personne 1.pdf'],
      ['2026Mme Lostanvec.pdf', '2026 Personne 1.pdf'],
      ['Facture2026Mme Velasque.pdf', 'Facture2026 Personne 1.pdf'],
      ['Voir M.Velasque demain', 'Voir Personne 1 demain'],
      ['12MM. Velasque et Lesneven', '12MM. Personne 1 et Personne 2'],
    ]
    for (const [texte, attendu] of cas) expect(lire(texte), texte).toBe(attendu)
    const { donnees, retablir } = aller('Pièce 20261203Mme Trevoux.pdf')
    expect(retablir(`Lu : ${donnees.message}`)).toBe('Lu : Pièce 20261203 Mme Trevoux.pdf')
    // Un sigle à points n'est pas « M. » suivi d'un nom.
    for (const texte of ['Assureur M.A.I.F. prévenu', 'Caisse S.M.A.B.T.P. prévenue']) expect(lire(texte), texte).toBe(texte)
  })

  it('unité « m » ou « me » collée à un chiffre : jamais une civilité ; « Mme » et « M. » collées à un chiffre en restent', () => {
    const { lire } = lireAvec({ coproprietaires: ['Pierre Morlaix', 'Basile Roc', 'Rose Petit'] })
    for (const texte of ['mur de 2m pierre apparente', 'dalle de 12M pierre']) expect(lire(texte), texte).toBe(texte)
    // « roc » et « petit » sont aussi le nom de famille de quelqu'un : jamais lus comme une personne citée après une
    // civilité, mais l'envoi est refusé (faux refus connu) ; « pierre », prénom courant, ne bloque pas.
    for (const texte of ['150m roc', '2me petit étage']) expect(lire(texte), texte).toBe(REFUS)
    expect(lire('2026Mme roc')).toBe('2026 Copropriétaire 1')
    expect(lire('2026M. petit')).toBe('2026 Copropriétaire 1')
  })

  it('personne morale ou prestataire au nom courant : sans sa forme juridique, ses mots ne sont pas remplacés', () => {
    const { lire } = lireAvec({
      coproprietaires: ['Ana de Sá'],
      prestataires: ['SARL du Parc', 'Atelier Brumaire SARL'],
      complets: [{ role: 'Copropriétaire', nom: 'SCI Les Tilleuls' }, personne('SARL du Moulin'), personne('S.C.I. du Port'), personne('SAS de la Gare'), { role: 'Copropriétaire', nom: 'S.C.I. Pradigou Lanvern' }],
      proteges: ['Résidence Les Tilleuls'],
    })
    for (const texte of ['Où en est la Résidence Les Tilleuls ?', 'Élaguer les tilleuls', 'Facture élagage Les Tilleuls.pdf']) expect(lire(texte), texte).toBe(texte)
    // Décision du 19/12/2026 : le seul mot propre d'une raison sociale (« Moulin », « Port », « Gare », « Parc ») n'est
    // toujours pas remplacé, mais il fait refuser l'envoi, même quand c'est un mot courant (faux refus connu).
    for (const texte of ['Réparer la roue du moulin', 'Quai du port : frais du port', 'Le local près de la gare ; le portail du parc']) expect(lire(texte), texte).toBe(REFUS)
    expect(lire('SCI Les Tilleuls doit 300 €')).toBe('Copropriétaire 1 doit 300 €')
    expect(lire('s.c.i. du port a payé')).toBe('Personne 1 a payé')
    expect(lire('La SARL du Parc et Atelier Brumaire')).toBe('La Prestataire 1 et Prestataire 2')
    // La variante sans forme juridique n'est remplacée que pour un prestataire. Pour une autre personne morale, deux
    // mots voisins de son nom ne sont pas remplacés et font refuser l'envoi.
    expect(lire('Pradigou Lanvern a payé')).toBe(REFUS)
    expect(lire('SCI Pradigou Lanvern a payé')).toBe('Copropriétaire 1 a payé')
    // « Sá » n'est pas une forme juridique à retirer du nom d'une personne ; « Ana » seul, prénom courant, n'est plus
    // remplacé et ne fait pas refuser l'envoi (point à valider).
    expect(lire('Ana de Oliveira a écrit')).toBe(REFUS)
  })

  it('même personne enregistrée dans les deux ordres par deux sources : un seul pseudonyme', () => {
    for (const secondaire of ['M DUFFOUR JEAN', 'DUFFOUR Jean']) {
      const { lire, aller } = lireAvec({ coproprietaires: ['Jean Duffour'], complets: [personne(secondaire)] })
      expect(lire(`Jean Duffour doit 300 €. Virement ${secondaire} 300 €.`), secondaire).toBe('Copropriétaire 1 doit 300 €. Virement Copropriétaire 1 300 €.')
      expect(lire(secondaire), secondaire).toBe('Copropriétaire 1')
      expect(aller('Jean Duffour').retablir('Copropriétaire 1')).toBe('Jean Duffour')
    }
    const { lire } = lireAvec({ coproprietaires: ['Jean Pierre Duffour'], complets: [personne('DUFFOUR JEAN PIERRE')] })
    expect(lire('Jean Pierre Duffour doit 300 €. Virement DUFFOUR JEAN PIERRE 300 €.')).toBe('Copropriétaire 1 doit 300 €. Virement Copropriétaire 1 300 €.')
  })

  it('jeton d’une adresse masquée (« <email:3edf9a01> ») : jamais relu, ni par le remplacement ni par le contrôle final', () => {
    const { repertoire, lire, aller } = lireAvec({ prestataires: ['EDF', 'Plomberie 2000'] })
    // Reprise n° 2 du 22/12/2026 : « EDF », prestataire d'un seul mot, est remplacé écrit comme dans sa fiche ; sous une autre
    // casse ou collé à autre chose, il ne l'est pas, et l'envoi est refusé.
    expect(lire('Écrire à <email:3edf9a01> ; EDF relance')).toBe('Écrire à <email:3edf9a01> ; Prestataire 1 relance')
    for (const texte of ['edf relance', 'Edf relance', '2026-12-EDF', 'EDF2026', 'EDF_2026']) expect(lire(texte), texte).toBe(REFUS)
    expect(lire('Écrire à <email:3edf9a01> demain')).toBe('Écrire à <email:3edf9a01> demain')
    expect(lire('<phone:0edf0000><iban:edf00000><address:1edf2edf>')).toBe('<phone:0edf0000><iban:edf00000><address:1edf2edf>')
    expect(refuse(repertoire, { texte: 'Écrire à <email:3edf9a01>' })).toBe(false)
    expect(refuse(repertoire, { texte: 'Écrire à 3edf9a01' })).toBe(true)
    const { donnees, retablir } = aller('EDF écrit à <email:3edf9a01>')
    expect(retablir(donnees.message)).toBe('EDF écrit à <email:3edf9a01>')
  })

  it('prénom ou nom court suivi d’un point puis d’une espace : fin de phrase, rien n’est fondu en un nom ; le nom de famille seul fait refuser l’envoi', () => {
    const lea = lireAvec({ coproprietaires: ['Léa Duffour'] })
    expect(lea.lire('Rendez-vous avec Léa. Duffour viendra aussi.')).toBe(REFUS)
    expect(lea.lire('vu léa. duffour')).toBe(REFUS)
    expect(lea.lire('Rendez-vous avec Léa. Mme Duffour viendra aussi.')).toBe('Rendez-vous avec Léa. Copropriétaire 1 viendra aussi.')
    const trois = lireAvec({ coproprietaires: ['Léa Duffour', 'Léa Morvan', 'Jean Duffour'] })
    expect(trois.lire('Ensuite Léa. Duffour a rappelé.')).toBe(REFUS)
    expect(lireAvec({ coproprietaires: ['Roy Martin'] }).lire('Voir M. Roy. Martin a signé.')).toBe(REFUS)
    // Un prestataire garde son abréviation pointée.
    expect(lireAvec({ prestataires: ['Sté Pradivel'] }).lire('Devis Sté. Pradivel reçu')).toBe('Devis Prestataire 1 reçu')
  })

  it('payeur d’un relevé au libellé de couple ou à la civilité abrégée : reconnu par son prénom et son nom', () => {
    const { repertoire, lire, aller } = lireAvec({
      complets: ['M. OU MME FALHUN CORENTIN', 'M. ET MME GUILCHER MAELA', 'MLE NEDELLEC ENORA', 'MR ET MME STANGUEN TREMEUR', 'MME OU M. PENNEC ELOUAN', 'M./MME LE GOFF ARMEL'].map(personne),
    })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Falhun Corentin a payé', 'Personne 1 a payé'],
      ['VIR SEPA FALHUN CORENTIN loyer', 'VIR SEPA Personne 1 loyer'],
      ['VIR M. OU MME FALHUN CORENTIN', 'VIR Personne 1'],
      ['Guilcher Maela a payé', 'Personne 1 a payé'],
      ['maela guilcher a payé', 'Personne 1 a payé'],
      ['NEDELLEC ENORA', 'Personne 1'],
      ['Stanguen Tremeur', 'Personne 1'],
      ['virement de Pennec Elouan', 'virement de Personne 1'],
      ['Armel Le Goff', 'Personne 1'],
    ]
    for (const [texte, attendu] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
    }
    const { donnees, retablir } = aller('Falhun Corentin a payé')
    expect(retablir(donnees.message)).toBe('M. OU MME FALHUN CORENTIN a payé')
  })

  it('mots d’un nom complet reliés par n’importe quel signe : jamais en clair, le contrôle final refuse l’envoi', () => {
    const { repertoire, lire } = lireAvec({
      coproprietaires: ['Ondine Kervaliec'],
      prestataires: ['Atelier Brumaire SARL'],
      complets: [personne('TREVOUX YANNIG'), personne('Gurvan Lesneven'), { role: 'Copropriétaire', nom: 'S.C.I. Pradigou Lanvern' }],
    })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Voir ondine–kervaliec demain', 'Voir Copropriétaire 1 demain'],
      ['ondine/kervaliec', 'Copropriétaire 1'],
      ['ondine;kervaliec', 'Copropriétaire 1'],
      ['ondine+kervaliec', 'Copropriétaire 1'],
      ['ondine%20kervaliec', 'Copropriétaire 1'],
      ['liste : kervaliec, ondine ; suite', 'liste : Copropriétaire 1 ; suite'],
      ['facture–ondine–kervaliec.pdf', 'facture–Copropriétaire 1.pdf'],
      ['[ondine][kervaliec].pdf', '[Copropriétaire 1].pdf'],
      ['TREVOUX, YANNIG', 'Personne 1'],
      ['Lesneven, Gurvan', 'Personne 1'],
      ['Lesneven/Gurvan', 'Personne 1'],
      ['Atelier – Brumaire', 'Prestataire 1'],
      ['S.C.I. Pradigou/Lanvern', 'Copropriétaire 1'],
      ['ondine (kervaliec)', 'Copropriétaire 1)'],
    ]
    // Décision du 19/12/2026 : ces signes ne relient plus les mots d'un nom pour le remplacement (la règle abîmait du
    // texte) ; le contrôle final lit le nom à travers eux et refuse l'envoi. La seconde colonne garde l'ancien résultat.
    for (const [texte] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(REFUS)
    }
    // Fin de phrase (« . », « ! », « ? », « … » suivis d'une espace) : le remplacement n'y lit pas un nom ; le contrôle
    // final, qui ne lit que des mots, refuse (faux refus possible quand le prénom finit une phrase).
    for (const texte of ['vu ondine. kervaliec ensuite', 'vu ondine ! kervaliec ensuite', 'et ondine ? kervaliec ensuite', 'ondine… kervaliec', 'Trevoux ? Yannig a payé. Trevoux. Yannig aussi']) {
      expect(lire(texte), texte).toBe(REFUS)
    }
  })

  it('prestataire enregistré avec un signe (« & », apostrophe, sigle, abréviation) : reconnu sous ses autres graphies', () => {
    const { repertoire, lire, aller } = lireAvec({ prestataires: ['A.B.C. Plomberie', 'Ets. Lostanvec', 'Kerbrat & Fils', 'L’Atelier du Zinc', 'Morvan et Fils', 'Plomberie 2.0'] })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Devis ABC. Plomberie reçu', 'Devis Prestataire 1 reçu'],
      ['Devis E.T.S. Lostanvec reçu', 'Devis Prestataire 1 reçu'],
      ['Kerbrat & Fils a livré', 'Prestataire 1 a livré'],
      ['Kerbrat et Fils a livré', 'Prestataire 1 a livré'],
      ['KERBRAT ET FILS', 'Prestataire 1'],
      ['Kerbrat&Fils', 'Prestataire 1'],
      ['Facture-Kerbrat&Fils.pdf', 'Facture-Prestataire 1.pdf'],
      ['Kerbrat_et_Fils.pdf', 'Prestataire 1.pdf'],
      ['Devis L’Atelier du Zinc', 'Devis Prestataire 1'],
      ["Devis L'Atelier du Zinc", 'Devis Prestataire 1'],
      ['Devis L Atelier du Zinc', 'Devis Prestataire 1'],
      ['L_Atelier_du_Zinc.pdf', 'Prestataire 1.pdf'],
      ['Morvan & Fils a livré', 'Prestataire 1 a livré'],
      ['Morvan&Fils', 'Prestataire 1'],
      ['Devis Plomberie 2.0 reçu', 'Devis Prestataire 1 reçu'],
      ['Devis Plomberie 2 0 reçu', 'Devis Prestataire 1 reçu'],
    ]
    for (const [texte, attendu] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
    }
    const { donnees, retablir } = aller('Kerbrat et Fils')
    expect(retablir(donnees.message)).toBe('Kerbrat & Fils')
  })

  it('contrôle final, clé d’objet : toute forme d’un nom y est vue', () => {
    const { repertoire } = lireAvec({ coproprietaires: ['Ondine Kervaliec', 'Basile Roc'], prestataires: ['Ets. Lostanvec'], proteges: ['Résidence Roc-sur-Mer'] })
    for (const cleObjet of ['Kervaliec', 'Mme Kervaliec', 'mme kervaliec', 'KERVALIEC', 'kervaliec', 'Ondine', 'Mme Velasque', 'Mme Lostanvec', 'Lostanvec', 'Roc', 'note Kervaliec2026']) {
      expect(refuse(repertoire, { notes: { [cleObjet]: 'à rappeler' } }), cleObjet).toBe(true)
    }
    // Dans une valeur, la forme sûre (civilité devant le nom) est remplacée, pas bloquée.
    for (const valeur of ['Mme Kervaliec', 'mme kervaliec', 'Mme Velasque', 'Mme Lostanvec']) {
      expect(refuse(repertoire, pseudonymiserAvecRepertoire({ notes: [valeur] }, repertoire).donnees), valeur).toBe(false)
    }
    for (const cleObjet of ['Roc-sur-Mer', 'coproprietes', 'taches', 'nomFichier', 'dateDuJour', 'Résidence Roc-sur-Mer']) {
      expect(refuse(repertoire, { notes: { [cleObjet]: 'à rappeler' } }), cleObjet).toBe(false)
    }
  })
})

describe('pseudonymiserAvecRepertoire — corrections du tour 3 du 19/12/2026', () => {
  const vide = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
  const lireAvec = (noms: Partial<NomsConnus>) => {
    const repertoire = creerRepertoireNoms({ ...vide, ...noms })
    return {
      repertoire,
      lire: lecteur(repertoire),
      allerRetour: (message: string) => {
        const { donnees, retablir } = pseudonymiserAvecRepertoire({ message }, repertoire)
        return retablir(donnees.message)
      },
    }
  }
  const personne = (nom: string) => ({ role: 'Personne' as const, nom })

  it('prestataire cité sans sa forme juridique : remplacé s’il lui reste deux mots hors particules (« et Fils », « Frères », « Société ») ; un seul (« Le Goffic ») : l’envoi est refusé', () => {
    const noms = ['Le Goffic SARL', 'SARL Kerdraon et Fils', 'Penvern Frères SAS', 'EURL Da Silveira', 'Société Trégonnec SA']
    const cas: ReadonlyArray<readonly [string, string, string]> = [
      ['Le Goffic SARL', 'Le Goffic a livré', REFUS],
      ['SARL Kerdraon et Fils', 'Devis Kerdraon et Fils reçu', 'Devis Prestataire 1 reçu'],
      ['Penvern Frères SAS', 'Penvern Frères passe lundi', 'Prestataire 1 passe lundi'],
      ['EURL Da Silveira', 'Facture Da Silveira', REFUS],
      ['Société Trégonnec SA', 'Société Trégonnec relancée', 'Prestataire 1 relancée'],
      // Un seul mot hors particules : ni les capitales, ni la majuscule, ni le signe entre les mots n'en font une forme sûre
      // (décision du 19/12/2026 ; le tour 3 les remplaçait, au prix de « le portail du parc »).
      ['Le Goffic SARL', 'Relancer LE GOFFIC', REFUS],
      ['Le Goffic SARL', 'Devis de le Goffic', REFUS],
      ['EURL Da Silveira', 'Facture-Da-Silveira.pdf', REFUS],
      // Avec sa forme juridique, le même nom est une forme sûre.
      ['Le Goffic SARL', 'le goffic sarl a livré', 'Prestataire 1 a livré'],
      // « & » pour « et ».
      ['SARL Kerdraon et Fils', 'Kerdraon & Fils a livré', 'Prestataire 1 a livré'],
      ['Société Trégonnec SA', 'la société Trégonnec', 'la Prestataire 1'],
      // Deux mots hors particules : quelle que soit la casse.
      ['Penvern Frères SAS', 'penvern frères passe lundi', 'Prestataire 1 passe lundi'],
      ['SARL Kerdraon et Fils', 'devis kerdraon et fils', 'devis Prestataire 1'],
    ]
    for (const [nom, texte, attendu] of cas) {
      const { repertoire, lire, allerRetour } = lireAvec({ prestataires: [nom, ...noms.filter((autre) => autre !== nom)] })
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
      if (attendu !== REFUS) expect(allerRetour(texte), texte).toContain(nom)
    }
    // Un seul mot hors particules, même en minuscules : pas remplacé, et il fait refuser l'envoi (« le portail du parc » :
    // faux refus connu, « Parc » est le seul mot propre de « SARL du Parc »).
    const { lire } = lireAvec({ prestataires: [...noms, 'SARL du Parc'] })
    for (const texte of ['le goffic a livré', 'facture da silveira', 'le portail du parc']) expect(lire(texte), texte).toBe(REFUS)
  })

  it('personne morale qui n’est pas un prestataire : jamais reconnue sans sa forme juridique (ses mots sont souvent des mots courants)', () => {
    const { repertoire, lire, allerRetour } = lireAvec({
      complets: [{ role: 'Copropriétaire', nom: 'SCI Belle Vue' }, { role: 'Copropriétaire', nom: 'SCI Saint Michel' }, personne('SARL Mont Blanc'), { role: 'Copropriétaire', nom: 'S.C.I. Pradigou Lanvern' }],
    })
    for (const texte of [
      'Appartement avec belle vue sur la mer',
      'Rendez-vous rue Saint-Michel, puis place Saint Michel',
      'Vue sur le Mont-Blanc depuis le lot 12',
      'côté belle vue',
      'Travaux rue Saint-Michel',
      // Limite L12 : deux mots distinctifs, cités sans la forme juridique.
      'Pradigou Lanvern a payé',
    ]) {
      // Décision du 19/12/2026 : toujours pas remplacés, mais deux mots voisins du nom font refuser l'envoi (faux refus
      // connus : « belle vue », « Saint-Michel », « Mont-Blanc »).
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(REFUS)
    }
    expect(allerRetour('SCI Belle Vue doit 300 € ; puis sci saint-michel ; SARL Mont Blanc')).toBe('SCI Belle Vue doit 300 € ; puis SCI Saint Michel ; SARL Mont Blanc')
    expect(lire('SCI Belle Vue doit 300 € ; la sci saint-michel aussi ; SARL Mont Blanc')).toBe('Copropriétaire 1 doit 300 € ; la Copropriétaire 2 aussi ; Personne 1')
    expect(lire('S.C.I. Pradigou Lanvern ; SCI Pradigou Lanvern')).toBe('Copropriétaire 1 ; Copropriétaire 1')
  })

  it('le nom exact d’une fiche n’est jamais avalé par la rotation d’un autre nom (prénom composé), dans une liste', () => {
    const { lire, allerRetour } = lireAvec({ coproprietaires: ['Jean-Pierre Duffour', 'Pierre Duffour', 'Jean Kervaliec', 'Marie-Claire Morlaix', 'Claire Morlaix', 'Marie Stanguen'] })
    for (const separateur of [', ', '\n', ' / ', ' - ', ' (', ' ']) {
      const texte = `Présents : Pierre Duffour${separateur}Jean Kervaliec`
      expect(lire(texte), texte).toBe(`Présents : Copropriétaire 1${separateur}Copropriétaire 2`)
      expect(allerRetour(texte), texte).toBe(texte)
    }
    expect(allerRetour('Claire Morlaix, Marie Stanguen et Jean Kervaliec')).toBe('Claire Morlaix, Marie Stanguen et Jean Kervaliec')
    expect(lire('Claire Morlaix, Marie Stanguen et Jean Kervaliec')).toBe('Copropriétaire 1, Copropriétaire 2 et Copropriétaire 3')
    // Le prénom composé reste reconnu, dans les deux ordres.
    expect(lire('Jean-Pierre Duffour ; DUFFOUR Jean Pierre ; Pierre Duffour')).toBe('Copropriétaire 1 ; Copropriétaire 1 ; Copropriétaire 2')
  })

  it('nom de famille qui est aussi une particule ou une forme juridique (« Le », « Sá », « Du », « Do ») : reconnu dans l’ordre inverse', () => {
    const cas: ReadonlyArray<readonly [string, string, string]> = [
      ['Minh Le', 'le minh a payé', 'Copropriétaire 1 a payé'],
      ['Minh Le', 'LE MINH a payé', 'Copropriétaire 1 a payé'],
      ['Minh Le', 'Le Minh a payé', 'Copropriétaire 1 a payé'],
      ['Ana Sá', 'sá ana a payé', 'Copropriétaire 1 a payé'],
      ['Ana Sá', 'Virement SÁ ANA', 'Virement Copropriétaire 1'],
      ['Wei Du', 'Du Wei a appelé', 'Copropriétaire 1 a appelé'],
      ['Anh Do', 'do anh a appelé', 'Copropriétaire 1 a appelé'],
      ['Minh Anh Le', 'LE MINH ANH a payé', 'Copropriétaire 1 a payé'],
    ]
    // Décision du 19/12/2026 : l'ordre inverse qui s'ouvre par une particule n'est plus remplacé (« Le Minh a payé » se
    // lit aussi « le … ») ; le contrôle final y voit deux mots du nom et refuse l'envoi. La troisième colonne garde
    // l'ancien résultat.
    for (const [nom, texte] of cas) {
      const { repertoire, lire } = lireAvec({ coproprietaires: [nom] })
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(REFUS)
    }
    // Payeur d'un relevé rattaché à la copropriétaire : son nom, tel qu'il est écrit sur le relevé, reste une clé.
    const { lire, allerRetour } = lireAvec({ coproprietaires: ['Minh Lê'], complets: [personne('M LE MINH')] })
    expect(lire('Virement LE MINH 300 € ; Minh Lê a payé')).toBe('Virement Copropriétaire 1 300 € ; Copropriétaire 1 a payé')
    expect(allerRetour('Virement LE MINH 300 €')).toBe('Virement Minh Lê 300 €')
  })

  it('nom et prénom de deux mots chacun (particule et prénom composé) : remplacés dans l’ordre enregistré et dans l’ordre inverse qui ne s’ouvre pas par une particule ; sinon l’envoi est refusé', () => {
    for (const noms of [{ complets: [personne('M LE GALLOUDEC JEAN PIERRE')] }, { coproprietaires: ['Jean-Pierre Le Galloudec'] }, { complets: [personne('DA SILVEIRA MARIE CLAIRE')] }]) {
      const { repertoire, lire } = lireAvec(noms)
      const [nom, prenom] = noms.complets?.[0].nom.startsWith('DA') ? ['Da Silveira', 'Marie-Claire'] : ['Le Galloudec', 'Jean-Pierre']
      for (const texte of [`${prenom} ${nom} a payé`, `${prenom.replace('-', ' ')} ${nom.toUpperCase()}`, `${nom.toUpperCase()} ${prenom.toUpperCase().replace('-', ' ')}`, `${nom} ${prenom}`, `${prenom.toLowerCase()} ${nom.toLowerCase()}`]) {
        expect(refuse(repertoire, { texte }), texte).toBe(true)
        // Fiche « Jean-Pierre Le Galloudec » : l'ordre inverse s'ouvre par la particule « Le », il n'est pas une forme sûre.
        const inverseDouteux = noms.coproprietaires !== undefined && texte.toLowerCase().startsWith('le ')
        expect(lire(texte).replace(/(?:Personne|Copropriétaire) 1/u, 'X'), texte).toBe(inverseDouteux ? REFUS : texte.endsWith(' a payé') ? 'X a payé' : 'X')
      }
    }
    // Un seul mot de nom : inchangé.
    expect(lireAvec({ complets: [personne('MME KERSAUDY MARIE CLAIRE')] }).lire('Marie-Claire Kersaudy')).toBe('Personne 1')
  })

  it('libellé de couple d’un relevé : « & », civilité à point collée à « OU », « MME. » ; le prénom et le nom se citent sans lui', () => {
    const { repertoire, lire, allerRetour } = lireAvec({ complets: ['MR & MME GOURVES ELOUAN', 'M.OU MME PENNEC TUGDUAL', 'M ET MME. RIOU KLERVI', 'MME+M CADIOU ERWANA', 'M.ET MME.ROPARS NEVEN'].map(personne) })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Gourves Elouan a payé', 'Personne 1 a payé'],
      ['Pennec Tugdual a payé', 'Personne 1 a payé'],
      ['RIOU KLERVI', 'Personne 1'],
      ['klervi riou', 'Personne 1'],
      ['Cadiou Erwana', 'Personne 1'],
      ['Neven Ropars', 'Personne 1'],
      ['VIR MR & MME GOURVES ELOUAN', 'VIR Personne 1'],
      ['VIR M.OU MME PENNEC TUGDUAL', 'VIR Personne 1'],
      ['VIR M ET MME. RIOU KLERVI', 'VIR Personne 1'],
      ['VIR Mr & Mme Gourves Elouan loyer', 'VIR Personne 1 loyer'],
    ]
    for (const [texte, attendu] of cas) {
      expect(refuse(repertoire, { texte }), texte).toBe(true)
      expect(lire(texte), texte).toBe(attendu)
    }
    expect(allerRetour('Gourves Elouan a payé')).toBe('MR & MME GOURVES ELOUAN a payé')
    // « M. Etienne X » n'est pas « M. ET … ».
    expect(lireAvec({ complets: [personne('M. ETIENNE CALVEZ')] }).lire('Etienne Calvez ; Calvez Etienne')).toBe('Personne 1 ; Personne 1')
  })

  it('mots d’un nom complet séparés par un caractère de contrôle, un exposant, un symbole quelconque ou un séparateur encodé : jamais en clair, le contrôle final refuse l’envoi', () => {
    const { repertoire, lire } = lireAvec({ coproprietaires: ['Ondine Kervaliec', 'Jean Duffour'], prestataires: ['Atelier Brumaire SARL'], complets: [personne('TREVOUX YANNIG')] })
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['VIR TREVOUX\u0001YANNIG', 'VIR Personne 1'],
      ['VIR TREVOUX\u0085YANNIG', 'VIR Personne 1'],
      ['vu ondine\u001fkervaliec', 'vu Copropriétaire 1'],
      ['vu ondine\u007fkervaliec', 'vu Copropriétaire 1'],
      ['jean²duffour', 'Copropriétaire 1'],
      ['jean\u00B9\u00B3duffour', 'Copropriétaire 1'],
      // Symboles, ponctuations et nombres hors des listes du clavier : Syriaque, lettres cerclées, tiret double, degré Celsius.
      ['ondine\u0700kervaliec', 'Copropriétaire 1'],
      ['ondine\u2460kervaliec', 'Copropriétaire 1'],
      ['ondine\u2E3Akervaliec', 'Copropriétaire 1'],

      ['Atelier\u{1D100}Brumaire', 'Prestataire 1'],
      // Séparateurs encodés : balise courante, entité HTML d'un signe, octet d'une adresse web qui n'est pas une lettre.
      ['Atelier<br>Brumaire', 'Prestataire 1'],
      ['Atelier</p><p>Brumaire', 'Prestataire 1'],
      ['TREVOUX&nbsp;YANNIG', 'Personne 1'],
      ['TREVOUX&#160;YANNIG', 'Personne 1'],
      ['ondine%2Ckervaliec', 'Copropriétaire 1'],
      ['ondine%20%20kervaliec', 'Copropriétaire 1'],
    ]
    // Décision du 19/12/2026 : ces signes ne relient plus les mots d'un nom pour le remplacement ; le contrôle final lit
    // le nom à travers eux et refuse l'envoi. La seconde colonne garde l'ancien résultat.
    for (const [texte] of cas) {
      expect(refuse(repertoire, { texte }), JSON.stringify(texte)).toBe(true)
      expect(lire(texte), JSON.stringify(texte)).toBe(REFUS)
    }
    // Anciennes limites L1, refusées elles aussi : lettre d'une autre écriture ou marque combinante entre les deux mots,
    // chiffre, retour à la ligne écrit en clair (« \n »), balise quelconque.
    for (const texte of ['ondine\u4E2Dkervaliec', 'ondine\u0301kervaliec', 'ondine2kervaliec', String.raw`ondine\nkervaliec`, 'ondine<x>kervaliec']) {
      expect(lire(texte), JSON.stringify(texte)).toBe(REFUS)
    }
    // Limites L1 qui restent : octet ou entité d'une lettre entre les deux mots (ils forment un seul mot avec une lettre
    // étrangère) ; « ℃ », qui se lit « °C », colle un « C » au second mot d'un payeur de relevé, dont un mot seul ne bloque pas.
    for (const texte of ['TREVOUX\u2103YANNIG']) {
      expect(lire(texte), JSON.stringify(texte)).toBe(texte)
    }
    // Reprise du 22/12/2026 : le texte brut est lu aussi ; l'octet ou l'entité y sépare les deux mots, le nom de famille bloque.
    for (const texte of ['ondine%C3%A9kervaliec', 'ondine&#233;kervaliec']) expect(lire(texte), JSON.stringify(texte)).toBe(REFUS)
  })

  it('deux personnes citées par leur prénom, reliées par « & », « / », « + » ou une virgule : jamais fondues en une troisième ; l’envoi est refusé', () => {
    const { lire } = lireAvec({ coproprietaires: ['Jean-Pierre Duffour', 'Pierre Duffour', 'Jean Kervaliec', 'Paul Martin'] })
    // Deux mots voisins d'un même nom (« Jean-Pierre Duffour ») : rien n'est remplacé, le contrôle final refuse (faux refus assumé).
    for (const texte of ['Jean & Pierre sont passés au bureau', 'Lots de Jean / Pierre', 'Jean + Pierre', 'Jean, Pierre et les autres', 'jean & pierre payé']) {
      expect(lire(texte), texte).toBe(REFUS)
    }
    // Prénom et nom d'une même fiche reliés par « & » : même refus.
    expect(lire('Paul & Martin ont signé')).toBe(REFUS)
    // Le prénom composé seul n'est plus une forme sûre (décision du 19/12/2026) : refusé ; avec le nom, remplacé.
    for (const texte of ['Jean-Pierre', 'Jean Pierre', 'jean_pierre', 'JEAN PIERRE']) expect(lire(texte), texte).toBe(REFUS)
    for (const texte of ['Jean-Pierre Duffour', 'jean_pierre_duffour', 'DUFFOUR JEAN PIERRE']) expect(lire(texte), texte).toBe('Copropriétaire 1')
  })

  it('nom protégé à traits d’union écrit sans eux : son mot qui est aussi le nom d’une personne reste intact', () => {
    const { repertoire, lire } = lireAvec({ coproprietaires: ['Basile Roc', 'Paul Martin'], proteges: ['Résidence Roc-sur-Mer', 'Saint-Martin', 'Résidence du Val-Martin'] })
    for (const texte of ['Résidence Roc sur Mer : fuite', 'Livraison à Saint Martin', 'AG du Val Martin', 'Mairie de Saint-Martin', 'DEVIS ROC SUR MER', 'Facture Roc_sur_Mer.pdf']) {
      expect(lire(texte), texte).toBe(texte)
      expect(refuse(repertoire, { [texte]: 1 }), texte).toBe(false)
    }
    // Le mot cité hors du nom protégé reste le nom de la personne : sans civilité, l'envoi est refusé ; avec, il est remplacé.
    expect(lire('Roc a écrit ; M. Martin aussi ; Martin rappelle')).toBe(REFUS)
    expect(lire('M. Roc a écrit ; M. Martin aussi')).toBe('Copropriétaire 1 a écrit ; Copropriétaire 2 aussi')
    expect(lire('Roc sur Mer : Basile Roc doit 10 €')).toBe('Roc sur Mer : Copropriétaire 1 doit 10 €')
  })

  it('variante d’un nom (sans forme juridique, autre ordre) qui se lit dans un nom protégé : écartée, la copropriété garde son nom', () => {
    const { repertoire, lire } = lireAvec({ prestataires: ['Roc Marine SARL'], coproprietaires: ['Glénan Azur'], proteges: ['Résidence Roc Marine', 'Résidence Azur Glénan'] })
    for (const texte of ['Ravalement de la Résidence Roc Marine voté', 'résidence roc marine', 'AG de la Résidence Azur Glénan', 'azur glénan']) {
      expect(lire(texte), texte).toBe(texte)
      expect(refuse(repertoire, { texte }), texte).toBe(false)
    }
    expect(lire('Roc Marine SARL a livré ; Glénan Azur a payé')).toBe('Prestataire 1 a livré ; Copropriétaire 1 a payé')
  })
})

/** Reprise du 22/12/2026 : formes retirées du remplacement parce qu'elles abîmaient du texte ordinaire ou un nom protégé. */
describe('pseudonymes — reprise du tour « bloquer si doute » : un texte ordinaire n’est pas réécrit', () => {
  const avec = (noms: Partial<NomsConnus>) => {
    const repertoire = creerRepertoireNoms({ ...VIDE, ...noms })
    return { repertoire, lire: lecteur(repertoire), aller: (message: string) => pseudonymiserAvecRepertoire({ message }, repertoire) }
  }

  it('nom protégé cité tel qu’il est enregistré : mis à l’abri, même s’il porte le nom entier d’une fiche (I5)', () => {
    const { lire, aller } = avec({ coproprietaires: ['Jean Moulin'], prestataires: ['Roc Marine SARL'], proteges: ['Résidence Jean Moulin', 'Résidence Roc Marine SARL'] })
    for (const texte of ['AG de la Résidence Jean Moulin', 'résidence jean moulin : fuite', 'Devis pour la Résidence Roc Marine SARL']) expect(lire(texte), texte).toBe(texte)
    expect(lire('Jean Moulin habite la Résidence Jean Moulin')).toBe('Copropriétaire 1 habite la Résidence Jean Moulin')
    const { donnees, retablir } = aller('Jean Moulin habite la Résidence Jean Moulin')
    expect(retablir(donnees.message)).toBe('Jean Moulin habite la Résidence Jean Moulin')
    // Hors du nom protégé, le nom cité en deux mots séparés par une virgule n'est pas une forme sûre : refus.
    expect(lire('jean, moulin')).toBe(REFUS)
  })

  it('prestataire d’un seul mot : remplacé seulement écrit comme dans sa fiche (reprise n° 2 du 22/12/2026) ; sous une autre graphie, il fait refuser l’envoi', () => {
    const { lire, aller } = avec({ prestataires: ['Horizon', 'EDF', 'A.B.C.'], proteges: ['Résidence Horizon'] })
    expect(lire('AG de la Résidence Horizon ; vue jusqu’à l’horizon.')).toBe('AG de la Résidence Horizon ; vue jusqu’à l’horizon.')
    // Tour 6 (décision du 23/12/2026) : texte changé (« EDF relance ; contrat EDF. » → « Relance EDF ; contrat EDF. ») — en
    // tête de phrase, de ligne, après « : » ou dans une suite de capitales, le mot n'est plus une forme sûre : refus.
    expect(lire('Relance EDF ; contrat EDF.')).toBe('Relance Prestataire 1 ; contrat Prestataire 1.')
    for (const texte of ['EDF relance ; contrat EDF.', 'Contrat :\nEDF relance', 'Fournisseur : EDF', 'DEVIS EDF RECU']) expect(lire(texte), texte).toBe(REFUS)
    for (const texte of ['devis edf', 'devis Edf', 'Devis ABC reçu', 'Devis A.B.C. reçu', 'FactureEDF', 'EDF-2026']) expect(lire(texte), texte).toBe(REFUS)
    // « Horizon » seul est aussi la copropriété citée sans « Résidence » : il part (limite L7).
    expect(lire('Horizon a livré')).toBe('Horizon a livré')
    // Son champ de nom, lui, est remplacé en entier (étape 0).
    expect(aller('EDF').donnees.message).toBe('Prestataire 1')
  })

  it('civilité devant le nom de famille d’un copropriétaire qui est aussi un prestataire d’un seul mot : la personne, pas l’entreprise', () => {
    const { aller } = avec({ coproprietaires: ['Jean Moulin'], prestataires: ['Moulin'] })
    const { donnees, retablir } = aller('Mme Moulin a payé.')
    expect(donnees.message).toBe('Copropriétaire 1 a payé.')
    expect(retablir(donnees.message)).toBe('Jean Moulin a payé.')
    // Sans civilité, le mot est aussi le nom de famille d'une personne de la base : doute, il n'est plus remplacé (reprise
    // n° 3 du 23/12/2026, essai inversé : il devenait « Prestataire 1 ») ; le contrôle final refuse l'envoi.
    expect(aller('Moulin a livré ; M. Moulin a payé.').donnees.message).toBe('Moulin a livré ; Copropriétaire 1 a payé.')
    // Après une civilité sans personne de ce nom : une personne citée.
    expect(avec({ prestataires: ['Kone'] }).aller('Mme Kone a appelé').donnees.message).toBe('Personne 1 a appelé')
  })

  it('prestataire d’un seul mot qui est aussi un mot d’une personne de la base ou un mot courant : pas remplacé, le contrôle final refuse (reprise n° 3)', () => {
    const homonyme = avec({ coproprietaires: ['Nathalie Martin', 'Armel Moulin'], prestataires: ['Martin', 'Moulin', 'Kone'] })
    for (const texte of ['Martin a payé ses charges du 2e trimestre.', 'Livraison rue Saint Martin.', 'Moulin conteste son appel de fonds.']) {
      expect(homonyme.aller(texte).donnees.message, texte).toBe(texte)
      expect(homonyme.lire(texte), texte).toBe(REFUS)
    }
    // Témoin : un prestataire d'un seul mot que personne d'autre ne porte reste remplacé. Tour 6 (décision du 23/12/2026) :
    // texte changé (« Kone passe jeudi… » → « Le technicien Kone passe jeudi… ») — en tête de phrase, refus.
    expect(homonyme.lire('Le technicien Kone passe jeudi ; contrat Kone.')).toBe('Le technicien Prestataire 1 passe jeudi ; contrat Prestataire 1.')
    expect(homonyme.lire('Kone passe jeudi ; contrat Kone.')).toBe(REFUS)
    // Mot des listes de mots courants (prénom, mot-outil) : pas une forme sûre non plus.
    const courant = avec({ prestataires: ['Martin', 'Plus'] })
    for (const texte of ['Livraison rue Saint Martin.', 'Plus de détails demain.']) expect(courant.aller(texte).donnees.message, texte).toBe(texte)
    expect(courant.lire('Livraison rue Saint Martin.')).toBe(REFUS)
    // Payeur d'un relevé qui porte le même mot et un autre mot propre, une mention ou une civilité : doute.
    for (const nom of ['TOTAL YANNIG', 'Succession Total', 'M TOTAL']) {
      expect(avec({ prestataires: ['Total'], complets: [{ role: 'Personne', nom }] }).aller('Total des charges : 1 200 €').donnees.message, nom).toBe('Total des charges : 1 200 €')
    }
    // Reprise n° 5 du 23/12/2026 : attente remise à celle d'avant la reprise n° 4. Le payeur qui porte le même mot avec
    // une forme juridique ou un autre mot (« TOTAL ENERGIES », « TOTAL SA », « TOTAL ») reste un doute : le mot n'est pas
    // remplacé, l'envoi est refusé. La reprise n° 4 réécrivait « Total HT » en « Prestataire 1 HT » (I4).
    for (const nom of ['TOTAL ENERGIES', 'TOTAL SA', 'SAS Total', 'TOTAL']) {
      const doute = avec({ prestataires: ['Total'], complets: [{ role: 'Personne', nom }] })
      for (const texte of ['Total des charges : 1 200 €', 'Total HT : 3 330,00 €', 'Le contrat Total est signé']) {
        expect(doute.aller(texte).donnees.message, `${nom} : ${texte}`).toBe(texte)
        expect(doute.lire(texte), `${nom} : ${texte}`).toBe(REFUS)
      }
    }
    for (const [prestataire, payeurs, texte] of [['Orange', ['ORANGE SA', 'ORANGE'], 'Orange vif pour la porte du hall.'], ['Petit', ['PETIT J'], 'Petit a payé ses charges.'], ['Durand', ['DURAND'], 'Durand a payé ses charges.'], ['Kone', ['KONE SA'], 'Le contrat Kone arrive à échéance.']] as const) {
      for (const nom of payeurs) {
        const doute = avec({ prestataires: [prestataire], complets: [{ role: 'Personne', nom }] })
        expect(doute.aller(texte).donnees.message, nom).toBe(texte)
        expect(doute.lire(texte), nom).toBe(REFUS)
      }
    }
  })

  it('raison sociale faite de mots de métier : remplacée avec sa forme juridique seulement', () => {
    const { lire } = avec({ prestataires: ['Sécurité Incendie SAS', 'Atelier Brumaire SARL'] })
    expect(lire('Contrôle annuel de la sécurité incendie')).toBe('Contrôle annuel de la sécurité incendie')
    expect(lire('Sécurité Incendie SAS passe jeudi ; Atelier Brumaire aussi')).toBe('Prestataire 1 passe jeudi ; Prestataire 2 aussi')
  })

  it('source secondaire dont le libellé n’a aucun mot propre (« Service dépannage ») : remplacée dans son champ seulement', () => {
    const { lire, aller } = avec({ complets: [{ role: 'Personne', nom: 'Service dépannage' }, { role: 'Personne', nom: 'Accueil travaux' }] })
    for (const texte of ['Appeler le Service dépannage', 'le service dépannage est fermé', 'accueil des travaux']) expect(lire(texte), texte).toBe(texte)
    expect(aller('Service dépannage').donnees.message).toBe('Personne 1')
  })

  it('civilité suivie d’une fonction ou d’un repère de l’immeuble : ce n’est pas une personne', () => {
    const { lire } = avec({})
    const intacts = [
      'Bâtiment M Escalier B', 'M. Le Président ouvre la séance', 'Mme La Présidente lève la séance', 'M. le Maire a répondu', 'Me Le Notaire a signé',
      'Cage M Porte 3', 'Lot M Cave 12', 'M. LE PRÉSIDENT OUVRE LA SÉANCE',
    ]
    for (const texte of intacts) expect(lire(texte), texte).toBe(texte)
    // Un nom à particule reste lu, comme un nom de famille qui est aussi un repère après une civilité à point.
    expect(lire('M. Le Goffic a écrit ; M Velasque aussi ; Mme Porte a appelé')).toBe('Personne 1 a écrit ; Personne 2 aussi ; Personne 3 a appelé')
  })
})
