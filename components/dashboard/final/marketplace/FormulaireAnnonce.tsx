'use client'

import { useId } from 'react'
import { CalendarDays, Euro, FileText, Flag, Layers, MapPin, Megaphone, Package, Pencil, Phone, User } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { ETATS, TYPES } from '@/lib/marketplace/annonces'
import { MARKETPLACE_CATEGORIES } from '@/lib/marketplace-btp-types'
import { Champ } from '../commun/Champ'
import { useSaisie } from '../commun/useSaisie'
import { fauteDeLAnnonce, LETTRES, seLoue, seVend, type AnnonceEnSaisie, type TextesDeLAnnonce } from './saisie'
import { nomDeLaCategorie, nomDeLEtat, nomDuType, publierLAnnonce } from './textes'

interface FormulaireAnnonceProps {
  saisie: AnnonceEnSaisie
  setSaisie: (changer: (avant: AnnonceEnSaisie) => AnnonceEnSaisie) => void
  /** Un envoi attend sa réponse. */
  enCours: boolean
  /** La saisie est sans faute. */
  envoyer: (saisie: AnnonceEnSaisie) => void
  annuler: () => void
}

/** Nouvelle annonce, ou annonce à modifier. Quitté sans enregistrer, ou refusé par le serveur, il garde la saisie. */
export function FormulaireAnnonce({ saisie, setSaisie, enCours, envoyer, annuler }: Readonly<FormulaireAnnonceProps>) {
  const isPt = useLocale() === 'pt'
  const titre = useId()
  const { origine, textes } = saisie
  const { formulaire, champ, illisible, refuser } = useSaisie(textes, (changer) => setSaisie((avant) => ({ ...avant, textes: changer(avant.textes) })))
  const nouvelle = isPt ? 'Novo anúncio' : 'Nouvelle annonce'
  const controler = () => {
    if (enCours) return
    const faute = fauteDeLAnnonce(saisie, illisible, isPt)
    if (faute) refuser(faute)
    else envoyer(saisie)
  }
  return (
    <form
      ref={formulaire} className="card se-form rc-form" aria-labelledby={titre} noValidate autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        controler()
      }}
    >
      <h2 className="oc-h" id={titre}>{origine ? modifierLAnnonce(isPt) : nouvelle}</h2>
      <div className="oc-g3">
        <Objet champ={champ} type={textes.type_annonce} isPt={isPt} />
        <Details champ={champ} type={textes.type_annonce} isPt={isPt} />
      </div>
      <Champ {...champ('description')} genre="texte" libelle={isPt ? 'Descrição' : 'Description'} icone={FileText} couleur="a" rows={3} maxLength={LETTRES.description} placeholder={isPt ? 'Características técnicas, acessórios incluídos, condições...' : 'Caractéristiques techniques, accessoires inclus, conditions...'} />
      <div className="actions">
        {origine && <button type="button" className="btn" onClick={annuler}>{isPt ? 'Cancelar' : 'Annuler'}</button>}
        <button type="submit" className="btn btn-y" aria-busy={enCours}><Megaphone className="i" aria-hidden="true" />{actionDe(Boolean(origine), enCours, isPt)}</button>
      </div>
    </form>
  )
}

export const modifierLAnnonce = (isPt: boolean): string => (isPt ? 'Editar anúncio' : "Modifier l'annonce")

function actionDe(modification: boolean, enCours: boolean, isPt: boolean): string {
  if (modification && enCours) return isPt ? 'A guardar…' : 'Enregistrement…'
  if (modification) return isPt ? 'Guardar alterações' : 'Enregistrer les modifications'
  if (enCours) return isPt ? 'A publicar…' : 'Publication…'
  return publierLAnnonce(isPt)
}

interface PartieProps {
  champ: ReturnType<typeof useSaisie<TextesDeLAnnonce>>['champ']
  type: string
  isPt: boolean
}

const PRIX = { icone: Euro, couleur: 'g', type: 'number', min: '0', step: 'any' } as const

