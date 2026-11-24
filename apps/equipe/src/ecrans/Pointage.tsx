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
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ContextePointage, PointageEcran } from '@/lib/btp/pointage-regles'
import { appelApi, ErreurApi, fuseauDuTelephone } from '../api'
import { supabase } from '../supabase'
import { distanceLisible, situerChantiers, suivrePosition, type EtatPosition } from '../position'
import { texte, type Langue } from '../textes'

type Onglet = 'heures' | 'chantiers'

interface Props {
  langue: Langue
}

export function Pointage({ langue }: Props) {
  const [contexte, setContexte] = useState<ContextePointage | null>(null)
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [position, setPosition] = useState<EtatPosition>({ etat: 'inconnue' })
  const [onglet, setOnglet] = useState<Onglet>('heures')

  const charger = useCallback(async () => {
    setErreur(null)
    try {
      const recu = await appelApi<ContextePointage>('/api/btp/pointage', {
        requete: { fuseau: fuseauDuTelephone() },
      })
      setContexte(recu)
    } catch (cause) {
      setErreur(cause instanceof ErreurApi ? cause.message : texte('erreurChargement', langue))
    } finally {
      setChargement(false)
    }
  }, [langue])

  useEffect(() => {
    void charger()
  }, [charger])

  useEffect(() => suivrePosition(navigator.geolocation, setPosition), [])

  const chantiersSitues = useMemo(
    () => situerChantiers(contexte?.chantiers ?? [], position),
    [contexte, position],
  )

  const pointer = async (action: 'arrivee' | 'depart', chantierId?: string) => {
    if (envoi) return
    setEnvoi(true)
    setErreur(null)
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
      setErreur(cause instanceof ErreurApi ? cause.message : texte('erreurChargement', langue))
    } finally {
      setEnvoi(false)
    }
  }

  if (chargement) {
    return (
      <main className="ecran ecran-attente">
        <p>{texte('chargement', langue)}</p>
      </main>
    )
  }

  // Compte qui n'est relié à aucune fiche employé, ou à deux : le dire, au lieu d'un écran vide.
  if (contexte !== null && contexte.rattachement !== 'relie') {
    return (
      <main className="ecran">
        <EnTete langue={langue} />
        <p className="message message-attention">
          {texte(contexte.rattachement === 'ambigu' ? 'rattachementAmbigu' : 'pasRelie', langue)}
        </p>
        <PiedDePage langue={langue} surRafraichir={charger} />
      </main>
    )
  }

  const enCours = contexte?.pointageEnCours ?? null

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

      {erreur !== null && (
        <p className="message message-erreur" role="alert">
          {erreur}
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
                {texte('enCoursDepuis', langue)} <strong>{enCours.heureArrivee}</strong>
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

          {contexte !== null && contexte.pointagesOublies.length > 0 && (
            <section className="bloc">
              <h2 className="bloc-titre">{texte('oublies', langue)}</h2>
              <ListePointages lignes={contexte.pointagesOublies} langue={langue} />
            </section>
          )}

          {contexte !== null && contexte.historique.length > 0 && (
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
              <article key={chantier.id} className="carte">
                <p className="carte-titre">{chantier.titre}</p>
                {chantier.adresse !== '' && <p className="carte-detail">{chantier.adresse}</p>}
                {distanceM !== null && (
                  <p className="carte-distance">{surPlace ? texte('surPlace', langue) : distanceLisible(distanceM)}</p>
                )}
              </article>
            ))
          )}
        </section>
      )}

      <PiedDePage langue={langue} surRafraichir={charger} />
    </main>
  )
}

function EnTete({ langue }: { langue: Langue }) {
  return (
    <header className="entete">
      <h1>{texte('titrePointage', langue)}</h1>
    </header>
  )
}

function PiedDePage({ langue, surRafraichir }: { langue: Langue; surRafraichir: () => Promise<void> }) {
  return (
    <footer className="pied">
      <button type="button" className="lien" onClick={() => void surRafraichir()}>
        {texte('rafraichir', langue)}
      </button>
      <button type="button" className="lien" onClick={() => void supabase.auth.signOut()}>
        {texte('deconnexion', langue)}
      </button>
    </footer>
  )
}

function ListePointages({ lignes, langue }: { lignes: readonly PointageEcran[]; langue: Langue }) {
  return (
    <ul className="pointages">
      {lignes.map(ligne => (
        <li key={ligne.id} className="pointage">
          <span className="pointage-date">{ligne.date}</span>
          <span className="pointage-chantier">{ligne.chantierNom}</span>
          <span className="pointage-heures">
            {ligne.heureArrivee}
            {ligne.heureDepart === null ? ' — …' : ` — ${ligne.heureDepart}`}
            {ligne.heureDepart !== null && ` (${ligne.heuresTravaillees} ${texte('heures', langue)})`}
          </span>
        </li>
      ))}
    </ul>
  )
}
