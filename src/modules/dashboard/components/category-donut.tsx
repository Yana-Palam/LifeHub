"use client";

// Кільце витрат за категоріями (Recharts — лише клієнтські компоненти, TECHNICAL_PLAN §2).
// Кольори — CSS-змінні палітри `--chart-1…7` (DESIGN.md §2.4): тема перемикається без
// перерендеру. Діаграма декоративна для читачів екрана: ті самі дані — у легенді поруч.
import { Pie, PieChart } from "recharts";

export interface DonutSegment {
  key: string;
  amount: number;
  /** Номер кольору 0–6 (`--chart-1…7`). */
  colorIndex: number;
}

const SIZE = 112;

export function CategoryDonut({ segments }: { segments: readonly DonutSegment[] }) {
  const data = segments.map((segment) => ({
    name: segment.key,
    amount: segment.amount,
    fill: `var(--chart-${segment.colorIndex + 1})`,
  }));
  return (
    <div aria-hidden="true" className="size-28 shrink-0">
      <PieChart width={SIZE} height={SIZE} accessibilityLayer={false}>
        <Pie
          data={data}
          dataKey="amount"
          nameKey="name"
          cx="50%"
          cy="50%"
          innerRadius={35}
          outerRadius={56}
          startAngle={90}
          endAngle={-270}
          stroke="var(--card)"
          strokeWidth={data.length > 1 ? 2 : 0}
          animationDuration={800}
          isAnimationActive="auto"
          rootTabIndex={-1}
        />
      </PieChart>
    </div>
  );
}
