'use client'

import { useState } from 'react'
import { CalendarDays, Euro, FileText, Layers, MessageCircle, Phone, Store } from 'lucide-react'
import { useTelephoneDuVendeur } from '@/hooks/dashboard/useTelephoneDuVendeur'
import { cleDate, dateValide } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { AnnonceLue } from '@/lib/marketplace/annonces'
import type { MarketplaceDemande } from '@/lib/marketplace-btp-types'
import { Champ } from '../commun/Champ'
import { couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, INSECABLE } from '../commun/formats'
import { lienTelephone } from './DemandesRecues'
import { LETTRES, PRIX_AU_PLUS } from './saisie'
import { enTeteDePhrase, nomDeLEcran, prixEnMots, reperesDe, type TypeDeDemande } from './textes'

export interface DemandeEnSaisie {
  type: TypeDeDemande
  debut: string
  fin: string
  prix: string
  message: string
}
type NomDeChamp = keyof DemandeEnSaisie

/** Une location se propose dans trois jours, pour une semaine : à ajuster. */
const [DEBUT_PROPOSE, FIN_PROPOSEE] = [3, 10]
const dansJours = (jours: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + jours)
  return cleDate(date)
}
export const demandeVide = ({ type }: AnnonceLue): DemandeEnSaisie => ({
  type: type === 'location' ? 'location' : 'achat', debut: dansJours(DEBUT_PROPOSE), fin: dansJours(FIN_PROPOSEE), prix: '', message: '',
})

const dateRefusee = (date: string): boolean => date !== '' && !dateValide(date)

interface Faute {
  champ: NomDeChamp
  message: string
}

function fauteDesDates({ debut, fin }: DemandeEnSaisie, isPt: boolean): Faute | undefined {
  if (dateRefusee(debut)) return { champ: 'debut', message: isPt ? 'Verifique a data de início.' : 'Vérifiez la date de début.' }
  if (dateRefusee(fin)) return { champ: 'fin', message: isPt ? 'Verifique a data de fim.' : 'Vérifiez la date de fin.' }
  if (debut && fin && fin < debut) return { champ: 'fin', message: isPt ? 'A data de fim é anterior à data de início.' : 'La date de fin précède la date de début.' }
  return undefined
}

/** Le premier champ à corriger, et pourquoi. Une date ou un prix mal tapés sont arrêtés par la fenêtre. */
function fauteDe(demande: DemandeEnSaisie, isPt: boolean): Faute | undefined {
  const dates = demande.type === 'location' ? fauteDesDates(demande, isPt) : undefined
  if (dates) return dates
  // Vide : zéro, donc accepté.
  const prix = Number(demande.prix)
  if (!(prix >= 0 && prix <= PRIX_AU_PLUS)) return { champ: 'prix', message: isPt ? 'Verifique o preço proposto.' : 'Vérifiez le prix proposé.' }
  if (!demande.message.trim()) return { champ: 'message', message: isPt ? 'Escreva uma mensagem ao vendedor.' : 'Écrivez un message au vendeur.' }
  return undefined
}

/** Ce qui part : des dates pour une location seulement, et un prix s'il y en a un. */
const demandeAEnvoyer = ({ type, debut, fin, prix, message }: DemandeEnSaisie): Partial<MarketplaceDemande> => ({
  type_demande: type, date_debut: (type === 'location' && debut) || undefined, date_fin: (type === 'location' && fin) || undefined,
  message: message.trim(), prix_propose: Number.parseFloat(prix) || undefined,
})

interface FenetreContacterProps {
  annonce: AnnonceLue
  saisie: DemandeEnSaisie
  setSaisie: (saisie: DemandeEnSaisie) => void
  /** Rend la phrase du refus, `null` une fois la demande enregistrée, `undefined` si une autre est déjà en route. */
  envoyer: (demande: Partial<MarketplaceDemande>) => Promise<string | null | undefined>
  fermer: () => void
}

