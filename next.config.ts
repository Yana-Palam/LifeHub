import type { NextConfig } from "next";

// cacheComponents і partialPrefetching свідомо вимкнені (не задані): класичний динамічний рендеринг.
// Рішення TD-9 — docs/decisions/0001-disable-cache-components.md.
const nextConfig: NextConfig = {
  // `next dev` не дописує власний блок в AGENTS.md: правила для агентів ведемо самі (TD-10).
  // Посилання на документацію Next.js цієї версії — у розділі «Стек» AGENTS.md.
  agentRules: false,
};

export default nextConfig;
