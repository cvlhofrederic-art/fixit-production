'use client'

import { useId } from 'react'
import { CalendarClock, CalendarDays, Euro, FileText, Layers, MapPin, Megaphone, Pencil, Timer, Users } from 'lucide-react'
import { toast } from 'sonner'
import { cleDate } from '@/lib/agenda/dates'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { erreurDeLaBourse } from '@/lib/marches/erreurs'
import type { Certification } from '@/lib/marches/offres-publiees'
import { METIERS_RECHERCHES, type SaisieDeLOffre } from '@/lib/marches/recrutement'
import { Champ } from '../commun/Champ'
import { useSaisie } from '../commun/useSaisie'
import { fauteDeLOffre, LETTRES, offreAEnvoyer, type OffreEnSaisie, type TextesDeLOffre } from './saisie'
import { CERTIFICATIONS, dire, nomDuMetier, TYPES, URGENCES } from './textes'

export interface FormulaireOffreProps {
  saisie: OffreEnSaisie
  setSaisie: (changer: (avant: OffreEnSaisie) => OffreEnSaisie) => void
  /** Un envoi attend sa réponse. */
  enCours: boolean
  /** `null` une fois publiée, la phrase du serveur s'il refuse, `undefined` si un envoi est déjà parti. */
  publier: (offre: SaisieDeLOffre) => Promise<string | null | undefined>
  publiee: (envoyee: OffreEnSaisie) => void
  annuler: () => void
  pays: Country
}

/** « Nouvelle offre de sous-traitance ». Quitté sans publier, ou refusé par le serveur, il garde la saisie. */
export function FormulaireOffre({ saisie, setSaisie, enCours, publier, publiee, annuler, pays }: Readonly<FormulaireOffreProps>) {
  const isPt = useLocale() === 'pt'
  const titre = useId()
  const { textes, certifications } = saisie
  const { formulaire, champ, illisible, refuser } = useSaisie(textes, (changer) => setSaisie((avant) => ({ ...avant, textes: changer(avant.textes) })))

  const envoyer = async () => {
    if (enCours) return
    const faute = fauteDeLOffre(textes, illisible, cleDate(new Date()), isPt)
    if (faute) {
      refuser(faute)
      return
    }
    const refus = await publier(offreAEnvoyer(saisie, pays === 'FR'))
    if (refus === undefined) return
    if (refus === null) publiee(saisie)
    else toast.error(erreurDeLaBourse(refus, isPt))
  }
  const [enRoute, action] = isPt ? ['A publicar…', 'Publicar a oferta'] : ['Publication…', "Publier l'offre"]
  return (
    <form
      ref={formulaire} className="card se-form rc-form" aria-labelledby={titre} noValidate autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        void envoyer()
      }}
    >
      <h2 className="oc-h" id={titre}>{isPt ? 'Nova oferta de subempreitada' : 'Nouvelle offre de sous-traitance'}</h2>
      <Champ {...champ('title')} libelle={isPt ? 'Título da missão' : 'Titre de la mission'} icone={Pencil} couleur="a" type="text" maxLength={LETTRES.titre.max} required />
      <Champ {...champ('description')} genre="texte" libelle={isPt ? 'Descrição detalhada' : 'Description détaillée'} icone={FileText} couleur="a" rows={4} maxLength={LETTRES.description.max} required />
      <div className="oc-g3">
        <Mission champ={champ} pays={pays} isPt={isPt} />
        <Conditions champ={champ} isPt={isPt} />
      </div>
      <Certifications cochees={certifications} changer={(cochees) => setSaisie((avant) => ({ ...avant, certifications: cochees }))} pays={pays} isPt={isPt} />
      <div className="actions">
        <button type="button" className="btn" onClick={annuler}>{isPt ? 'Cancelar' : 'Annuler'}</button>
        <button type="submit" className="btn btn-y" aria-busy={enCours}><Megaphone className="i" aria-hidden="true" />{enCours ? enRoute : action}</button>
      </div>
    </form>
  )
}

type ChampDeSaisie = ReturnType<typeof useSaisie<TextesDeLOffre>>['champ']

