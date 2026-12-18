// Fiche d'une obra (version 1.1 de l'appli ; demande de Frédéric du 18/12/2026) : le salarié touche une obra de
// l'onglet Obras et retrouve ce que la direction lui a préparé : l'adresse et « Abrir no mapa », le planning jour par
// jour tiré du Gantt, et les documents rangés par catégorie (matériaux à acheter, planning, fiches techniques…).
//
// Tout vient de GET /api/btp/equipa/obra, qui ne rend que les obras affectées au salarié ce jour-là. Un document
// s'ouvre par son adresse signée (GET /api/btp/documents-obra/{id}, valable 10 minutes) dans la feuille Safari
// (Browser.open), qui affiche les PDF et les photos ; les documents restent désactivés le temps de demander l'adresse,
// pour n'en ouvrir qu'un à la fois. Seule une adresse https du stockage Supabase de l'appli est ouverte : le site
// signe avec le même projet (NEXT_PUBLIC_SUPABASE_URL de wrangler.toml, que lit aussi le build de l'appli).
//
// La carte s'ouvre par un lien target="_blank", jamais par Browser.open : Capacitor confie au système toute
// navigation hors de l'appli, et iOS ouvre Plans pour une adresse maps.apple.com (la feuille Safari l'afficherait
// comme une page web).
import { useCallback, useEffect, useState } from 'react'
import { Browser } from '@capacitor/browser'
import type { ChantierDuTelephone } from '@/lib/btp/pointage-regles'
import {
  documentsParCategorie,
  LIBELLES_CATEGORIE_OBRA,
  tailleDocumentObra,
  type DocumentObraEcran,
  type FicheObraEquipa,
  type LienDocumentObra,
} from '@/lib/btp/documents-obra'
import { appelApi, fuseauDuTelephone } from '../api'
import { echecApi, ErreurApi, type EchecLisible } from '../erreurs'
import { Marque } from '../Marque'
import { horaireEtape, libelleJour, lienCarte, periodeObra, planningVide } from '../obra'
import { texte, type Langue } from '../textes'

interface Props {
  langue: Langue
  /** L'obra touchée dans l'onglet Obras : son titre et son adresse s'affichent avant la réponse du serveur. */
  chantier: ChantierDuTelephone
  surRetour: () => void
  /** Déconnexion de ce téléphone seulement (Pointage.tsx) : « Entrar de novo » après une session expirée. */
  seDeconnecter: () => void
}

/** Vrai pour une adresse https du stockage Supabase de l'appli : rien d'autre ne s'ouvre. */
function adresseDuStockage(url: unknown): url is string {
  if (typeof url !== 'string') return false
  try {
    const adresse = new URL(url)
    return adresse.protocol === 'https:' && adresse.origin === new URL(__SUPABASE_URL__).origin
  } catch {
    // Adresse illisible : refusée.
    return false
  }
}

