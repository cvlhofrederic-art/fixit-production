import { useEffect, useId, useRef } from 'react'
import { ArrowRight, CircleCheck } from 'lucide-react'
import { enLigne } from '@/components/common/MarkdownIA'
import { confirmationChantierCree } from '@/lib/btp/agents/actions-fixy'
import type { CarteChantier } from '@/lib/btp/agents/conversations'
import { CHAMPS_DU_CHANTIER, type ChampChantier } from '@/lib/btp/agents/saisie-chantier'
import { COUPER } from '../commun/classes'
import { ClientsProposes } from '../commun/ClientsProposes'
import { LienEcran, type EntreeEcran } from '../commun/EcranFinal'
import { apostropheDroite, INSECABLE } from '../commun/formats'
import { useListeAuDessus } from './Conversations'
import { phraseDuRefus } from './textes'

export interface CarteFixyProps extends Pick<EntreeEcran, 'artisan' | 'droits' | 'aller' | 'ouvrirChantier'> {
  carte: CarteChantier
  corriger: (champ: ChampChantier, valeur: string) => void
  /** `illisibles` : champs à moitié tapés, que le navigateur rend vides. */
  confirmer: (illisibles: string[]) => void
  ignorer: () => void
  isPt: boolean
}

/** Chantier que Fixy propose de créer : ses champs, puis ce que la personne en a fait. */
export function CarteFixy(props: Readonly<CarteFixyProps>) {
  const { carte, isPt } = props
  const suite = useRef<HTMLDivElement>(null)
  const { etat } = carte
  const affiche = useRef(etat)
  useEffect(() => {
    // Le bouton qui avait le focus vient de disparaître : le clavier repart du lien qui le remplace, ou de la question suivante.
    if (affiche.current !== etat && document.activeElement === document.body) {
      const suivant = suite.current?.querySelector('a') ?? suite.current?.closest('.agt-main')?.querySelector<HTMLElement>('.agt-in input')
      suivant?.focus({ preventScroll: true })
    }
    affiche.current = etat
  }, [etat])
  if (etat === 'ignoré') return <div className="agt-card mute" ref={suite}>{isPt ? 'Criação ignorada. Nada foi criado.' : "Création ignorée. Rien n'a été créé."}</div>
  if (etat === 'créé') return <div className="agt-card ok" style={COUPER} ref={suite}><ChantierCree {...props} /></div>
  return <Formulaire {...props} />
}

function ChantierCree({ carte: { saisie, idCree }, droits, aller, ouvrirChantier, isPt }: Readonly<CarteFixyProps>) {
  const phrase = apostropheDroite(confirmationChantierCree(saisie.titre, isPt ? 'pt' : 'fr')).replace('✅ ', '').replaceAll('« ', `«${INSECABLE}`).replaceAll(' »', `${INSECABLE}»`)
  const montrer = ouvrirChantier && idCree ? () => ouvrirChantier(idCree) : aller
  return (
    <>
      <CircleCheck className="i in" aria-hidden="true" />{enLigne(phrase)}{' '}
      {droits.ouvre('chantiers') && (
        <LienEcran className="agt-go" vers="chantiers" aller={montrer}><ArrowRight className="i" aria-hidden="true" />{isPt ? 'Ver nas Obras' : 'Voir dans Chantiers'}</LienEcran>
      )}
    </>
  )
}

const LIBELLES: Readonly<Record<'fr' | 'pt', Record<ChampChantier, string>>> = {
  fr: { titre: 'Chantier *', client: 'Client', adresse: 'Adresse', ville: 'Localité', codePostal: 'Code postal', dateDebut: 'Début', dateFin: 'Fin', budget: 'Budget', description: 'Description' },
  pt: { titre: 'Obra *', client: 'Cliente', adresse: 'Morada', ville: 'Localidade', codePostal: 'Código postal', dateDebut: 'Início', dateFin: 'Fim', budget: 'Orçamento', description: 'Descrição' },
}

/** Nature du champ, et la longueur que le serveur garde : au-delà, il couperait sans le dire. */
const ATTRIBUTS: Readonly<Record<Exclude<ChampChantier, 'description'>, { type: string; maxLength?: number; min?: string; step?: string }>> = {
  titre: { type: 'text', maxLength: 200 },
  client: { type: 'text', maxLength: 200 },
  adresse: { type: 'text', maxLength: 300 },
  ville: { type: 'text', maxLength: 120 },
  codePostal: { type: 'text', maxLength: 20 },
  dateDebut: { type: 'date' },
  dateFin: { type: 'date' },
  budget: { type: 'number', min: '0', step: 'any' },
}

