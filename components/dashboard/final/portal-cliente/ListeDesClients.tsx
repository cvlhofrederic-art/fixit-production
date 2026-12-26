'use client'

import { useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { montantDe } from '../chantiers/lignes'
import { FAMILLES, type Famille } from '../clients/lignes'
import { Avatar } from '../commun/Avatar'
import { TONS_DES_STATUTS, type Chantier } from '../commun/chantier'
import { classes, COUPER, couperUnMotLong } from '../commun/classes'
import { gestesDeDepliage } from '../commun/depliage'
import { EtatVide } from '../commun/EtatVide'
import { Categorie, Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, compte, euros, jourMoisAnnee, nomCourt, POINT } from '../commun/formats'
import { phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { ouverture } from '../commun/TableauAdaptatif'
import type { LigneClient } from './lignes'

/** Famille d'un seul client ; `FAMILLES` les nomme au pluriel. */
const TYPES: Readonly<Record<Famille, { pt: string; fr: string }>> = {
  particuliers: { pt: 'Particular', fr: 'Particulier' },
  coproprietes: { pt: 'Administração', fr: 'Administration' },
  institutions: { pt: 'Instituição', fr: 'Institution' },
  architectes: { pt: 'Arquiteto', fr: 'Architecte' },
  entreprises: { pt: 'Empresa', fr: 'Entreprise' },
}

interface OptionsDuClient {
  /** Pourquoi la liste des chantiers n'est pas entière : ils se montrent, mais ne se comptent ni ne s'additionnent. */
  manque?: Manque
  /** Pourquoi un contact peut manquer dans la Base clients. */
  manqueDesContacts?: Manque
  /** Absent si ce compte n'ouvre pas Chantiers. */
  ouvrirChantier?: (id: string) => void
  isPt: boolean
}

interface ListeDesClientsProps extends OptionsDuClient {
  lignes: readonly LigneClient[]
  relire: () => void
}

/** Clients des chantiers : un clic sur une ligne, ou Entrée sur le nom, montre ses contacts et ses chantiers. */
export default function ListeDesClients({ lignes, relire, ...options }: Readonly<ListeDesClientsProps>) {
  const { manque, isPt } = options
  const [choisi, setChoisi] = useState<string>()
  // Un client dont le dernier chantier vient d'être annulé ne se rouvre pas de lui-même s'il revient.
  const ouvert = lignes.some(({ cle }) => cle === choisi) ? choisi : undefined
  if (choisi !== ouvert) setChoisi(ouvert)
  const { auClic, titre } = gestesDeDepliage(ouvert, (cle: string) => setChoisi(cle === ouvert ? undefined : cle))
  const nom = isPt ? 'Os seus clientes' : 'Vos clients'
  return (
    <article className="card tcard">
      <div className="card-h"><h2 className="card-t strong">{manque ? nom : `${nom} (${lignes.length})`}</h2></div>
      <div className="pt-l">
        {lignes.map((ligne) => {
          const deplie = ligne.cle === ouvert
          return (
            <div key={ligne.cle} className={classes('pt-r', deplie && 'on')}>
              {/* Le clavier et les lecteurs d'écran passent par le nom, qui est un bouton. */}
              <div className="pt-h" onClick={auClic(ligne.cle)} role="presentation">
                <Avatar nom={ligne.nom} className="mg-av" />
                <span className="c2"><b {...titre(ligne.cle)} style={COUPER}>{ligne.nom}</b><small>{resume(ligne, manque, isPt)}</small></span>
                <Categorie teinte={FAMILLES[ligne.famille].teinte} titre={ligne.type}>{TYPES[ligne.famille][isPt ? 'pt' : 'fr']}</Categorie>
              </div>
              {deplie && <Detail ligne={ligne} {...options} />}
            </div>
          )
        })}
        {lignes.length === 0 && <AucunClient manque={manque} relire={relire} isPt={isPt} />}
      </div>
      {lignes.length > 0 && manque && <p className="vazio">{phraseDuManque(manque, isPt)}</p>}
    </article>
  )
}

/** « 2 chantiers · 1 234 € » ; un montant jamais saisi n'est pas un zéro. */
function resume({ chantiers, montant }: LigneClient, manque: Manque | undefined, isPt: boolean): string {
  const nombre = compte(chantiers.length, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)
  if (manque) return `${isPt ? 'Pelo menos' : 'Au moins'} ${nombre}`
  return montant > 0 ? `${nombre} · ${euros(montant)}` : nombre
}

function AucunClient({ manque, relire, isPt }: Readonly<{ manque?: Manque; relire: () => void; isPt: boolean }>) {
  if (!manque) return <p className="vazio">{isPt ? 'Ainda não há clientes com obras' : 'Pas encore de clients avec des chantiers'}</p>
  return (
    <EtatVide titre={phraseDuManque(manque, isPt)}>
      {manque === 'non lue' && (
        <button type="button" className="btn btn-y" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      )}
    </EtatVide>
  )
}

function Detail({ ligne, manqueDesContacts, ouvrirChantier, isPt }: Readonly<OptionsDuClient & { ligne: LigneClient }>) {
  const { telephone, email, adresse, designation, chantiers } = ligne
  const absent = manqueDesContacts ? phraseDuManque(manqueDesContacts, isPt) : ABSENT
  const contacts: ReadonlyArray<readonly [nom: string, valeur: ReactNode]> = [
    [isPt ? 'Telefone' : 'Téléphone', telephone], [isPt ? 'Email' : 'E-mail', email],
    [designation || (isPt ? 'Morada principal' : 'Adresse principale'), adresse],
  ]
  return (
    <div className="pt-d">
      <section>
        <h3>{isPt ? 'Contactos' : 'Contacts'}</h3>
        <dl className="rc-dl">{contacts.map(([nom, valeur]) => <div key={nom}><dt>{nom}</dt><dd style={COUPER}>{valeur || absent}</dd></div>)}</dl>
      </section>
      <section>
        <h3>{isPt ? 'Obras associadas' : 'Chantiers associés'}</h3>
        {chantiers.map((chantier) => <LigneChantier key={chantier.id} chantier={chantier} ouvrir={ouvrirChantier} isPt={isPt} />)}
      </section>
    </div>
  )
}

function LigneChantier({ chantier, ouvrir, isPt }: Readonly<{ chantier: Chantier; ouvrir?: (id: string) => void; isPt: boolean }>) {
  const { id, numero, titre, adresse, statut, fiche } = chantier
  const montant = montantDe(chantier)
  const nom = [numero, nomCourt(titre) || (isPt ? 'Obra' : 'Chantier')].filter(Boolean).join(POINT)
  // Comme la maquette, sans le code postal : l'adresse entière se lit au survol.
  const lieu = [fiche.adresse, fiche.ville].filter(Boolean).join(', ')
  const precisions = [lieu, periodeDe(chantier, isPt), montant > 0 && euros(montant)].filter(Boolean).join(POINT)
  const { icone, teinte } = metierDe(titre)
  return (
    <div className={classes('cl-h', ouvrir && 'ax-abre')} style={couperUnMotLong(`${nom} ${adresse}`)} {...(ouvrir && { ...ouverture(() => ouvrir(id)), role: 'button' })}>
      <Tuile icone={icone} teinte={teinte} />
      <span><b>{nom}</b>{precisions && <small title={adresse || undefined}>{precisions}</small>}</span>
      <Statut ton={TONS_DES_STATUTS[statut]}>{libelleStatut(statut, isPt)}</Statut>
    </div>
  )
}

/** « 01/02/2030 au 15/03/2030 », ou la seule date connue. */
function periodeDe({ debut, fin }: Chantier, isPt: boolean): string | undefined {
  if (debut && fin) return `${jourMoisAnnee(debut)} ${isPt ? 'a' : 'au'} ${jourMoisAnnee(fin)}`
  if (debut) return `${isPt ? 'início' : 'début'} ${jourMoisAnnee(debut)}`
  if (fin) return `${isPt ? 'fim' : 'fin'} ${jourMoisAnnee(fin)}`
}
