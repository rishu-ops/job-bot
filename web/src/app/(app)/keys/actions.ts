"use server";

import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { decrypt, encrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export type KeyState = { ok?: boolean; error?: string };
type Provider = "tavily" | "brave";
/** Search keys a user may save in all (several per provider, e.g. from different accounts). */
const MAX_SEARCH_KEYS = 10;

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

/** Add a search key. A user can add several, also several from one provider (e.g. two Tavily accounts);
 *  a new key goes to the end of the list, so it's used after the ones already there. */
export async function saveKey(_prev: KeyState, form: FormData): Promise<KeyState> {
  const user = await requireUser();
  const provider = form.get("provider") as Provider;
  if (provider !== "tavily" && provider !== "brave") return { error: "Unknown provider." };
  const key = String(form.get("key") ?? "").trim();
  const label = String(form.get("label") ?? "").trim().slice(0, 40);
  if (key.length < 10 || key.length > 200) return { error: "That doesn't look like an API key." };

  const saved = await db.apiKey.findMany({ where: { userId: user.id, provider: { in: ["tavily", "brave"] } } });
  if (saved.length >= MAX_SEARCH_KEYS) return { error: `You can save up to ${MAX_SEARCH_KEYS} search keys. Remove one first.` };
  if (saved.some((k) => k.provider === provider && k.last4 === key.slice(-4) && safeDecrypt(k.encrypted) === key)) {
    return { error: "This key is saved already." };
  }

  const problem = await checkKey(provider, key);
  if (problem) return { error: problem };

  const created = await db.apiKey.create({
    data: {
      userId: user.id, provider, label, encrypted: encrypt(key), last4: key.slice(-4),
      priority: Math.max(-1, ...saved.map((k) => k.priority)) + 1,
    },
  });
  // the check itself used one search
  const day = new Date(new Date().toISOString().slice(0, 10));
  await Promise.all([
    db.keyUsage.create({ data: { keyId: created.id, day, requests: 1 } }),
    db.apiUsage.upsert({
      where: { userId_provider_day: { userId: user.id, provider, day } },
      create: { userId: user.id, provider, day, requests: 1 },
      update: { requests: { increment: 1 } },
    }),
  ]);
  revalidatePath("/keys");
  return { ok: true };
}

function safeDecrypt(value: string): string | null {
  try {
    return decrypt(value);
  } catch {
    return null;
  }
}

/** Remove a key: a search key by its id, an AI key by its provider (one per provider). */
export async function deleteKey(form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  await db.apiKey.deleteMany({
    where: id ? { userId: user.id, id } : { userId: user.id, provider: String(form.get("provider")) },
  });
  revalidatePath("/keys");
}

/** Use this search key or not. */
export async function toggleKey(form: FormData) {
  const user = await requireUser();
  const key = await db.apiKey.findFirst({ where: { userId: user.id, id: Number(form.get("id")) } });
  if (key) await db.apiKey.update({ where: { id: key.id }, data: { enabled: !key.enabled } });
  revalidatePath("/keys");
}

/** Move a search key up or down: the bot uses them from the top. */
export async function moveKey(form: FormData) {
  const user = await requireUser();
  const keys = await db.apiKey.findMany({
    where: { userId: user.id, provider: { in: ["tavily", "brave"] } },
    orderBy: [{ priority: "asc" }, { id: "asc" }],
  });
  const i = keys.findIndex((k) => k.id === Number(form.get("id")));
  const j = i + (form.get("dir") === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= keys.length) return;
  [keys[i], keys[j]] = [keys[j], keys[i]];
  await db.$transaction(keys.map((k, n) => db.apiKey.update({ where: { id: k.id }, data: { priority: n } })));
  revalidatePath("/keys");
}

/** A key the bot set aside (used up or rejected): try it again on the next run instead of waiting a day. */
export async function retryKey(form: FormData) {
  const user = await requireUser();
  await db.apiKey.updateMany({
    where: { userId: user.id, id: Number(form.get("id")) },
    data: { exhaustedUntil: null, lastError: null },
  });
  revalidatePath("/keys");
}

// ------------------------------------------------------------ optional AI review keys (jobbot/ai.py uses them)

type AiProvider = "groq" | "gemini" | "openrouter" | "openai" | "anthropic";
const AI_PROVIDERS = new Set<AiProvider>(["groq", "gemini", "openrouter", "openai", "anthropic"]);

/** Most-preferred first: models good at reading a job post that are free (or cheap) on that provider. */
const PREFER: Record<AiProvider, RegExp[]> = {
  groq: [/^openai\/gpt-oss-120b$/, /^openai\/gpt-oss-20b$/, /^llama-3\.3-70b/, /^qwen\/qwen3/, /^llama/],
  gemini: [/^gemini-flash-latest$/, /^gemini-[\d.]+-flash$/, /^gemini-[\d.]+-flash(?!.*(image|tts|live|audio))/],
  // free models come and go: general chat models from established makers, never safety / code / tiny ones
  openrouter: [/gpt-oss-120b:free$/, /^nvidia\/nemotron-[\d.]+-super-\d+b.*:free$/, /^google\/gemma-\d+-31b-it:free$/,
    /^google\/gemma-.*-it:free$/, /^(meta-llama|mistralai|qwen|deepseek|openai)\/.*:free$/,
    /^nvidia\/nemotron-(?!.*(safety|nano|lightning)).*:free$/],
  openai: [/^gpt-5-mini$/, /^gpt-5\.\d+-mini$/, /^gpt-4\.1-mini$/, /^gpt-4o-mini$/, /^gpt-.*mini$/],
  anthropic: [/^claude-haiku-5-5$/, /^claude-haiku-/, /^claude-sonnet-5-5$/],
};

function pick(provider: AiProvider, ids: string[]): string | null {
  for (const re of PREFER[provider]) {
    const hit = ids.filter((id) => re.test(id)).sort().reverse()[0];
    if (hit) return hit;
  }
  return null;
}

/** The models this key can reach, by the provider's free "list models" call (no tokens used). */
async function availableModels(provider: AiProvider, key: string): Promise<string[]> {
  const signal = AbortSignal.timeout(20_000);
  const get = async (url: string, headers: Record<string, string>) => {
    const res = await fetch(url, { headers, signal });
    if ([400, 401, 403].includes(res.status)) throw new Error("rejected");
    if (!res.ok) throw new Error(`status ${res.status}`);
    return res.json();
  };
  switch (provider) {
    case "groq":
      return (await get("https://api.groq.com/openai/v1/models", { Authorization: `Bearer ${key}` })).data.map((m: { id: string }) => m.id);
    case "openai":
      return (await get("https://api.openai.com/v1/models", { Authorization: `Bearer ${key}` })).data.map((m: { id: string }) => m.id);
    case "gemini":
      return (await get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { "x-goog-api-key": key }))
        .models.map((m: { name: string }) => m.name.replace(/^models\//, ""));
    case "openrouter": {
      await get("https://openrouter.ai/api/v1/key", { Authorization: `Bearer ${key}` }); // checks the key itself
      return (await get("https://openrouter.ai/api/v1/models", {})).data.map((m: { id: string }) => m.id);
    }
    case "anthropic": {
      const client = new Anthropic({ apiKey: key, timeout: 20_000, maxRetries: 0 });
      const ids: string[] = [];
      try {
        for await (const m of client.models.list()) ids.push(m.id);
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new Error("rejected");
        throw e;
      }
      return ids;
    }
  }
}

export type AiKeyState = { ok?: boolean; error?: string; model?: string };

export async function saveAiKey(_prev: AiKeyState, form: FormData): Promise<AiKeyState> {
  const user = await requireUser();
  const provider = form.get("provider") as AiProvider;
  if (!AI_PROVIDERS.has(provider)) return { error: "Unknown provider." };
  const key = String(form.get("key") ?? "").trim();
  if (key.length < 10 || key.length > 300) return { error: "That doesn't look like an API key." };

  let model: string | null;
  try {
    model = pick(provider, await availableModels(provider, key));
  } catch (e) {
    return { error: e instanceof Error && e.message === "rejected"
      ? "The provider rejected this key. Check you copied it fully."
      : "Couldn't reach the provider. Try again in a minute." };
  }
  if (!model) return { error: "This key works, but none of its models suit job matching. Try another provider." };

  // one AI key per provider: replace the saved one
  const data = { encrypted: encrypt(key), last4: key.slice(-4), model, createdAt: new Date() };
  const saved = await db.apiKey.findFirst({ where: { userId: user.id, provider } });
  if (saved) await db.apiKey.update({ where: { id: saved.id }, data });
  else await db.apiKey.create({ data: { userId: user.id, provider, ...data } });
  revalidatePath("/keys");
  return { ok: true, model };
}
