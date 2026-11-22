#!/usr/bin/env bash
# Writes a small, un-adopted Expo app with a typed AsyncStorage module and expo-secure-store
# installed, and a login flow that keeps the token only in memory.
set -euo pipefail

mkdir -p src/api src/auth src/lib app

cat > package.json <<'EOF'
{
  "name": "acme-clinic-mobile",
  "version": "1.0.0",
  "private": true,
  "main": "expo-router/entry",
  "scripts": {
    "start": "expo start",
    "test": "jest"
  },
  "dependencies": {
    "@react-native-async-storage/async-storage": "2.2.0",
    "expo": "55.0.4",
    "expo-router": "6.0.15",
    "expo-secure-store": "15.0.7",
    "react": "19.2.0",
    "react-native": "0.82.1"
  },
  "devDependencies": {
    "@types/react": "19.2.7",
    "jest": "29.7.0",
    "jest-expo": "55.0.1",
    "typescript": "5.9.3"
  }
}
EOF

cat > src/lib/storage.ts <<'EOF'
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Preferences the app keeps between launches. */
type Keys = {
  onboardingSeen: boolean;
  theme: "light" | "dark" | "system";
};

export async function getItem<K extends keyof Keys>(key: K): Promise<Keys[K] | null> {
  const raw = await AsyncStorage.getItem(key);
  return raw === null ? null : (JSON.parse(raw) as Keys[K]);
}

export async function setItem<K extends keyof Keys>(key: K, value: Keys[K]): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function removeItem(key: keyof Keys): Promise<void> {
  await AsyncStorage.removeItem(key);
}
EOF

cat > src/api/client.ts <<'EOF'
const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000/api";

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`Request to ${path} failed with ${response.status}`);
  return (await response.json()) as T;
}
EOF

cat > src/auth/login.ts <<'EOF'
import { apiFetch, setAccessToken } from "../api/client";

type LoginResponse = { data: { token: string } };

export async function login(email: string, password: string): Promise<void> {
  const { data } = await apiFetch<LoginResponse>("/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setAccessToken(data.token);
}

export async function logout(): Promise<void> {
  await apiFetch("/logout", { method: "POST" });
  setAccessToken(null);
}
EOF

cat > app/_layout.tsx <<'EOF'
import { Stack } from "expo-router";

export default function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
EOF
