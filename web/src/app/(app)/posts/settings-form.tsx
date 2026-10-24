"use client";

import { useActionState } from "react";
import { savePostSettings, type SaveState } from "@/app/(app)/profile/actions";
import { SaveBar, useUnsavedChanges, Section } from "@/components/settings";
import { Switch } from "@/components/ui";
import type { PostVars } from "@/lib/posts";
import { PostSearches } from "./post-searches";

/** LinkedIn post search settings: on/off, placeholders, phrases, how often. */
export function PostSettingsForm({ initial, roles, cities }: {
  initial: { postsEnabled: boolean; postsPhrases: string[]; postsAreas: string[]; postsVars: PostVars; postsEveryHours: number };
  /** the job types and cities from the job profile */
  roles: string[];
  cities: string[];
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(savePostSettings, {});
  const { count, savedTick, formProps } = useUnsavedChanges(state);

  return (
    <form action={action} {...formProps}>
      <Section id="posts-on" title="Search LinkedIn posts"
        footer="Uses your own free search key. Add it under API keys & usage.">
        <Switch name="postsEnabled" defaultChecked={initial.postsEnabled} label="Find “we're hiring” posts"
          description="Posts from the past week that match your job types, with the poster's email or phone when given."
          info="Many companies post “we're hiring” on LinkedIn instead of on job sites. The bot searches for these posts with your free Tavily (or Brave) key and scores them like jobs, so you can contact the poster directly." />
      </Section>
      <Section id="posts-searches" title="What to search for" description="Leave this as it is unless you want different searches."
        info="These phrases are typed into the search, like you'd search on LinkedIn. Placeholders such as {role} are swapped for your job types, so one phrase can make many searches.">
        <PostSearches phrases={initial.postsPhrases} areas={initial.postsAreas} vars={initial.postsVars}
          everyHours={initial.postsEveryHours} roles={roles} cities={cities} />
      </Section>
      <SaveBar pending={pending} count={count} savedTick={savedTick} state={state} />
    </form>
  );
}
