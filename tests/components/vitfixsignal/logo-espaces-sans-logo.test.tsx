// tests/components/vitfixsignal/logo-espaces-sans-logo.test.tsx
//
// Logo d'un cabinet client (demande du 13/11/2026), non-régression : SANS logo (cabinet qui n'en a pas, ou
// migration 20261114 non appliquée), l'espace du cabinet (connexion, suivi, invitation, confirmation d'adresse) et la
// page publique ouverte par le QR code rendent la MÊME structure qu'avant le logo (hors apparence du 02/12/2026, voir plus bas). Les instantanés ci-dessous ont
// été écrits sur le code d'avant le logo (commit 055e7f24) ; régénérés ensuite pour l'apparence.
// Seule exception, voulue et sans lien avec le logo : les corrections d'affichage du 20/11/2026 (point h-02 validé)
// changent des classes de la coquille de l'espace, avec ou sans logo — sous-titre de la barre latérale
// (truncate → line-clamp-2 break-words), rangée de l'en-tête (flex-wrap), bloc de ses textes (grow), première et
// dernière lignes de ces textes (w-0 min-w-full) et bloc de ses boutons (max-w-full). Instantanés de l'espace du
// gestionnaire mis à jour sur ces classes seulement ; son en-tête s'affiche comme avant (mesuré dans Chrome).
// Décision du 02/12/2026 (nouvelle apparence de Vitfix Signal) : les instantanés ci-dessous ont été régénérés une fois, sur le
// nouveau balisage (bande noire et logo en texte, couleurs du site). La structure, les textes et les attributs sont inchangés.
// Supabase, sonner et fetch sont simulés : aucune requête réelle ; données fictives (exemple.test).

import React from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contexteConnexionCabinetQr } from '@/lib/vitfixsignal/connexion-espace'
import { TEXTES_SIGNALEMENT_QR } from '@/lib/vitfixsignal/textes'

const simul = vi.hoisted(() => ({ getUser: vi.fn(), signOut: vi.fn(), toastErreur: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: simul.getUser,
      signInWithPassword: vi.fn(),
      signOut: simul.signOut,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  },
}))
vi.mock('sonner', () => ({ toast: { error: simul.toastErreur, success: vi.fn() } }))

const { default: ConnexionEspaceQr } = await import('@/components/vitfixsignal/espace/ConnexionEspaceQr')
const { default: InvitationAccesQr } = await import('@/components/vitfixsignal/InvitationAccesQr')
const { default: ConfirmationAdresseQr } = await import('@/components/vitfixsignal/ConfirmationAdresseQr')
const { default: AppSignalementQr } = await import('@/components/vitfixsignal/AppSignalementQr')
const { default: EspaceVitfixSignal } = await import('@/components/vitfixsignal/espace/EspaceVitfixSignal')

