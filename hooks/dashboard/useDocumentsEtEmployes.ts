'use client'

/**
 * Ce qui entoure les chantiers d'une société BTP : devis à importer et employés chiffrés, devis et factures rattachés, liaison
 * d'un devis. Monté par useChantiers.
 *
 * Compte invité dans la société : ses devis sont ceux de l'entreprise, que la RLS ne lui rend pas. Lus et liés par le serveur
 * (app/api/pro/documents/chantiers), qui vérifie son rôle ; le titulaire garde ses lectures directes.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { chiffrerEmployes, type EmployeChiffre } from '@/lib/btp/cout-employes'
import {
  COLONNES_DOCUMENT, DEVIS_PROPOSES_MAX, devisALier, grouperDocumentsLies, messageRattachementImporte,
  type DevisALier, type DocumentsParChantier, type IssueRattachement,
} from '@/lib/btp/documents-chantier'
import { COLONNES_DEVIS_IMPORT, COLONNES_DEVIS_IMPORT_REPLI, type DevisAImporter } from '@/lib/btp/import-devis-chantier'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { lierDevisAuChantierSociete, lireDocumentsDesChantiers } from '@/lib/documents/societe-client'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

export interface EntreeDocumentsEtEmployes {
  artisan: Artisan
  isPt: boolean
  /** Réglages de la société : le coût des employés en dépend. */
  reglages: BTPSettings
}

export interface DocumentsEtEmployes {
  /** Devis proposés à l'import dans une fiche, les plus récents d'abord. */
  devis: DevisAImporter[]
  /** Tous les employés, anciens compris : un ancien employé a coûté les jours où il était sur l'obra. */
  employes: EmployeChiffre[]
  /** Employés actifs : les seuls qui se choisissent. */
  employesActifs: EmployeChiffre[]
  /** Lecture des devis et des employés en cours. */
  enChargement: boolean
  /** Relit les devis et les employés. `relire` : redemande aussi au serveur les documents d'une société (compte invité). */
  charger: (relire?: boolean) => Promise<void>
  /** Devis et factures rattachés, par chantier. */
  documentsLies: DocumentsParChantier
  /** Ce qui a été lu au moins une fois : sinon, une liste vide ne veut pas dire qu'il n'y a rien. */
  lus: Readonly<Record<'devis' | 'employes' | 'documents', boolean>>
  /**
   * Devis encore libres, relus à chaque appel. `lus` : faux si le serveur les a refusés (dit à l'écran) ou si la base n'a pas
   * répondu : la liste est alors vide. Rend null si la lecture s'est interrompue.
   */
  lireDevisALier: () => Promise<{ devis: DevisALier[]; lus: boolean } | null>
  /** Rattache un devis à un chantier, sans attendre la relecture des documents. Rend vrai une fois fait ; l'issue se dit à l'écran. */
  lierDevis: (devisId: string, chantierId: string) => Promise<boolean>
  /** Rattache le devis importé au chantier qui vient d'être créé, s'il est encore libre ; l'issue se dit à l'écran. */
  rattacherDevisImporte: (devisId: string, chantierId: string) => Promise<void>
}

/**
 * Titulaire : rattache un devis encore libre, depuis le navigateur (sous RLS). Aucune ligne touchée : la RLS a filtré,
 * ou le devis a été rattaché entre-temps ; une relecture dit lequel (rattaché ailleurs : il y reste).
 */
async function rattacherDevisLibreTitulaire(devisId: string, chantierId: string): Promise<IssueRattachement> {
  const { data, error } = await supabase.from('devis').update({ chantier_id: chantierId })
    .eq('id', devisId).is('chantier_id', null).select('id')
  if (error) return { etat: 'refuse' }
  if (data && data.length > 0) return { etat: 'lie' }
  const { data: relu } = await supabase.from('devis').select('chantier_id').eq('id', devisId).limit(1)
  const actuel = (relu?.[0] as { chantier_id?: unknown } | undefined)?.chantier_id
  if (actuel === chantierId) return { etat: 'lie' }
  return typeof actuel === 'string' && actuel ? { etat: 'deja_rattache' } : { etat: 'refuse' }
}

/** Compte invité : même règle, par le serveur (la RLS ne lui rend aucun devis de la société). */
async function rattacherDevisLibreInvite(devisId: string, chantierId: string, isPt: boolean): Promise<IssueRattachement> {
  const envoye = await lierDevisAuChantierSociete(devisId, chantierId, { seulementSiLibre: true })
  if (envoye.ok) return { etat: 'lie' }
  if (envoye.code === 'devis_deja_rattache') return { etat: 'deja_rattache' }
  return { etat: 'refuse', motif: envoye.code ? messageRefusDocuments(envoye, isPt) : undefined }
}

