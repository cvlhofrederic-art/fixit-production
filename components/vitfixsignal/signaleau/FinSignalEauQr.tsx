'use client'

// ── Vitfix Signal — constat Signal'Eau : fin du récapitulatif, le document ────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. Remplace l'écran final de la v2 (envoi par mail, déclaration, rappel
// d'agenda, devis d'un partenaire : écartés par la relecture juridique du 07/12/2026) :
//   - « Créer le PDF » : le modèle d'origine rempli avec les réponses et les signatures tracées, dans le navigateur
//     (remplirSignalEau, modèle déjà préchargé : aucune requête) ; « Imprimer pour signer à la main » : le même
//     document SANS aucune signature, à égalité (décision c-04) ;
//   - réponses trop longues pour leur case : nommées par « titre de l'étape : question », jamais par leur identifiant ;
//   - erreurs : texte fixe à l'écran ; l'erreur d'origine (un code) n'est ni affichée ni journalisée ;
//   - le document ne survit pas à cet écran (adresse locale libérée quand il est quitté ou refait) ;
//   - lien de l'autre partie et devis (tâche 13) : seulement avec une preuve de signalement encore valable ; sans elle,
//     la phrase sansPreuve les remplace, quand l'un des deux serait proposé.

import { useEffect, useRef, useState, type RefObject } from 'react'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { parEspaces } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import { remplir } from '@/lib/coproprietaire/textes'
import { preuveConstatEncoreValide } from '@/lib/vitfixsignal/constat-dde/liens'
import { NOM_FICHIER_CONSTAT_DDE, type SignaturesConstatDde } from '@/lib/vitfixsignal/constat-dde/pdf'
import { partieResident, type EtapeSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { remplirSignalEau } from '@/lib/vitfixsignal/signaleau/pdf'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

type EtatDocument =
  | { etat: 'attente' }
  | { etat: 'creation' }
  | { etat: 'pret'; url: string; coupes: readonly string[]; signe: boolean }
  | { etat: 'erreur'; cause: 'modele' | 'creation'; signe: boolean }

/** « titre de l'étape : question » de la réponse `cle` ; null si la question n'est plus à l'écran. */
function questionDe(etapes: readonly EtapeSignalEau[], cle: string): string | null {
  for (const etape of etapes) {
    const champ = etape.champs.find((c) => c.id === cle)
    if (champ) return `${etape.titre} : ${champ.libelle}`
  }
  return null
}

function liberer(url: RefObject<string | null>): void {
  if (url.current) URL.revokeObjectURL(url.current)
  url.current = null
}

export interface PropsFinSignalEauQr {
  etapes: readonly EtapeSignalEau[]
  valeurs: ValeursSignalEau
  signatures: Readonly<SignaturesConstatDde>
  cabinetNom: string
  /** Preuve de signalement (dépôt sur cette page), encore valable ou non. */
  preuve: string | null
  /** Le cabinet a ouvert le lien d'invitation de l'autre partie. */
  lienActif: boolean
}

export default function FinSignalEauQr({ etapes, valeurs, signatures, cabinetNom, preuve, lienActif }: Readonly<PropsFinSignalEauQr>) {
  const [doc, setDoc] = useState<EtatDocument>({ etat: 'attente' })
  const url = useRef<string | null>(null)
  // Écran quitté : une création encore en cours ne fait plus d'adresse locale (elle ne serait jamais libérée).
  const demonte = useRef(false)
  // Le document créé ne survit pas à l'écran qui l'a créé.
  useEffect(() => {
    demonte.current = false
    return () => {
      demonte.current = true
      liberer(url)
    }
  }, [])

  const creer = async (signe: boolean) => {
    liberer(url)
    setDoc({ etat: 'creation' })
    try {
      const { octets, coupes } = await remplirSignalEau(valeurs, signe ? signatures : {})
      if (demonte.current) return
      url.current = URL.createObjectURL(new Blob([octets as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }))
      setDoc({ etat: 'pret', url: url.current, coupes, signe })
    } catch (e) {
      // Texte fixe à l'écran ; l'erreur (un code, jamais une valeur saisie) n'est ni affichée ni journalisée.
      if (demonte.current) return
      setDoc({ etat: 'erreur', cause: e instanceof Error && e.message === 'modele_indisponible' ? 'modele' : 'creation', signe })
    }
  }

  const enCreation = doc.etat === 'creation'
  const coupes = doc.etat === 'pret'
    ? doc.coupes.map((cle) => questionDe(etapes, cle)).map((q) => (q === null ? T.fin.coupeSansTitre : `« ${q} »`)).join(', ')
    : ''
  // Lien (si le cabinet l'a ouvert) ou devis (dommages déclarés par le résident) : tâche 13.
  const offre = lienActif || valeurs[`${partieResident(valeurs).toLowerCase()}_dom`] === 'oui'
  const preuveValable = preuveConstatEncoreValide(preuve)

  return (
    <>
      <h3>{T.document.titre}</h3>
      <div className={styles.card}>
        <p>{T.document.intro}</p>
        <div className={styles.stack}>
          <button type="button" className={parEspaces(styles.btn, styles.primary)} disabled={enCreation} onClick={() => { void creer(true) }}>
            {T.fin.creer}
          </button>
          <button type="button" className={parEspaces(styles.btn, styles.ghost)} disabled={enCreation} onClick={() => { void creer(false) }}>
            {T.fin.imprimer}
          </button>
        </div>
        <div className={styles.stack} aria-live="polite">
          {enCreation && <p role="status" className={styles.muted}>{T.document.enCours}</p>}
          {doc.etat === 'erreur' && (
            <div role="alert" className={parEspaces(styles.box, styles.red)}>
              <p>{doc.cause === 'modele' ? T.erreurs.modele : T.erreurs.creation}</p>
              <button type="button" className={parEspaces(styles.btn, styles.ghost, styles.petit)} onClick={() => { void creer(doc.signe) }}>
                {T.erreurs.reessayer}
              </button>
            </div>
          )}
          {doc.etat === 'pret' && (
            <>
              <p role="status" className={parEspaces(styles.box, styles.ok)}>{doc.signe ? T.fin.pret : T.fin.pretSansSignature}</p>
              {coupes !== '' && <p role="alert" className={parEspaces(styles.box, styles.warn)}>{remplir(T.document.coupes, { liste: coupes })}</p>}
              <a className={parEspaces(styles.btn, styles.primary)} href={doc.url} download={NOM_FICHIER_CONSTAT_DDE}>{T.document.telecharger}</a>
              <p>{remplir(T.document.transmettre, { cabinet: cabinetNom })}</p>
              <p><b>{T.document.apresTransmission}</b></p>
            </>
          )}
        </div>
      </div>
      {offre && !preuveValable && <p className={styles.box}>{T.sansPreuve}</p>}
    </>
  )
}
