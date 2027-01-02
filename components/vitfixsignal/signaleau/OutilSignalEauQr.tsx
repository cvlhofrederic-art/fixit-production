'use client'

// ── Vitfix Signal — constat Signal'Eau : les écrans du résident ────────────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. Port des écrans de l'outil Signal'Eau (v2) : accueil « D'où vient l'eau ? »,
// puis les étapes du modèle de questions (lib/vitfixsignal/signaleau/modele.ts), le récapitulatif et le document.
// Ouvert DANS la page du QR code (chargementConstatDde.ts), dans les conditions de la
// relecture juridique du 07/12/2026 :
//   - aucune requête : ni à l'ouverture, ni pendant la saisie, ni à la création du document (code, pdf-lib et modèle
//     préchargés par la page) ; le lien de l'autre partie et le devis (tâche 13) sont les seuls envois, au choix du
//     résident ;
//   - réponses gardées sur l'appareil seulement (stockage.ts), un constat par QR code, 30 jours au plus après la
//     dernière MODIFICATION d'une réponse ; constat en cours = origine connue choisie. À l'ouverture, la preuve de
//     signalement reçue n'est écrite que dans un constat commencé de ce QR code, sans changer sa date ; sinon elle reste
//     dans la page et part avec la première réponse (choix de l'origine) : aucun brouillon vide n'est créé ;
//     « Effacer mes réponses » à chaque étape ; les signatures restent dans la page ouverte ;
//   - réponses de départ limitées à l'adresse de l'immeuble, « immeuble en copropriété », nom et adresse du cabinet ;
//     changer d'origine repart de ces réponses (choisirOrigineSignalEau) ;
//   - titres, libellés et options rappelés depuis etapesSignalEau(valeurs) à chaque changement de réponse ;
//   - focus sur le titre de l'écran à l'ouverture et à chaque changement d'étape ; sur la question d'une confirmation
//     (effacer, constat déjà en cours) quand elle s'ouvre, puis sur le bouton qui l'a ouverte quand elle se ferme sans
//     suite ; une étiquette par champ ;
//   - aucune valeur saisie dans la console, un message d'erreur ou un attribut ; la mention sur le rôle du cabinet
//     accompagne son logo (affiché par la page) en tête de chaque écran ;
//   - lien de l'autre partie (tâche 13, LienSignalEauQr) : gardé avec le constat sans le dater ; la réponse reprise
//     remplace les réponses de la partie invitée, sa signature reste dans la page. « Effacer mes réponses » et
//     « Commencer un nouveau constat » le disent dans leur question, puis annulent le lien au serveur AVANT d'effacer ;
//     un échec (réseau) n'empêche pas l'effacement, l'écran le dit avec l'échéance du lien. Repère de la copie de la
//     réponse (arbitrage 38) : gardé ici en mémoire, comme la dernière lecture du suivi (il survit aux changements
//     d'écran, pas à un rechargement). La signature de l'invité couvre ce qu'il a lu et donné (contenuSigneChange,
//     liens.ts) : une telle réponse changée ensuite (arbitrages 40 et 43) retire sa signature importée, et une note le
//     dit sur chaque écran ; « Fait à », « Le » et une réponse masquée qui le reste ne la retirent pas. À la reprise,
//     sa signature n'est importée que si ce qu'il a lu (empreinte posée à la création du lien) est encore ce que dit le
//     constat (arbitrages 42 et 44) ; sinon, ou sans empreinte (brouillon d'avant), ses réponses sont copiées sans elle.
// Apparence : signaleau.module.css (port de la v2) aux couleurs du cabinet (habillage.ts) ; cadre, navigation et questions
// d'une étape dans EtapeSignalEauQr.tsx, communs avec la page de la personne invitée (tâche 14). Textes : textes.ts
// seulement (tâche 12, ceux de l'outil précédent, retiré à la tâche 15, compris), propositions à relire.

