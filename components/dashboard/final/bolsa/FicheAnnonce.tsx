'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { estComplete, type AnnonceLue } from '@/lib/marches/annonces'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, euros } from '../commun/formats'
import { useImageDePhoto } from '../photos/useImageDePhoto'
import { BoutonsDeLAnnonce, EtatDeLAnnonce, Exigences, Reperes, type AnnonceProps } from './CarteAnnonce'
import { annonceurDe, deuxPoints, dire, GENRES, MODES, nomDeCategorie, nomDeLEcran } from './textes'

const URGENCES: Readonly<Record<string, { ton: 'warn' | 'bad'; fr: string; pt: string }>> = {
  urgent: { ton: 'warn', fr: 'Demande urgente', pt: 'Pedido urgente' },
  emergency: { ton: 'bad', fr: 'Urgence', pt: 'Emergência' },
}

/** Qui publie, quand ce n'est ni un particulier ni l'entreprise que dit déjà l'origine de l'annonce. */
const PUBLIEURS: Readonly<Record<string, { fr: string; pt: string }>> = { syndic: { fr: 'Syndic', pt: 'Condomínio' }, entreprise: { fr: 'Entreprise', pt: 'Empresa' } }

/** Tout ce que dit une annonce : la description entière, les photos, les exigences, les places restantes et l'avis de la recherche. */
export function FicheAnnonce({ fermer, ...props }: Readonly<Omit<AnnonceProps, 'isPt'> & { fermer: () => void }>) {
  const isPt = useLocale() === 'pt'
  const { annonce } = props
  const [photo, setPhoto] = useState<number | null>(null)
  // En refermant une photo, le focus revient à sa vignette.
  const [quittee, setQuittee] = useState<number>()
  const refermer = () => {
    setQuittee(photo ?? undefined)
    setPhoto(null)
  }
  const { icone, teinte } = GENRES[annonce.genre]
  return (
    <Fenetre large ecran={nomDeLEcran(isPt)} titre={annonce.titre || ABSENT} icone={icone} couleur={teinte} fermer={fermer}>
      {photo === null
        ? <Contenu {...props} isPt={isPt} quittee={quittee} voirPhoto={setPhoto} />
        : <PhotoEnGrand photos={annonce.photos} rang={photo} choisir={setPhoto} refermer={refermer} isPt={isPt} />}
    </Fenetre>
  )
}

interface ContenuProps extends AnnonceProps {
  /** Photo que l'on vient de refermer. */
  quittee?: number
  voirPhoto: (rang: number) => void
}

function Contenu({ quittee, voirPhoto, ...props }: Readonly<ContenuProps>) {
  const { annonce, isPt } = props
  const { description, resume, note, photos, publieur } = annonce
  const urgence = URGENCES[annonce.urgence]
  const auteur = PUBLIEURS[publieur]
  const lieu = [annonceurDe(annonce, isPt), auteur && dire(auteur, isPt), annonce.ville, nomDeCategorie(annonce.categorie, isPt)].filter(Boolean).join(' · ')
  return (
    <div className="dlg-fields">
      <div className="rc-h">
        <span className="rc-ht"><b>{dire(GENRES[annonce.genre].court, isPt)}</b><small style={couperUnMotLong(lieu)}>{lieu}</small></span>
        {urgence && <Statut ton={urgence.ton}>{dire(urgence, isPt)}</Statut>}
        <EtatDeLAnnonce {...props} />
      </div>
      <Reperes annonce={annonce} isPt={isPt} />
      <Precisions annonce={annonce} isPt={isPt} />
      <Exigences annonce={annonce} isPt={isPt} />
      {resume && <p className="rc-req"><Sparkles className="i" aria-hidden="true" />{`${isPt ? 'Resumo da IA' : "Résumé de l'IA"}${deuxPoints(isPt)} ${resume}`}</p>}
      {note !== null && <p className="cap">{`${isPt ? 'Nota da pesquisa' : 'Note de la recherche'}${deuxPoints(isPt)} ${note}/100`}</p>}
      {/* Les retours à la ligne de l'annonce sont gardés. */}
      <p className="bo-d" style={{ ...COUPER, whiteSpace: 'pre-line' }}>{description || (isPt ? 'Sem descrição.' : 'Aucune description.')}</p>
      {photos.length > 0 && (
        <div className="rl-fotos" role="group" aria-label={isPt ? 'Fotos' : 'Photos'}>
          {photos.map((url, i) => <Vignette key={url} url={url} nom={`${isPt ? 'Foto' : 'Photo'} ${i + 1}`} reprendre={i === quittee} ouvrir={() => voirPhoto(i)} />)}
        </div>
      )}
      <Places annonce={annonce} isPt={isPt} />
      <BoutonsDeLAnnonce {...props} />
    </div>
  )
}

