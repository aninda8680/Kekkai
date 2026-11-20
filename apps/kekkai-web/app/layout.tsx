import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "kekkai | Self-hosted secret vault",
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
      className={`${isDark ? 'dark' : ''} ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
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
