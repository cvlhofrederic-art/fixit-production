'use client'

import { useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { CalendarDays, Check, CheckCheck, ClipboardCheck, Eye, X } from 'lucide-react'
import { toast } from 'sonner'
import type { ActionsOutillage } from '@/hooks/dashboard/useOutillage'
import { useFormulaireVerification, type SaisieVerification } from '@/hooks/dashboard/useVerificationOutillage'
import { demandeUneRemarque, presentsSaisis, type ReponseVerification } from '@/lib/btp/outillage-ecran'
import { LIMITES_VERIFICATION, type ChantierOutillage, type GroupeOutil, type LigneVerifieeSaisie, type OutilEcran } from '@/lib/btp/outillage-regles'
import { jourEtDate } from '@/lib/btp/outillage-textes'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils, Recherche } from '../commun/BarreOutils'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { INSECABLE, nomCourt } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { aUnProbleme, bilanDe, enElements, messageDuRefus, nomDeLEcran, nomDuGroupe, precisions, repereDeLaSection, titreDuChantier } from './lignes'

interface FenetreVerificationProps {
  chantier: ChantierOutillage
  /** Éléments sur le chantier, ceux des véhicules présents compris. */
  outils: OutilEcran[]
  nomViatura: (id: string) => string
  numero?: string
  /** Vendredi que couvre la vérification. */
  vendredi: string
  /** Gardée par l'écran : fermer la fenêtre sans envoyer ne perd rien. */
  saisie: SaisieVerification
  setSaisie: Dispatch<SetStateAction<SaisieVerification>>
  valider: ActionsOutillage['valider']
  /** Ferme après l'envoi, la liste déjà relue. Enregistrée, la saisie ne sert plus. */
  terminer: (enregistree: boolean) => void
  fermer: () => void
}

/** Fenêtre « Vérification » : ce qui est sur le chantier, ce qui manque, ce qui est en panne. */
export default function FenetreVerification({
  chantier, outils, nomViatura, numero, vendredi, saisie, setSaisie, valider, terminer, fermer,
}: Readonly<FenetreVerificationProps>) {
  const isPt = useLocale() === 'pt'
  const formulaire = useFormulaireVerification({ outils, isPt, nomDuGroupe, saisie, setSaisie })
  const { restants, observationManquante, aEnvoyer } = formulaire
  const [erreur, setErreur] = useState('')
  const titre = titreDuChantier(chantier.titre, isPt)
  const objet = numero ?? nomCourt(titre)

  const envoyer = async () => {
    const { lignes, observations } = aEnvoyer()
    const resultat = await valider(chantier.id, lignes, observations)
    if (!resultat) return
    if (resultat.ok) {
      toast.success(annonceDe(objet, lignes, outils, isPt))
      terminer(true)
      return
    }
    setErreur(messageDuRefus(resultat.code, isPt))
    if (resultat.code !== 'chantier_non_affecte') return
    // Ce chantier quitte la liste : le message doit rester après la fenêtre.
    toast.error(messageDuRefus(resultat.code, isPt))
    terminer(false)
  }

  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={`${isPt ? 'Verificação' : 'Vérification'} · ${objet}`} icone={ClipboardCheck} couleur="g" large
      action={isPt ? 'Validar a verificação' : 'Valider la vérification'} pret={restants === 0 && !observationManquante}
      erreur={erreur} fermer={fermer} valider={envoyer}
    >
      <div className="dlg-fields fv-f">
        <Rappel titre={titre} adresse={chantier.adresse} vendredi={vendredi} isPt={isPt} />
        <Liste formulaire={formulaire} recherche={saisie.recherche} outils={outils} nomViatura={nomViatura} isPt={isPt} />
        <Champ
          libelle={isPt ? 'Observações' : 'Observations'} genre="texte" icone={Eye} couleur="b" rows={2} maxLength={LIMITES_VERIFICATION.observations}
          required={outils.length === 0} value={saisie.observations} onChange={(e) => formulaire.ecrireObservations(e.target.value)}
        />
        <CeQuiManque formulaire={formulaire} sansOutil={outils.length === 0} isPt={isPt} />
      </div>
    </Fenetre>
  )
}

