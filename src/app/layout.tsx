import type { Metadata, Viewport } from "next";
import { Outfit, Work_Sans } from "next/font/google";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { LayoutGridIcon, SettingsIcon, TvIcon } from "lucide-react";
import { HeaderSearch } from "@/components/HeaderSearch";
import { MobileNav } from "@/components/MobileNav";
import { NavIconLink, NavLink } from "@/components/NavLink";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import "./globals.css";

const heading = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });
const body = Work_Sans({ subsets: ["latin"], variable: "--font-work-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Anime Watch", template: "%s · Anime Watch" },
  description: "Traccia gli anime che guardi, vuoi vedere e hai visto.",
};

// viewport-fit=cover lets the header and content extend under notches; safe-area insets are padded back in below.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9f9fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b10" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html
      lang="it"
      className={cn(heading.variable, body.variable)}
      data-theme={theme === "system" ? undefined : theme}
    >
      <body>
        <ThemeProvider initial={theme}>
          <TooltipProvider>
            <a
              href="#main"
              className="absolute -top-12 left-4 z-100 rounded-md bg-primary px-4 py-2.5 font-semibold text-primary-foreground focus:top-3"
            >
              Vai al contenuto
            </a>
            <header className="sticky top-0 z-50 border-b pt-[env(safe-area-inset-top)] bg-(--header) backdrop-blur-md backdrop-saturate-180">
              <div className="group/header mx-auto flex max-w-[1200px] items-center justify-between gap-2 px-4 py-2.5 sm:gap-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]">
                <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2.5 font-heading text-lg font-bold">
                  <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                    <TvIcon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="max-sm:sr-only">Anime Watch</span>
                </Link>
                <nav className="flex min-w-0 flex-1 items-center justify-end gap-1" aria-label="Principale">
                  <Suspense>
                    <HeaderSearch />
                  </Suspense>
                  <div className="flex items-center gap-1 max-sm:hidden">
                    <NavLink href="/" icon={<LayoutGridIcon />}>
                      La mia lista
                    </NavLink>
                    <ThemeToggle />
                    <NavIconLink href="/settings" icon={<SettingsIcon />}>
                      Impostazioni
                    </NavIconLink>
                  </div>
                </nav>
              </div>
            </header>
            <main id="main" className="mx-auto max-w-[1200px] pt-5 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-20 pl-[max(1rem,env(safe-area-inset-left))] sm:pt-8">
              {children}
            </main>
            <MobileNav />
            <Toaster position="bottom-center" richColors mobileOffset={{ bottom: "calc(4.5rem + env(safe-area-inset-bottom))" }} />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
