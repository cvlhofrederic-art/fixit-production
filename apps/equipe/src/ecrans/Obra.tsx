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
//
// Un échec se dit là où le salarié regarde : sous le document touché (à sa place s'il vient d'être retiré), au-dessus
// du pied pour « Atualizar », en haut sinon (premier chargement, retour au premier plan ou du réseau, fiche retirée).
// Deux lectures qui se croisent (« Atualizar », retour du réseau…) : la fiche affichée n'est jamais remplacée par celle
// d'une lecture lancée avant elle, et seule la dernière lancée dit l'échec (ou l'efface). L'échec d'un document n'est
// effacé que par une lecture lancée après lui : le document ne s'est pas ouvert pour autant.
// Un refus qui ne passera pas en relisant (obra plus affectée, compte sans accès) retire la fiche gardée ; une coupure
// de réseau, une session expirée, un 429 ou un 5xx la gardent, encore utile hors ligne.
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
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
import { documentRetire, echecApi, ErreurApi, STATUT_SESSION, type EchecLisible } from '../erreurs'
import { Marque } from '../Marque'
import {
  avancementEtape,
  horaireEtape,
  jourDuTelephone,
  libelleJour,
  lienCarte,
  periodeObra,
  planningVide,
  responsableEtape,
} from '../obra'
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

/**
 * Ce qui a causé un échec, pour le dire au bon endroit : la lecture de la fiche (en haut), « Atualizar » (au-dessus du
 * pied) ou l'ouverture d'un document (`documents` : le document touché, puis ceux affichés avant lui, du plus proche
 * au premier).
 */
interface PlaceEchec {
  lieu: 'fiche' | 'pied' | 'documents'
  documents?: string[]
}

/** `nomme` : le message nomme le document touché (document retiré) ; lui seul peut prendre sa place dans la liste. */
type EchecFiche = EchecLisible & PlaceEchec & { nomme?: boolean }

/**
 * Où dire l'échec : 'haut', 'pied', ou `document:{id}` sous le document touché. Ce document disparu de la fiche, le
 * message qui le nomme prend sa place (sous le document affiché juste avant lui) ; un autre, qui ne le nomme pas,
 * semblerait parler du document au-dessus de lui : il se dit en tête de la section ('documents'), comme quand le
 * document touché était le premier. Sans fiche affichée, toujours en haut.
 */
function placeDeLEchec(echec: EchecFiche, fiche: FicheObraEquipa | null): string {
  if (fiche === null || echec.lieu === 'fiche') return 'haut'
  if (echec.lieu === 'pied') return 'pied'
  const candidats = echec.nomme === true ? echec.documents : echec.documents?.slice(0, 1)
  const ici = candidats?.find(id => fiche.documents.some(d => d.id === id))
  return ici === undefined ? 'documents' : `document:${ici}`
}

/** Refus qui ne passera pas en relisant (obra plus affectée, compte sans accès…) : ni une session expirée, ni un 429. */
function refusDefinitif(cause: unknown): boolean {
  if (!(cause instanceof ErreurApi)) return false
  return cause.statut >= 400 && cause.statut < 500 && cause.statut !== STATUT_SESSION && cause.statut !== 429
}

