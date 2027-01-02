/**
 * Listes de mots courants (formes repliées : minuscules, sans accents), communes au remplacement (ia/pseudonymes.ts)
 * et au contrôle final (ia/controle-envoi.ts). Aucune ne désigne une personne : elles disent quels mots d'un nom sont
 * aussi du texte ordinaire. Module sans dépendance.
 */

/**
 * Prénoms courants (forme repliée) : seuls, ils ne désignent personne (« Jean a appelé », « une pierre », « un jean »).
 * Plusieurs sont aussi des noms de famille répandus (« Martin », « Bernard ») : seuls, ils ne bloquent pas non plus.
 */
export const PRENOMS_COURANTS: ReadonlySet<string> = new Set(
  `jean pierre marie michel andre philippe rene louis alain jacques bernard marcel daniel roger robert paul claude christian henri georges nicolas
  francois patrick gerard christophe joseph julien maurice laurent frederic eric david stephane pascal sebastien alexandre thierry olivier thomas antoine
  raymond guy dominique charles didier marc vincent yves guillaume bruno serge maxime lucien emile albert francis jerome kevin romain anthony lucas hugo leo
  gabriel raphael arthur nathan enzo adam jules ethan noah theo mathieu matthieu benjamin clement quentin florian jeremy cedric fabrice franck gilles herve
  martin simon victor xavier yann loic denis remi remy gaston fernand leon jeanne francoise monique catherine nathalie isabelle jacqueline anne sylvie martine
  madeleine nicole suzanne helene christine marguerite denise louise christiane yvonne valerie sophie sandrine stephanie celine veronique chantal renee simone
  germaine julie patricia paulette annie camille lea emma chloe manon sarah laura pauline marion claire lucie charlotte alice juliette ines lina jade rose anna
  eva elodie aurelie emilie caroline virginie laurence brigitte odette michele michelle josette colette genevieve therese agnes cecile karine corinne laetitia
  melanie amelie audrey mathilde margaux clara zoe lola elise lucienne andree marcelle georgette henriette josephine`.split(/\s+/),
)

/**
 * Mots de métier et mots génériques d'une raison sociale (forme repliée) : du texte ordinaire, même à deux (« sécurité
 * incendie », « plomberie chauffage »). Neutres : ils ne comptent que voisins du seul mot propre d'un nom.
 */
export const MOTS_DE_METIER: ReadonlySet<string> = new Set(
  `atelier ateliers entreprise entreprises ets etablissement etablissements groupe cabinet agence service services plomberie plombier chauffage chauffagiste
  toiture toitures couverture couvreur electricite electricien maconnerie macon menuiserie menuisier peinture peintre serrurerie serrurier vitrerie vitrier
  nettoyage proprete ascenseur ascenseurs jardin jardins espaces verts paysage paysagiste batiment batiments travaux renovation construction constructions
  isolation etancheite ravalement facade facades carrelage platrerie charpente charpentier zinguerie sanitaire sanitaires climatisation depannage maintenance
  entretien securite incendie assurance assurances immobilier immobiliere syndic gestion expertise expertises conseil conseils diagnostic diagnostics geometre
  architecte architecture avocat avocats notaire notaires huissier etude banque credit mutuelle caisse energie energies eau eaux gaz telecom france ouest est
  nord sud bretagne atlantique habitat confort pro plus express general generale technique techniques solutions concept design multiservices compagnie
  international europe national regional`.split(/\s+/),
)

/** Mots-outils du français : un nom de famille qui en est un (« Ou », « On ») ne bloque que par la règle des deux mots. */
export const MOTS_OUTILS: ReadonlySet<string> = new Set(
  `un une au aux en a on il elle ils elles ne pas que qui quoi sa son ses ce cet cette ces se si ou par pour sur sous dans avec sans est sont ont
  mais donc or ni car je tu nous vous me te lui leur leurs mon ma mes ton ta tes notre votre nos vos tout tous toute toutes plus moins tres bien`.split(/\s+/),
)
