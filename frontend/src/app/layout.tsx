import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SmartWaste AI | Environmental & Spatial Waste Intelligence",
  description:
    "Full-stack waste fill-level telemetry analytics, Haversine DBSCAN spatial clustering, and explainable hotspot prioritization.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#04080f] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
