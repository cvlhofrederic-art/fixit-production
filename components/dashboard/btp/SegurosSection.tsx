'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import {
  parEcheance,
  resumeSeguros,
  type CategorieSeguro,
  type ContexteSeguros,
  type SeguroEcran,
  type ViaturaSeguro,
} from '@/lib/btp/seguros-regles'
import { useSeguros, type EnvoyerSeguros } from './seguros/useSeguros'
import { FormulaireSeguro } from './seguros/FormulaireSeguro'
import { LigneSeguro } from './seguros/LigneSeguro'
import { euros, messageErreurSeguros } from './seguros/textes'

// ═══════════════════════════════════════════════════════════════════════════════
// SEGUROS (société BTP), 04/12/2026 — demande de Frédéric : un module où l'on met les véhicules avec la date de
// renouvellement de leur assurance, et de même les assurances de la société ; « le même module mais avec 2 options, on
// clique voiture ou entreprise pour différencier ».
//   - Deux boutons en tête : « Viaturas » (chaque viatura du répertoire Ferramentas e viaturas, ses assurances, ou
//     « sem seguro registado » ; puis les autres véhicules assurés, écrits en clair) et « Empresa » (accidents du travail,
//     responsabilité civile, chantier, locaux…).
//   - Chaque assurance : état coloré (vencido, a renovar dans les 30 jours, em dia), date de renouvellement et délai,
//     assureur, police, prime ; « Renovar » repousse l'échéance d'une période.
//   - Accès complet au module : ajouter, modifier, renouveler, supprimer ; lecture (le comptable par défaut) : consulter.
// Données : /api/btp/seguros (société et droits résolus côté serveur).
// ═══════════════════════════════════════════════════════════════════════════════

const GRIS = '#555'

type Edition = { categorie: CategorieSeguro; seguro: SeguroEcran | null; viaturaId: string | null } | null

interface PropsListe {
  contexte: ContexteSeguros
  isPt: boolean
  envoyer: EnvoyerSeguros
  recharger: () => Promise<void>
  edition: Edition
  setEdition: (e: Edition) => void
}

/** Nom affiché d'une viatura : « Carrinha Renault · AA-00-BB ». */
const nomViatura = (v: ViaturaSeguro) => [v.nom, v.reference].filter(Boolean).join(' · ')

function Formulaire({ contexte, isPt, envoyer, recharger, edition, setEdition }: Readonly<PropsListe>) {
  if (!edition) return null
  return (
    <FormulaireSeguro
      key={edition.seguro?.id ?? `nouveau-${edition.categorie}-${edition.viaturaId ?? ''}`}
      categorie={edition.categorie} seguro={edition.seguro} viaturaId={edition.viaturaId}
      contexte={contexte} isPt={isPt} envoyer={envoyer}
      onFini={(enregistre) => {
        setEdition(null)
        if (enregistre) void recharger()
      }}
    />
  )
}

function Lignes({ seguros, sousTitre, props }: Readonly<{
  seguros: readonly SeguroEcran[]
  sousTitre?: (s: SeguroEcran) => string | null
  props: PropsListe
}>) {
  const { contexte, isPt, envoyer, recharger, edition, setEdition } = props
  return (
    <ul style={{ margin: 0, padding: 0 }}>
      {parEcheance(seguros).map(s => (
        <LigneSeguro
          key={s.id} seguro={s} sousTitre={sousTitre?.(s) ?? null} aujourdhui={contexte.aujourdhui} gestion={contexte.gestion}
          isPt={isPt} envoyer={envoyer} recharger={recharger} editionOuverte={edition !== null}
          onModifier={() => setEdition({ categorie: s.categorie, seguro: s, viaturaId: null })}
        />
      ))}
    </ul>
  )
}

/** En-tête d'un onglet : ce qu'il contient, le bouton d'ajout (gestion seulement), puis le formulaire s'il est ouvert. */
function EnTeteOnglet({ props, categorie, explication, ajout }: Readonly<{ props: PropsListe; categorie: CategorieSeguro; explication: string; ajout: string }>) {
  const { contexte, edition, setEdition } = props
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, color: GRIS, flex: '1 1 240px' }}>{explication}</span>
        {contexte.gestion && (
          <button type="button" className="v5-btn v5-btn-p" disabled={edition !== null} onClick={() => setEdition({ categorie, seguro: null, viaturaId: null })}>
            {ajout}
          </button>
        )}
      </div>
      <Formulaire {...props} />
    </>
  )
}

