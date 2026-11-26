"use client";

import Link from "next/link";
import { useActionState } from "react";
import { savePostSettings, type SaveState } from "@/app/(app)/profile/actions";
import { SaveBar, useUnsavedChanges, Section } from "@/components/settings";
import { KeywordHelp, type PromptProfile } from "@/components/keyword-prompt";
import { Switch } from "@/components/ui";
import type { PostVars, SearchStats } from "@/lib/posts";
import { PostSearches } from "./post-searches";

/** LinkedIn post search settings: on/off, placeholders, phrases, how often. */
export function PostSettingsForm({ initial, roles, cities, profile, usedThisMonth, keys, stats }: {
  initial: { postsEnabled: boolean; postsPhrases: string[]; postsAreas: string[]; postsVars: PostVars; postsEveryHours: number; postsSites: string[] };
  /** the job types and cities from the job profile */
  roles: string[];
  cities: string[];
  /** for the ChatGPT keyword prompt */
  profile: PromptProfile;
  usedThisMonth: number;
  keys: number;
  stats: SearchStats;
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(savePostSettings, {});
  const { count, savedTick, formProps } = useUnsavedChanges(state);

  return (
    <form action={action} {...formProps}>
      <Section id="posts-on" title="Search hiring posts"
        footer={<>Uses your own free search key, from <Link href="/keys" className="text-text underline">API keys &amp; usage</Link>.</>}>
        <Switch name="postsEnabled" defaultChecked={initial.postsEnabled} label="Find “we're hiring” posts"
          description="Posts from the past week on LinkedIn and the other sites you pick, with the poster's email or phone when given."
          info="Many companies post “we're hiring” on LinkedIn instead of on job sites. The bot searches for these posts with your free Tavily or Brave key (both, if you save both) and scores them like jobs, so you can contact the poster directly." />
      </Section>
      <PostSearches phrases={initial.postsPhrases} areas={initial.postsAreas} vars={initial.postsVars}
        everyHours={initial.postsEveryHours} roles={roles} cities={cities} help={<KeywordHelp profile={profile} />} usedThisMonth={usedThisMonth}
        keys={keys} stats={stats} sites={initial.postsSites} />
      <SaveBar pending={pending} count={count} savedTick={savedTick} state={state} />
    </form>
  );
}
