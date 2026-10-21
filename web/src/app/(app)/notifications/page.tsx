import QRCode from "qrcode";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CopyButton } from "@/components/copy-button";
import { PageHeader } from "@/components/page-header";
import { disableNtfy, enableNtfy, newNtfyTopic } from "./actions";
import { TestButton } from "./test-button";

export default async function NotificationsPage() {
  const user = await requireUser();
  const ntfy = await db.notificationChannel.findUnique({ where: { userId_type: { userId: user.id, type: "ntfy" } } });
  const topic = (ntfy?.config as { topic?: string } | null)?.topic;
  const on = !!ntfy?.enabled && !!topic;
  const url = topic ? `https://ntfy.sh/${topic}` : "";
  const qr = url ? await QRCode.toDataURL(url, { margin: 1, width: 220 }) : "";

  return (
    <>
      <PageHeader title="Notifications" description="Where the bot sends new jobs." />

      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium">Phone notifications (ntfy)</h2>
            <p className="mt-0.5 text-sm text-muted">
              Free app, no account. Each job arrives as a notification with Apply and Email HR buttons.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${on ? "bg-good-soft text-good" : "bg-surface-2 text-muted"}`}
          >
            {on ? "On" : "Off"}
          </span>
        </div>

        {!on ? (
          <form action={enableNtfy} className="mt-4">
            <button className="btn-primary">Turn on phone notifications</button>
          </form>
        ) : (
          <div className="mt-5 grid gap-6 md:grid-cols-[220px_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
            <img src={qr} alt="QR code to subscribe in the ntfy app" width={220} height={220}
              className="rounded-lg border border-border bg-white" />
            <div>
              <ol className="list-decimal space-y-2 pl-5 text-sm">
                <li>Install <b>ntfy</b> from the Play Store or App Store.</li>
                <li>
                  Tap <b>+</b> and enter this topic name (or scan the QR code):
                  <div className="mt-2 flex items-center gap-2">
                    <code className="rounded-md bg-surface-2 px-2 py-1 font-mono text-sm">{topic}</code>
                    <CopyButton text={topic!} />
                  </div>
                </li>
                <li>Tap <b>Subscribe</b> and allow notifications.</li>
              </ol>
              <p className="hint mt-3">Keep the topic name private: anyone who knows it can read your alerts.</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <TestButton />
                <form action={newNtfyTopic}>
                  <button className="btn-ghost">New topic name</button>
                </form>
                <form action={disableNtfy}>
                  <button className="btn-ghost text-bad">Turn off</button>
                </form>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="card mt-5 p-5 opacity-70">
        <h2 className="font-medium">Telegram &amp; email</h2>
        <p className="mt-0.5 text-sm text-muted">Coming in the next phase.</p>
      </section>
    </>
  );
}