/** Ce que la carte ne montre pas : la fourchette du budget et le mode de travail souhaité. */
function Precisions({ annonce: { budgetMin, budgetMax, mode }, isPt }: Readonly<{ annonce: AnnonceLue; isPt: boolean }>) {
  const souhait = MODES.find(({ id }) => id === mode)
  const budget = budgetMin !== null && budgetMax !== null && budgetMin < budgetMax && `${isPt ? 'Orçamento' : 'Budget'}${deuxPoints(isPt)} ${euros(budgetMin)} – ${euros(budgetMax)}`
  const travail = souhait && `${isPt ? 'Modo de trabalho' : 'Mode de travail'}${deuxPoints(isPt)} ${dire(souhait.nom, isPt).toLowerCase()} (${dire(souhait.detail, isPt)})`
  const phrase = [budget, travail].filter(Boolean).join(' · ')
  return phrase && <p className="cap">{phrase}</p>
}

/** Candidatures reçues sur les places prévues. */
function Places({ annonce, isPt }: Readonly<{ annonce: AnnonceLue; isPt: boolean }>) {
  const { places } = annonce
  if (!places) return null
  const { recues, total } = places
  const plein = isPt ? 'completo' : 'complet'
  const compte = `${isPt ? 'Candidaturas recebidas' : 'Candidatures reçues'}${deuxPoints(isPt)} ${recues}/${total}`
  return (
    <div>
      <p className="cap">{estComplete(annonce) ? `${compte} · ${plein}` : compte}</p>
      <div className="meter-w"><div className="meter"><i style={{ width: `${Math.min(100, (recues / total) * 100)}%` }} /></div></div>
    </div>
  )
}

/** Un bouton remplacé par un autre perd le focus, et Tab sortirait de la fenêtre : celui-ci le prend à sa place. */
function useFocusRepris(reprendre: boolean) {
  const bouton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => { if (reprendre) bouton.current?.focus() }, [reprendre])
  return bouton
}

function Vignette({ url, nom, reprendre, ouvrir }: Readonly<{ url: string; nom: string; reprendre: boolean; ouvrir: () => void }>) {
  const { cadre, contenu } = useImageDePhoto(url, '')
  const bouton = useFocusRepris(reprendre)
  return (
    <button type="button" className="rl-ft" aria-label={nom} ref={bouton} onClick={ouvrir}><span className={`fo-img ${cadre}`}>{contenu}</span></button>
  )
}

interface PhotoEnGrandProps {
  photos: readonly string[]
  rang: number
  choisir: (rang: number) => void
  refermer: () => void
  isPt: boolean
}

function PhotoEnGrand({ photos, rang, choisir, refermer, isPt }: Readonly<PhotoEnGrandProps>) {
  const nombre = photos.length
  const nom = `${isPt ? 'Foto' : 'Photo'} ${rang + 1}/${nombre}`
  const { cadre, contenu } = useImageDePhoto(photos[rang], nom)
  const retour = useFocusRepris(true)
  return (
    <div className="dlg-fields">
      <div className={`fo-img ${cadre}`}>{contenu}</div>
      <div className="bo-a">
        <button type="button" className="btn" ref={retour} onClick={refermer}><ArrowLeft className="i" aria-hidden="true" />{isPt ? 'Voltar ao anúncio' : "Retour à l'annonce"}</button>
        {nombre > 1 && (
          <>
            {/* Après la dernière, la première : aucun des deux boutons ne se grise sous le doigt. */}
            <button type="button" className="btn" onClick={() => choisir((rang + nombre - 1) % nombre)}><ChevronLeft className="i" aria-hidden="true" />{isPt ? 'Anterior' : 'Précédente'}</button>
            <button type="button" className="btn" onClick={() => choisir((rang + 1) % nombre)}>{isPt ? 'Seguinte' : 'Suivante'}<ChevronRight className="i" aria-hidden="true" /></button>
          </>
        )}
        <span className="cap" role="status">{nom}</span>
      </div>
    </div>
  )
}
