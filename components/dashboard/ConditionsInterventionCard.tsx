'use client'

// Carte « Visite et démarrage des travaux » de Mon profil, pour l'artisan comme pour la société BTP (demande de
// Frédéric du 28/11/2026, les deux côtés) : délai pour venir faire la visite, visite gratuite ou payante, date à
// partir de laquelle un chantier peut démarrer, rapport technique pour l'assurance. Ce que le pro choisit ici s'affiche
// au particulier dans la recherche et sur la fiche publique (components/common/ConditionsInterventionAffichage.tsx) ;
// ce qu'il laisse vide ne s'affiche pas. Enregistrement par POST /api/artisan-settings (seul ce champ est envoyé).

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useLocale } from '@/lib/i18n/context'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import {
  DELAI_VISITE_MAX,
  PRIX_VISITE_MAX,
  UNITES_DELAI_VISITE,
  conditionsSansContenu,
  dateDuJourLocale,
  normaliserConditionsIntervention,
  type ConditionsIntervention,
  type UniteDelaiVisite,
} from '@/lib/conditions-intervention'
import {
  conditionsDepuisFormulaire,
  dateDansTroisAns,
  formulaireDepuisConditions,
  type ErreurFormulaireConditions,
  type FormulaireConditions,
} from '@/lib/conditions-intervention-formulaire'
import { ConditionsInterventionAffichage } from '@/components/common/ConditionsInterventionAffichage'

/**
 * Compte invité : dernière valeur enregistrée, par fiche, le temps de la session. Mon profil se remonte à chaque
 * passage et la fiche de la société, reçue avec le tableau de bord, ne se recharge pas après un enregistrement. Le
 * titulaire relit toujours sa fiche (un co-gérant a pu la changer entre-temps).
 */
const derniersEnregistrements = new Map<string, ConditionsIntervention | null>()

/** Code PostgreSQL « colonne inconnue » : migration 20261128q pas encore lancée, rien à relire. */
const COLONNE_ABSENTE = '42703'

const UNITES: Record<UniteDelaiVisite, { fr: string; pt: string }> = {
  heures: { fr: 'heures', pt: 'horas' },
  jours: { fr: 'jours', pt: 'dias' },
  semaines: { fr: 'semaines', pt: 'semanas' },
}

/** Plafond du prix affiché au pro : « 1 000 € » en français, « 1000 € » en portugais. */
const PRIX_MAX_FR = PRIX_VISITE_MAX.toLocaleString('fr-FR')

function messageErreur(erreur: ErreurFormulaireConditions, isPt: boolean): string {
  if (erreur === 'delai') {
    return isPt ? `Indique um prazo de visita entre 1 e ${DELAI_VISITE_MAX}.` : `Indiquez un délai de visite entre 1 et ${DELAI_VISITE_MAX}.`
  }
  if (erreur === 'prix') {
    return isPt
      ? `Indique o valor da visita paga (até ${PRIX_VISITE_MAX}\u00a0€, IVA incluído).`
      : `Indiquez le prix de la visite payante (jusqu’à ${PRIX_MAX_FR}\u00a0€ TTC).`
  }
  return isPt
    ? 'Escolha uma data a partir de hoje e nos próximos três anos, ou «De imediato».'
    : 'Choisissez une date à partir d’aujourd’hui et dans les trois ans, ou « Dès maintenant ».'
}

// En lecture seule, le compte est un invité sans droit sur la fiche de sa société : ce sont les conditions de la
// société, et il n'a rien à saisir ni à modifier.

/** Aide sous le titre de la carte. */
function aideConditions(isPt: boolean, lectureSeule: boolean): string {
  if (lectureSeule) {
    return isPt
      ? 'Aparece aos clientes na página pública da sua empresa e nos resultados de pesquisa.'
      : 'Affiché aux clients sur la fiche de votre société et dans les résultats de recherche.'
  }
  return isPt
    ? 'Aparece aos clientes na sua página pública e nos resultados de pesquisa. O que deixar em branco não é mostrado.'
    : 'Affiché aux clients sur votre fiche et dans les résultats de recherche. Ce que vous laissez vide n’est pas affiché.'
}

/** Fiche illisible. */
function messageLectureImpossible(isPt: boolean, lectureSeule: boolean): string {
  if (lectureSeule) return isPt ? 'Não foi possível ler as condições da sua empresa.' : 'Impossible de lire les conditions de votre société.'
  return isPt
    ? 'Não foi possível ler as suas condições atuais. Recarregue a página antes de as alterar.'
    : 'Impossible de lire vos conditions actuelles. Rechargez la page avant de les modifier.'
}

