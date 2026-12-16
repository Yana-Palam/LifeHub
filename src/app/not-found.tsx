import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { CenteredScreen } from "@/shared/ui/error-state";

export const metadata: Metadata = { title: "Сторінку не знайдено" };

/** Невідома адреса (без сесії proxy спершу відправить на вхід). */
export default function NotFound() {
  return (
    <CenteredScreen>
      <EmptyState
        icon={SearchX}
        titleAs="h1"
        title="Сторінку не знайдено"
        description="Такої адреси в LifeHub немає. Можливо, посилання застаріло."
        action={
          <Button asChild className="pressable font-extrabold">
            <Link href="/">На головну</Link>
          </Button>
        }
      />
    </CenteredScreen>
  );
}
