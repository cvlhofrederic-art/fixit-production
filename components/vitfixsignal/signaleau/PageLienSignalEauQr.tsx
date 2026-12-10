'use client'

// ── Vitfix Signal — constat Signal'Eau : page de la personne invitée par un lien ──────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 14 (v2 écrans « recv »). vitfix.io/<identifiant>/constat/#<jeton> : le voisin, ou
// le cabinet qui gère l'immeuble quand l'eau vient des parties communes, remplit et signe SA partie du constat (A ou B,
// celle du lien), sans compte ni installation. Conditions (audit de sécurité du lot 1, I-3) :
//   - le jeton est APRÈS le « # » : lu une fois dans le fragment, effacé de l'adresse avant tout appel, puis envoyé dans
//     le corps des deux routes (lireLienConstat, envoyerReponseLienConstat), jamais dans une adresse ; oublié après l'envoi.
//     L'identifiant du chemin l'accompagne : le serveur ne sert le lien qu'à la page de son cabinet (correction du tour 1) ;
//   - aucune donnée au rendu du serveur (le fragment ne lui parvient jamais) : « Ouverture du constat… » jusqu'à la
//     lecture, dans le navigateur ;
//   - rien n'est gardé sur l'appareil (ni réponse, ni jeton, ni signature) : tout reste dans la page ouverte ;
//   - le nom du résident est celui qu'il a indiqué, jamais vérifié, et ses réponses ses déclarations : présentés comme
//     tels (« Une personne qui indique s’appeler {nom} déclare… », « d’après {nom} »), jamais comme des faits ;
//   - avant de signer (correction du tour 1, arbitrage 41) : bloc ouvert « Ce que {nom} a indiqué », tout l'instantané
//     étape par étape (etapesDeclareesSignalEau, regard neutre : ni « chez moi » ni « Vous êtes »), sans la partie
//     invitée, les signatures (« Fait à », « Le ») ni le récapitulatif ; réponses rendues par RecapSignalEauQr en lecture
//     seule (libellés de question et d'option, jamais un identifiant, aucune réponse d'une question masquée). Ses réponses
//     sont la projection du lien (projectionPourLien, tour 2, arbitrage 43) : même périmètre que l'empreinte posée à la
//     création du lien et que le retrait de la signature importée chez le résident. Sous le bloc, l'aide à la signature
//     dit comment signer à la main (selon le rôle du lien) ;
//   - questions : celles de la partie invitée seulement (etapesPartieInvitee), puis sa signature ; cabinet invité (rôle
//     « syndic ») : qualité « Syndic ou gérant » cochée d'office, modifiable ; envoi : les réponses des questions affichées
//     de cette partie, et la signature (obligatoire) ; taille mesurée comme le serveur avant l'envoi (trop lourde : même
//     phrase, sans requête) ;
//   - échecs : écrans du lien pour expiré, annulé, introuvable, déjà utilisé ; phrases fixes pour les autres, réponses
//     gardées ; focus sur le titre de chaque écran et de chaque étape, sur le bouton d'envoi après un échec.
// Logo du cabinet (lien.logo) : par sa route publique, sans version ni adresse d'origine envoyée ; la mention de son rôle
// l'accompagne quand le voisin est invité (le cabinet invité voit son propre logo). Textes : TEXTES_SIGNALEAU.invite.
// Relecture juridique de la tâche 16 (10/12/2026) : sans logo, le voisin invité lit quand même le nom du cabinet dans une
// ligne de l'en-tête ; l'information qui lui est due (RGPD, art. 13) nomme le cabinet, son contact et sa politique de
// confidentialité (rendus par la lecture du lien), à l'emplacement d'avant, sous le bouton ; la mention finale de l'outil
// (de qui il vient, ce qu'il n'est pas) est en bas de chaque écran d'un lien lu.

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import SignatureConstatDdeQr from '@/components/vitfixsignal/constat-dde/SignatureConstatDdeQr'
import { parEspaces, type ValeurSignalEau } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import EtapeSignalEauQr, { CadreSignalEauQr } from '@/components/vitfixsignal/signaleau/EtapeSignalEauQr'
import { ERREURS_ENVOI_SIGNALEAU, adresseSinistreSignalEau, dateHeureLienSignalEau } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import RecapSignalEauQr, { dateFrSignalEau } from '@/components/vitfixsignal/signaleau/RecapSignalEauQr'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { envoyerReponseLienConstat, lireLienConstat, type LienConstatLuQr, type ResultatLectureLien } from '@/lib/vitfixsignal/constat-dde/api-liens'
import { FORMAT_JETON_LIEN_CONSTAT } from '@/lib/vitfixsignal/constat-dde/formes'
import {
  TAILLE_MAX_REPONSE, projectionPourLien, reponseLienSchema, reponseSignatureOuPhoto, signaturePngAdmiseQr, tailleJsonEnBaseQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import { CHEMIN_API_LOGO_QR } from '@/lib/vitfixsignal/logo'
import {
  etapesDeclareesSignalEau, etapesPartieInvitee, reponseVideSignalEau, reponsesVisiblesSignalEau, type EtapeSignalEau, type PartieSignalEau,
  type ValeursSignalEau,
} from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const TI = T.invite

type ErreurLien = keyof typeof TI.erreurs
type Vue = 'lecture' | 'intro' | 'etapes' | 'envoyee' | ErreurLien

/** Lecture du lien en échec : « Réessayer » relit le lien (débit, coupure, service). */
const A_REESSAYER: readonly ErreurLien[] = ['debit', 'reseau', 'serveur']
/** Réponses de l'autre partie montrées à la personne invitée (v2 recvIntro), dans cet ordre. */
const RESUME = ['qual', 'etage', 'ass', 'contrat'] as const
const COULEURS_OUTIL = { couleurPrincipale: null, couleurAccent: null } as const
/** Bloc des déclarations : sans l'étape des signatures, aucune signature n'y est lue. */
const SANS_SIGNATURE = {} as const

/** Jeton du fragment de l'adresse, s'il a la forme d'un jeton de lien (lu sans l'effacer). Navigateur seulement. */
const jetonDuFragment = (): string | null => {
  const brut = window.location.hash.replace(/^#/, '')
  return FORMAT_JETON_LIEN_CONSTAT.test(brut) ? brut : null
}

/** Écran d'une lecture en échec. */
function vueLectureEchouee(code: Extract<ResultatLectureLien, { ok: false }>['code']): ErreurLien {
  if (code === 'expire' || code === 'annule' || code === 'utilise' || code === 'introuvable' || code === 'debit' || code === 'reseau') return code
  return 'serveur'
}

/** Réponses de cette partie à envoyer : celles des questions affichées, non vides ; rien d'autre. */
const reponsesEnvoyees = (partie: PartieSignalEau, valeurs: ValeursSignalEau): ValeursSignalEau =>
  Object.fromEntries(reponsesVisiblesSignalEau(etapesPartieInvitee(partie, valeurs), valeurs))

/**
 * Déclarations du résident montrées avant la signature (arbitrage 41) : les étapes déclarées, et les seules réponses de
 * la projection du lien (arbitrage 43 : même périmètre que l'empreinte et que le retrait de la signature importée).
 */
const declarationsDuLien = (partie: PartieSignalEau, instantane: ValeursSignalEau): { etapes: EtapeSignalEau[]; valeurs: ValeursSignalEau } => ({
  etapes: etapesDeclareesSignalEau(partie, instantane), valeurs: Object.fromEntries(projectionPourLien(instantane, partie)),
})

/** Lignes de la carte de l'autre partie : [question, réponse affichée], sans les réponses absentes. */
function resumeAutrePartie(autre: PartieSignalEau, v: ValeursSignalEau): Array<[string, string]> {
  const p = autre.toLowerCase()
  const options = etapesPartieInvitee(autre, v).flatMap((e) => e.champs).find((c) => c.id === `${p}_qual`)?.options ?? []
  return RESUME.flatMap((cle): Array<[string, string]> => {
    const valeur = v[`${p}_${cle}`]
    if (typeof valeur !== 'string' || valeur.trim() === '') return []
    const affichee = cle === 'qual' ? options.find(([o]) => o === valeur)?.[1] ?? valeur : valeur
    return [[TI.intro.resume[cle], affichee]]
  })
}

export default function PageLienSignalEauQr({ identifiant }: Readonly<{ identifiant: string | null }>) {
  const idBase = useId()
  const idTitre = `${idBase}-titre`
  const idErreur = `${idBase}-erreur`
  const idEnvoyer = `${idBase}-envoyer`
  // Jeton lu une fois (React.StrictMode rejoue l'effet de montage après l'effacement du fragment) ; undefined : pas
  // encore lu ; null : absent, hors forme, ou oublié après l'envoi.
  const jeton = useRef<string | null | undefined>(undefined)
  const [essai, setEssai] = useState(0)
  const [vue, setVue] = useState<Vue>('lecture')
  const [lien, setLien] = useState<LienConstatLuQr | null>(null)
  // Réponses de la personne invitée seulement (l'instantané du lien n'a aucune clé de sa partie).
  const [reponses, setReponses] = useState<ValeursSignalEau>({})
  const [signature, setSignature] = useState<string | null>(null)
  const [etape, setEtape] = useState(0)
  const [refus, setRefus] = useState<Readonly<Record<string, boolean>>>({})
  const [erreurEnvoi, setErreurEnvoi] = useState<string | null>(null)
  const [, setRefusEnvoi] = useState(0)
  const [envoi, setEnvoi] = useState(false)
  const envoiEnCours = useRef(false)
  // Élément à qui donner le focus après le prochain affichage (titre d'écran, bouton d'envoi) ; gardé tant qu'il manque.
  const aFocaliser = useRef<string | null>(null)
  const valeurs = useMemo<ValeursSignalEau>(() => ({ ...lien?.instantane, ...reponses }), [lien, reponses])
  const etapes = useMemo(() => (lien ? etapesPartieInvitee(lien.partie, valeurs) : []), [lien, valeurs])
  const declarees = useMemo(() => (lien ? declarationsDuLien(lien.partie, lien.instantane) : null), [lien])

  useLayoutEffect(() => {
    const id = aFocaliser.current
    if (id === null) return
    const element = document.getElementById(id)
    if (!element) return
    aFocaliser.current = null
    element.focus()
  })

  const montrer = useCallback((v: Vue) => {
    setVue(v)
    aFocaliser.current = idTitre
    window.scrollTo({ top: 0 })
  }, [idTitre])

  // Au montage : jeton lu dans le fragment, fragment effacé de l'adresse, puis lecture (aucun appel avant l'effacement) ;
  // de nouveau à chaque « Réessayer ». Réponse d'une lecture remplacée (StrictMode, nouvel essai) : ignorée.
  // Second effacement au retour de la lecture (audit du lot 2, B3) : le routeur de Next garde l'adresse d'arrivée, fragment
  // compris, et pourrait la remettre ; installé entre-temps, il ne met son état à jour que sur un replaceState d'état nul.
  useEffect(() => {
    if (jeton.current === undefined) jeton.current = identifiant === null ? null : jetonDuFragment()
    if (window.location.hash) window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`)
    const j = jeton.current
    let actif = true
    void (async () => {
      const r = await (j && identifiant !== null ? lireLienConstat(j, identifiant) : Promise.resolve(null))
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
      if (!actif) return
      if (r === null) {
        montrer('non_valable')
        return
      }
      if (!r.ok) {
        montrer(vueLectureEchouee(r.code))
        return
      }
      setLien(r.lien)
      // Cabinet invité : il intervient pour le syndicat des copropriétaires (qualité de la rubrique « syndic ou gérant »).
      setReponses(r.lien.role === 'syndic' ? { [`${r.lien.partie.toLowerCase()}_qual`]: 'syndic' } : {})
      montrer('intro')
    })()
    return () => { actif = false }
  }, [identifiant, essai, montrer])

  const allerEtape = (e: number) => {
    setEtape(e)
    setErreurEnvoi(null)
    montrer('etapes')
  }

  const changer = (id: string, valeur: ValeurSignalEau) => {
    // Image collée dans un texte (data URL) : refusée ici, comme la route le ferait ; rien n'est gardé.
    if (typeof valeur === 'string' && reponseSignatureOuPhoto(id, valeur)) {
      setRefus((r) => ({ ...r, [id]: true }))
      return
    }
    setRefus((r) => (r[id] ? { ...r, [id]: false } : r))
    setErreurEnvoi(null)
    setReponses((r) => {
      const autres = Object.fromEntries(Object.entries(r).filter(([cle]) => cle !== id))
      return reponseVideSignalEau(valeur) ? autres : { ...autres, [id]: valeur }
    })
  }

  // Chaque refus compte : le même refus deux fois de suite ne changerait rien d'autre à l'écran, et la demande de focus
  // resterait en attente jusqu'à un affichage sans rapport (tâche 16).
  const echecEnvoi = (phrase: string) => {
    setErreurEnvoi(phrase)
    setRefusEnvoi((n) => n + 1)
    aFocaliser.current = idEnvoyer
  }

  const envoyer = async () => {
    const j = jeton.current
    if (envoiEnCours.current || !lien || !j || identifiant === null) return
    if (!signature) {
      echecEnvoi(TI.etapes.signatureRequise)
      return
    }
    const brute = { valeurs: reponsesEnvoyees(lien.partie, valeurs), signature }
    // Mesurée comme le serveur la mesure, puis relue par le schéma de la route : refusée ici, rien n'est envoyé (la
    // limite d'envois par adresse IP n'est pas entamée).
    if (signature.length > TAILLE_MAX_REPONSE || tailleJsonEnBaseQr(brute) > TAILLE_MAX_REPONSE) {
      echecEnvoi(TI.etapes.tropLourd)
      return
    }
    // Signature qui n'est pas l'image de la zone (audit du lot 2, B4) : la route la refuserait ; à retracer.
    if (!signaturePngAdmiseQr(signature)) {
      echecEnvoi(TI.etapes.signatureIllisible)
      return
    }
    const controle = reponseLienSchema.safeParse(brute)
    if (!controle.success) {
      echecEnvoi(ERREURS_ENVOI_SIGNALEAU[controle.error.issues.some((i) => i.message === 'ni signature ni photo') ? 'image_refusee' : 'invalide'])
      return
    }
    const reponse = controle.data
    envoiEnCours.current = true
    setEnvoi(true)
    setErreurEnvoi(null)
    const r = await envoyerReponseLienConstat(j, identifiant, reponse)
    envoiEnCours.current = false
    setEnvoi(false)
    if (r.ok) {
      // Partie envoyée : jeton, réponses et signature oubliés ; seules les couleurs et le logo du cabinet restent.
      jeton.current = null
      setReponses({})
      setSignature(null)
      setLien({ ...lien, instantane: {}, createurNom: '' })
      montrer('envoyee')
      return
    }
    if (r.code === 'utilise') montrer('deja')
    else if (r.code === 'expire' || r.code === 'annule' || r.code === 'introuvable') montrer(r.code)
    else echecEnvoi(r.code === 'trop_lourd' ? TI.etapes.tropLourd : remplir(ERREURS_ENVOI_SIGNALEAU[r.code], { cabinet: lien.cabinetNom }))
  }

  const bouton = (variante: string) => parEspaces(styles.btn, variante)
  const titre = (texte: string) => <h2 id={idTitre} tabIndex={-1}>{texte}</h2>
  const avecLogo = lien !== null && lien.logo && identifiant !== null
  // De qui vient l'outil, pour le voisin invité : sous le logo, ou seul quand le cabinet ne l'a pas accordé.
  const mentionCabinet = lien?.role === 'voisin' && (
    <p className={styles.mention}>{remplir(avecLogo ? T.entete.mentionLogo : T.entete.mentionSansLogo, { cabinet: lien.cabinetNom })}</p>
  )
  const cadre = (contenu: ReactNode, barre: ReactNode = null) => (
    <CadreSignalEauQr habillage={lien?.habillage ?? COULEURS_OUTIL} titrePage barre={barre}>
      {avecLogo && (
        // eslint-disable-next-line @next/next/no-img-element -- image de la route publique du logo (taille inconnue ici : la lecture du lien ne la donne pas)
        <img
          className={styles.logo} src={`${CHEMIN_API_LOGO_QR}/${encodeURIComponent(identifiant)}/`} alt={lien.cabinetNom}
          decoding="async" referrerPolicy="no-referrer"
        />
      )}
      {mentionCabinet}
      {contenu}
      {lien && <p className={styles.foot}>{remplir(T.aide.mentionFinale, { cabinet: lien.cabinetNom })}</p>}
    </CadreSignalEauQr>
  )

  const lecture = () => cadre(<p role="status" className={styles.muted}>{TI.lecture}</p>)
  if (vue === 'lecture') return lecture()

  if (vue === 'envoyee') {
    return cadre(
      <div className={parEspaces(styles.box, styles.ok)}>
        {titre(TI.envoyee.titre)}
        <p>{TI.envoyee.texte}</p>
        {lien?.role === 'voisin' && <p>{TI.envoyee.assureur}</p>}
      </div>,
    )
  }

  if (vue !== 'intro' && vue !== 'etapes') {
    const erreur = TI.erreurs[vue]
    return cadre(
      <>
        {titre(erreur.titre)}
        <p className={styles.sub}>{erreur.texte}</p>
        {A_REESSAYER.includes(vue) && (
          <button type="button" className={bouton(styles.primary)} onClick={() => { setVue('lecture'); setEssai((n) => n + 1) }}>
            {TI.reessayer}
          </button>
        )}
      </>,
    )
  }

  // Lien lu (intro, etapes) : toujours connu ici.
  if (!lien) return lecture()
  const l = lien
  const autre: PartieSignalEau = l.partie === 'A' ? 'B' : 'A'

  if (vue === 'intro') {
    const date = typeof l.instantane.s_date === 'string' && l.instantane.s_date ? remplir(T.lien.messageDate, { date: dateFrSignalEau(l.instantane.s_date) }) : ''
    const adresse = adresseSinistreSignalEau(l.instantane)
    const lignes = resumeAutrePartie(autre, l.instantane)
    const information = TI.intro.information
    const jetons = { cabinet: l.cabinetNom, echeance: dateHeureLienSignalEau(l.expireLe), contact: l.contact ?? '' }
    const discret = parEspaces(styles.small, styles.muted)
    return cadre(
      <>
        {titre(TI.intro.titre)}
        <p className={styles.sub}>
          {remplir(TI.intro.demande, {
            nom: l.createurNom, date, adresse: adresse ? remplir(T.lien.messageAdresse, { adresse }) : '', partie: l.partie,
          })}
        </p>
        <p className={styles.sub}>{TI.intro.concerne}</p>
        <section aria-labelledby={`${idBase}-autre`} className={parEspaces(styles.card, styles.recap)}>
          <div className={styles.rh}>
            <h3 id={`${idBase}-autre`}>{remplir(TI.intro.partieResident, { partie: autre, nom: l.createurNom })}</h3>
            <span className={parEspaces(styles.pill, autre === 'B' && styles.b)} aria-hidden="true">{autre}</span>
          </div>
          {lignes.length > 0 && (
            <dl>
              {lignes.map(([question, reponse]) => (
                <div key={question}>
                  <dt>{question}</dt>
                  <dd>{reponse}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
        <button type="button" className={bouton(styles.primary)} onClick={() => allerEtape(0)}>{TI.intro.commencer}</button>
        {information[l.role].map((paragraphe) => <p key={paragraphe} className={discret}>{remplir(paragraphe, jetons)}</p>)}
        {l.role === 'voisin' && (
          <>
            <p className={discret}>{remplir(l.contact ? information.droits : information.droitsSansContact, jetons)}</p>
            {l.politiqueUrl && (
              <p className={styles.small}>
                <a className={styles.link} href={l.politiqueUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                  {remplir(information.politique, jetons)}
                </a>
              </p>
            )}
          </>
        )}
      </>,
    )
  }

  const derniere = etape === etapes.length - 1
  const decritEnvoi = erreurEnvoi ? idErreur : undefined
  const barre = (
    <div className={styles.bar}>
      <div className={styles.barIn}>
        <button type="button" className={bouton(styles.ghost)} onClick={() => (etape === 0 ? montrer('intro') : allerEtape(etape - 1))}>
          {etape === 0 ? TI.etapes.retour : T.etapes.precedent}
        </button>
        {derniere ? (
          <button
            id={idEnvoyer} type="button" className={bouton(styles.primary)} disabled={envoi} aria-describedby={decritEnvoi}
            onClick={() => { void envoyer() }}
          >
            {TI.etapes.envoyer}
          </button>
        ) : <button type="button" className={bouton(styles.primary)} onClick={() => allerEtape(etape + 1)}>{T.etapes.suivant}</button>}
      </div>
    </div>
  )

  return cadre(
    <>
      <EtapeSignalEauQr
        etapes={etapes} etape={etape} valeurs={valeurs} idBase={idBase} refus={refus} onChange={changer} onAller={allerEtape}
        avantChamps={l.role === 'syndic' && etapes[etape]?.cle === `${l.partie.toLowerCase()}_identite` && (
          <p className={parEspaces(styles.small, styles.muted)}>{remplir(TI.etapes.identiteCabinet, { cabinet: l.cabinetNom })}</p>
        )}
      />
      {derniere && (
        <>
          <details open className={parEspaces(styles.card, styles.declarations)}>
            <summary>{remplir(TI.etapes.declarations, { nom: l.createurNom })}</summary>
            <RecapSignalEauQr etapes={declarees?.etapes ?? []} valeurs={declarees?.valeurs ?? {}} signatures={SANS_SIGNATURE} />
          </details>
          <p className={parEspaces(styles.small, styles.muted)}>{remplir(TI.etapes.aideSignature[l.role], { nom: l.createurNom })}</p>
          <div role="group" aria-label={remplir(T.signature.titre, { partie: l.partie })} aria-describedby={decritEnvoi} className={styles.sigbox}>
            <SignatureConstatDdeQr
              partie={l.partie} signee={signature !== null} image={signature}
              onChange={(image) => { setSignature(image); setErreurEnvoi(null) }}
            />
          </div>
        </>
      )}
      {erreurEnvoi && <p id={idErreur} role="alert" className={parEspaces(styles.box, styles.red)}>{erreurEnvoi}</p>}
      {envoi && <p role="status" className={parEspaces(styles.small, styles.muted)}>{TI.etapes.envoi}</p>}
    </>,
    barre,
  )
}
