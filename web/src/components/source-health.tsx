import type { sourceHealth } from "@/lib/data";
import { Panel } from "./charts";

type Health = Awaited<ReturnType<typeof sourceHealth>>;

/** Table of how each job site behaved over the recent runs, with systemd-style [  OK  ] / [ WARN ] / [FAILED] tags. */
export function SourceHealth({ health }: { health: Health }) {
  const { lastRun, sources } = health;
  return (
    <Panel
      className="mt-4"
      title="Job sites"
      flush={sources.length > 0}
      action={
        <span className="font-mono text-xs text-muted">
          {lastRun
            ? `Last search ${lastRun.startedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
            : "No search has run yet"}
        </span>
      }
    >
      {sources.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left font-mono text-xs text-muted">
                <th className="py-2.5 pl-4 pr-2 font-normal">Site</th>
                <th className="px-2 py-2.5 font-normal">Status</th>
                <th className="py-2.5 pl-2 pr-4 text-right font-normal">Jobs<span className="hidden sm:inline"> (recent runs)</span></th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => {
                const [label, tag, text] =
                  s.failed === 0 ? ["Working", "  OK  ", "text-good"]
                  : s.failed < s.runs ? ["Sometimes blocked", " WARN ", "text-warn"]
                  : ["Blocked", "FAILED", "text-bad"];
                return (
                  <tr key={s.source} className="border-b border-border align-top last:border-b-0">
                    <td className="py-2.5 pl-4 pr-2 font-medium">
                      {s.name}
                      {s.name.toLowerCase() !== s.source && <span className="font-normal text-muted"> · {s.source}</span>}
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="font-mono">
                        <span className="whitespace-pre" aria-hidden>[<span className={text}>{tag}</span>] </span>
                        <span className="sr-only sm:not-sr-only">{label}</span>
                      </span>
                      {s.lastError && <p className="mt-1 max-w-48 truncate text-xs text-muted sm:max-w-md" title={s.lastError}>{s.lastError}</p>}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums">{s.jobs}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted">{lastRun ? "No per-site results recorded in recent runs." : "Site results appear after the first search run."}</p>
      )}
    </Panel>
  );
}
