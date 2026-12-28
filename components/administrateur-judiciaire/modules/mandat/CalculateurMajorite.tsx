'use client'

import { useId, useState } from 'react'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { formatNombre } from '@/lib/administrateur-judiciaire/domain/format'
import {
  MAJORITES_AG,
  calculerMajoriteAG,
  membresPourEntier,
  membresSaisisCoherents,
  type ResultatMajorite,
  type TypeMajorite,
} from '@/lib/administrateur-judiciaire/domain/majorites-ag'

/**
 * Champs saisis du calculateur (chaînes brutes des inputs numériques). membresSyndicat (nombre total de copropriétaires)
 * et membresVotants (présents, représentés ou votants par correspondance) : décision du 02/12/2026, #927 · 2, réponse A.
 */
export type ChampVoteCalculateur = 'pour' | 'contre' | 'abstention' | 'membresPour' | 'membresSyndicat' | 'membresVotants'

export type SaisieVoteCalculateur = Record<ChampVoteCalculateur, string>

export interface CalculateurMajoriteProps {
  /** Tantièmes totaux de la copropriété (10 000 par défaut). */
  voixTotales?: number
  /**
   * Nombre de fiches de copropriétaires enregistrés (0 par défaut) ; une fiche ne vaut pas un membre, le syndicat peut
   * compter plus ou moins de membres que de fiches (décision du 08/12/2026). Plus affiché dans le sous-titre : la source
   * le dit (« N fiches enregistrées », #987 · d2 A) ; il sert à la ligne orange du total (#987 · c3 B).
   */
  membresTotaux?: number
  /** Origine des chiffres, ajoutée au sous-titre (nom de la copropriété et « N fiches enregistrées »). */
  source?: string
}

const SAISIE_VIDE: SaisieVoteCalculateur = {
  pour: '',
  contre: '',
  abstention: '',
  membresPour: '',
  membresSyndicat: '',
  membresVotants: '',
}

/**
 * Affiché sous les champs de l'art. 26 quand les nombres de copropriétaires saisis sont incohérents (#927 · 2 A ; total
 * d'au moins un copropriétaire : relecture de la branche). Paragraphe à part : typographie du module (espaces insécables).
 */
export const TEXTE_MEMBRES_INCOHERENTS =
  'Nombres de copropriétaires incohérents\u00A0: les copropriétaires pour ne peuvent pas dépasser les présents, représentés ou votants par correspondance, ni ceux-ci le total\u00A0; le total compte au moins un copropriétaire et tous sont des nombres entiers. Le total et les présents ne sont pas pris en compte.'

/**
 * Affiché sous les champs de l'art. 26, en rouge, quand le nombre de copropriétaires pour n'est pas entier, avec ou sans
 * total : pas de résultat tant qu'il n'est pas corrigé (réponses du référent métier du 14/12/2026, #987 · d3 A ; texte
 * proposé, à lui montrer). Prend la place du message des nombres incohérents.
 */
export const TEXTE_MEMBRES_POUR_NON_ENTIER =
  "Copropriétaires pour\u00A0: un nombre entier est attendu (on compte des membres du syndicat). Le résultat s'affiche une fois ce nombre corrigé."

/**
 * Aide sous le champ du total (réponses du référent métier du 14/12/2026, #987 · d1 A ; texte de la page du 09/12/2026,
 * d'après la vérification de droit du 08/12/2026 : les trois cas qu'elle laisse ouverts sont marqués « À vérifier »).
 */
export const AIDE_MEMBRES_SYNDICAT =
  "Membres du syndicat, présents ou non\u00A0: un par propriétaire distinct. Une personne qui a plusieurs lots, une indivision, un lot en usufruit et nue-propriété, une société\u00A0= un seul. À vérifier\u00A0: un couple pour un lot commun, une société d'attribution, une décision sur des parties communes spéciales."

/**
 * Une seule ligne sous les champs de l'art. 26 : les deux autres nombres se comptent comme le total (réponse du référent
 * métier du 28/12/2026, #1024 · 03 B).
 */
export const MENTION_POUR_ET_PRESENTS = 'Copropriétaires pour et présents\u00A0: en membres du syndicat, comme le total.'

