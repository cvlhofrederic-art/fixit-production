// Écran principal : le registre des heures du salarié, et ses chantiers.
//
// Le GPS est au centre (demande de Frédéric du 24/11/2026, « je veux que l'employé puisse avoir le pointage par
// GPS ») : tant que l'écran est ouvert, la position est suivie, le chantier le plus proche remonte en tête et
// l'application dit si le salarié est dans le rayon de déclenchement. Mais la position n'est jamais une CONDITION
// pour pointer — voir position.ts : la règle 5.1.2(i) d'Apple l'interdit, et le serveur n'a besoin que du chantier,
// de l'heure et du mode. Sans autorisation de localisation, le salarié choisit son chantier dans la liste.
//
// Rien n'est calculé ici sur les heures : le serveur horodate à la réception et c'est lui qui ferme les pointages
// (app/api/btp/pointage/route.ts). L'écran ne montre donc que ce que le serveur lui rend — jamais une durée qu'il
// aurait devinée lui-même.
//
// Les données sont relues quand l'appli revient au premier plan (visibilitychange) et quand le réseau revient :
// rouverte le lendemain, elle ne doit pas afficher « A trabalhar desde » de la veille.
//
// Version 1.1 (18/12/2026) : une obra de l'onglet Obras se touche et ouvre sa fiche (Obra.tsx : adresse, planning
// et documents préparés par la direction).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Browser } from '@capacitor/browser'
import {
  fuseauValide,
  heureLocale,
  type ChantierDuTelephone,
  type ContextePointage,
  type PointageEcran,
} from '@/lib/btp/pointage-regles'
import { appelApi, fuseauDuTelephone } from '../api'
import { echecApi, type EchecLisible } from '../erreurs'
import { Marque } from '../Marque'
import { Obra } from './Obra'
import { dateLisible, dureeLisible, heureCourte } from '../format'
import { lienConfidentialite } from '../liens'
import { limiter } from '../reseau'
import { CLE_SESSION, supabase } from '../supabase'
import { distanceLisible, situerChantiers, suivrePosition, type EtatPosition } from '../position'
import { texte, type Langue } from '../textes'

type Onglet = 'heures' | 'chantiers'

interface Props {
  langue: Langue
}

/**
 * Déconnexion de CE téléphone seulement (scope « local ») : sans cette option, Supabase ferme les sessions du
 * salarié partout (site, appli Vitfix Pro).
 *
 * Supabase attend la réponse du serveur pour oublier la session : sans réseau, « Sair » ne faisait rien. Elle est alors
 * effacée ici, et l'appli rechargée : elle repart sur la connexion, et un rafraîchissement du jeton encore en attente ne
 * peut plus remettre la session.
 */
function seDeconnecter(): void {
  const oublier = () => {
    localStorage.removeItem(CLE_SESSION)
    location.reload()
  }
  limiter(supabase.auth.signOut({ scope: 'local' })).then(({ error }) => {
    if (error !== null) oublier()
  }, oublier)
}

/** Entrée ou sortie que le serveur n'a pas confirmée. */
interface NonConfirmee {
  /** L'obra d'une entrée, le pointage d'une sortie. */
  cible: string
  /** Heure du premier essai : une demande restée sans réponse a pu arriver au serveur ensuite. */
  appui: number
  /** Ce que l'écran en dit, jusqu'à « Atualizar ». */
  echec: EchecLisible | null
}

/** Avance admise de l'horloge du téléphone sur celle du serveur, qui date les sorties. */
const AVANCE_HORLOGE_MS = 2 * 60_000

/**
 * L'écran reçu montre-t-il cette entrée ou cette sortie ? Un pointage fermé avant l'appui (par le gérant, ou sans heures
 * une fois minuit passé) n'est pas la sortie du salarié.
 */
function estEnregistree({ pointageEnCours, historique }: ContextePointage, { cible, appui }: NonConfirmee): boolean {
  if (pointageEnCours?.chantierId === cible) return true
  const { date, heure } = heureLocale(appui - AVANCE_HORLOGE_MS, fuseauValide(fuseauDuTelephone()))
  return historique.some(
    ligne => ligne.id === cible && ligne.heureDepart !== null && `${ligne.date} ${ligne.heureDepart}` >= `${date} ${heure}`,
  )
}

/** L'écran une fois ce pointage enregistré par le serveur, avant même d'être relu. */
function avecPointage(contexte: ContextePointage, pointage: PointageEcran): ContextePointage {
  return {
    ...contexte,
    pointageEnCours: pointage.heureDepart === null ? pointage : null,
    historique: [pointage, ...contexte.historique.filter(ligne => ligne.id !== pointage.id)],
  }
}

