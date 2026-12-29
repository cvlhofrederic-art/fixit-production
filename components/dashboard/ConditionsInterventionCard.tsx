'use client'

// Carte « Visite et démarrage des travaux » de Mon profil, pour l'artisan comme pour la société BTP (demande de
// Frédéric du 28/11/2026, les deux côtés) : délai pour venir faire la visite, visite gratuite ou payante, date à
// partir de laquelle un chantier peut démarrer, rapport technique pour l'assurance. Ce que le pro choisit ici s'affiche
// au particulier dans la recherche et sur la fiche publique (components/common/ConditionsInterventionAffichage.tsx) ;
// ce qu'il laisse vide ne s'affiche pas. Enregistrement par POST /api/artisan-settings (seul ce champ est envoyé).

import { toast } from 'sonner'
import { conditionsChangees, useSignalerLaSaisie } from '@/hooks/dashboard/saisiesDuProfil'
import { useConditionsIntervention } from '@/hooks/dashboard/useConditionsIntervention'
import { useLocale } from '@/lib/i18n/context'
import { DELAI_VISITE_MAX, UNITES_DELAI_VISITE, conditionsSansContenu, type UniteDelaiVisite } from '@/lib/conditions-intervention'
import { dateDansTroisAns, type FormulaireConditions } from '@/lib/conditions-intervention-formulaire'
import { messageDeLIssue } from '@/lib/conditions-intervention-messages'
import { ConditionsInterventionAffichage } from '@/components/common/ConditionsInterventionAffichage'

const UNITES: Record<UniteDelaiVisite, { fr: string; pt: string }> = {
  heures: { fr: 'heures', pt: 'horas' },
  jours: { fr: 'jours', pt: 'dias' },
  semaines: { fr: 'semaines', pt: 'semanas' },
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
  const {
    formulaire, modifier, pret, lectureImpossible, enregistrement, apercu, aujourdhui, enregistrees, enregistrer: envoyer,
  } = useConditionsIntervention({ ficheId, conditionsDeLaSociete })
  useSignalerLaSaisie('conditions', conditionsChangees({ pret, formulaire, apercu, enregistrees }))

  const enregistrer = async () => {
    const issue = await envoyer()
    if (issue.issue === 'fermé') return
    if (issue.issue === 'enregistrées') toast.success(messageDeLIssue(issue, isPt))
    else toast.error(messageDeLIssue(issue, isPt))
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
