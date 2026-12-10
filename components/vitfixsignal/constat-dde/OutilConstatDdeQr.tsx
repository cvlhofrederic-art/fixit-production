'use client'

// ── Vitfix Signal — constat amiable dégât des eaux : l'outil (BROUILLON soumis pour accord) ──────────────────────
//
// Décision du 07/12/2026. Ouvert depuis la proposition de l'écran de confirmation (ou depuis la carte « constat en
// cours » de la page du QR code), DANS la page : aucune adresse nouvelle ne porte le jeton ni le numéro du signalement.
// Trois temps : les explications (page d'aide), les questions du modèle étape par étape, puis le document — le modèle
// d'origine rempli, créé dans le navigateur (lib/vitfixsignal/constat-dde/pdf.ts), sans le logo du cabinet.
// Conditions tenues ici (relecture juridique du 07/12/2026, section 5) et gardées par les tests :
//   - RIEN n'est envoyé : ce composant n'appelle jamais le serveur ; le modèle et le code sont chargés avant, dès que la
//     proposition s'affiche (chargementConstatDde.ts) ; si ce chargement avait échoué, le seul appel possible ici est le
//     même fichier statique, sans donnée ;
//   - les réponses sont enregistrées sur l'appareil seulement (stockage.ts), un constat par QR code, gardées 30 jours
//     au plus après la dernière MODIFICATION d'une réponse (changer d'étape ou reprendre ne repousse rien) ;
//     « Effacer mes réponses » (le constat de ce QR code) est présent à chaque étape et après la création du
//     document ; les signatures restent dans la page ouverte ; le modèle du constat, qui n'est pas une donnée de la
//     personne, reste en mémoire après l'effacement : créer un nouveau document n'émet toujours aucune requête ;
//   - une réponse plus longue que sa case du modèle est coupée dans le document : l'écran du document nomme ces
//     questions, pour que la personne raccourcisse ou complète à la main ;
//   - le titre de l'écran reçoit le focus à l'ouverture de l'outil et à chaque changement d'étape (lecteurs d'écran,
//     clavier) ; après « Retirer ma réponse », le focus va au premier choix de la question ;
//   - rien n'est pré-coché ; une réponse à choix peut être retirée (« Retirer ma réponse ») ;
//   - aucune valeur saisie ne passe dans la console, un message d'erreur, un attribut ou un nom de fichier : les
//     erreurs sont attrapées et montrées à l'écran par un texte fixe ;
//   - la mention sur le rôle du cabinet accompagne son logo (affiché par la page quand le cabinet l'a accordé) sur
//     chaque écran de l'outil : sous le titre des explications, sous la carte des questions et du document.
// Composants et classes du module (Carte, Bouton, Champ, ChoixCartes, Encadre) : aucune apparence nouvelle.
// Textes : propositions à valider (lib/vitfixsignal/constat-dde/textes.ts).

