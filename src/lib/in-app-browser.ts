// Détection des navigateurs intégrés aux apps (Messenger, Instagram, WhatsApp…).
// Google refuse la connexion OAuth dans ces WebViews (« 403 disallowed_useragent »)
// et l'échec a lieu chez Google : notre serveur n'en voit jamais la trace.
// Pur : utilisable côté client comme serveur.

// Ordre significatif : WeChat (« MicroMessenger ») avant Messenger.
const IN_APP_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: "WeChat", pattern: /MicroMessenger/ },
  { name: "Messenger", pattern: /Messenger|MESSENGER|\bOrca-Android\b/ },
  { name: "Instagram", pattern: /Instagram/ },
  { name: "Facebook", pattern: /FBAN|FBAV|FB_IAB|FB4A|FBIOS/ },
  { name: "WhatsApp", pattern: /WhatsApp/ },
  { name: "Snapchat", pattern: /Snapchat/ },
  { name: "TikTok", pattern: /TikTok|musical_ly|BytedanceWebview/ },
  { name: "LinkedIn", pattern: /LinkedInApp/ },
  { name: "Line", pattern: /\bLine\// },
  { name: "X", pattern: /Twitter/ },
]

export type InAppBrowserInfo = {
  /** Nom de l'app détectée, ou `null` pour une WebView Android générique. */
  app: string | null
  isAndroid: boolean
}

/** Renvoie l'app hôte si `userAgent` est un navigateur intégré, sinon `null`. */
export function detectInAppBrowser(userAgent: string): InAppBrowserInfo | null {
  const isAndroid = /Android/i.test(userAgent)
  const match = IN_APP_PATTERNS.find(({ pattern }) => pattern.test(userAgent))
  if (match) return { app: match.name, isAndroid }
  // WebView Android générique : le UA contient « ; wv) ».
  if (isAndroid && /;\s*wv\)/.test(userAgent)) return { app: null, isAndroid }
  return null
}

/** Lien `intent://` qui ouvre l'URL dans Chrome sur Android. */
export function toAndroidChromeIntent(url: string): string {
  const { host, pathname, search, hash } = new URL(url)
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=https;package=com.android.chrome;end`
}
