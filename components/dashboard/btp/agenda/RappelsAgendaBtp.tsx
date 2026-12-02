'use client'

/**
 * Rappels de l'agenda de la société BTP (29/11/2026) : réunions, rendez-vous sur place ou téléphoniques, fins de
 * chantier (lib/btp/rappels-agenda.ts). N'affiche rien par lui-même.
 * - Dans l'appli Vitfix Pro : programme les notifications du téléphone, au chargement, au retour au premier plan (au
 *   plus une fois toutes les 10 min) et après chaque modification de l'agenda.
 * - Dans le navigateur : relit l'agenda de la même façon et, toutes les 30 s, montre les rappels dont l'heure vient de
 *   passer (message à l'écran, et notification du navigateur si elle est autorisée et l'onglet caché).
 * Une lecture en échec ne programme ni n'annule rien.
 */

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { estAppMobile } from '@/lib/app-mobile'
import { cleDate, dateDeCle } from '@/lib/btp/agenda-regles'
import { EVENEMENT_AGENDA_MODIFIE, lireAgenda } from '@/lib/btp/agenda-client'
import {
  FENETRE_RAPPEL_ECHU_MS, JOURS_RAPPELS, generationRappels, lireAgendasMasques, marquerMontre, rappelsAVenir, rappelsEchus,
  synchroniserRappelsTelephone, type RappelPrevu,
} from '@/lib/btp/rappels-agenda'
import { annulerNotification, autorisationNotifications, programmerNotification } from '@/lib/notifications'

const RELECTURE_MIN_MS = 10 * 60_000
const RELECTURE_MAX_MS = 30 * 60_000
const VERIFICATION_MS = 30_000

const OUTILS = { programmer: programmerNotification, annuler: annulerNotification, autorisation: autorisationNotifications }

export interface RappelsAgendaBtpProps {
  /** Fiche de la société (clé des agendas masqués sur cet appareil, la même que l'écran Agenda). */
  ficheId: string
  isPt: boolean
  /** Ouvre l'agenda (bouton « Voir » du message). */
  onOuvrirAgenda: () => void
}

function montrer(r: RappelPrevu, isPt: boolean, onOuvrirAgenda: () => void) {
  toast(r.titre, {
    description: r.corps,
    duration: 60_000,
    action: { label: isPt ? 'Ver' : 'Voir', onClick: onOuvrirAgenda },
  })
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState === 'hidden') {
      const notification = new Notification(r.titre, { body: r.corps, tag: r.cle })
      notification.onclick = () => { window.focus(); onOuvrirAgenda(); notification.close() }
    }
  } catch (err) {
    console.warn('[rappels-agenda] notification du navigateur impossible :', err instanceof Error ? err.message : err)
  }
}

export default function RappelsAgendaBtp({ ficheId, isPt, onOuvrirAgenda }: RappelsAgendaBtpProps) {
  const ouvrir = useRef(onOuvrirAgenda)
  useEffect(() => { ouvrir.current = onOuvrirAgenda }, [onOuvrirAgenda])

  useEffect(() => {
    if (!ficheId) return
    let actif = true
    const appli = estAppMobile()
    let derniere = 0
    let liste: RappelPrevu[] = []
    let file: Promise<unknown> = Promise.resolve()

    const relire = () => {
      derniere = Date.now()
      const generation = generationRappels()
      const maintenant = new Date()
      const du = cleDate(maintenant)
      const fin = dateDeCle(du)
      fin.setDate(fin.getDate() + JOURS_RAPPELS)
      void lireAgenda(du, cleDate(fin)).then(r => {
        if (!actif) return
        // Réseau coupé ou droits momentanément illisibles : nouvel essai au passage suivant (30 s). Un refus durable
        // (accès fermé, migration absente…) attend la relecture normale (30 min), sans interroger le serveur en boucle.
        if (!r.ok) {
          if (r.code === 'reseau' || r.code === 'equipe_illisible') derniere = 0
          return
        }
        const maintenant = new Date()
        const sources = { ...r.valeur, agendasMasques: lireAgendasMasques(ficheId) }
        if (appli) {
          const voulus = rappelsAVenir(sources, maintenant, isPt)
          file = file.then(() => synchroniserRappelsTelephone(voulus, OUTILS, generation)).catch(err => {
            console.warn('[rappels-agenda] programmation impossible :', err instanceof Error ? err.message : err)
          })
        } else {
          // Navigateur : un rappel échu depuis moins de 15 min (tableau de bord ouvert juste après) est encore montré.
          liste = rappelsAVenir(sources, maintenant, isPt, new Date(maintenant.getTime() - FENETRE_RAPPEL_ECHU_MS))
        }
      })
    }

    relire()
    const verifier = () => {
      if (!appli) {
        for (const r of rappelsEchus(liste, new Date())) {
          if (marquerMontre(r.cle, new Date())) montrer(r, isPt, () => ouvrir.current())
        }
      }
      if (Date.now() - derniere > RELECTURE_MAX_MS) relire()
    }
    const minuterie = window.setInterval(verifier, VERIFICATION_MS)
    const auRetour = () => {
      if (document.visibilityState === 'visible' && Date.now() - derniere > RELECTURE_MIN_MS) relire()
    }
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener(EVENEMENT_AGENDA_MODIFIE, relire)
    return () => {
      actif = false
      window.clearInterval(minuterie)
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener(EVENEMENT_AGENDA_MODIFIE, relire)
    }
  }, [ficheId, isPt])

  return null
}