import { useEffect, useId, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import { dateHeureLienSignalEau, noteSignatureARefaire, type CopieReponseLienQr } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import { remplir } from '@/lib/coproprietaire/textes'
import SignatureConstatDdeQr from '@/components/vitfixsignal/constat-dde/SignatureConstatDdeQr'
import { parEspaces, type ValeurSignalEau } from '@/components/vitfixsignal/signaleau/ChampSignalEauQr'
import EtapeSignalEauQr, { CadreSignalEauQr, GOUTTE_SIGNALEAU } from '@/components/vitfixsignal/signaleau/EtapeSignalEauQr'
import FinSignalEauQr from '@/components/vitfixsignal/signaleau/FinSignalEauQr'
import RecapSignalEauQr, { dateFrSignalEau } from '@/components/vitfixsignal/signaleau/RecapSignalEauQr'
import styles from '@/components/vitfixsignal/signaleau/signaleau.module.css'
import { suivreLienConstat } from '@/lib/vitfixsignal/constat-dde/api-liens'
import {
  contenuSigneChange, empreintePourLien, preuveConstatEncoreValide, reponseSignatureOuPhoto, type RoleLienConstatQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import type { SignaturesConstatDde } from '@/lib/vitfixsignal/constat-dde/pdf'
import type { HabillageSignalEauQr } from '@/lib/vitfixsignal/constat-dde/reglage'
import {
  cleBrouillonConstatDde, effacerConstatDde, enregistrerBrouillonConstatDde, enregistrerEtapeConstatDde, enregistrerLienConstatDde,
  garderPreuveConstatDde, lireBrouillonConstatDde, oublierLienConstatDde, type LienBrouillonConstatDde,
} from '@/lib/vitfixsignal/constat-dde/stockage'
import { JOURS_ANNONCES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'
import {
  ORIGINES_SIGNALEAU, choisirOrigineSignalEau, estOrigineSignalEau, etapesSignalEau, partieAutre, reponseVideSignalEau,
  valeursInitialesSignalEau,
  type OrigineSignalEau, type PartieSignalEau, type ValeursSignalEau,
} from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

export interface PropsOutilSignalEauQr {
  /** Jeton du QR code : il lie les réponses enregistrées à cette page ; jamais écrit dans le document. */
  jeton: string
  cabinetNom: string
  /** Adresse du cabinet (réglage) ; '' : seul son nom est inscrit dans la rubrique du syndic. */
  cabinetAdresse: string
  /** Adresse de l'immeuble ; '' : la copropriété n'en a pas. */
  adresseImmeuble: string
  /** Le logo du cabinet est affiché par la page, au-dessus de l'outil : la mention sur son rôle l'accompagne. */
  logoAffiche: boolean
  /** D'où l'outil a été ouvert : libellé du lien de retour. */
  retour: 'confirmation' | 'signalement'
  onRetour: () => void
  /** Les réponses viennent d'être effacées de l'appareil. */
  onEfface: () => void
  /** Preuve du signalement qui vient d'être déposé sur cette page ; null : aucun (la preuve gardée avec le constat sert). */
  preuve: string | null
  /** Couleurs du cabinet ; null : celles de l'outil. */
  habillage: HabillageSignalEauQr
  /** Le cabinet a ouvert le lien d'invitation de l'autre partie. */
  lienActif: boolean
  /** La demande de devis est allumée pour le service (interrupteur lu par la page serveur). */
  devisActif: boolean
}

type Effacement = 'repos' | 'question' | 'fait' | 'incomplet'

/** Index du récapitulatif : le nombre d'étapes ne dépend pas des réponses. */
const DERNIERE = etapesSignalEau({}).length - 1
const ORDRE_ORIGINES: readonly OrigineSignalEau[] = ['voisin', 'communes', 'chezmoi', 'inconnu']

/** Icônes des origines (v2 ICON). */
const TRAIT = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const ICONES: Readonly<Record<OrigineSignalEau, JSX.Element>> = {
  voisin: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...TRAIT}>
      <path d="M3 11l5-4 5 4v9H3z" /><path d="M13 11l4-3 4 3v9h-8" /><path d="M7 20v-4h2v4" />
    </svg>
  ),
  communes: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...TRAIT}>
      <rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" /><path d="M11 21v-3h2v3" />
    </svg>
  ),
  chezmoi: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...TRAIT}>
      <path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M12 13c0 0-2 2.3-2 3.6a2 2 0 0 0 4 0c0-1.3-2-3.6-2-3.6z" />
    </svg>
  ),
  inconnu: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...TRAIT}>
      <circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7" /><circle cx="12" cy="17" r=".6" fill="currentColor" />
    </svg>
  ),
}

/**
 * Réponse de l'invité copiée dans le constat : lien d'origine (et son rôle), partie, et sa signature : importée (encore là), retirée
 * (réponse vue ou donnée changée ensuite, ou retrait demandé par le résident : `parRetrait`), ou non importée (signée
 * sur une version antérieure du constat). `image` : la signature reçue, telle quelle (vide si elle n'est pas importée).
 */
export interface CopieReponseSignalEau {
  id: string
  role: RoleLienConstatQr
  partie: PartieSignalEau
  signature: 'importee' | 'retiree' | 'anterieure'
  image: string
  parRetrait?: boolean
}

