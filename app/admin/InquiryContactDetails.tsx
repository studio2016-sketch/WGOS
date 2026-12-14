type InquiryContact = {
 contact_name?:string|null;
 contact_email?:string|null;
 contact_phone?:string|null;
 organization_name?:string|null;
 inquiry_name?:string|null;
 inquiry_email?:string|null;
 inquiry_phone?:string|null;
 inquiry_event_date?:string|null;
 inquiry_accommodations?:string|null;
 inquiry_budget?:string|null;
};

export default function InquiryContactDetails({thread,compact=false}:{thread:InquiryContact;compact?:boolean}){
 const contact=[
  ["Name",thread.inquiry_name?.trim()||thread.contact_name?.trim()],
  ["Email",thread.inquiry_email?.trim()||thread.contact_email?.trim()],
  ["Phone",thread.inquiry_phone?.trim()||thread.contact_phone?.trim()],
 ];
 const fields=[
  ...contact,
  ["Organization",thread.organization_name],
  ["Event or project date",thread.inquiry_event_date],
  ["Travel and lodging",thread.inquiry_accommodations],
  ["Budget",thread.inquiry_budget],
 ];
 if(compact){
  const values=contact.map(([,value])=>value).filter(Boolean);
  return <small className="inquiryContactSummary">{values.join(" · ")||"Contact details unavailable"}</small>;
 }
 const available=fields.filter(([,value])=>value?.trim());
 return <section className="inquiryContactDetails" aria-label="Inquiry details">
  {available.length?<dl>{available.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
   :<p>Contact details unavailable</p>}
 </section>;
}
