import { useState, useEffect, type MouseEvent } from "react";
import { ShieldCheck, ShieldAlert, Shield, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { verifyDownloadHash, type VerificationResult } from "@/services/downloadService";
import { cn } from "@/lib/utils";

interface HashVerificationBadgeProps {
  downloadId: string;
  checksum?: string;
  algorithm?: string;
  verified?: boolean;
  onVerified?: (res: VerificationResult) => void;
  className?: string;
}

export function HashVerificationBadge({
  downloadId,
  checksum,
  algorithm = "sha256",
  verified,
  onVerified,
  className,
}: HashVerificationBadgeProps) {
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState<{
    verified?: boolean;
    computed?: string;
    error?: string;
  }>({
    verified,
  });

  useEffect(() => {
    setState((prev) => ({ ...prev, verified }));
  }, [verified]);

  const handleVerify = async (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (loading) return;

    setLoading(true);
    try {
      const res = await verifyDownloadHash(downloadId, algorithm, checksum);
      setState({
        verified: res.matches,
        computed: res.computed,
      });
      onVerified?.(res);
    } catch (err: any) {
      setState({
        error: err?.message || "Verification failed",
      });
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Badge variant="secondary" className={cn("gap-1 text-xs py-0.5", className)}>
        <Loader2 className="h-3 w-3 animate-spin text-primary" />
        <span>Verifying {algorithm.toUpperCase()}...</span>
      </Badge>
    );
  }

  if (state.verified === true) {
    return (
      <Badge
        variant="success"
        className={cn("gap-1 text-xs py-0.5 font-medium cursor-default", className)}
        title={checksum ? `Verified ${algorithm.toUpperCase()}: ${checksum}` : "Integrity verified"}
      >
        <ShieldCheck className="h-3.5 w-3.5" />
        <span>Verified</span>
      </Badge>
    );
  }

  if (state.verified === false && checksum) {
    return (
      <Badge
        variant="danger"
        className={cn("gap-1 text-xs py-0.5 font-medium cursor-pointer", className)}
        title={state.computed ? `Expected: ${checksum}\nActual: ${state.computed}` : "Hash mismatch detected!"}
        onClick={handleVerify}
      >
        <ShieldAlert className="h-3.5 w-3.5" />
        <span>Hash Mismatch</span>
      </Badge>
    );
  }

  return (
    <button
      type="button"
      onClick={handleVerify}
      title="Click to calculate and verify cryptographic checksum"
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors border border-border/40",
        className
      )}
    >
      <Shield className="h-3 w-3" />
      <span>Verify Hash</span>
    </button>
  );
}
