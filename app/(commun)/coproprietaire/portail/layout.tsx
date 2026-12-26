import type { Metadata } from 'next'
import { getServerTranslation } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getServerTranslation()
  return {
    ...(locale === 'pt' ? {
      title: 'Reportar um problema ao seu administrador — VITFIX',
      description: 'Condóminos e inquilinos: reportem um problema do edifício ao administrador do condomínio, sem criar conta.',
    } : {
      title: 'Signaler un problème à votre syndic — VITFIX',
      description: 'Copropriétaires et locataires : signalez un problème dans votre immeuble à votre syndic, sans créer de compte.',
    }),
    robots: { index: false, follow: false },
    alternates: { canonical: 'https://vitfix.io/coproprietaire/portail/' },
  }
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
