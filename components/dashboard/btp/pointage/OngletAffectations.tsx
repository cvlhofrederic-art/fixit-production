'use client'

import { MapPin } from 'lucide-react'
import { adresseComplete, lienCarte } from '@/lib/btp/geocodage'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { RAYONS_PROPOSES_M, coordonneesValides } from '@/lib/btp/pointage-geo'
import type { StatutCompte } from '@/lib/btp/pointage-regles'
import type { EnvoyerPointage } from './useContextePointage'
import { annonceMesure, libelleBoutonPlacer, messageAutoActive, messageErreurPointage } from './textes'
import { nomMembre, useAffectations, useReglageAuto, type EntreeAffectations } from './useAffectations'

// Onglet « Affectations » (gérant) : relier employés et équipes aux chantiers en cours, régler le rayon de
// déclenchement et la position GPS de chaque chantier (adresse géocodée, ou position du téléphone du gérant sur place :
// positionSurPlace.ts), activer le pointage automatique de la société.
// Affectations écrites par /api/btp comme les écrans Chantiers et Équipes : chantiers_btp.membres_ids et geo_rayon_m,
// equipes_btp.chantier_id (une équipe est sur un chantier à la fois). Interrupteur : /api/btp/pointage.

interface Props extends Omit<EntreeAffectations, 'confirmer'> {
  /** null : comptes de l'équipe illisibles (panne) ; aucun état n'est affiché plutôt qu'un faux « Sans compte ». */
  comptes: Record<string, StatutCompte> | null
  pointageAutoActive: boolean
  /** Faux tant que la migration 20261116 n'est pas appliquée : l'interrupteur attend. */
  reglageDisponible: boolean
  envoyer: EnvoyerPointage
}

/** Texte secondaire : gris assez foncé pour un contraste lisible en petite taille. */
const GRIS = '#555'

function libelleLocaliser(dejaLocalise: boolean, isPt: boolean): string {
  if (dejaLocalise) return isPt ? 'Relocalizar a morada' : 'Relocaliser l’adresse'
  return isPt ? 'Localizar a morada' : 'Localiser l’adresse'
}

function puceCompte(statut: StatutCompte | undefined, isPt: boolean) {
  if (statut === 'actif') return <span className="v5-badge v5-badge-green">{isPt ? 'Conta ativa' : 'Compte actif'}</span>
  if (statut === 'invitation') return <span className="v5-badge v5-badge-yellow">{isPt ? 'Convite enviado' : 'Invitation envoyée'}</span>
  return <span className="v5-badge v5-badge-gray">{isPt ? 'Sem conta' : 'Sans compte'}</span>
}

/** Activation du pointage automatique pour la société, après le rappel des obligations de l'employeur. */
function InterrupteurPointageAuto({ actif, disponible, isPt, pays, envoyer, onModifie }: {
  actif: boolean; disponible: boolean; isPt: boolean; pays: PaysObra; envoyer: EnvoyerPointage; onModifie: () => Promise<void>
}) {
  const { confirme, setConfirme, occupe, basculer, enPoche, rappel } = useReglageAuto({ isPt, pays, envoyer, onModifie })

  let contenu
  if (!disponible) {
    contenu = <p style={{ fontSize: 13, margin: 0 }}>{messageErreurPointage('migration_requise', isPt)}</p>
  } else if (actif) {
    contenu = (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="v5-badge v5-badge-green">{isPt ? 'Ativado' : 'Activé'}</span>
        <span style={{ fontSize: 13, flex: 1, minWidth: 200 }}>{messageAutoActive(isPt, enPoche)}</span>
        <button type="button" className="v5-btn" disabled={occupe} onClick={() => { void basculer(false) }}>
          {isPt ? 'Desativar' : 'Désactiver'}
        </button>
      </div>
    )
  } else {
    contenu = (
      <>
        <div className="v5-al warn">
          <strong>{rappel.titre}</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {rappel.points.map(point => <li key={point}>{point}</li>)}
          </ul>
        </div>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, margin: '10px 0' }}>
          <input type="checkbox" checked={confirme} onChange={e => setConfirme(e.target.checked)} />
          {rappel.confirmation}
        </label>
        <button type="button" className="v5-btn v5-btn-p" disabled={!confirme || occupe} onClick={() => { void basculer(true) }}>
          {isPt ? 'Ativar para a minha empresa' : 'Activer pour ma société'}
        </button>
      </>
    )
  }

  return (
    <div className="v5-card">
      <div className="v5-st">{isPt ? 'Registo automático (GPS)' : 'Pointage automatique (GPS)'}</div>
      {contenu}
    </div>
  )
}

