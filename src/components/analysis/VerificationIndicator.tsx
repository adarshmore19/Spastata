import { ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import type { VerificationStatus } from '@/lib/types';

interface VerificationIndicatorProps {
  status: VerificationStatus;
}

export function VerificationIndicator({ status }: VerificationIndicatorProps) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 font-mono-meta text-[11px] font-medium text-[var(--status-confirmed-fg)]">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Verified quote</span>
      </span>
    );
  }

  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 font-mono-meta text-[11px] font-medium text-[var(--status-danger-fg)]">
        <ShieldX className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Quote mismatch</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 font-mono-meta text-[11px] font-medium text-[var(--status-unclear-fg)]">
      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Unverified</span>
    </span>
  );
}