/** « CH-001 : tout est présent », ou ce qui manque, compté comme le fait le serveur. */
function annonceDe(objet: string, lignes: readonly LigneVerifieeSaisie[], outils: readonly OutilEcran[], isPt: boolean): string {
  const attendus = new Map(outils.map(({ id, quantite }) => [id, quantite]))
  const bilan = {
    lignes,
    manquants: lignes.filter(({ outilId, presents }) => presents < (attendus.get(outilId) ?? 0)).length,
    enPanne: lignes.filter(({ enPanne }) => enPanne).length,
  }
  const texte = bilanDe(bilan, isPt)
  return `${objet}${isPt ? '' : INSECABLE}: ${aUnProbleme(bilan) ? texte : texte.toLowerCase()}`
}

function Rappel({ titre, adresse, vendredi, isPt }: Readonly<{ titre: string; adresse: string; vendredi: string; isPt: boolean }>) {
  const lieu = adresse || titre.split(' · ').slice(1).join(' · ')
  return (
    <div className="jn-cx">
      <Tuile {...metierDe(titre)} grande />
      <span className="c2"><b>{nomCourt(titre)}</b>{lieu && <small>{lieu}</small>}</span>
      <span className="jn-d"><CalendarDays className="i" aria-hidden="true" />{jourEtDate(vendredi, isPt)}</span>
    </div>
  )
}

type Formulaire = ReturnType<typeof useFormulaireVerification>

interface ListeProps {
  formulaire: Formulaire
  recherche: string
  outils: readonly OutilEcran[]
  nomViatura: (id: string) => string
  isPt: boolean
}

function Liste({ formulaire, recherche, outils, nomViatura, isPt }: Readonly<ListeProps>) {
  const { avecRecherche, groupes, rechercher, reponse, changer } = formulaire
  if (outils.length === 0) {
    return (
      <p className="cap">
        {isPt
          ? 'Nenhuma ferramenta ou viatura está registada nesta obra. Pode mesmo assim enviar uma observação (o que falta, o que está a mais).'
          : "Aucun outil ni véhicule n'est enregistré sur ce chantier. Vous pouvez tout de même envoyer une remarque (ce qui manque, ce qui est en trop)."}
      </p>
    )
  }
  return (
    <>
      {avecRecherche && (
        <BarreOutils>
          <Recherche
            libelle={isPt ? 'Pesquisar nesta obra' : 'Rechercher sur ce chantier'} invite={isPt ? 'Pesquisar nesta obra…' : 'Rechercher sur ce chantier…'}
            valeur={recherche} onChanger={rechercher}
          />
        </BarreOutils>
      )}
      {groupes.length === 0 && <p className="vazio" role="status">{isPt ? 'Nenhum elemento corresponde à pesquisa.' : 'Aucun élément ne correspond à la recherche.'}</p>}
      {groupes.map(({ groupe, outils: elements }) => (
        <Section key={groupe} groupe={groupe} isPt={isPt}>
          {elements.map((outil) => (
            <Element
              key={outil.id} outil={outil} reponse={reponse(outil.id)} changer={(valeur) => changer(outil.id, valeur)} isPt={isPt}
              vehicule={outil.viaturaId ? nomViatura(outil.viaturaId) : undefined}
            />
          ))}
        </Section>
      ))}
    </>
  )
}

function Section({ groupe, isPt, children }: Readonly<{ groupe: GroupeOutil; isPt: boolean; children: ReactNode }>) {
  return <section><h4 className="jn-h"><Tuile {...repereDeLaSection(groupe)} />{nomDuGroupe(groupe, isPt)}</h4>{children}</section>
}

interface ElementProps {
  outil: OutilEcran
  reponse: ReponseVerification
  changer: (valeur: Partial<ReponseVerification>) => void
  /** Véhicule où l'outil est rangé. */
  vehicule?: string
  isPt: boolean
}

