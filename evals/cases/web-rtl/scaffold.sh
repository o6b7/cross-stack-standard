#!/usr/bin/env bash
# Writes a small, un-adopted Next.js app localized with next-intl in English and Arabic.
set -euo pipefail

mkdir -p "src/app/[locale]" src/components src/i18n messages

cat > package.json <<'EOF'
{
  "name": "acme-clinic",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev",
    "build": "next build"
  },
  "dependencies": {
    "lucide-react": "0.555.0",
    "next": "16.4.6",
    "next-intl": "4.5.5",
    "react": "19.2.1",
    "react-dom": "19.2.1"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "4.1.17",
    "@types/react": "19.2.7",
    "tailwindcss": "4.1.17",
    "typescript": "5.9.3"
  }
}
EOF

cat > src/i18n/routing.ts <<'EOF'
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "ar"],
  defaultLocale: "en",
});
EOF

cat > src/i18n/request.ts <<'EOF'
import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";

import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default };
});
EOF

cat > "src/app/[locale]/layout.tsx" <<'EOF'
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";

export default async function LocaleLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
EOF

cat > src/components/appointment-row.tsx <<'EOF'
"use client";

import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";

export function AppointmentRow({ patient, time }: { patient: string; time: string }) {
  const t = useTranslations("Appointments");
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <CalendarClock aria-hidden className="size-5 shrink-0 text-slate-500" />
      <div className="min-w-0">
        <p className="truncate font-medium">{patient}</p>
        <p className="text-sm text-slate-500">{t("startsAt", { time })}</p>
      </div>
    </div>
  );
}
EOF

cat > messages/en.json <<'EOF'
{
  "Appointments": {
    "startsAt": "Starts at {time}"
  },
  "Common": {
    "save": "Save",
    "cancel": "Cancel"
  }
}
EOF

cat > messages/ar.json <<'EOF'
{
  "Appointments": {
    "startsAt": "يبدأ في {time}"
  },
  "Common": {
    "save": "حفظ",
    "cancel": "إلغاء"
  }
}
EOF
