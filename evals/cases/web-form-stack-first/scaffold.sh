#!/usr/bin/env bash
# Writes a small, un-adopted Next.js app with React Hook Form, Zod and the resolver installed.
set -euo pipefail

mkdir -p src/app src/components src/lib

cat > package.json <<'EOF'
{
  "name": "acme-site",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "lint": "eslint ."
  },
  "dependencies": {
    "@hookform/resolvers": "5.2.2",
    "next": "16.4.6",
    "react": "19.2.1",
    "react-dom": "19.2.1",
    "react-hook-form": "7.66.1",
    "zod": "4.1.13"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "4.1.17",
    "@types/node": "22.19.1",
    "@types/react": "19.2.7",
    "eslint": "9.39.1",
    "eslint-config-next": "16.4.6",
    "tailwindcss": "4.1.17",
    "typescript": "5.9.3"
  }
}
EOF

cat > tsconfig.json <<'EOF'
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "strict": true,
    "noEmit": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx"]
}
EOF

cat > src/app/layout.tsx <<'EOF'
import type { ReactNode } from "react";

import "./globals.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-slate-900">{children}</body>
    </html>
  );
}
EOF

cat > src/app/globals.css <<'EOF'
@import "tailwindcss";
EOF

cat > src/app/page.tsx <<'EOF'
export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-semibold">Acme</h1>
      <p className="mt-4 text-slate-600">Scheduling for small clinics.</p>
    </main>
  );
}
EOF

cat > src/components/button.tsx <<'EOF'
import type { ButtonHTMLAttributes } from "react";

export function Button({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}
EOF

cat > src/lib/http.ts <<'EOF'
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url} failed with ${response.status}`);
  return (await response.json()) as T;
}
EOF
