"use client";

/**
 * /join/<code> — a sales rep's public link.
 *
 * Owner's decision (Nov 27): the signup is captured at signup, not at payment, so
 * this page's only job is to carry the code into the signup form. It is public:
 * no session, no owner-only route, no invented resolver for the rep's name.
 */

import React, { useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Stars } from "lucide-react";
import { BrandedGlobe } from "@/components/BrandedGlobe";

export default function JoinPage() {
  const params = useParams();
  const router = useRouter();

  const raw = Array.isArray(params?.code) ? params.code[0] : params?.code;
  const code = typeof raw === "string" ? raw.trim() : "";

  // A link with no code in it is not a rep link — send her to the normal signup.
  useEffect(() => {
    if (!code) router.replace("/onboarding");
  }, [code, router]);

  if (!code) {
    return (
      <div className="min-h-screen bg-theme-surface flex items-center justify-center">
        <Stars className="w-8 h-8 text-primary animate-pulse" />
      </div>
    );
  }

  const href = `/onboarding?mode=signup&referralCode=${encodeURIComponent(code)}`;

  return (
    <div className="min-h-screen bg-theme-surface flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md flex flex-col items-center text-center gap-8">
        <BrandedGlobe size="2xl" />

        <div className="space-y-4">
          <h1 className="text-2xl md:text-3xl font-black text-theme-gradient tracking-tight uppercase italic">
            EmpireLaunch AI
          </h1>
          <p className="text-muted-foreground text-xs md:text-sm font-medium italic">
            The AI business partner that launches and grows your digital empire — content, research and
            sales tracking, automated.
          </p>
        </div>

        <Link
          href={href}
          className="w-full bg-theme-gradient text-slate-900 py-5 rounded-2xl font-black text-sm uppercase tracking-[0.1em] hover:bg-white transition-all shadow-xl flex items-center justify-center gap-2 group border-none"
        >
          Continue
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </Link>
      </div>
    </div>
  );
}
