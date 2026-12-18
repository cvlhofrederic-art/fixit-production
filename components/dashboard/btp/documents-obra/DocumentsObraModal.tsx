'use client'

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Download, Eye, FileText, Image as IconeImage, Loader2, Trash2, Upload } from 'lucide-react'
import {
  CATEGORIES_DOCUMENT_OBRA,
  LIBELLES_CATEGORIE_OBRA,
  TAILLE_MAX_DOCUMENT_OBRA,
  TITRE_MAX_OBRA,
  TYPES_DOCUMENT_OBRA,
  documentsParCategorie,
  tailleDocumentObra,
  titreParDefautObra,
  type CategorieDocumentObra,
  type DocumentObraEcran,
} from '@/lib/btp/documents-obra'
import { dateCourte } from '../espace-salarie/ListeDocuments'
import { deposerDocumentObra, listerDocumentsObra, ouvrirDocumentObra, retirerDocumentObra, telechargerDocumentObra } from './api-documents-obra'
import { messageDocumentsObra } from './messages'

// Fenêtre « Documents pour l'équipe » d'une obra (18/12/2026), ouverte depuis l'écran Obras par la gestion (comptes qui
// modifient les obras) : matériaux à acheter, planning, fiches techniques et mode d'emploi, autres documents. L'équipe
// affectée à l'obra les retrouve dans l'appli Vitfix Equipa, en ouvrant l'obra. Le serveur refait tous les contrôles
// (app/api/btp/documents-obra). Montée seulement quand elle est ouverte.

const ACCEPTES = Object.keys(TYPES_DOCUMENT_OBRA).join(',')

export interface ObraDocuments {
  id: string
  titre: string
}

