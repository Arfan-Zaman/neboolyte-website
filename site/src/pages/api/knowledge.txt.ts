// Built into dist/api/knowledge.txt. The AI advisor (public/api/chat.php) reads it as its only source of company facts,
// so it always matches what the site says. Public information only: never put costs, margins or client details here.
import { products, services, plans, quoted, terms } from "../../data/offer";
import { productDetails, serviceDetails, steps } from "../../data/offer-details";

export function GET() {
  const out: string[] = [];
  out.push("NEBOOLYTE: COMPANY FACTS (the only facts you may state about the company)");
  out.push("Neboolyte is a technology company for every industry. Method: we learn the business, then build what it needs. Website: neboolyte.com. Based in Adelaide, Australia; works with clients remotely. Prices are in US dollars.");
  out.push("Industries we work with include SaaS and tech, e-commerce, fintech, health and wellness, hospitality, restaurants and cafes, trades and home services (plumbers, electricians, cleaners, carpenters, builders), real estate, education, DTC brands, retail and wholesale, pharmacies, couriers and delivery, and professional services.");
  out.push("\nPACKAGES");
  for (const p of plans) out.push(`- ${p.id}: price by quote only (request at /quote?plan=${p.id}). ${p.who} ${p.note}. Includes: ${p.lines.join("; ")}.`);
  out.push("- Custom package: anyone who needs less or more than a package can build their own at /quote and gets a tailored quote.");
  out.push("Priced separately: " + quoted.map(([n, v]) => `${n} (${v})`).join("; ") + ".");
  out.push("Terms in brief: " + terms.join(" "));
  out.push("\nPRODUCTS (management systems, built to order; price by quote only, requested at /quote)");
  for (const p of products) { const d = productDetails[p.slug]; out.push(`- ${p.name} (/products/${p.slug}): ${p.lede} For: ${d.who}. Modules: ${d.included.map(([t, l]) => `${t} (${l})`).join(" ")} ${d.faq.map(([q, a]) => `Q: ${q} A: ${a}`).join(" ")}`); }
  out.push("\nSERVICES");
  for (const s of services) { const d = serviceDetails[s.slug]; out.push(`- ${s.name} (/services/${s.slug}): ${s.line} Includes: ${d.included.map(([t, l]) => `${t} (${l})`).join(" ")} Package fit: ${d.fit} ${d.faq.map(([q, a]) => `Q: ${q} A: ${a}`).join(" ")}`); }
  out.push("\nHOW A BUILD RUNS: " + steps.map(([t, l], i) => `${i + 1}. ${t}: ${l}`).join(" "));
  out.push("\nNEXT STEPS FOR A VISITOR: book a free 30-minute growth call at /book; request a quote for a system, Enterprise or a custom package at /quote; get a free AI search check at /ai-search-check; compare packages at /packages; read guides at /blog.");
  out.push("WHAT NEBOOLYTE DOES NOT DO: guarantee rankings, leads, revenue or results; sell fake reviews or followers; show client results it cannot prove.");
  return new Response(out.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
