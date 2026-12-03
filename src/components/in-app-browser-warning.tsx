"use client"

import { useEffect, useState } from "react"
import { Check, Copy, ExternalLink, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { detectInAppBrowser, toAndroidChromeIntent, type InAppBrowserInfo } from "@/lib/in-app-browser"

/**
 * Avertit quand la page est ouverte dans le navigateur intégré d'une app
 * (Messenger, Instagram…), où la connexion Google échoue. Ne bloque rien :
 * Discord / GitHub peuvent encore y fonctionner.
 */
export function InAppBrowserWarning() {
  // Détection après montage : le UA n'existe pas au rendu serveur.
  const [info, setInfo] = useState<InAppBrowserInfo | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setInfo(detectInAppBrowser(navigator.userAgent))
  }, [])

  if (!info) return null

  const url = window.location.href

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Presse-papier refusé par la WebView : on laisse l'utilisateur copier à la main.
      window.prompt("Copiez ce lien puis collez-le dans Chrome ou Safari :", url)
    }
  }

  return (
    <Alert>
      <TriangleAlert />
      <AlertTitle>Ouvrez cette page dans votre navigateur</AlertTitle>
      <AlertDescription>
        <p>
          {info.app ? `Vous êtes dans le navigateur intégré de ${info.app}` : "Vous êtes dans un navigateur intégré à une application"}
          , où la connexion avec Google ne fonctionne pas. Ouvrez ce lien dans Chrome ou Safari
          {info.isAndroid ? "" : " (menu ⋯ puis « Ouvrir dans le navigateur »)"}.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {info.isAndroid && (
            <Button asChild size="sm">
              <a href={toAndroidChromeIntent(url)}>
                <ExternalLink />
                Ouvrir dans Chrome
              </a>
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={copyLink}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Lien copié" : "Copier le lien"}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