/**
 * Ligne orange sous les champs de l'art. 26 quand le total saisi (pris en compte) est plus petit que les fiches
 * enregistrées ; le résultat ne change pas (réponse du référent métier du 09/12/2026, #987 · c3 B ; « fiches
 * enregistrées » au lieu de « copropriétaires enregistrés » : réponses du 14/12/2026, #987 · d2 A).
 */
export const texteTotalSousLesFiches = (total: number, fiches: number): string =>
  `Total saisi\u00A0: ${total}, moins que les ${fiches} fiches enregistrées. À vérifier\u00A0: une faute de frappe, ou une même personne enregistrée pour plusieurs lots.`

/** « 25-1 » et « 26-1 » tenus sur une ligne dans le sous-titre (#987 · d2 A, comme dans la simulation montrée). */
const tenuSurUneLigne = (texte: string) => <span style={{ whiteSpace: 'nowrap' }}>{texte}</span>

/**
 * Pastille du résultat. « À vérifier » (ambre) : art. 26 sans nombre total, quand les deux tiers des voix sont atteints
 * avec au moins un copropriétaire pour, qu'ils aient ou non la majorité des fiches enregistrées (aVerifier ; L. 1965
 * art. 26, al. 1 : majorité des membres du syndicat ; une fiche ne vaut pas un membre, décision du 08/12/2026 ; voir
 * majorites-ag.ts).
 */
function pastilleResultat({ adopte, aVerifier }: ResultatMajorite): { kind: string; texte: string } {
  if (adopte) return { kind: 'sage', texte: 'Adoptée' }
  if (aVerifier) return { kind: 'amber', texte: 'À vérifier' }
  return { kind: 'rust', texte: 'Rejetée' }
}

/**
 * Calculateur de majorité d'assemblée générale (L. 1965 art. 24, 25, 25-1, 26, 26-1). Le résultat n'apparaît
 * qu'une fois des voix « pour » ou « contre » saisies ; le nombre de copropriétaires pour n'est demandé qu'en art. 26.
 *
 * Décision du 30/11/2026 (questions produit, F20) : les passerelles affichées suivent la règle du module des résolutions
 * (majorites-ag.ts, resolutions-ag.ts). Sans les données de la décision suivante, le calculateur ne connaît ni la nature
 * de la décision ni le nombre de membres présents, représentés ou ayant voté par correspondance, et ne reçoit que les
 * copropriétaires enregistrés : sous le tiers (art. 25-1) et une fois le tiers des voix atteint (art. 26-1), le texte
 * énonce la condition au lieu de conclure.
 *
 * Décision du 02/12/2026 (page « Décisions du 30/11 », point #927 · 2, réponse A) : en art. 25, la case « Travaux du f de
 * l'art. 25 » (L. 1965 art. 25-1, al. 2) ; en art. 26, le nombre total de copropriétaires (membres du syndicat, base de
 * la majorité en nombre de l'art. 26) et celui des présents, représentés ou votants par correspondance (base de la moitié
 * de l'art. 26-1). Avec eux, le calculateur conclut (règles dans majorites-ag.ts). Champs vides et case non cochée par
 * défaut : comportement de F20, sauf le résultat de l'art. 26. Le total n'est pas pré-rempli avec le nombre de fiches des
 * copropriétaires enregistrés (`membresTotaux`), plus ou moins nombreuses que les membres du syndicat (une fiche ne vaut
 * pas un membre : décision du 08/12/2026). Nombres incohérents (membresSaisisCoherents) : le total et les présents sont
 * ignorés, et un message le dit.
 *
 * Contrôle juridique de la branche (L. 1965 art. 26, al. 1) : sans total, la majorité des seuls copropriétaires
 * enregistrés ne vaut pas celle des membres du syndicat ; l'art. 26 n'affiche plus « Adoptée » sur eux, mais « À
 * vérifier » et la condition, jusqu'à la saisie du total (règle la plus prudente, soumise au référent métier).
 * Décision du 08/12/2026 (vérification de droit) : une fiche ne vaut pas un membre (une personne à plusieurs lots, une
 * indivision ont plusieurs fiches) ; sans total, « Rejetée » seulement sous les deux tiers des voix ou sans copropriétaire
 * pour, « À vérifier » dès les deux tiers, et le résultat n'affiche plus le nombre de fiches comme un nombre de membres.
 *
 * Suite de #987 (réponse du référent métier du 09/12/2026, c3 B et c5 B ; réponses du 14/12/2026, d1 A, d2 A et d3 A) :
 * le champ du total s'appelle « Membres du syndicat (copropriétaires) », avec une aide dessous (tous les champs de la
 * rangée alignés par le haut : réponse du 18/12/2026, #1024 · c2 A) ; le sous-titre ne dit plus « N copropriétaires », le
 * nombre de fiches n'est donné qu'une fois, par la source ; une ligne orange signale un total saisi plus petit que les
 * fiches enregistrées ; un nombre de copropriétaires pour non entier est refusé, même sans total (message rouge, pas de
 * résultat).
 */
