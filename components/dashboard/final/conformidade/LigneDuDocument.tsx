import { useRef, type ChangeEvent } from 'react'
import { BadgeCheck, Calendar, ExternalLink, Eye, Paperclip, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import { BoutonAction, Statut, Tuile } from '../commun/Etiquettes'
import { COULEURS } from '../commun/traces'
import type { Suivi } from './depots'
import { verificationDe, verificationEnMots } from './lecture'
import { libelleDe, LIBELLES, remplissage, validiteEnMots, type Etat, type LigneDocument } from './lignes'
import { repereDe } from './types'

/** Ce qu'on peut faire d'un document. Sans `gestes`, l'écran est en lecture seule. */
export interface Gestes {
  deposer: (id: string, fichier: File) => void
  retirer: (id: string) => void
  dater: (id: string) => void
}

interface LigneProps {
  ligne: LigneDocument
  suivi?: Suivi
  voir: (id: string) => void
  gestes?: Gestes
}

const COULEURS_DES_BARRES: Readonly<Record<Etat, string>> = { valide: COULEURS.g, bientot: COULEURS.a, expire: COULEURS.r, manquant: COULEURS.r }

/** Suivi d'un dépôt fini ; il ne vaut que pour le fichier qui est encore là. */
export const suiviDuFichier = (suivi: Suivi | undefined, ligne: LigneDocument): Suivi | undefined => (
  suivi?.url && !suivi.etape && suivi.url === ligne.fichier?.url ? suivi : undefined)

/** Lecture finie d'un PDF : vérifié, suspect ou non vérifié. Une image n'est jamais lue. */
export function verificationDuFichier(suivi: Suivi | undefined, ligne: LigneDocument, isPt: boolean) {
  const actuel = suiviDuFichier(suivi, ligne)
  return actuel?.pdf ? verificationDe(actuel.lecture, isPt) : undefined
}

/** Une ligne de la liste : le document, sa validité, son état et ses gestes. */
export default function LigneDuDocument({ ligne, suivi, voir, gestes }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  const { id, nom, condition, obligatoire, organisme, police, fichier, etat, lien, conseil } = ligne
  const largeur = remplissage(ligne)
  return (
    <div className="cf-r com-ic" data-document={id}>
      <Tuile {...repereDe(id)} />
      <div className="cf-m" style={COUPER}>
        <b>{nom}</b>
        {obligatoire && <span className="cf-ob">{isPt ? 'Obrigatório' : 'Obligatoire'}</span>}
        {condition && <small>{condition}</small>}
        {(organisme || fichier) && <small>{[organisme, fichier?.nom, police].filter(Boolean).join(' · ')}</small>}
        <small>{validiteEnMots(ligne, isPt)}</small>
        {!lien && conseil && <small>{conseil}</small>}
        <Etape suivi={suivi} ligne={ligne} isPt={isPt} />
        {largeur !== undefined && <span className="cf-bar meter"><i style={{ width: `${largeur}%`, background: COULEURS_DES_BARRES[etat] }} /></span>}
      </div>
      <Statut ton={LIBELLES[etat].ton}>{libelleDe(etat, isPt)}</Statut>
      <div className="cf-a">
        {gestes && <BoutonDeposer ligne={ligne} enCours={!!suivi?.etape} deposer={gestes.deposer} isPt={isPt} />}
        {fichier && <BoutonAction icone={Eye} libelle={isPt ? 'Ver' : 'Voir'} objet={nom} onClick={() => voir(id)} />}
        {fichier && gestes && <BoutonAction icone={Trash2} danger libelle={isPt ? 'Retirar da lista' : 'Retirer de la liste'} objet={nom} onClick={() => gestes.retirer(id)} />}
        {gestes && (!ligne.sansDuree || ligne.echeance) && (
          <BoutonAction icone={Calendar} libelle={isPt ? 'Data de validade' : 'Date de validité'} objet={nom} onClick={() => gestes.dater(id)} />
        )}
        {lien && (
          <a className="btn btn-sm" href={lien} target="_blank" rel="noopener noreferrer" title={conseil} aria-label={`${isPt ? 'Obter' : 'Obtenir'} ${nom}`}>
            {isPt ? 'Obter' : 'Obtenir'}<ExternalLink className="i ext" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  )
}

/** Envoi ou lecture en cours, puis ce que la lecture a donné. */
function Etape({ suivi, ligne, isPt }: Readonly<{ suivi?: Suivi; ligne: LigneDocument; isPt: boolean }>) {
  if (suivi?.etape === 'envoi') return <small role="status">{isPt ? 'A enviar…' : 'Envoi en cours…'}</small>
  if (suivi?.etape === 'lecture') return <small role="status">{isPt ? 'A ler o documento…' : 'Lecture du document…'}</small>
  const verification = verificationDuFichier(suivi, ligne, isPt)
  if (!verification) return null
  const texte = verificationEnMots(verification, isPt)
  if (verification.verdict === 'non verifie') return <small role="status">{texte}</small>
  const verifie = verification.verdict === 'verifie'
  const Icone = verifie ? BadgeCheck : TriangleAlert
  return <small className={verifie ? 'cf-v ok' : 'cf-v suspeito'} role="status"><Icone className="i" aria-hidden="true" />{texte}</small>
}

function BoutonDeposer({ ligne: { id, nom, fichier }, enCours, deposer, isPt }: Readonly<{ ligne: LigneDocument; enCours: boolean; deposer: Gestes['deposer']; isPt: boolean }>) {
  const champ = useRef<HTMLInputElement>(null)
  const choisir = ({ target }: ChangeEvent<HTMLInputElement>) => {
    const [choisi] = target.files ?? []
    if (choisi) deposer(id, choisi)
    // Vidé tout de suite : le même fichier peut être choisi de nouveau.
    target.value = ''
  }
  const premier = isPt ? 'Carregar (PDF ou imagem)' : 'Téléverser (PDF ou image)'
  const suivant = isPt ? 'Substituir (PDF ou imagem)' : 'Remplacer (PDF ou image)'
  const libelle = fichier ? suivant : premier
  return (
    <>
      {/* Pas `disabled` : le bouton garderait le clavier le temps de l'envoi. */}
      <BoutonAction icone={fichier ? RefreshCw : Paperclip} libelle={libelle} objet={nom} aria-disabled={enCours || undefined} onClick={() => { if (!enCours) champ.current?.click() }} />
      {/* Formats que le serveur accepte ; sur iPhone, une photo HEIC est alors convertie en JPEG. */}
      <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden ref={champ} aria-label={`${libelle} ${nom}`} onChange={choisir} />
    </>
  )
}
