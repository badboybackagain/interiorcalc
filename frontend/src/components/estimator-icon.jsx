const paths = {
  brand: "M4 20V9l8-5 8 5v11H4Zm4 0v-8h8v8M8 15h8",
  buildings: "M3 21h18M5 21V4h9v17M14 9h5v12M8 8h3m-3 4h3m-3 4h3m5-3h1m-1 4h1",
  house: "m3 11 9-7 9 7m-16-1v11h14V10m-9 11v-7h4v7",
  tower: "M4 21h16M7 21V7l10-4v18M10 9h4m-4 4h4m-4 4h4",
  office: "M3 21h18M5 21V5h14v16M8 8h2m4 0h2m-8 4h2m4 0h2m-5 9v-5h2v5",
  retail: "M4 11v10h16V11M3 11l2-6h14l2 6M3 11c1 3 4 3 6 0 2 3 4 3 6 0 2 3 5 3 6 0m-9 10v-4H8v4",
  layers: "m12 4 8 4-8 4-8-4 8-4Zm-8 8 8 4 8-4m-16 4 8 4 8-4",
  pin: "M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Zm-7 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  lock: "M7 10V7a5 5 0 0 1 10 0v3m-12 0h14v10H5V10Zm7 4v2",
  chat: "M4 11a8 8 0 1 1 4 7l-4 2 1-4a8 8 0 0 1-1-5Zm5 1h.01m3 0h.01m3 0h.01",
  phone: "M7 4h3l1 5-2 1c1 2 3 4 5 5l1-2 5 1v3a3 3 0 0 1-3 3C10 20 4 14 4 7a3 3 0 0 1 3-3Z",
  mail: "M4 6h16v12H4V6Zm0 1 8 6 8-6",
  calendar: "M5 6h14v14H5V6Zm3-2v4m8-4v4M5 10h14m-10 5 2 2 4-4",
  overview: "M4 5h7v6H4V5Zm10 0h6v6h-6V5ZM4 14h7v5H4v-5Zm10 0h6v5h-6v-5Z",
  scope: "M5 5h14v14H5V5Zm0 7h8m0-7v14m0-4h6",
  website: "M4 5h16v14H4V5Zm0 4h16M7 7h.01m2 0h.01",
  integrations: "M9 4v5m6-5v5M6 9h12v3a6 6 0 0 1-12 0V9Zm6 9v3",
  settings: "M5 6h14M5 12h14M5 18h14M9 4v4m6 2v4m-6 2v4",
  check: "m5 12 4 4L19 6",
  right: "M4 12h15m-6-6 6 6-6 6",
  external: "M13 5h6v6m0-6-8 8m6 0v6H5V7h6",
  menu: "M5 7h14M5 12h14M5 17h14",
  left: "M20 12H5m6-6-6 6 6 6",
  reset: "M5 9a8 8 0 1 1 0 6m0-6V4m0 5h5",
  document: "M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
};

export function EstimatorIcon({ name, size = 24, className }) {
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
