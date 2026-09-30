import type { Metadata } from "next";
import { Outfit, Work_Sans } from "next/font/google";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { LayoutGridIcon, TvIcon } from "lucide-react";
import { HeaderSearch } from "@/components/HeaderSearch";
import { NavLink } from "@/components/NavLink";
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
            <header className="sticky top-0 z-50 border-b bg-(--header) backdrop-blur-md backdrop-saturate-180">
              <div className="group/header mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-2.5">
                <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 font-heading text-lg font-bold">
                  <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                    <TvIcon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="max-sm:group-has-[[role=search]:focus-within]/header:hidden">Anime Watch</span>
                </Link>
                <nav className="flex min-w-0 flex-1 items-center justify-end gap-1" aria-label="Principale">
                  <Suspense>
                    <HeaderSearch />
                  </Suspense>
                  <div className="flex items-center gap-1 max-sm:group-has-[[role=search]:focus-within]/header:hidden">
                    <NavLink href="/" icon={<LayoutGridIcon />}>
                      La mia lista
                    </NavLink>
                    <ThemeToggle />
                  </div>
                </nav>
              </div>
            </header>
            <main id="main" className="mx-auto max-w-[1200px] px-4 pt-8 pb-20">
              {children}
            </main>
            <Toaster position="bottom-center" richColors />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
