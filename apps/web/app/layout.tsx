import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { Motion } from "./motion";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "steel · a vault trading bots can use but never withdraw from",
  description:
    "Non-custodial execution vault on Stellar Soroban testnet. A bot posts XLM collateral and shorts through the vault; composable rules can only tighten its limit.",
};

const theme = `document.documentElement.dataset.theme=localStorage.theme||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={inter.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: theme }}
          type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
          suppressHydrationWarning
        />
      </head>
      <body className="font-sans antialiased">
        <Motion>{children}</Motion>
      </body>
    </html>
  );
}
