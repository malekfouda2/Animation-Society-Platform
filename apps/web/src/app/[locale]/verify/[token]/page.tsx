import type { Metadata } from "next";
import { VerifyCard } from "@/components/membership/VerifyCard";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";

type Params = Promise<{ locale: string; token: string }>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return {
    title: getDictionary(await resolveLocale(params)).members.verify.title,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/** Public page behind the card's QR code. The browser asks the API, so rate limits see the real visitor. */
export default async function VerifyPage({ params }: { params: Params }) {
  const locale = await resolveLocale(params);
  const { token } = await params;
  return <VerifyCard locale={locale} dict={getDictionary(locale).members} token={token} />;
}
