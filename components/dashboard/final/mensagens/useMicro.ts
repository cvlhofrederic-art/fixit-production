import { useCallback, useEffect, useRef, useState } from 'react'

/** En dessous, il n'y a rien à entendre : le message vocal est trop court. */
const OCTETS_AU_MOINS = 1000

export type EchecDuMicro = 'micro' | 'trop court'

/** Message vocal : un clic commence, un autre envoie ou jette. Quitter la fenêtre rend le micro sans rien envoyer. */
export function useMicro(surFichier: (fichier: File) => void, surEchec: (cause: EchecDuMicro) => void) {
  const enregistreur = useRef<MediaRecorder | null>(null)
  const demande = useRef<'envoyer' | 'jeter' | undefined>(undefined)
  const enAttente = useRef(false)
  const monte = useRef(true)
  const suites = useRef({ surFichier, surEchec })
  const [enregistre, setEnregistre] = useState(false)
  useEffect(() => { suites.current = { surFichier, surEchec } })

  const finir = useCallback((actuel: MediaRecorder, morceaux: Blob[]) => {
    actuel.stream.getTracks().forEach((piste) => piste.stop())
    enregistreur.current = null
    if (!monte.current) return
    setEnregistre(false)
    if (demande.current === 'jeter') return
    // Arrêté sans qu'on l'ait demandé : micro débranché, ou repris par une autre application.
    if (demande.current === undefined) {
      suites.current.surEchec('micro')
      return
    }
    const son = new Blob(morceaux, { type: actuel.mimeType })
    if (son.size < OCTETS_AU_MOINS) suites.current.surEchec('trop court')
    else suites.current.surFichier(new File([son], 'voice.webm', { type: actuel.mimeType }))
  }, [])

  const commencer = useCallback(async () => {
    if (enregistreur.current || enAttente.current) return
    enAttente.current = true
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true })
      // Fenêtre fermée pendant que le navigateur demandait l'autorisation.
      if (!monte.current) {
        flux.getTracks().forEach((piste) => piste.stop())
        return
      }
      const nouveau = new MediaRecorder(flux, { mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4' })
      const morceaux: Blob[] = []
      nouveau.ondataavailable = ({ data }) => { morceaux.push(data) }
      nouveau.onstop = () => finir(nouveau, morceaux)
      demande.current = undefined
      nouveau.start()
      enregistreur.current = nouveau
      setEnregistre(true)
    } catch (e) {
      console.error('[rendez-vous] micro :', e)
      if (monte.current) suites.current.surEchec('micro')
    } finally {
      enAttente.current = false
    }
  }, [finir])

  const arreter = useCallback((fin: 'envoyer' | 'jeter') => {
    if (!enregistreur.current || demande.current) return
    demande.current = fin
    enregistreur.current.stop()
  }, [])

  useEffect(() => {
    monte.current = true
    return () => {
      monte.current = false
      arreter('jeter')
    }
  }, [arreter])

  return { enregistre, commencer, arreter }
}
