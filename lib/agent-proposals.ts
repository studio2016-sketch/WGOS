const actions:Record<string,string>={
 "Layout stability":"Check reserved space on mobile and desktop. Add image dimensions or CSS aspect ratios where needed.",
 "Mobile layout":"Use a device-width viewport and allow zoom. Test on a narrow screen.",
 "Response headers":"Review missing browser protections. Test Content Security Policy in report-only mode before enforcing it.",
 "Form transport":"Verify each form destination and require HTTPS before accepting submissions.",
 "Transport security":"Verify HTTPS and redirects before enabling strict transport enforcement.",
 "Primary heading":"Include one descriptive H1 in the homepage HTML and verify its reading order.",
 "Image alternatives":"Write alt text for informative images and use empty alt text for decorative images.",
 "Semantic landmarks":"Add a main landmark and label the primary navigation.",
 "Indexability":"Confirm the page should be public in search before changing its indexing directive.",
 "Structured data":"Validate the brand facts and add relevant structured data for visible content.",
 "Contact and purchase paths":"Test the primary action and add a clearly labelled link if visitors lack a direct path.",
 "Form friction":"Review which fields must be required before the first response.",
 "Placeholder copy":"Replace sample copy with verified brand information.",
 "Local references":"Repair unresolved page fragments and missing image sources.",
 "Title":"Write a concise title reflecting the page and brand.",
 "Meta description":"Summarize the page with a distinct and accurate description.",
 "Canonical":"Confirm the preferred page URL and reference it in the canonical link.",
 "Language":"Declare the document language on the HTML element.",
 "Viewport":"Declare a responsive viewport in the document head.",
 "Open Graph":"Check sharing previews and add missing title, description or image tags.",
 "Latency":"Measure response time across several requests and investigate slow server work.",
 "HTML payload":"Remove duplicate markup and defer nonessential embedded data.",
 "Script footprint":"Measure script cost and defer optional scripts."
};
export function proposal(check:string){
 return Object.hasOwn(actions,check)?actions[check]:"Verify the reported response and restore a working HTML homepage before rechecking.";
}
