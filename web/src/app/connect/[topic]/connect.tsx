"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icons";
import { NTFY_APPS, type ntfyLinks } from "@/lib/ntfy";

type Platform = "android" | "ios" | "other";

const detect = (): Platform => {
  const ua = navigator.userAgent;
  return /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "other";
};
const noSubscribe = () => () => {};

/** Android: opens ntfy and subscribes, or the Play Store when it isn't installed (tried once on load,
 *  and from the button). iPhone: the ntfy app has no subscribe links, so App Store + the topic to paste. */
export function Connect({ topic, links }: { topic: string; links: ReturnType<typeof ntfyLinks> }) {
  // null while rendering on the server; the phone's platform once in the browser
  const platform = useSyncExternalStore<Platform | null>(noSubscribe, detect, () => null);

  useEffect(() => {
    if (platform === "android") window.location.href = links.androidIntent;
  }, [platform, links.androidIntent]);

  if (platform === "android") {
    return (
      <Shell title="Opening ntfy…" text="If ntfy is installed it opens and subscribes you. If not, install it from the Play Store, then come back here and tap Connect.">
        <a href={links.androidIntent} className="btn-primary h-11 w-full text-[15px]">
          <Icon name="bell" className="h-4 w-4" />Connect ntfy
        </a>
        <a href={NTFY_APPS.android} className="btn-ghost h-11 w-full">Get ntfy on Google Play</a>
        <Topic topic={topic} hint="Didn't work? Open ntfy, tap +, and paste this topic." />
      </Shell>
    );
  }

  if (platform === "ios") {
    return (
      <Shell title="Get alerts on your iPhone" text="Install ntfy, then add your topic. It takes a minute.">
        <ol className="space-y-3 text-sm">
          <li className="flex gap-3"><span className="w-4 shrink-0 text-muted">1.</span>
            <span>Install <b>ntfy</b> from the App Store.</span></li>
          <li className="flex gap-3"><span className="w-4 shrink-0 text-muted">2.</span>
            <span>Copy your topic below.</span></li>
          <li className="flex gap-3"><span className="w-4 shrink-0 text-muted">3.</span>
            <span>In ntfy, tap <b>+</b>, paste the topic and tap <b>Subscribe</b>.</span></li>
        </ol>
        <a href={NTFY_APPS.ios} className="btn-primary h-11 w-full text-[15px]">Get ntfy on the App Store</a>
        <Topic topic={topic} />
      </Shell>
    );
  }

  return (
    <Shell title="Open this on your phone" text="Scan the QR code on the Notifications page with your phone's camera. On Android it opens ntfy and subscribes you.">
      <Topic topic={topic} hint="Or add this topic in the ntfy app yourself." />
      <a href={links.web} className="btn-ghost h-11 w-full">Open the topic on ntfy.sh</a>
    </Shell>
  );
}

function Shell({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
      <div className="mt-8 flex flex-col gap-3">{children}</div>
    </div>
  );
}

function Topic({ topic, hint }: { topic: string; hint?: string }) {
  return (
    <div className="mt-3">
      {hint && <p className="mb-2 text-xs text-muted">{hint}</p>}
      <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2.5">
        <code className="truncate font-mono text-sm">{topic}</code>
        <CopyButton text={topic} />
      </div>
    </div>
  );
}
