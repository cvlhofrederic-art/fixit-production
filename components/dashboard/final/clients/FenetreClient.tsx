'use client'

import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Contact, FileText, Globe, House, Mail, MapPin, Pencil, Phone, Plus, User, X } from 'lucide-react'
import { toast } from 'sonner'
import type { BaseClients } from '@/hooks/dashboard/useClients'
import {
  designationDeDepart, familleDuType, PAYS_DU_CLIENT, TYPES_DE_CLIENT,
  type FamilleDeClient, type FicheClient, type FormulaireClient,
} from '@/lib/base-clients'
import type { Country } from '@/lib/config/companyTypes'
import { useTranslation } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { INSECABLE } from '../commun/formats'
import { adresseSurUneLigne, NOM_DU_NUMERO, nomDuPays, PAYS_DE_LA_SOCIETE } from './lignes'
import { changeDeNom, erreurDe, estParticulier, type ErreurDeSaisie } from './saisie'

interface FenetreClientProps extends Pick<BaseClients, 'formulaire' | 'setFormulaire' | 'designations' | 'ajouterLieu' | 'modifierLieu' | 'retirerLieu' | 'enregistrer'> {
  /** Fiche à modifier ; absente pour un nouveau client. */
  fiche?: FicheClient
  /** Des chantiers, des devis ou des factures portent le nom de cette fiche. */
  rattachee: boolean
  paysSociete: Country
  /** La fiche est enregistrée ; la fenêtre s'est fermée. */
  enregistre: (fiche: FicheClient) => void
  fermer: () => void
}