export function CalculateurMajorite({ voixTotales = 10000, membresTotaux = 0, source }: CalculateurMajoriteProps) {
  const [majorite, setMajorite] = useState<TypeMajorite>('art25'),
    [saisie, setSaisie] = useState<SaisieVoteCalculateur>(SAISIE_VIDE),
    [travauxArt25f, setTravauxArt25f] = useState(false),
    nombre = (champ: ChampVoteCalculateur) => Number(String(saisie[champ]).replace(',', '.')) || 0,
    /** Champ facultatif : null s'il est vide, sinon le nombre lu (NaN si illisible, refusé par membresSaisisCoherents). */
    nombreOuVide = (champ: ChampVoteCalculateur) => (saisie[champ].trim() === '' ? null : Number(saisie[champ].replace(',', '.'))),
    membresSaisis = {
      membresPour: nombre('membresPour'),
      membresSyndicat: nombreOuVide('membresSyndicat'),
      membresVotants: nombreOuVide('membresVotants'),
    },
    membresPourRefuse = majorite === 'art26' && !membresPourEntier(membresSaisis.membresPour),
    membresIncoherents = majorite === 'art26' && !membresSaisisCoherents(membresSaisis),
    membresSyndicat = membresIncoherents ? null : membresSaisis.membresSyndicat,
    avertissementTotal =
      majorite === 'art26' && membresSyndicat !== null && membresSyndicat < membresTotaux
        ? texteTotalSousLesFiches(membresSyndicat, membresTotaux)
        : null,
    idAideTotal = useId(),
    idMention = useId(),
    resultat = calculerMajoriteAG(
      {
        voixTotales,
        membresTotaux: membresSyndicat ?? membresTotaux,
        membresEnregistres: membresSyndicat === null,
        pour: nombre('pour'),
        contre: nombre('contre'),
        abstention: nombre('abstention'),
        membresPour: nombre('membresPour'),
      },
      majorite,
      {
        travauxArt25f,
        membresVotants: membresIncoherents ? null : membresSaisis.membresVotants,
      },
    ),
    pastille = pastilleResultat(resultat),
    voteSaisi = saisie.pour !== '' || saisie.contre !== '',
    champVoix = (champ: ChampVoteCalculateur, libelle: string, aide?: { id: string; texte?: string }) => (
      <label
        style={{
          display: 'grid',
          gap: 4,
          fontSize: 12,
        }}
      >
        {libelle}
        <input
          type="number"
          min="0"
          value={saisie[champ]}
          onChange={(evenement) =>
            setSaisie((precedente) => ({
              ...precedente,
              [champ]: evenement.target.value,
            }))
          }
          aria-label={libelle}
          aria-describedby={aide?.id}
          className="vfx-champ-comme-liste"
          style={{
            maxWidth: 140,
          }}
        />
        {aide?.texte && (
          <span
            id={aide.id}
            style={{
              display: 'block',
              maxWidth: 360,
              fontSize: 12,
              lineHeight: 1.4,
              color: 'var(--navy-500)',
            }}
          >
            {aide.texte}
          </span>
        )}
      </label>
    )
  const detailSource = source ? ` · ${source}` : ''
  return (
    <Panel
      title="Calculateur de majorité"
      sub={
        <>
          {`${formatNombre(voixTotales)} voix${detailSource} · L. 1965 art. 24, 25, `}
          {tenuSurUneLigne('25-1')}
          {', 26, '}
          {tenuSurUneLigne('26-1')}
        </>
      }
      icon="scale"
    >
      {/* Tous les champs de la rangée alignés par le haut : l'aide du total ne fait descendre aucun champ placé sur la même
          rangée (#987 · d1 A ; réponse du référent métier du 18/12/2026, #1024 · c2 A). */}
      <div
        style={{
          display: 'flex',
          gap: 14,
          flexWrap: 'wrap',
          alignItems: 'start',
        }}
      >
        <label
          style={{
            display: 'grid',
            gap: 4,
            fontSize: 12,
          }}
        >
          Majorité
          <select
            value={majorite}
            onChange={(evenement) => setMajorite(evenement.target.value as TypeMajorite)}
            aria-label="Majorité"
          >
            {Object.entries(MAJORITES_AG).map(([cle, definition]) => (
              <option value={cle} key={cle}>
                {definition.libelle}
                {' · '}
                {definition.base}
              </option>
            ))}
          </select>
        </label>
        {champVoix('pour', 'Voix pour')}
        {champVoix('contre', 'Voix contre')}
        {champVoix('abstention', 'Abstentions')}
        {majorite === 'art26' && champVoix('membresPour', 'Copropriétaires pour (nombre)', { id: idMention })}
        {majorite === 'art26' && champVoix('membresSyndicat', 'Membres du syndicat (copropriétaires)', { id: idAideTotal, texte: AIDE_MEMBRES_SYNDICAT })}
        {majorite === 'art26' && champVoix('membresVotants', 'Présents, représentés ou votants par correspondance (nombre)', { id: idMention })}
      </div>
      {majorite === 'art26' && (
        <p
          id={idMention}
          style={{
            fontSize: 12,
            color: 'var(--navy-500)',
            margin: '8px 0 0',
          }}
        >
          {MENTION_POUR_ET_PRESENTS}
        </p>
      )}
      {majorite === 'art25' && (
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            marginTop: 10,
            cursor: 'pointer',
          }}
        >
          <input type="checkbox" checked={travauxArt25f} onChange={(evenement) => setTravauxArt25f(evenement.target.checked)} />
          {"Travaux du f de l'art. 25"}
        </label>
      )}
      {/* Un nombre de copropriétaires pour non entier rend aussi les nombres incohérents : son message prend la place. */}
      {membresIncoherents && (
        <p
          style={{
            fontSize: 12,
            color: 'var(--rust-700)',
            margin: '8px 0 0',
          }}
        >
          {membresPourRefuse ? TEXTE_MEMBRES_POUR_NON_ENTIER : TEXTE_MEMBRES_INCOHERENTS}
        </p>
      )}
      {avertissementTotal && (
        <p
          style={{
            fontSize: 12,
            color: 'var(--amber-700)',
            margin: '8px 0 0',
          }}
        >
          {avertissementTotal}
        </p>
      )}
      <p
        style={{
          fontSize: 12,
          color: 'var(--navy-500)',
          margin: '8px 0 0',
        }}
      >
        {MAJORITES_AG[majorite].exemples}.
      </p>
      {voteSaisi && !membresPourRefuse && (
        <div
          style={{
            marginTop: 12,
            padding: '12px 14px',
            border: '1px solid var(--line)',
            borderRadius: 10,
            background: 'var(--paper)',
          }}
        >
          <Pill kind={pastille.kind} noDot>
            {pastille.texte}
          </Pill>
          <span
            style={{
              marginLeft: 10,
              fontSize: 13,
            }}
          >
            {resultat.detail}
          </span>
          {resultat.passerelle && (
            <div
              style={{
                fontSize: 12,
                marginTop: 6,
                color: resultat.passerelle.possible ? 'var(--navy-700)' : 'var(--navy-300)',
              }}
            >
              <b>{resultat.passerelle.article === 'art25-1' ? 'Art. 25-1' : 'Art. 26-1'}</b>
              {' · '}
              {resultat.passerelle.detail}
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}
