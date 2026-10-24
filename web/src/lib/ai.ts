import type { ProviderInfo } from "@/app/(app)/keys/key-form";

/** Optional AI review providers, as the API keys page shows them. The daily limits match jobbot/ai.py (PROVIDERS). */
export const AI_PROVIDERS: (ProviderInfo & { perDay: number; privacy?: string })[] = [
  {
    id: "groq", logo: "groq", name: "Groq", tag: "Free", free: true, perDay: 300,
    signup: "https://console.groq.com/keys",
    note: "Free plan with a daily limit, no card. Fast. A good first choice.",
    steps: ["Sign in to Groq with Google or your email.", "Open API Keys and click Create API Key.", "Paste it below and save."],
    placeholder: "gsk_…",
  },
  {
    id: "gemini", logo: "gemini", name: "Google Gemini", tag: "Free", free: true, perDay: 150,
    signup: "https://aistudio.google.com/apikey",
    note: "Free plan in Google AI Studio, no card.",
    privacy: "On Gemini's free plan, Google may use what's sent (your profile and job posts) to improve its products, outside the EU and UK.",
    steps: ["Sign in to Google AI Studio.", "Click Create API key.", "Paste it below and save."],
    placeholder: "AIza…",
  },
  {
    id: "openrouter", logo: "openrouter", name: "OpenRouter", tag: "Free", free: true, perDay: 40,
    signup: "https://openrouter.ai/settings/keys",
    note: "Free models with a small daily limit (about 50 requests). We review the top few jobs each run.",
    steps: ["Sign up at OpenRouter.", "Open Keys and create a key.", "Paste it below and save."],
    placeholder: "sk-or-…",
  },
  {
    id: "anthropic", logo: "anthropic", name: "Claude", tag: "Paid", perDay: 150,
    signup: "https://console.anthropic.com/settings/keys",
    note: "Paid by use, about $1 a month for one person with the Haiku model we pick.",
    steps: ["Sign in to the Claude Console and add credit.", "Open API keys and create a key.", "Paste it below and save."],
    placeholder: "sk-ant-…",
  },
  {
    id: "openai", logo: "openai", name: "OpenAI", tag: "Paid", perDay: 150,
    signup: "https://platform.openai.com/api-keys",
    note: "Paid by use. We pick a small, cheap model.",
    steps: ["Sign in to the OpenAI platform and add credit.", "Open API keys and create a key.", "Paste it below and save."],
    placeholder: "sk-…",
  },
];