/** Fenêtre « Nouveau client » ou « Modifier le client ». Fermée sans enregistrer, elle garde la saisie pour la fois suivante. */
export default function FenetreClient({ fiche, rattachee, paysSociete, enregistre, fermer, ...base }: Readonly<FenetreClientProps>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const { formulaire, setFormulaire, enregistrer } = base
  const [erreur, setErreur] = useState<ErreurDeSaisie>()
  const [numeroRetire, setNumeroRetire] = useState(fiche?.siret ?? '')
  const particulier = estParticulier(formulaire)
  const { firstName, lastName, name, siret, phone, email, notes } = formulaire

  const saisir = (champs: Partial<FormulaireClient>) => {
    setErreur(undefined)
    setFormulaire({ ...formulaire, ...champs })
  }
  const changerDeType = (type: string) => {
    if (familleDuType(type) === familleDuType(formulaire.type)) return saisir({ type })
    // Un client qui garde un numéro reste rangé parmi les professionnels : il part avec le type, et revient avec lui.
    setNumeroRetire(siret)
    saisir({ type, mainAddressLabel: designationDeDepart(particulier, t), siret: particulier ? numeroRetire : '' })
  }

  const valider = () => {
    const aCorriger = erreurDe(formulaire, fiche, paysSociete, isPt)
    setErreur(aCorriger)
    if (aCorriger) return
    let enregistree: FicheClient | null
    try {
      enregistree = enregistrer()
    } catch (raison) {
      console.error('[clients] fiche non enregistrée :', raison)
      setErreur({ message: isPt
        ? 'O navegador não tem espaço para guardar esta ficha: nada foi registado.'
        : "Le navigateur n'a plus de place pour garder cette fiche : rien n'a été enregistré." })
      return
    }
    if (!enregistree) {
      toast.error(isPt ? 'Esta ficha já não existe: nada foi registado.' : "Cette fiche n'existe plus : rien n'a été enregistré.")
      return
    }
    const creation = isPt ? `Cliente ${enregistree.name} criado` : `Client ${enregistree.name} créé`
    const modification = isPt ? 'Cliente atualizado' : 'Client mis à jour'
    toast.success(fiche ? modification : creation)
    enregistre(enregistree)
  }

  const choix = (famille: FamilleDeClient) => TYPES_DE_CLIENT.filter(({ group }) => group === famille)
    .map(({ value, label, labelPt }) => <option key={value} value={value}>{isPt ? labelPt : label}</option>)
  const autreNom = isPt
    ? 'As obras, os orçamentos e as faturas têm o nome antigo: deixarão de estar associados a esta ficha.'
    : "Les chantiers, devis et factures portent l'ancien nom : ils ne seront plus rattachés à cette fiche."
  const aideDuNom = fiche && rattachee && changeDeNom(formulaire, fiche) ? autreNom : undefined
  const nomManquant = erreur?.champ === 'nom'
  const entete = fiche
    ? { avatar: <Avatar nom={fiche.name} className="dlg-av" />, titre: `${isPt ? 'Editar cliente' : 'Modifier le client'} · ${fiche.name}` }
    : { icone: User, couleur: 'v' as const, titre: isPt ? 'Novo cliente' : 'Nouveau client' }
  const action = { creer: isPt ? 'Criar o cliente' : 'Créer le client', modifier: isPt ? 'Guardar alterações' : 'Enregistrer les modifications' }
  return (
    <Fenetre
      {...entete} ecran={isPt ? 'Clientes' : 'Clients'} large avecAnnuler action={fiche ? action.modifier : action.creer}
      erreur={erreur?.message} fermer={fermer} valider={valider}
    >
      <Champ genre="liste" libelle={isPt ? 'Tipo de cliente' : 'Type de client'} icone={User} couleur="v" value={formulaire.type} onChange={(e) => changerDeType(e.target.value)}>
        <optgroup label={t('proDash.clients.particuliersB2C')}>{choix('b2c')}</optgroup>
        <optgroup label={t('proDash.clients.professionnelsB2B')}>{choix('b2b')}</optgroup>
      </Champ>
      {particulier ? (
        <div className="oc-g2">
          <Champ
            libelle={isPt ? 'Nome próprio' : 'Prénom'} icone={User} couleur="v" required autoComplete="off" enErreur={nomManquant}
            value={firstName} onChange={(e) => saisir({ firstName: e.target.value })}
          />
          <Champ
            libelle={isPt ? 'Apelido' : 'Nom'} icone={User} couleur="v" required autoComplete="off" enErreur={nomManquant}
            aide={aideDuNom} value={lastName} onChange={(e) => saisir({ lastName: e.target.value })}
          />
        </div>
      ) : (
        <div className="oc-g2">
          <Champ
            libelle={isPt ? 'Denominação social' : 'Raison sociale'} icone={Pencil} couleur="a" required autoComplete="off" enErreur={nomManquant}
            aide={aideDuNom} value={name} onChange={(e) => saisir({ name: e.target.value })}
          />
          <Champ
            libelle={NOM_DU_NUMERO[paysSociete]} icone={Contact} couleur="m" inputMode="numeric" autoComplete="off" enErreur={erreur?.champ === 'numero'}
            value={siret} onChange={(e) => saisir({ siret: e.target.value })}
          />
        </div>
      )}
      <div className="oc-g2">
        <Champ
          libelle={isPt ? 'Telefone' : 'Téléphone'} icone={Phone} couleur="t" type="tel" autoComplete="off"
          value={phone} onChange={(e) => saisir({ phone: e.target.value })}
        />
        <Champ
          libelle={isPt ? 'Email' : 'E-mail'} icone={Mail} couleur="t" type="email" autoComplete="off"
          value={email} onChange={(e) => saisir({ email: e.target.value })}
        />
      </div>
      <AdressePrincipale formulaire={formulaire} saisir={saisir} designations={base.designations} fiche={fiche} />
      <LieuxDIntervention {...base} />
      <Champ
        genre="texte" libelle={isPt ? 'Notas internas' : 'Notes internes'} icone={FileText} couleur="a" rows={2} placeholder={t('proDash.clients.notesPlaceholder')}
        value={notes} onChange={(e) => saisir({ notes: e.target.value })}
      />
    </Fenetre>
  )
}

// ── Adresse principale ───────────────────────────────────────────────────────

interface AdressePrincipaleProps extends Pick<BaseClients, 'formulaire' | 'designations'>, Pick<FenetreClientProps, 'fiche'> {
  saisir: (champs: Partial<FormulaireClient>) => void
}

/** Une valeur enregistrée hors de la liste proposée reste un choix. */
const avecLaSienne = (proposees: readonly string[], sienne: string): string[] => [...new Set([...proposees, sienne])]

