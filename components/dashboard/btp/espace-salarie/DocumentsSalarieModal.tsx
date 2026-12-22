'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import {
  CATEGORIES_ENTREPRISE,
  CATEGORIES_FICHE,
  DOSSIER_ENTREPRISE,
  comparerDocuments,
  type DocumentSalarieEcran,
} from '@/lib/btp/documents-salaries'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'
import { listerDocuments, retirerDocument } from './api-documents'
import { BoutonToutTelecharger } from './BoutonToutTelecharger'
import { FormulaireDepot } from './FormulaireDepot'
import { ListeDocuments } from './ListeDocuments'

// Fenêtre « Documents » ouverte depuis l'écran Équipes par la gestion (Complet sur Équipes).
//   - D'un salarié (membre) : déposer ses fiches de paie, son contrat et ses attestations, voir s'il les a ouverts,
//     retirer un document. L'employé les retrouve dans « Mon espace salarié » dès que sa fiche porte l'adresse e-mail
//     de son compte.
//   - De l'entreprise (membre null) : règlement intérieur, sécurité, notes de service, convention collective, déposés une
//     fois et lus par tous les salariés de la société.

export interface MembreDocuments {
  id: string
  prenom: string
  nom: string
  email: string
}

export function DocumentsSalarieModal({ membre, isPt, onClose }: { membre: MembreDocuments | null; isPt: boolean; onClose: () => void }) {
  const cible = membre?.id ?? DOSSIER_ENTREPRISE
  const [documents, setDocuments] = useState<DocumentSalarieEcran[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [aRetirer, setARetirer] = useState<DocumentSalarieEcran | null>(null)

  const appliquer = useCallback((resultat: Awaited<ReturnType<typeof listerDocuments>>) => {
    if (!resultat.ok) { setErreur(resultat.code); return }
    if (!resultat.disponible) { setErreur('migration_requise'); return }
    setErreur(null)
    setDocuments(resultat.documents)
  }, [])
  const charger = useCallback(() => listerDocuments(cible).then(appliquer), [cible, appliquer])

  // Chargement à l'ouverture ; une réponse arrivée après la fermeture de la fenêtre est ignorée.
  useEffect(() => {
    let actif = true
    void listerDocuments(cible).then(resultat => { if (actif) appliquer(resultat) })
    return () => { actif = false }
  }, [cible, appliquer])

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

  const retirer = async (document: DocumentSalarieEcran) => {
    setARetirer(null)
    const resultat = await retirerDocument(document.id)
    if (!resultat.ok) { toast.error(messageDocumentsSalaries(resultat.code, isPt)); return }
    toast.success(isPt ? 'Documento removido.' : 'Document retiré.')
    setDocuments(liste => (liste ?? []).filter(d => d.id !== document.id))
  }

  const nom = membre ? `${membre.prenom} ${membre.nom}`.trim() : ''
  const titreId = `documents-${cible}`
  const titre = membre ? `${isPt ? 'Documentos de' : 'Documents de'} ${nom}` : (isPt ? 'Documentos da empresa' : 'Documents de l’entreprise')

  let contenu
  if (erreur) {
    contenu = (
      <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>{messageDocumentsSalaries(erreur, isPt)}</span>
        {erreur !== 'migration_requise' && (
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void charger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        )}
      </div>
    )
  } else if (documents === null) {
    contenu = <div style={{ padding: 24, textAlign: 'center' }}><Loader2 size={20} className="animate-spin" style={{ display: 'inline-block', color: '#999' }} /></div>
  } else {
    contenu = (
      <>
        {documents.length > 1 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <BoutonToutTelecharger cibles={[cible]} isPt={isPt}
              nomArchive={membre ? `${isPt ? 'Documentos' : 'Documents'}_${nom}` : (isPt ? 'Documentos_empresa' : 'Documents_entreprise')} />
          </div>
        )}
        <ListeDocuments documents={documents} isPt={isPt} vue="gestion" peutRetirer={() => true} onRetirer={setARetirer}
          vide={membre
            ? (isPt ? 'Ainda nenhum documento para este trabalhador.' : 'Aucun document pour ce salarié pour l’instant.')
            : (isPt ? 'Ainda nenhum documento da empresa.' : 'Aucun document de l’entreprise pour l’instant.')} />
        <div style={{ borderTop: '1px solid #E8E8E8', marginTop: '.75rem', paddingTop: '.75rem' }}>
          <div className="v5-st" style={{ marginBottom: '.5rem' }}>{isPt ? 'Adicionar um documento' : 'Ajouter un document'}</div>
          <FormulaireDepot key={cible} membreId={cible} isPt={isPt} categories={membre ? CATEGORIES_FICHE : CATEGORIES_ENTREPRISE}
            libelleBouton={membre
              ? (isPt ? 'Enviar ao trabalhador' : 'Envoyer au salarié')
              : (isPt ? 'Enviar a todos os trabalhadores' : 'Envoyer à tous les salariés')}
            onDepose={(document) => setDocuments(liste => [document, ...(liste ?? [])].sort(comparerDocuments))} />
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
          <span id={titreId} className="fen-rapide-titre" style={{ fontWeight: 600, fontSize: 14 }}>{titre}</span>
          <button type="button" className="v5-btn v5-btn-sm" onClick={onClose} aria-label={isPt ? 'Fechar' : 'Fermer'}>✕</button>
        </div>
        <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', margin: 0 }}>
            {membre
              ? (isPt
                ? `Recibos de vencimento, contrato e declarações: ${membre.prenom || nom} encontra-os na sua área, ao iniciar sessão no Vitfix.`
                : `Fiches de paie, contrat et attestations : ${membre.prenom || nom} les retrouve dans son espace en se connectant à Vitfix.`)
              : (isPt
                ? 'Regulamento interno, segurança, comunicações internas, convenção coletiva: cada trabalhador da empresa encontra-os na sua área, ao iniciar sessão no Vitfix.'
                : 'Règlement intérieur, sécurité, notes de service, convention collective : chaque salarié de la société les retrouve dans son espace en se connectant à Vitfix.')}
          </p>
          {membre && !membre.email.trim() && (
            <div className="v5-al warn">
              {isPt
                ? 'Esta ficha não tem endereço de e-mail: o trabalhador não verá estes documentos. Adicione-o com ✏️ Editar (o mesmo endereço da sua conta Vitfix).'
                : 'Cette fiche n’a pas d’adresse e-mail : le salarié ne verra pas ces documents. Ajoutez-la avec ✏️ Modifier (la même adresse que son compte Vitfix).'}
            </div>
          )}
          {contenu}
        </div>
      </div>

      {/* Confirmation du retrait : « Annuler » ou Échap (pas de clic à côté, comme la fenêtre). */}
      {aRetirer && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 51, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="v5-card fen-carte" role="alertdialog" aria-modal="true" aria-label={isPt ? 'Confirmar a remoção' : 'Confirmer le retrait'} style={{ maxWidth: 420, padding: 0 }}>
            <div style={{ padding: '1rem 1.25rem', fontSize: 13 }}>
              {isPt
                ? `Remover « ${aRetirer.titre} »? ${membre ? 'O trabalhador deixa de o ver.' : 'Os trabalhadores deixam de o ver.'} Esta ação é definitiva.`
                : `Retirer « ${aRetirer.titre} » ? ${membre ? 'Le salarié ne le verra plus.' : 'Les salariés ne le verront plus.'} Cette action est définitive.`}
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
