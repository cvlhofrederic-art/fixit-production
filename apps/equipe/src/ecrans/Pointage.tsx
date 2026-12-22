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
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Browser } from '@capacitor/browser'
import type { ChantierDuTelephone, ContextePointage, PointageEcran } from '@/lib/btp/pointage-regles'
import { appelApi, fuseauDuTelephone } from '../api'
import { echecApi, type EchecLisible } from '../erreurs'
import { Marque } from '../Marque'
import { Obra } from './Obra'
import { dateLisible, dureeLisible, heureCourte } from '../format'
import { lienConfidentialite } from '../liens'
import { supabase } from '../supabase'
import { distanceLisible, situerChantiers, suivrePosition, type EtatPosition } from '../position'
import { texte, type Langue } from '../textes'

type Onglet = 'heures' | 'chantiers'

interface Props {
  langue: Langue
}

/**
 * Déconnexion de CE téléphone seulement (scope « local ») : sans cette option, Supabase ferme les sessions du
 * salarié partout (site, appli Vitfix Pro), et sur une erreur réseau n'efface même pas la session locale — le
 * bouton « Sair » ne faisait alors rien.
 */
function seDeconnecter(): void {
  void supabase.auth.signOut({ scope: 'local' })
}

export function Pointage({ langue }: Props) {
  const [contexte, setContexte] = useState<ContextePointage | null>(null)
  const [chargement, setChargement] = useState(true)
  const [rafraichissement, setRafraichissement] = useState(false)
  const [echec, setEchec] = useState<EchecLisible | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [position, setPosition] = useState<EtatPosition>({ etat: 'inconnue' })
  const [onglet, setOnglet] = useState<Onglet>('heures')
  // Obra touchée dans l'onglet Obras : sa fiche remplace l'écran jusqu'au retour. Aucune ne s'ouvre pendant l'envoi
  // d'une entrée ou d'une sortie : elle en cacherait le refus.
  const [obraOuverte, setObraOuverte] = useState<ChantierDuTelephone | null>(null)

  const charger = useCallback(async () => {
    setRafraichissement(true)
    try {
      const recu = await appelApi<ContextePointage>('/api/btp/pointage', {
        requete: { fuseau: fuseauDuTelephone() },
      })
      setContexte(recu)
      setEchec(null)
    } catch (cause) {
      setEchec(echecApi(cause, 'chargement', langue))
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

  const pointer = async (action: 'arrivee' | 'depart', chantierId?: string) => {
    if (envoi) return
    setEnvoi(true)
    setEchec(null)
    try {
      await appelApi('/api/btp/pointage', {
        methode: 'POST',
        corps: {
          action,
          // Le mode reste « manuel » : c'est le salarié qui appuie. Le mode « geo_auto » est réservé à la
          // détection automatique, que le gérant doit activer pour la société.
          mode: 'manuel',
          ...(chantierId === undefined ? {} : { chantierId }),
          fuseau: fuseauDuTelephone(),
        },
      })
      await charger()
    } catch (cause) {
      // Refus (chantier retiré, pointage déjà fermé ailleurs…) : l'écran affichait un état périmé, on le relit,
      // puis on dit pourquoi le pointage n'est pas passé.
      const lisible = echecApi(cause, 'pointage', langue)
      if (!lisible.reconnexion) await charger()
      setEchec(lisible)
    } finally {
      setEnvoi(false)
    }
  }

  const signalerErreur = (message: string) => setEchec({ message, reconnexion: false })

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
        <PiedDePage
          langue={langue}
          surRafraichir={charger}
          rafraichissement={rafraichissement}
          reconnexion={echec?.reconnexion === true}
          surErreur={signalerErreur}
        />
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
        <PiedDePage
          langue={langue}
          surRafraichir={charger}
          rafraichissement={rafraichissement}
          reconnexion={false}
          surErreur={signalerErreur}
        />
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
    return <Obra langue={langue} chantier={obraOuverte} surRetour={surRetour} seDeconnecter={seDeconnecter} />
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
                onClick={() => void pointer('depart', enCours.chantierId ?? undefined)}
                disabled={envoi}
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
                    onClick={() => void pointer('arrivee', chantier.id)}
                    disabled={envoi}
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
                disabled={envoi}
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

      <PiedDePage
        langue={langue}
        surRafraichir={charger}
        rafraichissement={rafraichissement}
        reconnexion={echec?.reconnexion === true}
        surErreur={signalerErreur}
      />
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
  /** Affiche un message d'échec (navigateur du système indisponible). */
  surErreur: (message: string) => void
}

function PiedDePage({ langue, surRafraichir, rafraichissement, reconnexion, surErreur }: PropsPied) {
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
      <button type="button" className="lien" onClick={seDeconnecter}>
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
