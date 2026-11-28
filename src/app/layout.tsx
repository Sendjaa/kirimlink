import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// Menggunakan Plus Jakarta Sans untuk keterbacaan UI modern yang bersih
const jakartaSans = Plus_Jakarta_Sans({
variable: "--font-geist-sans",
subsets: ["latin"],
weight: ["400", "500", "600", "700"],
});

// Menggunakan JetBrains Mono untuk token, regex, dan Media ID
const jetbrainsMono = JetBrains_Mono({
variable: "--font-geist-mono",
subsets: ["latin"],
weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
title: "KirimLink — Otomatisasi Komentar & Instagram Direct",
description:
"Kelola balasan otomatis komentar Instagram, DM masuk, Story Mention, Carousel Produk, dan Follow Gate dalam satu dashboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body
        className={`${jakartaSans.variable} ${jetbrainsMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}