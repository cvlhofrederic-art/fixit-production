import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  creerCourrierDepuisModele,
  enregistrerAvisElectronique,
  enregistrerDepot,
  enregistrerPremierePresentation,
} from '@/lib/administrateur-judiciaire/db/courriers'
import { repoAgs, repoCourriers, repoModelesCourrier } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import {
  changerStatutAg,
  corrigerDateEffetStatutAg,
  historiqueStatutAg,
  historiqueStatutAgCorrige,
  rattacherPreuveNotification,
} from '@/lib/administrateur-judiciaire/db/statut-assemblee'
import { etatNotificationCourrier } from '@/lib/administrateur-judiciaire/domain/courriers'
import { detecterStatutsAgNonHistorises, finDelaiContestationAg, historiqueCorrige } from '@/lib/administrateur-judiciaire/domain/statut-assemblee'

/**
 * Décisions du 30/11/2026 (questions produit, sections C.2 et C.3) : couche d'enregistrement, sans écran. Base locale
 * de test (fake-indexeddb), données fictives.
 */

beforeEach(async () => {
  await viderBaseLocale()
})

const modeleElectronique = () => repoModelesCourrier.create({ famille: 'Gestion', libelle: 'NOTIFICATION PROCES VERBAL', contexte: null, formeEnvoi: 'Email' })
const modeleAr = () => repoModelesCourrier.create({ famille: 'Gestion', libelle: 'NOTIFICATION PROCES VERBAL', contexte: null, formeEnvoi: 'AR' })

// ─── F12 — mode figé par la couche d'enregistrement ; date de l'avis électronique avec sa pièce ─────────────────

describe('F12 — db/courriers : création avec le mode, mode figé', () => {
  it('le courrier est créé avec son mode de notification (LRAR, LRE ou prestataire qualifié)', async () => {
    const electronique = await modeleElectronique()
    const lre = await creerCourrierDepuisModele(electronique.id, { objet: 'Notification du PV', modeNotification: 'lre' })
    const qualifie = await creerCourrierDepuisModele(electronique.id, { objet: 'Notification du PV', modeNotification: 'prestataire_qualifie' })
    const lrar = await creerCourrierDepuisModele((await modeleAr()).id, { objet: 'Notification du PV', modeNotification: 'lrar' })
    expect((await ajDb.courriers.get(lre.id))?.modeNotification).toBe('lre')
    expect((await ajDb.courriers.get(qualifie.id))?.modeNotification).toBe('prestataire_qualifie')
    expect((await ajDb.courriers.get(lrar.id))?.modeNotification).toBe('lrar')
    // mode incohérent avec la forme d'envoi du modèle : refus du domaine, rien n'est écrit
    await expect(creerCourrierDepuisModele(electronique.id, { objet: 'x', modeNotification: 'lrar' })).rejects.toThrow(/Mode « lrar » refusé/)
    expect(await ajDb.courriers.count()).toBe(3)
  })

  it('la couche d’enregistrement refuse de changer le mode, même pour le remettre à la même valeur ou à null', async () => {
    const courrier = await creerCourrierDepuisModele((await modeleElectronique()).id, { objet: 'Notification du PV', modeNotification: 'lre' })
    for (const modeNotification of ['prestataire_qualifie', 'lre', null] as const)
      await expect(repoCourriers.update(courrier.id, { modeNotification })).rejects.toThrow(
        /Le mode de notification d'un courrier est figé à sa création \(décision du 30\/11\/2026, F12\)/,
      )
    expect((await ajDb.courriers.get(courrier.id))?.modeNotification).toBe('lre')
    // les autres champs se modifient toujours
    expect((await repoCourriers.update(courrier.id, { objet: 'Notification du procès-verbal' })).objet).toBe('Notification du procès-verbal')
  })
})

