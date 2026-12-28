import { toast } from 'sonner'
import type { EnvoiReussi } from '@/hooks/dashboard/useDemandesDePrix'
import type { OffreLue } from '@/lib/btp/bilan-demandes-de-prix'
import type { Decision } from '@/lib/btp/demandes-de-prix'
import { ABSENT } from '../commun/formats'
import { deNom } from '../comptes/lignes'
import { enFournisseurs } from './textes'

/** Ces messages disent ce qui reste à faire : le temps de les lire. */
const DUREE = 10_000

/** Ce qui est vraiment parti : une demande sans destinataire, ou dont les e-mails ont échoué, n'est jamais dite « envoyée ». */
export function annoncerLEnvoi({ fournisseurs = 0, envois = 0 }: EnvoiReussi, isPt: boolean): void {
  const options = { duration: DUREE }
  if (fournisseurs === 0) {
    toast.warning(isPt ? 'Pedido guardado. Ainda não há fornecedores inscritos: nada foi enviado.' : "Demande enregistrée. Aucun fournisseur n'est encore inscrit : rien n'a été envoyé.", options)
    return
  }
  if (envois === 0) {
    toast.warning(isPt ? 'Pedido guardado, mas nenhum e-mail foi enviado.' : "Demande enregistrée, mais aucun e-mail n'est parti.", options)
    return
  }
  const [recu, prevus] = [enFournisseurs(envois, isPt), enFournisseurs(fournisseurs, isPt)]
  if (envois < fournisseurs) {
    toast.warning(isPt ? `Pedido enviado a ${recu}, em ${fournisseurs}: os outros e-mails não foram enviados.` : `Demande envoyée à ${recu} sur ${fournisseurs} : les autres e-mails ne sont pas partis.`, options)
    return
  }
  toast.success(isPt ? `Pedido enviado a ${prevus} · link válido 7 dias` : `Demande envoyée à ${prevus} · lien valable 7 jours`)
}

/** La décision est enregistrée ; aucun e-mail ne part vers le fournisseur. `seule` : il n'y avait pas d'autre fournisseur à refuser. */
export function annoncerLaDecision({ fournisseur }: OffreLue, decision: Decision, seule: boolean, isPt: boolean): void {
  const nom = fournisseur || ABSENT
  if (decision === 'accepted') {
    const [autresPt, autresFr] = seule ? ['', ''] : ['as outras foram recusadas e ', 'les autres ont été refusées et ']
    toast.success(isPt
      ? `Proposta de ${nom} aceite · ${autresPt}o pedido foi encerrado. Avise o fornecedor: a Vitfix não lhe envia nada.`
      : `Offre ${deNom(nom)} acceptée · ${autresFr}la demande a été clôturée. Prévenez le fournisseur : Vitfix ne lui envoie rien.`, { duration: DUREE })
    return
  }
  toast.success(isPt ? `Proposta de ${nom} recusada. O fornecedor não é avisado.` : `Offre ${deNom(nom)} refusée. Le fournisseur n'est pas prévenu.`)
}
