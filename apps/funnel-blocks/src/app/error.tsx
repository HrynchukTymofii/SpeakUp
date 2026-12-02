"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/funnel/ErrorScreen";
import { services } from "@/services";

/** Any crash inside a page: report it, keep the answers, offer to try again or start over. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    services.monitoring.captureException(error, { boundary: "app/error" });
  }, [error]);
  return <ErrorScreen onRetry={retry} />;
}
