import type { Metadata } from "next";
import { Ubuntu_Mono, Ubuntu_Sans } from "next/font/google";
import "./globals.css";

// Linux theme: Ubuntu Sans for text, Ubuntu Mono for headings, labels and numbers
const ubuntuSans = Ubuntu_Sans({ variable: "--font-ubuntu-sans", subsets: ["latin"] });
const ubuntuMono = Ubuntu_Mono({ variable: "--font-ubuntu-mono", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Job Radar",
  description: "Your personal job-hunting bot: matched jobs, HR contacts and alerts.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${ubuntuSans.variable} ${ubuntuMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
