"use client";

/** /join with no code is not a rep link — send her to the normal signup. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Stars } from "lucide-react";

export default function JoinWithoutCode() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/onboarding");
  }, [router]);

  return (
    <div className="min-h-screen bg-theme-surface flex items-center justify-center">
      <Stars className="w-8 h-8 text-primary animate-pulse" />
    </div>
  );
}