interface ReponseEnregistrement { error?: unknown; code?: unknown; partial?: unknown }

/**
 * Refus ou enregistrement incomplet, dit au pro dans sa langue : jamais le texte brut du serveur (en français, avec des
 * noms de colonnes), sauf un refus qui a son code (droits d'un compte invité, lib/documents/messages-refus.ts).
 */
function messageEchec(statut: number, corps: ReponseEnregistrement, isPt: boolean): string {
  if (typeof corps.code === 'string') {
    return messageRefusDocuments({ message: typeof corps.error === 'string' ? corps.error : '', code: corps.code }, isPt)
  }
  // Colonne pas encore créée en base (migration 20261128q) : réponse « partielle », ou refus du champ seul.
  const indisponible = corps.partial === true || (typeof corps.error === 'string' && corps.error.includes('pas encore disponibles'))
  if (indisponible) {
    return isPt
      ? 'Esta opção ainda não está disponível. Tente novamente mais tarde.'
      : 'Cette option n’est pas encore disponible. Réessayez un peu plus tard.'
  }
  if (statut === 400) return isPt ? 'Alguns valores foram recusados. Verifique os campos.' : 'Certaines valeurs ont été refusées. Vérifiez les champs.'
  if (statut === 429) return isPt ? 'Demasiadas tentativas. Aguarde um minuto.' : 'Trop de tentatives. Patientez une minute.'
  return isPt ? 'Erro ao guardar. Tente novamente.' : 'Erreur lors de la sauvegarde. Réessayez.'
}

