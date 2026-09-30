"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";

export function NavLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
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