function Element({ outil: { nom, reference, quantite }, reponse, changer, vehicule, isPt }: Readonly<ElementProps>) {
  const enPanne = isPt ? 'Avariada' : 'En panne'
  const detail = precisions([reference, vehicule && (isPt ? `Na viatura ${vehicule}` : `Dans le véhicule ${vehicule}`)])
  return (
    <div className="fv-it">
      <div className="fv-n"><b>{nom}</b>{detail && <small>{detail}</small>}</div>
      {quantite > 1
        ? <QuantitePresente nom={nom} quantite={quantite} presents={reponse.presents} changer={changer} isPt={isPt} />
        : <PresentOuManquant nom={nom} presents={reponse.presents} changer={changer} isPt={isPt} />}
      <label className="fv-av">
        <input type="checkbox" aria-label={`${enPanne} ${nom}`} checked={reponse.enPanne} onChange={(e) => changer({ enPanne: e.target.checked })} />
        <span>{enPanne}</span>
      </label>
      {demandeUneRemarque(reponse, quantite) && (
        <input
          type="text" className="fv-nota" placeholder={isPt ? 'Observação' : 'Observation'} aria-label={isPt ? `Observação sobre ${nom}` : `Observation sur ${nom}`}
          maxLength={LIMITES_VERIFICATION.remarque} value={reponse.remarque} onChange={(e) => changer({ remarque: e.target.value })}
        />
      )}
    </div>
  )
}

type ReponseProps = Pick<ElementProps, 'changer' | 'isPt'> & { nom: string; presents: number | null }

function QuantitePresente({ nom, quantite, presents, changer, isPt }: Readonly<ReponseProps & { quantite: number }>) {
  return (
    <label className="fv-q">
      <input
        type="number" inputMode="numeric" min={0} max={quantite} value={presents ?? ''} aria-label={isPt ? `Quantidade presente de ${nom}` : `Quantité présente de ${nom}`}
        onChange={(e) => changer({ presents: presentsSaisis(e.target.value, quantite) })}
      />
      <span>{`/ ${quantite} ${isPt ? 'presentes' : 'présents'}`}</span>
    </label>
  )
}

function PresentOuManquant({ nom, presents, changer, isPt }: Readonly<ReponseProps>) {
  const choix = [
    { valeur: 1, icone: Check, libelle: isPt ? 'Presente' : 'Présent' },
    { valeur: 0, icone: X, libelle: isPt ? 'Em falta' : 'Manquant' },
  ]
  return (
    <div className="tog3 fv-pr" role="group" aria-label={nom}>
      {choix.map(({ valeur, icone: Icone, libelle }) => (
        <button
          key={valeur} type="button" className={presents === valeur ? 'on' : undefined} aria-pressed={presents === valeur}
          // La feuille colore le choix d'après cet attribut.
          data-fv-p={valeur} onClick={() => changer({ presents: valeur })}
        >
          <Icone className="i" aria-hidden="true" />{libelle}
        </button>
      ))}
    </div>
  )
}

function CeQuiManque({ formulaire, sansOutil, isPt }: Readonly<{ formulaire: Formulaire; sansOutil: boolean; isPt: boolean }>) {
  const { rechercheActive, visibles, toutPresent, restants, observationManquante } = formulaire
  let toutMarquer = isPt ? 'Marcar tudo presente' : 'Tout marquer présent'
  if (rechercheActive) toutMarquer = isPt ? `Marcar os ${visibles.length} visíveis como presentes` : `Marquer les ${visibles.length} affichés présents`
  let manque = ''
  if (restants > 0) manque = isPt ? `Falta marcar ${enElements(restants, isPt)}.` : `Encore ${enElements(restants, isPt)} à marquer.`
  else if (observationManquante) manque = isPt ? 'Escreva uma observação para enviar.' : "Écrivez une remarque pour l'envoyer."
  return (
    <>
      {!sansOutil && (
        <button type="button" className="btn" disabled={visibles.length === 0} onClick={toutPresent}>
          <CheckCheck className="i" aria-hidden="true" />{toutMarquer}
        </button>
      )}
      <p className="cap" role="status" hidden={!manque}>{manque}</p>
    </>
  )
}
