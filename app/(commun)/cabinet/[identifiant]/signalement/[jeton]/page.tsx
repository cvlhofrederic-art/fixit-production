import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import AppSignalementQr from '@/components/vitfixsignal/AppSignalementQr'
import { lireCoproprieteEtCabinetParJetonQr } from '@/lib/vitfixsignal/serveur'
import { informationFormulaireQr } from '@/lib/vitfixsignal/serveur-information'
import { lireLogoPageCabinetQr } from '@/lib/vitfixsignal/serveur-logo'
import { lireConstatDdePageQr } from '@/lib/vitfixsignal/constat-dde/serveur'
import {
  FORMAT_IDENTIFIANT_CABINET_QR, LONGUEUR_MAX_IDENTIFIANT_CABINET_QR, LONGUEUR_MIN_IDENTIFIANT_CABINET_QR,
} from '@/lib/vitfixsignal/chemin-cabinet'
import { estJetonQr } from '@/lib/vitfixsignal/types'
import { batimentsProposesQr } from '@/lib/vitfixsignal/batiments'

// ── Vitfix Signal : page ouverte par le QR code, sous le chemin du cabinet client ────────────────────────────
//
// vitfix.io/<identifiant>/signalement/<jeton>/ (choix du 10/11/2026), servie par réécriture (next.config.ts)
// après le middleware, qui la laisse passer sans langue ni session. Le jeton suffit, mais il doit appartenir au cabinet
// du chemin : identifiant ou jeton mal formé → 404 sans lecture ; copropriété inconnue, désactivée, sans cabinet ou
// d'un AUTRE cabinet → le même 404, sans indice. La page est dans la langue du cabinet (colonne langue, FR par défaut) ;
// la coquille du site reste en français (x-locale posé par le middleware).
// PR 3, lot 7 (cahier § 6, HF3) : information à la collecte sous le bouton d'envoi (politique du cabinet, partie
// « diffusion » si la copropriété peut diffuser), lue après les contrôles du chemin, jamais pour une page refusée ;
// aucune information (cabinet sans politique, migration 20261113 absente, erreur) : formulaire inchangé.
// Logo du cabinet (demande du 13/11/2026) : lu par l'id du cabinet de la copropriété, en même temps que
// l'information et comme elle APRÈS les contrôles du chemin ; aucun logo (cabinet sans logo, migration 20261114 absente,
// erreur) : page inchangée.
// Bâtiments saisis par le cabinet (demande du 17/11/2026) : lus avec la copropriété, nettoyés (batimentsProposesQr)
// et passés au formulaire, seuls (minimisation : de la copropriété, la page cliente ne reçoit que nom, adresse et ces
// noms) ; aucun bâtiment (liste vide, migration 20261111 absente) : texte libre, formulaire inchangé.
// Constat amiable dégât des eaux (décision du 07/12/2026) : le réglage du cabinet est lu avec l'information et le logo,
// APRÈS les contrôles du chemin ; la page cliente ne reçoit que le nom et l'adresse du cabinet et l'accord pour son
// logo, et seulement si le cabinet a activé la proposition (page en français). Réglage inactif, migration 20261207d
// absente ou erreur : page inchangée. Rien n'est enregistré sur l'usage de l'outil.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Vitfix Signal — Signaler un problème',
}

const identifiantValide = (identifiant: string): boolean =>
  identifiant.length >= LONGUEUR_MIN_IDENTIFIANT_CABINET_QR
  && identifiant.length <= LONGUEUR_MAX_IDENTIFIANT_CABINET_QR
  && FORMAT_IDENTIFIANT_CABINET_QR.test(identifiant)

export default async function PageSignalementCabinetQr({ params }: { params: Promise<{ identifiant: string; jeton: string }> }) {
  const { identifiant, jeton } = await params
  if (!identifiantValide(identifiant) || !estJetonQr(jeton)) notFound()
  const lecture = await lireCoproprieteEtCabinetParJetonQr(jeton)
  if (!lecture.ok || !lecture.copropriete || !lecture.cabinet || lecture.cabinet.identifiant !== identifiant) notFound()
  const langue = lecture.cabinet.langue === 'pt' ? 'pt' : 'fr'
  const [information, logo, constatDde] = await Promise.all([
    informationFormulaireQr(lecture.copropriete.id, lecture.cabinet.id),
    lireLogoPageCabinetQr({ id: lecture.cabinet.id }),
    lireConstatDdePageQr({ id: lecture.cabinet.id, nom: lecture.cabinet.nom }, langue),
  ])
  return (
    <div lang={langue}>
      <AppSignalementQr
        jeton={jeton}
        copropriete={{
          nom: lecture.copropriete.nom ?? '', adresse: lecture.copropriete.adresse ?? '', batiments: batimentsProposesQr(lecture.copropriete.batiments),
        }}
        langue={langue}
        information={information}
        {...(logo ? { logo } : {})}
        {...(constatDde ? { constatDde } : {})}
      />
    </div>
  )
}
