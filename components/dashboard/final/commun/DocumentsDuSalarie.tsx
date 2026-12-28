'use client'

import { useRef, type ReactNode } from 'react'
import { CalendarDays, Download, Eye, FileText, Image as IconeImage, Tag, Trash2, Type, Upload } from 'lucide-react'
import { dateCourte } from '@/components/dashboard/btp/espace-salarie/ListeDocuments'
import type { useDepotDocument, useOuvertureDocument } from '@/hooks/dashboard/useDocumentsSalarie'
import {
  LIBELLES_CATEGORIE, moisLisible, tailleLisible, TYPES_DOCUMENT, type CategorieDocument, type DocumentSalarieEcran,
} from '@/lib/btp/documents-salaries'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from './Champ'
import { BoutonAction, Tuile } from './Etiquettes'

/** Documents d'un salarié : les mêmes lignes et le même envoi dans la fenêtre d'Équipes, côté gestion, et dans « Mon espace ». */

export type Depot = ReturnType<typeof useDepotDocument>

/** « Recibo de novembro 2026 » dit déjà « novembro de 2026 ». */
const ditDejaLeMois = (titre: string, mois: string) => {
  const mots = new Set(titre.toLowerCase().split(/[^\p{L}\d]+/u))
  return mois.split(' ').every((mot) => mot === 'de' || mots.has(mot))
}

/** Sur un téléphone, « Consultado em … » garde sa largeur : ce sont les boutons qui passent à la ligne, au lieu de sortir de la fenêtre. */
const AU_MOINS_LE_SUIVI = { minWidth: 'min-content', overflowWrap: 'anywhere' } as const

interface LigneDocumentProps {
  document: DocumentSalarieEcran
  ouverture: ReturnType<typeof useOuvertureDocument>
  /** Sous le nom : s'il a été ouvert. */
  suivi?: ReactNode
  /** Absent : ce compte ne peut pas retirer ce document. */
  demanderRetrait?: () => void
}

/** Un document du salarié ou de l'entreprise : son nom, sa date, son suivi, et de quoi l'ouvrir, le télécharger ou le retirer. */
export function LigneDocument({ document, ouverture: { enCours, ouvrir }, suivi, demanderRetrait }: Readonly<LigneDocumentProps>) {
  const isPt = useLocale() === 'pt'
  const { titre, categorie, periode, typeMime, creeLe, taille } = document
  const Icone = typeMime === 'application/pdf' ? FileText : IconeImage
  const mois = periode && categorie === 'fiche_paie' ? moisLisible(periode, isPt) : ''
  const details = [
    !ditDejaLeMois(titre, mois) && mois,
    `${isPt ? 'Carregado a' : 'Téléversé le'} ${dateCourte(creeLe, isPt)}`,
    tailleLisible(taille, isPt),
  ].filter(Boolean).join(' · ')
  const occupe = enCours === document.id
  // aria-disabled : grisé par `disabled`, le bouton perdrait le focus à chaque document pris.
  const prendre = (telecharger: boolean) => ({ objet: titre, 'aria-disabled': occupe, onClick: () => { if (!occupe) void ouvrir(document, telecharger) } })
  return (
    <li>
      <span className="doc-ic"><Icone className="i" aria-hidden="true" /></span>
      <span className="c2" style={AU_MOINS_LE_SUIVI}><b>{titre}</b><small>{details}</small>{suivi}</span>
      <div className="oc-acts">
        <BoutonAction icone={Eye} libelle={isPt ? 'Abrir' : 'Ouvrir'} {...prendre(false)} />
        <BoutonAction icone={Download} libelle={isPt ? 'Descarregar' : 'Télécharger'} {...prendre(true)} />
        {demanderRetrait && <BoutonAction icone={Trash2} danger libelle={isPt ? 'Remover' : 'Retirer'} objet={titre} disabled={occupe} onClick={demanderRetrait} />}
      </div>
    </li>
  )
}