/** La zone de la partie copiée porte encore, exactement, la signature reçue par le lien. */
const signatureRecueIntacte = (copie: CopieReponseSignalEau | null, signatures: Readonly<SignaturesConstatDde>): copie is CopieReponseSignalEau =>
  copie?.signature === 'importee' && copie.image !== '' && signatures[copie.partie] === copie.image

/**
 * État de la copie montré par l'écran du lien en cours ; null : aucune copie de ce lien. « signee » (seul état où la
 * reprise, qui efface la réponse du serveur, peut partir) exige que la signature du constat soit exactement l'image
 * reçue : un trait ajouté, ou un « Effacer » suivi d'un nouveau tracé, ne passe pas pour elle (audit du lot 2, M2).
 */
export function copiePourLien(
  copie: CopieReponseSignalEau | null, lien: LienBrouillonConstatDde | null, signatures: Readonly<SignaturesConstatDde>,
): CopieReponseLienQr {
  if (!copie || !lien || copie.id !== lien.id) return null
  if (copie.signature === 'anterieure') return 'anterieure'
  return signatureRecueIntacte(copie, signatures) ? 'signee' : 'retiree'
}

export default function OutilSignalEauQr({
  jeton, cabinetNom, cabinetAdresse, adresseImmeuble, logoAffiche, retour, onRetour, onEfface, preuve: preuveRecue, habillage, lienActif,
  devisActif,
}: Readonly<PropsOutilSignalEauQr>) {
  const idBase = useId()
  const jetons = { cabinet: cabinetNom, jours: JOURS_ANNONCES_CONSTAT_DDE }
  // Lu une fois, à l'ouverture : l'outil n'est rendu que dans le navigateur (jamais par le serveur).
  const [brouillon] = useState(() => lireBrouillonConstatDde(jeton))
  const initiales = () => valeursInitialesSignalEau({ adresseImmeuble, cabinetNom, cabinetAdresse })
  const [valeurs, setValeurs] = useState<ValeursSignalEau>(() => brouillon?.valeurs ?? initiales())
  const [etape, setEtape] = useState(() => Math.min(Math.max(brouillon?.etape ?? 0, 0), DERNIERE))
  const [ecran, setEcran] = useState<'accueil' | 'etapes'>('accueil')
  const [signatures, setSignatures] = useState<SignaturesConstatDde>({})
  const [refus, setRefus] = useState<Readonly<Record<string, boolean>>>({})
  const [nouveau, setNouveau] = useState<OrigineSignalEau | null>(null)
  const [stockageRefuse, setStockageRefuse] = useState(false)
  const [effacement, setEffacement] = useState<Effacement>('repos')
  // Compteur des effacements : le titre de l'accueil reprend le focus après chacun (le bouton cliqué a disparu).
  const [effacements, setEffacements] = useState(0)
  // Preuve gardée avec le constat (reprise sans nouveau signalement) ; oubliée avec lui par « Effacer mes réponses ».
  const [preuveGardee, setPreuveGardee] = useState<string | null>(() => brouillon?.preuve ?? null)
  // Lien d'invitation de l'autre partie (tâche 13) : gardé tel quel à chaque enregistrement, oublié avec le constat. La
  // référence suit l'état, pour les enregistrements faits avant le prochain affichage.
  const [lien, setLien] = useState<LienBrouillonConstatDde | null>(() => brouillon?.lien ?? null)
  const lienRef = useRef<LienBrouillonConstatDde | null>(lien)
  // Annulation du lien avant un effacement : en cours, ou échouée (échéance du lien, à annoncer).
  const [annulation, setAnnulation] = useState<'repos' | 'en_cours' | { echec: string }>('repos')
  // Dernière lecture du suivi du lien, gardée d'un affichage du récapitulatif à l'autre (une lecture par 15 s au plus).
  const dernierSuivi = useRef(0)
  // Repère de la copie de la réponse de l'invité, gardé d'un affichage du récapitulatif à l'autre (jamais sur l'appareil).
  const [copie, setCopie] = useState<CopieReponseSignalEau | null>(null)
  const titre = useRef<HTMLHeadingElement | null>(null)
  // Questions de confirmation et boutons qui les ouvrent (focus à l'ouverture, puis au retour).
  const questionNouveau = useRef<HTMLDivElement | null>(null)
  const questionEffacer = useRef<HTMLDivElement | null>(null)
  const boutonEffacer = useRef<HTMLButtonElement | null>(null)
  const boutonsOrigine = useRef<Partial<Record<OrigineSignalEau, HTMLButtonElement | null>>>({})
  // Bouton à qui rendre le focus après le prochain affichage (confirmation fermée sans suite).
  const rendreFocus = useRef<'effacer' | OrigineSignalEau | null>(null)
  const etapes = useMemo(() => etapesSignalEau(valeurs), [valeurs])
  // Preuve du dépôt qui vient d'être fait ; sinon celle gardée avec le constat (repris sans nouveau signalement).
  const preuve = preuveRecue ?? preuveGardee
  const origine = estOrigineSignalEau(valeurs.origin) ? valeurs.origin : null
  // Un lien peut-il encore être créé : réglage du cabinet et preuve du signalement (la limite du signalement, elle, n'est
  // connue qu'au refus de la création).
  const nouveauLienPossible = lienActif && preuveConstatEncoreValide(preuve)

  // Constat repris qui reçoit une nouvelle preuve : elle est écrite tout de suite (la reprise en aura besoin), sans
  // changer la date de dernière modification. Sans constat commencé, rien n'est écrit : la preuve reste dans la page et
  // part avec la première réponse (choix de l'origine), comme toute réponse.
  useEffect(() => {
    if (preuveRecue !== null) garderPreuveConstatDde(jeton, preuveRecue)
  }, [jeton, preuveRecue])

  // Autre page ouverte sur le même constat (revue finale de la branche, I1) : le navigateur annonce ici ce qu'elle
  // écrit sur l'appareil. Cette page y prend ce qu'elle n'a pas, sans rien remplacer de ce qu'elle a : la preuve gardée ;
  // le lien, si elle n'en suit aucun (elle le suit alors, au lieu de proposer d'en créer un second) ; et, tant qu'aucun
  // constat n'est commencé ici, le constat entier, proposé à la reprise. Les réponses d'un constat commencé ici ne
  // sont jamais changées.
  useEffect(() => {
    const cle = cleBrouillonConstatDde(jeton)
    const suivre = (e: StorageEvent) => {
      if (e.storageArea !== window.localStorage || e.key !== cle) return
      const garde = lireBrouillonConstatDde(jeton)
      if (!garde) return
      if (origine === null) {
        setValeurs(garde.valeurs)
        setEtape(Math.min(Math.max(garde.etape, 0), DERNIERE))
      }
      if (garde.preuve !== null) setPreuveGardee(garde.preuve)
      if (lienRef.current === null && garde.lien !== null) {
        lienRef.current = garde.lien
        setLien(garde.lien)
      }
    }
    window.addEventListener('storage', suivre)
    return () => window.removeEventListener('storage', suivre)
  }, [jeton, origine])

  // Le titre de l'écran reçoit le focus à l'ouverture et à chaque changement d'écran ou d'étape (lecteurs d'écran,
  // clavier) et après un effacement ; la question « constat déjà en cours » aussi, quand elle paraît.
  useEffect(() => {
    titre.current?.focus()
  }, [ecran, etape, effacements])
  useEffect(() => {
    if (nouveau) questionNouveau.current?.focus()
  }, [nouveau])
  useEffect(() => {
    if (effacement === 'question') questionEffacer.current?.focus()
  }, [effacement])
  // Confirmation fermée sans suite : le focus revient au bouton qui l'avait ouverte (sinon il tomberait sur la page).
  useEffect(() => {
    const cible = rendreFocus.current
    if (cible === null) return
    rendreFocus.current = null
    if (cible === 'effacer') boutonEffacer.current?.focus()
    else boutonsOrigine.current[cible]?.focus()
  }, [effacement, nouveau])

  const enHaut = () => window.scrollTo({ top: 0 })
  // Une réponse modifiée : c'est elle, et elle seule, qui date le constat (30 jours au plus après elle). Le lien n'est
  // jamais écrit d'ici, et la preuve seulement si elle vient du dépôt fait sur cette page : ceux qui sont gardés sur
  // l'appareil restent (revue finale, I1 : une autre page ouverte sur le même constat peut avoir créé le lien, ou reçu
  // une preuve plus récente, depuis). Le lien et la preuve que cette page connaît ne sont donnés qu'en repli, pris
  // seulement si rien de lisible n'est gardé (constat périmé ou évincé pendant que la page est restée ouverte : N1).
  const garder = (v: ValeursSignalEau, e: number) =>
    setStockageRefuse(!enregistrerBrouillonConstatDde({
      jeton, etape: e, valeurs: v, ...(preuveRecue === null ? {} : { preuve: preuveRecue }), lienConnu: lienRef.current, preuveConnue: preuve,
    }))
  const poserLien = (l: LienBrouillonConstatDde | null) => {
    lienRef.current = l
    setLien(l)
  }
  // Lien créé, ou oublié parce qu'il est fini (repris, annulé, expiré) : gardé avec le constat sans dater celui-ci
  // (seule une réponse modifiée le date). L'oubli nomme le lien que cette page connaissait : un autre, créé ailleurs
  // depuis, reste gardé.
  const changerLien = (l: LienBrouillonConstatDde | null) => {
    const connu = lienRef.current
    poserLien(l)
    if (l) setStockageRefuse(!enregistrerLienConstatDde(jeton, l))
    else if (connu) setStockageRefuse(!oublierLienConstatDde(jeton, connu.id))
  }
  // Réponse de l'invité : elle remplace les réponses de sa partie ; sa signature reste dans la page, jamais gardée. Elle
  // n'est importée que si ce qu'il a lu (empreinte du lien, posée à sa création) est encore ce que dit le constat
  // (arbitrages 42 et 44) ; sinon, ou sans empreinte, ses réponses sont copiées sans elle, et aucun PDF ne fermera le lien.
  const reprendrePartie = (partie: PartieSignalEau, reponses: ValeursSignalEau, signature: string) => {
    const prefixe = `${partie.toLowerCase()}_`
    const suivantes = { ...Object.fromEntries(Object.entries(valeurs).filter(([cle]) => !cle.startsWith(prefixe))), ...reponses }
    const l = lienRef.current
    const aJour = l?.empreinte !== undefined && l.empreinte === empreintePourLien(suivantes, partie)
    setValeurs(suivantes)
    setSignatures((s) => ({ ...s, [partie]: aJour ? signature : null }))
    setCopie(l ? { id: l.id, role: l.role, partie, signature: aJour ? 'importee' : 'anterieure', image: aJour ? signature : '' } : null)
    garder(suivantes, etape)
  }
  /**
   * Annule au serveur le lien en cours (s'il y en a un), puis `suite`, qui reçoit ce lien ; un échec n'empêche pas
   * `suite`, il est annoncé. Le lien est celui gardé sur l'appareil, relu ici : une autre page ouverte sur le même
   * constat peut l'avoir créé sans que celle-ci le sache (revue finale, I1) ; à défaut, celui que cette page connaît.
   */
  const annulerLienPuis = async (suite: (annule: LienBrouillonConstatDde | null) => void) => {
    const l = lireBrouillonConstatDde(jeton)?.lien ?? lienRef.current
    let echec: string | null = null
    if (l) {
      setAnnulation('en_cours')
      const r = await suivreLienConstat(l.id, l.suivi, 'annuler')
      if (!r.ok) echec = l.expireLe
    }
    suite(l)
    setAnnulation(echec === null ? 'repos' : { echec })
  }
  const annulationEnCours = annulation === 'en_cours'

  const changer = (id: string, valeur: ValeurSignalEau) => {
    // Image collée dans un texte (data URL) : refusée ici, comme le feraient les routes du lien ; rien n'est gardé.
    if (typeof valeur === 'string' && reponseSignatureOuPhoto(id, valeur)) {
      setRefus((r) => ({ ...r, [id]: true }))
      return
    }
    setRefus((r) => (r[id] ? { ...r, [id]: false } : r))
    setAnnulation('repos')
    const suivantes: Record<string, ValeurSignalEau> = { ...valeurs }
    if (reponseVideSignalEau(valeur)) delete suivantes[id]
    else suivantes[id] = valeur
    setValeurs(suivantes)
    setEffacement('repos')
    // Une réponse que la partie copiée a lue ou donnée, changée après la copie (arbitrages 40 et 43) : sa signature
    // importée est retirée (elle signera à nouveau). « Fait à », « Le », une réponse masquée qui le reste : rien.
    if (copie?.signature === 'importee' && contenuSigneChange(copie.partie, valeurs, suivantes)) {
      setSignatures((s) => ({ ...s, [copie.partie]: null }))
      setCopie({ ...copie, signature: 'retiree' })
    }
    garder(suivantes, etape)
  }

  const allerEtape = (e: number) => {
    setEtape(e)
    setEcran('etapes')
    setNouveau(null)
    setEffacement('repos')
    setAnnulation('repos')
    // L'étape est gardée sans toucher à la date de modification ; sans constat enregistré, rien n'est créé.
    setStockageRefuse(!enregistrerEtapeConstatDde(jeton, e))
    enHaut()
  }
  const allerAccueil = () => {
    setEcran('accueil')
    setEffacement('repos')
    enHaut()
  }

  // Nouveau constat pour cette origine : des réponses de départ, sans lien ni signature ; la preuve reste. `annule` :
  // le lien de l'ancien constat, que la personne vient de faire annuler ; lui seul est oublié de l'appareil.
  const demarrer = (k: OrigineSignalEau, annule: LienBrouillonConstatDde | null = null) => {
    const v = choisirOrigineSignalEau(initiales(), k)
    if (annule) oublierLienConstatDde(jeton, annule.id)
    poserLien(null)
    setCopie(null)
    setValeurs(v)
    setSignatures({})
    setRefus({})
    setEtape(0)
    setEcran('etapes')
    setNouveau(null)
    setEffacement('repos')
    garder(v, 0)
    enHaut()
  }
  const choisirOrigine = (k: OrigineSignalEau) => {
    if (origine) setNouveau(k)
    else demarrer(k)
  }

  const effacer = () => {
    // Le constat de ce QR code seulement ; le modèle, qui n'est pas une donnée de la personne, reste en mémoire.
    const complet = effacerConstatDde(jeton)
    poserLien(null)
    setCopie(null)
    setValeurs(initiales())
    setSignatures({})
    setRefus({})
    setEtape(0)
    setEcran('accueil')
    setNouveau(null)
    setStockageRefuse(false)
    setEffacement(complet ? 'fait' : 'incomplet')
    setEffacements((n) => n + 1)
    setPreuveGardee(null)
    onEfface()
    enHaut()
  }

  const bouton = (variante: string) => parEspaces(styles.btn, variante)
  const annulerEffacement = () => {
    rendreFocus.current = 'effacer'
    setEffacement('repos')
  }
  // La question reçoit le focus à son ouverture : son texte est lu, sans annonce en double.
  const blocEffacement = effacement === 'question' ? (
    <div
      ref={questionEffacer} tabIndex={-1} role="group" aria-labelledby={`${idBase}-effacer`}
      aria-describedby={lien ? `${idBase}-effacer-lien` : undefined} className={parEspaces(styles.box, styles.warn)}
    >
      <p id={`${idBase}-effacer`}>{T.effacement.question}</p>
      {lien && <p id={`${idBase}-effacer-lien`}>{T.lien.effacementAnnule}</p>}
      <div className={styles.row2}>
        <button type="button" className={bouton(styles.danger)} disabled={annulationEnCours} onClick={() => { void annulerLienPuis(effacer) }}>
          {T.effacement.confirmer}
        </button>
        <button type="button" className={bouton(styles.ghost)} disabled={annulationEnCours} onClick={annulerEffacement}>{T.effacement.annuler}</button>
      </div>
      {annulationEnCours && <p role="status" className={parEspaces(styles.small, styles.muted)}>{T.lien.annulation}</p>}
    </div>
  ) : (
    <button ref={boutonEffacer} type="button" className={parEspaces(styles.link, styles.del)} onClick={() => setEffacement('question')}>{T.effacement.bouton}</button>
  )

  // Le logo du cabinet est au-dessus de l'outil (page) : la mention sur son rôle l'accompagne sur chaque écran.
  const annonces = (
    <>
      {logoAffiche && <p data-mention-logo className={styles.mention}>{remplir(T.entete.mentionLogo, jetons)}</p>}
      {effacement === 'fait' && <p role="status" className={parEspaces(styles.box, styles.ok)}>{T.effacement.fait}</p>}
      {effacement === 'incomplet' && <p role="alert" className={parEspaces(styles.box, styles.red)}>{T.effacement.incomplet}</p>}
      {stockageRefuse && <p role="status" className={parEspaces(styles.box, styles.warn)}>{T.erreurs.enregistrement}</p>}
      {/* Lien de la copie encore en cours, ou annulé depuis ; un autre lien créé ensuite : la note n'a plus lieu d'être. */}
      {copie?.signature === 'retiree' && !signatures[copie.partie] && (lien === null || lien.id === copie.id) && (
        <p role="status" className={parEspaces(styles.box, styles.warn)}>
          {noteSignatureARefaire(copie.parRetrait ? 'signatureRetireeParVous' : 'signatureRetiree', copie.partie, copie.role, cabinetNom, lien?.expireLe ?? null, nouveauLienPossible)}
        </p>
      )}
      {typeof annulation === 'object' && (
        <p role="alert" className={parEspaces(styles.box, styles.warn)}>
          {remplir(T.lien.annulationEchouee, { echeance: dateHeureLienSignalEau(annulation.echec) })}
        </p>
      )}
    </>
  )

  const racine = (contenu: ReactNode, barre: ReactNode = null) => (
    <CadreSignalEauQr habillage={habillage} barre={barre}>
      {annonces}
      {contenu}
    </CadreSignalEauQr>
  )

  if (ecran === 'accueil') {
    const preRempli = remplir(adresseImmeuble.trim() ? T.aide.preRempli.immeubleEtCabinet : T.aide.preRempli.cabinetSeul, jetons)
    const dateSinistre = typeof valeurs.s_date === 'string' && valeurs.s_date ? dateFrSignalEau(valeurs.s_date) : ''
    return racine(
      <>
        <button type="button" className={parEspaces(styles.link, styles.back)} onClick={onRetour}>
          <span aria-hidden="true">‹ </span>{retour === 'confirmation' ? T.aide.retour : T.aide.retourSignalement}
        </button>
        <div className={styles.hero}>
          {GOUTTE_SIGNALEAU}
          <h2 ref={titre} tabIndex={-1} className={styles.heroTitre}>{T.accueil.titre} <em>{T.accueil.titreAccent}</em></h2>
          <p>{T.accueil.intro}</p>
        </div>
        {origine && (
          <div className={parEspaces(styles.card, styles.acc)}>
            <p><b>{dateSinistre ? remplir(T.accueil.enCoursDate, { date: dateSinistre }) : T.accueil.enCours}</b></p>
            <div className={styles.stack}>
              <button type="button" className={bouton(styles.primary)} onClick={() => allerEtape(etape)}>{T.accueil.reprendre}</button>
              {blocEffacement}
            </div>
          </div>
        )}
        <h3>{T.accueil.etapesTitre}</h3>
        <ol className={styles.num}>
          {T.accueil.etapes.map((e) => <li key={e.titre}><b>{e.titre}</b>{remplir(e.texte, jetons)}</li>)}
        </ol>
        <h3>{T.accueil.origineTitre}</h3>
        <div className={styles.origin}>
          {ORDRE_ORIGINES.map((k) => (
            <button
              key={k} type="button" onClick={() => choisirOrigine(k)}
              ref={(element) => { boutonsOrigine.current[k] = element }}
            >
              {ICONES[k]}{ORIGINES_SIGNALEAU[k].titre}
            </button>
          ))}
        </div>
        {nouveau && (
          <div
            ref={questionNouveau} tabIndex={-1} role="group" aria-labelledby={`${idBase}-nouveau`}
            aria-describedby={parEspaces(`${idBase}-nouveau-question`, `${idBase}-nouveau-avertissement`, lien ? `${idBase}-nouveau-lien` : undefined)}
            className={parEspaces(styles.card, styles.acc)}
          >
            <h3 id={`${idBase}-nouveau`}>{T.nouveau.titre}</h3>
            <p id={`${idBase}-nouveau-question`} className={styles.sub}>{T.nouveau.question}</p>
            <div className={styles.stack}>
              <button type="button" className={bouton(styles.primary)} disabled={annulationEnCours} onClick={() => allerEtape(etape)}>
                {T.nouveau.continuer}
              </button>
              <button
                type="button" className={bouton(styles.ghost)} disabled={annulationEnCours}
                onClick={() => { void annulerLienPuis((annule) => demarrer(nouveau, annule)) }}
              >
                {T.nouveau.commencer}
              </button>
              <p id={`${idBase}-nouveau-avertissement`} className={parEspaces(styles.small, styles.muted)}>{T.nouveau.avertissement}</p>
              {lien && <p id={`${idBase}-nouveau-lien`} className={parEspaces(styles.small, styles.muted)}>{T.lien.effacementAnnule}</p>}
              {annulationEnCours && <p role="status" className={parEspaces(styles.small, styles.muted)}>{T.lien.annulation}</p>}
              <button
                type="button" className={bouton(styles.ghost)} disabled={annulationEnCours}
                onClick={() => { rendreFocus.current = nouveau; setNouveau(null) }}
              >
                {T.nouveau.annuler}
              </button>
            </div>
          </div>
        )}
        {T.sections.map((section) => (
          <div key={section.titre} className={styles.card}>
            <h3>{section.titre}</h3>
            {section.paragraphes.map((p) => <p key={p}>{remplir(p, { ...jetons, preRempli })}</p>)}
          </div>
        ))}
        <p className={styles.foot}>{remplir(T.aide.mentionFinale, jetons)}</p>
      </>,
    )
  }

  const courante = etapes[etape]
  const autre: PartieSignalEau = partieAutre(valeurs)
  const premiereAutre = etapes.findIndex((e) => e.partie === autre)
  const apresAutre = premiereAutre + etapes.filter((e) => e.partie === autre).length
  // Première étape de l'autre partie : ce que la personne peut en faire ; le lien n'est cité que s'il existe ou peut être créé.
  const lienPossible = lien !== null || nouveauLienPossible
  const autrePartie = T.etapes.autrePartie[`${origine === 'communes' ? 'cabinet' : 'personne'}${lienPossible ? '' : 'SansLien'}`]
  // Dernière étape de la partie du résident (demande du 11/12/2026) : le lien de l'autre partie se crée à la fin du
  // constat ; rappelé seulement quand il peut encore l'être.
  const derniereResident = etapes.reduce((dernier, e, i) => (e.partie !== undefined && e.partie !== autre ? i : dernier), -1)
  const lienEnFin = lien === null && nouveauLienPossible && etape === derniereResident
  const notes = origine && origine !== 'inconnu' ? T.signatures[origine] : null
  const derniere = etape === DERNIERE
  // Copie de la réponse du lien en cours, pour son écran : signature importée encore là, retirée (ou effacée à l'écran
  // des signatures), ou non importée (version antérieure) ; aucune copie de ce lien.
  const copieDuLien = copiePourLien(copie, lien, signatures)

  const barre = (
    <div className={styles.bar}>
      <div className={parEspaces(styles.barIn, derniere && styles.seul)}>
        <button type="button" className={bouton(styles.ghost)} onClick={() => (etape === 0 ? allerAccueil() : allerEtape(etape - 1))}>{T.etapes.precedent}</button>
        {!derniere && <button type="button" className={bouton(styles.primary)} onClick={() => allerEtape(etape + 1)}>{T.etapes.suivant}</button>}
      </div>
    </div>
  )

  return racine(
    <>
      <EtapeSignalEauQr
        etapes={etapes} etape={etape} valeurs={valeurs} idBase={idBase} refus={refus} onChange={changer} onAller={allerEtape} refTitre={titre}
        avantChamps={etape === premiereAutre && (
          <div className={parEspaces(styles.card, styles.acc)}>
            <p className={styles.small}>{remplir(autrePartie, jetons)}</p>
            <button type="button" className={bouton(styles.ghost)} onClick={() => allerEtape(apresAutre)}>{remplir(T.etapes.passer, { n: apresAutre + 1 })}</button>
          </div>
        )}
      />
      {lienEnFin && (
        <div className={parEspaces(styles.card, styles.acc)}>
          <p className={styles.small}>{remplir(T.etapes.lienEnFin[origine === 'communes' ? 'cabinet' : 'personne'], { ...jetons, bouton: T.lien.ouvrir })}</p>
        </div>
      )}
      {courante.cle === 'sign' && (
        <>
          <p className={parEspaces(styles.small, styles.muted)}>{T.signature.aide}</p>
          {(['A', 'B'] as const).map((partie) => {
            // Signature reçue par le lien (audit du lot 2, M2) : la zone la montre sans pouvoir la changer ; elle se retire.
            const recue = signatureRecueIntacte(copie, signatures) && copie.partie === partie ? copie : null
            return (
              <div key={partie} className={styles.sigbox}>
                <SignatureConstatDdeQr
                  partie={partie} signee={Boolean(signatures[partie])} image={signatures[partie] ?? null}
                  onChange={(image) => setSignatures((s) => ({ ...s, [partie]: image }))}
                  recue={recue ? {
                    etat: T.lien.signatureRecue, retirer: T.lien.retirerSignature,
                    onRetirer: () => {
                      setSignatures((s) => ({ ...s, [partie]: null }))
                      setCopie({ ...recue, signature: 'retiree', parRetrait: true })
                    },
                  } : undefined}
                />
                {notes && !recue && <small>{remplir(notes[partie], jetons)}</small>}
              </div>
            )
          })}
        </>
      )}
      {courante.cle === 'recap' && (
        <>
          <RecapSignalEauQr etapes={etapes} valeurs={valeurs} signatures={signatures} onModifier={allerEtape} />
          <FinSignalEauQr
            etapes={etapes} valeurs={valeurs} signatures={signatures} cabinetNom={cabinetNom} preuve={preuve} lienActif={lienActif} devisActif={devisActif}
            lien={lien} onLien={changerLien} onReponse={reprendrePartie} dernierSuivi={dernierSuivi} copie={copieDuLien}
          />
        </>
      )}
      {blocEffacement}
    </>,
    barre,
  )
}
