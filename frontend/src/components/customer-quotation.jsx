"use client";

import { useEffect, useState } from "react";
import { EstimatorIcon } from "@/components/estimator-icon";
import { api } from "@/lib/api";

const descriptions = {
  delivered: "Your quotation PDF was delivered to WhatsApp.",
  failed: "We couldn’t send your quotation on WhatsApp.",
  unknown: "We couldn’t confirm WhatsApp delivery.",
  not_configured: "WhatsApp delivery is unavailable for this estimate.",
};

export function CustomerQuotation({ enquiryId }) {
  const [status, setStatus] = useState(null);
  const path = `/enquiries/${encodeURIComponent(enquiryId)}/quotation`;
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let polls = 0;
    async function refresh() {
      try {
        const result = await api(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setStatus(result.status);
        polls++;
        if (!Object.hasOwn(descriptions, result.status) && polls < 24) timer = setTimeout(refresh, 5000);
      } catch {
        if (!controller.signal.aborted) setStatus("unknown");
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path]);
  return <section className="customer-quotation" aria-labelledby="customer-quotation-title">
    <span className="quotation-mark"><EstimatorIcon name="document" size={22} /></span>
    <div className="quotation-copy">
      <h3 id="customer-quotation-title">Your quotation</h3>
      <p role="status">{descriptions[status] ?? "Your PDF will be sent to WhatsApp shortly."}</p>
    </div>
  </section>;
}
