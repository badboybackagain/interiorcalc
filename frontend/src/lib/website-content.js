import defaults from "./website-defaults.json";

export function websiteContent(saved) {
  if (!saved) return defaults;
  return { ...saved, footer: { ...defaults.footer, ...saved.footer } };
}