/** Fenêtre « Contacter le vendeur ». Fermée sans envoyer, ou refusée par le serveur, elle garde la saisie. */
export function FenetreContacter({ annonce, saisie, setSaisie, envoyer, fermer }: Readonly<FenetreContacterProps>) {
  const isPt = useLocale() === 'pt'
  const [faute, setFaute] = useState<Partial<Faute>>()
  const saisir = (champs: Partial<DemandeEnSaisie>) => {
    setSaisie({ ...saisie, ...champs })
    setFaute(undefined)
  }
  const champ = (nom: NomDeChamp) => ({
    value: saisie[nom], enErreur: faute?.champ === nom, onChange: (e: { target: { value: string } }) => saisir({ [nom]: e.target.value }),
  })
  const valider = async () => {
    const aCorriger = fauteDe(saisie, isPt)
    setFaute(aCorriger)
    if (aCorriger) return
    const refus = await envoyer(demandeAEnvoyer(saisie))
    if (typeof refus === 'string') setFaute({ message: refus })
  }
  const contacter = isPt ? 'Contactar vendedor' : 'Contacter le vendeur'
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={annonce.vendeur ? `${contacter} · ${annonce.vendeur}` : contacter} icone={MessageCircle} couleur="b"
      action={isPt ? 'Enviar pedido' : 'Envoyer la demande'} avecAnnuler erreur={faute?.message} fermer={fermer} valider={valider}
    >
      <BandeauDeLAnnonce annonce={annonce} isPt={isPt} />
      <Champ {...champ('type')} genre="liste" libelle={isPt ? 'Tipo de pedido' : 'Type de demande'} icone={Layers} couleur="v">
        {annonce.type !== 'location' && <option value="achat">{isPt ? 'Compra' : 'Achat'}</option>}
        {annonce.type !== 'vente' && <option value="location">{isPt ? 'Aluguer' : 'Location'}</option>}
      </Champ>
      {saisie.type === 'location' && (
        <div className="oc-g2">
          <Champ {...champ('debut')} libelle={isPt ? 'De' : 'Du'} icone={CalendarDays} couleur="b" type="date" />
          <Champ {...champ('fin')} libelle={isPt ? 'Até' : "Jusqu'au"} icone={CalendarDays} couleur="b" type="date" />
        </div>
      )}
      <Champ
        {...champ('prix')} libelle={isPt ? 'Preço proposto (€) (opcional)' : 'Prix proposé (€) (optionnel)'} icone={Euro} couleur="g" type="number" min="0" step="any"
        placeholder={isPt ? 'Deixar vazio = preço anunciado' : 'Laisser vide = prix affiché'}
      />
      <Champ
        {...champ('message')} genre="texte" libelle={isPt ? 'Mensagem' : 'Message'} icone={FileText} couleur="a" rows={3} maxLength={LETTRES.message} required
        placeholder={isPt ? 'Apresente-se e explique as suas necessidades...' : 'Présentez-vous et expliquez vos besoins...'}
      />
    </Fenetre>
  )
}

/** L'annonce, son prix, et le téléphone du vendeur s'il en a donné un. */
function BandeauDeLAnnonce({ annonce, isPt }: Readonly<{ annonce: AnnonceLue; isPt: boolean }>) {
  const telephone = useTelephoneDuVendeur(annonce.id)
  return (
    <>
      <div className="jn-cx">
        <Tuile grande icone={Store} teinte={reperesDe(annonce.categorie).teinte} />
        <span className="c2"><b style={couperUnMotLong(annonce.titre)}>{annonce.titre || ABSENT}</b></span>
        <span className="jn-v">{enTeteDePhrase(prixEnMots(annonce, isPt))}</span>
      </div>
      {telephone && (
        <p className="cap jn-nt">
          <Phone className="i" aria-hidden="true" /><span>{isPt ? 'Telefone do vendedor:' : `Téléphone du vendeur${INSECABLE}:`} <a href={lienTelephone(telephone)}>{telephone}</a></span>
        </p>
      )}
    </>
  )
}
