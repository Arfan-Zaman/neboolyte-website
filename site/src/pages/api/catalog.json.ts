// Built into dist/api/catalog.json. Neboolyte AI's recommend_services tool reads it, so every suggestion links to a
// real page with what is really included. Public information only; no prices (they are discussed on the free call).
import { products, services, plans } from "../../data/offer";
import { productDetails, serviceDetails } from "../../data/offer-details";

export function GET() {
  const items = [
    ...services.map((s) => ({ kind: "service", name: s.name, url: `/services/${s.slug}`, line: s.line, includes: (serviceDetails[s.slug]?.included || []).map(([t]) => t), fit: serviceDetails[s.slug]?.fit || "" })),
    ...products.map((p) => ({ kind: "product", name: p.name, url: `/products/${p.slug}`, line: p.lede, includes: (productDetails[p.slug]?.included || []).map(([t]) => t), fit: productDetails[p.slug]?.who || "" })),
    ...plans.map((p) => ({ kind: "package", name: `${p.id} package`, url: "/packages", line: `${p.who} ${p.note}`.trim(), includes: p.lines, fit: p.who })),
  ];
  return new Response(JSON.stringify(items), { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
