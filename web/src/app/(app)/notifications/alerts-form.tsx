"use client";

import { useActionState, useState } from "react";
import { saveAlerts, type SaveState } from "@/app/(app)/profile/actions";
import { SaveBar, useUnsavedChanges, Section, StepperInput } from "@/components/settings";
import { InfoTip } from "@/components/info-tip";
import { Switch } from "@/components/ui";

/** Which matches reach the phone, and how many at a time. */
export function AlertsForm({ initial }: { initial: { minScore: number; maxJobsPerAlert: number; paused: boolean } }) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveAlerts, {});
  const [minScore, setMinScore] = useState(initial.minScore);
  const { count, savedTick, formProps } = useUnsavedChanges(state);

  return (
    <form action={action} {...formProps}>
      <Section id="alerts" title="Alert settings" description="Which new matches reach your phone.">
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="flex items-center text-sm font-medium"><label htmlFor="minScore">Minimum match score</label>
                <InfoTip side="left">Every job gets 0–100 points: up to 40 for the title, 40 for your skills and 20 for experience. Jobs below this score go to <b>Filtered out</b> on the Jobs page and are never sent to your phone.</InfoTip></span>
              <span className="text-sm font-medium tabular-nums">{minScore}%</span>
            </div>
            <input id="minScore" name="minScore" type="range" min={0} max={100} step={5} value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            <div className="mt-1 flex justify-between text-xs text-subtle">
              <span>More jobs</span>
              <span>Better matches</span>
            </div>
            <p className="hint">Only jobs scoring {minScore}% or more are sent.</p>
          </div>
          <StepperInput id="maxJobsPerAlert" name="maxJobsPerAlert" label="Jobs per alert, at most" unit="jobs" min={1} max={30}
            defaultValue={initial.maxJobsPerAlert} hint="The best ones are sent first."
            info="After each search, at most this many new jobs are sent in one go, highest score first. The rest still show on the Jobs page." />
        </div>
        <div className="mt-6 border-t border-border pt-5">
          <Switch name="paused" defaultChecked={initial.paused} label="Pause searches and alerts"
            description="The bot stops looking for you until you switch this off."
            info="While paused, no searches run for you and nothing is sent. Your jobs and settings stay as they are." />
        </div>
      </Section>
      <SaveBar pending={pending} count={count} savedTick={savedTick} state={state} />
    </form>
  );
}
