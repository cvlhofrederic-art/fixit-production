'use client'

import { useId, useState } from 'react'
import { Euro, FileText, HardHat, Info, User } from 'lucide-react'
import { toast } from 'sonner'
import { useSaisieDepenseObra } from '@/hooks/dashboard/useSaisieDepenseObra'
import { positionPourAlerte } from '@/lib/btp/alerte-meteo'
import { aideAlerteMeteo, noteAlerteSansPosition } from '@/lib/btp/fiche-chantier'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { ClientsProposes } from '../commun/ClientsProposes'
import { Fenetre } from '../commun/Fenetre'
import { estManque } from '../commun/manque'
import { DepensesDuChantier } from './DepensesDuChantier'
import { EquipeDuChantier } from './EquipeDuChantier'
import { EquipeParJour } from './EquipeParJour'
import type { FenetreProps } from './FenetresDesChantiers'
import { LieuDuChantier } from './LieuDuChantier'
import { libelleDuDevis, limiteDesDevis, perdSesFactures } from './lignes'
import { PeriodeDuChantier } from './PeriodeDuChantier'

const TEXTES = {
  creation: { titre: { pt: 'Nova obra', fr: 'Nouveau chantier' }, action: { pt: 'Criar obra', fr: 'Créer un chantier' }, fait: { pt: 'Obra criada', fr: 'Chantier créé' } },
  modification: { titre: { pt: 'Editar obra', fr: 'Modifier le chantier' }, action: { pt: 'Guardar', fr: 'Enregistrer' }, fait: { pt: 'Obra guardada', fr: 'Chantier enregistré' } },
}
const SANS_NOM = { pt: 'Indique o nome da obra.', fr: 'Indiquez le nom du chantier.' }
const DEPENSE_EN_ATTENTE = {
  pt: 'A despesa introduzida ainda não foi adicionada: clique em «Adicionar» ou apague o valor.',
  fr: "La dépense saisie n'est pas encore ajoutée : cliquez sur « Ajouter » ou effacez son montant.",
}

const ANCIEN_CLIENT = {
  pt: 'As faturas sem obra indicada, em nome do cliente anterior, deixarão de contar nesta obra.',
  fr: "Les factures sans chantier indiqué, au nom de l'ancien client, ne compteront plus pour ce chantier.",
}

type Faute = 'nom' | 'dépense'

/** « Nouveau chantier » et « Modifier le chantier ». La fiche appartient à l'écran : fermer la fenêtre garde la saisie. */
export default function FenetreChantier({ ecran, chantiers, fiche, chantier, artisan, droits, depenses, documentsDeLaPage, fermer }: Readonly<FenetreProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const id = useId()
  const [faute, setFaute] = useState<Faute>()
  const idChantier = chantier?.id
  const depense = useSaisieDepenseObra({ onAjouter: async (saisie) => idChantier !== undefined && ecran.depenses.ajouter(idChantier, saisie), isPt, pays: ecran.paysIva })
  const { saisie, changer } = fiche
  const textes = TEXTES[chantier ? 'modification' : 'creation']

  const valider = async () => {
    const aCorriger = fauteDe(fiche.complete, depense.montant)
    setFaute(aCorriger)
    // Un refus est déjà expliqué par un message : la fenêtre reste, avec la saisie.
    if (aCorriger || !await fiche.enregistrer()) return
    toast.success(textes.fait[langue])
    fermer()
  }
  // Enregistrée, la fiche s'est déjà refermée ; abandonnée, elle garde la saisie pour la prochaine ouverture.
  const abandonner = () => {
    fiche.fermer()
    fermer()
  }
  const messages = { nom: SANS_NOM[langue], dépense: DEPENSE_EN_ATTENTE[langue] }
  return (
    <Fenetre
      large ecran={isPt ? 'Obras' : 'Chantiers'} titre={textes.titre[langue]} icone={HardHat} couleur="y"
      action={textes.action[langue]} erreur={faute && messages[faute]} fermer={abandonner} valider={valider}
    >
      <div className="dlg-fields ob-f" onChange={() => setFaute(undefined)}>
        {fiche.reprise && <SaisieReprise nouvelle={!chantier} recommencer={fiche.recommencer} isPt={isPt} />}
        {!chantier && droits.ouvre('devis') && <ImportDUnDevis ecran={ecran} fiche={fiche} documentsDeLaPage={documentsDeLaPage} isPt={isPt} />}
        <Champ
          libelle={isPt ? 'Nome da obra' : 'Nom du chantier'} icone={HardHat} couleur="y" required autoComplete="off" enErreur={faute === 'nom'}
          value={saisie.titre} onChange={(e) => changer({ titre: e.target.value })}
        />
        <div className="duo2">
          <Champ
            libelle={isPt ? 'Cliente / Dono de obra' : "Client / Maître d'ouvrage"} icone={User} couleur="v" autoComplete="off"
            value={saisie.client} onChange={(e) => changer({ client: e.target.value })}
            aide={chantier && perdSesFactures(chantier, saisie.client, chantiers, documentsDeLaPage) ? ANCIEN_CLIENT[langue] : undefined}
          >
            {droits.ouvre('clients') && <ClientsProposes artisan={artisan} />}
          </Champ>
          <Champ
            libelle={isPt ? 'Valor s/ IVA (€)' : 'Montant HT (€)'} icone={Euro} couleur="g" type="number" min="0" step="0.01" inputMode="decimal"
            value={saisie.budget} onChange={(e) => changer({ budget: e.target.value })}
          />
        </div>
        <LieuDuChantier fiche={fiche} ecran={ecran} />
        <PeriodeDuChantier fiche={fiche} ouvreDe={ecran.rentabilite.ouvreDeLaFiche} />
        <EquipeDuChantier fiche={fiche} ecran={ecran} />
        <EquipeParJour planning={fiche.planning()} changer={(equipeParJour) => changer({ equipe_par_jour: equipeParJour })} />
        {depenses !== 'ferme' && (
          <DepensesDuChantier idChantier={idChantier} depenses={ecran.depenses} manque={estManque(depenses) && depenses} saisie={depense} enErreur={faute === 'dépense'} />
        )}
        <label className="ob-chk" title={aideAlerteMeteo(isPt)}>
          <input
            type="checkbox" checked={saisie.alerteMeteo} aria-labelledby={`${id}-alerte`} aria-describedby={`${id}-aide ${id}-gps`}
            onChange={(e) => changer({ alerteMeteo: e.target.checked })}
          />
          <span id={`${id}-alerte`}>{isPt ? 'Alerta meteorológico por notificação' : 'Alerte météo par notification'}</span>
          <span id={`${id}-aide`} className="ax-sr">{aideAlerteMeteo(isPt)}</span>
        </label>
        {/* Toujours là, dont seul le texte change : un lecteur d'écran annonce la note quand elle apparaît. */}
        <output id={`${id}-gps`} className={sansAlerte(saisie) ? 'cap' : 'ax-sr'} aria-live="polite">{sansAlerte(saisie) && noteAlerteSansPosition(isPt)}</output>
        <Champ
          genre="texte" libelle={isPt ? 'Descrição' : 'Description'} icone={FileText} couleur="a" rows={3}
          value={saisie.description} onChange={(e) => changer({ description: e.target.value })}
        />
      </div>
    </Fenetre>
  )
}

