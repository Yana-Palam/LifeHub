// Форма операції — UI модуля finance, напряму з файлу компонента (index.ts модуля — без React).
import { NewTransactionPanel } from "@/modules/finance/components/new-transaction-panel";
import { requireUser } from "@/shared/auth";
import { AppSidebar } from "@/shared/ui/app-sidebar";
import { BottomNav } from "@/shared/ui/bottom-nav";
import { Toaster } from "@/shared/ui/sonner";

/** Оболонка застосунку: бічна панель (≥ 768 px) або нижня панель (< 768 px), DESIGN.md §5. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Другий бар'єр після proxy (TECHNICAL_PLAN §8): без сесії — на /login.
  // Читання сесії робить усі сторінки застосунку динамічними (ADR 0001).
  await requireUser();

  return (
    <div className="min-h-dvh md:pl-[72px] lg:pl-[248px]">
      {/* «Нова операція» — форма з finance у слоті панелі: shared модулі не імпортує (§3.3). */}
      <AppSidebar operationForm={<NewTransactionPanel />} />
      {/* Нижній відступ, щоб контент прокручувався з-під плаваючої нижньої панелі. */}
      <main className="pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-0">{children}</main>
      <BottomNav operationForm={<NewTransactionPanel />} />
      <Toaster />
    </div>
  );
}
