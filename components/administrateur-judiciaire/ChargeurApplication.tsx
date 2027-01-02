'use client'

import { useEffect, useState, type ComponentType } from 'react'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { baseActive, empreinteCompte, fixerBaseActive, nomBaseLocale } from '@/lib/administrateur-judiciaire/db/base-active'
import { CLE_STOCKAGE_MODE, MODE_ACTIF, lireModeStocke } from '@/lib/administrateur-judiciaire/mode'
import { rechargerPage } from '@/lib/administrateur-judiciaire/recharger'
import { supabase } from '@/lib/supabase'

/**
 * Charge l'application uniquement dans le navigateur : elle s'appuie sur IndexedDB, localStorage et l'ancre d'URL, comme
 * la maquette d'origine.
 *
 * Une base locale par compte et par mode (décision du 16/12/2026 du responsable du projet). À CHAQUE montage, avant tout
 * chargement de la base :
 * 1. le compte est vérifié par le serveur d'authentification (supabase.auth.getUser, jamais la session lue en local) ;
 * 2. le nom de la base est fixé d'après l'empreinte du compte et le mode (db/base-active.ts) ;
 * 3. seulement alors, l'application est importée (import() manuel : db/schema.ts crée l'instance sous ce nom).
 * Échec de la vérification : un message, et aucune base n'est ouverte. Aucun repli sur une autre base. Tout autre échec
 * (application impossible à charger, empreinte impossible) a son propre message, et le nom de l'erreur va en console.
 * Compte changé depuis le chargement de la page (navigation interne), déconnexion ou autre compte dans un autre onglet,
 * mode changé dans un autre onglet (y compris pendant la vérification du compte, avant que la base ne soit fixée) : la
 * page est rechargée, seule façon de changer de base.
 * Déconnexion, autre compte, ou page gardée entière par le navigateur et rouverte par « retour » : le contenu est retiré
 * de la page avant le rechargement, pour que les données du module ne reparaissent pas après la déconnexion.
 *
 * Ce fichier n'importe rien, de façon statique, qui charge db/schema.ts.
 */

type MotifRefus = 'session' | 'erreur' | 'base' | 'chargement'

type Etat = { phase: 'verification' } | { phase: 'pret'; Application: ComponentType } | { phase: 'refus'; motif: MotifRefus }

const MESSAGES_REFUS: Record<MotifRefus, [titre: string, texte: string]> = {
  session: [
    'Votre session n’a pas pu être vérifiée',
    'Reconnectez-vous, puis rouvrez cette page. Aucune base locale n’a été ouverte.',
  ],
  erreur: [
    'Votre compte n’a pas pu être vérifié',
    'Vérifiez la connexion au réseau, puis rechargez la page. Aucune base locale n’a été ouverte.',
  ],
  base: [
    'La base locale n’a pas pu être rattachée à votre compte',
    'Rechargez la page. Aucune donnée n’a été lue ni écrite.',
  ],
  chargement: ['L’application n’a pas pu être chargée', 'Rechargez la page.'],
}

type LectureCompte = { id: string } | 'absent' | 'erreur'

/** Erreur d'authentification qui dit « pas de session » (et non une panne passagère du réseau ou du verrou d'auth). */
const estSessionAbsente = (erreur: { name?: string; status?: number }): boolean =>
  erreur.name === 'AuthSessionMissingError' || erreur.status === 401 || erreur.status === 403

async function essayerDeLireLeCompte(): Promise<LectureCompte> {
  try {
    const { data, error } = await supabase.auth.getUser()
    if (data.user) return { id: data.user.id }
    return !error || estSessionAbsente(error) ? 'absent' : 'erreur'
  } catch {
    // Panne passagère (réseau, verrou d'authentification abandonné) : l'appelant réessaie, puis affiche « rechargez la page ».
    return 'erreur'
  }
}

