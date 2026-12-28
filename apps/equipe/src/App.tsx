// Racine de l'application des salariés : connexion, puis pointage et chantiers.
// La session est lue au démarrage, puis suivie : un jeton expiré et rafraîchi ne renvoie pas le salarié à la
// connexion, et une déconnexion l'y ramène aussitôt.
//
// Lancement sans réseau avec un jeton expiré (plus d'une heure) : getSession rend une session nulle ET une erreur
// réseau (AuthRetryableFetchError), alors que la session reste gardée sur le téléphone. Ce n'est pas une
// déconnexion : l'écran le dit et propose de réessayer, au lieu de renvoyer à la connexion un salarié connecté.
// Supabase continue d'essayer : au retour du réseau, l'appli s'ouvre toute seule.
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Marque } from './Marque'
import { supabase } from './supabase'
import { Connexion } from './ecrans/Connexion'
import { Pointage } from './ecrans/Pointage'
import { erreurDeReseau, messageSansReseau } from './erreurs'
import { limiter } from './reseau'
import { etiquetteLangue, langueDuTelephone, texte } from './textes'

type EtatSession = 'lecture' | 'prete' | 'hors-reseau'

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [etat, setEtat] = useState<EtatSession>('lecture')
  // Chaque nouvel essai relance la lecture de la session.
  const [essai, setEssai] = useState(0)
  const langue = langueDuTelephone()

  // Langue du document : un lecteur d'écran lit le français avec la voix française.
  useEffect(() => {
    document.documentElement.lang = etiquetteLangue(langue)
  }, [langue])

  useEffect(() => {
    let vivant = true
    setEtat('lecture')
    limiter(supabase.auth.getSession()).then(
      ({ data, error }) => {
        if (!vivant) return
        if (error !== null && erreurDeReseau(error)) {
          setEtat('hors-reseau')
          return
        }
        setSession(data.session)
        setEtat('prete')
      },
      () => {
        // La session a pu arriver juste avant la limite (onAuthStateChange) : l'appli est alors déjà ouverte.
        if (vivant) setEtat(actuel => (actuel === 'lecture' ? 'hors-reseau' : actuel))
      },
    )
    const { data } = supabase.auth.onAuthStateChange((evenement, nouvelle) => {
      // Première annonce : nulle aussi quand le réseau manque. getSession, ci-dessus, fait la différence.
      if (!vivant || evenement === 'INITIAL_SESSION') return
      setSession(nouvelle)
      setEtat('prete')
    })
    return () => {
      vivant = false
      data.subscription.unsubscribe()
    }
  }, [essai])

  if (etat === 'lecture') {
    return (
      <main className="ecran ecran-attente">
        <Marque />
        <p>{texte('chargement', langue)}</p>
      </main>
    )
  }

  if (etat === 'hors-reseau') {
    return (
      <main className="ecran ecran-attente">
        <Marque />
        <p className="message message-erreur" role="alert">
          {messageSansReseau(langue)}
        </p>
        <button type="button" className="bouton bouton-principal" onClick={() => setEssai(n => n + 1)}>
          {texte('reessayer', langue)}
        </button>
      </main>
    )
  }

  if (session === null) return <Connexion langue={langue} />
  return <Pointage langue={langue} />
}
