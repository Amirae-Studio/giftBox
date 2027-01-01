import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Spline_Sans_Mono } from "next/font/google";
import "./globals.css";

const body = Plus_Jakarta_Sans({ variable: "--font-body", subsets: ["latin"] });
const digits = Spline_Sans_Mono({ variable: "--font-digits", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Giftbox Studio",
  description: "Design a fold-flat gift box, drape patterns, place words and stickers on every face, and 3D print it in up to four colours.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${digits.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("giftbox-lab.theme")==="dark")document.documentElement.classList.add("dark")}catch{}' }} />
      </head>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
