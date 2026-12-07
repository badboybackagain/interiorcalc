"use client";

import Link from "next/link";

const sectionId = "estimator-workflow";

export function EstimatorJumpLink(props) {
  return <Link {...props} href={`/calculator#${sectionId}`} onNavigate={event => {
    const section = document.getElementById(sectionId);
    if (!section) return;

    event.preventDefault();
    const { pathname, search, hash } = window.location;
    if (hash) window.history.replaceState(window.history.state, "", pathname + search);
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start" });
  }} />;
}
