import { Manrope } from "next/font/google";

// Шрифт за DESIGN.md §3: Manrope, кирилиця, ваги 400–800 (змінний шрифт).
export const manrope = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-manrope",
  display: "swap",
});
