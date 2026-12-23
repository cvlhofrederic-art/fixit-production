'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { DOSSIER_ENTREPRISE, RUBRIQUES_DOCUMENTS, comparerDocuments, moisLisible, type DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { libelleContrat, libelleRole, messageDocumentsSalaries, type EspaceSalarie } from '@/lib/btp/espace-salarie'
import { droitsDuPays } from '@/lib/btp/droits-salaries'
import { chargerEspaceSalarie, retirerDocument } from './espace-salarie/api-documents'
import { BoutonToutTelecharger } from './espace-salarie/BoutonToutTelecharger'
import { FormulaireDepot } from './espace-salarie/FormulaireDepot'
import { ListeDocuments } from './espace-salarie/ListeDocuments'

// ═══════════════════════════════════════════════════════════════════════════════
// MON ESPACE SALARIÉ (société BTP), 04/12/2026 — demande de Frédéric : « quand c'est eux qui se connectent, ils doivent
// avoir accès à tout ce qui les concerne : fiches de paie, contrat de travail, droits, etc. »
//   - Documents : fiches de paie, contrat et avenants, attestations, que le gérant dépose depuis Équipes › Documents ;
//     l'employé peut envoyer un justificatif (absence, arrêt de travail). Documents de l'entreprise (règlement intérieur,
//     sécurité, notes de service…), déposés une fois pour tous. Chaque document se télécharge en un clic, et tous
//     ensemble par « Tout télécharger » (archive ZIP rangée par rubrique).
//   - Mon contrat : ce que sa fiche employé dit de son poste, de son contrat et de ses horaires (jamais les montants que
//     le gérant saisit pour ses calculs de coût : la fiche de paie fait foi).
//   - Mes heures : ses heures pointées, mois par mois.
//   - Mes droits : les règles générales du droit du travail du pays de la société, article par article.
// Données : GET /api/btp/espace-salarie (société, fiche et droits résolus côté serveur).
// ═══════════════════════════════════════════════════════════════════════════════

type Onglet = 'documents' | 'contrat' | 'heures' | 'droits'

const nombre = (n: number, isPt: boolean) => n.toLocaleString(isPt ? 'pt-PT' : 'fr-FR', { maximumFractionDigits: 2 })

function Ligne({ libelle, valeur }: { libelle: string; valeur: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '.5rem 0', borderBottom: '1px solid #EEE', fontSize: 13, flexWrap: 'wrap' }}>
      <span style={{ color: 'var(--tv-text-secondary, #666)' }}>{libelle}</span>
      <span style={{ fontWeight: 600, textAlign: 'right' }}>{valeur}</span>
    </div>
  )
}

