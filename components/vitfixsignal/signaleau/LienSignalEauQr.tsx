'use client'

// ── Vitfix Signal — constat Signal'Eau : lien de l'autre partie ─────────────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 13 (arbitrages 30 et 34). Port des écrans « lien » et « lienShare » de la v2,
// sous le document du récapitulatif :
//   - choix de la personne invitée (partie partieAutre) : le voisin, ou « {cabinet}, qui gère l'immeuble » seulement
//     quand la fuite vient des parties communes (rôle « syndic » de la route) ; avant la création, le résident est
//     prévenu que la réponse ne se reprend que depuis ce téléphone et ce navigateur ;
//   - création (api-liens.ts) : voisin → écran d'envoi (message rédigé, SMS, WhatsApp, e-mail, copie, partage) ; le
//     message porte le jeton du lien : il ne part jamais dans l'adresse d'un site tiers (audit du lot 2, B1 : plus de
//     wa.me ; « WhatsApp » passe par le partage du téléphone, sinon par le schéma de l'appli) ;
//     cabinet → « Invitation envoyée par e-mail à {cabinet}. » ; le lien est gardé avec le constat (stockage.ts) ;
//   - suivi : lecture au plus toutes les 15 secondes (la route en admet 60 par 10 minutes), seulement quand l'écran est
//     affiché et la page visible, jamais en même temps qu'un autre envoi ; échéance affichée ;
//   - « Reprendre la partie {partie} » : lecture (« lire »), puis les réponses de cette partie et sa signature passent
//     dans le constat (onReponse) ; la reprise, qui efface la réponse du serveur, n'est envoyée qu'au téléchargement
//     d'un PDF signé (pdfEnregistres) qui les porte, jamais à sa seule création (audit de sécurité du lot 2, M1), et
//     seulement si la signature du constat est encore exactement celle reçue (M2, repère « signee » de l'outil).
//     Bouton désactivé pendant la création d'un PDF (correction du tour 1).
//     Le repère de la copie (copie) est gardé par l'outil, en mémoire : revenu au récapitulatif après « Modifier »,
//     l'écran dit la copie faite, ne relit plus le suivi et ne repropose pas la réponse (elle écraserait les
//     corrections). Signature retirée par l'outil (réponse vue ou donnée par l'invité changée après la copie), ou non
//     importée (réponse signée sur une version antérieure : tâche 14, tour 2, arbitrages 42 et 44) : plus de reprise.
//     L'empreinte de ce que l'invité voit (empreintePourLien) est posée avec le lien quand sa création réussit ;
//     Le lien est oublié après la reprise, son annulation, son expiration, ou s'il est introuvable ;
//   - chaque bouton qui envoie est désactivé pendant l'envoi ; échecs : phrases fixes (T.erreursEnvoi), jamais le texte
//     du serveur.

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { parEspaces } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import { dateFrSignalEau } from '@/components/vitfixsignal/signaleau/RecapSignalEauQr'
import { dateHeureLienConstatQr } from '@/lib/vitfixsignal/constat-dde/annulation-lien'
import {
  adresseLienConstat, creerLienConstat, echeanceLienConstat, suivreLienConstat, type CodeLienConstatQr, type EtatSuiviLienConstatQr,
} from '@/lib/vitfixsignal/constat-dde/api-liens'
import {
  REFUS_ADRESSE_WEB, TAILLE_MAX_INSTANTANE, creationLienSchema, empreintePourLien, instantanePourLien, reponseSignatureOuPhoto,
  roleLienAutorise, tailleJsonEnBaseQr, type RoleLienConstatQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import type { LienBrouillonConstatDde } from '@/lib/vitfixsignal/constat-dde/stockage'
import {
  cpVilleDejaEcritsSignalEau, etapesSignalEau, partieAutre, partieResident, questionSignalEau, type PartieSignalEau, type ValeursSignalEau,
} from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

/** Intervalle des lectures automatiques du suivi (au moins 10 secondes, arbitrage 34). */
export const INTERVALLE_SUIVI_LIEN_MS = 15_000
/** Après un échec d'une lecture automatique (réseau, limite par adresse IP) : une minute d'attente. */
const ATTENTE_APRES_ECHEC_MS = 60_000

/** Phrases des échecs, une par code (le contrôle de types tient la liste complète). */
export const ERREURS_ENVOI_SIGNALEAU: Readonly<Record<CodeLienConstatQr, string>> = T.erreursEnvoi

/** Date et heure d'un lien (création, échéance), à l'heure du téléphone : la même que sur la page du QR code. */
export const dateHeureLienSignalEau = dateHeureLienConstatQr

const texte = (v: ValeursSignalEau, cle: string): string => {
  const valeur = v[cle]
  return typeof valeur === 'string' ? valeur.trim() : ''
}
/**
 * Adresse du sinistre sur une ligne (v2 addrSinistre) : « numéro et rue, code postal ville », sans répéter le code
 * postal et la ville déjà écrits dans « numéro et rue », pré-rempli avec l'adresse entière de l'immeuble (revue finale
 * de la branche, D1 : même contrôle que le PDF). Sert au message au voisin, à la page de l'invité et au devis.
 */
export function adresseSinistreSignalEau(v: ValeursSignalEau): string {
  const rue = texte(v, 's_adr')
  const cp = texte(v, 's_cp')
  const ville = texte(v, 's_ville')
  if (cpVilleDejaEcritsSignalEau(rue, cp, ville)) return rue
  return [rue, [cp, ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

/** Nom du résident, montré à la personne invitée. */
const nomResident = (v: ValeursSignalEau): string => texte(v, `${partieResident(v).toLowerCase()}_nom`)

type Fin = 'ferme' | 'annule' | 'expire' | 'introuvable' | 'repris'
type Occupation = 'creation' | 'suivi' | 'lecture' | 'reprise' | 'annulation'
type Cible = 'ouvrir' | 'choix' | 'envoi' | 'suivi' | 'fin' | 'question' | 'annuler' | 'confirmation' | 'copiee'
/** Échec affiché : un code de route, ou les réponses qui portent une adresse web (nommées, jamais par leur identifiant). */
type ErreurLien = CodeLienConstatQr | { adresseWeb: string }
/**
 * Réponse de l'invité copiée dans le constat (repère gardé par l'outil) : avec sa signature, signature retirée (réponse
 * vue ou donnée changée ensuite), ou non importée (signée sur une version antérieure du constat) ; null : aucune copie
 * pour ce lien.
 */
export type CopieReponseLienQr = 'signee' | 'retiree' | 'anterieure' | null

/**
 * Note d'une signature reçue par le lien puis retirée, ou non reprise (relecture juridique de la tâche 16, I3) : la
 * cause, puis comment faire signer de nouveau, selon le rôle du lien. `echeance` : la fin du lien encore en cours (sa
 * première réponse reste en ligne jusque-là, sauf annulation) ; null : le lien a été annulé depuis. `nouveauLien` : un
 * lien peut encore être créé (réglage du cabinet et preuve du signalement) ; sinon la note du voisin n'en promet pas
 * (correction du tour 1). Celle du cabinet invité n'en promet jamais : une seule invitation par signalement.
 */
export function noteSignatureARefaire(
  cause: 'signatureRetiree' | 'signatureRetireeParVous' | 'signatureAnterieure', partie: string, role: RoleLienConstatQr,
  cabinetNom: string, echeance: string | null, nouveauLien: boolean,
): string {
  const suites = T.lien.signerDeNouveau
  const voisin = nouveauLien
    ? { enCours: suites.voisin, sansLien: suites.voisinSansLien }
    : { enCours: suites.voisinPapier, sansLien: suites.voisinSansLienPapier }
  const selon = role === 'syndic' ? { enCours: suites.syndic, sansLien: suites.syndicSansLien } : voisin
  const suite = echeance === null ? selon.sansLien : selon.enCours
  const jetons = { cabinet: cabinetNom, echeance: echeance === null ? '' : dateHeureLienSignalEau(echeance) }
  return `${remplir(T.lien[cause], { partie })} ${remplir(suite, jetons)}`
}

export interface PropsLienSignalEauQr {
  valeurs: ValeursSignalEau
  cabinetNom: string
  /** Preuve de signalement encore valable ; null : aucune (pas de création, le suivi d'un lien créé continue). */
  preuve: string | null
  /** Le cabinet a ouvert le lien d'invitation. */
  lienActif: boolean
  /** Lien en cours, gardé avec le constat ; null : aucun. */
  lien: LienBrouillonConstatDde | null
  /** Lien créé, ou oublié (null). */
  onLien: (lien: LienBrouillonConstatDde | null) => void
  /** Réponse de l'invité : les réponses de sa partie seulement, et sa signature. */
  onReponse: (partie: PartieSignalEau, valeurs: ValeursSignalEau, signature: string) => void
  /** Nombre de téléchargements d'un PDF signé depuis l'ouverture de cet écran (un PDF seulement créé ne compte pas). */
  pdfEnregistres: number
  /** Un PDF est en cours de création : « Reprendre » attend. */
  pdfEnCours: boolean
  /** Copie de la réponse de ce lien, gardée par l'outil d'un affichage à l'autre. */
  copie: CopieReponseLienQr
  /** Heure de la dernière lecture du suivi (millisecondes), gardée par l'outil d'un affichage à l'autre. */
  dernierSuivi: RefObject<number>
}

export default function LienSignalEauQr({
  valeurs, cabinetNom, preuve, lienActif, lien, onLien, onReponse, pdfEnregistres, pdfEnCours, copie: copieReponse, dernierSuivi,
}: Readonly<PropsLienSignalEauQr>) {
  const idBase = useId()
  const jetons = { cabinet: cabinetNom }
  const cabinetPossible = roleLienAutorise('syndic', valeurs)
  const nom = nomResident(valeurs)
  const [vue, setVue] = useState<'repos' | 'choix' | 'envoi'>('repos')
  const [role, setRole] = useState<RoleLienConstatQr>('voisin')
  const [occupe, setOccupe] = useState<Occupation | null>(null)
  const occupeRef = useRef<Occupation | null>(null)
  const [erreur, setErreur] = useState<ErreurLien | null>(null)
  const [etat, setEtat] = useState<EtatSuiviLienConstatQr | null>(null)
  const [fin, setFin] = useState<Fin | null>(null)
  const [confirmation, setConfirmation] = useState(false)
  // null : la personne n'a encore rien demandé (la question s'ouvre d'elle-même quand la signature reçue est à refaire).
  const [question, setQuestion] = useState<boolean | null>(null)
  const [fermetureEchouee, setFermetureEchouee] = useState(false)
  const [copie, setCopie] = useState<'repos' | 'ok' | 'copie_echec' | 'partage_echec'>('repos')
  const [tours, setTours] = useState(0)
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden')
  // Nombre de téléchargements au dernier affichage : un nombre plus grand = un PDF signé vient d'être téléchargé.
  const dernierPdf = useRef(pdfEnregistres)
  const aFocaliser = useRef<Cible | null>(null)
  // Carte encore à l'écran ? Une lecture qui revient après son départ ne copie rien (tâche 16).
  const affichee = useRef(true)
  useEffect(() => {
    affichee.current = true
    return () => { affichee.current = false }
  }, [])
  /** Identifiant d'un élément qui peut recevoir le focus. */
  const cible = (nom: Cible) => `${idBase}-${nom}`

  // Focus demandé par une action (nouvel écran, question, message de fin), dès l'affichage (avant tout autre effet) ;
  // la demande reste tant que son élément n'est pas affiché.
  useLayoutEffect(() => {
    const nom = aFocaliser.current
    if (nom === null) return
    const element = document.getElementById(cible(nom))
    if (!element) return
    aFocaliser.current = null
    element.focus()
  })

  useEffect(() => {
    const changer = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', changer)
    return () => document.removeEventListener('visibilitychange', changer)
  }, [])

  /** Un envoi à la fois ; null si un autre est en cours. */
  async function executer<R>(nature: Occupation, action: () => Promise<R>): Promise<R | null> {
    if (occupeRef.current !== null) return null
    occupeRef.current = nature
    setOccupe(nature)
    if (nature !== 'suivi') setErreur(null)
    try {
      return await action()
    } finally {
      occupeRef.current = null
      setOccupe(null)
    }
  }

  const terminer = (f: Fin) => {
    setFin(f)
    setEtat(null)
    setVue('repos')
    setQuestion(null)
    setConfirmation(false)
    setFermetureEchouee(false)
    aFocaliser.current = 'fin'
    onLien(null)
  }
  const appliquer = (e: EtatSuiviLienConstatQr) => {
    if (e === 'en_attente' || e === 'repondu') setEtat(e)
    else terminer(e)
  }

  // Suivi automatique tant que la réponse est attendue, écran affiché et page visible ; au plus un tous les 15 s.
  // Réponse déjà copiée : plus de lecture (elle reproposerait la réponse reçue).
  const attente = lien !== null && copieReponse === null && (etat === null || etat === 'en_attente')
  useEffect(() => {
    if (!lien || !attente || !visible) return
    const delai = Math.max(0, dernierSuivi.current + INTERVALLE_SUIVI_LIEN_MS - Date.now())
    const minuterie = setTimeout(() => {
      dernierSuivi.current = Date.now()
      void executer('suivi', () => suivreLienConstat(lien.id, lien.suivi, 'lire')).then((r) => {
        if (r?.ok) appliquer(r.etat)
        else if (r) dernierSuivi.current = Date.now() + ATTENTE_APRES_ECHEC_MS - INTERVALLE_SUIVI_LIEN_MS
        setTours((n) => n + 1)
      })
    }, delai)
    return () => clearTimeout(minuterie)
    // executer et appliquer changent à chaque affichage ; la minuterie ne dépend que de ces quatre valeurs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lien, attente, visible, tours])

  const fermer = async (l: LienBrouillonConstatDde) => {
    // Second appui sur « Télécharger » pendant la reprise : elle est déjà partie, rien à renvoyer ni à annoncer.
    if (occupeRef.current === 'reprise') return
    const r = await executer('reprise', () => suivreLienConstat(l.id, l.suivi, 'reprise'))
    if (!r?.ok || r.etat === 'repondu' || r.etat === 'en_attente') {
      setFermetureEchouee(true)
      return
    }
    terminer(r.etat === 'repris' ? 'ferme' : r.etat)
  }

  // PDF signé téléchargé après la copie de la réponse, signature de l'invité intacte : la reprise peut partir (le PDF
  // enregistré porte ses réponses et sa signature ; un document créé avant la copie est retiré par l'écran du document).
  useEffect(() => {
    const nouveau = pdfEnregistres > dernierPdf.current
    dernierPdf.current = pdfEnregistres
    if (nouveau && copieReponse === 'signee' && lien) void fermer(lien)
    // Seul un nouveau téléchargement déclenche la reprise ; fermer change à chaque affichage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfEnregistres])

  const creer = async () => {
    if (!preuve) return
    const partie = partieAutre(valeurs)
    const controle = creationLienSchema.safeParse({ preuve, role, partie, createurNom: nom, instantane: instantanePourLien(valeurs, partie) })
    if (!controle.success) {
      const refus = controle.error.issues
      // Adresse web dans ce que l'invité verrait (audit du lot 2, B5) : la route la refuserait ; la phrase nomme les
      // réponses à corriger. Le nom montré à l'invité est la réponse « Nom et prénom » de la partie du résident.
      const web = refus.filter((i) => i.message === REFUS_ADRESSE_WEB)
        .map((i) => (i.path[0] === 'instantane' ? String(i.path[1]) : `${partieResident(valeurs).toLowerCase()}_nom`))
      if (web.length > 0) {
        const etapes = etapesSignalEau(valeurs)
        const questions = Array.from(new Set(web), (cle) => questionSignalEau(etapes, cle)).map((q) => (q === null ? T.fin.coupeSansTitre : `« ${q} »`))
        setErreur({ adresseWeb: questions.join(', ') })
        return
      }
      setErreur(refus.some((i) => i.message === 'ni signature ni photo') ? 'image_refusee' : 'invalide')
      return
    }
    if (tailleJsonEnBaseQr(controle.data.instantane) > TAILLE_MAX_INSTANTANE) {
      setErreur('trop_lourd')
      return
    }
    const maintenant = Date.now()
    const r = await executer('creation', () => creerLienConstat(controle.data))
    if (!r) return
    if (!r.ok) {
      setErreur(r.code)
      return
    }
    dernierSuivi.current = Date.now()
    setFin(null)
    setEtat('en_attente')
    setVue(role === 'voisin' ? 'envoi' : 'repos')
    setConfirmation(role === 'syndic')
    setCopie('repos')
    aFocaliser.current = role === 'voisin' ? 'envoi' : 'confirmation'
    // Empreinte de ce que l'invité verra, calculée ici sur les réponses gardées sur ce téléphone, avant le nettoyage du
    // schéma d'envoi (jamais sur ce qui est parti, ni relue du serveur) : c'est à ces mêmes réponses qu'elle sera comparée.
    onLien({
      id: r.id, suivi: r.suivi, role, partie, jeton: r.jeton, creeLe: new Date(maintenant).toISOString(), expireLe: r.expireLe ?? echeanceLienConstat(maintenant),
      empreinte: empreintePourLien(valeurs, partie),
    })
  }

  const reprendre = async (l: LienBrouillonConstatDde) => {
    const r = await executer('lecture', () => suivreLienConstat(l.id, l.suivi, 'lire'))
    // Écran quitté pendant la lecture : la personne a pu saisir entre-temps, et la copie écraserait sa saisie avec les
    // réponses lues au moment de l'appui. Rien n'est copié ; la réponse, restée en ligne, se reprend au retour.
    if (!r || !affichee.current) return
    if (!r.ok) {
      setErreur(r.code)
      return
    }
    if (r.etat !== 'repondu' || r.reponse === null) {
      appliquer(r.etat)
      return
    }
    // Les réponses de la partie invitée seulement (la route n'en garde pas d'autres), jamais une image.
    const prefixe = `${l.partie.toLowerCase()}_`
    const sienne = Object.fromEntries(Object.entries(r.reponse.valeurs).filter(([cle, v]) => cle.startsWith(prefixe) && !reponseSignatureOuPhoto(cle, v)))
    onReponse(l.partie, sienne, r.reponse.signature)
    // Le bouton disparaît avec la copie : le focus va à la phrase qui la confirme.
    aFocaliser.current = 'copiee'
  }

  const annuler = async (l: LienBrouillonConstatDde) => {
    const r = await executer('annulation', () => suivreLienConstat(l.id, l.suivi, 'annuler'))
    if (!r) return
    if (!r.ok || r.etat === 'en_attente' || r.etat === 'repondu') {
      setErreur(r.ok ? 'serveur' : r.code)
      return
    }
    terminer(r.etat)
  }

  const bouton = (variante: string) => parEspaces(styles.btn, variante)
  const alerte = erreur && (
    <p role="alert" className={parEspaces(styles.box, styles.red)}>
      {typeof erreur === 'string' ? remplir(ERREURS_ENVOI_SIGNALEAU[erreur], jetons) : remplir(T.lien.adresseWebRefusee, { questions: erreur.adresseWeb })}
    </p>
  )
  const enCours = occupe !== null && occupe !== 'suivi' && (
    <p role="status" className={parEspaces(styles.small, styles.muted)}>
      {occupe === 'annulation' ? T.lien.annulation : occupe === 'lecture' ? T.lien.lecture : T.lien.creation}
    </p>
  )
  const messageFin = fin && (
    <p id={cible('fin')} tabIndex={-1} role="status" className={parEspaces(styles.box, fin === 'ferme' ? styles.ok : undefined)}>
      {fin === 'ferme' ? remplir(T.lien.ferme, { partie: partieAutre(valeurs) }) : T.lien[fin]}
    </p>
  )

  // ── Aucun lien en cours : proposition, puis choix ──
  if (!lien) {
    if (!preuve || !lienActif) return messageFin || null
    const partie = partieAutre(valeurs)
    if (vue !== 'choix') {
      return (
        <>
          {messageFin}
          <button
            id={cible('ouvrir')} type="button" className={bouton(styles.ghost)}
            onClick={() => { setRole(cabinetPossible ? 'syndic' : 'voisin'); setErreur(null); setVue('choix'); aFocaliser.current = 'choix' }}
          >
            {T.lien.ouvrir}
          </button>
        </>
      )
    }
    const idNom = `${idBase}-nom`
    const option = (valeur: RoleLienConstatQr, libelle: string) => (
      <label className={styles.chip}>
        <input type="radio" name={`${idBase}-role`} value={valeur} checked={role === valeur} onChange={() => setRole(valeur)} />
        <span>{libelle}</span>
      </label>
    )
    return (
      <div className={parEspaces(styles.card, styles.acc)}>
        <h3 id={cible('choix')} tabIndex={-1}>{T.lien.ouvrir}</h3>
        <fieldset className={styles.field}>
          <legend className={styles.lbl}>{remplir(T.lien.question, { partie })}</legend>
          <div className={parEspaces(styles.chips, styles.col)}>
            {cabinetPossible && option('syndic', remplir(T.lien.cabinet, jetons))}
            {option('voisin', T.lien.voisin)}
          </div>
        </fieldset>
        <p className={styles.box}>{T.lien.unique}</p>
        <p className={styles.small}>{remplir(T.lien.partage[role], jetons)}</p>
        <p className={parEspaces(styles.box, styles.warn)}>{T.lien.appareil}</p>
        {nom === '' && <p id={idNom} className={parEspaces(styles.box, styles.warn)}>{T.lien.nomRequis}</p>}
        <div className={styles.stack}>
          <button
            type="button" className={bouton(styles.primary)} disabled={nom === '' || occupe !== null}
            aria-describedby={nom === '' ? idNom : undefined} onClick={() => { void creer() }}
          >
            {role === 'syndic' ? remplir(T.lien.inviter, jetons) : T.lien.creer}
          </button>
          <button
            type="button" className={bouton(styles.ghost)} disabled={occupe !== null}
            onClick={() => { setVue('repos'); setErreur(null); aFocaliser.current = 'ouvrir' }}
          >
            {T.lien.retour}
          </button>
        </div>
        {enCours}
        {alerte}
      </div>
    )
  }

  // ── Écran d'envoi (voisin) ──
  if (vue === 'envoi' && lien.jeton) {
    const url = adresseLienConstat(lien.jeton)
    if (!url) return <p role="alert" className={parEspaces(styles.box, styles.red)}>{T.lien.adresseIndisponible}</p>
    const date = typeof valeurs.s_date === 'string' && valeurs.s_date ? remplir(T.lien.messageDate, { date: dateFrSignalEau(valeurs.s_date) }) : ''
    const adresse = adresseSinistreSignalEau(valeurs)
    const message = remplir(T.lien.message, {
      nom, date, adresse: adresse ? remplir(T.lien.messageAdresse, { adresse }) : '', echeance: dateHeureLienSignalEau(lien.expireLe), url,
    })
    const corps = encodeURIComponent(message)
    const idMessage = `${idBase}-message`
    const copier = () => {
      // Presse-papiers absent (page sans HTTPS, navigateur ancien) ou refusé : la phrase propose de copier soi-même.
      if (!navigator.clipboard) {
        setCopie('copie_echec')
        return
      }
      void navigator.clipboard.writeText(message).then(() => setCopie('ok'), () => setCopie('copie_echec'))
    }
    const partageNatif = typeof navigator.share === 'function'
    const partager = () => {
      void navigator.share({ text: message }).catch((e: unknown) => {
        // Partage abandonné par la personne : rien à dire ; autre échec : la phrase propose les autres moyens.
        if (!(e instanceof DOMException && e.name === 'AbortError')) setCopie('partage_echec')
      })
    }
    return (
      <div className={parEspaces(styles.card, styles.acc)}>
        <h3 id={cible('envoi')} tabIndex={-1}>{T.lien.envoiTitre}</h3>
        <p className={styles.sub}>{T.lien.envoiSous}</p>
        <div className={styles.field}>
          <label htmlFor={idMessage}>{T.lien.messageLibelle}</label>
          <textarea id={idMessage} readOnly value={message} />
        </div>
        <div className={styles.stack}>
          <a className={bouton(styles.primary)} href={`sms:?&body=${corps}`}>{T.lien.sms}</a>
          {partageNatif
            ? <button type="button" className={bouton(styles.ghost)} onClick={partager}>{T.lien.whatsapp}</button>
            : <a className={bouton(styles.ghost)} href={`whatsapp://send?text=${corps}`}>{T.lien.whatsapp}</a>}
          <a className={bouton(styles.ghost)} href={`mailto:?subject=${encodeURIComponent(T.lien.sujet)}&body=${corps}`}>{T.lien.email}</a>
          <button type="button" className={bouton(styles.ghost)} onClick={copier}>{T.lien.copier}</button>
          {partageNatif && <button type="button" className={bouton(styles.ghost)} onClick={partager}>{T.lien.partager}</button>}
          <p role="status" className={styles.small}>
            {copie === 'ok' && T.lien.copie}
            {copie === 'copie_echec' && T.lien.copieImpossible}
            {copie === 'partage_echec' && T.lien.partageImpossible}
          </p>
          <button type="button" className={bouton(styles.primary)} onClick={() => { setVue('repos'); aFocaliser.current = 'suivi' }}>{T.lien.termine}</button>
        </div>
      </div>
    )
  }

  // ── Suivi du lien ──
  const echeance = dateHeureLienSignalEau(lien.expireLe)
  const occupeEnvoi = occupe !== null && occupe !== 'suivi'
  const idQuestion = `${idBase}-annuler-question`
  // Signature reçue retirée ou non reprise (décision 56) : ce lien ne sert plus qu'à garder en ligne une réponse à
  // refaire ; la carte propose d'elle-même de l'annuler, sans prendre le focus ni rien annuler d'office.
  const signatureARefaire = copieReponse === 'retiree' || copieReponse === 'anterieure'
  const questionOuverte = question ?? signatureARefaire
  return (
    <div className={parEspaces(styles.card, styles.acc)}>
      <h3 id={cible('suivi')} tabIndex={-1}>{remplir(T.lien.suiviTitre, { partie: lien.partie })}</h3>
      {confirmation && (
        <p id={cible('confirmation')} tabIndex={-1} role="status" className={parEspaces(styles.box, styles.ok)}>
          {remplir(T.lien.invitationEnvoyee, jetons)}
        </p>
      )}
      <p className={parEspaces(styles.small, styles.muted)}>{remplir(T.lien.dates, { cree: dateHeureLienSignalEau(lien.creeLe), echeance })}</p>
      {copieReponse === 'signee' && (
        <p id={cible('copiee')} tabIndex={-1} role="status" className={parEspaces(styles.box, styles.ok)}>
          {remplir(T.lien.copiee, { partie: lien.partie })}
        </p>
      )}
      {copieReponse === 'anterieure' && (
        <p id={cible('copiee')} tabIndex={-1} role="status" className={parEspaces(styles.box, styles.warn)}>
          {noteSignatureARefaire('signatureAnterieure', lien.partie, lien.role, cabinetNom, lien.expireLe, lienActif && preuve !== null)}
        </p>
      )}
      {copieReponse === null && etat === 'repondu' && (
        <>
          <p role="status" className={parEspaces(styles.box, styles.ok)}>{remplir(T.lien.repondu, { partie: lien.partie })}</p>
          <p className={parEspaces(styles.box, styles.warn)}>{remplir(T.lien.avantEcheance, { echeance })}</p>
          <button type="button" className={bouton(styles.primary)} disabled={occupe !== null || pdfEnCours} onClick={() => { void reprendre(lien) }}>
            {remplir(T.lien.reprendre, { partie: lien.partie })}
          </button>
        </>
      )}
      {copieReponse === null && etat === 'en_attente' && <p className={styles.box}>{T.lien.enAttente}</p>}
      {fermetureEchouee && (
        <div role="alert" className={parEspaces(styles.box, styles.red)}>
          <p>{remplir(T.lien.fermetureEchouee, { echeance })}</p>
          <button type="button" className={bouton(styles.ghost)} disabled={occupe !== null} onClick={() => { void fermer(lien) }}>{T.lien.fermer}</button>
        </div>
      )}
      <div className={styles.stack}>
        {lien.role === 'voisin' && lien.jeton && etat !== 'repondu' && copieReponse === null && (
          <button type="button" className={bouton(styles.ghost)} onClick={() => { setCopie('repos'); setVue('envoi'); aFocaliser.current = 'envoi' }}>
            {T.lien.renvoyer}
          </button>
        )}
        {questionOuverte ? (
          <div id={cible('question')} tabIndex={-1} role="group" aria-labelledby={idQuestion} className={parEspaces(styles.box, styles.warn)}>
            <p id={idQuestion}>{signatureARefaire ? remplir(T.lien.annulerQuestionSignature, { partie: lien.partie }) : T.lien.annulerQuestion}</p>
            <div className={styles.row2}>
              <button type="button" className={bouton(styles.danger)} disabled={occupe !== null} onClick={() => { void annuler(lien) }}>
                {T.lien.annulerConfirmer}
              </button>
              <button
                type="button" className={bouton(styles.ghost)} disabled={occupeEnvoi}
                onClick={() => { setQuestion(false); aFocaliser.current = 'annuler' }}
              >
                {T.lien.annulerGarder}
              </button>
            </div>
          </div>
        ) : (
          <button
            id={cible('annuler')} type="button" className={parEspaces(styles.link, styles.del)}
            onClick={() => { setQuestion(true); aFocaliser.current = 'question' }}
          >
            {T.lien.annuler}
          </button>
        )}
      </div>
      {enCours}
      {alerte}
    </div>
  )
}