export function Obra({ langue, chantier, surRetour, seDeconnecter }: Props) {
  const [fiche, setFiche] = useState<FicheObraEquipa | null>(null)
  const [chargement, setChargement] = useState(true)
  const [rafraichissement, setRafraichissement] = useState(false)
  const [echec, setEchec] = useState<EchecFiche | null>(null)
  // Document dont l'adresse est demandée ou dont la feuille s'ouvre : un seul à la fois.
  const [ouverture, setOuverture] = useState<string | null>(null)
  // Faux une fois la fiche quittée (« ‹ Obras ») : une adresse arrivée ensuite n'ouvre rien par-dessus la liste.
  const montee = useRef(true)
  // Lectures de la fiche, numérotées : la dernière lancée, celle dont la fiche est affichée, et la dernière lancée
  // quand l'échec d'un document s'est dit (une lecture lancée avant cet échec ne l'efface pas en réussissant).
  const lancee = useRef(0)
  const affichee = useRef(0)
  const lanceeAvantEchec = useRef(0)

  // Lit la fiche. `place` : où dire un échec (au-dessus du pied pour « Atualizar », là où le salarié a touché) ;
  // `siAJour` : le message qui nomme un document retiré entre-temps, à dire même si la fiche relue est à jour. Deux
  // lectures qui se croisent : la fiche reçue (ou retirée par un refus définitif) s'applique si aucune lecture lancée
  // après elle ne l'a déjà fait ; seule la dernière lancée dit l'échec (ou l'efface, sauf celui d'un document dit
  // après son lancement) et termine l'attente.
  const charger = useCallback(async (place: PlaceEchec = { lieu: 'fiche' }, siAJour: EchecLisible | null = null) => {
    const numero = ++lancee.current
    const derniere = () => numero === lancee.current
    const plusRecente = () => {
      if (numero < affichee.current) return false
      affichee.current = numero
      return true
    }
    setRafraichissement(true)
    try {
      const recue = await appelApi<FicheObraEquipa>('/api/btp/equipa/obra', {
        // La langue choisit les jours fériés d'une obra sans code postal (Portugal ou France).
        requete: { obra: chantier.id, fuseau: fuseauDuTelephone(), langue },
      })
      if (plusRecente()) {
        setFiche(recue)
        setChargement(false)
      }
      if (derniere()) {
        if (siAJour !== null) setEchec({ ...siAJour, ...place, nomme: true })
        else if (numero > lanceeAvantEchec.current) setEchec(null)
      }
    } catch (cause) {
      if (refusDefinitif(cause) && plusRecente()) setFiche(null)
      if (derniere()) setEchec({ ...echecApi(cause, 'obra', langue), ...place })
    } finally {
      if (derniere()) {
        setChargement(false)
        setRafraichissement(false)
      }
    }
  }, [chantier.id, langue])

  // Ouverte depuis le bas de la liste : la fiche commence en haut.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    montee.current = true
    return () => {
      montee.current = false
    }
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
    // L'échec se dit sous ce document, là où le salarié vient de toucher. Disparu de la fiche relue, seul le message
    // qui le nomme (document retiré) prend sa place, sous le document affiché avant lui ; un autre se dit en tête des
    // documents.
    const ordre = documentsParCategorie(fiche?.documents ?? []).flatMap(groupe => groupe.documents.map(d => d.id))
    const place: PlaceEchec = { lieu: 'documents', documents: ordre.slice(0, ordre.indexOf(choisi.id) + 1).reverse() }
    const signaler = (lisible: EchecLisible) => {
      lanceeAvantEchec.current = lancee.current
      setEchec({ ...lisible, ...place })
    }
    try {
      let adresse: string
      try {
        const lien = await appelApi<LienDocumentObra>(`/api/btp/documents-obra/${encodeURIComponent(choisi.id)}`, {
          requete: { fuseau: fuseauDuTelephone() },
        })
        if (!adresseDuStockage(lien.url)) {
          signaler({ message: texte('documentIllisible', langue), reconnexion: false })
          return
        }
        adresse = lien.url
      } catch (cause) {
        // Document retiré ou obra plus affectée : la fiche affichée est périmée, on la relit. À jour, elle dit que ce
        // document n'est plus là, en le nommant (le message prend sa place, sous le document d'avant) ; sinon, c'est
        // la cause de l'échec de la relecture qu'on dit (obra plus affectée, réseau…).
        if (cause instanceof ErreurApi && cause.statut === 404) await charger(place, documentRetire(choisi.titre, langue))
        else signaler(echecApi(cause, 'obra', langue))
        return
      }
      // Fiche quittée pendant la demande : rien ne s'ouvre par-dessus la liste des obras.
      if (!montee.current) return
      try {
        await Browser.open({ url: adresse })
      } catch {
        // Feuille Safari indisponible : le dire, sans rien ouvrir d'autre.
        signaler({ message: texte('navigateurIndisponible', langue), reconnexion: false })
      }
    } finally {
      setOuverture(null)
    }
  }

  const obra = fiche?.obra
  const adresse = obra?.adresse ?? chantier.adresse
  const periode = obra === undefined ? null : periodeObra(obra, langue)
  const carte = lienCarte(obra ?? chantier)
  // « Hoje » et « Amanhã » seulement si la fiche est du jour du téléphone : gardée d'un autre jour (relecture
  // impossible hors réseau), elle montre ses dates.
  const reference = fiche !== null && fiche.aujourdhui === jourDuTelephone() ? fiche.aujourdhui : null
  const place = echec === null ? null : placeDeLEchec(echec, fiche)
  const alerte = (ici: string) =>
    echec !== null &&
    place === ici && (
      <p className="message message-erreur" role="alert">
        {echec.message}
      </p>
    )

  return (
    <main className="ecran">
      <button type="button" className="lien lien-retour" onClick={surRetour}>
        {texte('retourObras', langue)}
      </button>
      <header className="entete">
        <Marque />
        <h1>{obra?.titre ?? chantier.titre}</h1>
      </header>

      {alerte('haut')}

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
                    <h3 className="planning-date">{libelleJour(jour.jour, reference, langue)}</h3>
                    <ul className="etapes">
                      {jour.taches.map(etape => {
                        const horaire = horaireEtape(etape)
                        const avance = avancementEtape(etape, langue)
                        return (
                          <li key={etape.id} className="etape">
                            <span className="etape-nom">{etape.nom}</span>
                            {horaire !== '' && <span className="etape-detail">{horaire}</span>}
                            {etape.responsable !== '' && (
                              <span className="etape-detail">{responsableEtape(etape.responsable, langue)}</span>
                            )}
                            {avance !== '' && <span className="etape-detail">{avance}</span>}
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
            {alerte('documents')}
            {fiche.documents.length === 0 ? (
              <p className="message message-info">{texte('aucunDocument', langue)}</p>
            ) : (
              documentsParCategorie(fiche.documents).map(groupe => (
                <div key={groupe.categorie} className="documents">
                  <h3 className="documents-categorie">{LIBELLES_CATEGORIE_OBRA[groupe.categorie][langue]}</h3>
                  {groupe.documents.map(choisi => (
                    <Fragment key={choisi.id}>
                      <button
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
                      {alerte(`document:${choisi.id}`)}
                    </Fragment>
                  ))}
                </div>
              ))
            )}
          </section>
        </>
      )}

      {alerte('pied')}
      <footer className="pied">
        {echec?.reconnexion === true ? (
          <button type="button" className="lien" onClick={seDeconnecter}>
            {texte('reconnexion', langue)}
          </button>
        ) : (
          <button type="button" className="lien" onClick={() => void charger({ lieu: 'pied' })} disabled={rafraichissement}>
            {rafraichissement ? texte('rafraichissement', langue) : texte('rafraichir', langue)}
          </button>
        )}
      </footer>
    </main>
  )
}
