import type { Metadata } from "next";
import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { cookies } from "next/headers";
import "./globals.css";

const geistSans = GeistSans;
const geistMono = GeistMono;
const tomorrow = localFont({
  src: [
    { path: "./fonts/Tomorrow-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/Tomorrow-Medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/Tomorrow-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/Tomorrow-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-tomorrow",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cloak | Self-hosted secret vault",
  description: "An encrypted secret vault that keeps values out of .env files and off disk.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const cookieTheme = cookieStore.get('cloak_theme')?.value;
  const isDark = cookieTheme !== 'light';

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${isDark ? 'dark' : ''} ${geistSans.variable} ${geistMono.variable} ${tomorrow.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function() {
              try {
                var saved = localStorage.getItem('cloak_theme') || localStorage.getItem('theme');
                if (!saved) {
                  var m = document.cookie.match(/(?:^|; )cloak_theme=([^;]+)/);
                  if (m) saved = m[1];
                }
                var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                var shouldUseDark = saved === 'dark' || (!saved && prefersDark) || saved === null;
                if (shouldUseDark) {
                  document.documentElement.classList.add('dark');
                  document.documentElement.setAttribute('data-theme', 'dark');
                } else {
                  document.documentElement.classList.remove('dark');
                  document.documentElement.setAttribute('data-theme', 'light');
                }
              } catch (e) {}
            })();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
