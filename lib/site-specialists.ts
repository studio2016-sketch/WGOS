import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { SiteAuditFinding } from "./agent-audits";

type Element = DefaultTreeAdapterMap["element"];
function attr(node: Element, key: string) {
  return node.attrs.find(a => a.name === key)?.value.trim() ?? "";
}

// Only inspect the returned document. Never follow links or submit a form.
export function inspectMarkup(html: string, url: URL, headers: Headers): SiteAuditFinding[] {
  const nodes: Element[] = [];
  const text: string[] = [];
  const stack = [...parse(html).childNodes];
  while (stack.length) {
    const node = stack.pop()!;
    if ("tagName" in node) {
      if (["script", "style", "template", "noscript"].includes(node.tagName)) continue;
      nodes.push(node);
      for (const child of node.childNodes) stack.push(child);
    } else if ("value" in node) text.push(node.value);
  }
  const tags = (name: string) => nodes.filter(n => n.tagName === name);
  const meta = tags("meta");
  const viewport = meta.find(n => attr(n,"name").toLowerCase() === "viewport");
  const config = viewport ? attr(viewport,"content") : "";
  const responsive = /width\s*=\s*device-width\b/i.test(config);
  const zoomLocked = /user-scalable\s*=\s*(no|0)\b|maximum-scale\s*=\s*1(?:\.0+)?(?:\s*[,;]|$)/i.test(config);
  const images = tags("img");
  const unsized = images.filter(n => !attr(n,"width") || !attr(n,"height")).length;
  const links = tags("a");
  const ids = new Set(nodes.map(n => attr(n,"id")).filter(Boolean));
  const dead = links.filter(n => {
    const href = attr(n,"href");
    return href.startsWith("#") && !ids.has(href.slice(1)) && href !== "#top";
  }).length;
  const actions = links.filter(n => {
    const href = attr(n,"href");
    return /^(tel:|mailto:).+/i.test(href) ||
      (/\b(book|contact|quote|inquire|schedule|reserve|buy|shop|register|subscribe|checkout)\b/i.test(href)
        && /^(https?:)$/.test(URL.parse(href,url)?.protocol ?? "")
        && (!href.startsWith("#") || ids.has(href.slice(1))));
  }).length;
  const forms = tags("form");
  const fields = nodes.filter(n => ["input","textarea","select"].includes(n.tagName)
    && !["hidden","submit","reset","button"].includes(attr(n,"type").toLowerCase()));
  const required = fields.filter(n => n.attrs.some(a => a.name === "required")).length;
  const missing = images.filter(n => !attr(n,"src") && !attr(n,"srcset")).length;
  const placeholders = text.filter(t => /\b(lorem ipsum|insert text here|your company name|replace this text)\b/i.test(t)).length;
  const base = tags("base").find(n => attr(n,"href"));
  const baseUrl = base ? URL.parse(attr(base,"href"),url) ?? url : url;
  const destinations = [
    ...forms.map(n => attr(n,"action")),
    ...nodes.filter(n => ["button","input"].includes(n.tagName) && attr(n,"formaction"))
      .map(n => attr(n,"formaction"))
  ];
  const insecure = destinations.filter(action =>
    (action ? URL.parse(action,baseUrl) : url)?.protocol !== "https:"
  ).length;
  const csp = headers.has("content-security-policy");
  const nosniff = headers.get("x-content-type-options")?.toLowerCase() === "nosniff";
  return [
    {agentId:"visual-ux-qa",check:"Mobile layout",status:responsive && !zoomLocked?"PASS":"WARN",
      detail:(responsive?"Device width declared":"Check viewport width") + (zoomLocked?" · Zoom appears restricted":"")},
    {agentId:"visual-ux-qa",check:"Layout stability",status:unsized?"WARN":"PASS",
      detail:unsized+" images lack explicit dimensions. Verify reserved space in CSS."},
    {agentId:"conversion",check:"Contact and purchase paths",status:actions || forms.length?"PASS":"WARN",
      detail:actions+" candidate action links and "+forms.length+" forms. Verify the intended journey manually."},
    {agentId:"conversion",check:"Form friction",status:required>5?"WARN":"PASS",
      detail:required+" required fields across "+forms.length+" forms on the page."},
    {agentId:"content-steward",check:"Placeholder copy",status:placeholders?"WARN":"PASS",
      detail:placeholders+" text blocks with sample copy."},
    {agentId:"content-steward",check:"Local references",status:dead || missing?"WARN":"PASS",
      detail:dead+" unresolved fragment links and "+missing+" images without sources."},
    {agentId:"security-reviewer",check:"Form transport",status:insecure?"FAIL":"PASS",
      detail:insecure+" form destinations without verified HTTPS. Review before release."},
    {agentId:"security-reviewer",check:"Response headers",status:csp && nosniff?"PASS":"WARN",
      detail:"Content Security Policy "+(csp?"present":"missing")+" · MIME sniffing protection "+(nosniff?"present":"missing")}
  ];
}

export function ownerReview(findings: SiteAuditFinding[], complete: boolean) {
  const failures = findings.filter(f => f.status === "FAIL");
  const warnings = findings.filter(f => f.status === "WARN");
  const priority = [...failures.filter(f=>f.agentId==="security-reviewer"),
    ...failures.filter(f=>f.agentId!=="security-reviewer"), ...warnings].slice(0,3).map(f => f.check);
  return {
    complete,
    specialists: [...new Set(findings.map(f => f.agentId))],
    failures: failures.length, warnings: warnings.length, priority,
    decision: !complete ? "Incomplete inspection. Check the page response and retry." : failures.length ? "Resolve failed checks before release." :
      warnings.length ? "Review warnings with the brand owner." : "No issues detected by these checks. Owner review still required."
  };
}
