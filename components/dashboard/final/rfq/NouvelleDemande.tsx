'use client'

import { useId, useState } from 'react'
import { FileText, MessageCircle, Pencil } from 'lucide-react'
import type { DemandesDePrix } from '@/hooks/dashboard/useDemandesDePrix'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { ProduitATaper } from './ProduitATaper'
import { ProduitsDeLaDemande } from './ProduitsDeLaDemande'
import { fauteDeLaDemande, fauteDuProduit, LONGUEURS, type Faute } from './saisie'
import { nomDeLEcran } from './textes'

interface NouvelleDemandeProps extends Pick<DemandesDePrix, 'saisie' | 'saisir' | 'ajouterProduit' | 'retirerProduit' | 'modifierProduit'> {
  pays: Country
  /** Rend pourquoi la demande n'est pas partie ; rien si elle est enregistrée. */
  envoyer: () => Promise<string | undefined>
  fermer: () => void
}

/** Fenêtre « Nouvelle demande de prix ». Fermée sans envoyer, ou refusée par le serveur, elle garde la saisie. */
export default function NouvelleDemande({ saisie, saisir, ajouterProduit, retirerProduit, modifierProduit, pays, envoyer, fermer }: Readonly<NouvelleDemandeProps>) {
  const isPt = useLocale() === 'pt'
  const idProduits = useId()
  const idNom = useId()
  const [faute, setFaute] = useState<Faute>()
  // Un produit déjà ajouté, repris dans les champs du bas. Celui qui s'y tapait attend, en dernière place.
  const [repris, setRepris] = useState<number | null>(null)
  // Pendant l'envoi, rien ne change : la fenêtre se vide à la réponse, et ce qui s'y ajouterait serait perdu.
  const [partie, setPartie] = useState(false)
  const { titre, message, produits } = saisie
  const dernier = produits.length - 1
  const rang = repris ?? dernier

  const noter = (geste: () => void) => {
    if (partie) return
    geste()
    setFaute(undefined)
  }
  /** Faute du produit montré : tout autre geste l'efface. */
  const terminer = (lisible: boolean) => {
    if (partie) return
    const aCorriger = lisible ? fauteDuProduit(produits[rang], isPt) : { champ: 'quantity' as const, message: isPt ? 'Verifique a quantidade.' : 'Vérifiez la quantité.' }
    setFaute(aCorriger)
    if (aCorriger) return
    if (repris === null) ajouterProduit()
    setRepris(null)
  }
  const retirer = (aRetirer: number) => noter(() => {
    retirerProduit(aRetirer)
    if (repris === null) return
    if (repris === aRetirer) setRepris(null)
    else if (repris > aRetirer) setRepris(repris - 1)
  })
  const valider = async () => {
    const aCorriger = fauteDeLaDemande(saisie, isPt)
    if (aCorriger) {
      setFaute(aCorriger)
      if (aCorriger.rang !== undefined) setRepris(aCorriger.rang === dernier ? null : aCorriger.rang)
      return
    }
    setPartie(true)
    const refus = await envoyer()
    setPartie(false)
    setFaute(refus === undefined ? undefined : { message: refus })
  }

  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Novo pedido de cotação' : 'Nouvelle demande de prix'} icone={FileText} couleur="b" large avecAnnuler
      action={isPt ? 'Enviar aos fornecedores →' : 'Envoyer aux fournisseurs →'} erreur={faute?.message} fermer={fermer} valider={valider}
    >
      <Champ
        libelle={isPt ? 'Título do pedido' : 'Titre de la demande'} icone={Pencil} couleur="a" type="text" required maxLength={LONGUEURS.titre} enErreur={faute?.champ === 'titre'}
        value={titre} onChange={(e) => noter(() => saisir({ titre: e.target.value }))}
      />
      <Champ
        libelle={isPt ? 'Mensagem aos fornecedores (opcional)' : 'Message aux fournisseurs (facultatif)'} genre="texte" icone={MessageCircle} couleur="b" rows={2}
        maxLength={LONGUEURS.message} value={message} onChange={(e) => { if (!partie) saisir({ message: e.target.value }) }}
      />
      <div className="fld" role="group" aria-labelledby={idProduits}>
        <label id={idProduits} htmlFor={idNom}>{isPt ? 'Materiais / Produtos' : 'Matériaux / Produits'} <span className="req" aria-hidden="true">*</span></label>
        <div>
          <ProduitsDeLaDemande produits={produits.slice(0, dernier)} repris={repris} reprendre={(aReprendre) => noter(() => setRepris(aReprendre))} retirer={retirer} />
        </div>
      </div>
      <ProduitATaper
        key={rang} idNom={idNom} produit={produits[rang]} pays={pays} repris={repris !== null} champEnErreur={faute?.champ}
        modifier={(champ, valeur) => noter(() => modifierProduit(rang, champ, valeur))} terminer={terminer}
      />
      <p className="cap">
        {isPt
          ? 'Cada fornecedor inscrito recebe um e-mail com um link para responder sem criar conta, válido 7 dias.'
          : 'Chaque fournisseur inscrit reçoit un e-mail avec un lien pour répondre sans créer de compte, valable 7 jours.'}
      </p>
    </Fenetre>
  )
}
