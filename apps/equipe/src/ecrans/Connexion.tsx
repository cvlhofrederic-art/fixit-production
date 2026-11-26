// Écran de connexion de l'application des salariés.
//
// Ce qu'il n'y a PAS ici, et pourquoi — chacun de ces points est un motif de rejet d'Apple que l'écran de connexion
// du site, lui, déclenche :
//   • aucun « Continuer avec Google » : la règle 4.8 obligerait alors à offrir aussi « Se connecter avec Apple »,
//     l'exception ne valant que si l'application « exclusively uses your company's own account setup and sign-in » ;
//   • aucune inscription : la règle 5.1.1(v) impose d'offrir la suppression du compte DANS l'application dès
//     qu'elle permet d'en créer un. Un salarié est invité par son gérant, jamais inscrit ici ;
//   • aucun tarif ni lien d'abonnement : la règle 3.1.3(c) renverrait à l'achat intégré.
//
// Le lien vers la politique de confidentialité, lui, est obligatoire (règle 5.1.1(i)) : il doit être atteignable
// depuis l'application, pas seulement depuis la fiche de l'App Store. Il s'ouvre dans le navigateur du système,
// comme « mot de passe oublié ». Ce dernier mène à la page de demande de réinitialisation du site, la même que celle
// de sa page de connexion ; le lien reçu par courrier électronique s'ouvre ensuite sur n'importe quel appareil
// (lien par token_hash, lib/auth/lien-email.ts, PR #667). Adresses vérifiées le 26/11/2026 : 200 en pt comme en fr
// (l'ancienne adresse « /auth/forgot-password » répond 404). Barre finale : le site est en trailingSlash.
import { useState, type FormEvent } from 'react'
import { Browser } from '@capacitor/browser'
import { supabase } from '../supabase'
import { echecConnexion } from '../erreurs'
import { texte, type Langue } from '../textes'

/** Page de demande de réinitialisation du mot de passe, dans la langue de l'appli. */
export function lienMotDePasseOublie(langue: Langue): string {
  return `${__BASE_API__}/${langue}/auth/reset-password/`
}

/** Politique de confidentialité, dans la langue de l'appli. */
export function lienConfidentialite(langue: Langue): string {
  return `${__BASE_API__}${langue === 'pt' ? '/pt/privacidade/' : '/fr/confidentialite/'}`
}

interface Props {
  langue: Langue
}

export function Connexion({ langue }: Props) {
  const [email, setEmail] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const entrer = async (evenement: FormEvent) => {
    evenement.preventDefault()
    if (envoi) return
    setEnvoi(true)
    setErreur(null)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password: motDePasse,
      })
      // Le changement de session est écouté par App : rien à faire de plus ici en cas de succès.
      if (error !== null) setErreur(echecConnexion(error, langue))
    } catch (cause) {
      setErreur(echecConnexion(cause, langue))
    } finally {
      setEnvoi(false)
    }
  }

  const ouvrir = (url: string) => {
    // Navigateur du système indisponible : le dire, l'écran reste utilisable.
    void Browser.open({ url }).catch(() => setErreur(texte('navigateurIndisponible', langue)))
  }

  return (
    <main className="ecran ecran-connexion">
      <header className="connexion-entete">
        <h1>{texte('titreConnexion', langue)}</h1>
        <p className="connexion-sous-titre">{texte('sousTitreConnexion', langue)}</p>
      </header>

      <form onSubmit={entrer} className="connexion-formulaire">
        <label className="champ">
          <span className="champ-libelle">{texte('champEmail', langue)}</span>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>

        <label className="champ">
          <span className="champ-libelle">{texte('champMotDePasse', langue)}</span>
          <input
            type="password"
            value={motDePasse}
            onChange={e => setMotDePasse(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        {erreur !== null && (
          <p className="message message-erreur" role="alert">
            {erreur}
          </p>
        )}

        <button type="submit" className="bouton bouton-principal" disabled={envoi}>
          {envoi ? texte('connexionEnCours', langue) : texte('boutonEntrer', langue)}
        </button>
      </form>

      <p className="connexion-aide">{texte('aideCompte', langue)}</p>

      <nav className="connexion-liens">
        <button type="button" className="lien" onClick={() => ouvrir(lienMotDePasseOublie(langue))}>
          {texte('motDePasseOublie', langue)}
        </button>
        <button type="button" className="lien" onClick={() => ouvrir(lienConfidentialite(langue))}>
          {texte('confidentialite', langue)}
        </button>
      </nav>
    </main>
  )
}
