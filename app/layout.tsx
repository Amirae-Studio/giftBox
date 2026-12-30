import type { Metadata } from "next";
import { Fredoka, Schibsted_Grotesk, Spline_Sans_Mono } from "next/font/google";
import "./globals.css";

const body = Schibsted_Grotesk({ variable: "--font-body", subsets: ["latin"] });
const title = Fredoka({ variable: "--font-title", subsets: ["latin"] });
const digits = Spline_Sans_Mono({ variable: "--font-digits", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Giftbox Lab",
  description: "Design a fold-flat gift box, drag your words and stickers into place, and 3D print it in up to four colours.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${title.variable} ${digits.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("giftbox-lab.theme")==="dark")document.documentElement.classList.add("dark")}catch{}' }} />
      </head>
      <body className="h-full">{children}</body>
    </html>
  );
}
