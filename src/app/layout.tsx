import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { AiDisclosure } from "@/components/AiDisclosure";
import { DEFAULT_LOCALE } from "@/i18n/config";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return {
    title: t("name"),
    description: t("metaDescription"),
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const t = await getTranslations("app");
  return (
    <html lang={DEFAULT_LOCALE} className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>
          <header className="border-b border-border px-4 py-3">
            <span className="text-lg font-semibold tracking-wide text-primary">{t("name")}</span>
          </header>
          <div className="flex flex-1 flex-col">{children}</div>
          <footer className="border-t border-border px-4 py-3">
            <AiDisclosure />
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
