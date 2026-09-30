"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { CornerDownLeftIcon, SearchIcon, XIcon } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";

/** Keyed by the current query so the field resets when the URL changes. */
export function HeaderSearch() {
  const q = useSearchParams().get("q") ?? "";
  return <SearchField key={q} initial={q} autoFocus={usePathname() === "/search" && !q} />;
}

// Compact pill that widens while focused (or while holding a query).
// On small screens it collapses to an icon and, when focused, fills the header.
function SearchField({ initial, autoFocus }: { initial: string; autoFocus: boolean }) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form
      action="/search"
      role="search"
      data-filled={value ? "" : undefined}
      className="group/search mr-1 flex min-w-0 flex-[0_1_190px] transition-[flex-basis] duration-300 ease-out focus-within:basis-[420px] data-filled:basis-[420px] max-sm:mr-0 max-sm:flex-[0_0_44px] max-sm:focus-within:flex-[1_1_auto]"
    >
      <InputGroup className="h-10 rounded-full border-transparent bg-muted hover:border-input focus-within:bg-card focus-within:shadow-lg dark:bg-muted max-sm:bg-transparent max-sm:focus-within:bg-card">
        <InputGroupAddon className="pl-3.5 text-muted-foreground group-focus-within/search:text-brand">
          <SearchIcon className="size-[18px]" />
        </InputGroupAddon>
        <InputGroupInput
          ref={inputRef}
          type="search"
          name="q"
          aria-label="Cerca un anime"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          placeholder="Cerca un anime…"
          maxLength={100}
          autoComplete="off"
          autoFocus={autoFocus}
          required
          className="text-base [&::-webkit-search-cancel-button]:hidden max-sm:cursor-pointer max-sm:text-transparent max-sm:placeholder:text-transparent max-sm:focus:cursor-text max-sm:focus:text-foreground max-sm:focus:placeholder:text-muted-foreground"
        />
        <InputGroupAddon align="inline-end" className="pr-2 max-sm:not-group-focus-within/search:hidden">
          {value && (
            <InputGroupButton
              size="icon-xs"
              className="relative rounded-full after:absolute after:-inset-2.5"
              aria-label="Cancella ricerca"
              onClick={() => {
                setValue("");
                inputRef.current?.focus();
              }}
            >
              <XIcon />
            </InputGroupButton>
          )}
          <Kbd
            aria-hidden="true"
            className="translate-x-1 opacity-0 transition group-focus-within/search:translate-x-0 group-focus-within/search:opacity-100 pointer-coarse:hidden"
          >
            <CornerDownLeftIcon />
          </Kbd>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
