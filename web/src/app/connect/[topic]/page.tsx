import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Logo } from "@/components/icons";
import { TOPIC, ntfyLinks } from "@/lib/ntfy";
import { Connect } from "./connect";

export const metadata: Metadata = { title: "Connect your phone · Job Radar", robots: { index: false } };

/** Opened by scanning the QR code on the Notifications page, on the phone. No sign-in: the topic in the
 *  link is the secret, and this page only helps the phone subscribe to it. */
export default async function ConnectPage({ params }: PageProps<"/connect/[topic]">) {
  const { topic } = await params;
  if (!TOPIC.test(topic)) notFound();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
      <div className="flex items-center gap-2.5">
        <Logo />
        <span className="text-sm font-semibold">Job Radar</span>
      </div>
      <div className="flex flex-1 flex-col justify-center py-10">
        <Connect topic={topic} links={ntfyLinks(topic)} />
      </div>
    </main>
  );
}
