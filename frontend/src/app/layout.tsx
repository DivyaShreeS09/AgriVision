"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import "./globals.css";
import "./workspace.css";
import { MotionConfig } from "framer-motion";
import Sidebar from "../components/layout/Sidebar";
import Navbar from "../components/layout/Navbar";
import { ThemeProvider } from "../components/providers/ThemeProvider";
import PageTransition from "../components/providers/PageTransition";
import { useLanguage } from "../components/providers/Language";
import { SessionProvider } from "../components/providers/Session";
import WorkspaceGate from "../components/WorkspaceGate";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  const { text } = useLanguage();
  const isAuthPage = [
    "/",
    "/login",
    "/register",
    "/verify-email",
    "/forgot-password",
    "/reset-password",
  ].includes(pathname);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* The site works without it. */
      });
  }, []);
  useEffect(() => {
    // Wakes the free-tier services while the visitor is still reading or signing in.
    fetch("/api/health").catch(() => {
      /* Each page reports its own connection problems. */
    });
  }, []);
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (!window.location.hash) main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>AgriVision · Agricultural intelligence for Tamil Nadu</title>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="icon" href="/brand/favicon.png" type="image/png" sizes="96x96" />
        <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
        <meta property="og:title" content="AgriVision" />
        <meta property="og:description" content="Beyond the field. Ahead of the future." />
        <meta property="og:image" content="https://agrivision-tn.vercel.app/brand/landscape-dark.webp" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#faf9f3" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#061810" />
        <meta
          name="description"
          content="Field observations, climate information and market reports for Tamil Nadu agriculture."
        />
      </head>
      <body className="bg-background text-foreground min-h-screen">
        <MotionConfig reducedMotion="user">
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
            <a href="#main-content" className="vision-skip">
              {text("Skip to content", "உள்ளடக்கத்திற்குச் செல்லவும்")}
            </a>
            {isAuthPage ? (
              <main ref={main} id="main-content" tabIndex={-1} className="min-h-screen w-full">
                {children}
              </main>
            ) : (
              <SessionProvider>
                <div className="as-shell flex z-0 relative">
                  <Sidebar />
                  <div className="flex-1 min-w-0 lg:pl-64 min-h-screen relative flex flex-col">
                    <Navbar />
                    <main
                      ref={main}
                      id="main-content"
                      tabIndex={-1}
                      className="flex-1 min-w-0 w-full max-w-[1800px] mx-auto px-4 pb-10 pt-20 md:px-6 xl:px-10"
                    >
                      <PageTransition>
                        <WorkspaceGate>{children}</WorkspaceGate>
                      </PageTransition>
                    </main>
                  </div>
                </div>
              </SessionProvider>
            )}
          </ThemeProvider>
        </MotionConfig>
      </body>
    </html>
  );
}
