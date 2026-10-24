import Link from "next/link";
import { dismissSetup, dismissTip } from "@/app/(app)/setup/actions";
import type { getSetup, SetupStep, Tip } from "@/lib/setup";
import { Icon } from "./icons";

type Setup = Awaited<ReturnType<typeof getSetup>>;

/** Home page steps: what's set up and what isn't. While a required step is left it shows every step;
 *  once they're all done it folds to one "complete" line with the optional extras under it. */
export function SetupChecklist({ setup }: { setup: Setup }) {
  const required = setup.steps.filter((s) => !s.optional);
  const optional = setup.steps.filter((s) => s.optional);
  const pct = Math.round((setup.done / setup.total) * 100);

  if (setup.requiredDone) {
    const left = optional.filter((s) => !s.done);
    return (
      <section id="setup" className="card mb-6 scroll-mt-24 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
          <Icon name="checkCircle" className="h-5 w-5 shrink-0 text-good" />
          <div className="min-w-48 flex-1">
            <h2 className="text-sm font-semibold">Your profile is complete</h2>
            <p className="text-sm text-muted">
              {left.length} optional {left.length === 1 ? "extra" : "extras"} left. Add them when you like.
            </p>
          </div>
          <Progress done={setup.done} total={setup.total} pct={pct} />
          <HideButton />
        </div>
        <ol className="border-t border-border">
          {left.map((s) => <StepRow key={s.id} step={s} />)}
        </ol>
      </section>
    );
  }

  return (
    <section id="setup" className="card mb-6 scroll-mt-24 overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-4 sm:px-6">
        <div className="min-w-48 flex-1">
          <h2 className="text-base font-semibold">Complete your profile</h2>
          <p className="mt-0.5 text-sm text-muted">
            {setup.requiredLeft} {setup.requiredLeft === 1 ? "step" : "steps"} left before the bot can find good matches for you.
          </p>
        </div>
        <Progress done={setup.done} total={setup.total} pct={pct} />
      </div>
      <ol>
        {required.map((s) => <StepRow key={s.id} step={s} next={setup.next?.id === s.id} />)}
      </ol>
      <p className="border-t border-border px-5 pb-1 pt-4 text-xs font-medium text-muted sm:px-6">Optional</p>
      <ol>
        {optional.map((s) => <StepRow key={s.id} step={s} />)}
      </ol>
    </section>
  );
}

function Progress({ done, total, pct }: { done: number; total: number; pct: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm tabular-nums text-muted">{done} of {total} done</span>
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress">
        <div className="h-full rounded-full bg-good" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function HideButton() {
  return (
    <form action={dismissSetup}>
      <button className="rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-text" aria-label="Hide these steps" title="Hide">
        <Icon name="close" className="h-4 w-4" />
      </button>
    </form>
  );
}

/** One step: a check (done) or an empty ring, the title and why, and a button while it's not done. */
function StepRow({ step: s, next = false }: { step: SetupStep; next?: boolean }) {
  return (
    <li className="flex items-center gap-4 border-b border-border px-5 py-3.5 last:border-b-0 sm:px-6">
      {s.done ? (
        <Icon name="checkCircle" className="h-5 w-5 shrink-0 text-good" aria-label="Done" />
      ) : (
        <span className={`h-5 w-5 shrink-0 rounded-full border-2 ${next ? "border-text" : "border-border-strong"}`} aria-label="Not done" />
      )}
      <div className="min-w-0 flex-1">
        <p className={`flex flex-wrap items-center gap-2 text-sm font-medium ${s.done ? "text-muted line-through decoration-border-strong" : ""}`}>
          {s.title}
        </p>
        {!s.done && <p className="mt-0.5 text-sm text-muted">{s.description}</p>}
      </div>
      {s.done ? (
        <span className="text-xs text-good">Done</span>
      ) : (
        <>
          <Link href={s.href} className={`${next ? "btn-primary" : "btn-ghost"} h-8 shrink-0 px-3 text-xs`}>
            {s.cta}
            <Icon name="arrowRight" className="h-3.5 w-3.5" />
          </Link>
        </>
      )}
    </li>
  );
}

/** Suggestions: not setup, just ideas that make matching better. Each can be hidden. */
export function Suggestions({ tips }: { tips: Tip[] }) {
  if (!tips.length) return null;
  return (
    <section className="mb-6" aria-labelledby="tips-title">
      <h2 id="tips-title" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[#f5c26b]">
        <Icon name="sparkle" className="h-4 w-4" />Suggestions
      </h2>
      <ul className="callout-tip divide-y divide-[#f5a524]/15">
        {tips.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-medium">{t.title}</span>
              <span className="block text-muted sm:inline sm:before:content-['·'] sm:before:mx-2">{t.description}</span>
            </p>
            <Link href={t.href} className="btn-ghost h-8 shrink-0 px-3 text-xs">{t.cta}</Link>
            <form action={dismissTip.bind(null, t.id)}>
              <button className="rounded-md p-1.5 text-subtle transition hover:bg-[#f5a524]/10 hover:text-text" aria-label={`Hide: ${t.title}`} title="Hide">
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