export function EspaceSalarieSection({ onNouveauxChange }: { onNouveauxChange?: (nouveaux: number) => void }) {
  const isPt = useLocale() === 'pt'
  const [espace, setEspace] = useState<EspaceSalarie | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [onglet, setOnglet] = useState<Onglet>('documents')

  const appliquer = useCallback((resultat: Awaited<ReturnType<typeof chargerEspaceSalarie>>) => {
    if (!resultat.ok) { setErreur(resultat.code); return }
    setErreur(null)
    setEspace(resultat.espace)
  }, [])
  const charger = useCallback(() => chargerEspaceSalarie().then(appliquer), [appliquer])

  // Chargement à l'ouverture ; une réponse arrivée après la fermeture de l'écran est ignorée.
  useEffect(() => {
    let actif = true
    void chargerEspaceSalarie().then(resultat => { if (actif) appliquer(resultat) })
    return () => { actif = false }
  }, [appliquer])

  const documents = espace?.documents ?? []
  const nouveaux = documents.filter(d => !d.deposeParSalarie && !d.consulteLe).length
  useEffect(() => { if (espace) onNouveauxChange?.(nouveaux) }, [espace, nouveaux, onNouveauxChange])

  // La première ouverture marque le document comme lu côté serveur : l'écran le suit sans tout recharger.
  const marquerOuvert = (document: DocumentSalarieEcran) => {
    if (document.consulteLe || document.deposeParSalarie || document.membreId === null) return
    const maintenant = new Date().toISOString()
    setEspace(e => e && { ...e, documents: e.documents.map(d => (d.id === document.id ? { ...d, consulteLe: maintenant } : d)) })
  }
  // « Tout télécharger » : le serveur a noté comme reçus tous les documents de sa fiche.
  const marquerToutOuvert = () => {
    const maintenant = new Date().toISOString()
    setEspace(e => e && { ...e, documents: e.documents.map(d => (d.consulteLe || d.deposeParSalarie ? d : { ...d, consulteLe: maintenant })) })
  }

  const retirer = async (document: DocumentSalarieEcran) => {
    const resultat = await retirerDocument(document.id)
    if (!resultat.ok) { toast.error(messageDocumentsSalaries(resultat.code, isPt)); return }
    toast.success(isPt ? 'Justificativo removido.' : 'Justificatif retiré.')
    setEspace(e => e && { ...e, documents: e.documents.filter(d => d.id !== document.id) })
  }

  const droits = useMemo(() => droitsDuPays(espace?.societe.pays ?? (isPt ? 'PT' : 'FR')), [espace?.societe.pays, isPt])

  const titre = (
    <div className="v5-pg-t">
      <h1>{isPt ? 'A minha área' : 'Mon espace salarié'}</h1>
      <p>
        {espace?.societe.nom ? `${espace.societe.nom} · ` : ''}
        {isPt
          ? 'Os seus recibos de vencimento, o seu contrato, os documentos da empresa, as suas horas e os seus direitos'
          : 'Vos fiches de paie, votre contrat, les documents de l’entreprise, vos heures et vos droits'}
      </p>
    </div>
  )

  if (erreur) {
    return (
      <div>
        {titre}
        <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>{messageDocumentsSalaries(erreur, isPt)}</span>
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void charger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        </div>
      </div>
    )
  }
  if (!espace) {
    return (
      <div>
        {titre}
        <div style={{ padding: 40, textAlign: 'center' }}><Loader2 size={24} className="animate-spin" style={{ display: 'inline-block', color: '#999' }} /></div>
      </div>
    )
  }

  const fiche = espace.fiche
  const relie = espace.rattachement === 'relie' && fiche !== null
  const onglets: Array<[Onglet, string]> = [
    ['documents', `${isPt ? 'Documentos' : 'Documents'}${nouveaux > 0 ? ` (${nouveaux})` : ''}`],
    ['contrat', isPt ? 'O meu contrato' : 'Mon contrat'],
    ['heures', isPt ? 'As minhas horas' : 'Mes heures'],
    ['droits', isPt ? 'Os meus direitos' : 'Mes droits'],
  ]

  const nonRelie = (
    <div className="v5-al warn">
      {espace.rattachement === 'ambigu'
        ? (isPt
          ? `Duas fichas de trabalhador têm o seu endereço (${espace.email}). Peça ao seu responsável que deixe só uma em Equipas.`
          : `Deux fiches employé portent votre adresse (${espace.email}). Demandez à votre responsable de n’en garder qu’une dans Équipes.`)
        : (isPt
          ? `A sua conta ainda não está associada à sua ficha de trabalhador. Peça ao seu responsável que indique o seu endereço de e-mail (${espace.email}) na sua ficha, em Equipas.`
          : `Votre compte n’est pas encore relié à votre fiche employé. Demandez à votre responsable d’inscrire votre adresse e-mail (${espace.email}) sur votre fiche, dans Équipes.`)}
    </div>
  )

  let contenu: ReactNode = null
  if (onglet === 'documents') {
    const nomComplet = fiche ? `${fiche.prenom} ${fiche.nom}`.trim() : ''
    const documentsEntreprise = (
      <div className="v5-card">
        <div className="v5-st" style={{ marginBottom: '.25rem' }}>{isPt ? 'Documentos da empresa' : 'Documents de l’entreprise'}</div>
        <ListeDocuments documents={espace.documentsEntreprise} isPt={isPt} vue="salarie"
          vide={isPt ? 'Nenhum documento da empresa por agora.' : 'Aucun document de l’entreprise pour l’instant.'} />
      </div>
    )
    const toutTelecharger = (
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <BoutonToutTelecharger isPt={isPt} onTelecharge={marquerToutOuvert}
          cibles={relie ? [fiche.id, DOSSIER_ENTREPRISE] : [DOSSIER_ENTREPRISE]}
          nomArchive={`${isPt ? 'Os_meus_documentos' : 'Mes_documents'}${nomComplet ? `_${nomComplet}` : ''}`} />
      </div>
    )
    if (!espace.documentsDisponibles) contenu = <div className="v5-al warn">{messageDocumentsSalaries('migration_requise', isPt)}</div>
    else if (!relie) contenu = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
        {nonRelie}
        {espace.documentsEntreprise.length > 0 && toutTelecharger}
        {documentsEntreprise}
      </div>
    )
    else contenu = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
        {toutTelecharger}
        {RUBRIQUES_DOCUMENTS.map(rubrique => {
          const liste = documents.filter(d => rubrique.categories.includes(d.categorie))
          if (rubrique.id === 'envoyes' && liste.length === 0) return null
          return (
            <div key={rubrique.id} className="v5-card">
              <div className="v5-st" style={{ marginBottom: '.25rem' }}>{isPt ? rubrique.pt : rubrique.fr}</div>
              <ListeDocuments documents={liste} isPt={isPt} vue="salarie" onOuvert={marquerOuvert}
                peutRetirer={(d) => d.deposeParSalarie}
                onRetirer={(d) => { void retirer(d) }}
                vide={isPt ? 'Nenhum documento por agora.' : 'Aucun document pour l’instant.'} />
            </div>
          )
        })}
        {documentsEntreprise}
        <div className="v5-card">
          <div className="v5-st" style={{ marginBottom: '.25rem' }}>{isPt ? 'Enviar um justificativo à empresa' : 'Envoyer un justificatif à votre employeur'}</div>
          <p className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', margin: '0 0 .5rem' }}>
            {isPt
              ? 'Baixa médica, justificação de uma falta, certificado… A empresa recebe-o na sua ficha.'
              : 'Arrêt de travail, justificatif d’absence, certificat… Votre employeur le reçoit dans votre fiche.'}
          </p>
          <FormulaireDepot membreId={fiche.id} isPt={isPt} categories={['justificatif']} libelleBouton={isPt ? 'Enviar' : 'Envoyer'}
            onDepose={(document) => setEspace(e => e && { ...e, documents: [document, ...e.documents].sort(comparerDocuments) })} />
        </div>
      </div>
    )
  } else if (onglet === 'contrat') {
    if (!relie) contenu = nonRelie
    else {
      const poste = fiche.categorie || fiche.rolePerso || libelleRole(fiche.typeCompte, isPt)
      const contrats = documents.filter(d => d.categorie === 'contrat' || d.categorie === 'avenant')
      contenu = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
          <div className="v5-card">
            <Ligne libelle={isPt ? 'Nome' : 'Nom'} valeur={`${fiche.prenom} ${fiche.nom}`.trim() || '—'} />
            <Ligne libelle={isPt ? 'Entidade empregadora' : 'Employeur'} valeur={espace.societe.nom || '—'} />
            <Ligne libelle={isPt ? 'Categoria profissional' : 'Poste'} valeur={poste || '—'} />
            <Ligne libelle={isPt ? 'Tipo de contrato' : 'Type de contrat'} valeur={libelleContrat(fiche.typeContrat, isPt) || (isPt ? 'Não indicado' : 'Non renseigné')} />
            <Ligne libelle={isPt ? 'Horário semanal' : 'Durée hebdomadaire'}
              valeur={fiche.heuresHebdo ? `${nombre(fiche.heuresHebdo, isPt)} ${isPt ? 'horas por semana' : 'heures par semaine'}` : (isPt ? 'Não indicado' : 'Non renseignée')} />
            <p className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', margin: '.5rem 0 0' }}>
              {isPt
                ? 'Informações da sua ficha no Vitfix. Em caso de diferença, fazem fé o contrato assinado e o recibo de vencimento: fale com o seu responsável.'
                : 'Informations de votre fiche dans Vitfix. En cas d’écart, votre contrat signé et votre fiche de paie font foi : parlez-en à votre responsable.'}
            </p>
          </div>
          <div className="v5-card">
            <div className="v5-st" style={{ marginBottom: '.25rem' }}>{isPt ? 'Contrato e adendas' : 'Contrat et avenants'}</div>
            <ListeDocuments documents={contrats} isPt={isPt} vue="salarie" onOuvert={marquerOuvert}
              vide={isPt ? 'O seu contrato ainda não foi adicionado. Pode pedi-lo ao seu responsável.' : 'Votre contrat n’a pas encore été ajouté. Vous pouvez le demander à votre responsable.'} />
          </div>
        </div>
      )
    }
  } else if (onglet === 'heures') {
    if (!relie) contenu = nonRelie
    else contenu = (
      <div className="v5-card">
        <p className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', margin: '0 0 .5rem' }}>
          {isPt
            ? 'Horas registadas no registo de horas, nos últimos 12 meses. Um registo ainda aberto (sem hora de saída) só é contado depois de fechado.'
            : 'Heures enregistrées par le pointage, sur les 12 derniers mois. Un pointage encore ouvert (sans heure de départ) n’est compté qu’une fois fermé.'}
        </p>
        {espace.heures.length === 0
          ? <p className="etat-vide" style={{ fontSize: 13, color: '#888' }}>{isPt ? 'Nenhuma hora registada nos últimos 12 meses.' : 'Aucune heure pointée sur les 12 derniers mois.'}</p>
          : (
            <div style={{ overflowX: 'auto' }}>
              <table className="v5-dt">
                <thead>
                  <tr>
                    <th>{isPt ? 'Mês' : 'Mois'}</th>
                    <th style={{ textAlign: 'right' }}>{isPt ? 'Dias registados' : 'Jours pointés'}</th>
                    <th style={{ textAlign: 'right' }}>{isPt ? 'Horas' : 'Heures'}</th>
                  </tr>
                </thead>
                <tbody>
                  {espace.heures.map(m => (
                    <tr key={m.mois}>
                      <td style={{ textTransform: 'capitalize' }}>{moisLisible(m.mois, isPt)}</td>
                      <td style={{ textAlign: 'right' }}>{m.jours}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>
                        {nombre(m.heures, isPt)} h
                        {m.ouverts > 0 && <div className="salarie-detail" style={{ fontSize: 10, color: 'var(--tv-warn, #EF6C00)', fontWeight: 400 }}>{isPt ? `${m.ouverts} registo(s) aberto(s)` : `${m.ouverts} pointage(s) ouvert(s)`}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    )
  } else {
    contenu = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
        <div className="v5-al" style={{ fontSize: 12 }}>{droits.avertissement}</div>
        {droits.rubriques.map(rubrique => (
          <div key={rubrique.titre} className="v5-card">
            <div className="v5-st" style={{ marginBottom: '.25rem' }}>{rubrique.titre}</div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {rubrique.regles.map(regle => (
                <li key={regle.texte} style={{ fontSize: 13 }}>
                  {regle.texte}
                  <span className="salarie-detail" style={{ display: 'block', fontSize: 11, color: 'var(--tv-text-mid, #888)' }}>{regle.source}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="v5-card" style={{ fontSize: 12 }}>
          <div className="v5-st" style={{ marginBottom: '.25rem' }}>{droits.contactTitre}</div>
          <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
            {droits.liens.map(lien => (
              <li key={lien.url}><a href={lien.url} target="_blank" rel="noopener noreferrer">{lien.libelle}</a></li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  return (
    <div>
      {titre}
      <div className="v5-tabs" style={{ marginBottom: '.75rem' }}>
        {onglets.map(([cle, libelle]) => (
          <button key={cle} type="button" aria-pressed={onglet === cle} className={`v5-tab-b${onglet === cle ? ' active' : ''}`} onClick={() => setOnglet(cle)}>
            {libelle}
          </button>
        ))}
      </div>
      {contenu}
    </div>
  )
}

export default EspaceSalarieSection
