import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaratApp } from "../../components/CaratApp";
import { verifiedChain } from "../../lib/chain";

// Not linked from the navbar or the footer, and kept out of search results until it is announced.
export const metadata: Metadata = {
  title: "Carat",
  robots: { index: false, follow: false },
};

export default function CaratPage() {
  // A deployment without the Carat service has no Carat page.
  if (!process.env.CARAT_API_URL) notFound();
  // Carat pays on mainnet, whatever chain the markets of this deployment use.
  return <CaratApp chain={verifiedChain("mainnet")} />;
}
