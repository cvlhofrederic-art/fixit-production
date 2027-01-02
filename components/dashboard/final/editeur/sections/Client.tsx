'use client'

import type { ReactNode } from 'react'
import { Building2, ClipboardList, Contact, Globe, Layers, Mail, MapPin, Phone, User, type LucideIcon } from 'lucide-react'
import { Champ } from '../../commun/Champ'
import { classes } from '../../commun/classes'
import { useCadre } from '../cadre'
import { Section } from '../Section'
import { ChampTexte } from './ChampsDuDocument'
import { ChoixDuClient, RaccourcisDuClient, useClientsConnus } from './ClientConnu'
import { FenetreClients } from './FenetreClients'
import { CaseDuLieu, ChampsDuLieu, useLieuDifferent } from './LieuDIntervention'
import { useTextes } from './textes'

const TYPES: ReadonlyArray<{ type: 'particulier' | 'professionnel'; icone: LucideIcon; pt: string; fr: string }> = [
  { type: 'particulier', icone: User, pt: 'Particular', fr: 'Particulier' },
  { type: 'professionnel', icone: Building2, pt: 'Profissional', fr: 'Professionnel' },
]

/** Particulier ou professionnel. Devenu particulier, le client perd son numéro fiscal : il le ferait traiter en professionnel. */
function TypeDeClient() {
  const { ed, lecture } = useCadre()
  const { isPt } = useTextes()
  return (
    <div className="oc-seg sm" role="radiogroup" aria-label={isPt ? 'Tipo de cliente' : 'Type de client'}>
      {TYPES.filter(({ type }) => !lecture || type === ed.clientType).map(({ type, icone: Icone, pt, fr }) => (
        <button type="button" key={type} className={classes(type === ed.clientType && 'on')} role="radio" aria-checked={type === ed.clientType} onClick={() => ed.changerTypeClient(type)}>
          <Icone className="i" aria-hidden="true" />{isPt ? pt : fr}
        </button>
      ))}
    </div>
  )
}

/**
 * Nom et prénom d'un particulier. Un nom reçu d'un seul tenant (rendez-vous, client d'un document) se montre dans « Nom »,
 * au lieu de champs vides sous un document qui le porte ; écrire le prénom l'y garde. Les vider tous deux vide aussi le nom
 * du document, qui sinon garderait la dernière lettre tapée.
 */
function NomDuParticulier() {
  const { ed } = useCadre()
  const { isPt } = useTextes()
  const { nifFacultatif, clientSiret, setClientSiret } = ed
  const { clientFirstName: prenom, clientLastName: famille, clientName, setClientFirstName, setClientLastName, setClientName } = ed
  const nom = prenom || famille ? famille : clientName
  const changer = (nouveauPrenom: string, nouveauNom: string) => {
    if (nouveauPrenom !== prenom) setClientFirstName(nouveauPrenom)
    if (nouveauNom !== famille) setClientLastName(nouveauNom)
    if (`${nouveauPrenom}${nouveauNom}`.trim() === '') setClientName('')
  }
  return (
    <>
      <ChampTexte libelle={isPt ? 'Apelido' : 'Nom'} requis icone={User} couleur="v" valeur={nom} changer={(valeur) => changer(prenom, valeur)} />
      <ChampTexte libelle={isPt ? 'Nome próprio' : 'Prénom'} requis icone={User} couleur="v" valeur={prenom} changer={(valeur) => changer(valeur, nom)} />
      {nifFacultatif && (
        <ChampTexte
          libelle={isPt ? 'NIF (opcional)' : 'NIF (facultatif)'} icone={Contact} couleur="m" exemple={isPt ? '9 dígitos' : '9 chiffres'} saisie={{ inputMode: 'numeric' }}
          valeur={clientSiret} changer={setClientSiret}
        />
      )}
    </>
  )
}

/** Nom et numéro fiscal d'un professionnel. */
function NomDuProfessionnel() {
  const { ed } = useCadre()
  const { isPt, enPortugal, numeroFiscal } = useTextes()
  const chiffres = enPortugal ? 9 : 14
  return (
    <>
      <ChampTexte libelle={isPt ? 'Nome' : 'Nom'} requis icone={User} couleur="v" valeur={ed.clientName} changer={ed.setClientName} />
      <ChampTexte
        libelle={numeroFiscal} requis icone={Contact} couleur="m" exemple={`${chiffres} ${isPt ? 'dígitos' : 'chiffres'}`} saisie={{ inputMode: 'numeric' }}
        valeur={ed.clientSiret} changer={ed.setClientSiret}
      />
    </>
  )
}

const EXEMPLES_DE_CODE_POSTAL: Readonly<Record<string, string>> = { Portugal: '0000-000', France: '00000' }

