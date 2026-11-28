import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/shared/auth";
import { safeRedirectPath } from "@/shared/auth/redirect-path";
import { ThemeSwitcherCompact } from "@/shared/ui/theme-switcher";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Вхід" };

/**
 * Сторінка входу (DESIGN.md §7 «Вхід»). З дійсною сесією — одразу туди, куди йшов користувач.
 * Сесія видаленого користувача недійсна (guard), тож форма показується і цикл редіректів неможливий.
 */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const redirectTo = safeRedirectPath((await searchParams).from);
  if (await getCurrentUser()) redirect(redirectTo);

  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      <ThemeSwitcherCompact className="absolute top-4 right-4" />

      <main className="w-full max-w-[400px] animate-rise rounded-card bg-card p-6 text-card-foreground shadow-card md:p-8 dark:border">
        <div className="mb-8 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-(image:--hero) text-lg font-extrabold text-hero-foreground"
          >
            L
          </span>
          <div className="flex flex-col">
            <span className="text-xl font-extrabold">LifeHub</span>
            <span className="text-[13px]/[18px] text-muted-foreground">
              Your Life. Your Money. One Place.
            </span>
          </div>
        </div>

        <h1 className="mb-6 text-[28px]/[34px] font-extrabold">Вхід</h1>

        <LoginForm from={redirectTo} />
      </main>
    </div>
  );
}
