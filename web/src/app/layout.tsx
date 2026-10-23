import type { Metadata } from "next";
import { Geist, Geist_Mono, Ubuntu_Mono, Ubuntu_Sans } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Linux theme: Ubuntu for window chrome, Ubuntu Mono for terminal text
const ubuntuSans = Ubuntu_Sans({ variable: "--font-ubuntu-sans", subsets: ["latin"] });
const ubuntuMono = Ubuntu_Mono({ variable: "--font-ubuntu-mono", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Job Radar",
  description: "Your personal job-hunting bot: matched jobs, HR contacts and alerts.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${ubuntuSans.variable} ${ubuntuMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
