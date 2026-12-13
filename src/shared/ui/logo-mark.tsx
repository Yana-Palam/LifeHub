import { cn } from "@/shared/lib/utils";

/**
 * Знак LifeHub «L-зростання» (DESIGN.md §2.6): монограма L, нижня риска якої переходить
 * у стрілку вгору. Плитка — `--primary`, лінія — `--primary-foreground`, тож знак сам
 * перемикається разом із темою. Декоративний: підпис дає посилання або текст поруч.
 * Та сама геометрія — у фавіконці `src/app/icon.svg`.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={cn("size-9 shrink-0", className)}
    >
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path
        d="M9.5 7.5V23H14l9-9M17.5 14H23v5.5"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
    </svg>
  );
}