export function Obra({ langue, chantier, surRetour, seDeconnecter }: Props) {
  const [fiche, setFiche] = useState<FicheObraEquipa | null>(null)
  const [chargement, setChargement] = useState(true)
  const [rafraichissement, setRafraichissement] = useState(false)
  const [echec, setEchec] = useState<EchecLisible | null>(null)
  // Document dont l'adresse est demandée ou dont la feuille s'ouvre : un seul à la fois.
  const [ouverture, setOuverture] = useState<string | null>(null)

  const charger = useCallback(async () => {
    setRafraichissement(true)
    try {
      const recue = await appelApi<FicheObraEquipa>('/api/btp/equipa/obra', {
        // La langue choisit les jours fériés d'une obra sans code postal (Portugal ou France).
        requete: { obra: chantier.id, fuseau: fuseauDuTelephone(), langue },
      })
      setFiche(recue)
      setEchec(null)
    } catch (cause) {
      setEchec(echecApi(cause, 'obra', langue))
    } finally {
      setChargement(false)
      setRafraichissement(false)
    }
  }, [chantier.id, langue])

  // Ouverte depuis le bas de la liste : la fiche commence en haut.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    void charger()
  }, [charger])

  // Retour au premier plan et retour du réseau : relire, comme l'écran des heures.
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

  const ouvrirDocument = async (choisi: DocumentObraEcran) => {
    if (ouverture !== null) return
    setOuverture(choisi.id)
    setEchec(null)
    try {
      let adresse: string
      try {
        const lien = await appelApi<LienDocumentObra>(`/api/btp/documents-obra/${encodeURIComponent(choisi.id)}`, {
          requete: { fuseau: fuseauDuTelephone() },
        })
        if (!adresseDuStockage(lien.url)) {
          setEchec({ message: texte('documentIllisible', langue), reconnexion: false })
          return
        }
        adresse = lien.url
      } catch (cause) {
        const lisible = echecApi(cause, 'obra', langue)
        // Document retiré ou obra plus affectée : la fiche affichée est périmée, on la relit, puis on dit pourquoi.
        if (cause instanceof ErreurApi && cause.statut === 404) await charger()
        setEchec(lisible)
        return
      }
      try {
        await Browser.open({ url: adresse })
      } catch {
        // Feuille Safari indisponible : le dire, sans rien ouvrir d'autre.
        setEchec({ message: texte('navigateurIndisponible', langue), reconnexion: false })
      }
    } finally {
      setOuverture(null)
    }
  }

  const obra = fiche?.obra
  const adresse = obra?.adresse ?? chantier.adresse
  const periode = obra === undefined ? null : periodeObra(obra, langue)
  const carte = lienCarte(obra ?? chantier)

  return (
    <main className="ecran">
      <button type="button" className="lien lien-retour" onClick={surRetour}>
        {texte('retourObras', langue)}
      </button>
      <header className="entete">
        <Marque />
        <h1>{obra?.titre ?? chantier.titre}</h1>
      </header>

      {echec !== null && (
        <p className="message message-erreur" role="alert">
          {echec.message}
        </p>
      )}

      {(adresse !== '' || periode !== null || carte !== null) && (
        <section className="carte obra-infos">
          {adresse !== '' && <p className="carte-detail">{adresse}</p>}
          {periode !== null && <p className="carte-detail">{periode}</p>}
          {carte !== null && (
            <a className="bouton bouton-principal bouton-carte" href={carte} target="_blank" rel="noopener noreferrer">
              {texte('ouvrirCarte', langue)}
            </a>
          )}
        </section>
      )}

      {chargement && <p className="message message-discret">{texte('chargement', langue)}</p>}

      {fiche !== null && (
        <>
          <section className="bloc">
            <h2 className="bloc-titre">{texte('titrePlanning', langue)}</h2>
            {fiche.planning.length === 0 ? (
              <p className="message message-info">{planningVide(fiche.horizonJours, langue)}</p>
            ) : (
              <ul className="planning">
                {fiche.planning.map(jour => (
                  <li key={jour.jour} className="carte planning-jour">
                    <h3 className="planning-date">{libelleJour(jour.jour, fiche.aujourdhui, langue)}</h3>
                    <ul className="etapes">
                      {jour.taches.map(etape => {
                        const horaire = horaireEtape(etape)
                        return (
                          <li key={etape.id} className="etape">
                            <span className="etape-nom">{etape.nom}</span>
                            {horaire !== '' && <span className="etape-detail">{horaire}</span>}
                            {etape.responsable !== '' && (
                              <span className="etape-detail">
                                {texte('responsable', langue).replace('{nom}', etape.responsable)}
                              </span>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bloc">
            <h2 className="bloc-titre">{texte('titreDocuments', langue)}</h2>
            {fiche.documents.length === 0 ? (
              <p className="message message-info">{texte('aucunDocument', langue)}</p>
            ) : (
              documentsParCategorie(fiche.documents).map(groupe => (
                <div key={groupe.categorie} className="documents">
                  <h3 className="documents-categorie">{LIBELLES_CATEGORIE_OBRA[groupe.categorie][langue]}</h3>
                  {groupe.documents.map(choisi => (
                    <button
                      key={choisi.id}
                      type="button"
                      className="carte document"
                      onClick={() => void ouvrirDocument(choisi)}
                      disabled={ouverture !== null}
                      aria-busy={ouverture === choisi.id}
                    >
                      <span className="carte-titre">{choisi.titre}</span>
                      <span className="carte-detail">
                        {ouverture === choisi.id
                          ? texte('ouvertureDocument', langue)
                          : `${choisi.typeMime === 'application/pdf' ? 'PDF' : texte('image', langue)} · ${tailleDocumentObra(choisi.taille, langue === 'pt')}`}
                      </span>
                    </button>
                  ))}
                </div>
              ))
            )}
          </section>
        </>
      )}

      <footer className="pied">
        {echec?.reconnexion === true ? (
          <button type="button" className="lien" onClick={seDeconnecter}>
            {texte('reconnexion', langue)}
          </button>
        ) : (
          <button type="button" className="lien" onClick={() => void charger()} disabled={rafraichissement}>
            {rafraichissement ? texte('rafraichissement', langue) : texte('rafraichir', langue)}
          </button>
        )}
      </footer>
    </main>
  )
}