/** Une dépense tapée puis oubliée se perdrait avec la fermeture de la fenêtre. */
function fauteDe(complete: boolean, montant: string): Faute | undefined {
  if (!complete) return 'nom'
  return montant.trim() ? 'dépense' : undefined
}

const sansAlerte = ({ alerteMeteo, latitude, longitude }: FenetreProps['fiche']['saisie']): boolean => alerteMeteo && !positionPourAlerte(latitude, longitude)

/** Une saisie laissée en cours revient telle quelle : sans le dire, elle passerait pour la fiche enregistrée. */
function SaisieReprise({ nouvelle, recommencer, isPt }: Readonly<{ nouvelle: boolean; recommencer: () => void; isPt: boolean }>) {
  const revenir = isPt ? 'Voltar à versão guardada' : 'Revenir à la version enregistrée'
  const vider = isPt ? 'Recomeçar do zero' : 'Repartir de zéro'
  return (
    <div className="jn-nt">
      <Info className="i" aria-hidden="true" />
      <span>
        {isPt ? 'Estas alterações ainda não foram guardadas.' : 'Ces modifications ne sont pas encore enregistrées.'}{' '}
        <button type="button" className="link" onClick={recommencer}>{nouvelle ? vider : revenir}</button>
      </span>
    </div>
  )
}

type ImportProps = Pick<FenetreProps, 'ecran' | 'fiche' | 'documentsDeLaPage'> & { isPt: boolean }

/** Remplit la fiche d'après un devis, qui sera rattaché au chantier créé. */
function ImportDUnDevis({ ecran: { documents: { devis, lus, enChargement } }, fiche, documentsDeLaPage, isPt }: Readonly<ImportProps>) {
  const aucun = isPt ? 'Nenhum orçamento encontrado' : 'Aucun devis trouvé'
  const nonLus = isPt ? 'Orçamentos não carregados' : 'Devis non chargés'
  const sansDevis = isPt ? 'Sem orçamento' : 'Sans devis'
  const enLecture = isPt ? 'A carregar…' : 'Chargement…'
  const absence = lus.devis ? aucun : nonLus
  const limite = limiteDesDevis(devis.length, isPt)
  const vide = enChargement ? enLecture : absence
  return (
    <Champ
      genre="liste" libelle={isPt ? 'Importar de um orçamento existente' : 'Importer depuis un devis existant'} icone={FileText} couleur="b"
      value={fiche.saisie.devis_id ?? ''}
      onChange={(e) => {
        const choisi = devis.find((d) => d.id === e.target.value)
        if (choisi) fiche.importer(choisi)
        // Les champs déjà remplis restent : seul le rattachement est abandonné.
        else fiche.changer({ devis_id: null })
      }}
    >
      <option value="">{devis.length > 0 ? sansDevis : vide}</option>
      {devis.map((d) => (
        <option key={d.id} value={d.id}>
          {libelleDuDevis({ ...d, total_ht: d.total_ht_cents / 100 }, documentsDeLaPage, isPt)}
        </option>
      ))}
      {limite && <option disabled>{limite}</option>}
    </Champ>
  )
}
