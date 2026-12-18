// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { effacerJetonsServeurSentryQr } from './lib/vitfixsignal/sentry-desinscription'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Performance Monitoring — 10% of transactions in production
  tracesSampleRate: 0.1,

  // Setting this option to true will print useful information to the console while you're setting up Sentry.
  debug: false,

  // Vitfix Signal : le middleware voit l'adresse un clic de désinscription (List-Unsubscribe) et celles des liens du
  // constat (routes et page de l'invité) ; leurs jetons sont effacés de tout l'événement, erreur ou transaction
  // (lib/vitfixsignal/sentry-desinscription.ts).
  beforeSend(event) {
    return effacerJetonsServeurSentryQr(event);
  },
  beforeSendTransaction(event) {
    return effacerJetonsServeurSentryQr(event);
  },
});