/** Rue, code postal et localité : l'adresse du document s'en compose. */
function AdresseDuClient() {
  const { ed, lecture } = useCadre()
  const { isPt } = useTextes()
  const detaillee = [ed.clientStreet, ed.clientFloor, ed.clientApartmentNumber, ed.clientPostalCode, ed.clientCity].some((texte) => texte.trim() !== '')
  // Ancien document, ou adresse reçue sur une ligne : elle est au PDF, elle doit se voir.
  const surUneLigne = detaillee ? '' : ed.clientAddress
  return (
    <>
      <ChampTexte
        libelle={isPt ? 'Morada' : 'Adresse'} requis icone={MapPin} couleur="p" valeur={lecture ? ed.clientStreet || surUneLigne : ed.clientStreet} changer={ed.setClientStreet}
        aide={!lecture && surUneLigne && `${isPt ? 'No documento: ' : 'Sur le document : '}${surUneLigne}`}
      />
      <ChampTexte
        libelle={isPt ? 'Código postal' : 'Code postal'} requis accessoire={surUneLigne !== ''} icone={MapPin} couleur="p" exemple={EXEMPLES_DE_CODE_POSTAL[ed.clientCountry]}
        valeur={ed.clientPostalCode} changer={ed.setClientPostalCode}
      />
      <ChampTexte libelle={isPt ? 'Localidade' : 'Localité'} requis accessoire={surUneLigne !== ''} icone={MapPin} couleur="p" valeur={ed.clientCity} changer={ed.setClientCity} />
    </>
  )
}

/** Pays, enregistrés en français. */
const PAYS = ['France', 'Portugal', 'Belgique', 'Suisse', 'Luxembourg', 'Espagne', 'Autre'] as const

/** Contact, précisions de l'adresse et ordre de service : le logiciel les demande, la maquette ne les montre pas. */
function Precisions() {
  const { ed } = useCadre()
  const { tx, exemple } = useTextes()
  const connus: readonly string[] = PAYS
  return (
    <>
      <ChampTexte libelle={tx('Email')} nature="email" accessoire icone={Mail} couleur="t" exemple={exemple('email')} valeur={ed.clientEmail} changer={ed.setClientEmail} />
      <ChampTexte libelle={tx('Téléphone')} accessoire icone={Phone} couleur="t" exemple={exemple('telephone')} valeur={ed.clientPhone} changer={ed.setClientPhone} />
      <ChampTexte libelle={tx('Étage')} accessoire icone={Layers} couleur="v" exemple="3" valeur={ed.clientFloor} changer={ed.setClientFloor} />
      <ChampTexte libelle={tx('N° appartement')} accessoire icone={Building2} couleur="m" exemple="12" valeur={ed.clientApartmentNumber} changer={ed.setClientApartmentNumber} />
      <Champ genre="liste" libelle={tx('Pays')} icone={Globe} couleur="b" value={ed.clientCountry} onChange={(e) => ed.setClientCountry(e.target.value)}>
        {!connus.includes(ed.clientCountry) && <option value={ed.clientCountry}>{ed.clientCountry}</option>}
        {PAYS.map((pays) => <option key={pays} value={pays}>{tx(pays)}</option>)}
      </Champ>
      {ed.clientType === 'professionnel' && ed.docType === 'facture' && (
        <ChampTexte
          libelle={tx('Ordre de service')} accessoire icone={ClipboardList} couleur="a" exemple={tx('N° ordre de service / bon de commande')}
          valeur={ed.ordreDeService} changer={ed.setOrdreDeService}
        />
      )}
    </>
  )
}

/** Identité et adresse, après le client choisi. */
function Identite({ choix }: Readonly<{ choix: ReactNode }>) {
  const { ed } = useCadre()
  return (
    <div className="oc-g2">
      {choix}
      {ed.clientType === 'particulier' ? <NomDuParticulier /> : <NomDuProfessionnel />}
      <AdresseDuClient />
    </div>
  )
}

function IdentiteEnLecture() {
  const { ed } = useCadre()
  const { isPt } = useTextes()
  return <Identite choix={<ChampTexte libelle={isPt ? 'Cliente' : 'Client'} icone={User} couleur="v" valeur={ed.clientName} changer={ed.setClientName} />} />
}

function IdentiteEnSaisie() {
  const connus = useClientsConnus()
  return (
    <>
      <RaccourcisDuClient {...connus} />
      <Identite choix={<ChoixDuClient {...connus} />} />
      <FenetreClients />
    </>
  )
}

/** Client du document, son adresse, et le lieu des travaux. */
export function Client() {
  const { lecture } = useCadre()
  const { isPt } = useTextes()
  const lieu = useLieuDifferent()
  return (
    <Section cle="client" titre={isPt ? 'INFORMAÇÕES DO CLIENTE' : 'INFORMATIONS DU CLIENT'}>
      <TypeDeClient />
      {lecture ? <IdentiteEnLecture /> : <IdentiteEnSaisie />}
      <CaseDuLieu {...lieu} />
      <div className={classes('oc-g2', !lieu.different && 'ft-sub')}>
        {lieu.different && <ChampsDuLieu />}
        <Precisions />
      </div>
    </Section>
  )
}
