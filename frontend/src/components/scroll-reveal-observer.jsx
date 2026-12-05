"use client";

import { useEffect } from "react";

export function ScrollRevealObserver() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observed = new WeakSet();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.dataset.revealed = "true";
        delete entry.target.dataset.revealPending;
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.08, rootMargin: "0px 0px -48px 0px" });

    const observe = element => {
      if (!(element instanceof HTMLElement) || observed.has(element)) return;
      observed.add(element);
      const bounds = element.getBoundingClientRect();
      if (bounds.top < window.innerHeight && bounds.bottom > 0) {
        element.dataset.revealed = "true";
        return;
      }
      element.dataset.revealPending = "true";
      observer.observe(element);
    };

    const scan = node => {
      if (!(node instanceof HTMLElement)) return;
      if (node.matches(".scroll-reveal")) observe(node);
      node.querySelectorAll(".scroll-reveal").forEach(observe);
    };

    scan(document.body);
    const mutations = new MutationObserver(records => {
      for (const record of records) record.addedNodes.forEach(scan);
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      observer.disconnect();
    };
  }, []);

  return null;
}
