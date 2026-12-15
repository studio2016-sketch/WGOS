import type {EntertainmentReportRow} from "../../../lib/entertainment-report-query";
const experienceNames:Record<string,string>={"solo-bass":"Solo Bass","multi-instrumentalist":"Multi-Instrumentalist","cocktail-dinner":"The Secret Sauce · Cocktail & Dinner","the-secret-sauce":"The Secret Sauce · Signature Party","big-band":"JW Big Band","orchestra":"JW Orchestra"};
const columns=["Source / experience","Inquiries","In progress","Sent proposals","CRM won","Signed agreement","Recorded payment"];
export default function EntertainmentIntelligence({rows}:{rows:EntertainmentReportRow[]|null}){
 const total=rows?.find(r=>r.dimension==="Total");
 const metrics=total?[
 ["Website inquiries",total.inquiries,"Active records in the 90-day creation cohort"],
 ["Sent proposals",total.proposals_sent,"Distinct inquiries with recorded sent proposals"],
 ["CRM won",total.crm_won,"Current CRM stage; not confirmed revenue"],
 ["Signed agreement",total.signed_agreements,"Inquiries with a linked signed-status agreement"],
 ["Recorded payment",total.recorded_payments,"Inquiries with a linked positive Stripe PAID record"],
 ["CRM win share",total.inquiries?((100*total.crm_won/total.inquiries).toFixed(1)+"%"):"—","CRM won / recorded inquiries"]
 ]:[];
 return <section id="entertainment-intelligence" className="adminPanel" style={{padding:"clamp(16px,3vw,28px)",margin:"20px 0"}}>
 <p className="eyebrow">JERMAINE WILLIAMS · ENTERTAINMENT INTELLIGENCE</p><h2>From discovery to engagement</h2>
 <p>Measure recorded inquiry outcomes for the artist-led luxury entertainment portfolio. This is a rolling 90-day creation cohort of non-archived public web inquiries, showing current outcomes, not a historical sequence of stage transitions.</p>
 {!total?<p role="status">Entertainment reporting is unavailable or access has changed. No zero counts are inferred.</p>:<>
 <p className="muted">Window: {new Date(total.starts).toLocaleDateString("en-US",{timeZone:"America/Chicago"})} – {new Date(total.ends).toLocaleDateString("en-US",{timeZone:"America/Chicago"})} · WGOS inquiry and proposal records.</p>
 <div className="opsPulse" style={{gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))"}}>{metrics.map(([name,value,detail])=><article key={name}><small>{name}</small><strong>{value}</strong><span>{detail}</span></article>)}</div>
 <p>Current stage: {total.new_count} new · {total.in_progress} in progress · {total.crm_won} won · {total.crm_lost} lost. A qualifying stage does not certify qualification.</p>
 {!total.inquiries?<p role="status">No active website inquiry records in this window. Website traffic, offline bookings, and search rankings cannot be inferred from this result.</p>:<>
 {["Channel","Experience","Landing page","Inquiry entry"].map(d=>{
 const groups=(rows||[]).filter(r=>r.dimension===d);
 return <div key={d} style={{marginTop:24}}><h3>{d}</h3><div style={{overflowX:"auto"}}><table style={{minWidth:720,width:"100%",textAlign:"left"}}><thead><tr>{columns.map(c=><th key={c} scope="col" style={{padding:"9px 6px"}}>{c}</th>)}</tr></thead><tbody>{groups.map(r=><tr key={r.label}><th scope="row" style={{padding:"9px 6px"}}>{d==="Experience"?experienceNames[r.label]||r.label:r.label}</th>{[r.inquiries,r.in_progress,r.proposals_sent,r.crm_won,r.signed_agreements,r.recorded_payments].map((v,i)=><td key={i} style={{padding:"9px 6px"}}>{v}</td>)}</tr>)}</tbody></table></div></div>;
 })}
 </>}
 <p className="muted">Attribution is visitor-reported. Each metric counts distinct inquiries, not proposal versions or payment transactions. Signed and paid-status records are evidence fields, not a guarantee of enforceability, settled funds, or confirmed bookings; reconcile applicable contracts, refunds, payment mode and receipts separately. Search impressions, clicks, sessions, profitability and conversion per visitor are not measured here.</p>
 </>}
 </section>
}