/** Compte vérifié par le serveur ; une erreur passagère est retentée une fois. */
async function lireCompte(): Promise<LectureCompte> {
  const premier = await essayerDeLireLeCompte()
  return premier === 'erreur' ? essayerDeLireLeCompte() : premier
}

export default function ChargeurApplication() {
  const [etat, setEtat] = useState<Etat>({ phase: 'verification' })

  useEffect(() => {
    let monte = true
    let compteVerifie: string | null = null

    const demarrer = async (): Promise<void> => {
      const compte = await lireCompte()
      if (!monte) return
      if (compte === 'absent' || compte === 'erreur') {
        setEtat({ phase: 'refus', motif: compte === 'absent' ? 'session' : 'erreur' })
        return
      }
      // Mode changé par un autre onglet depuis le chargement de mode.ts (l'événement storage a pu passer avant l'écoute).
      if (lireModeStocke() !== MODE_ACTIF) {
        rechargerPage()
        return
      }
      const empreinte = await empreinteCompte(compte.id)
      const nom = nomBaseLocale(MODE_ACTIF, empreinte)
      const dejaFixee = baseActive()
      if (dejaFixee && dejaFixee.nom !== nom) {
        // Autre compte que celui du chargement de la page : la base ouverte n'est pas la sienne.
        rechargerPage()
        return
      }
      fixerBaseActive({ nom, empreinte })
      // Jamais vrai dans le navigateur. Au build du serveur, Next remplace « typeof window » et écarte les deux import() :
      // sans cette ligne, toute l'application est copiée dans le Worker (+3,3 Mio le 22/12/2026, pour 64 Mio au plus).
      if (typeof window === 'undefined') return
      const [{ default: Application }, { ajDb }] = await Promise.all([
        import('./AdministrateurJudiciaireApp'),
        import('@/lib/administrateur-judiciaire/db/schema'),
      ])
      if (!monte) return
      if (ajDb.name !== nom) {
        setEtat({ phase: 'refus', motif: 'base' })
        return
      }
      compteVerifie = compte.id
      setEtat({ phase: 'pret', Application })
    }

    // Le compte est déjà vérifié à ce stade (lireCompte ne rejette pas) : ce n'est ni la session ni le réseau du compte.
    demarrer().catch((erreur: unknown) => {
      console.error('VitFix · chargement du module impossible :', erreur instanceof Error ? erreur.name : 'erreur inconnue')
      if (monte) setEtat({ phase: 'refus', motif: 'chargement' })
    })

    const surStockage = (evenement: StorageEvent): void => {
      if (evenement.key !== null && evenement.key !== CLE_STOCKAGE_MODE) return
      if (lireModeStocke() !== MODE_ACTIF) rechargerPage()
    }
    window.addEventListener('storage', surStockage)

    const viderEtRecharger = (): void => {
      setEtat({ phase: 'verification' })
      rechargerPage()
    }
    const surAffichage = (evenement: PageTransitionEvent): void => {
      if (evenement.persisted) viderEtRecharger()
    }
    window.addEventListener('pageshow', surAffichage)

    const { data } = supabase.auth.onAuthStateChange((evenement, session) => {
      if (!compteVerifie) return
      if (evenement === 'SIGNED_OUT' || (session && session.user.id !== compteVerifie)) viderEtRecharger()
    })

    return () => {
      monte = false
      window.removeEventListener('storage', surStockage)
      window.removeEventListener('pageshow', surAffichage)
      data.subscription.unsubscribe()
    }
  }, [])

  // Rien n'est rendu pendant la vérification, comme avant pendant le chargement de l'application.
  if (etat.phase === 'verification') return null
  if (etat.phase === 'refus') {
    const [titre, texte] = MESSAGES_REFUS[etat.motif]
    return (
      <div role="alert">
        <Alert kind="warn" title={titre}>
          {texte}
        </Alert>
      </div>
    )
  }
  const { Application } = etat
  return <Application />
}
