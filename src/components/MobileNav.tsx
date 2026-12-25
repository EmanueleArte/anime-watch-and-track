"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGridIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./ThemeToggle";

const tabClass =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground outline-none transition-colors focus-visible:bg-muted aria-[current=page]:text-brand [&_svg]:size-5";

/** Phone-only bottom tab bar; from `sm` up the header carries the navigation. */
export function MobileNav() {
  const pathname = usePathname();
  const tabs = [
    { href: "/", label: "La mia lista", icon: <LayoutGridIcon />, active: pathname === "/" },
    { href: "/search", label: "Aggiungi", icon: <PlusIcon />, active: pathname === "/search" },
    { href: "/settings", label: "Impostazioni", icon: <SettingsIcon />, active: pathname === "/settings" },
  ];

  return (
    <nav
      aria-label="Navigazione mobile"
      className="fixed inset-x-0 bottom-0 z-50 flex border-t bg-(--header) pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-md backdrop-saturate-180 sm:hidden"
    >
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined} className={cn(tabClass)}>
          {t.icon}
          {t.label}
        </Link>
      ))}
      <ThemeToggle tab className={tabClass} />
    </nav>
  );
}