/** Ce qui est proposé, et à quel prix. */
function Objet({ champ, type, isPt }: Readonly<PartieProps>) {
  const choisir = isPt ? 'Escolher…' : 'Choisir…'
  return (
    <>
      <Champ {...champ('title')} libelle={isPt ? 'Título' : 'Titre'} icone={Pencil} couleur="a" type="text" maxLength={LETTRES.titre} required placeholder={isPt ? 'Ex.: Escavadora 3 t' : 'Ex. : Pelleteuse 3 t'} />
      <Champ {...champ('categorie')} genre="liste" libelle={isPt ? 'Categoria' : 'Catégorie'} icone={Layers} couleur="v" required>
        <option value="">{choisir}</option>
        {MARKETPLACE_CATEGORIES.map(({ id }) => <option key={id} value={id}>{nomDeLaCategorie(id, isPt)}</option>)}
      </Champ>
      <Champ {...champ('type_annonce')} genre="liste" libelle={isPt ? 'Tipo' : 'Type'} icone={Layers} couleur="v" required>
        <option value="">{choisir}</option>
        {TYPES.map((id) => <option key={id} value={id}>{nomDuType(id, isPt)}</option>)}
      </Champ>
      {seVend(type) && <Champ {...champ('prix_vente')} {...PRIX} libelle={isPt ? 'Preço de venda (€)' : 'Prix de vente (€)'} />}
      {seLoue(type) && (
        <>
          <Champ {...champ('prix_location_jour')} {...PRIX} libelle={isPt ? '€/dia' : '€/jour'} />
          <Champ {...champ('prix_location_semaine')} {...PRIX} libelle={isPt ? '€/semana' : '€/semaine'} />
          <Champ {...champ('prix_location_mois')} {...PRIX} libelle={isPt ? '€/mês' : '€/mois'} />
        </>
      )}
    </>
  )
}

/** Le matériel, où et quand il est disponible, et qui le propose. */
function Details({ champ, type, isPt }: Readonly<PartieProps>) {
  return (
    <>
      <Champ {...champ('marque')} libelle={isPt ? 'Marca' : 'Marque'} icone={Package} couleur="a" type="text" maxLength={LETTRES.marque} />
      <Champ {...champ('modele')} libelle={isPt ? 'Modelo' : 'Modèle'} icone={Package} couleur="a" type="text" maxLength={LETTRES.modele} />
      <Champ {...champ('annee')} libelle={isPt ? 'Ano' : 'Année'} icone={CalendarDays} couleur="b" type="number" min="1900" max="2100" step="1" />
      <Champ {...champ('etat')} genre="liste" libelle={isPt ? 'Estado' : 'État'} icone={Flag} couleur="b" required>
        <option value="">{isPt ? 'Escolher…' : 'Choisir…'}</option>
        {ETATS.map((id) => <option key={id} value={id}>{nomDeLEtat(id, isPt)}</option>)}
      </Champ>
      <Champ {...champ('localisation')} libelle={isPt ? 'Localização' : 'Localisation'} icone={MapPin} couleur="p" type="text" maxLength={LETTRES.lieu} />
      {seLoue(type) && (
        <>
          <Champ {...champ('disponible_de')} libelle={isPt ? 'Disponível a partir de' : 'Disponible à partir du'} icone={CalendarDays} couleur="b" type="date" />
          <Champ {...champ('disponible_jusqu')} libelle={isPt ? 'até' : "jusqu'au"} icone={CalendarDays} couleur="b" type="date" />
        </>
      )}
      <Champ {...champ('vendeur_nom')} libelle={isPt ? 'Nome do vendedor' : 'Nom du vendeur'} icone={User} couleur="v" type="text" maxLength={LETTRES.vendeur} />
      <Champ {...champ('vendeur_phone')} libelle={isPt ? 'Telefone' : 'Téléphone'} icone={Phone} couleur="t" type="tel" maxLength={LETTRES.telephone} />
    </>
  )
}
