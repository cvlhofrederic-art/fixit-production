'use client'

import { useState, type ReactNode } from 'react'
import { Clock, Contact, Mail, MapPin, Phone, User, type LucideIcon } from 'lucide-react'
import { chiffreAffairesDuClient } from '@/lib/base-clients'
import type { FacturePainel } from '@/lib/btp/painel'
import type { Country } from '@/lib/config/companyTypes'
import { useTranslation } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { Statut, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { compte, euros } from '../commun/formats'
import { phraseDuManque, type Manque } from '../commun/manque'
import { documentsDuClient, faitsDuClient, TTC_PT } from './historique'
import { adresseDe, designationDe, lieuxDe, NOM_DU_NUMERO, type LigneClient } from './lignes'

/** Ce que l'historique d'un client rassemble. */
export interface Archives {
  /** « CH-001 », par chantier. */
  numeros: ReadonlyMap<string, string>
  /** Devis et factures que ce compte peut voir. */
  documents: readonly FacturePainel[]
  /** Ce qui manque à l'historique : chantiers, devis ou factures. */
  manques: readonly Manque[]
}

interface FicheDuClientProps extends Archives {
  ligne: LigneClient
  paysSociete: Country
}

/** Fiche dépliée sous la ligne d'un client : ses coordonnées, ses lieux d'intervention et son histoire. */
export default function FicheDuClient({ ligne, paysSociete, ...archives }: Readonly<FicheDuClientProps>) {
  return (
    <div className="cl-f">
      <Contacts ligne={ligne} paysSociete={paysSociete} />
      <Lieux ligne={ligne} />
      <Historique ligne={ligne} {...archives} />
    </div>
  )
}

interface VoletProps {
  icone: LucideIcon
  teinte: TeinteTuile
  titre: string
  children: ReactNode
}

function Volet({ icone, teinte, titre, children }: Readonly<VoletProps>) {
  // aria-level : sous le titre de l'écran, il n'y a pas de titre intermédiaire.
  return <section><h3 className="fc-h" aria-level={2}><Tuile icone={icone} teinte={teinte} /><span>{titre}</span></h3>{children}</section>
}

function Contacts({ ligne: { fiche, type, telephone, email, compte: aUnCompte }, paysSociete }: Readonly<{ ligne: LigneClient; paysSociete: Country }>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const numero = fiche.siret?.trim()
  const lignes: Array<readonly [icone: LucideIcon, teinte: TeinteTuile, nom: string, valeur: ReactNode]> = [
    [User, 'v', isPt ? 'Tipo' : 'Type', type],
    [Phone, 't', isPt ? 'Telefone' : 'Téléphone', telephone && <a href={`tel:${telephone.replaceAll(/\s/g, '')}`}>{telephone}</a>],
    [Mail, 't', isPt ? 'Email' : 'E-mail', email && <a href={`mailto:${email}`}>{email}</a>],
    [MapPin, 'p', designationDe(fiche, isPt) || (isPt ? 'Morada principal' : 'Adresse principale'), adresseDe(fiche, paysSociete, isPt)],
  ]
  if (numero) lignes.splice(1, 0, [Contact, 'm', NOM_DU_NUMERO[paysSociete], numero])
  const compteVitfix = isPt ? 'Conta Vitfix' : 'Compte Vitfix'
  return (
    <Volet icone={User} teinte="v" titre={isPt ? 'Contactos' : 'Contacts'}>
      <dl className="rc-dl">
        {lignes.map(([icone, teinte, nom, valeur]) => (
          <div key={nom}><Tuile icone={icone} teinte={teinte} /><dt>{nom}</dt><dd>{valeur || <span className="fc-v">{isPt ? 'por preencher' : 'à renseigner'}</span>}</dd></div>
        ))}
      </dl>
      {fiche.notes?.trim() && <p className="cl-not">{fiche.notes}</p>}
      <span className={classes('bo-p', aUnCompte && 'cli')}>{aUnCompte ? compteVitfix : t('proDash.clients.ajouteManuellement')}</span>
    </Volet>
  )
}

function Lieux({ ligne: { fiche } }: Readonly<{ ligne: LigneClient }>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const lieux = lieuxDe(fiche)
  return (
    <Volet icone={MapPin} teinte="p" titre={t('proDash.clients.lieuxIntervention')}>
      {lieux.map(({ id, label, address }) => (
        <p key={id} className="bo-m"><MapPin className="i" aria-hidden="true" /><span><b>{label || (isPt ? 'Local' : 'Lieu')}</b>{address && ` · ${address}`}</span></p>
      ))}
      {lieux.length === 0 && <p className="cap">{isPt ? 'Apenas a morada principal.' : "Seulement l'adresse principale."}</p>}
    </Volet>
  )
}

/** Autant que dans la maquette ; un bouton montre les autres. */
const FAITS_MONTRES = 8

function Historique({ ligne, numeros, documents, manques }: Readonly<Archives & { ligne: LigneClient }>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const [tout, setTout] = useState(false)
  const faits = faitsDuClient(ligne, documentsDuClient(documents, ligne), numeros, isPt, t)
  const termines = (ligne.fiche.bookings ?? []).filter(({ status }) => status === 'completed').length
  const lacune = manques.find((manque) => manque !== 'ferme')
  const aucun = isPt ? 'Sem intervenções.' : 'Aucune intervention.'
  return (
    <Volet icone={Clock} teinte="b" titre={t('proDash.clients.historique')}>
      {(tout ? faits : faits.slice(0, FAITS_MONTRES)).map(({ cle, icone, teinte, titre, detail, etat, ton }) => (
        <div key={cle} className="cl-h"><Tuile icone={icone} teinte={teinte} /><span><b>{titre}</b><small>{detail}</small></span><Statut ton={ton}>{etat}</Statut></div>
      ))}
      {faits.length > FAITS_MONTRES && (
        <button type="button" className="btn btn-sm" aria-expanded={tout} onClick={() => setTout(!tout)}>{suite(faits.length, tout, isPt)}</button>
      )}
      {termines > 0 && <p className="cap">{totalDesRendezVous(termines, chiffreAffairesDuClient(ligne.fiche), isPt)}</p>}
      {faits.length === 0 && <p className="cap">{manques.length > 0 ? phraseDuManque(lacune ?? 'ferme', isPt) : aucun}</p>}
      {faits.length > 0 && lacune && <p className="cap">{isPt ? 'Histórico incompleto' : 'Historique incomplet'}</p>}
    </Volet>
  )
}

/** « Tout voir (12) », ou le retour aux plus récents. */
function suite(combien: number, tout: boolean, isPt: boolean): string {
  if (tout) return isPt ? 'Ver menos' : 'Voir moins'
  return `${isPt ? 'Ver tudo' : 'Tout voir'} (${combien})`
}

/** « 2 interventions terminées · 150 € TTC » : les rendez-vous Vitfix, au prix que paie le client. */
function totalDesRendezVous(termines: number, montant: number, isPt: boolean): string {
  const nombre = compte(termines, isPt ? 'intervenção concluída' : 'intervention terminée', isPt ? 'intervenções concluídas' : 'interventions terminées', isPt)
  return montant > 0 ? `${nombre} · ${euros(montant)} ${isPt ? TTC_PT : 'TTC'}` : nombre
}