const CABINET = { identifiant: 'cabinet-exemple', nom: 'Cabinet Exemple' }
const JETON_LIEN = `${'a'.repeat(48)}.${'b'.repeat(64)}`
const JETON_QR = '0123456789abcdef0123456789abcdef'
const MOI = { profil: 'gestionnaire', nom: 'Marie Exemple', cabinet: { ...CABINET, domaines: ['exemple.test'] } }
const LECTURE_LIEN = { nomCourt: 'Marie E.', cabinet: 'Cabinet Exemple', email: 'ma***@exemple.test' }

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  simul.getUser.mockResolvedValue({ data: { user: null }, error: null })
  simul.signOut.mockResolvedValue({ error: null })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/lecture')) return json(LECTURE_LIEN)
    if (url === '/api/vitfixsignal/moi') return json(MOI)
    if (url === '/api/vitfixsignal/tableau') return json({ tableau: { coproprietes: [], signalements: [] } })
    return json({ error: 'introuvable' }, 404)
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sans logo : structure identique à celle d’avant le logo (apparence du 02/12/2026)', () => {
  it('connexion professionnelle du cabinet : en-tête de la carte (icône, nom du cabinet, titre)', async () => {
    window.history.replaceState(null, '', '/cabinet-exemple/connexion/')
    const { container } = render(<ConnexionEspaceQr contexte={contexteConnexionCabinetQr(CABINET)} />)
    await screen.findByRole('heading', { level: 1, name: 'Connexion professionnelle' })
    const carte = container.querySelector('.rounded-2xl') as HTMLElement
    expect([...carte.children].slice(0, 3)).toMatchInlineSnapshot(`
      [
        <div
          class="-mx-6 -mt-6 mb-6 bg-[#0D0D0D] px-6 py-[18px] md:-mx-8 md:-mt-8 md:mb-8 md:px-8 md:py-[22px]"
        >
          <p
            class="font-[family-name:var(--font-montserrat)] text-2xl font-black leading-[1.15]! tracking-[-0.03em] text-white md:text-[27px]"
          >
            Cabinet Exemple
          </p>
        </div>,
        <h1
          class="font-[family-name:var(--font-montserrat)] text-2xl font-black leading-[1.15]! tracking-[-0.03em] text-[#0D0D0D] md:text-3xl"
        >
          Connexion professionnelle
        </h1>,
        <p
          class="mt-2 text-base text-[#555555]"
        >
          Espace réservé aux professionnels. Connectez-vous avec votre adresse e-mail et votre mot de passe.
        </p>,
      ]
    `)
  })

  it('ouverture de l’accès (invitation) : carte complète, lien lu', async () => {
    window.history.replaceState(null, '', `/cabinet-exemple/invitation/#${JETON_LIEN}`)
    const { container } = render(<InvitationAccesQr identifiant="cabinet-exemple" />)
    await screen.findByText(/Marie E\./)
    expect(container.firstChild).toMatchInlineSnapshot(`
      <div
        class="flex min-h-[70vh] items-center justify-center bg-white px-4 py-10"
        data-apparence="vitfixsignal"
        lang="fr"
      >
        <div
          class="w-full max-w-lg overflow-hidden rounded-2xl border-[0.75px] border-[#EFEFEF] bg-white p-6 shadow-[0_4px_30px_rgba(0,0,0,0.10)] md:p-8"
        >
          <div
            class="-mx-6 -mt-6 mb-6 bg-[#0D0D0D] px-6 py-[18px] md:-mx-8 md:-mt-8 md:mb-8 md:px-8 md:py-[22px]"
          >
            <span
              aria-label="Vitfix Signal"
              class="inline-flex items-baseline gap-[0.3em] whitespace-nowrap leading-none font-[family-name:var(--font-montserrat)] text-2xl md:text-[27px]"
              role="img"
            >
              <span
                aria-hidden="true"
                class="font-black leading-[1]! tracking-[-0.03em] text-white"
              >
                <b
                  class="font-black leading-[1]! text-[#FFD600]"
                >
                  VIT
                </b>
                FIX
              </span>
              <span
                aria-hidden="true"
                class="font-extrabold leading-[1]! tracking-[-0.02em] text-white"
              >
                Signal
              </span>
            </span>
          </div>
          <h1
            class="font-[family-name:var(--font-montserrat)] text-2xl font-black leading-[1.15]! tracking-[-0.03em] text-[#0D0D0D]"
          >
            Ouverture de votre accès
          </h1>
          <div
            class="mt-5 space-y-4"
          >
            <p
              class="text-base font-semibold text-[#0D0D0D]"
            >
              Marie E., gestionnaire chez Cabinet Exemple — adresse ma***@exemple.test
            </p>
            <p
              class="text-base text-[#333333]"
            >
              Choisissez votre mot de passe : il ouvre votre compte professionnel Vitfix et l’espace Vitfix Signal de votre cabinet, où vous suivez les signalements de vos copropriétés.
            </p>
            <form
              class="space-y-5"
              novalidate=""
            >
              <div>
                <label
                  class="font-[family-name:var(--font-montserrat)] mb-[7px] block font-bold uppercase leading-snug tracking-[0.08em] text-[#555555] text-[13px]"
                  for="qr-invitation-mot-de-passe"
                >
                  Mot de passe
                </label>
                <div
                  class="relative"
                >
                  <input
                    aria-describedby="qr-invitation-mot-de-passe-aide"
                    autocomplete="new-password"
                    class="block min-h-[48px] w-full rounded-lg border-[1.5px] border-[#858585] bg-[#FAFAFA] px-4 py-[11px] text-base leading-snug text-[#0D0D0D] placeholder:text-[#6B6B6B]! focus:border-[#0D0D0D] focus:bg-white focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-[#0D0D0D]! focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! focus:ring-2 focus:ring-[#FFD600] pr-14"
                    id="qr-invitation-mot-de-passe"
                    name="password"
                    required=""
                    type="password"
                    value=""
                  />
                  <button
                    aria-label="Afficher les mots de passe"
                    class="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#555555] hover:text-[#0D0D0D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0D0D0D]!"
                    type="button"
                  >
                    <svg
                      aria-hidden="true"
                      class="lucide lucide-eye"
                      fill="none"
                      height="20"
                      stroke="currentColor"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      viewBox="0 0 24 24"
                      width="20"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r="3"
                      />
                    </svg>
                  </button>
                </div>
                <p
                  class="mt-1.5 text-sm text-[#555555]"
                  id="qr-invitation-mot-de-passe-aide"
                >
                  8 caractères au moins, dont une majuscule, une minuscule et un chiffre.
                </p>
              </div>
              <div>
                <label
                  class="font-[family-name:var(--font-montserrat)] mb-[7px] block font-bold uppercase leading-snug tracking-[0.08em] text-[#555555] text-[13px]"
                  for="qr-invitation-confirmation"
                >
                  Confirmez le mot de passe
                </label>
                <input
                  autocomplete="new-password"
                  class="block min-h-[48px] w-full rounded-lg border-[1.5px] border-[#858585] bg-[#FAFAFA] px-4 py-[11px] text-base leading-snug text-[#0D0D0D] placeholder:text-[#6B6B6B]! focus:border-[#0D0D0D] focus:bg-white focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-[#0D0D0D]! focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! focus:ring-2 focus:ring-[#FFD600]"
                  id="qr-invitation-confirmation"
                  name="password-confirmation"
                  required=""
                  type="password"
                  value=""
                />
              </div>
              <div>
                <label
                  class="flex min-h-[44px] items-center gap-3 text-base text-[#0D0D0D]"
                >
                  <input
                    class="h-5 w-5 shrink-0 accent-[#0D0D0D]"
                    id="qr-invitation-politique"
                    type="checkbox"
                  />
                  <span>
                    J’ai pris connaissance de la
                     
                    <a
                      class="underline underline-offset-4 hover:text-[#0D0D0D]"
                      href="/fr/confidentialite/"
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      politique de confidentialité
                    </a>
                  </span>
                </label>
              </div>
              <div
                class="flex flex-col gap-3 sm:flex-row"
              >
                <button
                  class="inline-flex items-center justify-center gap-2 rounded-lg font-[family-name:var(--font-montserrat)] font-bold leading-tight transition-colors min-h-[44px] px-[18px] text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! disabled:cursor-not-allowed disabled:border-[#EFEFEF] disabled:bg-[#EFEFEF] disabled:text-[#6B6B6B] disabled:opacity-100!  border-[1.5px] border-[#FFD600] bg-[#FFD600] text-[#0D0D0D] hover:bg-[#FFDE33] flex-1"
                  type="submit"
                >
                  <svg
                    aria-hidden="true"
                    class="shrink-0 "
                    fill="none"
                    focusable="false"
                    height="18"
                    stroke="currentColor"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="1.8"
                    viewBox="0 0 24 24"
                    width="18"
                  >
                    <path
                      d="m5 12.5 4.5 4.5L19 7"
                    />
                  </svg>
                  <span>
                    Ouvrir mon accès
                  </span>
                </button>
                <button
                  class="inline-flex items-center justify-center gap-2 rounded-lg font-[family-name:var(--font-montserrat)] font-bold leading-tight transition-colors min-h-[44px] px-[18px] text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! disabled:cursor-not-allowed disabled:border-[#EFEFEF] disabled:bg-[#EFEFEF] disabled:text-[#6B6B6B] disabled:opacity-100!  border-[1.5px] border-[#FFD600] bg-white text-[#0D0D0D] hover:bg-[#FFF5C4] flex-1"
                  type="button"
                >
                  <span>
                    Ce n’est pas moi
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `)
  })

  it('confirmation d’adresse : carte complète, lien lu', async () => {
    window.history.replaceState(null, '', `/cabinet-exemple/confirmation-adresse/#${JETON_LIEN}`)
    const { container } = render(<ConfirmationAdresseQr identifiant="cabinet-exemple" />)
    await screen.findByText(/Marie E\./)
    expect(container.firstChild).toMatchInlineSnapshot(`
      <div
        class="flex min-h-[70vh] items-center justify-center bg-white px-4 py-10"
        data-apparence="vitfixsignal"
        lang="fr"
      >
        <div
          class="w-full max-w-lg overflow-hidden rounded-2xl border-[0.75px] border-[#EFEFEF] bg-white p-6 shadow-[0_4px_30px_rgba(0,0,0,0.10)] md:p-8"
        >
          <div
            class="-mx-6 -mt-6 mb-6 bg-[#0D0D0D] px-6 py-[18px] md:-mx-8 md:-mt-8 md:mb-8 md:px-8 md:py-[22px]"
          >
            <span
              aria-label="Vitfix Signal"
              class="inline-flex items-baseline gap-[0.3em] whitespace-nowrap leading-none font-[family-name:var(--font-montserrat)] text-2xl md:text-[27px]"
              role="img"
            >
              <span
                aria-hidden="true"
                class="font-black leading-[1]! tracking-[-0.03em] text-white"
              >
                <b
                  class="font-black leading-[1]! text-[#FFD600]"
                >
                  VIT
                </b>
                FIX
              </span>
              <span
                aria-hidden="true"
                class="font-extrabold leading-[1]! tracking-[-0.02em] text-white"
              >
                Signal
              </span>
            </span>
          </div>
          <h1
            class="font-[family-name:var(--font-montserrat)] text-2xl font-black leading-[1.15]! tracking-[-0.03em] text-[#0D0D0D]"
          >
            Confirmation de votre adresse
          </h1>
          <div
            class="mt-5 space-y-4"
          >
            <p
              class="text-base font-semibold text-[#0D0D0D]"
            >
              Marie E., gestionnaire chez Cabinet Exemple — adresse ma***@exemple.test
            </p>
            <p
              class="text-base text-[#333333]"
            >
              Si c’est bien vous, confirmez votre adresse : vous recevrez les signalements de vos copropriétés (ils contiennent les coordonnées des résidents qui les déposent).
            </p>
            <div
              class="flex flex-col gap-3 sm:flex-row"
            >
              <button
                class="inline-flex items-center justify-center gap-2 rounded-lg font-[family-name:var(--font-montserrat)] font-bold leading-tight transition-colors min-h-[44px] px-[18px] text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! disabled:cursor-not-allowed disabled:border-[#EFEFEF] disabled:bg-[#EFEFEF] disabled:text-[#6B6B6B] disabled:opacity-100!  border-[1.5px] border-[#FFD600] bg-[#FFD600] text-[#0D0D0D] hover:bg-[#FFDE33] flex-1"
                type="button"
              >
                <svg
                  aria-hidden="true"
                  class="shrink-0 "
                  fill="none"
                  focusable="false"
                  height="18"
                  stroke="currentColor"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1.8"
                  viewBox="0 0 24 24"
                  width="18"
                >
                  <path
                    d="m5 12.5 4.5 4.5L19 7"
                  />
                </svg>
                <span>
                  C’est moi : confirmer l’adresse
                </span>
              </button>
              <button
                class="inline-flex items-center justify-center gap-2 rounded-lg font-[family-name:var(--font-montserrat)] font-bold leading-tight transition-colors min-h-[44px] px-[18px] text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! disabled:cursor-not-allowed disabled:border-[#EFEFEF] disabled:bg-[#EFEFEF] disabled:text-[#6B6B6B] disabled:opacity-100!  border-[1.5px] border-[#FFD600] bg-white text-[#0D0D0D] hover:bg-[#FFF5C4] flex-1"
                type="button"
              >
                <span>
                  Ce n’est pas moi
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `)
  })

  it('page publique du QR code : enfants de la page et en-tête bleu nuit', () => {
    const { container } = render(
      <AppSignalementQr jeton={JETON_QR} copropriete={{ nom: 'Résidence Exemple', adresse: '1 rue Exemple, 13001 Marseille' }} langue="fr" />,
    )
    const page = container.firstChild as HTMLElement
    expect([...page.children].map((e) => e.tagName)).toEqual(['HEADER', 'MAIN', 'FOOTER'])
    expect(page.querySelector('header')).toMatchInlineSnapshot(`
      <header
        class="bg-[#0D0D0D] px-4 py-5 text-white md:py-7"
      >
        <div
          class="mx-auto w-full max-w-2xl"
        >
          <p>
            <span
              aria-label="Vitfix Signal"
              class="inline-flex items-baseline gap-[0.3em] whitespace-nowrap leading-none font-[family-name:var(--font-montserrat)] text-[22px] md:text-[27px]"
              role="img"
            >
              <span
                aria-hidden="true"
                class="font-black leading-[1]! tracking-[-0.03em] text-white"
              >
                <b
                  class="font-black leading-[1]! text-[#FFD600]"
                >
                  VIT
                </b>
                FIX
              </span>
              <span
                aria-hidden="true"
                class="font-extrabold leading-[1]! tracking-[-0.02em] text-white"
              >
                Signal
              </span>
            </span>
          </p>
          <h1
            class="mt-3 font-[family-name:var(--font-montserrat)] text-2xl font-black leading-[1.15] tracking-[-0.03em] text-white md:text-[32px]"
          >
            Résidence Exemple
          </h1>
          <p
            class="mt-1.5 text-base text-[#ECECE8]"
          >
            1 rue Exemple, 13001 Marseille
          </p>
        </div>
      </header>
    `)
    expect(screen.getAllByRole('heading', { level: 2, name: TEXTES_SIGNALEMENT_QR.fr.titre }).length).toBeGreaterThan(0)
  })

  it('suivi du gestionnaire : en-tête de la barre latérale et en-tête de la page', async () => {
    simul.getUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'marie.exemple@exemple.test', app_metadata: { role: 'gestionnaire_signalement', vitfixsignal_cabinet: 'cabinet-exemple' }, user_metadata: {} } },
      error: null,
    })
    window.history.replaceState(null, '', '/cabinet-exemple/suivi/')
    const { container } = render(<EspaceVitfixSignal cabinet={CABINET} />)
    await screen.findByText('Vitfix Signal · Cabinet Exemple', {}, { timeout: 5000 })
    expect(container.querySelector('aside > div')).toMatchInlineSnapshot(`
      <div
        class="min-w-0 px-6 pb-5 pt-[26px]"
      >
        <span
          aria-label="Vitfix Signal"
          class="inline-flex items-baseline gap-[0.3em] whitespace-nowrap leading-none font-[family-name:var(--font-montserrat)] text-[25px]"
          role="img"
        >
          <span
            aria-hidden="true"
            class="font-black leading-[1]! tracking-[-0.03em] text-white"
          >
            <b
              class="font-black leading-[1]! text-[#FFD600]"
            >
              VIT
            </b>
            FIX
          </span>
          <span
            aria-hidden="true"
            class="font-extrabold leading-[1]! tracking-[-0.02em] text-white"
          >
            Signal
          </span>
        </span>
        <p
          class="mt-2.5 line-clamp-2 break-words font-[family-name:var(--font-montserrat)] text-[11.5px] font-bold uppercase leading-snug tracking-[0.08em] text-[#A9A9A2]"
        >
          Cabinet Exemple
        </p>
      </div>
    `)
    expect(container.querySelector('header')).toMatchInlineSnapshot(`
      <header
        class="sticky top-0 z-30 border-b border-[#EFEFEF] bg-white px-4 py-3 md:px-9"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-3"
        >
          <div
            class="min-w-0 grow"
          >
            <p
              class="w-0 min-w-full"
            >
              <span
                class="inline-flex min-h-[26px] max-w-full items-center rounded-full bg-[#FFD600] px-[13px] py-[3px] font-[family-name:var(--font-montserrat)] text-[12.5px] font-bold leading-snug text-[#0D0D0D]"
              >
                <span
                  class="truncate"
                >
                  Vitfix Signal · Cabinet Exemple
                </span>
              </span>
            </p>
            <h1
              class="mt-[7px] truncate font-[family-name:var(--font-montserrat)] font-black leading-[1.15] tracking-[-0.03em] text-[22px] text-[#0D0D0D] outline-none md:text-[28px]"
              tabindex="-1"
            >
              Tableau de bord
            </h1>
            <p
              class="w-0 min-w-full truncate text-sm text-[#555555]"
            >
              Vue d’ensemble des signalements de vos copropriétés
            </p>
          </div>
          <div
            class="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2"
          >
            <button
              class="inline-flex items-center justify-center gap-2 rounded-lg font-[family-name:var(--font-montserrat)] font-bold leading-tight transition-colors min-h-[44px] px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! disabled:cursor-not-allowed disabled:border-[#EFEFEF] disabled:bg-[#EFEFEF] disabled:text-[#6B6B6B] disabled:opacity-100!  border-[1.5px] border-[#FFD600] bg-white text-[#0D0D0D] hover:bg-[#FFF5C4] rounded-[30px]!"
              type="button"
            >
              <svg
                aria-hidden="true"
                class="shrink-0 "
                fill="none"
                focusable="false"
                height="18"
                stroke="currentColor"
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="1.8"
                viewBox="0 0 24 24"
                width="18"
              >
                <path
                  d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5"
                />
                <path
                  d="M15 8l4 4-4 4"
                />
                <path
                  d="M19 12H9"
                />
              </svg>
              <span>
                Se déconnecter
              </span>
            </button>
          </div>
        </div>
      </header>
    `)
  })
})