/** Bouton de la rubrique : le navigateur demande le fichier, puis le formulaire d'envoi apparaît dessous. */
export function ChoixDuFichier({ depot, categories, nom }: Readonly<{ depot: Depot; categories: readonly CategorieDocument[]; nom: string }>) {
  const isPt = useLocale() === 'pt'
  const champ = useRef<HTMLInputElement>(null)
  const choisir = (fichier?: File) => {
    if (!fichier) return
    if (!categories.includes(depot.categorie)) depot.setCategorie(categories[0])
    depot.setFichier(fichier)
  }
  return (
    <>
      <input
        ref={champ} type="file" hidden accept={Object.keys(TYPES_DOCUMENT).join(',')} aria-label={nom}
        onChange={(e) => {
          choisir(e.target.files?.[0])
          // Vidé : choisir de nouveau le même fichier compte comme un choix.
          e.target.value = ''
        }}
      />
      <button
        type="button" className="btn btn-sm" disabled={depot.enEnvoi} aria-label={`${isPt ? 'Carregar um ficheiro' : 'Téléverser un fichier'} · ${nom}`}
        title={isPt ? 'PDF ou fotografia, 10 MB no máximo' : 'PDF ou photo, 10 Mo au maximum'} onClick={() => champ.current?.click()}
      >
        <Upload className="i" aria-hidden="true" />{isPt ? 'Carregar um ficheiro' : 'Téléverser un fichier'}
      </button>
    </>
  )
}

interface FormulaireDepotProps {
  depot: Depot
  categories: readonly CategorieDocument[]
  /** Fichier choisi, pas encore envoyé. */
  fichier: File
  /** Envoi refusé : une fiche de paie sans son mois. */
  sansMois?: boolean
  /** Hors d'une fenêtre, dans une carte étroite : les champs prennent toute la largeur. */
  enCarte?: boolean
  /** À la suite du formulaire : les documents déjà là, ou le bouton d'envoi. */
  children: ReactNode
}

/** Ce qu'on sait du document à envoyer : son type et son mois s'il y a lieu, un titre facultatif. */
export function FormulaireDepot({ depot, categories, fichier, sansMois = false, enCarte = false, children }: Readonly<FormulaireDepotProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  // readOnly pendant l'envoi : ce qu'on taperait alors ne partirait pas, et la réponse l'effacerait.
  return (
    <div className="dlg-fields">
      <div className="jn-cx">
        <Tuile icone={fichier.type === 'application/pdf' ? FileText : IconeImage} teinte="b" grande />
        <span className="c2"><b>{fichier.name}</b><small>{tailleLisible(fichier.size, isPt)} · {isPt ? 'ainda não enviado' : 'pas encore envoyé'}</small></span>
        <BoutonAction icone={Trash2} danger libelle={isPt ? 'Não enviar' : 'Ne pas envoyer'} objet={fichier.name} disabled={depot.enEnvoi} onClick={() => depot.setFichier(null)} />
      </div>
      <div className={enCarte ? undefined : 'duo2'}>
        {categories.length > 1 && (
          <Champ
            genre="liste" libelle={isPt ? 'Tipo de documento' : 'Type de document'} icone={Tag} couleur="v" value={depot.categorie}
            onChange={(e) => depot.setCategorie(e.target.value as CategorieDocument)}
          >
            {categories.map((categorie) => <option key={categorie} value={categorie}>{LIBELLES_CATEGORIE[categorie][langue]}</option>)}
          </Champ>
        )}
        {depot.categorie === 'fiche_paie' && (
          <Champ
            libelle={isPt ? 'Mês' : 'Mois'} icone={CalendarDays} couleur="b" type="month" required enErreur={sansMois && !depot.mois}
            value={depot.mois} readOnly={depot.enEnvoi} onChange={(e) => depot.setMois(e.target.value)}
          />
        )}
        <Champ
          libelle={isPt ? 'Título (opcional)' : 'Titre (facultatif)'} icone={Type} couleur="a" maxLength={120} autoComplete="off"
          placeholder={LIBELLES_CATEGORIE[depot.categorie][langue]} value={depot.titre} readOnly={depot.enEnvoi} onChange={(e) => depot.setTitre(e.target.value)}
        />
      </div>
      {children}
    </div>
  )
}
