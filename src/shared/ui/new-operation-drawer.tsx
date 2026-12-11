"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { ResponsiveSheet } from "@/shared/ui/responsive-sheet";

interface OperationSheetContextValue {
  /** Закриває панель «Нова операція» (наприклад, після збереження або переходу за посиланням). */
  close: () => void;
}

const OperationSheetContext = createContext<OperationSheetContextValue | null>(null);

/** Доступ до панелі «Нова операція» з її вмісту (форми модуля finance). */
export function useOperationSheet(): OperationSheetContextValue {
  const context = useContext(OperationSheetContext);
  if (!context) throw new Error("useOperationSheet поза NewOperationDrawer");
  return context;
}

/**
 * Панель «Нова операція» (DESIGN.md §5, §6): скляна висувна панель знизу на телефоні (< 768 px),
 * діалог на ширших екранах (`ResponsiveSheet`). Вміст — слот `children`: форму операції передає
 * layout застосунку з модуля finance, бо `shared` модулі не імпортує (TECHNICAL_PLAN §3.3).
 * Вміст монтується лише у відкритому стані — кожне відкриття починається з нової форми.
 */
export function NewOperationDrawer({
  trigger,
  children,
}: {
  trigger: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const context = useMemo<OperationSheetContextValue>(() => ({ close: () => setOpen(false) }), []);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      title="Нова операція"
      description="Витрата, дохід або переказ"
      trigger={trigger}
    >
      <OperationSheetContext.Provider value={context}>{children}</OperationSheetContext.Provider>
    </ResponsiveSheet>
  );
}
