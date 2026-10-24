import QRCode from "qrcode";
import Link from "next/link";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/settings";
import { disableNtfy, enableNtfy, newNtfyTopic } from "./actions";
import { AlertsForm } from "./alerts-form";
import { TestButton } from "./test-button";

export default async function NotificationsPage() {
  const user = await requireUser();
  const [ntfy, profile] = await Promise.all([
    db.notificationChannel.findUnique({ where: { userId_type: { userId: user.id, type: "ntfy" } } }),
    db.profile.findUnique({ where: { userId: user.id }, select: { minScore: true, maxJobsPerAlert: true, paused: true } }),
  ]);
  const topic = (ntfy?.config as { topic?: string } | null)?.topic;
  const on = !!ntfy?.enabled && !!topic;
  // The QR opens our connect page on the phone: it opens ntfy and subscribes (Android) or helps install it
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
  const connect = topic ? `/connect/${topic}` : "";
  const url = topic ? `${h.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}${connect}` : "";
  const qr = url ? await QRCode.toDataURL(url, { margin: 1, width: 220 }) : "";

  return (
    <>
      <PageHeader title="Notifications" description="Where the bot sends new jobs." />

      <div className="max-w-5xl">
        <Section id="phone" title="Phone notifications"
          description="New matches arrive on your phone with Apply and Email HR buttons."
          info="ntfy is a free app that shows messages sent to a “topic”, a private name only you know. No account or phone number needed. After each search the bot sends your new matches there."
          action={<span className={`inline-flex items-center gap-1.5 text-sm ${on ? "text-good" : "text-muted"}`}>
            <span className={`h-2 w-2 rounded-full ${on ? "bg-good" : "bg-border-strong"}`} />{on ? "On" : "Off"}</span>}>
          {!on ? (
            <form action={enableNtfy}>
              <button className="btn-primary">Turn on phone notifications</button>
            </form>
          ) : (
            <div className="grid gap-8 sm:grid-cols-[180px_minmax(0,1fr)]">
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
                <img src={qr} alt="QR code that opens your ntfy topic" width={180} height={180} className="rounded-md bg-white p-1.5" />
                <figcaption className="mt-2 w-[180px] text-xs leading-relaxed text-muted">
                  {local
                    ? "This points to your computer (localhost), which a phone can't open. It works on the live site."
                    : "Scan with your phone camera. Android opens ntfy and subscribes you, or takes you to install it."}
                </figcaption>
              </figure>
              <div className="min-w-0">
                <Link href={connect} className="btn-primary mb-5 sm:hidden">
                  <Icon name="bell" className="h-4 w-4" />Connect ntfy on this phone
                </Link>
                <ol className="space-y-3 text-sm">
                  <li className="flex gap-3"><span className="w-4 shrink-0 text-muted">1.</span><span>Install <b>ntfy</b> from the Play Store or App Store.</span></li>
                  <li className="flex gap-3"><span className="w-4 shrink-0 text-muted">2.</span>
                    <span className="min-w-0">Tap <b>+</b> and enter this topic name, or scan the code:
                      <span className="mt-2 flex items-center gap-3">
                        <code className="truncate rounded-md bg-surface-2 px-2 py-1 font-mono text-sm">{topic}</code>
                        <CopyButton text={topic!} />
                      </span>
                    </span>
                  </li>
                  <li className="flex gap-3"><span className="w-4 shrink-0 text-muted">3.</span><span>Tap <b>Subscribe</b> and allow notifications.</span></li>
                </ol>
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  <TestButton />
                  <form action={newNtfyTopic}>
                    <button className="btn-ghost">New topic name</button>
                  </form>
                  <form action={disableNtfy}>
                    <button className="h-9 rounded-md px-3 text-sm font-medium text-muted transition hover:bg-bad-soft hover:text-bad">Turn off</button>
                  </form>
                </div>
                <p className="mt-4 flex items-center text-sm text-muted">Keep the topic name private: anyone who knows it can read your alerts.
                  <InfoTip>If you think someone else has it, click New topic name and subscribe to the new one in the app.</InfoTip></p>
              </div>
            </div>
          )}
        </Section>

        {profile && <AlertsForm initial={profile} />}
      </div>
    </>
  );
}
