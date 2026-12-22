'use client'

import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Kpis } from '@/components/administrateur-judiciaire/ui/Kpis'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { SelecteurCopropriete } from '@/components/administrateur-judiciaire/ui/SelecteurCopropriete'
import { champCoproprieteChoisie } from '@/components/administrateur-judiciaire/ui/copro-choisie'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { useCoproParCode } from '@/lib/administrateur-judiciaire/db/hooks'
import { formatEuros } from '@/lib/administrateur-judiciaire/domain/format'
import { ETAPES_TAXATION } from '@/lib/administrateur-judiciaire/domain/honoraires'
import { useCodeCoproCourant, useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/** Diligence du relevé : date « JJ/MM/AAAA », nature, temps passé (h) et taux horaire HT (€/h). */
export interface DiligenceTaxation {
  date: string
  nature: string
  h: number
  taux: number
}

/** Étape de taxation en cours par code de copropriété (démonstration) ; 0 pour un code absent. */
export const ETAPE_TAXATION_PAR_CODE: Record<string, number> = {
  LM: 1,
  CV: 0,
  TL: 2,
  VM: 0,
}

/** Relevé des diligences de démonstration (identique pour toutes les copropriétés). */
export const DILIGENCES_TAXATION_DEMO: DiligenceTaxation[] = [
  {
    date: '12/03/2026',
    nature: 'Constitution et étude du dossier de désignation',
    h: 6,
    taux: 180,
  },
  {
    date: '18/03/2026',
    nature: 'Reprise comptable et ouverture du compte séparé',
    h: 9,
    taux: 150,
  },
  {
    date: '02/04/2026',
    nature: 'Gestion courante et coordination des prestataires',
    h: 14,
    taux: 150,
  },
  {
    date: '21/04/2026',
    nature: 'Préparation et tenue du conseil syndical',
    h: 4,
    taux: 180,
  },
  {
    date: '15/05/2026',
    nature: 'Recouvrement amiable et mises en demeure',
    h: 7,
    taux: 180,
  },
]

/**
 * Honoraires & rémunération (rémunération fixée par le président du TJ : D. 1967 art. 61-1-5 et 61-1-4 et arrêté du 8 octobre 2015 pour l'art. 29-1 et le mandat ad hoc, C. com. R. 814-27 sinon ; recours : CPC art. 714 à 718) : cycle de la rémunération de la copropriété choisie (« LM » à défaut),
 * relevé des diligences (HT = Σ heures × taux, TVA 20 % arrondie, TTC) et documents simulés.
 * Titre, cycle, boutons et tuile du recours sans « taxation » ni « taxe » : réponses du référent métier du 14/12/2026
 * (#1001 · c1 B et c3 B). Document du dépôt et message du recouvrement : décision du 18/12/2026 (#1016 · c1 A).
 */
export function HonorairesTaxationModule() {
  const { push } = useToast(),
    code = useCodeCoproCourant('LM'),
    choisirCopro = useSelectionDossier((etat) => etat.choisirCopro),
    copro = useCoproParCode(code),
    etapeCourante = ETAPE_TAXATION_PAR_CODE[code] || 0,
    diligences = DILIGENCES_TAXATION_DEMO,
    totalHt = diligences.reduce((total, diligence) => total + diligence.h * diligence.taux, 0),
    tva = Math.round(totalHt * 0.2),
    totalTtc = totalHt + tva
  return (
    <>
      <PageHead
        eyebrow="Mandat judiciaire"
        title="Honoraires & rémunération"
        lede="Rémunération fixée par le président du tribunal judiciaire qui a désigné le cabinet : décret de 1967 et barème de l'arrêté du 8 octobre 2015 pour l'art. 29-1 et le mandat ad hoc (sous 500 lots), sinon sur justification de la mission (C. com. art. R. 814-27). Recours d'un mois devant le premier président de la cour d'appel (CPC art. 714 à 718)."
        actions={
          <>
            <SelecteurCopropriete value={code} onChange={choisirCopro} />
            <button
              className="btn gold"
              onClick={() =>
                push({
                  kind: 'doc',
                  icon: 'coin',
                  title: 'État de frais',
                  eyebrow: 'Syndic judiciaire · Cabinet Delaunay',
                  docTitle: 'État de frais et débours',
                  meta: 'Cabinet Delaunay',
                  lines: [
                    {
                      h: 'Détail',
                    },
                    {
                      k: 'Frais postaux',
                      v: '186\u00A0€',
                    },
                    {
                      k: 'Copies',
                      v: '42\u00A0€',
                    },
                    {
                      k: 'Déplacements',
                      v: '120\u00A0€',
                    },
                    {
                      k: 'Total',
                      v: '348\u00A0€',
                    },
                  ],
                })
              }
            >
              <Icon name="coin" />
              {"Établir l'état de frais"}
            </button>
          </>
        }
      />
      <Panel title="Cycle de la rémunération" sub={`${copro.nom} · ${copro.tribunal}`} icon="scale">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          {ETAPES_TAXATION.map((etape, index) => (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flex: '1 1 auto',
                minWidth: 130,
              }}
              key={index}
            >
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  flexShrink: 0,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  background:
                    index < etapeCourante
                      ? 'var(--sage-500)'
                      : index === etapeCourante
                        ? 'var(--gold-500)'
                        : 'var(--cream)',
                  color: index <= etapeCourante ? '#fff' : 'var(--navy-300)',
                }}
              >
                {index < etapeCourante ? '✓' : index + 1}
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: index === etapeCourante ? 700 : 500,
                  color: index <= etapeCourante ? 'var(--navy-700)' : 'var(--navy-300)',
                }}
              >
                {etape}
              </span>
            </div>
          ))}
        </div>
      </Panel>
      <Kpis
        items={[
          {
            icon: 'coin',
            num: formatEuros(totalHt),
            lbl: 'Honoraires (HT)',
            sub: `${diligences.reduce((total, diligence) => total + diligence.h, 0)} h de diligences`,
          },
          {
            icon: 'fact',
            num: formatEuros(totalTtc),
            lbl: 'Total à taxer (TTC)',
            sub: 'TVA 20% incluse',
            accent: 'gold',
          },
          {
            icon: 'scale',
            num: ETAPES_TAXATION[etapeCourante],
            lbl: 'Étape en cours',
            sub: 'Fixation par le président du TJ',
            accent: 'amber',
          },
          {
            icon: 'clock',
            num: '1 mois',
            lbl: 'Recours (premier président)',
            sub: 'à compter de la notification',
            accent: 'gold',
          },
        ]}
      />
      <Panel
        title="Relevé des diligences"
        sub="Justification des diligences, remise au président du TJ"
        icon="clipboard"
        controlesALaLigne
        right={
          <button
            className="btn"
            onClick={() =>
              push({
                kind: 'form',
                icon: 'clipboard',
                title: 'Nouvelle diligence',
                fields: [
                  // Copie préremplie avec la copropriété affichée (son nom ajouté aux options s'il y manque).
                  champCoproprieteChoisie(copro.nom),
                  {
                    label: 'Nature',
                    placeholder: 'ex. Mise en demeure',
                    full: true,
                  },
                  {
                    label: 'Échéance',
                    placeholder: 'JJ/MM/AAAA',
                    full: true,
                  },
                  {
                    label: 'Temps estimé',
                    placeholder: 'ex. 2 h',
                    full: true,
                  },
                ],
                submitLabel: 'Enregistrer',
                toast: {
                  title: 'Diligence enregistrée',
                },
              })
            }
          >
            <Icon name="plus" />
            Ajouter une diligence
          </button>
        }
        flush
      >
        <DataTable<DiligenceTaxation>
          rowKey="nature"
          columns={[
            {
              h: 'Date',
              render: (diligence) => (
                <span
                  className="mono"
                  style={{
                    fontSize: 12,
                  }}
                >
                  {diligence.date}
                </span>
              ),
            },
            {
              h: 'Nature de la diligence',
              render: (diligence) => (
                <b
                  style={{
                    fontWeight: 600,
                  }}
                >
                  {diligence.nature}
                </b>
              ),
            },
            {
              h: 'Temps',
              style: {
                textAlign: 'right',
              },
              tdStyle: {
                textAlign: 'right',
              },
              render: (diligence) => `${diligence.h} h`,
            },
            {
              h: 'Taux',
              style: {
                textAlign: 'right',
              },
              tdStyle: {
                textAlign: 'right',
              },
              render: (diligence) => `${diligence.taux}\u00A0€/h`,
            },
            {
              h: 'Montant HT',
              style: {
                textAlign: 'right',
              },
              tdStyle: {
                textAlign: 'right',
              },
              render: (diligence) => (
                <b
                  style={{
                    fontWeight: 600,
                  }}
                >
                  {formatEuros(diligence.h * diligence.taux)}
                </b>
              ),
            },
          ]}
          rows={diligences}
        />
      </Panel>
      <div
        style={{
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <button
          className="btn"
          onClick={() =>
            push({
              kind: 'doc',
              icon: 'coin',
              title: 'Demande de fixation des honoraires',
              eyebrow: 'Syndic judiciaire · Cabinet Delaunay',
              docTitle: 'Demande au président',
              meta: 'Président du tribunal judiciaire',
              lines: [
                {
                  h: 'Décompte',
                },
                {
                  k: 'Heures',
                  v: '42 h',
                },
                {
                  k: 'Taux horaire',
                  v: '180\u00A0€ HT',
                },
                {
                  k: 'Honoraires',
                  v: '7\u00A0560\u00A0€ HT',
                },
              ],
            })
          }
        >
          <Icon name="scale" />
          Déposer la demande au président
        </button>
        <button
          className="btn"
          onClick={() =>
            push({
              kind: 'info',
              title: 'Recouvrement engagé',
              desc: "Sur le fondement de l'ordonnance du président",
            })
          }
        >
          <Icon name="coin" />
          {"Recouvrer après l'ordonnance"}
        </button>
      </div>
    </>
  )
}
