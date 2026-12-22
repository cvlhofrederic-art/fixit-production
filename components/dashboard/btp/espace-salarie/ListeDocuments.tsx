'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Download, Eye, FileText, Image as IconeImage, Trash2 } from 'lucide-react'
import { moisLisible, tailleLisible, type DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'
import { ouvrirDocument, telechargerDocument } from './api-documents'

// Liste de documents d'un salarié, partagée par son espace (vue « salarié ») et par la fenêtre « Documents » de l'écran
// Équipes (vue « gestion »). Le salarié voit « Nouveau » sur ce qu'il n'a pas encore ouvert ; la gestion voit si
// l'employé l'a ouvert, et ce que l'employé a envoyé lui-même. Un document de l'entreprise (pour tous les salariés) n'a
// ni « Nouveau » ni accusé de lecture. « Télécharger » est le bouton principal : un clic, le fichier est enregistré.

export function dateCourte(iso: string | null, isPt: boolean): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

interface Props {
  documents: readonly DocumentSalarieEcran[]
  isPt: boolean
  vue: 'salarie' | 'gestion'
  /** Le compte peut-il retirer ce document ? Absent : aucun bouton Retirer. */
  peutRetirer?: (document: DocumentSalarieEcran) => boolean
  onRetirer?: (document: DocumentSalarieEcran) => void
  /** Après une ouverture (l'accusé de lecture a pu changer). */
  onOuvert?: (document: DocumentSalarieEcran) => void
  vide: string
}

export function ListeDocuments({ documents, isPt, vue, peutRetirer, onRetirer, onOuvert, vide }: Props) {
  const [enCours, setEnCours] = useState<string | null>(null)

  if (documents.length === 0) return <p style={{ fontSize: 13, color: 'var(--tv-text-mid, #888)', margin: '.25rem 0' }}>{vide}</p>

  const ouvrir = async (document: DocumentSalarieEcran, telecharger: boolean) => {
    setEnCours(document.id)
    const resultat = await (telecharger ? telechargerDocument(document.id) : ouvrirDocument(document.id))
    setEnCours(null)
    if (!resultat.ok) {
      toast.error(messageDocumentsSalaries(resultat.code, isPt))
      return
    }
    onOuvert?.(document)
  }

  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {documents.map(document => {
        const deLEntreprise = document.membreId === null
        const nouveau = vue === 'salarie' && !deLEntreprise && !document.deposeParSalarie && !document.consulteLe
        const details = [
          document.periode && document.categorie === 'fiche_paie' ? moisLisible(document.periode, isPt) : null,
          `${isPt ? 'Adicionado a' : 'Ajouté le'} ${dateCourte(document.creeLe, isPt)}`,
          tailleLisible(document.taille, isPt),
        ].filter(Boolean).join(' · ')
        let suivi: string | null = null
        if (vue === 'gestion') {
          if (deLEntreprise) suivi = isPt ? 'Visível para todos os trabalhadores' : 'Visible par tous les salariés'
          else if (document.deposeParSalarie) suivi = isPt ? 'Enviado pelo trabalhador' : 'Envoyé par le salarié'
          else if (document.consulteLe) suivi = `${isPt ? 'Aberto pelo trabalhador a' : 'Ouvert par le salarié le'} ${dateCourte(document.consulteLe, isPt)}`
          else suivi = isPt ? 'Ainda não aberto pelo trabalhador' : 'Pas encore ouvert par le salarié'
        }
        const occupe = enCours === document.id
        return (
          <li key={document.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '.6rem 0', borderBottom: '1px solid #EEE', flexWrap: 'wrap' }}>
            <span aria-hidden="true" style={{ color: 'var(--tv-text-mid, #888)', display: 'flex' }}>
              {document.typeMime === 'application/pdf' ? <FileText size={18} /> : <IconeImage size={18} />}
            </span>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ wordBreak: 'break-word' }}>{document.titre}</span>
                {nouveau && <span className="v5-badge v5-badge-yellow">{isPt ? 'Novo' : 'Nouveau'}</span>}
              </div>
              <div style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)' }}>{details}</div>
              {suivi && <div style={{ fontSize: 11, color: deLEntreprise || document.consulteLe || document.deposeParSalarie ? 'var(--tv-green, #2E7D32)' : 'var(--tv-text-mid, #999)' }}>{suivi}</div>}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="v5-btn v5-btn-sm v5-btn-p" disabled={occupe} aria-busy={occupe} onClick={() => { void ouvrir(document, true) }}
                aria-label={`${isPt ? 'Descarregar' : 'Télécharger'} ${document.titre}`}>
                <Download size={12} /> {isPt ? 'Descarregar' : 'Télécharger'}
              </button>
              <button type="button" className="v5-btn v5-btn-sm" disabled={occupe} onClick={() => { void ouvrir(document, false) }}
                aria-label={`${isPt ? 'Abrir' : 'Ouvrir'} ${document.titre}`} title={isPt ? 'Abrir' : 'Ouvrir'}>
                <Eye size={12} />
              </button>
              {onRetirer && peutRetirer?.(document) && (
                <button type="button" className="v5-btn v5-btn-sm v5-btn-d" disabled={occupe} onClick={() => onRetirer(document)}
                  aria-label={`${isPt ? 'Remover' : 'Retirer'} ${document.titre}`} title={isPt ? 'Remover' : 'Retirer'}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