/** Même gris que les boutons fermés de la maquette. Le bouton garde le focus : `disabled` le perdrait. */
export const GRISE = { opacity: 0.45 }

/** Une seule colonne quand la bulle est étroite (tablette en largeur) : la seconde sortait de la carte, sans moyen de l'atteindre. */
const DEUX_COLONNES = { gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, max(160px, calc(50% - 10px))), 1fr))' } as const
/** Largeur que la description demande à la bulle quand la réponse est courte : celle de deux champs côte à côte. */
const LETTRES_DE_LA_CARTE = 48

function Formulaire({ carte: { etat, saisie, refus, echec }, corriger, confirmer, ignorer, artisan, droits, isPt }: Readonly<CarteFixyProps>) {
  const id = useId()
  const carte = useRef<HTMLDivElement>(null)
  const auDessus = useListeAuDessus()
  const langue = isPt ? 'pt' : 'fr'
  const enEnvoi = etat === 'envoi'
  const erreur = refus ? phraseDuRefus(refus, langue) : echec && phraseDeLEchec(echec, isPt)
  useEffect(() => {
    if (refus) carte.current?.querySelector<HTMLElement>(`[name="${refus.champ}"]`)?.focus()
  }, [refus])
  const attributs = (champ: ChampChantier) => ({
    name: champ, value: saisie[champ], readOnly: enEnvoi, onChange: (e: { target: { value: string } }) => corriger(champ, e.target.value),
    ...(refus?.champ === champ && { 'aria-invalid': true, 'aria-describedby': `${id}-err` }),
  })
  const envoyer = () => {
    const illisibles = Array.from(carte.current?.querySelectorAll('input') ?? []).filter(({ validity }) => validity.badInput)
    confirmer(illisibles.map(({ name }) => name))
  }
  return (
    <div className="agt-card" role="group" aria-labelledby={`${id}-titre`} ref={carte}>
      <b className="agt-ct" id={`${id}-titre`}>{isPt ? 'Criar uma obra' : 'Créer un chantier'}</b>
      <div className="agt-cg" style={auDessus ? undefined : DEUX_COLONNES}>
        {CHAMPS_DU_CHANTIER.map((champ) => (
          <label key={champ} className={champ === 'description' ? 'agt-cf w' : 'agt-cf'}>
            <span>{LIBELLES[langue][champ]}</span>
            {champ === 'description'
              ? <textarea rows={2} cols={auDessus ? undefined : LETTRES_DE_LA_CARTE} maxLength={2000} {...attributs(champ)} />
              : <input {...ATTRIBUTS[champ]} {...attributs(champ)} autoComplete="off" required={champ === 'titre'} list={champ === 'client' ? `${id}-clients` : undefined} />}
          </label>
        ))}
      </div>
      <datalist id={`${id}-clients`}>{droits.ouvre('clients') && <ClientsProposes artisan={artisan} />}</datalist>
      <p className="agt-err" id={`${id}-err`} role="alert" hidden={!erreur}>{erreur}</p>
      <div className="agt-cb">
        <button type="button" className="btn btn-y btn-sm" aria-disabled={enEnvoi} style={enEnvoi ? GRISE : undefined} onClick={envoyer}>{isPt ? 'Confirmar' : 'Confirmer'}</button>
        <button type="button" className="btn btn-sm" aria-disabled={enEnvoi} style={enEnvoi ? GRISE : undefined} onClick={ignorer}>{isPt ? 'Ignorar' : 'Ignorer'}</button>
      </div>
    </div>
  )
}

/** Sans refus du serveur, le chantier est peut-être créé : confirmer à l'aveugle en ferait un second. */
function phraseDeLEchec({ raison, refusee }: { raison: string; refusee: boolean }, isPt: boolean): string {
  if (refusee) return raison
  return isPt
    ? 'Não foi possível saber se a obra ficou criada: veja primeiro no ecrã Obras, antes de confirmar de novo.'
    : "Impossible de savoir si le chantier a été créé : regardez d'abord dans l'écran Chantiers, avant de confirmer de nouveau."
}
