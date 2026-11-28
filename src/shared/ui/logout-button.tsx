"use client";

import { LogOut } from "lucide-react";
import { useFormStatus } from "react-dom";

import { logoutAction } from "@/shared/auth/actions";
import { cn } from "@/shared/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

type Variant = "sidebar" | "row";

function SubmitButton({ variant }: { variant: Variant }) {
  const { pending } = useFormStatus();
  const label = pending ? "Виходимо…" : "Вийти";

  if (variant === "row") {
    return (
      <button
        type="submit"
        disabled={pending}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left font-bold text-destructive transition-colors duration-(--dur-fast) hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset disabled:opacity-60"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-expense-soft">
          <LogOut className="size-5" aria-hidden="true" />
        </span>
        {label}
      </button>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="submit"
          disabled={pending}
          aria-label="Вийти"
          className="flex h-11 w-full pressable items-center justify-center gap-3 rounded-[10px] text-sm font-bold text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60 lg:h-10 lg:justify-start lg:px-3"
        >
          <LogOut className="size-6 lg:size-5" aria-hidden="true" />
          <span className="hidden lg:inline" aria-hidden="true">
            {label}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" className="lg:hidden">
        Вийти
      </TooltipContent>
    </Tooltip>
  );
}

/** «Вийти»: унизу бічної панелі (`sidebar`) і рядком у «Ще → Налаштування» (`row`), DESIGN.md §5. */
export function LogoutButton({ variant, className }: { variant: Variant; className?: string }) {
  return (
    <form action={logoutAction} className={cn(className)}>
      <SubmitButton variant={variant} />
    </form>
  );
}
