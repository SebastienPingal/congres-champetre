import type { Metadata } from "next";
import localFont from "next/font/local";
import { AuthProvider } from "@/components/providers/auth-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { BugReportBubble } from "@/features/bug-report/bug-report-bubble";
import { prisma } from "@/lib/prisma";
import { isThemeId, type ThemeId } from "@/lib/themes";
import "./globals.css";

// Polices auto-hébergées (fichiers variables, sous-ensemble latin, dans ./fonts) :
// next/font/google les téléchargeait à chaque build, et un raté de Google Fonts
// suffisait à faire échouer le déploiement.
const manrope = localFont({
  variable: "--font-manrope",
  src: [{ path: "./fonts/manrope-normal.woff2", weight: "200 800", style: "normal" }],
});

const jetbrains = localFont({
  variable: "--font-jetbrains",
  src: [{ path: "./fonts/jetbrains-mono-normal.woff2", weight: "100 800", style: "normal" }],
});

const cormorant = localFont({
  variable: "--font-cormorant",
  src: [
    { path: "./fonts/cormorant-garamond-normal.woff2", weight: "300 700", style: "normal" },
    { path: "./fonts/cormorant-garamond-italic.woff2", weight: "300 700", style: "italic" },
  ],
  adjustFontFallback: "Times New Roman",
});

const newsreader = localFont({
  variable: "--font-newsreader",
  src: [
    { path: "./fonts/newsreader-normal.woff2", weight: "200 800", style: "normal" },
    { path: "./fonts/newsreader-italic.woff2", weight: "200 800", style: "italic" },
  ],
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  title: "Congrès Champêtre",
  description: "Le site officiel du Congrès Champêtre",
};

async function getActiveTheme(): Promise<ThemeId> {
  try {
    const active = await prisma.edition.findFirst({
      where: { isActive: true },
      select: { theme: true },
    });
    if (active && isThemeId(active.theme)) return active.theme;
  } catch {
    // DB unreachable at build / first render — fall back to default
  }
  return "champetre";
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = await getActiveTheme();
  // Pre-hydration mode resolution (`data-mode`, le `data-theme` vient de l'édition) :
  // - localStorage 'theme-mode' = 'light' | 'dark' → applique explicitement
  // - sinon (absent ou 'system') → suit prefers-color-scheme (default).
  // Le listener matchMedia garde la page synchronisée tant qu'aucune
  // préférence explicite n'est posée.
  const themeBoot = `(()=>{try{
    var d=document.documentElement;
    var apply=function(mode){d.setAttribute('data-mode', mode==='dark'?'dark':'light');};
    var m=localStorage.getItem('theme-mode');
    if(m==='dark'||m==='light'){apply(m);return;}
    var mq=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)');
    if(mq){
      apply(mq.matches?'dark':'light');
      var listener=function(e){var cur=localStorage.getItem('theme-mode');if(cur!=='dark'&&cur!=='light')apply(e.matches?'dark':'light');};
      mq.addEventListener?mq.addEventListener('change',listener):mq.addListener(listener);
    }
  }catch(e){}})();`;
  return (
    <html lang="fr" data-theme={theme} data-mode="light" suppressHydrationWarning>
      <body
        className={`${manrope.variable} ${jetbrains.variable} ${cormorant.variable} ${newsreader.variable} antialiased`}
      >
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
        <AuthProvider>
          <QueryProvider>
            {children}
            <BugReportBubble />
          </QueryProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
