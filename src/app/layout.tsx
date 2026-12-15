import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { DocViewerProvider } from "@/components/common/doc-viewer";
import { DuplicateHost } from "@/components/common/duplicate-host";
import { SwRegister } from "@/components/common/sw-register";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const jbmono = JetBrains_Mono({ variable: "--font-jbmono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Trucking ERP",
  description: "Dispatch, fleet, settlements and accounting for trucking companies",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Trucking ERP", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b1220" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${jbmono.variable}`}>
      <body className="antialiased">
        <DocViewerProvider>
          {children}
          <DuplicateHost />
          <SwRegister />
        </DocViewerProvider>
        <Toaster richColors theme="dark" position="top-right" />
      </body>
    </html>
  );
}
