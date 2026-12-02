import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ID_REGLE_HONORAIRES_MISE_EN_DEMEURE,
  enchainerEtapeDossierSansDoublon,
  instancierModeleSansEtapesNeesDuCourrier,
  proposerHonorairesDuCourrier,
  regleCopieAuCsPourInfo,
  regleHonorairesMiseEnDemeure,
  type ContexteHonorairesCourrier,
  type CourrierDeclencheur,
  type LigneHonorairesCourrier,
} from '@/lib/administrateur-judiciaire/domain/etapes-courrier'
import {
  ALERTE_ACCUSE_ADRESSE_INCONNUE,
  CANAUX_ACCUSE_REALISATION,
  JOURS_SUIVI_ETAPE_AUTOMATIQUE,
  LIBELLES_CANAUX_ACCUSE_REALISATION,
  bilanDurees,
  canalAccuseRealisation,
  creerEtapeDossier,
  enchainerEtapeDeListe,
  enchainerEtapeDossier,
  realiserEtapeDossier,
  type NatureDemandeurEtape,
  type SaisieEtapeDossier,
} from '@/lib/administrateur-judiciaire/domain/etapes-dossier'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
import {
  courrierOrigineDeLElement,
  creerElement,
  type ElementAFacturer,
  type SaisieElement,
} from '@/lib/administrateur-judiciaire/domain/honoraires-facturation'
import {
  ETAPE_TYPE_COPIE_AU_CS_POUR_INFO,
  LIBELLES_USAGES_MODELE_ETAPES,
  USAGES_MODELE_ETAPES,
  ajouterEtapeModele,
  creerModeleListeControle,
  instancierModele,
  limitesDuModele,
  modeleDuDossier,
  processusDuModele,
  renommerModele,
  type ModeleListeControle,
} from '@/lib/administrateur-judiciaire/domain/modeles-etapes'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (page des questions produit, section C.4) sur les étapes de dossier : F22 (courrier d'origine
 * sur l'élément à facturer, contre les doublons), F23 (liste du contentieux sans « Copie au CS » quand la règle J64 est
 * active), F25 (délais d'une liste : choix actuels gardés), F26 (un seul usage par modèle, anti-doublon à
 * l'enchaînement), F27 (relance d'une étape automatique : 30 jours) et F28 (accusé de réalisation sans adresse
 * électronique). Domaine seul : aucun écran, aucune table. Données fictives.
 */

const DECISION = (n: number): RegExp => new RegExp(String.raw`Décision du 30/11/2026 \(questions produit, F${n}\)`)