function AdressePrincipale({ formulaire, saisir, designations, fiche }: Readonly<AdressePrincipaleProps>) {
  const isPt = useTranslation().locale === 'pt'
  const { mainAddressLabel, street, floor, apartmentNumber, postalCode, city, country } = formulaire
  // Une ancienne adresse, sur une ligne, n'entre pas dans ces champs : elle reste enregistrée tant qu'ils sont vides.
  const enregistree = fiche && adresseSurUneLigne(fiche)
  return (
    <>
      <h3 className="oc-h3 jn-h"><Tuile icone={MapPin} teinte="p" />{isPt ? 'Morada principal' : 'Adresse principale'}</h3>
      <div className="cl-mor">
        <Champ genre="liste" libelle={isPt ? 'Designação' : 'Désignation'} icone={House} couleur="p" value={mainAddressLabel} onChange={(e) => saisir({ mainAddressLabel: e.target.value })}>
          {avecLaSienne(designations, mainAddressLabel).map((designation) => <option key={designation}>{designation}</option>)}
        </Champ>
        <Champ
          libelle={isPt ? 'Rua e n.º' : 'Rue et n°'} icone={MapPin} couleur="p" autoComplete="off" value={street} onChange={(e) => saisir({ street: e.target.value })}
          aide={enregistree && (isPt ? `Registada: ${enregistree}` : `Enregistrée${INSECABLE}: ${enregistree}`)}
        />
        <Champ libelle={isPt ? 'Andar' : 'Étage'} icone={Pencil} couleur="a" autoComplete="off" value={floor} onChange={(e) => saisir({ floor: e.target.value })} />
        <Champ libelle={isPt ? 'Fração' : 'Lot'} icone={Pencil} couleur="a" autoComplete="off" value={apartmentNumber} onChange={(e) => saisir({ apartmentNumber: e.target.value })} />
        <Champ
          libelle={isPt ? 'Código postal' : 'Code postal'} icone={MapPin} couleur="p" autoComplete="off" placeholder={country === PAYS_DE_LA_SOCIETE.PT ? '0000-000' : '00000'}
          value={postalCode} onChange={(e) => saisir({ postalCode: e.target.value })}
        />
        <Champ libelle={isPt ? 'Localidade' : 'Localité'} icone={MapPin} couleur="p" autoComplete="off" value={city} onChange={(e) => saisir({ city: e.target.value })} />
        <Champ genre="liste" libelle={isPt ? 'País' : 'Pays'} icone={Globe} couleur="b" value={country} onChange={(e) => saisir({ country: e.target.value })}>
          {avecLaSienne(PAYS_DU_CLIENT, country).map((pays) => <option key={pays} value={pays}>{nomDuPays(pays, isPt)}</option>)}
        </Champ>
      </div>
    </>
  )
}

// ── Lieux d'intervention ─────────────────────────────────────────────────────

function LieuxDIntervention({ formulaire, ajouterLieu, modifierLieu, retirerLieu }: Readonly<Pick<BaseClients, 'formulaire' | 'ajouterLieu' | 'modifierLieu' | 'retirerLieu'>>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const liste = useRef<HTMLDivElement>(null)
  const ajout = useRef<HTMLButtonElement>(null)
  const ajouter = () => {
    flushSync(ajouterLieu)
    liste.current?.querySelector<HTMLInputElement>('.cl-loc:last-child input')?.focus()
  }
  const noms = {
    libelle: isPt ? 'Designação (ex.: Obra da Rua Nova)' : 'Désignation (ex. : Chantier de la rue Nova)',
    adresse: t('proDash.clients.adresseComplete'), retirer: isPt ? 'Retirar' : 'Retirer',
  }
  return (
    <>
      <h3 className="oc-h3 jn-h"><Tuile icone={MapPin} teinte="p" />{t('proDash.clients.lieuxIntervention')}</h3>
      <div ref={liste}>
        {formulaire.interventionAddresses.map(({ id, label, address }) => (
          <div key={id} className="cl-loc">
            <input aria-label={isPt ? 'Designação' : 'Désignation'} placeholder={noms.libelle} autoComplete="off" value={label} onChange={(e) => modifierLieu(id, 'label', e.target.value)} />
            {/* La maquette sépare la rue, le code postal et la localité ; le logiciel garde l'adresse d'un lieu sur une ligne. */}
            <input
              aria-label={isPt ? 'Morada' : 'Adresse'} placeholder={noms.adresse} autoComplete="off" style={{ gridColumn: '2 / -2' }}
              value={address} onChange={(e) => modifierLieu(id, 'address', e.target.value)}
            />
            <button
              type="button" className="oc-x" aria-label={`${noms.retirer} ${label || address}`.trim()}
              // Le bouton disparaît avec sa ligne : le focus reste dans la fenêtre.
              onClick={() => { retirerLieu(id); ajout.current?.focus() }}
            >
              <X className="i" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-sm" ref={ajout} onClick={ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar um local' : 'Ajouter une adresse'}</button>
    </>
  )
}
