/** The email as HR would open it in Gmail: light reading pane, sender row, attachment card, Reply / Forward. */
export function GmailPreview({ fromName, fromEmail, to, subject, body, resumeName }: {
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  body: string;
  /** the resume file name, or null when none is uploaded */
  resumeName: string | null;
}) {
  const ext = resumeName?.split(".").pop()?.toUpperCase() ?? "PDF";
  return (
    <div className="overflow-hidden rounded-2xl bg-white text-[#202124] shadow-sm"
      style={{ fontFamily: "'Google Sans', Roboto, Arial, sans-serif" }}>
      <div className="flex items-start gap-3 px-4 pt-5 sm:px-6">
        <h3 className="min-w-0 flex-1 text-[22px] leading-7">
          {subject || "(no subject)"}
          <span className="ml-2 inline-block translate-y-[-3px] rounded bg-[#ddd] px-1.5 py-px align-middle text-xs text-[#444]">Inbox</span>
        </h3>
        <div className="hidden gap-1 text-[#444746] sm:flex">
          <G d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z" label="Print" />
          <G d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" label="Open in new window" />
        </div>
      </div>

      <div className="flex items-start gap-3 px-4 pt-5 sm:px-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1a73e8] text-lg font-medium text-white" aria-hidden>
          {(fromName || fromEmail).charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">
            <b className="font-semibold">{fromName}</b> <span className="text-xs text-[#5f6368]">&lt;{fromEmail}&gt;</span>
          </p>
          <p className="flex items-center text-xs text-[#5f6368]">to {to}
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M7 10l5 5 5-5z" /></svg>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-[#5f6368]">
          <span className="mr-1 hidden text-xs sm:inline">10:42 AM (0 minutes ago)</span>
          <G d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z" label="Star" />
          <G d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z" label="Reply" />
          <G d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" label="More" />
        </div>
      </div>

      <p className="whitespace-pre-line px-4 pb-2 pt-5 text-sm leading-[1.6] sm:pl-[76px] sm:pr-6">{body}</p>

      <div className="px-4 pt-3 sm:pl-[76px] sm:pr-6">
        <div className="border-t border-[#e0e0e0] pt-3">
          <p className="mb-3 text-sm font-medium text-[#5f6368]">One attachment</p>
          {resumeName ? (
            <div className="w-44 overflow-hidden rounded-lg border border-[#dadce0]">
              <div className="flex h-24 items-center justify-center bg-[#f1f3f4]">
                <span className="rounded bg-[#ea4335] px-1.5 py-0.5 text-xs font-bold text-white">{ext}</span>
              </div>
              <div className="flex items-center gap-2 bg-[#f1f3f4] px-2.5 py-2 text-xs">
                <span className="rounded-sm bg-[#ea4335] px-1 text-[9px] font-bold leading-4 text-white">{ext}</span>
                <span className="truncate">{resumeName}</span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[#d93025]">No resume uploaded yet. Add one on the Setup tab.</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 px-4 pb-6 pt-6 sm:pl-[76px] sm:pr-6">
        <Pill d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z">Reply</Pill>
        <Pill d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z">Forward</Pill>
      </div>
    </div>
  );
}

/** A Gmail toolbar icon (Material path). */
function G({ d, label }: { d: string; label: string }) {
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-full" title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d={d} /></svg>
    </span>
  );
}

function Pill({ d, children }: { d: string; children: string }) {
  return (
    <span className="inline-flex h-9 items-center gap-2 rounded-full border border-[#747775] px-5 text-sm font-medium text-[#444746]">
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden><path d={d} /></svg>
      {children}
    </span>
  );
}
