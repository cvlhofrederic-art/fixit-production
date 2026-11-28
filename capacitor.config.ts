import type { CapacitorConfig } from '@capacitor/cli';

// Vitfix Pro — appli Android et iPhone des professionnels. Elle affiche le site en direct, au départ
// https://vitfix.io/pro/mobile/ : l'espace mobile pour un artisan, le pointage pour un salarié de terrain d'une
// société BTP, le tableau de bord pour les autres comptes pro ; un compte d'un autre type est renvoyé vers son
// propre espace, et sans session l'appli affiche la page de connexion (middleware.ts, lib/auth/destination-par-role.ts),
// au lieu d'embarquer un export statique (choix de Frédéric du 12/11/2026, « voie rapide ») : connexion, données et
// mises à jour sont celles du site, sans repasser par les stores. Capacitor présente `server.url` comme prévu pour le
// rechargement à chaud : limites (hors ligne, revue Apple) dans MOBILE_GUIDE.md. Invariants gardés par
// tests/mobile/capacitor-config.test.ts.

// Plugins compilés dans l'appli Android (liste fermée, lue par `cap sync android`, que lancent les deux workflows Android
// avant Gradle) : tous ceux du package.json sauf @capgo/background-geolocation, le pointage BTP « téléphone en poche »,
// retiré de la première version publiée sur Google Play (décision de Frédéric du 26/11/2026, « sans pour la v1 ») :
// sans son code natif, ni récepteurs de zones, ni service, ni canal de notification créé au lancement. L'iPhone le garde
// (pas de liste pour iOS). Un plugin ajouté au package.json doit l'être ici aussi, sinon il manque à l'appli Android
// (tests/mobile/capacitor-config.test.ts le vérifie). Retour du mode : remettre le module dans cette liste.
const PLUGINS_ANDROID = [
  '@capacitor/app',
  '@capacitor/browser',
  '@capacitor/haptics',
  '@capacitor/local-notifications',
  '@capacitor/splash-screen',
  '@capacitor/status-bar',
];

const config: CapacitorConfig = {
  appId: 'io.vitfix.pro',
  appName: 'Vitfix Pro',
  // Seulement la page locale « hors connexion » : le contenu vient du site.
  webDir: 'mobile/www',
  server: {
    // L'origine seule, sans chemin ni barre finale : Android en tire la règle d'origine du pont JS (un chemin la
    // rendrait invalide). Le chemin de départ va dans appStartPath ; sans langue, le middleware choisit /fr/ ou /pt/.
    url: 'https://vitfix.io',
    appStartPath: '/pro/mobile/',
    // Page locale affichée quand le site ne répond pas (réseau coupé ; sous Android, aussi toute erreur HTTP d'une
    // page entière, 404 comprise).
    errorPath: 'index.html',
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#FFC107',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FFC107',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#FFC107',
      sound: 'default',
    },
  },
  ios: {
    contentInset: 'always',
    // Exige la liste WKAppBoundDomains d'ios/App/App/Info.plist, qui doit contenir l'hôte de server.url.
    limitsNavigationsToAppBoundDomains: true,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    includePlugins: PLUGINS_ANDROID,
  },
};

export default config;