function OngletViaturas(props: Readonly<PropsListe>) {
  const { contexte, isPt, edition, setEdition } = props
  const actives = useMemo(() => contexte.viaturas.filter(v => !v.retiree).sort((a, b) => a.nom.localeCompare(b.nom, 'pt')), [contexte.viaturas])
  const seguros = contexte.seguros.filter(s => s.categorie === 'vehicule')
  const idsActives = new Set(actives.map(v => v.id))
  // Assurances d'un véhicule hors répertoire (écrit en clair) ou d'une viatura retirée depuis.
  const autres = seguros.filter(s => !s.viaturaId || !idsActives.has(s.viaturaId))
  const parId = new Map(contexte.viaturas.map(v => [v.id, v]))
  const sousTitreAutre = (s: SeguroEcran): string | null => {
    const v = s.viaturaId ? parId.get(s.viaturaId) : undefined
    if (v) return `${nomViatura(v)}${v.retiree ? (isPt ? ' (retirada do inventário)' : ' (retiré du répertoire)') : ''}`
    return s.objet ?? (isPt ? 'Viatura' : 'Véhicule')
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <EnTeteOnglet
        props={props}
        categorie="vehicule"
        explication={isPt
          ? 'As viaturas vêm do inventário de Ferramentas e viaturas. Uma viatura que lá não esteja pode ser registada aqui pelo modelo e matrícula.'
          : 'Les véhicules viennent du répertoire Outillage et véhicules. Un véhicule qui n’y est pas peut être saisi ici par son modèle et son immatriculation.'}
        ajout={isPt ? '+ Adicionar seguro de viatura' : '+ Ajouter une assurance de véhicule'}
      />

      {actives.length === 0 && autres.length === 0 && !edition && (
        <div className="v5-card etat-vide etat-vide-t" style={{ fontSize: 13, color: GRIS }}>
          {isPt
            ? 'Nenhuma viatura no inventário e nenhum seguro de viatura registado.'
            : 'Aucun véhicule au répertoire et aucune assurance de véhicule enregistrée.'}
        </div>
      )}

      {actives.map(v => {
        const siens = seguros.filter(s => s.viaturaId === v.id)
        return (
          <div key={v.id} className="v5-card" data-viatura={v.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ fontWeight: 700 }}><span aria-hidden="true">🚐 </span>{nomViatura(v)}</div>
              {contexte.gestion && (
                <button type="button" className="v5-btn v5-btn-sm" disabled={edition !== null} onClick={() => setEdition({ categorie: 'vehicule', seguro: null, viaturaId: v.id })}>
                  {isPt ? '+ Seguro' : '+ Assurance'}
                </button>
              )}
            </div>
            {siens.length === 0
              ? <p style={{ fontSize: 13, margin: '6px 0 0' }}><span className="v5-badge v5-badge-red">{isPt ? 'Sem seguro registado' : 'Aucune assurance enregistrée'}</span></p>
              : <Lignes seguros={siens} props={props} />}
          </div>
        )
      })}

      {autres.length > 0 && (
        <div className="v5-card">
          <div style={{ fontWeight: 700 }}>{isPt ? 'Outras viaturas' : 'Autres véhicules'}</div>
          <Lignes seguros={autres} sousTitre={sousTitreAutre} props={props} />
        </div>
      )}
    </div>
  )
}

function OngletEmpresa(props: Readonly<PropsListe>) {
  const { contexte, isPt, edition } = props
  const seguros = contexte.seguros.filter(s => s.categorie === 'societe')
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <EnTeteOnglet
        props={props}
        categorie="societe"
        explication={isPt
          ? 'Acidentes de trabalho, responsabilidade civil, seguro de obra, instalações, equipamentos…'
          : 'Accidents du travail, responsabilité civile, tous risques chantier, locaux, matériel…'}
        ajout={isPt ? '+ Adicionar seguro da empresa' : '+ Ajouter une assurance de la société'}
      />

      {seguros.length === 0 && !edition && (
        <div className="v5-card etat-vide etat-vide-t" style={{ fontSize: 13, color: GRIS }}>
          {isPt ? 'Nenhum seguro da empresa registado.' : 'Aucune assurance de la société enregistrée.'}
        </div>
      )}
      {seguros.length > 0 && (
        <div className="v5-card">
          <Lignes seguros={seguros} sousTitre={s => s.objet} props={props} />
        </div>
      )}
    </div>
  )
}

/** Alerte en tête : assurances expirées, à renouveler dans les 30 jours, viaturas sans assurance ; ou tout est en ordre. */
function Resume({ contexte, isPt }: Readonly<{ contexte: ContexteSeguros; isPt: boolean }>) {
  const resume = resumeSeguros(contexte.seguros, contexte.aujourdhui)
  const couvertes = new Set(contexte.seguros.flatMap(s => (s.viaturaId ? [s.viaturaId] : [])))
  const sansSeguro = contexte.viaturas.filter(v => !v.retiree && !couvertes.has(v.id)).length
  if (resume.total === 0 && sansSeguro === 0) return null

  const alertes: string[] = []
  if (resume.expires > 0) {
    alertes.push(isPt
      ? `${resume.expires} ${resume.expires > 1 ? 'seguros vencidos' : 'seguro vencido'}`
      : `${resume.expires} ${resume.expires > 1 ? 'assurances expirées' : 'assurance expirée'}`)
  }
  if (resume.aRenouveler > 0) {
    alertes.push(isPt
      ? `${resume.aRenouveler} a renovar nos próximos 30 dias`
      : `${resume.aRenouveler} à renouveler dans les 30 jours`)
  }
  if (sansSeguro > 0) {
    alertes.push(isPt
      ? `${sansSeguro} ${sansSeguro > 1 ? 'viaturas sem seguro registado' : 'viatura sem seguro registado'}`
      : `${sansSeguro} ${sansSeguro > 1 ? 'véhicules sans assurance enregistrée' : 'véhicule sans assurance enregistrée'}`)
  }
  const libelleCout = isPt
    ? ` Custo anual dos seguros em vigor: ${euros(resume.coutAnnuel, true)}.`
    : ` Coût annuel des assurances en cours : ${euros(resume.coutAnnuel, false)}.`
  const cout = resume.coutAnnuel > 0 ? libelleCout : ''

  if (alertes.length === 0) {
    return <div className="v5-al info" role="status">{isPt ? `Todos os seguros estão em dia.${cout}` : `Toutes les assurances sont à jour.${cout}`}</div>
  }
  return (
    <div className="v5-al warn" role="status">
      <strong>{isPt ? 'Atenção: ' : 'Attention : '}</strong>{`${alertes.join(' · ')}.${cout}`}
    </div>
  )
}

