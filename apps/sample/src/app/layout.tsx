import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTrailRecorder } from "@/navigation/components/page-trail-recorder";
import { NoticeHost } from "@/shell/components/notice-host";
import { SideMenu } from "@/shell/components/side-menu";
import { TopBar } from "@/shell/components/top-bar";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Fernleaf Goods", template: "%s | Fernleaf Goods" },
  description: "The back office of a made-up shop, for trying Pinpoint.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <div className="flex min-h-screen">
          <SideMenu />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
          </div>
        </div>
        <NoticeHost />
        <PageTrailRecorder />
      </body>
    </html>
  );
}
