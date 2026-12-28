'use client'

import { useLayoutEffect, useRef } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { DemandesDePrix } from '@/hooks/dashboard/useDemandesDePrix'
import type { DemandeLue } from '@/lib/btp/bilan-demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import { EcranFinal, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { IndicateursDuDetail } from './IndicateursDuDetail'
import { TableauDesOffres, type OffresProps } from './TableauDesOffres'
import { TableauDesProduits } from './TableauDesProduits'
import { dire, enFournisseurs, ETATS } from './textes'

interface DetailDeLaDemandeProps extends Pick<EntreeEcran, 'rubrique' | 'aller'>, Pick<DemandesDePrix, 'enDecision'>, Pick<OffresProps, 'decider' | 'modifiable'> {
  demande: DemandeLue
  /** Revient à la liste. */
  retour: () => void
}

/** Une demande de prix : ce qui est demandé, et ce que chaque fournisseur a répondu. */
export function DetailDeLaDemande({ demande, retour, rubrique, aller, modifiable, enDecision, decider }: Readonly<DetailDeLaDemandeProps>) {
  const isPt = useLocale() === 'pt'
  const boutonRetour = useRef<HTMLButtonElement>(null)
  // La ligne qui a ouvert ce détail n'est plus là : le clavier repart du bouton qui ramène à la liste, en haut de l'écran.
  useLayoutEffect(() => {
    const zone = boutonRetour.current?.closest('.v5-ct')
    if (zone) zone.scrollTop = 0
    boutonRetour.current?.focus({ preventScroll: true })
  }, [])
  const { titre, etat, message, produits } = demande
  return (
    <EcranFinal>
      <EnTeteEcran
        titre={titre || ABSENT} suite={<Statut ton={ETATS[etat].ton}>{dire(ETATS[etat], isPt)}</Statut>} sousTitre={resume(demande, isPt)} lectureSeule={!modifiable}
        rubrique={rubrique} aller={aller} parent={{ nom: isPt ? 'Pedidos de cotação' : 'Demandes de prix', vers: 'rfq_btp', aller: retour }}
        actions={<button type="button" className="btn" ref={boutonRetour} onClick={retour}><ArrowLeft className="i" aria-hidden="true" />{isPt ? 'Voltar' : 'Retour'}</button>}
      />
      <IndicateursDuDetail demande={demande} />
      {message && <article className="card cf-msg"><small>{isPt ? 'Mensagem aos fornecedores' : 'Message aux fournisseurs'}</small><p style={{ ...COUPER, whiteSpace: 'pre-line' }}>{message}</p></article>}
      <TableauDesProduits produits={produits} />
      <TableauDesOffres demande={demande} modifiable={modifiable} enDecision={enDecision} decider={decider} />
    </EcranFinal>
  )
}

/** De quand date la demande, chez combien de fournisseurs, et jusqu'à quand ils peuvent répondre. */
function resume({ etat, creeeLe, finDuLien, offres }: DemandeLue, isPt: boolean): string {
  const jour = creeeLe ? jourMoisAnnee(creeeLe) : ABSENT
  if (etat === 'non envoyée') return isPt ? `Pedido guardado em ${jour} · não enviado a nenhum fornecedor` : `Demande enregistrée le ${jour} · envoyée à aucun fournisseur`
  const chez = enFournisseurs(offres.length, isPt)
  const debut = isPt ? `Pedido de ${jour} a ${chez}` : `Demande du ${jour} à ${chez}`
  if (etat === 'closed' || !finDuLien) return debut
  const fin = jourMoisAnnee(finDuLien)
  const expire = finDuLien <= new Date()
  if (isPt) return `${debut} · link de resposta ${expire ? 'expirado em' : 'sem criação de conta, válido até'} ${fin}`
  return `${debut} · lien de réponse ${expire ? 'expiré le' : "sans création de compte, valable jusqu'au"} ${fin}`
}
