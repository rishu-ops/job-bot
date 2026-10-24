/** The site owner's own links, shown as icons in the top bar. Set in .env; an empty one is hidden. */
export function ownerLinks() {
  return {
    linkedin: process.env.OWNER_LINKEDIN_URL ?? "",
    github: process.env.OWNER_GITHUB_URL ?? "https://github.com/rishu-ops",
    portfolio: process.env.OWNER_PORTFOLIO_URL ?? "https://rishu-portfolio-six.vercel.app",
  };
}

export type OwnerLinks = ReturnType<typeof ownerLinks>;
