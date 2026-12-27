'use client'

import { useEffect, useRef, type ChangeEvent, type RefObject } from 'react'
import Image from 'next/image'
import { Bath, Building, Camera, House, RotateCcw, Sofa, Sparkles, X, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import type { AnalyseDuDictionnaire } from '@/hooks/dashboard/useDictionnaireMateriaux'
import { DESCRIPTION_MAX, DESCRIPTION_MIN } from '@/lib/dictionnaire-materiaux/ia/analyse'
import { PHOTOS_MAX } from '@/lib/dictionnaire-materiaux/ia/photos'
import { classes, COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { apostropheDroite } from '../commun/formats'
import { LARGEUR_TELEPHONE } from '../commun/largeurs'
import { montrerLArrivee } from '../commun/montrerLeDetail'
import { entrerLigne } from '../commun/mouvement'
import type { Teinte } from './apparences'
import { useDicionario } from './contexte'
import { ReponseDeLIA } from './ReponseDeLIA'

const COTE_VIGNETTE = 72

interface Idee { icone: LucideIcon; teinte: Teinte; pt: readonly [titre: string, texte: string]; fr: readonly [titre: string, texte: string] }

/** Descriptions toutes faites : elles montrent ce qu'il est utile de dire. */
const IDEES: readonly Idee[] = [
  {
    icone: House, teinte: 't',
    pt: ['Terraço com água a pingar', 'Terraço por cima de uma garagem com água a pingar no teto depois de chover. Revestimento cerâmico antigo.'],
    fr: ['Terrasse qui fuit', "Terrasse au-dessus d'un garage, l'eau goutte du plafond après la pluie. Ancien carrelage."],
  },
  {
    icone: Sofa, teinte: 'v',
    pt: ['Bolor no teto', 'Bolor preto no canto do teto do quarto, sempre no mesmo sítio. Sem extrator.'],
    fr: ['Moisissure au plafond', "Moisissure noire dans l'angle du plafond de la chambre, toujours au même endroit. Pas d'extracteur."],
  },
  {
    icone: Building, teinte: 'a',
    pt: ['Fissuras na fachada', 'Fachada pintada com fissuras e humidade no interior quando chove.'],
    fr: ['Fissures en façade', "Façade peinte avec des fissures et de l'humidité à l'intérieur quand il pleut."],
  },
  {
    icone: Bath, teinte: 'p',
    pt: ['Duche com fuga', 'Silicone preto e descolado à volta da base de duche.'],
    fr: ['Douche qui fuit', 'Silicone noir et décollé autour du receveur de douche.'],
  },
]

/** Description du problème et photos, puis la conversation avec l'IA. */
export function DescriptionALIA({ conversation }: Readonly<{ conversation: AnalyseDuDictionnaire }>) {
  const { isPt, libelles } = useDicionario()
  const { tours, brouillon, setBrouillon, enPreparation, enCours, annonce, recommencer } = conversation
  const zone = useRef<HTMLTextAreaElement>(null)
  const fil = useRef<HTMLDivElement>(null)
  // Une réponse arrive (et non : on revient d'une fiche) : elle vient à l'écran.
  const dejaMontres = useRef(tours.length)
  useEffect(() => {
    const reponse = tours.length > dejaMontres.current && fil.current?.lastElementChild
    dejaMontres.current = tours.length
    if (!reponse) return
    montrerLArrivee(reponse)
    reponse.querySelectorAll<HTMLElement>('.dm-rh,.dm-ol>li,.dm-l>li,.dm-bx').forEach((ligne, i) => entrerLigne(ligne, 40 + i * 38))
  }, [tours.length])

  const questionner = (question: string) => {
    setBrouillon((texte) => `${[texte.trim(), question].filter(Boolean).join(' ')} `.slice(0, DESCRIPTION_MAX))
    zone.current?.focus()
  }
  const reprendre = (texte: string) => {
    setBrouillon(texte)
    // Au téléphone, le clavier cacherait le texte qui vient de s'écrire.
    if (window.innerWidth > LARGEUR_TELEPHONE) zone.current?.focus()
  }
  return (
    <article className="card dm-ia">
      <div className="card-h">
        <h2 className="card-t">{isPt ? 'Descreva a situação no local' : 'Décrivez la situation sur place'}</h2>
        {tours.length > 0 && <button type="button" className="btn btn-sm" disabled={enCours} onClick={recommencer}><RotateCcw className="i" aria-hidden="true" />{libelles.nouvelleConversation}</button>}
      </div>
      <div className="dm-chat" ref={fil}>
        {tours.length === 0 && (
          <div className="dm-id">
            {IDEES.map(({ icone, teinte, pt, fr }) => {
              const [titre, texte] = isPt ? pt : fr
              const choisie = brouillon === texte
              return (
                <button key={titre} type="button" className={classes(`dm-idb tom tom-${teinte}`, choisie && 'on')} aria-pressed={choisie} onClick={() => reprendre(texte)}>
                  <Tuile icone={icone} teinte={teinte} /><span>{titre}</span>
                </button>
              )
            })}
          </div>
        )}
        {tours.flatMap((tour) => [
          <div key={`${tour.cle}-question`} className="dm-msg eu">
            <span className="ax-sr">{libelles.vous}</span>
            <p style={{ whiteSpace: 'pre-line', ...COUPER }}>{tour.description}</p>
            {tour.photos.length > 0 && <div className="dm-ft">{tour.photos.map((photo, i) => <Vignette key={`${tour.cle}-${i}`} photo={photo} numero={i + 1} />)}</div>}
          </div>,
          <ReponseDeLIA key={`${tour.cle}-reponse`} tour={tour} onQuestion={questionner} />,
        ])}
      </div>
      <Redaction conversation={conversation} zone={zone} />
      <output className="ax-sr">{enPreparation > 0 ? libelles.photosEnPreparation : annonce}</output>
    </article>
  )
}

function Vignette({ photo, numero }: Readonly<{ photo: string; numero: number }>) {
  const { libelles } = useDicionario()
  return <Image src={photo} alt={libelles.photoNumero(numero)} width={COTE_VIGNETTE} height={COTE_VIGNETTE} unoptimized />
}

interface RedactionProps {
  conversation: AnalyseDuDictionnaire
  zone: RefObject<HTMLTextAreaElement | null>
}

/** Texte, photos et envoi. Ctrl + Entrée envoie aussi. */
function Redaction({ conversation, zone }: Readonly<RedactionProps>) {
  const { isPt, libelles } = useDicionario()
  const { tours, brouillon, setBrouillon, photos, retirerPhoto, enPreparation, enCours, erreur, rienAEnvoyer, envoyer } = conversation
  const jointes = `${photos.length}/${PHOTOS_MAX} ${isPt ? 'fotos' : 'photos'}`
  const invite = isPt ? 'Descreva o que vê na obra…' : 'Décrivez ce que vous voyez sur le chantier…'
  const occupe = enCours || enPreparation > 0
  // Un bouton jaune répond toujours : sans rien à envoyer, il dit ce qui manque et ramène au texte.
  const analyser = () => {
    if (occupe) return
    const { length } = brouillon.trim()
    if (rienAEnvoyer || (length > 0 && length < DESCRIPTION_MIN)) {
      const manque = isPt ? 'Descreva a situação ou junte fotos' : 'Décrivez la situation ou joignez des photos'
      toast.warning(rienAEnvoyer ? manque : libelles.descriptionTropCourte)
      zone.current?.focus()
      return
    }
    void envoyer()
  }
  return (
    <div className="dm-in">
      <textarea
        ref={zone} rows={3} aria-label={libelles.iaDescription} placeholder={tours.length > 0 ? libelles.iaPlaceholderSuite : invite}
        value={brouillon} maxLength={DESCRIPTION_MAX} onChange={(e) => setBrouillon(e.target.value)}
        // En lecture seule plutôt que désactivé pendant l'analyse : le champ garde le focus.
        readOnly={enCours}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) analyser() }}
      />
      {photos.length > 0 && (
        <div className="dm-ft">
          {photos.map((photo, i) => (
            <span key={`${i}-${photo.length}`}>
              <Vignette photo={photo} numero={i + 1} />
              <button type="button" aria-label={libelles.retirerPhoto(i + 1)} disabled={enCours} onClick={() => retirerPhoto(i)}><X className="i" aria-hidden="true" /></button>
            </span>
          ))}
        </div>
      )}
      <div className="dm-act">
        <JoindreDesPhotos conversation={conversation} />
        <span className="cap">{enPreparation > 0 ? libelles.photosEnPreparation : jointes}</span>
        <button type="button" className="btn btn-y" aria-disabled={occupe} onClick={analyser}>
          <Sparkles className="i" aria-hidden="true" />{enCours ? libelles.analyseEnCours : libelles.analyser}
        </button>
      </div>
      {erreur && <p className="cap" role="alert">{apostropheDroite(erreur)}</p>}
      <p className="cap">{apostropheDroite(libelles.avertissementIA)}</p>
    </div>
  )
}

function JoindreDesPhotos({ conversation: { photos, ajouterPhotos, enPreparation, enCours } }: Readonly<Pick<RedactionProps, 'conversation'>>) {
  const { libelles } = useDicionario()
  const champ = useRef<HTMLInputElement>(null)
  const choisir = ({ target }: ChangeEvent<HTMLInputElement>) => {
    void ajouterPhotos(Array.from(target.files ?? []))
    // Vidé tout de suite : la même photo peut être choisie de nouveau.
    target.value = ''
  }
  return (
    <>
      <button type="button" className="btn btn-sm" disabled={photos.length >= PHOTOS_MAX || enPreparation > 0 || enCours} onClick={() => champ.current?.click()}>
        <Camera className="i" aria-hidden="true" />{libelles.ajouterPhotos}
      </button>
      <input type="file" accept="image/*" multiple hidden ref={champ} aria-label={libelles.ajouterPhotos} onChange={choisir} />
    </>
  )
}