/** Devis d'un titulaire, avec leur lieu et leur délai ; repli sur l'ancienne colonne si la base n'a pas leur contenu. */
async function lireDevisDuTitulaire(ficheId: string | undefined): Promise<DevisAImporter[] | null> {
  const requete = (colonnes: string) => supabase.from('devis').select(colonnes).eq('artisan_id', ficheId).is('deleted_at', null)
    .order('created_at', { ascending: false }).limit(DEVIS_PROPOSES_MAX)
  const complete = await requete(COLONNES_DEVIS_IMPORT)
  const { data } = complete.error ? await requete(COLONNES_DEVIS_IMPORT_REPLI) : complete
  return data ? (data as unknown as DevisAImporter[]) : null
}

/**
 * Documents de la société pour un compte invité. Une seule lecture du serveur pour les deux chargements du montage (devis à
 * importer, documents liés). L'ouverture d'une fiche, « Lier un devis » et la relecture après une liaison la refont. Une
 * lecture en échec n'est pas gardée : la suivante réessaie.
 */
function useDocumentsDeLaSociete() {
  const derniere = useRef<ReturnType<typeof lireDocumentsDesChantiers> | null>(null)
  return useCallback(async (relire = false) => {
    if (relire || !derniere.current) derniere.current = lireDocumentsDesChantiers()
    const lecture = derniere.current
    const lu = await lecture
    if (!lu.ok && derniere.current === lecture) derniere.current = null
    return lu
  }, [])
}

