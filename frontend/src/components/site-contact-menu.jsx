"use client";

import { useEffect, useRef, useState } from "react";
import { SiteContactDetails } from "@/components/site-contact-details";

export function SiteContactMenu({ contact }) {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismissOutside(event) {
      if (!menu.current?.contains(event.target)) setOpen(false);
    }
    function dismissWithEscape(event) {
      if (event.key !== "Escape" || !menu.current?.contains(document.activeElement)) return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
    };
  }, [open]);

  return <div ref={menu} className="nav-find-us">
    <button type="button" ref={button} className="nav-find-us-toggle" aria-expanded={open} aria-controls="nav-contact-details"
      onClick={() => setOpen(value => !value)}>{contact.title}<span aria-hidden="true" /></button>
    <div id="nav-contact-details" className="nav-contact-panel" hidden={!open}>
      <h2>{contact.title}</h2>
      <SiteContactDetails contact={contact} />
    </div>
  </div>;
}
