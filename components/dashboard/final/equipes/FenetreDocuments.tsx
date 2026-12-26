'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Banknote, CalendarDays, Download, Eye, FilePenLine, FileText, FolderOpen, Image as IconeImage, Tag, Trash2, Type, Upload, type LucideIcon } from 'lucide-react'
import { dateCourte } from '@/components/dashboard/btp/espace-salarie/ListeDocuments'
import {
  useDepotDocument, useDocumentsDeLaCible, useOuvertureDocument, useToutTelecharger, type SaisieDepot,
} from '@/hooks/dashboard/useDocumentsSalarie'
import {
  CATEGORIES_ENTREPRISE, CATEGORIES_FICHE, DOSSIER_ENTREPRISE, LIBELLES_CATEGORIE, moisLisible, RUBRIQUES_DOCUMENTS, tailleLisible, TYPES_DOCUMENT,
  type CategorieDocument, type DocumentSalarieEcran,
} from '@/lib/btp/documents-salaries'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Champ } from '../commun/Champ'
import { BoutonAction, Statut, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { Suppression } from '../commun/Suppression'
import type { LigneMembre } from './lignes'
import { Note } from './Note'

interface FenetreDocumentsProps {
  /** Absente : les documents de l'entreprise, lus par tous les salariés. */
  personne?: LigneMembre
  /** Fichier choisi la fois d'avant et pas encore envoyé. */
  reprise?: SaisieDepot
  /** Rend ce qui n'a pas été envoyé, pour le retrouver à la prochaine ouverture. */
  fermer: (enAttente?: SaisieDepot) => void
  /** Prévient l'écran de ce qu'une personne a reçu, à chaque lecture et à chaque changement. */
  noter: (id: string, documents: readonly DocumentSalarieEcran[]) => void
}

type Depot = ReturnType<typeof useDepotDocument>

/** Documents d'une personne, rangés par rubrique, ou ceux de l'entreprise : les lire, en envoyer, en retirer. */
export default function FenetreDocuments({ personne, reprise, fermer, noter }: Readonly<FenetreDocumentsProps>) {
  const isPt = useLocale() === 'pt'
  const cible = personne?.id ?? DOSSIER_ENTREPRISE
  const lecture = useDocumentsDeLaCible(cible, isPt)
  const depot = useDepotDocument({ membreId: cible, categories: personne ? CATEGORIES_FICHE : CATEGORIES_ENTREPRISE, isPt, onDepose: lecture.ajouter, reprise })
  const [sansMois, setSansMois] = useState(false)
  const [aRetirer, setARetirer] = useState<DocumentSalarieEcran>()
  const { documents } = lecture
  useEffect(() => {
    if (documents && cible !== DOSSIER_ENTREPRISE) noter(cible, documents)
  }, [documents, cible, noter])

  if (aRetirer) {
    return (
      <Suppression
        ecran={isPt ? 'Equipas' : 'Équipes'} titre={isPt ? 'Remover documento' : 'Retirer le document'} action={isPt ? 'Remover' : 'Retirer'}
        supprimer={() => lecture.retirer(aRetirer)} fermer={() => setARetirer(undefined)}
      >
        {isPt ? 'Remover' : 'Retirer'} <b>{aRetirer.titre}</b>{isPt ? '? ' : ' ? '}{quiNeLeVerraPlus(personne !== undefined, isPt)}
      </Suppression>
    )
  }

  const envoyer = async () => {
    const resultat = await depot.envoyer()
    setSansMois(!resultat.ok && resultat.raison === 'mois')
  }
  const { categorie, mois, titre, fichier } = depot
  return (
    <Fenetre
      {...enteteDe(personne, isPt)} ecran={isPt ? 'Equipas' : 'Équipes'} large action={fichier ? libelleEnvoi(personne !== undefined, isPt) : undefined}
      valider={envoyer} fermer={() => fermer(fichier ? { categorie, mois, titre, fichier } : undefined)}
    >
      <div className="dc-w">
        {personne && !personne.membre.email && <Note alerte>{SANS_EMAIL[isPt ? 'pt' : 'fr']}</Note>}
        <Contenu lecture={lecture} depot={depot} sansMois={sansMois} personne={personne} demanderRetrait={setARetirer} />
        {personne && <p className="cap">{OU_IL_LES_VOIT[isPt ? 'pt' : 'fr']}</p>}
      </div>
    </Fenetre>
  )
}

const SANS_EMAIL = {
  pt: 'Esta ficha não tem e-mail: o colaborador não verá estes documentos. Indique na ficha o e-mail da sua conta Vitfix.',
  fr: "Cette fiche n'a pas d'e-mail : le collaborateur ne verra pas ces documents. Indiquez dans sa fiche l'e-mail de son compte Vitfix.",
} as const
const OU_IL_LES_VOIT = {
  pt: 'O colaborador vê estes documentos em «A minha área». «Consultado em» aparece quando ele abre o documento.',
  fr: 'Le collaborateur voit ces documents dans « Mon espace salarié ». « Consulté le » apparaît quand il ouvre le document.',
} as const

function enteteDe(personne: LigneMembre | undefined, isPt: boolean) {
  if (personne) return { avatar: <Avatar nom={personne.nom} className="dlg-av" />, titre: `${isPt ? 'Documentos' : 'Documents'} · ${personne.nom}` }
  return { icone: FolderOpen, couleur: 'b' as const, titre: isPt ? 'Documentos da empresa' : "Documents de l'entreprise" }
}
function quiNeLeVerraPlus(duneFiche: boolean, isPt: boolean): string {
  if (isPt) return `${duneFiche ? 'O colaborador deixa de o ver.' : 'Os colaboradores deixam de o ver.'} Esta ação não pode ser anulada.`
  return `${duneFiche ? 'Le collaborateur ne le verra plus.' : 'Les collaborateurs ne le verront plus.'} Cette action est irréversible.`
}
function libelleEnvoi(aUnePersonne: boolean, isPt: boolean): string {
  if (isPt) return aUnePersonne ? 'Enviar ao colaborador' : 'Enviar a todos os colaboradores'
  return aUnePersonne ? 'Envoyer au collaborateur' : 'Envoyer à tous les collaborateurs'
}

// ── Contenu ──────────────────────────────────────────────────────────────────

interface Section {
  id: string
  icone: LucideIcon
  teinte: TeinteTuile
  pt: string
  fr: string
  /** Catégories rangées ici ; toutes pour l'entreprise. */
  categories: readonly CategorieDocument[]
}

const categoriesDe = (id: string) => RUBRIQUES_DOCUMENTS.find((rubrique) => rubrique.id === id)?.categories ?? []
/** Ce que la gestion dépose dans la fiche d'une personne. */
const SECTIONS_FICHE: readonly Section[] = [
  { id: 'paie', icone: Banknote, teinte: 'g', pt: 'Recibos de vencimento', fr: 'Bulletins de salaire', categories: categoriesDe('paie') },
  { id: 'contrat', icone: FilePenLine, teinte: 'a', pt: 'Contrato de trabalho', fr: 'Contrat de travail', categories: categoriesDe('contrat') },
  { id: 'autres', icone: FileText, teinte: 'b', pt: 'Declarações e outros documentos', fr: 'Attestations et autres documents', categories: categoriesDe('autres') },
]
/** Une catégorie sans rubrique se range avec les autres : un document lu se montre toujours. */
const rubriqueDe = (categorie: CategorieDocument) => SECTIONS_FICHE.find(({ categories }) => categories.includes(categorie))?.id ?? 'autres'
/** Ce que la personne a envoyé elle-même : rien à y déposer. */
const SECTION_ENVOYES: Section = { id: 'envoyes', icone: Upload, teinte: 'v', pt: 'Justificativos enviados', fr: 'Justificatifs envoyés', categories: categoriesDe('envoyes') }
const SECTIONS_ENTREPRISE: readonly Section[] = [
  { id: 'entreprise', icone: Eye, teinte: 'b', pt: 'Visíveis por todos os colaboradores', fr: 'Visibles par tous les collaborateurs', categories: CATEGORIES_ENTREPRISE },
]

interface ContenuProps {
  lecture: ReturnType<typeof useDocumentsDeLaCible>
  depot: Depot
  sansMois: boolean
  personne?: LigneMembre
  demanderRetrait: (document: DocumentSalarieEcran) => void
}

function Contenu({ lecture: { documents, erreur, relire }, depot, sansMois, personne, demanderRetrait }: Readonly<ContenuProps>) {
  const isPt = useLocale() === 'pt'
  const ouverture = useOuvertureDocument(isPt)
  if (erreur) {
    return (
      <>
        <Note alerte>{messageDocumentsSalaries(erreur, isPt)}</Note>
        {erreur !== 'migration_requise' && <div className="cb-acoes"><button type="button" className="btn btn-sm" onClick={() => { void relire() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>}
      </>
    )
  }
  if (!documents) return <p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  const envoyes = documents.filter(({ categorie }) => SECTION_ENVOYES.categories.includes(categorie))
  const deposes = documents.filter((document) => !envoyes.includes(document))
  const lignes = { ouverture, demanderRetrait }
  return (
    <>
      {(personne ? SECTIONS_FICHE : SECTIONS_ENTREPRISE).map((section) => (
        <Rubrique
          key={section.id} section={section} {...lignes} depot={depot} sansMois={sansMois}
          documents={personne ? deposes.filter(({ categorie }) => rubriqueDe(categorie) === section.id) : documents}
        />
      ))}
      {personne && envoyes.length > 0 && <Rubrique section={SECTION_ENVOYES} {...lignes} documents={envoyes} />}
      {documents.length > 1 && <ToutTelecharger personne={personne} />}
    </>
  )
}

interface RubriqueProps {
  section: Section
  documents: readonly DocumentSalarieEcran[]
  ouverture: ReturnType<typeof useOuvertureDocument>
  demanderRetrait: (document: DocumentSalarieEcran) => void
  /** Absent : rien ne se dépose dans cette rubrique. */
  depot?: Depot
  sansMois?: boolean
}

function Rubrique({ section, documents, ouverture, demanderRetrait, depot, sansMois = false }: Readonly<RubriqueProps>) {
  const isPt = useLocale() === 'pt'
  const nom = isPt ? section.pt : section.fr
  const liste = documents.length === 0
    ? <p className="cap">{isPt ? 'Nenhum documento' : 'Aucun document'}</p>
    : (
      <ul className="dc-l">
        {documents.map((document) => <LigneDocument key={document.id} document={document} ouverture={ouverture} demanderRetrait={demanderRetrait} />)}
      </ul>
    )
  const enAttente = depot && section.categories.includes(depot.categorie) ? depot.fichier : null
  return (
    <section className="dc-s">
      <div className="dc-h">
        <h3 className="jn-h"><Tuile icone={section.icone} teinte={section.teinte} />{nom}</h3>
        {depot && <ChoixDuFichier depot={depot} section={section} nom={nom} />}
      </div>
      {depot && enAttente ? <FormulaireDepot depot={depot} section={section} fichier={enAttente} sansMois={sansMois}>{liste}</FormulaireDepot> : liste}
    </section>
  )
}

/** Bouton de la rubrique : le navigateur demande le fichier, puis le formulaire d'envoi apparaît dessous. */
function ChoixDuFichier({ depot, section, nom }: Readonly<{ depot: Depot; section: Section; nom: string }>) {
  const isPt = useLocale() === 'pt'
  const champ = useRef<HTMLInputElement>(null)
  const choisir = (fichier?: File) => {
    if (!fichier) return
    if (!section.categories.includes(depot.categorie)) depot.setCategorie(section.categories[0])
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

/** `children` : les documents déjà là, à la suite du formulaire. */
function FormulaireDepot({ depot, section, fichier, sansMois, children }: Readonly<{ depot: Depot; section: Section; fichier: File; sansMois: boolean; children: ReactNode }>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  return (
    <div className="dlg-fields">
      <div className="jn-cx">
        <Tuile icone={fichier.type === 'application/pdf' ? FileText : IconeImage} teinte="b" grande />
        <span className="c2"><b>{fichier.name}</b><small>{tailleLisible(fichier.size, isPt)} · {isPt ? 'ainda não enviado' : 'pas encore envoyé'}</small></span>
        <BoutonAction icone={Trash2} danger libelle={isPt ? 'Não enviar' : 'Ne pas envoyer'} objet={fichier.name} disabled={depot.enEnvoi} onClick={() => depot.setFichier(null)} />
      </div>
      <div className="duo2">
        {section.categories.length > 1 && (
          <Champ
            genre="liste" libelle={isPt ? 'Tipo de documento' : 'Type de document'} icone={Tag} couleur="v" value={depot.categorie}
            onChange={(e) => depot.setCategorie(e.target.value as CategorieDocument)}
          >
            {section.categories.map((categorie) => <option key={categorie} value={categorie}>{LIBELLES_CATEGORIE[categorie][langue]}</option>)}
          </Champ>
        )}
        {depot.categorie === 'fiche_paie' && (
          <Champ
            libelle={isPt ? 'Mês' : 'Mois'} icone={CalendarDays} couleur="b" type="month" required enErreur={sansMois && !depot.mois}
            value={depot.mois} onChange={(e) => depot.setMois(e.target.value)}
          />
        )}
        <Champ
          libelle={isPt ? 'Título (opcional)' : 'Titre (facultatif)'} icone={Type} couleur="a" maxLength={120} autoComplete="off"
          placeholder={LIBELLES_CATEGORIE[depot.categorie][langue]} value={depot.titre} onChange={(e) => depot.setTitre(e.target.value)}
        />
      </div>
      {children}
    </div>
  )
}

/** « Recibo de novembro 2026 » dit déjà « novembro de 2026 ». */
const ditDejaLeMois = (titre: string, mois: string) => {
  const mots = new Set(titre.toLowerCase().split(/[^\p{L}\d]+/u))
  return mois.split(' ').every((mot) => mot === 'de' || mots.has(mot))
}

/** Sur un téléphone, « Consultado em … » garde sa largeur : ce sont les boutons qui passent à la ligne, au lieu de sortir de la fenêtre. */
const AU_MOINS_LE_SUIVI = { minWidth: 'min-content', overflowWrap: 'anywhere' } as const

function LigneDocument({ document, ouverture: { enCours, ouvrir }, demanderRetrait }: Readonly<{ document: DocumentSalarieEcran } & Pick<RubriqueProps, 'ouverture' | 'demanderRetrait'>>) {
  const isPt = useLocale() === 'pt'
  const { titre, categorie, periode, typeMime, creeLe, taille } = document
  const Icone = typeMime === 'application/pdf' ? FileText : IconeImage
  const mois = periode && categorie === 'fiche_paie' ? moisLisible(periode, isPt) : ''
  const details = [
    !ditDejaLeMois(titre, mois) && mois,
    `${isPt ? 'Carregado a' : 'Téléversé le'} ${dateCourte(creeLe, isPt)}`,
    tailleLisible(taille, isPt),
  ].filter(Boolean).join(' · ')
  const bouton = { objet: titre, disabled: enCours === document.id }
  return (
    <li>
      <span className="doc-ic"><Icone className="i" aria-hidden="true" /></span>
      <span className="c2" style={AU_MOINS_LE_SUIVI}><b>{titre}</b><small>{details}</small><Suivi document={document} /></span>
      <div className="oc-acts">
        <BoutonAction icone={Eye} libelle={isPt ? 'Abrir' : 'Ouvrir'} {...bouton} onClick={() => { void ouvrir(document, false) }} />
        <BoutonAction icone={Download} libelle={isPt ? 'Descarregar' : 'Télécharger'} {...bouton} onClick={() => { void ouvrir(document, true) }} />
        <BoutonAction icone={Trash2} danger libelle={isPt ? 'Remover' : 'Retirer'} {...bouton} onClick={() => demanderRetrait(document)} />
      </div>
    </li>
  )
}

/** Dit si la personne a ouvert le document. Un document de l'entreprise n'a pas d'accusé de lecture. */
function Suivi({ document: { membreId, deposeParSalarie, consulteLe } }: Readonly<{ document: DocumentSalarieEcran }>) {
  const isPt = useLocale() === 'pt'
  if (membreId === null) return null
  if (deposeParSalarie) return <Statut ton="info">{isPt ? 'Enviado pelo colaborador' : 'Envoyé par le collaborateur'}</Statut>
  if (consulteLe) return <Statut ton="ok">{isPt ? 'Consultado em' : 'Consulté le'} {dateCourte(consulteLe, isPt)}</Statut>
  return <Statut ton="warn">{isPt ? 'Ainda não consultado' : 'Pas encore consulté'}</Statut>
}

function ToutTelecharger({ personne }: Readonly<{ personne?: LigneMembre }>) {
  const isPt = useLocale() === 'pt'
  const documents = isPt ? 'Documentos' : 'Documents'
  const { disponible, progression, lancer } = useToutTelecharger({
    cibles: [personne?.id ?? DOSSIER_ENTREPRISE], isPt, nomArchive: `${documents}_${personne?.nom ?? (isPt ? 'empresa' : 'entreprise')}`,
  })
  if (!disponible) return null
  const avancement = progression && progression.total > 0 ? ` ${progression.faits}/${progression.total}` : ''
  return (
    <div className="cb-acoes">
      <button type="button" className="btn btn-sm" disabled={progression !== null} aria-busy={progression !== null} onClick={() => { void lancer() }}>
        <Download className="i" aria-hidden="true" />{isPt ? 'Descarregar tudo' : 'Tout télécharger'}{avancement}
      </button>
    </div>
  )
}
