// Proxy (у Next.js 16 — нова назва middleware): перший бар'єр автентифікації (TECHNICAL_PLAN §8).
// Перевіряє лише сесію з cookie, без БД. Server Actions і Route Handlers додатково перевіряють
// сесію самі (src/shared/auth/guard.ts) — proxy не єдиний захист. Правила — у decideProxy.
import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig } from "@/shared/auth/config";
import { decideProxy } from "@/shared/auth/proxy-decision";

const { auth } = NextAuth(authConfig);

export default auth((request) => {
  const decision = decideProxy({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    signedIn: Boolean(request.auth?.user),
  });

  switch (decision.type) {
    case "next":
      return NextResponse.next();
    case "unauthorized":
      return NextResponse.json({ error: "Потрібно увійти." }, { status: 401 });
    case "redirect":
      return NextResponse.redirect(new URL(decision.location, request.nextUrl));
  }
});

export const config = {
  // Усе, крім статики й оптимізації зображень Next.js та іконок сайту (favicon.ico з public/,
  // icon.svg і apple-icon.png з src/app — потрібні й на сторінці входу). Файли з public/ (manifest,
  // іконки PWA — тиждень 16) додаються сюди явним списком, а не за розширенням, щоб захищені
  // файлові маршрути (наприклад, документи подорожей) не обходили proxy. Тест — proxy.test.ts.
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico$|icon\\.svg$|apple-icon\\.png$).*)"],
};