/** Nombre d'alertes d'une catégorie (expirées et à renouveler, plus les viaturas sans assurance), pour son bouton. */
function alertesDe(contexte: ContexteSeguros, categorie: CategorieSeguro): number {
  const resume = resumeSeguros(contexte.seguros.filter(s => s.categorie === categorie), contexte.aujourdhui)
  if (categorie === 'societe') return resume.expires + resume.aRenouveler
  const couvertes = new Set(contexte.seguros.flatMap(s => (s.viaturaId ? [s.viaturaId] : [])))
  return resume.expires + resume.aRenouveler + contexte.viaturas.filter(v => !v.retiree && !couvertes.has(v.id)).length
}

export function SegurosSection() {
  const isPt = useLocale() === 'pt'
  const { contexte, chargement, erreur, recharger, envoyer } = useSeguros()
  const [categorie, setCategorie] = useState<CategorieSeguro>('vehicule')
  const [edition, setEdition] = useState<Edition>(null)

  let contenu: ReactNode
  if (chargement) {
    contenu = (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <Loader2 size={24} className="animate-spin" style={{ display: 'inline-block', color: '#999' }} />
      </div>
    )
  } else if (!contexte) {
    const refuse = erreur === 'acces_refuse' || erreur === 'reserve_btp'
    contenu = (
      <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>{refuse ? messageErreurSeguros(erreur, isPt) : (isPt ? 'Não foi possível carregar os seguros.' : 'Les assurances n’ont pas pu être chargées.')}</span>
        {!refuse && (
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void recharger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        )}
      </div>
    )
  } else if (!contexte.disponible) {
    contenu = <div className="v5-al warn">{messageErreurSeguros('migration_requise', isPt)}</div>
  } else {
    const props: PropsListe = { contexte, isPt, envoyer, recharger, edition, setEdition }
    const boutons: Array<[CategorieSeguro, string, string]> = [
      ['vehicule', '🚐', isPt ? 'Viaturas' : 'Véhicules'],
      ['societe', '🏢', isPt ? 'Empresa' : 'Société'],
    ]
    contenu = (
      <div style={{ display: 'grid', gap: 10 }}>
        {erreur && (
          <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>{isPt ? 'Não foi possível atualizar a lista: pode estar desatualizada.' : 'La liste n’a pas pu être actualisée : elle peut être périmée.'}</span>
            <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void recharger() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
          </div>
        )}
        <Resume contexte={contexte} isPt={isPt} />
        {!contexte.gestion && (
          <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>
            {isPt ? 'Consulta apenas: só o gerente (ou uma conta com acesso total) altera os seguros.' : 'Consultation seulement : seul le gérant (ou un compte en accès complet) modifie les assurances.'}
          </p>
        )}
        <div className="v5-tabs">
          {boutons.map(([cle, icone, libelle]) => {
            const n = alertesDe(contexte, cle)
            return (
              <button
                key={cle} type="button" aria-pressed={categorie === cle} className={`v5-tab-b${categorie === cle ? ' active' : ''}`}
                onClick={() => { setCategorie(cle); setEdition(null) }}
              >
                <span aria-hidden="true">{icone} </span>{libelle}
                {n > 0 && <span className="v5-badge v5-badge-red" style={{ marginLeft: 6 }} aria-label={isPt ? `${n} alertas` : `${n} alertes`}>{n}</span>}
              </button>
            )
          })}
        </div>
        {categorie === 'vehicule' ? <OngletViaturas {...props} /> : <OngletEmpresa {...props} />}
      </div>
    )
  }

  return (
    <div>
      <div className="v5-pg-t">
        <h1>{isPt ? 'Seguros' : 'Assurances'}</h1>
        <p>
          {isPt
            ? 'Seguros das viaturas e da empresa, com as datas de renovação'
            : 'Assurances des véhicules et de la société, avec leurs échéances de renouvellement'}
        </p>
      </div>
      {contenu}
    </div>
  )
}
