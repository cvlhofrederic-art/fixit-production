'use client'

import { useId, useRef, type FormEvent } from 'react'
import { Upload } from 'lucide-react'
import { useDepotDocument } from '@/hooks/dashboard/useDocumentsSalarie'
import { LIBELLES_CATEGORIE, TYPES_DOCUMENT, type CategorieDocument, type DocumentSalarieEcran } from '@/lib/btp/documents-salaries'

// Formulaire de dépôt d'un document dans la fiche d'un salarié. La gestion choisit la catégorie (fiche de paie par défaut,
// mois précédent proposé) ; le salarié n'envoie qu'un justificatif. Le serveur refait tous les contrôles.

const ACCEPTES = Object.keys(TYPES_DOCUMENT).join(',')

interface Props {
  membreId: string
  isPt: boolean
  categories: readonly CategorieDocument[]
  onDepose: (document: DocumentSalarieEcran) => void
  libelleBouton: string
}

export function FormulaireDepot({ membreId, isPt, categories, onDepose, libelleBouton }: Props) {
  const id = useId()
  const { categorie, setCategorie, mois, setMois, titre, setTitre, fichier, setFichier, enEnvoi, envoyer } = useDepotDocument({ membreId, categories, isPt, onDepose })
  const champFichier = useRef<HTMLInputElement>(null)

  const soumettre = async (e: FormEvent) => {
    e.preventDefault()
    const { ok } = await envoyer()
    if (ok && champFichier.current) champFichier.current.value = ''
  }

  return (
    <form onSubmit={(e) => { void soumettre(e) }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        {categories.length > 1 && (
          <div>
            <label className="v5-fl" htmlFor={`${id}-categorie`}>{isPt ? 'Tipo de documento' : 'Type de document'}</label>
            <select id={`${id}-categorie`} className="v5-fi" value={categorie} onChange={e => setCategorie(e.target.value as CategorieDocument)}>
              {categories.map(c => <option key={c} value={c}>{LIBELLES_CATEGORIE[c][isPt ? 'pt' : 'fr']}</option>)}
            </select>
          </div>
        )}
        {categorie === 'fiche_paie' && (
          <div>
            <label className="v5-fl" htmlFor={`${id}-mois`}>{isPt ? 'Mês' : 'Mois'}</label>
            <input id={`${id}-mois`} className="v5-fi" type="month" value={mois} onChange={e => setMois(e.target.value)} required />
          </div>
        )}
        <div>
          <label className="v5-fl" htmlFor={`${id}-titre`}>{isPt ? 'Título (opcional)' : 'Titre (facultatif)'}</label>
          <input id={`${id}-titre`} className="v5-fi" value={titre} maxLength={120} onChange={e => setTitre(e.target.value)}
            placeholder={LIBELLES_CATEGORIE[categorie][isPt ? 'pt' : 'fr']} />
        </div>
      </div>
      <div>
        <label className="v5-fl" htmlFor={`${id}-fichier`}>{isPt ? 'Ficheiro (PDF ou fotografia, 10 MB no máximo)' : 'Fichier (PDF ou photo, 10 Mo au maximum)'}</label>
        <input id={`${id}-fichier`} ref={champFichier} className="v5-fi" type="file" accept={ACCEPTES}
          onChange={e => setFichier(e.target.files?.[0] ?? null)} />
      </div>
      <div>
        <button type="submit" className="v5-btn v5-btn-p" disabled={enEnvoi || !fichier} aria-busy={enEnvoi}>
          <Upload size={13} /> {enEnvoi ? (isPt ? 'A enviar…' : 'Envoi…') : libelleBouton}
        </button>
      </div>
    </form>
  )
}