export function Pointage({ langue }: Props) {
  const [contexte, setContexte] = useState<ContextePointage | null>(null)
  const [chargement, setChargement] = useState(true)
  const [rafraichissement, setRafraichissement] = useState(false)
  const [echecLecture, setEchecLecture] = useState<EchecLisible | null>(null)
  const [nonConfirmee, setNonConfirmee] = useState<NonConfirmee | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [deconnexion, setDeconnexion] = useState(false)
  const [position, setPosition] = useState<EtatPosition>({ etat: 'inconnue' })
  const [onglet, setOnglet] = useState<Onglet>('heures')
  // Obra touchée dans l'onglet Obras : sa fiche remplace l'écran jusqu'au retour. Aucune ne s'ouvre pendant l'envoi
  // d'une entrée ou d'une sortie : elle en cacherait le refus.
  const [obraOuverte, setObraOuverte] = useState<ChantierDuTelephone | null>(null)

  // Lectures de l'écran, numérotées comme dans Obra.tsx : la dernière lancée, et celle qui est affichée.
  const lancee = useRef(0)
  const affichee = useRef(0)

  // Relit l'écran. Une lecture plus ancienne que ce qu'il montre n'y change rien, qu'elle aboutisse ou qu'elle échoue.
  // `dire` : faux après une entrée ou une sortie, qui a son propre message.
  const charger = useCallback(async (dire = true) => {
    const numero = ++lancee.current
    setRafraichissement(true)
    try {
      const recu = await appelApi<ContextePointage>('/api/btp/pointage', {
        requete: { fuseau: fuseauDuTelephone() },
      })
      if (numero < affichee.current) return
      affichee.current = numero
      setContexte(recu)
      setEchecLecture(null)
      // La session est donc valable : un envoi refusé faute de session (401) reste à refaire, sans entrer de nouveau.
      setNonConfirmee(essai => (essai?.echec?.reconnexion ? { ...essai, echec: echecApi(null, 'pointage', langue) } : essai))
    } catch (cause) {
      if (numero > affichee.current) setEchecLecture(dire ? echecApi(cause, 'chargement', langue) : null)
    } finally {
      setChargement(false)
      setRafraichissement(false)
    }
  }, [langue])

  useEffect(() => {
    void charger()
  }, [charger])

  // Retour au premier plan et retour du réseau : relire.
  useEffect(() => {
    const auRetour = () => {
      if (document.visibilityState === 'visible') void charger()
    }
    const auReseau = () => void charger()
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener('online', auReseau)
    return () => {
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener('online', auReseau)
    }
  }, [charger])

  useEffect(() => suivrePosition(navigator.geolocation, setPosition), [])

  const chantiersSitues = useMemo(
    () => situerChantiers(contexte?.chantiers ?? [], position),
    [contexte, position],
  )

  // Enregistrée malgré tout : son échec est oublié pour de bon, même si ce pointage se ferme plus tard.
  if (contexte !== null && nonConfirmee !== null && estEnregistree(contexte, nonConfirmee)) setNonConfirmee(null)

  // L'échec d'une entrée ou d'une sortie reste dit jusqu'au prochain geste, même si l'écran est relu tout seul.
  const echec = nonConfirmee?.echec ?? echecLecture

  // Une seule action à la fois : l'écran de connexion cacherait l'échec d'une entrée ou d'une sortie en cours d'envoi.
  const occupe = envoi || deconnexion

  const pointer = async (action: 'arrivee' | 'depart', cible: string, chantierId: string | null) => {
    if (occupe) return
    // Demande recommencée : la première a pu arriver au serveur entre-temps, c'est son heure qui compte.
    const appui = nonConfirmee?.cible === cible ? nonConfirmee.appui : Date.now()
    setEnvoi(true)
    setNonConfirmee(null)
    setEchecLecture(null)
    try {
      const { pointage } = await appelApi<{ pointage: PointageEcran }>('/api/btp/pointage', {
        methode: 'POST',
        corps: {
          action,
          // Le mode reste « manuel » : c'est le salarié qui appuie. Le mode « geo_auto » est réservé à la
          // détection automatique, que le gérant doit activer pour la société.
          mode: 'manuel',
          ...(chantierId === null ? {} : { chantierId }),
          fuseau: fuseauDuTelephone(),
        },
      })
      // Enregistrée : l'écran la montre tout de suite, même si sa relecture n'aboutit pas.
      affichee.current = ++lancee.current
      setContexte(avant => avant && avecPointage(avant, pointage))
      setEchecLecture(null)
      await charger(false)
    } catch (cause) {
      // Refus (chantier retiré, pointage déjà fermé ailleurs…) : l'écran affichait un état périmé, on le relit,
      // puis on dit pourquoi le pointage n'est pas passé. Sans réponse, il a pu être enregistré : l'écran relu le montre.
      const lisible = echecApi(cause, 'pointage', langue)
      if (!lisible.reconnexion) await charger(false)
      setNonConfirmee({ cible, appui, echec: lisible })
    } finally {
      setEnvoi(false)
    }
  }

  // Le message part, pas l'essai : si le salarié recommence, l'heure du premier compte toujours.
  const actualiser = () => {
    setNonConfirmee(essai => essai && { ...essai, echec: null })
    return charger()
  }

  const sortir = () => {
    setDeconnexion(true)
    seDeconnecter()
  }

  const signalerErreur = (message: string) => setEchecLecture({ message, reconnexion: false })

  const pied = (reconnexion: boolean) => (
    <PiedDePage
      langue={langue}
      surRafraichir={actualiser}
      rafraichissement={rafraichissement}
      reconnexion={reconnexion}
      seDeconnecter={sortir}
      occupe={occupe}
      surErreur={signalerErreur}
    />
  )

  if (chargement) {
    return (
      <main className="ecran ecran-attente">
        <Marque />
        <p>{texte('chargement', langue)}</p>
      </main>
    )
  }

  // Lecture impossible : l'échec seul, sans la liste vide qui ferait croire à « aucune obra ».
  if (contexte === null) {
    return (
      <main className="ecran">
        <EnTete langue={langue} />
        <p className="message message-erreur" role="alert">
          {echec?.message ?? texte('chargement', langue)}
        </p>
        {pied(echec?.reconnexion === true)}
      </main>
    )
  }

  // Compte qui n'est relié à aucune fiche employé, ou à deux : le dire, au lieu d'un écran vide.
  if (contexte.rattachement !== 'relie') {
    return (
      <main className="ecran">
        <EnTete langue={langue} />
        <p className="message message-attention">
          {texte(contexte.rattachement === 'ambigu' ? 'rattachementAmbigu' : 'pasRelie', langue)}
        </p>
        {pied(false)}
      </main>
    )
  }

  // Fiche d'une obra : elle reste affichée pendant une relecture de l'écran (Atualizar, retour au premier plan). Au
  // retour, la liste est relue : l'obra a pu être retirée au salarié, ou le réseau revenir, pendant qu'il la lisait.
  if (obraOuverte !== null) {
    const surRetour = () => {
      setObraOuverte(null)
      void charger()
    }
    return <Obra langue={langue} chantier={obraOuverte} surRetour={surRetour} seDeconnecter={sortir} />
  }

  const enCours = contexte.pointageEnCours

  return (
    <main className="ecran">
      <EnTete langue={langue} />

      <nav className="onglets" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={onglet === 'heures'}
          className={onglet === 'heures' ? 'onglet onglet-actif' : 'onglet'}
          onClick={() => setOnglet('heures')}
        >
          {texte('ongletPointage', langue)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={onglet === 'chantiers'}
          className={onglet === 'chantiers' ? 'onglet onglet-actif' : 'onglet'}
          onClick={() => setOnglet('chantiers')}
        >
          {texte('ongletChantiers', langue)}
        </button>
      </nav>

      {echec !== null && (
        <p className="message message-erreur" role="alert">
          {echec.message}
        </p>
      )}

      {position.etat === 'refusee' && <p className="message message-info">{texte('positionRefusee', langue)}</p>}
      {position.etat === 'attente' && <p className="message message-discret">{texte('positionAttente', langue)}</p>}

      {onglet === 'heures' ? (
        <>
          {enCours !== null ? (
            <section className="carte carte-en-cours">
              <p className="carte-titre">{enCours.chantierNom}</p>
              <p className="carte-detail">
                {texte('enCoursDepuis', langue)} <strong>{heureCourte(enCours.heureArrivee)}</strong>
              </p>
              <button
                type="button"
                className="bouton bouton-principal bouton-depart"
                onClick={() => void pointer('depart', enCours.id, enCours.chantierId)}
                disabled={occupe}
              >
                {envoi ? texte('envoiEnCours', langue) : texte('boutonDepart', langue)}
              </button>
            </section>
          ) : chantiersSitues.length === 0 ? (
            <p className="message message-info">{texte('aucunChantier', langue)}</p>
          ) : (
            <section className="liste">
              {chantiersSitues.map(({ chantier, distanceM, surPlace }) => (
                <article key={chantier.id} className={surPlace ? 'carte carte-sur-place' : 'carte'}>
                  <p className="carte-titre">{chantier.titre}</p>
                  {chantier.adresse !== '' && <p className="carte-detail">{chantier.adresse}</p>}
                  {distanceM !== null && (
                    <p className="carte-distance">
                      {surPlace ? texte('surPlace', langue) : distanceLisible(distanceM)}
                    </p>
                  )}
                  <button
                    type="button"
                    className="bouton bouton-principal"
                    onClick={() => void pointer('arrivee', chantier.id, chantier.id)}
                    disabled={occupe}
                  >
                    {envoi ? texte('envoiEnCours', langue) : texte('boutonArrivee', langue)}
                  </button>
                </article>
              ))}
            </section>
          )}

          {contexte.pointagesOublies.length > 0 && (
            <section className="bloc">
              <h2 className="bloc-titre">{texte('oublies', langue)}</h2>
              <ListePointages lignes={contexte.pointagesOublies} langue={langue} />
            </section>
          )}

          {contexte.historique.length > 0 && (
            <section className="bloc">
              <h2 className="bloc-titre">{texte('historique', langue)}</h2>
              <ListePointages lignes={contexte.historique} langue={langue} />
            </section>
          )}
        </>
      ) : (
        <section className="liste">
          <h2 className="bloc-titre">{texte('titreChantiers', langue)}</h2>
          {chantiersSitues.length === 0 ? (
            <p className="message message-info">{texte('aucunChantier', langue)}</p>
          ) : (
            chantiersSitues.map(({ chantier, distanceM, surPlace }) => (
              <button
                key={chantier.id}
                type="button"
                className="carte carte-bouton"
                disabled={occupe}
                onClick={() => setObraOuverte(chantier)}
              >
                <span className="carte-titre">{chantier.titre}</span>
                {chantier.adresse !== '' && <span className="carte-detail">{chantier.adresse}</span>}
                {distanceM !== null && (
                  <span className="carte-distance">{surPlace ? texte('surPlace', langue) : distanceLisible(distanceM)}</span>
                )}
                <span className="carte-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            ))
          )}
        </section>
      )}

      {pied(echec?.reconnexion === true)}
    </main>
  )
}

function EnTete({ langue }: { langue: Langue }) {
  return (
    <header className="entete">
      <Marque />
      <h1>{texte('titrePointage', langue)}</h1>
    </header>
  )
}

interface PropsPied {
  langue: Langue
  surRafraichir: () => Promise<void>
  rafraichissement: boolean
  /** Session expirée : « Entrer de novo » ramène à la connexion. */
  reconnexion: boolean
  seDeconnecter: () => void
  /** Une entrée, une sortie ou la déconnexion est en cours. */
  occupe: boolean
  /** Affiche un message d'échec (navigateur du système indisponible). */
  surErreur: (message: string) => void
}

function PiedDePage({
  langue,
  surRafraichir,
  rafraichissement,
  reconnexion,
  seDeconnecter,
  occupe,
  surErreur,
}: PropsPied) {
  // Politique de confidentialité atteignable une fois connecté (règle 5.1.1(i)), dans le navigateur du système.
  const ouvrirConfidentialite = () => {
    void Browser.open({ url: lienConfidentialite(langue) }).catch(() => surErreur(texte('navigateurIndisponible', langue)))
  }
  return (
    <footer className="pied">
      {!reconnexion && (
        <button type="button" className="lien" onClick={() => void surRafraichir()} disabled={rafraichissement}>
          {rafraichissement ? texte('rafraichissement', langue) : texte('rafraichir', langue)}
        </button>
      )}
      <button type="button" className="lien" onClick={ouvrirConfidentialite}>
        {texte('confidentialite', langue)}
      </button>
      <button type="button" className="lien" onClick={seDeconnecter} disabled={occupe}>
        {reconnexion ? texte('reconnexion', langue) : texte('deconnexion', langue)}
      </button>
    </footer>
  )
}

function ListePointages({ lignes, langue }: { lignes: readonly PointageEcran[]; langue: Langue }) {
  return (
    <ul className="pointages">
      {lignes.map(ligne => (
        <li key={ligne.id} className="pointage">
          <span className="pointage-date">{dateLisible(ligne.date, langue)}</span>
          <span className="pointage-chantier">{ligne.chantierNom}</span>
          <span className="pointage-heures">
            {heureCourte(ligne.heureArrivee)}
            {ligne.heureDepart === null ? ' — …' : ` — ${heureCourte(ligne.heureDepart)}`}
            {ligne.heureDepart !== null && ` (${dureeLisible(ligne.heuresTravaillees)})`}
          </span>
        </li>
      ))}
    </ul>
  )
}