export default function ConditionsInterventionCard({ isV5, ficheId, conditionsDeLaSociete, lectureSeule = false }: {
  isV5: boolean
  /** Fiche qui reçoit les conditions (celle de la société pour un compte invité). */
  ficheId?: string
  /** Compte invité dans une société : conditions de la fiche de la société, reçues avec le tableau de bord. */
  conditionsDeLaSociete?: unknown
  /**
   * Compte invité sans droit sur la fiche de sa société (Mon profil en lecture seule, SettingsSection) : conditions
   * affichées, champs grisés, pas de bouton d'enregistrement (le serveur refusait l'envoi).
   */
  lectureSeule?: boolean
}) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const [formulaire, setFormulaire] = useState<FormulaireConditions>(() => formulaireDepuisConditions(null))
  // Faux tant que la valeur en base n'est pas connue : enregistrer un formulaire vide effacerait celle de la fiche.
  const [pret, setPret] = useState(false)
  const [lectureImpossible, setLectureImpossible] = useState(false)
  const [enregistrement, setEnregistrement] = useState(false)
  const conditionsDeLaSocieteRef = useRef(conditionsDeLaSociete)
  useEffect(() => { conditionsDeLaSocieteRef.current = conditionsDeLaSociete }, [conditionsDeLaSociete])

  useEffect(() => {
    let annule = false
    const appliquer = (brut: unknown) => {
      if (annule) return
      setFormulaire(formulaireDepuisConditions(normaliserConditionsIntervention(brut)))
      setLectureImpossible(false)
      setPret(true)
    }
    if (conditionsDeLaSocieteRef.current !== undefined) {
      appliquer(ficheId && derniersEnregistrements.has(ficheId) ? derniersEnregistrements.get(ficheId) : conditionsDeLaSocieteRef.current)
      return
    }
    if (!ficheId) return
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('profiles_artisan')
          .select('conditions_intervention')
          .eq('id', ficheId)
          .single()
        if (annule) return
        // Fiche illisible (droits, réseau) : le formulaire reste fermé plutôt que d'écraser ce qui est enregistré.
        if (error && error.code !== COLONNE_ABSENTE) {
          setLectureImpossible(true)
          return
        }
        appliquer(error ? null : (data as { conditions_intervention?: unknown } | null)?.conditions_intervention)
      } catch {
        if (!annule) setLectureImpossible(true)
      }
    })()
    return () => { annule = true }
  }, [ficheId])

  const aujourdhui = dateDuJourLocale()
  const apercu = useMemo(() => {
    const lu = conditionsDepuisFormulaire(formulaire, aujourdhui)
    return lu.ok ? lu.conditions : null
  }, [formulaire, aujourdhui])

  const modifier = <K extends keyof FormulaireConditions>(cle: K, valeur: FormulaireConditions[K]) => {
    setFormulaire(prev => ({ ...prev, [cle]: valeur }))
  }

  const enregistrer = async () => {
    if (!ficheId || !pret) return
    const lu = conditionsDepuisFormulaire(formulaire, aujourdhui)
    if (!lu.ok) {
      toast.error(messageErreur(lu.erreur, isPt))
      return
    }
    const valeur = conditionsSansContenu(lu.conditions) ? null : lu.conditions
    setEnregistrement(true)
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      if (!token) {
        toast.error(isPt ? 'Sessão expirada. Volte a iniciar sessão.' : 'Session expirée. Reconnectez-vous.')
        return
      }
      const res = await authFetch('/api/artisan-settings', token, {
        method: 'POST',
        body: JSON.stringify({ conditions_intervention: valeur }),
      })
      const corps = await res.json().catch(() => ({})) as ReponseEnregistrement
      // Une réponse « partielle » n'a pas enregistré les conditions : ce n'est pas un succès.
      if (!res.ok || corps.partial === true) {
        toast.error(messageEchec(res.status, corps, isPt))
        return
      }
      if (conditionsDeLaSocieteRef.current !== undefined) derniersEnregistrements.set(ficheId, valeur)
      toast.success(isPt ? 'Condições de intervenção guardadas' : 'Conditions d’intervention enregistrées')
    } catch {
      toast.error(isPt ? 'Erro de rede ao guardar' : 'Erreur réseau lors de la sauvegarde')
    } finally {
      setEnregistrement(false)
    }
  }

  const classeChamp = isV5 ? 'v5-fi' : 'v22-form-input'
  const classeLibelle = isV5 ? 'v5-fl' : 'v22-form-label'
  const dansTroisAns = dateDansTroisAns(aujourdhui)
  const desactive = lectureSeule || !pret || enregistrement || !ficheId
  const libelleEnregistrer = isPt ? '💾 Guardar as condições' : '💾 Enregistrer les conditions'
  const libelleBouton = enregistrement ? `⏳ ${isPt ? 'A guardar…' : 'Enregistrement…'}` : libelleEnregistrer

  return (
    <div className={isV5 ? 'v5-card' : 'v22-card'}>
      <div className={isV5 ? '' : 'v22-card-head'}>
        <div className={isV5 ? 'v5-st' : 'v22-card-title'}><span className="emoji-retro emoji-titre">🕑</span> {isPt ? 'Visita e início da obra' : 'Visite et démarrage des travaux'}</div>
      </div>
      <div className={isV5 ? '' : 'v22-card-body'}>
        <p className="set-toggle-desc" style={{ marginBottom: 12 }}>
          {aideConditions(isPt, lectureSeule)}
        </p>
        {lectureImpossible && (
          <p role="alert" className="set-toggle-desc" style={{ color: 'var(--tv-red, #C62828)', marginBottom: 12 }}>
            {messageLectureImpossible(isPt, lectureSeule)}
          </p>
        )}

        {/* Délai de visite */}
        <div className="v5-fg">
          <label className={classeLibelle} htmlFor="conditions-delai-valeur">
            {isPt ? 'Prazo para fazer a visita' : 'Délai pour faire la visite'}
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="conditions-delai-valeur"
              type="number"
              inputMode="numeric"
              min={1}
              max={DELAI_VISITE_MAX}
              step={1}
              placeholder={isPt ? 'Ex.: 48' : 'Ex. : 48'}
              value={formulaire.delaiValeur}
              onChange={e => modifier('delaiValeur', e.target.value)}
              className={classeChamp}
              style={{ maxWidth: 110 }}
              disabled={desactive}
            />
            <select
              aria-label={isPt ? 'Unidade do prazo de visita' : 'Unité du délai de visite'}
              value={formulaire.delaiUnite}
              onChange={e => modifier('delaiUnite', e.target.value as UniteDelaiVisite)}
              className={classeChamp}
              style={{ maxWidth: 160 }}
              disabled={desactive}
            >
              {UNITES_DELAI_VISITE.map(unite => (
                <option key={unite} value={unite}>{UNITES[unite][langue]}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Visite gratuite ou payante */}
        <div className="v5-fg">
          <label className={classeLibelle} htmlFor="conditions-visite">{isPt ? 'A visita é' : 'La visite est'}</label>
          <select
            id="conditions-visite"
            value={formulaire.visite}
            onChange={e => modifier('visite', e.target.value as FormulaireConditions['visite'])}
            className={classeChamp}
            disabled={desactive}
          >
            <option value="">{isPt ? 'Não indicar' : 'Ne pas indiquer'}</option>
            <option value="gratuite">{isPt ? 'Gratuita' : 'Gratuite'}</option>
            <option value="payante">{isPt ? 'Paga' : 'Payante'}</option>
          </select>
        </div>
        {formulaire.visite === 'payante' && (
          <div className="v5-fg">
            <label className={classeLibelle} htmlFor="conditions-prix">
              {isPt ? 'Valor da visita (€, IVA incluído)' : 'Prix de la visite (€ TTC)'}
            </label>
            <input
              id="conditions-prix"
              type="text"
              inputMode="decimal"
              placeholder={isPt ? 'Ex.: 50' : 'Ex. : 50'}
              value={formulaire.prix}
              onChange={e => modifier('prix', e.target.value)}
              className={classeChamp}
              style={{ maxWidth: 160 }}
              disabled={desactive}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={formulaire.deduite}
                onChange={e => modifier('deduite', e.target.checked)}
                disabled={desactive}
              />
              {isPt ? 'Descontada no valor da obra se o orçamento for aceite' : 'Déduite du montant des travaux si le devis est accepté'}
            </label>
          </div>
        )}

        {/* Début des travaux */}
        <div className="v5-fg">
          <label className={classeLibelle} htmlFor="conditions-debut">
            {isPt ? 'Disponibilidade para iniciar uma obra' : 'Disponibilité pour démarrer un chantier'}
          </label>
          <select
            id="conditions-debut"
            value={formulaire.debutMode}
            onChange={e => modifier('debutMode', e.target.value as FormulaireConditions['debutMode'])}
            className={classeChamp}
            disabled={desactive}
          >
            <option value="">{isPt ? 'Não indicar' : 'Ne pas indiquer'}</option>
            <option value="immediat">{isPt ? 'De imediato' : 'Dès maintenant'}</option>
            <option value="date">{isPt ? 'A partir de uma data' : 'À partir d’une date'}</option>
          </select>
          {formulaire.debutMode === 'date' && (
            <input
              type="date"
              aria-label={isPt ? 'Data de início possível' : 'Date de début possible'}
              min={aujourdhui}
              max={dansTroisAns}
              value={formulaire.debutDate}
              onChange={e => modifier('debutDate', e.target.value)}
              className={classeChamp}
              style={{ marginTop: 8, maxWidth: 200 }}
              disabled={desactive}
            />
          )}
        </div>

        {/* Rapport technique pour l'assurance */}
        <div className="set-toggle-row">
          <div className="set-toggle-info">
            <div className="set-toggle-title">{isPt ? 'Relatório técnico para a seguradora' : 'Rapport technique pour l’assurance'}</div>
            <div className="set-toggle-desc">
              {isPt
                ? 'Indique se elabora um relatório técnico que o cliente pode enviar à sua seguradora.'
                : 'Indiquez si vous rédigez un rapport technique que le client peut transmettre à son assurance.'}
            </div>
          </div>
          <label className="v5-tgl">
            <input
              type="checkbox"
              aria-label={isPt ? 'Relatório técnico para a seguradora' : 'Rapport technique pour l’assurance'}
              checked={formulaire.rapport}
              onChange={e => modifier('rapport', e.target.checked)}
              disabled={desactive}
            />
            <span className="sl" />
          </label>
        </div>

        {/* Aperçu de ce que voit le client */}
        {apercu && !conditionsSansContenu(apercu) && (
          <div className="encadre-doux cond-apercu" style={{ marginTop: 12, padding: 10, border: '1px dashed #D0D0D0', borderRadius: 6 }}>
            <div className="set-toggle-desc" style={{ fontWeight: 600 }}>{isPt ? 'O que o cliente vê' : 'Ce que voit le client'}</div>
            <ConditionsInterventionAffichage conditions={apercu} langue={langue} variante="carte" aujourdhui={aujourdhui} />
          </div>
        )}

        {!lectureSeule && (
          <div style={{ display: 'flex', gap: 8, paddingTop: 12 }}>
            <button
              type="button"
              onClick={() => { void enregistrer() }}
              disabled={desactive}
              className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'}
              style={{ opacity: desactive ? 0.5 : 1 }}
            >
              {libelleBouton}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
