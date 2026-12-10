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
//   - lien de l'autre partie et devis (tâche 13) : créés seulement avec une preuve de signalement encore valable ; sans
//     elle, la phrase sansPreuve les remplace, quand l'un des deux serait proposé. Un lien déjà créé reste suivi. Le
//     devis n'est proposé que si le service l'a allumé (devisActif : interrupteur lu par la page serveur, éteint par
//     défaut ; revue finale, I2) ; éteint, la phrase est sansPreuveSansDevis, qui ne cite que le lien. Le
//     nombre de téléchargements d'un PDF signé est passé au lien : la reprise de la réponse de l'invité (qui l'efface
//     du serveur) ne part qu'à l'appui sur « Télécharger », jamais à la seule création du document, qui ne survit pas à
//     cet écran (audit de sécurité du lot 2, M1) ; une réponse reprise rend le document affiché périmé (il est retiré).
//     Correction du tour 1 : la copie change la génération du document, une création lancée avant elle (qui ne porte
//     pas la partie copiée) est ignorée ; « Reprendre » est désactivé pendant une création.

import { useEffect, useRef, useState, type RefObject } from 'react'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { parEspaces } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import DevisSignalEauQr from '@/components/vitfixsignal/signaleau/DevisSignalEauQr'
import LienSignalEauQr, { type PropsLienSignalEauQr } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import { remplir } from '@/lib/coproprietaire/textes'
import { preuveConstatEncoreValide } from '@/lib/vitfixsignal/constat-dde/liens'
import { NOM_FICHIER_CONSTAT_DDE, type SignaturesConstatDde } from '@/lib/vitfixsignal/constat-dde/pdf'
import { partieResident, questionSignalEau, type EtapeSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { remplirSignalEau } from '@/lib/vitfixsignal/signaleau/pdf'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

type EtatDocument =
  | { etat: 'attente' }
  | { etat: 'creation' }
  | { etat: 'pret'; url: string; coupes: readonly string[]; signe: boolean }
  | { etat: 'erreur'; cause: 'modele' | 'creation'; signe: boolean }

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
  /** La demande de devis est allumée pour le service ; éteinte, la carte de devis n'est jamais proposée. */
  devisActif: boolean
  /** Lien d'invitation en cours (gardé avec le constat), son enregistrement et la reprise de sa réponse. */
  lien: PropsLienSignalEauQr['lien']
  onLien: PropsLienSignalEauQr['onLien']
  onReponse: PropsLienSignalEauQr['onReponse']
  dernierSuivi: PropsLienSignalEauQr['dernierSuivi']
  /** Copie de la réponse du lien en cours, gardée par l'outil. */
  copie: PropsLienSignalEauQr['copie']
}

export default function FinSignalEauQr({
  etapes, valeurs, signatures, cabinetNom, preuve, lienActif, devisActif, lien, onLien, onReponse, dernierSuivi, copie,
}: Readonly<PropsFinSignalEauQr>) {
  const [doc, setDoc] = useState<EtatDocument>({ etat: 'attente' })
  // Téléchargements d'un PDF signé depuis cet écran : la reprise de la réponse de l'invité attend le premier qui suit
  // sa copie. Un document créé mais jamais téléchargé ne compte pas : il disparaît avec l'écran.
  const [pdfEnregistres, setPdfEnregistres] = useState(0)
  const url = useRef<string | null>(null)
  // Génération du document : changée par la copie d'une réponse ; une création lancée avant est ignorée à son retour.
  const generation = useRef(0)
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
    const depart = generation.current
    // Écran quitté, ou réponse copiée pendant la création : ce document ne porte pas les réponses actuelles.
    const perime = () => demonte.current || depart !== generation.current
    try {
      const { octets, coupes } = await remplirSignalEau(valeurs, signe ? signatures : {})
      if (perime()) return
      url.current = URL.createObjectURL(new Blob([octets as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }))
      setDoc({ etat: 'pret', url: url.current, coupes, signe })
    } catch (e) {
      // Texte fixe à l'écran ; l'erreur (un code, jamais une valeur saisie) n'est ni affichée ni journalisée.
      if (perime()) return
      setDoc({ etat: 'erreur', cause: e instanceof Error && e.message === 'modele_indisponible' ? 'modele' : 'creation', signe })
    }
  }

  const enCreation = doc.etat === 'creation'
  const coupes = doc.etat === 'pret'
    ? doc.coupes.map((cle) => questionSignalEau(etapes, cle)).map((q) => (q === null ? T.fin.coupeSansTitre : `« ${q} »`)).join(', ')
    : ''
  // Lien (si le cabinet l'a ouvert) ou devis (service allumé, dommages déclarés par le résident) : tâche 13.
  const devisPropose = devisActif && valeurs[`${partieResident(valeurs).toLowerCase()}_dom`] === 'oui'
  const preuveValable = preuveConstatEncoreValide(preuve)
  const offre = (lienActif && lien === null) || devisPropose
  // Réponse de l'invité reprise : le document affiché ne la porte pas, il est retiré.
  const reprendre: PropsLienSignalEauQr['onReponse'] = (partie, reponses, signature) => {
    generation.current += 1
    liberer(url)
    setDoc({ etat: 'attente' })
    onReponse(partie, reponses, signature)
  }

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
              <a
                className={parEspaces(styles.btn, styles.primary)} href={doc.url} download={NOM_FICHIER_CONSTAT_DDE}
                onClick={doc.signe ? () => setPdfEnregistres((n) => n + 1) : undefined}
              >
                {T.document.telecharger}
              </a>
              <p>{remplir(T.document.transmettre, { cabinet: cabinetNom })}</p>
              <p><b>{T.document.apresTransmission}</b></p>
            </>
          )}
        </div>
      </div>
      <div className={styles.stack}>
        {/* Toujours rendue : lien éteint par le cabinet et lien en cours terminé, elle annonce encore sa fin (tâche 16). */}
        <LienSignalEauQr
          valeurs={valeurs} cabinetNom={cabinetNom} preuve={preuveValable ? preuve : null} lienActif={lienActif} lien={lien}
          onLien={onLien} onReponse={reprendre} pdfEnregistres={pdfEnregistres} pdfEnCours={enCreation} copie={copie} dernierSuivi={dernierSuivi}
        />
        {devisPropose && preuveValable && preuve !== null && <DevisSignalEauQr valeurs={valeurs} cabinetNom={cabinetNom} preuve={preuve} />}
      </div>
      {offre && !preuveValable && <p className={styles.box}>{devisActif ? T.sansPreuve : T.sansPreuveSansDevis}</p>}
    </>
  )
}
