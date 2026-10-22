import type { sourceHealth } from "@/lib/data";
import { Panel } from "./charts";

type Health = Awaited<ReturnType<typeof sourceHealth>>;

/** Table of how each job site behaved over the recent runs. */
export function SourceHealth({ health }: { health: Health }) {
  const { lastRun, sources } = health;
  return (
    <Panel
      className="mt-4"
      title="Job sites"
      action={
        <span className="text-xs text-muted">
          {lastRun
            ? `Last search ${lastRun.startedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
            : "No search has run yet"}
        </span>
      }
    >
      {sources.length > 0 ? (
        <div className="-mx-5 -mb-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-border text-left text-xs text-muted">
                <th className="py-2.5 pl-5 pr-2 font-medium">Site</th>
                <th className="px-2 py-2.5 font-medium">Status</th>
                <th className="py-2.5 pl-2 pr-5 text-right font-medium">Jobs (recent runs)</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => {
                const [label, dot, text] =
                  s.failed === 0 ? ["Working", "bg-good", "text-good"]
                  : s.failed < s.runs ? ["Sometimes blocked", "bg-warn", "text-warn"]
                  : ["Blocked", "bg-bad", "text-bad"];
                return (
                  <tr key={s.source} className="border-b border-border align-top last:border-b-0">
                    <td className="py-2.5 pl-5 pr-2 font-medium">
                      {s.name}
                      {s.name.toLowerCase() !== s.source && <span className="font-normal text-muted"> · {s.source}</span>}
                    </td>
                    <td className="px-2 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 ${text}`}>
                        <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
                        {label}
                      </span>
                      {s.lastError && <p className="mt-1 max-w-md truncate text-xs text-muted" title={s.lastError}>{s.lastError}</p>}
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-right tabular-nums">{s.jobs}</td>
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
