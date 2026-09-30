"use client";

import { MonitorIcon, MoonIcon, SunIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { THEMES, parseTheme, type Theme } from "@/lib/theme";
import { useTheme } from "./ThemeProvider";

const LABELS: Record<Theme, string> = { system: "Sistema", light: "Chiaro", dark: "Scuro" };
const ICONS: Record<Theme, LucideIcon> = { system: MonitorIcon, light: SunIcon, dark: MoonIcon };

export function ThemeToggle({ tab, className }: { tab?: boolean; className?: string }) {
  const { theme } = useTheme();
  const CurrentIcon = ICONS[theme];

  if (tab) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger className={className} aria-label={`Tema: ${LABELS[theme]}`}>
          <CurrentIcon />
          Tema
        </DropdownMenuTrigger>
        <ThemeMenu side="top" />
      </DropdownMenu>
    );
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-lg" className="text-muted-foreground" aria-label={`Tema: ${LABELS[theme]}`}>
              <CurrentIcon className="size-[18px]" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Tema: {LABELS[theme]}</TooltipContent>
      </Tooltip>
      <ThemeMenu side="bottom" />
    </DropdownMenu>
  );
}

function ThemeMenu({ side }: { side: "top" | "bottom" }) {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenuContent align="end" side={side} className="min-w-40">
      <DropdownMenuLabel>Tema</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(parseTheme(value))}>
        {THEMES.map((t) => {
          const ItemIcon = ICONS[t];
          return (
            <DropdownMenuRadioItem key={t} value={t}>
              <ItemIcon />
              {LABELS[t]}
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  );
}