/** Qui est recherché, où, et jusqu'à quand répondre. */
function Mission({ champ, pays, isPt }: Readonly<{ champ: ChampDeSaisie; pays: Country; isPt: boolean }>) {
  const choisir = isPt ? 'Escolher…' : 'Choisir…'
  return (
    <>
      <Champ {...champ('category')} genre="liste" libelle={isPt ? 'Especialidade pretendida' : 'Spécialité recherchée'} icone={Layers} couleur="v" required>
        <option value="">{choisir}</option>
        {METIERS_RECHERCHES.map(({ id }) => <option key={id} value={id}>{nomDuMetier(id, isPt)}</option>)}
      </Champ>
      <Champ {...champ('mission_type')} genre="liste" libelle={isPt ? 'Tipo de missão' : 'Type de mission'} icone={Layers} couleur="v" required>
        <option value="">{choisir}</option>
        {TYPES.map(({ id, nom }) => <option key={id} value={id}>{dire(nom, isPt)}</option>)}
      </Champ>
      <Champ {...champ('location_city')} libelle={isPt ? 'Cidade da obra' : 'Ville du chantier'} icone={MapPin} couleur="p" type="text" maxLength={LETTRES.ville.max} required />
      <Champ {...champ('location_postal')} libelle={isPt ? 'Código postal' : 'Code postal'} icone={MapPin} couleur="p" type="text" maxLength={10} placeholder={pays === 'FR' ? '00000' : '0000-000'} />
      <Champ {...champ('location_address')} libelle={isPt ? 'Morada da obra' : 'Adresse du chantier'} icone={MapPin} couleur="p" type="text" maxLength={500} />
      <Champ {...champ('deadline')} libelle={isPt ? 'Data limite de candidatura' : 'Date limite de candidature'} icone={CalendarClock} couleur="a" type="date" required />
    </>
  )
}

function Conditions({ champ, isPt }: Readonly<{ champ: ChampDeSaisie; isPt: boolean }>) {
  return (
    <>
      <Champ {...champ('start_date')} libelle={isPt ? 'Data de início pretendida' : 'Date de début souhaitée'} icone={CalendarDays} couleur="b" type="date" />
      <Champ {...champ('duration_text')} libelle={isPt ? 'Duração estimada' : 'Durée estimée'} icone={Timer} couleur="b" type="text" maxLength={200} placeholder={isPt ? 'Ex.: 3 semanas' : 'Ex. : 3 semaines'} />
      <Champ {...champ('nb_intervenants_souhaite')} libelle={isPt ? 'Número de profissionais' : 'Nombre de professionnels'} icone={Users} couleur="v" type="number" min="1" step="1" />
      <Champ {...champ('budget_min')} libelle={isPt ? 'Valor mínimo (€)' : 'Montant minimum (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" />
      <Champ {...champ('budget_max')} libelle={isPt ? 'Valor máximo (€)' : 'Montant maximum (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" />
      <Champ {...champ('urgency')} genre="liste" libelle={isPt ? 'Urgência' : 'Urgence'} icone={Layers} couleur="v">
        {URGENCES.map(({ id, nom }) => <option key={id} value={id}>{dire(nom, isPt)}</option>)}
      </Champ>
    </>
  )
}

interface CertificationsProps {
  cochees: ReadonlySet<Certification>
  changer: (cochees: ReadonlySet<Certification>) => void
  pays: Country
  isPt: boolean
}

function Certifications({ cochees, changer, pays, isPt }: Readonly<CertificationsProps>) {
  const id = useId()
  // Qualibat est une certification française.
  const proposees: Certification[] = pays === 'FR' ? ['rc', 'decennale', 'qualibat'] : ['rc', 'decennale']
  const basculer = (nom: Certification) => {
    const suite = new Set(cochees)
    if (!suite.delete(nom)) suite.add(nom)
    changer(suite)
  }
  return (
    <div className="fld">
      {/* Le titre nomme toutes les cases : `htmlFor` vise leur groupe, un clic dessus n'en coche aucune. */}
      <label id={`${id}-titre`} htmlFor={id}>{isPt ? 'Certificações exigidas' : 'Certifications exigées'}</label>
      <div className="rc-certs" id={id} role="group" aria-labelledby={`${id}-titre`}>
        {proposees.map((nom) => (
          <label key={nom} className="oc-chk"><input type="checkbox" checked={cochees.has(nom)} onChange={() => basculer(nom)} /> {dire(CERTIFICATIONS[nom].nom, isPt)}</label>
        ))}
      </div>
      {cochees.size > 0 && <small className="cap" role="alert">{avertissement(isPt)}</small>}
    </div>
  )
}

const avertissement = (isPt: boolean): string => (isPt
  ? 'A Vitfix ainda não verifica nenhum certificado: um anúncio que exija um não pode receber candidaturas.'
  : "Vitfix ne vérifie encore aucune attestation : une annonce qui en exige une ne peut recevoir aucune candidature.")
