import type { Metadata } from "next";
import "@fontsource-variable/inter/index.css";
import "@fontsource/dm-mono/latin-400.css";
import "./style.css";

export const metadata: Metadata = {
  title: "Fee statement · PayTag Batch",
  description: "Inspect three settled USDC batches and their tagged invoice allocations on Stellar Testnet.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
