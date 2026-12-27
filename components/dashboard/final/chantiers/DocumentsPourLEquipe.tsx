'use client'

import { useRef, useState } from 'react'
import { Download, Eye, FileText, FileType, Image as Photo, Paperclip, RefreshCw, Trash2, Users } from 'lucide-react'
import { messageDocumentsObra } from '@/components/dashboard/btp/documents-obra/messages'
import { useDocumentsEquipe, type DocumentsEquipe } from '@/components/dashboard/btp/documents-obra/useDocumentsEquipe'
import {
  CATEGORIES_DOCUMENT_OBRA, documentsParCategorie, LIBELLES_CATEGORIE_OBRA, tailleDocumentObra, TITRE_MAX_OBRA, titreParDefautObra, TYPES_DOCUMENT_OBRA,
  type CategorieDocumentObra, type DocumentObraEcran,
} from '@/lib/btp/documents-obra'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Confirmation } from '../commun/Confirmation'
import { BoutonAction, Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { jourMoisAnnee } from '../commun/formats'
import type { FenetreProps } from './FenetresDesChantiers'
import type { LigneChantier } from './lignes'

const ACCEPTES = Object.keys(TYPES_DOCUMENT_OBRA).join(',')
const TEXTES = {
  pt: {
    envoyer: 'Enviar à equipa',
    sansFichier: 'Escolha um ficheiro.',
    aide: 'Materiais a comprar, planeamento, fichas técnicas e modo de utilização: a equipa afeta a esta obra encontra-os na aplicação Vitfix Equipa, ao abrir a obra.',
  },
  fr: {
    envoyer: "Envoyer à l'équipe",
    sansFichier: 'Choisissez un fichier.',
    aide: "Matériaux à acheter, planning, fiches techniques et mode d'emploi : l'équipe affectée à ce chantier les retrouve dans l'appli Vitfix Equipa, en ouvrant le chantier.",
  },
}

/** « Documents pour l'équipe » : ce que les salariés affectés au chantier lisent sur leur téléphone. */
export default function DocumentsPourLEquipe({ chantier, fermer }: Readonly<Pick<FenetreProps, 'fermer'> & { chantier: LigneChantier }>) {
  const isPt = useLocale() === 'pt'
  const equipe = useDocumentsEquipe({ chantierId: chantier.id, isPt })
  const { documents, erreur, fichier } = equipe
  const champFichier = useRef<HTMLInputElement>(null)
  const [sansFichier, setSansFichier] = useState(false)
  const disponible = documents !== null && !erreur
  const textes = TEXTES[isPt ? 'pt' : 'fr']

  const envoyer = async () => {
    setSansFichier(!fichier)
    // Le champ de fichier ne se vide que par le navigateur.
    if (fichier && await equipe.envoyer() && champFichier.current) champFichier.current.value = ''
  }
  return (
    <Fenetre
      ecran={chantier.titre} titre={isPt ? 'Documentos para a equipa' : "Documents pour l'équipe"} icone={Users} couleur="v"
      action={disponible ? textes.envoyer : undefined} fermer={fermer} valider={envoyer}
      erreur={sansFichier ? textes.sansFichier : undefined}
    >
      <div className="dlg-fields">
        <p className="cap">{textes.aide}</p>
        {erreur && <LectureRefusee erreur={erreur} recharger={equipe.recharger} isPt={isPt} />}
        {!erreur && documents === null && <p className="cap" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>}
        {disponible && documents.length === 0 && <p className="cap">{isPt ? 'Ainda nenhum documento para esta obra.' : "Aucun document pour ce chantier pour l'instant."}</p>}
        {disponible && documentsParCategorie(documents).map((groupe) => (
          <div key={groupe.categorie} className="fld">
            <span className="lbl">{LIBELLES_CATEGORIE_OBRA[groupe.categorie][isPt ? 'pt' : 'fr']}</span>
            <ul>{groupe.documents.map((document) => <LigneDocument key={document.id} document={document} equipe={equipe} isPt={isPt} />)}</ul>
          </div>
        ))}
        {disponible && (
          <>
            <Envoi equipe={equipe} isPt={isPt} />
            <Champ
              libelle={isPt ? 'Ficheiro (PDF, JPG, PNG ou WEBP, 10 MB no máximo)' : 'Fichier (PDF, JPG, PNG ou WEBP, 10 Mo au maximum)'} icone={Paperclip} couleur="b"
              type="file" accept={ACCEPTES} ref={champFichier} enErreur={sansFichier}
              onChange={(e) => {
                equipe.setFichier(e.target.files?.[0] ?? null)
                setSansFichier(false)
              }}
            />
          </>
        )}
      </div>
    </Fenetre>
  )
}

function LectureRefusee({ erreur, recharger, isPt }: Readonly<{ erreur: string; recharger: () => Promise<void>; isPt: boolean }>) {
  return (
    <div className="gps-l" role="alert">
      {/* Un serveur qui n'a pas encore ces documents répondra la même chose : rien à réessayer. */}
      {erreur !== 'migration_requise' && (
        <button type="button" className="btn btn-sm" onClick={() => { void recharger() }}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      )}
      <span className="cap">{messageDocumentsObra(erreur, isPt)}</span>
    </div>
  )
}

interface PartieProps { equipe: DocumentsEquipe; isPt: boolean }

/** Ce qu'on sait du document à envoyer ; sans titre, il prend le nom du fichier. */
function Envoi({ equipe: { categorie, setCategorie, titre, setTitre, fichier }, isPt }: Readonly<PartieProps>) {
  const parDefaut = isPt ? 'Por omissão: o nome do ficheiro' : 'Par défaut : le nom du fichier'
  return (
    <div className="duo2">
      <Champ genre="liste" libelle={isPt ? 'Tipo de documento' : 'Type de document'} icone={FileType} couleur="v" value={categorie} onChange={(e) => setCategorie(e.target.value as CategorieDocumentObra)}>
        {CATEGORIES_DOCUMENT_OBRA.map((autre) => <option key={autre} value={autre}>{LIBELLES_CATEGORIE_OBRA[autre][isPt ? 'pt' : 'fr']}</option>)}
      </Champ>
      <Champ
        libelle={isPt ? 'Título (opcional)' : 'Titre (facultatif)'} icone={FileText} couleur="a" maxLength={TITRE_MAX_OBRA} autoComplete="off"
        placeholder={fichier ? titreParDefautObra(fichier.name, categorie, isPt) : parDefaut} value={titre} onChange={(e) => setTitre(e.target.value)}
      />
    </div>
  )
}

function LigneDocument({ document, equipe: { enCours, ouvrir, retirer }, isPt }: Readonly<PartieProps & { document: DocumentObraEcran }>) {
  const [aRetirer, setARetirer] = useState(false)
  const { titre, creeLe, taille, typeMime } = document
  const depot = new Date(creeLe)
  const occupe = enCours === document.id
  const detail = [
    !Number.isNaN(depot.getTime()) && `${isPt ? 'Adicionado a' : 'Ajouté le'} ${jourMoisAnnee(depot)}`, tailleDocumentObra(taille, isPt),
  ].filter(Boolean).join(' · ')
  return (
    <li>
      <div className="jn-cx">
        <Tuile icone={typeMime === 'application/pdf' ? FileText : Photo} teinte="b" />
        <span className="c2"><b>{titre}</b><small className="cap">{detail}</small></span>
        <span className="cf-a">
          <BoutonAction icone={Download} libelle={isPt ? 'Descarregar' : 'Télécharger'} objet={titre} disabled={occupe} onClick={() => { void ouvrir(document, true) }} />
          <BoutonAction icone={Eye} libelle={isPt ? 'Abrir' : 'Ouvrir'} objet={titre} disabled={occupe} onClick={() => { void ouvrir(document, false) }} />
          <BoutonAction icone={Trash2} libelle={isPt ? 'Remover' : 'Retirer'} objet={titre} danger disabled={occupe} aria-expanded={aRetirer} onClick={() => setARetirer(true)} />
        </span>
      </div>
      {aRetirer && (
        <Confirmation
          question={isPt ? `Remover «${titre}»? A equipa deixa de o ver. Esta ação é definitiva.` : `Retirer « ${titre} » ? L'équipe ne le verra plus. Cette action est définitive.`}
          action={isPt ? 'Remover' : 'Retirer'} annuler={() => setARetirer(false)}
          confirmer={async () => { await retirer(document) }}
        />
      )}
    </li>
  )
}
