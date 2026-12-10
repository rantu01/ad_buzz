import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import SettingsProvider from "./Component/Settings/SettingsProvider";
import AuthProvider from "./Component/Auth/AuthProvider";
import QueryProvider from "./Component/QueryProvider";
import CentralCallProvider from "./Component/Chat/CentralCallProvider";
import ChatMediaProvider from "./Component/Chat/ChatMediaLightbox";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "Adsbuzz Portal",
  description: "Adsbuzz - Ad Account Management Platform",
  icons: { icon: "/favicon.png" },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <SettingsProvider>
          <AuthProvider>
            <QueryProvider>
              <ChatMediaProvider>
                <CentralCallProvider>{children}</CentralCallProvider>
              </ChatMediaProvider>
            </QueryProvider>
          </AuthProvider>
        </SettingsProvider>
      </body>
    </html>
  );
}