import { useEffect, useId, useRef, useState } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Bouton, Carte, Champ, ChoixCartes, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_LIEN_QR, CLASSES_SAISIE_QR, POLICE_TITRE_QR } from '@/components/vitfixsignal/apparence'
import SignatureConstatDdeQr from '@/components/vitfixsignal/constat-dde/SignatureConstatDdeQr'
import {
  ETAPES_CONSTAT_DDE, PARTIES_CONSTAT_DDE, casesConstatDde, champVisibleConstatDde, libelleQuestionConstatDde, texteConstatDde,
  valeursInitialesConstatDde, type ChampConstatDde, type ValeurConstatDde, type ValeursConstatDde,
} from '@/lib/vitfixsignal/constat-dde/formulaire'
import { chargerModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'
import { NOM_FICHIER_CONSTAT_DDE, remplirConstatDde, type SignaturesConstatDde } from '@/lib/vitfixsignal/constat-dde/pdf'
import {
  effacerConstatDde, enregistrerBrouillonConstatDde, enregistrerEtapeConstatDde, lireBrouillonConstatDde,
} from '@/lib/vitfixsignal/constat-dde/stockage'
import { JOURS_ANNONCES_CONSTAT_DDE, TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

export interface PropsOutilConstatDdeQr {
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
}

type Phase = 'aide' | 'questions' | 'document'
type EtatDocument =
  | { etat: 'attente' } | { etat: 'creation' } | { etat: 'pret'; url: string; coupes: readonly string[] }
  | { etat: 'erreur'; cause: 'modele' | 'creation' }

// « outline-none » : le titre reçoit le focus par programme (jamais par la touche Tab), comme le titre de l'espace.
const CLASSES_TITRE = `${POLICE_TITRE_QR} font-black tracking-[-0.03em] text-xl text-[#0D0D0D] outline-none md:text-2xl`
const DERNIERE_ETAPE = ETAPES_CONSTAT_DDE.length - 1

/** Type de saisie et clavier du téléphone d'un champ de texte. */
const ATTRIBUTS: Record<'texte' | 'date' | 'tel' | 'email', React.InputHTMLAttributes<HTMLInputElement>> = {
  texte: { type: 'text' },
  date: { type: 'date' },
  tel: { type: 'tel', inputMode: 'tel' },
  email: { type: 'email', inputMode: 'email' },
}

interface PropsChampOutil {
  champ: ChampConstatDde
  id: string
  valeurs: ValeursConstatDde
  onChange: (cle: string, valeur: ValeurConstatDde) => void
}

/** Une question de l'outil : texte, choix unique (retirable) ou cases à cocher. Les identifiants portent la clé du champ, jamais une valeur. */
function ChampOutil({ champ, id, valeurs, onChange }: Readonly<PropsChampOutil>) {
  if (champ.type === 'choix') {
    const valeur = texteConstatDde(valeurs, champ.cle)
    // Le lien disparaît avec la réponse : le focus va d'abord au premier choix de la question, pour ne pas se perdre.
    const retirer = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.parentElement?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus()
      onChange(champ.cle, '')
    }
    return (
      <div>
        <ChoixCartes
          nom={id}
          legende={champ.libelle}
          options={champ.options.map((o) => ({ valeur: o.valeur, libelle: o.libelle }))}
          valeur={valeur}
          onChange={(v) => onChange(champ.cle, v)}
        />
        {valeur !== '' && (
          <button type="button" className={CLASSES_LIEN_QR} aria-label={`${T.etapes.retirerReponse} : ${champ.libelle}`} onClick={retirer}>
            {T.etapes.retirerReponse}
          </button>
        )}
      </div>
    )
  }
  if (champ.type === 'cases') {
    const cochees = casesConstatDde(valeurs, champ.cle)
    const basculer = (option: string, coche: boolean) =>
      onChange(champ.cle, champ.options.map((o) => o.valeur).filter((o) => (o === option ? coche : cochees.includes(o))))
    return (
      <fieldset className="space-y-2">
        <legend className="mb-1 text-base font-semibold text-[#0D0D0D]">{champ.libelle}</legend>
        <ul className="space-y-1 rounded-xl border border-[#EFEFEF] bg-white p-2">
          {champ.options.map((o) => (
            <li key={o.valeur}>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-base text-[#0D0D0D] hover:bg-[#FAFAFA]">
                <input
                  type="checkbox" name={`${id}-${o.valeur}`} checked={cochees.includes(o.valeur)}
                  onChange={(e) => basculer(o.valeur, e.target.checked)} className="h-5 w-5 shrink-0 accent-[#0D0D0D]"
                />
                <span className="min-w-0">{o.libelle}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    )
  }
  const valeur = texteConstatDde(valeurs, champ.cle)
  const commun = {
    id, name: champ.cle, value: valeur, maxLength: champ.max, autoComplete: champ.auto ?? 'off',
    'aria-describedby': champ.aide ? `${id}-aide` : undefined, className: CLASSES_SAISIE_QR,
  }
  return (
    <Champ id={id} etiquette={champ.libelle} aide={champ.aide} question>
      {champ.type === 'zone'
        ? <textarea {...commun} rows={2} className={`${CLASSES_SAISIE_QR} resize-y`} onChange={(e) => onChange(champ.cle, e.target.value)} />
        : <input {...commun} {...ATTRIBUTS[champ.type]} onChange={(e) => onChange(champ.cle, e.target.value)} />}
    </Champ>
  )
}

export default function OutilConstatDdeQr({
  jeton, cabinetNom, cabinetAdresse, adresseImmeuble, logoAffiche, retour, onRetour, onEfface,
}: Readonly<PropsOutilConstatDdeQr>) {
  const idBase = useId()
  const jetons = { cabinet: cabinetNom, jours: JOURS_ANNONCES_CONSTAT_DDE }
  // Lu une fois, à l'ouverture : l'outil n'est rendu que dans le navigateur (jamais par le serveur).
  const [brouillon] = useState(() => lireBrouillonConstatDde(jeton))
  const initiales = () => valeursInitialesConstatDde({ adresseImmeuble, cabinetNom, cabinetAdresse })
  const [valeurs, setValeurs] = useState<ValeursConstatDde>(() => (brouillon?.valeurs as ValeursConstatDde | undefined) ?? initiales())
  const [etape, setEtape] = useState(() => Math.min(brouillon?.etape ?? 0, DERNIERE_ETAPE))
  const [phase, setPhase] = useState<Phase>('aide')
  const [enCours, setEnCours] = useState(brouillon !== null)
  const [signatures, setSignatures] = useState<SignaturesConstatDde>({})
  const [stockageRefuse, setStockageRefuse] = useState(false)
  const [effacement, setEffacement] = useState<'repos' | 'question' | 'fait' | 'incomplet'>('repos')
  const [doc, setDocument] = useState<EtatDocument>({ etat: 'attente' })
  const urlDocument = useRef<string | null>(null)
  const titre = useRef<HTMLHeadingElement | null>(null)

  // Le titre de l'écran reçoit le focus à l'ouverture de l'outil (proposition, « Reprendre ») et à chaque changement
  // d'écran ou d'étape : un lecteur d'écran l'annonce, et le clavier repart du haut de l'écran.
  useEffect(() => {
    titre.current?.focus()
  }, [phase, etape])

  const libererDocument = () => {
    if (urlDocument.current) URL.revokeObjectURL(urlDocument.current)
    urlDocument.current = null
  }
  // Le document créé ne survit pas à l'écran qui l'a créé.
  useEffect(() => libererDocument, [])

  const enHaut = () => window.scrollTo({ top: 0 })
  // Une réponse modifiée : c'est elle, et elle seule, qui date le constat (30 jours au plus après elle).
  const garder = (v: ValeursConstatDde, e: number) => {
    setStockageRefuse(!enregistrerBrouillonConstatDde({ jeton, etape: e, valeurs: v }))
    setEnCours(true)
  }
  const changer = (cle: string, valeur: ValeurConstatDde) => {
    const suivantes = { ...valeurs }
    if (valeur === '' || (Array.isArray(valeur) && valeur.length === 0)) delete suivantes[cle]
    else suivantes[cle] = valeur
    setValeurs(suivantes)
    setEffacement('repos')
    garder(suivantes, etape)
  }
  const allerEtape = (e: number) => {
    setEtape(e)
    setPhase('questions')
    setEffacement('repos')
    // L'étape est gardée sans toucher à la date de modification ; sans réponse modifiée, rien n'est enregistré.
    setStockageRefuse(!enregistrerEtapeConstatDde(jeton, e))
    enHaut()
  }

  const effacer = () => {
    // Le constat de ce QR code seulement ; le modèle, qui n'est pas une donnée de la personne, reste en mémoire.
    const complet = effacerConstatDde(jeton)
    libererDocument()
    setValeurs(initiales())
    setSignatures({})
    setEtape(0)
    setPhase('aide')
    setEnCours(false)
    setStockageRefuse(false)
    setDocument({ etat: 'attente' })
    setEffacement(complet ? 'fait' : 'incomplet')
    onEfface()
    enHaut()
  }

  const creerDocument = async () => {
    libererDocument()
    setPhase('document')
    setDocument({ etat: 'creation' })
    enHaut()
    let modele: ArrayBuffer
    try {
      modele = await chargerModeleConstatDde()
    } catch {
      // Texte fixe à l'écran ; l'erreur d'origine n'est ni affichée ni journalisée.
      return setDocument({ etat: 'erreur', cause: 'modele' })
    }
    try {
      const { octets, coupes } = await remplirConstatDde(modele, valeurs, signatures)
      const url = URL.createObjectURL(new Blob([octets as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }))
      urlDocument.current = url
      setDocument({ etat: 'pret', url, coupes })
    } catch {
      // Même règle : aucune valeur saisie ne sort de la page par un message d'erreur.
      setDocument({ etat: 'erreur', cause: 'creation' })
    }
  }

  const blocEffacement = (
    <div className="mt-6 border-t border-[#EFEFEF] pt-4">
      {effacement === 'question' ? (
        <Encadre ton="avertissement" role="alert">
          <p>{T.effacement.question}</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Bouton variante="danger" onClick={effacer}>{T.effacement.confirmer}</Bouton>
            <Bouton variante="secondaire" onClick={() => setEffacement('repos')}>{T.effacement.annuler}</Bouton>
          </div>
        </Encadre>
      ) : (
        <button type="button" className={CLASSES_LIEN_QR} onClick={() => setEffacement('question')}>{T.effacement.bouton}</button>
      )}
    </div>
  )
  const annonces = (
    <>
      {effacement === 'fait' && <Encadre ton="succes" role="status" className="mb-4">{T.effacement.fait}</Encadre>}
      {effacement === 'incomplet' && <Encadre ton="erreur" role="alert" className="mb-4">{T.effacement.incomplet}</Encadre>}
      {stockageRefuse && <Encadre ton="avertissement" role="status" className="mb-4">{T.erreurs.enregistrement}</Encadre>}
    </>
  )

  // Le logo du cabinet est au-dessus de chaque écran de l'outil : la mention sur son rôle l'accompagne partout.
  const mentionLogo = (marge: string) =>
    logoAffiche && <p data-mention-logo className={`${marge} text-sm text-[#555555]`}>{remplir(T.aide.mentionLogo, jetons)}</p>

  if (phase === 'aide') {
    const preRempli = remplir(adresseImmeuble.trim() ? T.aide.preRempli.immeubleEtCabinet : T.aide.preRempli.cabinetSeul, jetons)
    return (
      <div>
        <Bouton variante="discret" icone="retour" onClick={onRetour}>{retour === 'confirmation' ? T.aide.retour : T.aide.retourSignalement}</Bouton>
        <h2 ref={titre} tabIndex={-1} className={`${CLASSES_TITRE} mb-4 mt-3`}>{T.aide.titre}</h2>
        {mentionLogo('mb-4')}
        {annonces}
        <Carte>
          <div className="space-y-5">
            {T.aide.sections.map((section) => (
              <section key={section.titre}>
                <h3 className="text-base font-semibold text-[#0D0D0D]">{section.titre}</h3>
                {section.paragraphes.map((p) => (
                  <p key={p} className="mt-1 text-base text-[#333333]">{remplir(p, { ...jetons, preRempli })}</p>
                ))}
              </section>
            ))}
          </div>
          <div className="mt-5">
            <Bouton variante="principal" icone="documents" onClick={() => allerEtape(etape)}>{enCours ? T.aide.reprendre : T.aide.commencer}</Bouton>
          </div>
          {enCours && blocEffacement}
        </Carte>
        <p className="mt-4 text-sm text-[#555555]">{remplir(T.aide.mentionFinale, jetons)}</p>
      </div>
    )
  }

  if (phase === 'document') {
    return (
      <div>
        <h2 ref={titre} tabIndex={-1} className={`${CLASSES_TITRE} mb-4`}>{T.document.titre}</h2>
        {annonces}
        <Carte>
          <p className="text-base text-[#333333]">{T.document.intro}</p>
          <div className="mt-4 space-y-4" aria-live="polite">
            {doc.etat === 'creation' && <p role="status" className="text-base text-[#555555]">{T.document.enCours}</p>}
            {doc.etat === 'erreur' && (
              <Encadre ton="erreur" role="alert">
                <p>{doc.cause === 'modele' ? T.erreurs.modele : T.erreurs.creation}</p>
                <div className="mt-3"><Bouton variante="secondaire" icone="actualiser" onClick={() => { void creerDocument() }}>{T.erreurs.reessayer}</Bouton></div>
              </Encadre>
            )}
            {doc.etat === 'pret' && (
              <>
                <Encadre ton="succes" role="status">{T.document.pret}</Encadre>
                {doc.coupes.length > 0 && (
                  <Encadre ton="avertissement" role="alert">
                    {remplir(T.document.coupes, { liste: doc.coupes.map((cle) => `« ${libelleQuestionConstatDde(cle)} »`).join(', ') })}
                  </Encadre>
                )}
                <Bouton variante="principal" icone="documents" href={doc.url} download={NOM_FICHIER_CONSTAT_DDE}>{T.document.telecharger}</Bouton>
                <p className="text-base text-[#333333]">{remplir(T.document.transmettre, jetons)}</p>
                <p className="text-base font-semibold text-[#0D0D0D]">{T.document.apresTransmission}</p>
              </>
            )}
          </div>
          <div className="mt-5">
            <Bouton variante="secondaire" icone="retour" disabled={doc.etat === 'creation'} onClick={() => { libererDocument(); setDocument({ etat: 'attente' }); allerEtape(DERNIERE_ETAPE) }}>
              {T.document.modifier}
            </Bouton>
          </div>
          {blocEffacement}
        </Carte>
        {mentionLogo('mt-4')}
      </div>
    )
  }

  const courante = ETAPES_CONSTAT_DDE[etape]
  return (
    <div>
      <p className="text-sm text-[#555555]">{remplir(T.etapes.progression, { n: etape + 1, total: ETAPES_CONSTAT_DDE.length })}</p>
      <h2 ref={titre} tabIndex={-1} className={`${CLASSES_TITRE} mb-4 mt-1`}>{courante.titre}</h2>
      {annonces}
      <Carte>
        {courante.intro && <p className="mb-4 text-base text-[#333333]">{courante.intro}</p>}
        {etape === 0 && <p className="mb-4 text-sm text-[#555555]">{T.etapes.facultatif}</p>}
        <div className="space-y-6">
          {courante.champs.filter((c) => champVisibleConstatDde(c, valeurs)).map((champ) => (
            <ChampOutil key={champ.cle} champ={champ} id={`${idBase}-${champ.cle}`} valeurs={valeurs} onChange={changer} />
          ))}
          {courante.signatures && (
            <>
              <p className="text-sm text-[#555555]">{T.signature.aide}</p>
              {PARTIES_CONSTAT_DDE.map((partie) => (
                <SignatureConstatDdeQr
                  key={partie} partie={partie} signee={Boolean(signatures[partie])} image={signatures[partie] ?? null}
                  onChange={(image) => setSignatures((s) => ({ ...s, [partie]: image }))}
                />
              ))}
            </>
          )}
        </div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-between">
          {etape === 0
            ? <Bouton variante="secondaire" icone="retour" onClick={() => { setPhase('aide'); enHaut() }}>{T.etapes.retourAide}</Bouton>
            : <Bouton variante="secondaire" icone="retour" onClick={() => allerEtape(etape - 1)}>{T.etapes.precedent}</Bouton>}
          {etape === DERNIERE_ETAPE
            ? <Bouton variante="principal" icone="documents" onClick={() => { void creerDocument() }}>{T.etapes.versDocument}</Bouton>
            : <Bouton variante="principal" onClick={() => allerEtape(etape + 1)}>{T.etapes.suivant}</Bouton>}
        </div>
        {blocEffacement}
      </Carte>
      {mentionLogo('mt-4')}
    </div>
  )
}
