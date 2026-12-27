import { PackagePlus, Pencil, Plus } from 'lucide-react'
import type { InventaireOutillage } from '@/hooks/dashboard/useInventaireOutillage'
import { chargeablesDans, responsableDe } from '@/lib/btp/outillage-ecran'
import { emplacementDe } from '@/lib/btp/outillage-emplacements'
import type { OutilEcran } from '@/lib/btp/outillage-regles'
import { Role, Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, INSECABLE } from '../commun/formats'
import { contenuTrie, messageDuRefus, nomDeLEtat, nomDuLieu, repereDuGroupe, type Lieux } from './lignes'
import { derniereVerification } from './ListeDesOutils'
import type { Personnel } from '../commun/usePersonnel'

interface VehiculesProps {
  lieux: Lieux
  viaturas: InventaireOutillage['viaturas']
  metierDe: Personnel['metierDe']
  ajouter: () => void
  modifier: (viatura: OutilEcran) => void
  charger: (viatura: OutilEcran) => void
}

/** Onglet « Véhicules » : une carte par véhicule, avec son responsable et les outils qu'il transporte. */
export default function Vehicules({ lieux, viaturas, metierDe, ajouter, modifier, charger }: Readonly<VehiculesProps>) {
  const { isPt } = lieux
  return (
    <>
      <div className="eq-bar"><button type="button" className="btn btn-y" onClick={ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button></div>
      {viaturas.length === 0 && <div className="card mt"><p className="vazio">{isPt ? 'Sem viaturas.' : 'Aucun véhicule.'}</p></div>}
      <div className="fv-g mt">
        {viaturas.map((viatura) => (
          <CarteDuVehicule key={viatura.id} lieux={lieux} viatura={viatura} metierDe={metierDe} modifier={() => modifier(viatura)} charger={() => charger(viatura)} />
        ))}
      </div>
    </>
  )
}

interface CarteProps extends Pick<VehiculesProps, 'lieux' | 'metierDe'> {
  viatura: OutilEcran
  modifier: () => void
  charger: () => void
}

function CarteDuVehicule({ lieux, viatura, metierDe, modifier, charger }: Readonly<CarteProps>) {
  const { contexte, isPt } = lieux
  const verifie = derniereVerification(viatura.id, contexte.verifications, isPt)
  const chargeable = contexte.pointsDisponibles && chargeablesDans(viatura.id, contexte.outils).length > 0
  return (
    <article className="card fv-c">
      <div className="fv-h">
        <span className="fv-mat">{viatura.reference || (isPt ? 'Sem matrícula' : 'Sans immatriculation')}</span>
        <Statut ton={viatura.etat === 'en_panne' ? 'bad' : 'ok'}>{nomDeLEtat(viatura.etat, isPt)}</Statut>
      </div>
      <h3><Tuile {...repereDuGroupe('vehicule')} />{viatura.nom}</h3>
      <p className="cap">{nomDuLieu(emplacementDe(viatura), lieux)}</p>
      <p className="cap fv-resp">{isPt ? 'Responsável:' : `Responsable${INSECABLE}:`} <Responsable lieux={lieux} viatura={viatura} metierDe={metierDe} /></p>
      {viatura.notes && <p className="cap">{viatura.notes}</p>}
      {verifie !== ABSENT && <p className="cap">{isPt ? 'Última verificação:' : `Dernière vérification${INSECABLE}:`} {verifie}</p>}
      <Contenu lieux={lieux} viatura={viatura} />
      <div className="fv-act">
        {chargeable && (
          <button type="button" className="btn btn-sm" aria-label={isPt ? `Carregar uma ferramenta em ${viatura.nom}` : `Charger un outil dans ${viatura.nom}`} onClick={charger}>
            <PackagePlus className="i" aria-hidden="true" />{isPt ? 'Carregar uma ferramenta…' : 'Charger un outil…'}
          </button>
        )}
        <button type="button" className="btn btn-sm" aria-label={`${isPt ? 'Editar' : 'Modifier'} ${viatura.nom}`} onClick={modifier}>
          <Pencil className="i" aria-hidden="true" />{isPt ? 'Editar' : 'Modifier'}
        </button>
      </div>
    </article>
  )
}

function Responsable({ lieux: { contexte, isPt }, viatura, metierDe }: Readonly<Pick<CarteProps, 'lieux' | 'viatura' | 'metierDe'>>) {
  const responsable = responsableDe(viatura, contexte, isPt)
  if (!responsable) return <b>{isPt ? 'por indicar' : 'à indiquer'}</b>
  if (responsable === 'inactif') return <b>{isPt ? 'colaborador já não ativo' : "employé qui n'est plus actif"}</b>
  const metier = metierDe(viatura.responsableId)
  return metier ? <Role type={metier}>{responsable.nom}</Role> : <b>{responsable.nom}</b>
}

function Contenu({ lieux: { contexte, isPt }, viatura }: Readonly<Pick<CarteProps, 'lieux' | 'viatura'>>) {
  if (!contexte.pointsDisponibles) return <p className="cap" role="note">{messageDuRefus('migration_points', isPt)}</p>
  const contenu = contenuTrie(contexte.outils, viatura.id)
  if (contenu.length === 0) return <p className="vazio">{isPt ? 'Sem ferramentas carregadas.' : 'Aucun outil chargé.'}</p>
  return (
    <ul className="fv-l">
      {contenu.map(({ id, nom, quantite, etat }) => (
        <li key={id}><span>{nom}{etat === 'en_panne' && <> <Statut ton="bad">{isPt ? 'Avariada' : 'En panne'}</Statut></>}</span><b>{quantite}</b></li>
      ))}
    </ul>
  )
}
