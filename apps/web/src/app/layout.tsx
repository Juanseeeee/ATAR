import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { AuthProvider } from "@/components/auth/auth-provider";
import { WorkspaceProvider } from "@/components/auth/workspace-provider";
import { RegionProvider } from "@/components/region/region-provider";
import SiteHeader from "@/components/layout/site-header";
import SiteFooter from "@/components/layout/site-footer";
import CookieNotice from "@/components/legal/cookie-notice";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ATAR | Red Comercial Industrial",
  description:
    "Plataforma B2B industrial para gestionar demanda, cotizaciones, CRM comercial y operacion multiplataforma.",
  manifest: "/manifest.webmanifest",
  applicationName: "ATAR",
  appleWebApp: {
    // iOS no lee el manifest: necesita estos meta para abrir sin barra de
    // Safari y para mostrar el titulo correcto en la pantalla de inicio.
    capable: true,
    title: "ATAR",
    statusBarStyle: "default",
  },
  // El favicon sale de app/favicon.ico y app/icon.png (el logo de ATAR
  // centrado en un cuadrado); acá solo se declara el ícono de iOS.
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0060f0",
  // viewportFit=cover deja que el contenido use toda la pantalla; el padding
  // con safe-area en el body (ver mas abajo) es lo que evita que quede debajo
  // del notch cuando corre instalada en standalone.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${inter.variable} h-full overflow-x-clip antialiased`}>
      <body className="min-h-full flex flex-col overflow-x-clip bg-white text-slate-950 pt-[env(safe-area-inset-top)]">
        <AuthProvider>
          <WorkspaceProvider>
            {/* País elegido: define cómo se nombran las categorías en toda la web. */}
            <RegionProvider>
              <SiteHeader />
              <div className="flex-1">{children}</div>
              <SiteFooter />
              <CookieNotice />
            </RegionProvider>
          </WorkspaceProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
