import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { creerCourrierDepuisModele, enregistrerAvisElectronique, enregistrerDepot } from '@/lib/administrateur-judiciaire/db/courriers'
import { repoCourriers, repoModelesCourrier } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { etatNotificationCourrier } from '@/lib/administrateur-judiciaire/domain/courriers'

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

  it('la date et la pièce ne s’écrivent que par enregistrerAvisElectronique : le dépôt générique les refuse', async () => {
    const courrier = await courrierDepose()
    await expect(repoCourriers.update(courrier.id, { dateAvisElectronique: '2026-11-18' })).rejects.toThrow(
      /dateAvisElectronique ne s'écrit que par enregistrerAvisElectronique \(db\/courriers\.ts\)/,
    )
    await expect(repoCourriers.update(courrier.id, { pieceAvisElectroniqueId: 'doc-1' })).rejects.toThrow(/pieceAvisElectroniqueId ne s'écrit que par/)
    expect((await ajDb.courriers.get(courrier.id))?.dateAvisElectronique ?? null).toBeNull()
  })
})
