"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Props = { href: string; icon: React.ReactNode; children: React.ReactNode };

/** Icon with its label in a tooltip, for secondary destinations. */
export function NavIconLink({ href, icon, children }: Props) {
  const active = usePathname() === href;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          asChild
          variant="ghost"
          size="icon-lg"
          className="text-muted-foreground aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand [&_svg]:size-[18px]"
        >
          <Link href={href} aria-current={active ? "page" : undefined}>
            {icon}
            <span className="sr-only">{children}</span>
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{children}</TooltipContent>
    </Tooltip>
  );
}

export function NavLink({ href, icon, children }: Props) {
  const active = usePathname() === href;
  return (
    <Button
      asChild
      variant="ghost"
      size="lg"
      className="text-muted-foreground aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand max-sm:w-11 max-sm:px-0"
    >
      <Link href={href} aria-current={active ? "page" : undefined}>
        {icon}
        <span className="max-sm:sr-only">{children}</span>
      </Link>
    </Button>
  );
}