/** Commentaire qui précède une déclaration du module (ramené sur une ligne). */
function commentaireAvant(module: string, declaration: string): string {
  const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${module}.ts`), 'utf8').replaceAll('\r\n', '\n')
  const fin = source.indexOf(declaration)
  if (fin < 0) throw new Error(`${module} : « ${declaration} » introuvable.`)
  return source.slice(source.lastIndexOf('/**', fin), fin).replaceAll(/\n\s*\*\s+/g, ' ')
}

const saisie = (surcharge: Partial<SaisieElement> = {}): SaisieElement => ({
  id: 'el-1',
  coproprieteId: 'copro-bois-fictif',
  mandatId: 'mandat-gestion',
  date: '2026-10-05',
  dossier: 'Gestion',
  nature: 'Honoraires',
  tarif: 'Gestion - HONORAIRES',
  calcul: 'Coût unitaire',
  quantite: 1,
  prixUnitaireHtDixMilliemes: 10_000_000,
  soumisTva: true,
  tauxTvaPct: 20,
  destinataire: 'Syndicat des copropriétaires',
  ...surcharge,
})


// ─── C.4 — Lignes d'honoraires d'un courrier (F22) ──────────────────────────────────────────

const AUJOURDHUI = '2026-11-16'
const contentieux = creerRattachement('Contentieux', 'C-3')
const ACTIF = { copieAuCsPourInfo: true }

const courrier = (surcharge: Partial<CourrierDeclencheur> = {}): CourrierDeclencheur => ({
  id: 'cour-1',
  modeleId: 'mod-med',
  modele: { famille: 'Contentieux', libelle: 'Mise en demeure de payer' },
  dateDepot: '2026-11-10',
  rattachements: [contentieux],
  coproprieteId: 'copro-bois-fictif',
  mandatId: 'M1',
  ...surcharge,
})

const LIGNES: LigneHonorairesCourrier[] = [
  { objet: 'frais_envoi', nature: 'AR', tarif: 'Gestion - RAR', quantite: 1, prixUnitaireHtDixMilliemes: 65_000, soumisTva: false, tauxTvaPct: 0, destinataire: 'Syndicat des copropriétaires' },
  { objet: 'forfait_mise_en_demeure', nature: 'Honoraires', tarif: 'Contentieux - MISE EN DEMEURE', quantite: 1, prixUnitaireHtDixMilliemes: 400_000, soumisTva: true, tauxTvaPct: 20, destinataire: 'Syndicat des copropriétaires' },
]

const contexteHonoraires = (surcharge: Partial<ContexteHonorairesCourrier> = {}): ContexteHonorairesCourrier => ({
  mission: 'judiciaire',
  aujourdhui: AUJOURDHUI,
  idElement: ({ regle, rang, dossier }) => `el:${regle.id}:${dossier.id}:${rang}`,
  ...surcharge,
})

describe('F22 — champ facultatif « courrier d’origine » sur l’élément à facturer, contre les doublons', () => {
  const regles = [regleHonorairesMiseEnDemeure({ lignes: LIGNES, active: true })]

  it('l’élément porte le courrier d’origine quand il est donné ; absent, vide ou blanc, il se lit null et aucune clé n’est ajoutée', () => {
    const avec = creerElement(saisie({ courrierOrigineId: ' cour-1 ' }), 'judiciaire')
    expect(avec.courrierOrigineId).toBe('cour-1')
    expect(courrierOrigineDeLElement(avec)).toBe('cour-1')
    const sans = creerElement(saisie(), 'judiciaire')
    expect('courrierOrigineId' in sans).toBe(false)
    expect(courrierOrigineDeLElement(sans)).toBeNull()
    expect('courrierOrigineId' in creerElement(saisie({ courrierOrigineId: '  ' }), 'judiciaire')).toBe(false)
    expect(courrierOrigineDeLElement({ courrierOrigineId: null })).toBeNull()
  })

  it('chaque ligne proposée porte le courrier qui la fait naître', () => {
    const { propositions, doublons } = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires())
    expect(propositions.map((p) => p.saisie.courrierOrigineId)).toEqual(['cour-1', 'cour-1'])
    expect(doublons).toEqual([])
  })

  it('second déclenchement du même courrier : rien de nouveau, l’élément déjà créé est cité', () => {
    const premier = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires())
    const crees = premier.propositions.map((p) => creerElement(p.saisie, 'judiciaire'))
    const second = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires({ elementsExistants: crees }))
    expect(second.propositions).toEqual([])
    expect(second.ecartees).toEqual([])
    expect(second.doublons).toEqual([
      expect.objectContaining({ regleId: ID_REGLE_HONORAIRES_MISE_EN_DEMEURE, rang: 1, objet: 'frais_envoi', elementId: crees[0].id }),
      expect.objectContaining({ regleId: ID_REGLE_HONORAIRES_MISE_EN_DEMEURE, rang: 2, objet: 'forfait_mise_en_demeure', elementId: crees[1].id }),
    ])
    expect(second.doublons[0].message).toContain(crees[0].id)
    expect(second.doublons[0].message).toMatch(/courrier cour-1/)
    expect(second.doublons[0].message).toMatch(/déjà/)
  })

  it('une seule des deux lignes déjà créée : seule l’autre est proposée ; un élément facturé compte aussi', () => {
    const premier = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires())
    const forfait: ElementAFacturer = { ...creerElement(premier.propositions[1].saisie, 'judiciaire'), statut: 'Facturé' }
    const second = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires({ elementsExistants: [forfait] }))
    expect(second.propositions.map((p) => p.objet)).toEqual(['frais_envoi'])
    expect(second.doublons.map((d) => d.elementId)).toEqual([forfait.id])
  })

  it('un autre courrier : nouvelles lignes, même nature et même tarif', () => {
    const premier = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires())
    const crees = premier.propositions.map((p) => creerElement(p.saisie, 'judiciaire'))
    const autre = proposerHonorairesDuCourrier(
      courrier({ id: 'cour-2' }),
      regles,
      contexteHonoraires({ elementsExistants: crees, idElement: ({ rang }) => `el:cour-2:${rang}` }),
    )
    expect(autre.propositions).toHaveLength(2)
    expect(autre.propositions.map((p) => p.saisie.courrierOrigineId)).toEqual(['cour-2', 'cour-2'])
    expect(autre.doublons).toEqual([])
  })

  it('même courrier, autre nature ou autre tarif : la ligne reste proposée', () => {
    const autreTarif = creerElement(saisie({ id: 'el-autre', nature: 'AR', tarif: 'Gestion - RAR INTERNATIONAL', courrierOrigineId: 'cour-1' }), 'judiciaire')
    const autreNature = creerElement(saisie({ id: 'el-autre-2', nature: 'Timbre', tarif: 'Gestion - RAR', courrierOrigineId: 'cour-1' }), 'judiciaire')
    const resultat = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires({ elementsExistants: [autreTarif, autreNature] }))
    expect(resultat.propositions).toHaveLength(2)
    expect(resultat.doublons).toEqual([])
  })

  it('les éléments déjà créés sans ce champ sont lus comme vides et ne bloquent rien', () => {
    const anciens = LIGNES.map((ligne, i) => creerElement(saisie({ id: `ancien-${i}`, nature: ligne.nature, tarif: ligne.tarif, dossier: 'Contentieux', fiche: contentieux }), 'judiciaire'))
    const resultat = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires({ elementsExistants: anciens }))
    expect(resultat.propositions).toHaveLength(2)
    expect(resultat.doublons).toEqual([])
  })

  it('deux lignes de même nature et de même tarif, une seule déjà créée : un élément existant n’écarte qu’une ligne (relecture du 02/12/2026)', () => {
    const deuxEnvois = [regleHonorairesMiseEnDemeure({ lignes: [LIGNES[0], LIGNES[0], LIGNES[1]], active: true })]
    const premier = proposerHonorairesDuCourrier(courrier(), deuxEnvois, contexteHonoraires())
    expect(premier.propositions.map((p) => p.objet)).toEqual(['frais_envoi', 'frais_envoi', 'forfait_mise_en_demeure'])
    const unSeulEnvoi = creerElement(premier.propositions[0].saisie, 'judiciaire')
    const second = proposerHonorairesDuCourrier(courrier(), deuxEnvois, contexteHonoraires({ elementsExistants: [unSeulEnvoi] }))
    expect(second.doublons.map((d) => [d.rang, d.elementId])).toEqual([[1, unSeulEnvoi.id]])
    expect(second.propositions.map((p) => [p.objet, p.saisie.id])).toEqual([
      ['frais_envoi', premier.propositions[1].saisie.id],
      ['forfait_mise_en_demeure', premier.propositions[2].saisie.id],
    ])
    const lesDeuxEnvois = premier.propositions.slice(0, 2).map((p) => creerElement(p.saisie, 'judiciaire'))
    const troisieme = proposerHonorairesDuCourrier(courrier(), deuxEnvois, contexteHonoraires({ elementsExistants: lesDeuxEnvois }))
    expect(troisieme.doublons.map((d) => [d.rang, d.elementId])).toEqual([
      [1, lesDeuxEnvois[0].id],
      [2, lesDeuxEnvois[1].id],
    ])
    expect(troisieme.propositions.map((p) => p.objet)).toEqual(['forfait_mise_en_demeure'])
  })

  it('deux règles avec la même ligne, un seul élément déjà créé : la seconde règle garde sa ligne (relecture du 02/12/2026)', () => {
    const deuxRegles = [
      regleHonorairesMiseEnDemeure({ lignes: [LIGNES[0]], active: true }),
      { ...regleHonorairesMiseEnDemeure({ lignes: [LIGNES[0]], active: true }), id: 'regle-bis', libelle: 'Envoi, seconde règle' },
    ]
    const premier = proposerHonorairesDuCourrier(courrier(), deuxRegles, contexteHonoraires())
    expect(premier.propositions).toHaveLength(2)
    const unSeul = creerElement(premier.propositions[0].saisie, 'judiciaire')
    const second = proposerHonorairesDuCourrier(courrier(), deuxRegles, contexteHonoraires({ elementsExistants: [unSeul] }))
    expect(second.doublons.map((d) => [d.regleId, d.elementId])).toEqual([[ID_REGLE_HONORAIRES_MISE_EN_DEMEURE, unSeul.id]])
    expect(second.propositions.map((p) => p.regleId)).toEqual(['regle-bis'])
  })

  it('sans la liste des éléments déjà enregistrés, aucun contrôle : le commentaire dit qu’elle est à passer au branchement', () => {
    const premier = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires())
    const second = proposerHonorairesDuCourrier(courrier(), regles, contexteHonoraires())
    expect(second.propositions).toHaveLength(premier.propositions.length)
    expect(second.doublons).toEqual([])
    expect(commentaireAvant('etapes-courrier', '  elementsExistants?: readonly ElementAFacturer[]')).toMatch(
      /à passer à chaque déclenchement : sans elle, la décision ne s'applique pas/,
    )
  })

  it('en-têtes : question n° 5 fermée dans etapes-courrier.ts ; le champ est décrit dans honoraires-facturation.ts', () => {
    const courriers = enTeteDuModule('etapes-courrier').texte
    expect(courriers).toMatch(/5\. Décision du 30\/11\/2026 \(questions produit, F22\)/)
    expect(courriers).not.toMatch(/l'élément à facturer n'a pas de champ « courrier d'origine »/)
    expect(enTeteDuModule('honoraires-facturation').texte).toMatch(DECISION(22))
  })
})

// ─── C.4 — Listes et enchaînement (F23, F25, F26) ───────────────────────────────────────────

const instanciation = {
  dossierId: 'C-3',
  depart: '2026-11-02',
  creeeParId: 'collab-A',
  demandeurId: 'collab-A',
  demandeurNature: 'collaborateur',
} as const

const idEtape = (_etape: { etapeType: string }, rang: number): string => `e-${rang}`

describe('F23 — liste du contentieux créée sans l’étape « Copie au CS » quand la règle J64 est active', () => {
  const modeleAvecCopie = (): ModeleListeControle => modeleDuDossier('Contentieux', { id: 'm-contentieux', titre: 'Contentieux' }, ACTIF)

  it('règle active : la liste est créée sans « Copie au CS » ; l’étape écartée est citée', () => {
    const modele = modeleAvecCopie()
    expect(modele.etapes.map((e) => e.etapeType)).toContain(ETAPE_TYPE_COPIE_AU_CS_POUR_INFO)
    const resultat = instancierModeleSansEtapesNeesDuCourrier(modele, { ...instanciation, idEtape }, [regleCopieAuCsPourInfo({ usages: ACTIF })])
    expect(resultat.liste.etapes.map((e) => e.titre)).toEqual(['Ouverture de dossier', 'Lettre de mise en demeure'])
    expect(resultat.liste.etapes.map((e) => e.id)).toEqual(['e-1', 'e-2'])
    expect(resultat.etapesNeesDuCourrier.map((e) => e.etapeType)).toEqual([ETAPE_TYPE_COPIE_AU_CS_POUR_INFO])
    expect(resultat.message).toMatch(/Copie au CS pour info/)
    expect(resultat.message).toMatch(/naît du courrier/)
    // modeleDuDossier reste inchangé : le modèle porte toujours l'étape.
    expect(modele.etapes).toHaveLength(3)
  })

  it('règle inactive (naissance « enchainement », ou usage désactivé) : la liste garde l’étape', () => {
    const inactive = regleCopieAuCsPourInfo({ usages: ACTIF, naissance: 'enchainement' })
    expect(inactive.active).toBe(false)
    const resultat = instancierModeleSansEtapesNeesDuCourrier(modeleAvecCopie(), { ...instanciation, idEtape }, [inactive])
    expect(resultat.liste.etapes.map((e) => e.titre)).toEqual(['Ouverture de dossier', 'Lettre de mise en demeure', 'Copie au CS pour info'])
    expect(resultat.etapesNeesDuCourrier).toEqual([])
    expect(resultat.message).toBeNull()
    const sansRegle = instancierModeleSansEtapesNeesDuCourrier(modeleAvecCopie(), { ...instanciation, idEtape }, [])
    expect(sansRegle.liste.etapes).toHaveLength(3)
  })

  it('même liste que instancierModele sur le modèle allégé : origine manuelle, créée par le collaborateur (J20)', () => {
    const resultat = instancierModeleSansEtapesNeesDuCourrier(modeleAvecCopie(), { ...instanciation, idEtape }, [regleCopieAuCsPourInfo({ usages: ACTIF })])
    expect(resultat.liste.etapes[0]).toMatchObject({ origine: 'manuelle', creeeParId: 'collab-A', creeeLe: '2026-11-02', rattachements: [contentieux] })
    expect(resultat.liste.modeleId).toBe('m-contentieux')
  })

  it('refus : identifiant d’étape vide ; règles invalides', () => {
    expect(() =>
      instancierModeleSansEtapesNeesDuCourrier(modeleAvecCopie(), { ...instanciation, idEtape: () => ' ' }, [regleCopieAuCsPourInfo({ usages: ACTIF })]),
    ).toThrow(/identifiant/i)
    const regle = regleCopieAuCsPourInfo({ usages: ACTIF })
    expect(() => instancierModeleSansEtapesNeesDuCourrier(modeleAvecCopie(), { ...instanciation, idEtape }, [regle, regle])).toThrow(/en double/)
  })

  it('étape retirée qui portait un délai : il n’est plus compté, les limites des suivantes sont avancées d’autant, et le message le dit (relecture du 02/12/2026)', () => {
    const modele = creerModeleListeControle({
      id: 'm-cabinet',
      titre: 'Contentieux du cabinet',
      dossier: 'Contentieux',
      etapes: [
        { etapeType: 'ouverture', titre: 'Ouverture', delaiJours: 2 },
        { etapeType: ETAPE_TYPE_COPIE_AU_CS_POUR_INFO, titre: 'Copie au CS pour info', delaiJours: 5 },
        { etapeType: 'assignation', titre: 'Assignation', delaiJours: 10 },
      ],
    })
    expect(limitesDuModele(modele, '2026-11-02')).toEqual(['2026-11-04', '2026-11-09', '2026-11-19'])
    const resultat = instancierModeleSansEtapesNeesDuCourrier(modele, { ...instanciation, idEtape }, [regleCopieAuCsPourInfo({ usages: ACTIF })])
    expect(resultat.liste.etapes.map((e) => [e.titre, e.limite])).toEqual([
      ['Ouverture', '2026-11-04'],
      ['Assignation', '2026-11-14'],
    ])
    expect(resultat.limitesAvancees).toBe(true)
    expect(resultat.message).toMatch(/Le délai de cette étape n’est plus compté : les limites des étapes suivantes sont avancées d’autant/)
  })

  it('étape retirée sans délai, ou en dernier : aucune limite ne bouge, le message ne parle pas de délai', () => {
    const contentieuxFourni = instancierModeleSansEtapesNeesDuCourrier(modeleAvecCopie(), { ...instanciation, idEtape }, [regleCopieAuCsPourInfo({ usages: ACTIF })])
    expect(contentieuxFourni.limitesAvancees).toBe(false)
    expect(contentieuxFourni.message).not.toMatch(/délai/)
    const enDernier = creerModeleListeControle({
      id: 'm-cabinet-2',
      titre: 'Contentieux, copie en dernier',
      dossier: 'Contentieux',
      etapes: [
        { etapeType: 'ouverture', titre: 'Ouverture', delaiJours: 2 },
        { etapeType: ETAPE_TYPE_COPIE_AU_CS_POUR_INFO, titre: 'Copie au CS pour info', delaiJours: 5 },
      ],
    })
    const resultat = instancierModeleSansEtapesNeesDuCourrier(enDernier, { ...instanciation, idEtape }, [regleCopieAuCsPourInfo({ usages: ACTIF })])
    expect(resultat.liste.etapes.map((e) => e.limite)).toEqual(['2026-11-04'])
    expect(resultat.limitesAvancees).toBe(false)
    expect(resultat.message).not.toMatch(/délai/)
    const sansRegle = instancierModeleSansEtapesNeesDuCourrier(enDernier, { ...instanciation, idEtape }, [])
    expect(sansRegle.limitesAvancees).toBe(false)
  })

  it('en-tête d’etapes-courrier.ts : question n° 6 fermée', () => {
    const { texte } = enTeteDuModule('etapes-courrier')
    expect(texte).toMatch(/6\. Décision du 30\/11\/2026 \(questions produit, F23\)/)
    expect(texte).not.toMatch(/liste de contrôle du contentieux instanciée avec l'usage actif/)
    expect(texte).toMatch(/instancierModeleSansEtapesNeesDuCourrier/)
  })
})

describe('F25 — délais d’une liste : choix actuels gardés, aucun recalcul automatique', () => {
  const modele = creerModeleListeControle({
    id: 'm-delais',
    titre: 'Délais',
    dossier: 'Sinistre',
    etapes: [
      { etapeType: 'a', titre: 'A', delaiJours: 2 },
      { etapeType: 'b', titre: 'B', delaiJours: 5 },
      { etapeType: 'c', titre: 'C', delaiJours: 10 },
    ],
  })

  it('liste : délais comptés de limite à limite (cumulés)', () => {
    expect(limitesDuModele(modele, '2026-11-02')).toEqual(['2026-11-04', '2026-11-09', '2026-11-19'])
  })

  it('réaliser une étape en retard ne déplace pas les limites des suivantes (aucun recalcul automatique)', () => {
    const liste = instancierModele(modele, { ...instanciation, dossierId: 'sin-1', ids: ['a-1', 'b-1', 'c-1'] })
    const { etape: faite } = realiserEtapeDossier(liste.etapes[0], { date: '2026-11-20', compteRendu: '' })
    expect(faite.limite).toBe('2026-11-04')
    expect(liste.etapes.map((e) => e.limite)).toEqual(['2026-11-04', '2026-11-09', '2026-11-19'])
  })

  it('enchaînement : délai compté depuis la réalisation de l’étape d’avant (inchangé)', () => {
    const premiere = creerEtapeDossier({ ...saisieEtape(), id: 'a-1', etapeType: 'a', titre: 'A' })
    const { etape: faite } = realiserEtapeDossier(premiere, { date: '2026-11-20', compteRendu: '' })
    const suivante = enchainerEtapeDossier(faite, processusDuModele(modele), { id: 'b-1', date: '2026-11-20', creeeParId: 'collab-A' })
    expect(suivante?.limite).toBe('2026-11-25')
  })

  it('en-tête de modeles-etapes.ts : question n° 2 fermée, bouton « replanifier » pour plus tard', () => {
    const { texte } = enTeteDuModule('modeles-etapes')
    expect(texte).toMatch(/2\. Décision du 30\/11\/2026 \(questions produit, F25\)/)
    expect(texte).toMatch(/aucun recalcul automatique/)
    expect(texte).toMatch(/« replanifier les étapes suivantes depuis aujourd'hui »/)
    expect(texte).not.toMatch(/Reste ouvert \(.*registre J76\)/)
  })
})

function saisieEtape(surcharge: Partial<SaisieEtapeDossier> = {}): SaisieEtapeDossier {
  return {
    id: 'e-1',
    titre: 'Ouverture de dossier',
    creeeLe: '2026-11-02',
    origine: 'manuelle',
    creeeParId: 'collab-A',
    demandeurId: 'collab-A',
    demandeurNature: 'collaborateur',
    realisateurId: 'collab-B',
    rattachements: [contentieux],
    ...surcharge,
  }
}

describe('F26 — un seul usage par modèle (« liste » ou « processus »), anti-doublon à l’enchaînement', () => {
  const base = modeleDuDossier('Contentieux', { id: 'm-contentieux', titre: 'Contentieux' }, ACTIF)

  it('usages : « liste » (toutes les étapes d’un coup) ou « processus » (chaque étape à la réalisation de la précédente)', () => {
    expect(USAGES_MODELE_ETAPES).toEqual(['liste', 'processus'])
    expect(LIBELLES_USAGES_MODELE_ETAPES.liste).toMatch(/d'un coup/)
    expect(LIBELLES_USAGES_MODELE_ETAPES.processus).toMatch(/réalisation de la précédente/)
  })

  it('usage absent : comportement actuel, aucune clé ajoutée ; l’usage choisi est gardé par les modifications du modèle', () => {
    expect('usage' in base).toBe(false)
    expect('usage' in creerModeleListeControle({ ...base, usage: null })).toBe(false)
    const liste = creerModeleListeControle({ ...base, usage: 'liste' })
    expect(liste.usage).toBe('liste')
    expect(renommerModele(liste, 'Contentieux (liste)').usage).toBe('liste')
    expect(ajouterEtapeModele(liste, { etapeType: 'contentieux.relance', titre: 'Relance' }).usage).toBe('liste')
    expect(() => creerModeleListeControle({ ...base, usage: 'les deux' as never })).toThrow(/usage/i)
  })

  it('modèle « processus » : pas d’instanciation d’un coup ; « liste » ou sans usage : instanciation admise', () => {
    const ids = ['e-1', 'e-2', 'e-3']
    const processus = creerModeleListeControle({ ...base, usage: 'processus' })
    expect(() => instancierModele(processus, { ...instanciation, ids })).toThrow(/processus/)
    expect(instancierModele(creerModeleListeControle({ ...base, usage: 'liste' }), { ...instanciation, ids }).etapes).toHaveLength(3)
    expect(instancierModele(base, { ...instanciation, ids }).etapes).toHaveLength(3)
    expect(processusDuModele(processus)).toHaveLength(3)
  })

  const modeleListe = creerModeleListeControle({ ...base, usage: 'liste' })
  const liste = instancierModele(modeleListe, { ...instanciation, ids: ['e-1', 'e-2', 'e-3'] })
  const { etape: ouvertureFaite } = realiserEtapeDossier(liste.etapes[0], { date: '2026-11-05', compteRendu: '' })
  const saisieEnchainement = { id: 'e-9', date: '2026-11-05', creeeParId: 'collab-A' }

  it('liste : le bouton Enchaînement ne crée pas une étape dont le type existe déjà dans la liste du dossier, il la cite', () => {
    const resultat = enchainerEtapeDeListe(ouvertureFaite, processusDuModele(modeleListe), saisieEnchainement, liste.etapes)
    expect(resultat.etape).toBeNull()
    expect(resultat.dejaDansLaListe?.id).toBe('e-2')
    expect(resultat.message).toMatch(/« Lettre de mise en demeure »/)
    expect(resultat.message).toMatch(/e-2/)
    expect(resultat.message).toMatch(/ne la recrée pas/)
  })

  it('type absent de la liste : l’étape est créée comme par enchainerEtapeDossier ; fin de processus : rien', () => {
    const sansMiseEnDemeure = liste.etapes.filter((e) => e.id !== 'e-2')
    const resultat = enchainerEtapeDeListe(ouvertureFaite, processusDuModele(modeleListe), saisieEnchainement, sansMiseEnDemeure)
    expect(resultat.dejaDansLaListe).toBeNull()
    expect(resultat.message).toBeNull()
    expect(resultat.etape).toEqual(enchainerEtapeDossier(ouvertureFaite, processusDuModele(modeleListe), saisieEnchainement))
    const { etape: derniereFaite } = realiserEtapeDossier(liste.etapes[2], { date: '2026-11-05', compteRendu: '' })
    expect(enchainerEtapeDeListe(derniereFaite, processusDuModele(modeleListe), saisieEnchainement, liste.etapes)).toEqual({ etape: null, dejaDansLaListe: null, message: null })
  })

  it('les refus de l’enchaînement restent levés (étape non réalisée, collaborateur absent)', () => {
    expect(() => enchainerEtapeDeListe(liste.etapes[0], processusDuModele(modeleListe), saisieEnchainement, liste.etapes)).toThrow()
    expect(() => enchainerEtapeDeListe(ouvertureFaite, processusDuModele(modeleListe), { ...saisieEnchainement, creeeParId: ' ' }, liste.etapes)).toThrow(/J20/)
  })

  it('enchaînement sans doublon (courrier) : la liste du dossier est aussi regardée', () => {
    const resultat = enchainerEtapeDossierSansDoublon(ouvertureFaite, processusDuModele(modeleListe), saisieEnchainement, {
      regles: [],
      etapesExistantes: [],
      etapesDeLaListe: liste.etapes,
    })
    expect(resultat).toMatchObject({ etape: null, motif: 'deja_dans_la_liste', etapesDuCourrier: [] })
    expect(resultat.message).toMatch(/e-2/)
    const sansListe = enchainerEtapeDossierSansDoublon(ouvertureFaite, processusDuModele(modeleListe), saisieEnchainement, { regles: [], etapesExistantes: [] })
    expect(sansListe.etape?.id).toBe('e-9')
  })

  it('J23 inchangée : « En cours depuis » compte depuis la création, soit le jour où la liste est créée', () => {
    expect(liste.etapes.map((e) => e.creeeLe)).toEqual(['2026-11-02', '2026-11-02', '2026-11-02'])
    expect(bilanDurees(liste.etapes[2], '2026-11-12').enCoursDepuisJours).toBe(10)
  })

  it('en-tête de modeles-etapes.ts : question n° 5 fermée', () => {
    const { texte } = enTeteDuModule('modeles-etapes')
    expect(texte).toMatch(/5\. Décision du 30\/11\/2026 \(questions produit, F26\)/)
    expect(texte).not.toMatch(/un modèle s'instancie d'un coup \(liste de contrôle\) ou se suit étape par étape/)
    expect(texte).toMatch(/à faire après l'étape n° …/)
  })
})

// ─── C.4 — Relance et accusé (F27, F28) ─────────────────────────────────────────────────────

describe('F27 — relance d’une étape automatique : 30 jours par défaut, réglage du cabinet seulement', () => {
  it('30 jours gardés', () => {
    expect(JOURS_SUIVI_ETAPE_AUTOMATIQUE).toBe(30)
  })

  it('en-tête et commentaire : la marque devient la décision ; jamais un délai légal', () => {
    const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'etapes-dossier.ts'), 'utf8').replaceAll('\r\n', '\n')
    const entete = source.slice(0, source.indexOf('*/')).replaceAll(/\s*\n\s*\*\s*/g, ' ')
    expect(entete).toMatch(/2\. Décision du 30\/11\/2026 \(questions produit, F27\) : 30 jours par défaut, en réglage du cabinet seulement/)
    expect(entete).not.toMatch(/quelle valeur de N/)
    const commentaire = commentaireAvant('etapes-dossier', 'export const JOURS_SUIVI_ETAPE_AUTOMATIQUE')
    expect(commentaire).toMatch(DECISION(27))
    expect(commentaire).toMatch(/jamais comme un délai légal/)
    expect(commentaire).not.toMatch(/🔴/)
  })
})

describe('F28 — accusé de réalisation sans adresse électronique : alerte et proposition de lettre simple à valider', () => {
  const exterieur = (nature: NatureDemandeurEtape) =>
    creerEtapeDossier(saisieEtape({ accuseAuDemandeur: true, demandeurId: 'identite-7', demandeurNature: nature }))

  it('canaux : mémo interne, e-mail, lettre simple (à valider) ; alerte exacte', () => {
    expect(CANAUX_ACCUSE_REALISATION).toEqual(['memo_interne', 'courriel', 'lettre_simple'])
    expect(LIBELLES_CANAUX_ACCUSE_REALISATION.lettre_simple).toBe('Lettre simple (à valider)')
    expect(ALERTE_ACCUSE_ADRESSE_INCONNUE).toBe('accusé non envoyé : adresse électronique inconnue')
  })

  it('canal : e-mail quand l’adresse est connue ou non précisée (J22) ; lettre simple quand elle est inconnue ; jamais d’appel', () => {
    for (const nature of ['coproprietaire', 'conseil_syndical', 'tiers'] as const) {
      expect(canalAccuseRealisation(nature)).toBe('courriel')
      expect(canalAccuseRealisation(nature, { adresseElectroniqueConnue: true })).toBe('courriel')
      expect(canalAccuseRealisation(nature, { adresseElectroniqueConnue: false })).toBe('lettre_simple')
    }
    expect(canalAccuseRealisation('collaborateur', { adresseElectroniqueConnue: false })).toBe('memo_interne')
    expect(CANAUX_ACCUSE_REALISATION).not.toContain('appel')
  })

  it('demandeur extérieur sans adresse électronique : alerte et lettre simple à valider ; rien n’est envoyé', () => {
    const { accuse } = realiserEtapeDossier(exterieur('coproprietaire'), {
      date: '2026-11-05',
      compteRendu: 'Fuite réparée',
      adresseElectroniqueDuDemandeurConnue: false,
    })
    expect(accuse).toMatchObject({
      destinataireId: 'identite-7',
      destinataireNature: 'coproprietaire',
      canal: 'lettre_simple',
      alerte: ALERTE_ACCUSE_ADRESSE_INCONNUE,
      aValider: true,
    })
  })

  it('adresse connue, ou non précisée : e-mail, sans alerte (J22 inchangée) ; entre collaborateurs : mémo interne, sans alerte', () => {
    for (const connue of [true, undefined]) {
      const { accuse } = realiserEtapeDossier(exterieur('tiers'), { date: '2026-11-05', compteRendu: '', adresseElectroniqueDuDemandeurConnue: connue })
      expect(accuse).toMatchObject({ canal: 'courriel', alerte: null, aValider: false })
    }
    const interne = creerEtapeDossier(saisieEtape({ accuseAuDemandeur: true }))
    const { accuse } = realiserEtapeDossier(interne, { date: '2026-11-05', compteRendu: '', adresseElectroniqueDuDemandeurConnue: false })
    expect(accuse).toMatchObject({ canal: 'memo_interne', alerte: null, aValider: false })
  })

  it('case d’accusé décochée : aucun accusé, aucune alerte', () => {
    const sansCase = creerEtapeDossier(saisieEtape({ demandeurId: 'identite-7', demandeurNature: 'tiers' }))
    expect(realiserEtapeDossier(sansCase, { date: '2026-11-05', compteRendu: '', adresseElectroniqueDuDemandeurConnue: false }).accuse).toBeNull()
  })

  it('en-tête : question n° 10 fermée', () => {
    const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'etapes-dossier.ts'), 'utf8').replaceAll('\r\n', '\n')
    const entete = source.slice(0, source.indexOf('*/')).replaceAll(/\s*\n\s*\*\s*/g, ' ')
    expect(entete).toMatch(/10\. Décision du 30\/11\/2026 \(questions produit, F28\)/)
    expect(entete).toMatch(/« accusé non envoyé : adresse électronique inconnue »/)
    expect(entete).toMatch(/Pas d'appel par défaut/)
    expect(entete).not.toMatch(/quel canal de repli/)
  })
})
