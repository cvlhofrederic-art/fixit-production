// Racine de l'application des salariés : connexion, puis pointage et chantiers.
// La session est lue au démarrage, puis suivie : un jeton expiré et rafraîchi ne renvoie pas le salarié à la
// connexion, et une déconnexion l'y ramène aussitôt.
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { Connexion } from './ecrans/Connexion'
import { Pointage } from './ecrans/Pointage'
import { langueDuTelephone, texte } from './textes'

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [lecteurPret, setLecteurPret] = useState(false)
  const langue = langueDuTelephone()

  useEffect(() => {
    let vivant = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!vivant) return
      setSession(data.session)
      setLecteurPret(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_evenement, nouvelle) => {
      if (vivant) setSession(nouvelle)
    })
    return () => {
      vivant = false
      data.subscription.unsubscribe()
    }
  }, [])

  if (!lecteurPret) {
    return (
      <main className="ecran ecran-attente">
        <p>{texte('chargement', langue)}</p>
      </main>
    )
  }

  if (session === null) return <Connexion langue={langue} />
  return <Pointage langue={langue} />
}