export function useDocumentsEtEmployes({ artisan, isPt, reglages }: EntreeDocumentsEtEmployes): DocumentsEtEmployes {
  const sousCompte = estSousCompteSociete(artisan)
  const ficheId = artisan?.id
  const documentsDeLaSociete = useDocumentsDeLaSociete()
  const [devis, setDevis] = useState<DevisAImporter[]>([])
  const [employes, setEmployes] = useState<EmployeChiffre[]>([])
  const [enChargement, setEnChargement] = useState(false)
  const [documentsLies, setDocumentsLies] = useState<DocumentsParChantier>({})
  const [lus, setLus] = useState<DocumentsEtEmployes['lus']>({ devis: false, employes: false, documents: false })
  const noterLu = useCallback((quoi: keyof typeof lus) => setLus(avant => (avant[quoi] ? avant : { ...avant, [quoi]: true })), [])
  const employesActifs = useMemo(() => employes.filter(m => m.actif), [employes])

  /**
   * Une lecture des documents de la société en échec se dit : la liste restait vide, « aucun document lié », « aucun
   * devis trouvé ». Un rôle sans droit sur les devis (salarié de terrain) n'a rien à y voir : pas de message.
   */
  const signalerLectureEnEchec = useCallback((lu: { message: string; code?: string }) => {
    if (lu.code !== 'aucun_droit') toast.error(messageRefusDocuments(lu, isPt), { id: 'chantiers-documents-societe' })
  }, [isPt])

  const charger = useCallback(async (relire = false) => {
    setEnChargement(true)
    try {
      const { data: sess } = await supabase.auth.getSession()
      const headers: Record<string, string> = {}
      if (sess?.session?.access_token) headers.Authorization = `Bearer ${sess.session.access_token}`
      const lireDevis = async (): Promise<DevisAImporter[] | null> => {
        if (!sousCompte) return lireDevisDuTitulaire(ficheId)
        // Un rôle sans droit sur les devis (salarié de terrain) reçoit un refus : aucun devis à proposer.
        const lu = await documentsDeLaSociete(relire)
        if (lu.ok) return lu.valeur.devis.slice(0, DEVIS_PROPOSES_MAX) as unknown as DevisAImporter[]
        signalerLectureEnEchec(lu)
        return null
      }
      const [devisLus, reponse] = await Promise.all([lireDevis(), fetch('/api/btp?table=membres', { headers })])
      if (devisLus) { setDevis(devisLus); noterLu('devis') }
      if (reponse.ok) {
        // Tous les employés (le coût d'un ancien employé compte encore les jours où il était là), au coût journalier et
        // horaire du moteur de paie (lib/btp/cout-employes.ts).
        const { membres } = await reponse.json()
        setEmployes(await chiffrerEmployes(membres || [], reglages))
        noterLu('employes')
      }
    } catch (e) { console.error('loadDevisAndMembres:', e) }
    setEnChargement(false)
  }, [ficheId, reglages, sousCompte, documentsDeLaSociete, signalerLectureEnEchec, noterLu])
  useEffect(() => { void charger() }, [charger])

  const chargerDocumentsLies = useCallback(async (relire = false) => {
    if (!ficheId) return
    try {
      if (sousCompte) {
        const lu = await documentsDeLaSociete(relire)
        if (!lu.ok) { signalerLectureEnEchec(lu); return }
        setDocumentsLies(grouperDocumentsLies(lu.valeur.devis, lu.valeur.factures))
        noterLu('documents')
        return
      }
      const lire = (table: 'devis' | 'factures') => supabase.from(table).select(`${COLONNES_DOCUMENT}, chantier_id`)
        .eq('artisan_id', ficheId).not('chantier_id', 'is', null).is('deleted_at', null)
      const [devisLies, factures] = await Promise.all([lire('devis'), lire('factures')])
      setDocumentsLies(grouperDocumentsLies(devisLies.data || [], factures.data || []))
      if (!devisLies.error && !factures.error) noterLu('documents')
    } catch (e) { console.error('loadLinkedDocs:', e) }
  }, [ficheId, sousCompte, documentsDeLaSociete, signalerLectureEnEchec, noterLu])
  useEffect(() => { void chargerDocumentsLies() }, [chargerDocumentsLies])

  const lireDevisALier = useCallback(async () => {
    try {
      if (sousCompte) {
        const lu = await documentsDeLaSociete(true)
        if (lu.ok) return { devis: devisALier(lu.valeur.devis.filter(d => !d.chantier_id)), lus: true }
        toast.error(messageRefusDocuments(lu, isPt))
        return { devis: [], lus: false }
      }
      // Un devis supprimé n'est plus proposé (la liste des documents liés les écarte déjà).
      const { data, error } = await supabase.from('devis').select(COLONNES_DOCUMENT).eq('artisan_id', ficheId)
        .is('chantier_id', null).is('deleted_at', null).order('created_at', { ascending: false }).limit(DEVIS_PROPOSES_MAX)
      return { devis: devisALier(data || []), lus: !error }
    } catch (e) {
      console.error('openLinkModal:', e)
      return null
    }
  }, [ficheId, sousCompte, isPt, documentsDeLaSociete])

  const lierDevis = useCallback(async (devisId: string, chantierId: string) => {
    const echec = isPt ? 'Erro ao associar o orçamento' : 'Erreur lors de la liaison'
    if (sousCompte) {
      const envoye = await lierDevisAuChantierSociete(devisId, chantierId)
      if (!envoye.ok) { toast.error(envoye.code ? messageRefusDocuments(envoye, isPt) : echec); return false }
    } else {
      // `.select` : une mise à jour que la RLS filtre ne renvoie pas d'erreur, seulement aucune ligne.
      const { data, error } = await supabase.from('devis').update({ chantier_id: chantierId }).eq('id', devisId).select('id')
      if (error || !data || data.length === 0) { toast.error(echec); return false }
    }
    toast.success(isPt ? 'Orçamento associado à obra' : 'Devis lié au chantier')
    void chargerDocumentsLies(true)
    return true
  }, [chargerDocumentsLies, isPt, sousCompte])

  /**
   * Un devis déjà rattaché à une autre obra y reste : le déplacer le retirerait de cette obra (documents liés, rentabilité),
   * sans qu'on l'ait demandé. L'écriture ne touche qu'un devis encore libre (`chantier_id` nul), même si la liste lue à
   * l'ouverture de la fenêtre a vieilli. L'obra est créée dans tous les cas ; un rattachement qui échoue se dit, et
   * « Associar orçamento » reste possible.
   */
  const rattacherDevisImporte = useCallback(async (devisId: string, chantierId: string) => {
    const importe = devis.find(d => d.id === devisId)
    const lieAilleurs = !!importe?.chantier_id && importe.chantier_id !== chantierId
    const rattacher = () => (sousCompte ? rattacherDevisLibreInvite(devisId, chantierId, isPt) : rattacherDevisLibreTitulaire(devisId, chantierId))
    const issue: IssueRattachement = lieAilleurs ? { etat: 'deja_rattache' } : await rattacher()
    const message = messageRattachementImporte(issue, importe?.numero ?? '', isPt)
    if (issue.etat === 'lie') {
      toast.success(message)
      await chargerDocumentsLies(true)
    } else if (issue.etat === 'deja_rattache') {
      toast.info(message)
    } else {
      toast.warning(message)
    }
  }, [devis, isPt, sousCompte, chargerDocumentsLies])

  return {
    devis, employes, employesActifs, enChargement, charger, documentsLies, lus, lireDevisALier, lierDevis, rattacherDevisImporte,
  }
}