export function DocumentsObraModal({ obra, isPt, onClose }: { obra: ObraDocuments; isPt: boolean; onClose: () => void }) {
  const id = useId()
  const [documents, setDocuments] = useState<DocumentObraEcran[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [aRetirer, setARetirer] = useState<DocumentObraEcran | null>(null)
  const [enCours, setEnCours] = useState<string | null>(null)
  const [categorie, setCategorie] = useState<CategorieDocumentObra>(CATEGORIES_DOCUMENT_OBRA[0])
  const [titre, setTitre] = useState('')
  const [fichier, setFichier] = useState<File | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const champFichier = useRef<HTMLInputElement>(null)
  const langue = isPt ? 'pt' : 'fr'

  const appliquer = useCallback((resultat: Awaited<ReturnType<typeof listerDocumentsObra>>) => {
    if (!resultat.ok) { setErreur(resultat.code); return }
    if (!resultat.disponible) { setErreur('migration_requise'); return }
    setErreur(null)
    setDocuments(resultat.documents)
  }, [])
  const charger = useCallback(() => listerDocumentsObra(obra.id).then(appliquer), [obra.id, appliquer])

  // Chargement à l'ouverture ; une réponse arrivée après la fermeture de la fenêtre est ignorée.
  useEffect(() => {
    let actif = true
    void listerDocumentsObra(obra.id).then(resultat => { if (actif) appliquer(resultat) })
    return () => { actif = false }
  }, [obra.id, appliquer])

  // Échap ferme d'abord la confirmation de retrait, puis la fenêtre.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (aRetirer) setARetirer(null)
      else onClose()
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [onClose, aRetirer])

  const ouvrir = async (document: DocumentObraEcran, telecharger: boolean) => {
    setEnCours(document.id)
    const resultat = await (telecharger ? telechargerDocumentObra(document.id) : ouvrirDocumentObra(document.id))
    setEnCours(null)
    if (!resultat.ok) toast.error(messageDocumentsObra(resultat.code, isPt))
  }

  const retirer = async (document: DocumentObraEcran) => {
    setARetirer(null)
    const resultat = await retirerDocumentObra(document.id)
    if (!resultat.ok) { toast.error(messageDocumentsObra(resultat.code, isPt)); return }
    toast.success(isPt ? 'Documento removido.' : 'Document retiré.')
    setDocuments(liste => (liste ?? []).filter(d => d.id !== document.id))
  }

  const envoyer = async (e: FormEvent) => {
    e.preventDefault()
    if (!fichier) { toast.error(messageDocumentsObra('fichier_manquant', isPt)); return }
    if (fichier.size > TAILLE_MAX_DOCUMENT_OBRA) { toast.error(messageDocumentsObra('fichier_trop_lourd', isPt)); return }
    setEnvoi(true)
    const resultat = await deposerDocumentObra({ chantierId: obra.id, categorie, fichier, titre, isPt })
    setEnvoi(false)
    if (!resultat.ok) { toast.error(messageDocumentsObra(resultat.code, isPt)); return }
    toast.success(isPt ? 'Documento enviado.' : 'Document envoyé.')
    setTitre('')
    setFichier(null)
    if (champFichier.current) champFichier.current.value = ''
    setDocuments(liste => [resultat.document, ...(liste ?? [])])
  }

  const titreId = `${id}-titre`

  let contenu
  if (erreur) {
    contenu = (
      <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>{messageDocumentsObra(erreur, isPt)}</span>
        {erreur !== 'migration_requise' && (
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void charger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        )}
      </div>
    )
  } else if (documents === null) {
    contenu = <div style={{ padding: 24, textAlign: 'center' }}><Loader2 size={20} className="animate-spin" style={{ display: 'inline-block', color: '#999' }} /></div>
  } else {
    const groupes = documentsParCategorie(documents)
    contenu = (
      <>
        {groupes.length === 0 && (
          <p style={{ fontSize: 13, color: '#888', margin: '.25rem 0' }}>
            {isPt ? 'Ainda nenhum documento para esta obra.' : 'Aucun document pour ce chantier pour l’instant.'}
          </p>
        )}
        {groupes.map(groupe => (
          <section key={groupe.categorie} aria-labelledby={`${id}-${groupe.categorie}`}>
            <div id={`${id}-${groupe.categorie}`} className="v5-st" style={{ marginBottom: '.25rem' }}>{LIBELLES_CATEGORIE_OBRA[groupe.categorie][langue]}</div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {groupe.documents.map(document => {
                const occupe = enCours === document.id
                return (
                  <li key={document.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '.6rem 0', borderBottom: '1px solid #EEE', flexWrap: 'wrap' }}>
                    <span aria-hidden="true" style={{ color: '#888', display: 'flex' }}>
                      {document.typeMime === 'application/pdf' ? <FileText size={18} /> : <IconeImage size={18} />}
                    </span>
                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, wordBreak: 'break-word' }}>{document.titre}</div>
                      <div style={{ fontSize: 11, color: '#888' }}>
                        {`${isPt ? 'Adicionado a' : 'Ajouté le'} ${dateCourte(document.creeLe, isPt)} · ${tailleDocumentObra(document.taille, isPt)}`}
                      </div>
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
                      <button type="button" className="v5-btn v5-btn-sm v5-btn-d" disabled={occupe} onClick={() => setARetirer(document)}
                        aria-label={`${isPt ? 'Remover' : 'Retirer'} ${document.titre}`} title={isPt ? 'Remover' : 'Retirer'}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        <div style={{ borderTop: '1px solid #E8E8E8', marginTop: '.75rem', paddingTop: '.75rem' }}>
          <div className="v5-st" style={{ marginBottom: '.5rem' }}>{isPt ? 'Adicionar um documento' : 'Ajouter un document'}</div>
          <form onSubmit={(e) => { void envoyer(e) }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <div>
                <label className="v5-fl" htmlFor={`${id}-categorie`}>{isPt ? 'Tipo de documento' : 'Type de document'}</label>
                <select id={`${id}-categorie`} className="v5-fi" value={categorie} onChange={e => setCategorie(e.target.value as CategorieDocumentObra)}>
                  {CATEGORIES_DOCUMENT_OBRA.map(c => <option key={c} value={c}>{LIBELLES_CATEGORIE_OBRA[c][langue]}</option>)}
                </select>
              </div>
              <div>
                <label className="v5-fl" htmlFor={`${id}-titre-document`}>{isPt ? 'Título (opcional)' : 'Titre (facultatif)'}</label>
                <input id={`${id}-titre-document`} className="v5-fi" value={titre} maxLength={TITRE_MAX_OBRA} onChange={e => setTitre(e.target.value)}
                  placeholder={fichier ? titreParDefautObra(fichier.name, categorie, isPt) : (isPt ? 'Por omissão: o nome do ficheiro' : 'Par défaut : le nom du fichier')} />
              </div>
            </div>
            <div>
              <label className="v5-fl" htmlFor={`${id}-fichier`}>
                {isPt ? 'Ficheiro (PDF, JPG, PNG ou WEBP, 10 MB no máximo)' : 'Fichier (PDF, JPG, PNG ou WEBP, 10 Mo au maximum)'}
              </label>
              <input id={`${id}-fichier`} ref={champFichier} className="v5-fi" type="file" accept={ACCEPTES}
                onChange={e => setFichier(e.target.files?.[0] ?? null)} />
            </div>
            <div>
              <button type="submit" className="v5-btn v5-btn-p" disabled={envoi || !fichier} aria-busy={envoi}>
                <Upload size={13} /> {envoi ? (isPt ? 'A enviar…' : 'Envoi…') : (isPt ? 'Enviar à equipa' : 'Envoyer à l’équipe')}
              </button>
            </div>
          </form>
        </div>
      </>
    )
  }

  return (
    // Pas de fermeture au clic à côté : un fichier choisi dans le formulaire serait perdu. ✕ ou Échap.
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="v5-card fen-carte" role="dialog" aria-modal="true" aria-labelledby={titreId}
        style={{ width: '100%', maxWidth: 640, maxHeight: '90vh', overflowY: 'auto', padding: 0 }}>
        <div style={{ padding: '.75rem 1.25rem', borderBottom: '1px solid #E8E8E8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span id={titreId} className="fen-rapide-titre" style={{ fontWeight: 600, fontSize: 14 }}>
            {isPt ? `Documentos para a equipa: ${obra.titre}` : `Documents pour l’équipe : ${obra.titre}`}
          </span>
          <button type="button" className="v5-btn v5-btn-sm" onClick={onClose} aria-label={isPt ? 'Fechar' : 'Fermer'}>✕</button>
        </div>
        <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ fontSize: 12, color: '#666', margin: 0 }}>
            {isPt
              ? 'Materiais a comprar, planeamento, fichas técnicas e modo de utilização: a equipa afeta a esta obra encontra-os na aplicação Vitfix Equipa, ao abrir a obra.'
              : 'Matériaux à acheter, planning, fiches techniques et mode d’emploi : l’équipe affectée à ce chantier les retrouve dans l’appli Vitfix Equipa, en ouvrant le chantier.'}
          </p>
          {contenu}
        </div>
      </div>

      {/* Confirmation du retrait : « Annuler » ou Échap (pas de clic à côté, comme la fenêtre). */}
      {aRetirer && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 51, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="v5-card fen-carte" role="alertdialog" aria-modal="true" aria-label={isPt ? 'Confirmar a remoção' : 'Confirmer le retrait'} style={{ maxWidth: 420, padding: 0 }}>
            <div style={{ padding: '1rem 1.25rem', fontSize: 13 }}>
              {isPt
                ? `Remover « ${aRetirer.titre} »? A equipa deixa de o ver. Esta ação é definitiva.`
                : `Retirer « ${aRetirer.titre} » ? L’équipe ne le verra plus. Cette action est définitive.`}
            </div>
            <div style={{ padding: '.75rem 1.25rem', borderTop: '1px solid #E8E8E8', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="v5-btn" onClick={() => setARetirer(null)}>{isPt ? 'Cancelar' : 'Annuler'}</button>
              <button type="button" className="v5-btn v5-btn-d" onClick={() => { void retirer(aRetirer) }}>{isPt ? 'Remover' : 'Retirer'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
