"use client";

import { useEffect, useState } from "react";
import { EstimatorIcon } from "@/components/estimator-icon";
import { api } from "@/lib/api";

const descriptions = {
  pending_generation: "Preparing your quotation PDF.",
  generated: "Your quotation is ready. Checking WhatsApp delivery.",
  pending_upload: "Your quotation is ready. We’re preparing it for WhatsApp.",
  uploaded: "Your quotation is ready. We’re preparing it for WhatsApp.",
  pending_delivery: "Your quotation is ready. WhatsApp delivery is pending.",
  accepted: "Your quotation has been queued for WhatsApp delivery.",
  delivered: "Your quotation has been delivered to WhatsApp.",
  failed: "We couldn’t send your quotation on WhatsApp.",
  unknown: "We couldn’t confirm WhatsApp delivery.",
  not_configured: "WhatsApp delivery is unavailable for this estimate.",
};
const terminal = new Set(["delivered", "failed", "unknown", "not_configured"]);

export function CustomerQuotation({ enquiryId }) {
  const [state, setState] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const path = `/enquiries/${encodeURIComponent(enquiryId)}/quotation`;
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let polls = 0;
    async function refresh() {
      try {
        const result = await api(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setState(result);
        polls++;
        if (!terminal.has(result.status) && polls < 24) timer = setTimeout(refresh, 5000);
      } catch (error) { if (!controller.signal.aborted) setState(current => ({ ...current, error: error.status || 503 })); }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, attempt]);
  return <section className="customer-quotation" aria-labelledby="customer-quotation-title">
    <span className="quotation-mark"><EstimatorIcon name="document" size={22} /></span>
    <div className="quotation-copy">
      <h3 id="customer-quotation-title">Your quotation</h3>
      <p role="status">{state?.error ? "WhatsApp delivery status is unavailable. Your estimate is still saved."
        : descriptions[state?.status] ?? descriptions.pending_generation}</p>
      {state && state.status !== "delivered" && <button className="quotation-refresh" type="button"
        onClick={() => setAttempt(value => value + 1)}>Refresh status</button>}
    </div>
  </section>;
}
