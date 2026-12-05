"use client";

/**
 * The one line a client whose plan is not active reads, and the button that
 * takes them somewhere real. Nothing else: no price, no charge, no plan names.
 * Rendered by the Studio page from `planGate` — see src/lib/planGate.ts.
 */

import React from 'react';
import { CreditCard } from 'lucide-react';
import type { PlanBlock } from '@/lib/planGate';

export function PlanInactiveNotice({ block }: { block: PlanBlock | null }) {
  if (!block) return null;
  return (
    <div
      data-testid="plan-inactive-notice"
      className="bg-theme-surface border-2 border-theme rounded-[24px] md:rounded-[28px] p-5 md:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:justify-between"
    >
      <p className="text-sm md:text-base font-bold text-foreground/80 leading-relaxed">
        {block.message}
      </p>
      <a
        href={block.paymentLink}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-black text-xs uppercase tracking-widest hover:scale-[1.02] active:scale-95 transition-all whitespace-nowrap"
      >
        <CreditCard size={14} />
        Activate plan
      </a>
    </div>
  );
}

export default PlanInactiveNotice;
