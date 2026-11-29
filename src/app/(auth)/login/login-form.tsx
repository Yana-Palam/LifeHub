"use client";

import { useActionState } from "react";

import { loginAction, type LoginState } from "@/shared/auth/actions";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

/** Форма входу (DESIGN.md §7 «Вхід»): email, пароль, одна primary-кнопка; помилка над кнопкою. */
export function LoginForm({ from }: { from: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, undefined);
  const hasError = Boolean(state?.error);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="from" value={from} />

      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={state?.email}
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? "login-error" : undefined}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Пароль</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? "login-error" : undefined}
        />
      </div>

      <p
        id="login-error"
        role="alert"
        className="min-h-[18px] text-[13px]/[18px] font-semibold text-destructive"
      >
        {state?.error}
      </p>

      <Button
        type="submit"
        disabled={pending}
        className="w-full pressable cursor-pointer text-[15px] font-extrabold"
      >
        {pending ? "Входимо…" : "Увійти"}
      </Button>
    </form>
  );
}
