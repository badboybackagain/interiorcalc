import defaults from "./website-defaults.json";

export function websiteContent(saved) {
  if (!saved) return defaults;
  const { name, pageTitle } = saved.brand;
  return {
    ...saved,
    brand: {
      ...saved.brand,
      name: name === "InteriorCalculator" ? defaults.brand.name : name,
      pageTitle: pageTitle === "InteriorCalculator | Interior Cost Estimator" ? defaults.brand.pageTitle : pageTitle,
    },
    footer: { ...defaults.footer, ...saved.footer },
  };
}
