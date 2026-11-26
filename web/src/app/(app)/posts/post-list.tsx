"use client";

import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { EmailComposer } from "@/components/email-composer";
import { Icon } from "@/components/icons";
import { scoreClass, type JobRow } from "@/components/job-table";
import { StatusSelect } from "@/components/status-select";
import { timeAgo, POST_SITES, POST_SOURCES } from "@/lib/posts";

type Post = JobRow & { postedAt: string };

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const whatsappLink = (phone: string) => `https://wa.me/91${phone.replace(/\D/g, "").slice(-10)}`;

/** Hiring posts as cards: who posted, where and when, the post text, HR contacts and what to do next. */
export function PostList({ posts, filtered }: { posts: Post[]; filtered: boolean }) {
  return (
    <ul className="space-y-3">
      {posts.map((p) => <PostCard key={p.id} post={p} filtered={filtered} />)}
    </ul>
  );
}

function PostCard({ post, filtered }: { post: Post; filtered: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const j = post.job;
  const link = j.links.find((l) => POST_SOURCES.includes(l.source)) ?? j.links[0];
  const site = POST_SITES.find((s) => s.source === link?.source) ?? POST_SITES[0];
  const siteName = site.id === "x" ? "X" : site.name;
  // "Acme HR (Instagram post)" -> "Acme HR"
  const poster = j.company.replace(/\s*\((?:LinkedIn|X|Instagram|Telegram|Facebook) post\)$/, "").replace(/^\w+ post$/, "") || `${siteName} member`;
  const url = link?.url;
  // the search snippet: the post's first line, then its text (the "Tags:" line is for matching only)
  const lines = (j.description ?? "").replace(/\nTags: [\s\S]*$/, "").trim().split("\n");
  // the first line is often the title again
  const text = (lines[0].trim().toLowerCase() === j.title.trim().toLowerCase() ? lines.slice(1) : lines).join("\n").trim();
  const emails = split(j.emails);
  const phones = split(j.phones);
  const when = new Date(post.postedAt);

  return (
    <li className="card p-4 transition hover:border-border-strong sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold text-text ring-1 ring-border-strong" aria-hidden>
          {poster[0]?.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{poster}</p>
          <p className="text-xs text-muted">
            <time dateTime={post.postedAt} title={when.toLocaleString("en-IN")} suppressHydrationWarning>
              {timeAgo(when)}
            </time>
            {j.location && <> · {j.location}</>}
          </p>
        </div>
        {!filtered && (
          <span className={`shrink-0 text-sm font-semibold tabular-nums ${scoreClass(post.score)}`} title="Match score">
            {post.score}<span className="text-xs font-normal text-muted">%</span>
          </span>
        )}
      </div>

      <h2 className="mt-3 font-medium">{j.title}</h2>
      {filtered && <p className="mt-1 text-xs text-warn">Filtered out: {post.reason}</p>}

      {text && (
        <div className="mt-2">
          <p className={`whitespace-pre-line text-sm leading-relaxed text-text/85 ${expanded ? "" : "line-clamp-4"}`}>{text}</p>
          {text.length > 280 && (
            <button type="button" onClick={() => setExpanded(!expanded)} className="mt-1 text-xs text-accent hover:underline">
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      )}

      {post.flags.length > 0 && (
        <ul className="mt-3 space-y-1">
          {post.flags.map((f) => (
            <li key={f} className="flex gap-1.5 rounded-md bg-warn-soft px-2.5 py-1.5 text-xs text-warn">
              <span aria-hidden>▲</span>
              <span><span className="sr-only">Warning: </span>{f}</span>
            </li>
          ))}
        </ul>
      )}

      {(emails.length > 0 || phones.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {emails.map((e) => (
            <span key={e} className="inline-flex items-center gap-2">
              <a href={`mailto:${e}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
                <Icon name="mail" className="h-3.5 w-3.5" />{e}
              </a>
              <CopyButton text={e} />
            </span>
          ))}
          {phones.map((ph) => (
            <span key={ph} className="inline-flex items-center gap-2">
              <a href={`tel:${ph}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
                <Icon name="phone" className="h-3.5 w-3.5" />{ph}
              </a>
              <CopyButton text={ph} />
              <a href={whatsappLink(ph)} target="_blank" rel="noreferrer" className="text-accent hover:underline">WhatsApp</a>
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3">
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="btn-primary px-3 py-1.5 text-xs">
            Open post on {siteName}
            <Icon name="external" className="h-3.5 w-3.5" />
          </a>
        )}
        <StatusSelect id={post.id} status={post.status} />
      </div>
      {emails.length > 0 && (
        <div className="mt-3">
          <EmailComposer userJobId={post.id} emailedAt={post.emailedAt} emailedTo={post.emailedTo} />
        </div>
      )}
    </li>
  );
}
