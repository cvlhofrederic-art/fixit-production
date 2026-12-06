'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Upload } from 'lucide-react'
import { LIBELLES_CATEGORIE, TAILLE_MAX_DOCUMENT, TYPES_DOCUMENT, type CategorieDocument, type DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'
import { deposerDocument } from './api-documents'

// Formulaire de dépôt d'un document dans la fiche d'un salarié. La gestion choisit la catégorie (fiche de paie par défaut,
// mois précédent proposé) ; le salarié n'envoie qu'un justificatif. Le serveur refait tous les contrôles.

/** Mois précédent celui de `date`, « AAAA-MM » : la fiche de paie qu'on dépose au début d'un mois est celle du mois écoulé. */
export function moisPrecedent(date: Date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth() - 1, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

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
  const [categorie, setCategorie] = useState<CategorieDocument>(categories[0])
  const [mois, setMois] = useState(moisPrecedent)
  const [titre, setTitre] = useState('')
  const [fichier, setFichier] = useState<File | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const champFichier = useRef<HTMLInputElement>(null)

  const envoyer = async (e: FormEvent) => {
    e.preventDefault()
    if (!fichier) { toast.error(messageDocumentsSalaries('fichier_manquant', isPt)); return }
    if (fichier.size > TAILLE_MAX_DOCUMENT) { toast.error(messageDocumentsSalaries('fichier_trop_lourd', isPt)); return }
    if (categorie === 'fiche_paie' && !mois) { toast.error(messageDocumentsSalaries('mois_requis', isPt)); return }
    setEnvoi(true)
    const resultat = await deposerDocument({ membreId, categorie, fichier, titre, mois: categorie === 'fiche_paie' ? mois : undefined, isPt })
    setEnvoi(false)
    if (!resultat.ok) { toast.error(messageDocumentsSalaries(resultat.code, isPt)); return }
    toast.success(isPt ? 'Documento enviado.' : 'Document envoyé.')
    setTitre('')
    setFichier(null)
    if (champFichier.current) champFichier.current.value = ''
    onDepose(resultat.document)
  }

  return (
    <form onSubmit={(e) => { void envoyer(e) }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
        <button type="submit" className="v5-btn v5-btn-p" disabled={envoi || !fichier} aria-busy={envoi}>
          <Upload size={13} /> {envoi ? (isPt ? 'A enviar…' : 'Envoi…') : libelleBouton}
        </button>
      </div>
    </form>
  )
}