describe('F12 — db/courriers : date de transmission de l’avis électronique, avec sa pièce', () => {
  const courrierDepose = async (modeNotification: 'lre' | 'prestataire_qualifie' = 'prestataire_qualifie') => {
    const courrier = await creerCourrierDepuisModele((await modeleElectronique()).id, { objet: 'Notification du PV', modeNotification })
    return enregistrerDepot(courrier.id, { dateDepot: '2026-11-17' })
  }

  it('enregistre la date après son contrôle, avec la référence de la pièce justificative, et journalise l’écriture', async () => {
    const courrier = await courrierDepose()
    expect(etatNotificationCourrier(courrier)).toBe('envoye_non_notifie')
    const { courrier: avise, avertissements } = await enregistrerAvisElectronique(
      courrier.id,
      { dateAvisElectronique: '2026-11-18', pieceId: ' doc-justificatif-1 ' },
      { actor: 'collab-1' },
    )
    expect(avertissements).toEqual([])
    expect(avise).toMatchObject({ dateAvisElectronique: '2026-11-18', pieceAvisElectroniqueId: 'doc-justificatif-1', updatedBy: 'collab-1' })
    expect(etatNotificationCourrier(avise)).toBe('notifie')
    expect(await ajDb.courriers.get(courrier.id)).toEqual(avise)
    const journal = await ajDb.activityLog.where('entiteId').equals(courrier.id).toArray()
    const ecritures = journal.filter((entree) => (entree.apres as { pieceAvisElectroniqueId?: string } | null)?.pieceAvisElectroniqueId === 'doc-justificatif-1')
    expect(ecritures).toHaveLength(1)
    expect(ecritures[0]).toMatchObject({ entite: 'courriers', action: 'update', qui: 'collab-1' })
    expect(ecritures[0].avant).toMatchObject({ dateAvisElectronique: null })
    expect(ecritures[0].apres).toMatchObject({ dateAvisElectronique: '2026-11-18' })
  })

  it('refus sans pièce justificative : rien n’est écrit ; la pièce attendue dépend du mode', async () => {
    const qualifie = await courrierDepose()
    for (const pieceId of ['', '   ', null, undefined])
      await expect(enregistrerAvisElectronique(qualifie.id, { dateAvisElectronique: '2026-11-18', pieceId: pieceId as never })).rejects.toThrow(
        /pièce justificative obligatoire : justificatif de transmission du prestataire qualifié \(D\. 1967 art\. 64-5\)/,
      )
    const lre = await courrierDepose('lre')
    await expect(enregistrerAvisElectronique(lre.id, { dateAvisElectronique: '2026-11-18', pieceId: '' })).rejects.toThrow(
      /pièce justificative obligatoire : preuve de l'information du destinataire \(CPCE art\. R\. 53-3, I\)/,
    )
    expect((await ajDb.courriers.get(qualifie.id))?.dateAvisElectronique ?? null).toBeNull()
    expect((await ajDb.courriers.get(lre.id))?.dateAvisElectronique ?? null).toBeNull()
  })

  it('la date n’est enregistrée qu’après son contrôle : LRAR, dépôt absent, avis avant le dépôt, date invalide', async () => {
    const lrar = await creerCourrierDepuisModele((await modeleAr()).id, { objet: 'Notification du PV', modeNotification: 'lrar' })
    await enregistrerDepot(lrar.id, { dateDepot: '2026-11-17' })
    const saisie = { dateAvisElectronique: '2026-11-18', pieceId: 'doc-1' }
    await expect(enregistrerAvisElectronique(lrar.id, saisie)).rejects.toThrow(/n'est pas une notification électronique/)
    const nonDepose = await creerCourrierDepuisModele((await modeleElectronique()).id, { objet: 'Notification du PV', modeNotification: 'lre' })
    await expect(enregistrerAvisElectronique(nonDepose.id, saisie)).rejects.toThrow(/dépôt de l'envoi électronique n'est pas enregistré/)
    const depose = await courrierDepose()
    await expect(enregistrerAvisElectronique(depose.id, { ...saisie, dateAvisElectronique: '2026-11-16' })).rejects.toThrow(/ne peut pas précéder le dépôt/)
    await expect(enregistrerAvisElectronique(depose.id, { ...saisie, dateAvisElectronique: '18/11/2026' })).rejects.toThrow(/AAAA-MM-JJ/)
    await expect(enregistrerAvisElectronique('inconnu', saisie)).rejects.toThrow(/Courrier introuvable/)
    for (const id of [lrar.id, nonDepose.id, depose.id]) {
      const lu = await ajDb.courriers.get(id)
      expect(lu?.dateAvisElectronique ?? null).toBeNull()
      expect(lu?.pieceAvisElectroniqueId ?? null).toBeNull()
    }
  })

  it('date postérieure à celle déjà saisie : refus sans motif ; avec un motif, correction enregistrée et tracée', async () => {
    const courrier = await courrierDepose()
    await enregistrerAvisElectronique(courrier.id, { dateAvisElectronique: '2026-11-18', pieceId: 'doc-1' })
    await expect(enregistrerAvisElectronique(courrier.id, { dateAvisElectronique: '2026-11-20', pieceId: 'doc-2' })).rejects.toThrow(
      /postérieure à celle déjà saisie.*donner le motif de la correction/,
    )
    expect(await ajDb.courriers.get(courrier.id)).toMatchObject({ dateAvisElectronique: '2026-11-18', pieceAvisElectroniqueId: 'doc-1' })
    const { courrier: corrige, avertissements } = await enregistrerAvisElectronique(courrier.id, {
      dateAvisElectronique: '2026-11-20',
      pieceId: 'doc-2',
      motifCorrection: ' date du dépôt saisie par erreur ',
    })
    expect(avertissements).toHaveLength(1)
    expect(avertissements[0]).toMatch(/corrigée du 18\/11\/2026 au 20\/11\/2026 \(motif : date du dépôt saisie par erreur\)/)
    expect(corrige).toMatchObject({
      dateAvisElectronique: '2026-11-20',
      pieceAvisElectroniqueId: 'doc-2',
      motifCorrectionAvisElectronique: 'date du dépôt saisie par erreur',
    })
  })

  it('relecture : le motif d’une correction ne reste que sur la date qu’il justifie', async () => {
    const courrier = await courrierDepose()
    await enregistrerAvisElectronique(courrier.id, { dateAvisElectronique: '2026-11-18', pieceId: 'doc-1' })
    await enregistrerAvisElectronique(courrier.id, { dateAvisElectronique: '2026-11-20', pieceId: 'doc-2', motifCorrection: 'erreur de saisie' })
    // même date, nouvelle pièce : le motif justifie toujours la date en place, il reste
    const memeDate = await enregistrerAvisElectronique(courrier.id, { dateAvisElectronique: '2026-11-20', pieceId: 'doc-3' })
    expect(memeDate.avertissements).toEqual([])
    expect(memeDate.courrier).toMatchObject({ dateAvisElectronique: '2026-11-20', pieceAvisElectroniqueId: 'doc-3', motifCorrectionAvisElectronique: 'erreur de saisie' })
    // date ramenée au 19/11, sans motif (date antérieure : aucun avertissement) : le motif du 20/11 ne la justifie pas
    const { courrier: ramene, avertissements } = await enregistrerAvisElectronique(courrier.id, { dateAvisElectronique: '2026-11-19', pieceId: 'doc-4' })
    expect(avertissements).toEqual([])
    expect(ramene).toMatchObject({ dateAvisElectronique: '2026-11-19', pieceAvisElectroniqueId: 'doc-4', motifCorrectionAvisElectronique: null })
    expect((await ajDb.courriers.get(courrier.id))?.motifCorrectionAvisElectronique).toBeNull()
    // les pièces et le motif remplacés restent dans le journal d'activité
    const journal = await ajDb.activityLog.where('entiteId').equals(courrier.id).toArray()
    const traces = journal.map((entree) => entree.apres as { pieceAvisElectroniqueId?: string | null; motifCorrectionAvisElectronique?: string | null } | null)
    const pieces = traces.flatMap((apres) => (apres?.pieceAvisElectroniqueId ? [apres.pieceAvisElectroniqueId] : []))
    expect(pieces.toSorted((a, b) => a.localeCompare(b))).toEqual(['doc-1', 'doc-2', 'doc-3', 'doc-4'])
    expect(traces.some((apres) => apres?.pieceAvisElectroniqueId === 'doc-2' && apres.motifCorrectionAvisElectronique === 'erreur de saisie')).toBe(true)
    // première saisie : le champ n'est pas écrit
    const premier = await enregistrerAvisElectronique((await courrierDepose()).id, { dateAvisElectronique: '2026-11-18', pieceId: 'doc-1' })
    expect(premier.courrier).not.toHaveProperty('motifCorrectionAvisElectronique')
  })

  it('la date et la pièce ne s’écrivent que par enregistrerAvisElectronique : le dépôt générique les refuse', async () => {
    const courrier = await courrierDepose()
    await expect(repoCourriers.update(courrier.id, { dateAvisElectronique: '2026-11-18' })).rejects.toThrow(
      /dateAvisElectronique ne s'écrit que par enregistrerAvisElectronique \(db\/courriers\.ts\)/,
    )
    await expect(repoCourriers.update(courrier.id, { pieceAvisElectroniqueId: 'doc-1' })).rejects.toThrow(/pieceAvisElectroniqueId ne s'écrit que par/)
    expect((await ajDb.courriers.get(courrier.id))?.dateAvisElectronique ?? null).toBeNull()
  })
})

// ─── F18 — correction d'une date « PV signé » : une ligne d'historique de plus, rien d'effacé ───────────────────

describe('F18 — db/statut-assemblee : corrigerDateEffetStatutAg', () => {
  /** AG fictive tenue le 12/02/2026 ; « PV signé » saisi au 17/02 par erreur (signé le 14/02), notifiée le 18/02. */
  const agNotifiee = async () => {
    const ag = await repoAgs.create({ coproprieteId: 'C1', date: new Date(2026, 1, 12), nature: 'Annuelle', statut: 'Projet' })
    await changerStatutAg(ag.id, 'Convoquée', { dateEffet: '2026-01-20' })
    await changerStatutAg(ag.id, 'PV signé', { dateEffet: '2026-02-17' })
    const courrier = await creerCourrierDepuisModele((await modeleAr()).id, { objet: 'Notification du PV', personneId: 'id-1', modeNotification: 'lrar' })
    await enregistrerDepot(courrier.id, { dateDepot: '2026-02-16' })
    await enregistrerPremierePresentation(courrier.id, '2026-02-18')
    await changerStatutAg(ag.id, 'Notifiée', { dateEffet: '2026-02-18', courrierId: courrier.id })
    return { agId: ag.id, courrierId: courrier.id }
  }
  const lignePvSigne = async (agId: string) => {
    const ligne = (await historiqueStatutAg(agId)).find((l) => l.statutNouveau === 'PV signé' && !l.corrigeLigneId)
    if (!ligne) throw new Error('ligne « PV signé » attendue')
    return ligne
  }
  const delai = async (agId: string) =>
    finDelaiContestationAg(await historiqueStatutAg(agId), await ajDb.courriers.toArray(), agId, { opposantsOuDefaillants: 1, dateAg: '2026-02-12' })

  it('écrit une ligne de correction qui cite la ligne d’origine ; l’origine reste telle quelle ; les calculs lisent la date corrigée', async () => {
    const { agId } = await agNotifiee()
    expect(await delai(agId)).toMatchObject({ etat: 'refuse', cause: 'courrier_anterieur_au_pv' })
    const origine = await lignePvSigne(agId)
    const { correction, avertissements } = await corrigerDateEffetStatutAg(agId, {
      ligneId: origine.id,
      dateEffet: '2026-02-14',
      motif: 'Date de saisie prise pour la date de signature',
      actor: 'collab-1',
    })
    expect(avertissements).toEqual([])
    expect(correction).toMatchObject({
      entiteType: 'ag',
      entiteId: agId,
      statutAncien: 'PV signé',
      statutNouveau: 'PV signé',
      dateEffet: '2026-02-14',
      corrigeLigneId: origine.id,
      dateEffetRemplacee: '2026-02-17',
      motif: 'Date de saisie prise pour la date de signature',
      createdBy: 'collab-1',
    })
    // la ligne d'origine n'est ni modifiée ni effacée ; l'assemblée garde son statut
    expect(await ajDb.changementsStatut.get(origine.id)).toEqual(origine)
    expect(await ajDb.changementsStatut.count()).toBe(4)
    expect((await ajDb.ags.get(agId))?.statut).toBe('Notifiée')
    expect(detecterStatutsAgNonHistorises([{ id: agId, statut: 'Notifiée' }], await historiqueStatutAg(agId))).toEqual([])
    expect(await delai(agId)).toMatchObject({ etat: 'calcule', echeanceSansReport: '2026-04-19' })
    const journal = await ajDb.activityLog.where('entiteId').equals(correction.id).toArray()
    expect(journal).toHaveLength(1)
    expect(journal[0]).toMatchObject({ entite: 'changementsStatut', action: 'create', qui: 'collab-1', avant: null })
  })

  it('refus du domaine (veille de l’AG, motif vide, ligne d’un autre statut) ou auteur absent : rien n’est écrit', async () => {
    const { agId } = await agNotifiee()
    const origine = await lignePvSigne(agId)
    const saisie = { ligneId: origine.id, dateEffet: '2026-02-14', motif: 'Erreur de saisie', actor: 'collab-1' }
    await expect(corrigerDateEffetStatutAg(agId, { ...saisie, dateEffet: '2026-02-11' })).rejects.toThrow(/antérieure au jour de l'assemblée \(12\/02\/2026\)/)
    await expect(corrigerDateEffetStatutAg(agId, { ...saisie, motif: ' ' })).rejects.toThrow(/motif obligatoire/)
    await expect(corrigerDateEffetStatutAg(agId, { ...saisie, actor: ' ' })).rejects.toThrow(/auteur attendu/)
    const notifiee = (await historiqueStatutAg(agId)).find((l) => l.statutNouveau === 'Notifiée')
    await expect(corrigerDateEffetStatutAg(agId, { ...saisie, ligneId: notifiee?.id ?? '' })).rejects.toThrow(/seule la date d'effet de « PV signé » se corrige/)
    await expect(corrigerDateEffetStatutAg('inconnue', saisie)).rejects.toThrow(/ags introuvable/)
    expect(await ajDb.changementsStatut.count()).toBe(3)
  })

  it('corriger de nouveau cite la dernière correction ; au-delà du 8e jour, l’avertissement est rendu', async () => {
    const ag = await repoAgs.create({ coproprieteId: 'C1', date: new Date(2026, 1, 12), nature: 'Annuelle', statut: 'Projet' })
    await changerStatutAg(ag.id, 'Convoquée', { dateEffet: '2026-01-20' })
    await changerStatutAg(ag.id, 'PV signé', { dateEffet: '2026-02-25' })
    const origine = await lignePvSigne(ag.id)
    const saisie = { ligneId: origine.id, dateEffet: '2026-02-21', motif: 'Erreur de saisie', actor: 'collab-1' }
    const premiere = await corrigerDateEffetStatutAg(ag.id, saisie)
    expect(premiere.avertissements).toHaveLength(1)
    expect(premiere.avertissements[0]).toMatch(/au-delà des huit jours suivant la tenue de l'assemblée \(jusqu'au 20\/02\/2026\)/)
    await expect(corrigerDateEffetStatutAg(ag.id, { ...saisie, dateEffet: '2026-02-14' })).rejects.toThrow(/déjà corrigée par la ligne/)
    const seconde = await corrigerDateEffetStatutAg(ag.id, { ...saisie, ligneId: premiere.correction.id, dateEffet: '2026-02-14' })
    expect(seconde.correction).toMatchObject({ corrigeLigneId: premiere.correction.id, dateEffetRemplacee: '2026-02-21' })
    const corrige = historiqueCorrige(await historiqueStatutAg(ag.id), ag.id)
    expect(corrige.map((l) => [l.statutNouveau, l.dateEffet])).toEqual([
      ['Convoquée', '2026-01-20'],
      ['PV signé', '2026-02-14'],
    ])
    // l'historique brut garde tout : deux lignes de statut, deux corrections
    expect(await historiqueStatutAg(ag.id)).toHaveLength(4)
  })

  it('relecture : l’historique à afficher rend une ligne par statut, à sa date corrigée ; l’historique brut garde les corrections', async () => {
    const { agId } = await agNotifiee()
    const origine = await lignePvSigne(agId)
    const { correction } = await corrigerDateEffetStatutAg(agId, { ligneId: origine.id, dateEffet: '2026-02-14', motif: 'Erreur de saisie', actor: 'collab-1' })
    // brut : deux lignes « PV signé », la correction se reconnaît à corrigeLigneId
    const brut = await historiqueStatutAg(agId)
    expect(brut.filter((l) => l.statutNouveau === 'PV signé')).toHaveLength(2)
    expect(brut.filter((l) => l.corrigeLigneId).map((l) => l.id)).toEqual([correction.id])
    // corrigé : une ligne par statut ; « PV signé » à la date corrigée, la date saisie gardée à côté
    const corrige = await historiqueStatutAgCorrige(agId)
    expect(corrige.map((l) => [l.statutNouveau, l.dateEffet, l.dateEffetSaisie ?? null])).toEqual([
      ['Convoquée', '2026-01-20', null],
      ['PV signé', '2026-02-14', '2026-02-17'],
      ['Notifiée', '2026-02-18', null],
    ])
    expect(corrige.some((l) => l.corrigeLigneId)).toBe(false)
    expect(corrige.find((l) => l.statutNouveau === 'PV signé')?.id).toBe(origine.id)
    // sans correction : les mêmes lignes que l'historique brut
    const autre = await agNotifiee()
    expect(await historiqueStatutAgCorrige(autre.agId)).toEqual(await historiqueStatutAg(autre.agId))
  })

  it('une ligne de correction ne se rattache pas à un courrier comme preuve de notification', async () => {
    const { agId, courrierId } = await agNotifiee()
    const origine = await lignePvSigne(agId)
    const { correction } = await corrigerDateEffetStatutAg(agId, { ligneId: origine.id, dateEffet: '2026-02-14', motif: 'Erreur de saisie', actor: 'collab-1' })
    await expect(rattacherPreuveNotification(correction.id, courrierId)).rejects.toThrow(/ligne de correction/)
  })
})