export function OngletAffectations({
  artisan, isPt, pays, comptes, affectationIndividuelle, pointageAutoActive, reglageDisponible, envoyer, onModifie,
  signalerNonEnregistre,
}: Props) {
  const {
    enLecture, chantiers, membres, equipes, titreChantier, brouillon, modifie, changerRayon, basculerMembre, basculerEquipe,
    oublier, enregistrer, localiser, placerIci, occupe, mesureEnCours, lienEmployes,
  } = useAffectations({ artisan, isPt, pays, affectationIndividuelle, onModifie, signalerNonEnregistre })

  if (enLecture) {
    return <div className="v5-card" style={{ textAlign: 'center', color: GRIS, fontSize: 13 }}>{isPt ? 'A carregar…' : 'Chargement…'}</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
      <InterrupteurPointageAuto actif={pointageAutoActive} disponible={reglageDisponible} isPt={isPt} pays={pays} envoyer={envoyer} onModifie={onModifie} />
      <p role="status" className="sr-only">{mesureEnCours ? annonceMesure(titreChantier(mesureEnCours), isPt) : ''}</p>
      <div className="v5-al info">
        {isPt
          ? 'Cada colaborador regista o ponto a partir do seu telemóvel, ligado com a sua própria conta (Contas de utilizadores), com o mesmo e-mail da sua ficha em Equipas. Depois de iniciar sessão, abre « Registo de horas » no menu, ou esta ligação: '
          : 'Chaque employé pointe depuis son téléphone, connecté avec son propre compte (Comptes utilisateurs), avec la même adresse e-mail que sur sa fiche Équipes. Une fois connecté, il ouvre « Pointage équipes » dans le menu, ou ce lien : '}
        <strong style={{ wordBreak: 'break-all' }}>{lienEmployes}</strong>
      </div>
      {!affectationIndividuelle && (
        <div className="v5-al warn">
          {isPt
            ? 'A atribuição de colaboradores um a um estará disponível após a atualização da base de dados (migração de 16/11/2026). Entretanto, atribua equipas.'
            : 'L’affectation d’employés un par un sera disponible après la mise à jour de la base (migration du 16/11/2026). En attendant, affectez des équipes.'}
        </div>
      )}

      {chantiers.length === 0 ? (
        <div className="v5-card etat-vide etat-vide-t" style={{ fontSize: 13, color: GRIS }}>
          {isPt ? 'Nenhuma obra em curso. Passe uma obra para « Em curso » no módulo Obras.' : 'Aucun chantier en cours. Passez un chantier « En cours » dans le module Chantiers.'}
        </div>
      ) : chantiers.map(c => {
        const b = brouillon(c)
        const positionValide = coordonneesValides(c.latitude, c.longitude)
        const rayons = (RAYONS_PROPOSES_M as readonly number[]).includes(b.rayon) ? RAYONS_PROPOSES_M : [...RAYONS_PROPOSES_M, b.rayon].sort((x, y) => x - y)
        return (
          <div key={c.id} className="v5-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{c.titre}</div>
                <div style={{ fontSize: 12, color: GRIS, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={10} aria-hidden="true" /> {adresseComplete(c) || '—'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {positionValide && (
                  <a
                    className="v5-btn v5-btn-sm"
                    href={lienCarte(c.latitude as number, c.longitude as number)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={isPt ? `Ver no mapa (${c.titre})` : `Voir sur la carte — ${c.titre}`}
                  >
                    {isPt ? 'Ver no mapa' : 'Voir sur la carte'}
                  </a>
                )}
                <button type="button" className="v5-btn v5-btn-sm" disabled={occupe === c.id || mesureEnCours === c.id} onClick={() => { void localiser(c) }}>
                  {libelleLocaliser(positionValide, isPt)}
                </button>
                <button
                  type="button"
                  className="v5-btn v5-btn-sm"
                  disabled={occupe === c.id || mesureEnCours !== null}
                  aria-busy={mesureEnCours === c.id}
                  aria-label={isPt
                    ? `${libelleBoutonPlacer(mesureEnCours === c.id, true)} (${c.titre})`
                    : `${libelleBoutonPlacer(mesureEnCours === c.id, false)} — ${c.titre}`}
                  onClick={() => { void placerIci(c) }}
                >
                  {libelleBoutonPlacer(mesureEnCours === c.id, isPt)}
                </button>
                <label className="v5-fl" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  {isPt ? 'Raio' : 'Rayon'}
                  <select
                    className="v5-filter-sel"
                    value={b.rayon}
                    onChange={e => changerRayon(c, Number(e.target.value))}
                  >
                    {rayons.map(r => <option key={r} value={r}>{r} m</option>)}
                  </select>
                </label>
              </div>
            </div>
            {positionValide ? (
              <p style={{ fontSize: 12, color: GRIS, margin: '8px 0 0' }}>
                {isPt
                  ? 'Verifique no mapa que a posição é a da obra (e não o centro da localidade) antes de ativar o registo automático.'
                  : 'Vérifiez sur la carte que la position est celle du chantier (et non le centre de la commune) avant d’activer le pointage automatique.'}
              </p>
            ) : (
              <div className="v5-al warn" style={{ marginTop: 8 }}>
                {isPt ? 'Sem posição GPS, o registo automático não pode iniciar nesta obra.' : 'Sans position GPS, le pointage automatique ne peut pas démarrer sur ce chantier.'}
              </div>
            )}

            <fieldset style={{ border: 'none', padding: 0, margin: '12px 0 0' }}>
              <legend className="v5-fl">{isPt ? 'Colaboradores' : 'Employés'}</legend>
              {membres.length === 0 ? (
                <p style={{ fontSize: 12, color: GRIS, margin: 0 }}>{isPt ? 'Nenhum colaborador em Equipas.' : 'Aucun employé dans Équipes.'}</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {membres.map(m => (
                    <label key={m.id} className="pastille-ronde" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '4px 8px', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6 }}>
                      <input
                        type="checkbox"
                        disabled={!affectationIndividuelle}
                        checked={b.membres.includes(m.id)}
                        onChange={() => basculerMembre(c, m.id)}
                      />
                      {nomMembre(m)} {comptes ? puceCompte(comptes[m.id], isPt) : null}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            <fieldset style={{ border: 'none', padding: 0, margin: '12px 0 0' }}>
              <legend className="v5-fl">{isPt ? 'Equipas' : 'Équipes'}</legend>
              {equipes.length === 0 ? (
                <p style={{ fontSize: 12, color: GRIS, margin: 0 }}>{isPt ? 'Nenhuma equipa em Equipas.' : 'Aucune équipe dans Équipes.'}</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {equipes.map(e => {
                    const ailleurs = e.chantierId && e.chantierId !== c.id && !b.equipes.includes(e.id)
                    return (
                      <label key={e.id} className="pastille-ronde" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '4px 8px', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6 }}>
                        <input
                          type="checkbox"
                          checked={b.equipes.includes(e.id)}
                          onChange={() => basculerEquipe(c, e.id)}
                        />
                        {e.nom || '—'}
                        {ailleurs && <span style={{ color: GRIS }}>({isPt ? 'atualmente em' : 'actuellement sur'} « {titreChantier(e.chantierId)} »)</span>}
                      </label>
                    )
                  })}
                </div>
              )}
            </fieldset>

            {modifie(c) && (
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" className="v5-btn v5-btn-p" disabled={occupe === c.id || mesureEnCours === c.id} onClick={() => { void enregistrer(c) }}>
                  {isPt ? 'Guardar' : 'Enregistrer'}
                </button>
                <button type="button" className="v5-btn" disabled={occupe === c.id || mesureEnCours === c.id} onClick={() => oublier(c.id)}>
                  {isPt ? 'Cancelar' : 'Annuler'}
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
