"use server";

import { revalidatePath } from "next/cache";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export type KeyState = { ok?: boolean; error?: string };
type Provider = "tavily" | "brave";

/** One cheap real request to see if the key works. Returns an error message, or null if OK. */
async function checkKey(provider: Provider, key: string): Promise<string | null> {
  try {
    const res =
      provider === "tavily"
        ? await fetch("https://api.tavily.com/search", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ query: "test", max_results: 1 }),
            signal: AbortSignal.timeout(20_000),
          })
        : await fetch("https://api.search.brave.com/res/v1/web/search?q=test&count=1", {
            headers: { "X-Subscription-Token": key, Accept: "application/json" },
            signal: AbortSignal.timeout(20_000),
          });
    if ([401, 403, 422].includes(res.status)) return "The provider rejected this key. Check you copied it fully.";
    if (!res.ok && res.status !== 429 && res.status !== 432) return `The provider answered ${res.status}. Try again in a minute.`;
    return null;
  } catch {
    return "Couldn't reach the provider. Check the internet connection and try again.";
  }
}

export async function saveKey(_prev: KeyState, form: FormData): Promise<KeyState> {
  const user = await requireUser();
  const provider = form.get("provider") as Provider;
  if (provider !== "tavily" && provider !== "brave") return { error: "Unknown provider." };
  const key = String(form.get("key") ?? "").trim();
  if (key.length < 10 || key.length > 200) return { error: "That doesn't look like an API key." };

  const problem = await checkKey(provider, key);
  if (problem) return { error: problem };

  const data = { encrypted: encrypt(key), last4: key.slice(-4), createdAt: new Date() };
  await db.apiKey.upsert({
    where: { userId_provider: { userId: user.id, provider } },
    create: { userId: user.id, provider, ...data },
    update: data,
  });
  // the check itself used one search
  const day = new Date(new Date().toISOString().slice(0, 10));
  await db.apiUsage.upsert({
    where: { userId_provider_day: { userId: user.id, provider, day } },
    create: { userId: user.id, provider, day, requests: 1 },
    update: { requests: { increment: 1 } },
  });
  revalidatePath("/keys");
  return { ok: true };
}

export async function deleteKey(form: FormData) {
  const user = await requireUser();
  await db.apiKey.deleteMany({ where: { userId: user.id, provider: String(form.get("provider")) } });
  revalidatePath("/keys");
}
