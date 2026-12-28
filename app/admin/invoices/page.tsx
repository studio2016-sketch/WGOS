import {notFound} from "next/navigation";
import AdminNav from "../AdminNav";
import {commandAccess} from "../../../lib/authz";
import {getOperationsReferenceData} from "../../../lib/operations-board";
import InvoiceForm from "./InvoiceForm";
export default async function Page({searchParams}:{searchParams:Promise<{brand?:string}>}) {
  if(process.env.WGOS_HOSTED_INVOICE_LINKS_ENABLED!=="true")notFound();
  const {identity,isGlobal}=await commandAccess();
  const {brands}=await getOperationsReferenceData(identity.auth_user_id,isGlobal);
  const {brand}=await searchParams;
  return <main className="admin"><AdminNav active="invoices" brands={brands} brand={brand}/>
    <header className="adminHead"><h1>Payable invoice links</h1></header>
    <InvoiceForm brands={brands.map(({id,name})=>({id,name}))} selected={brands.some(b=>b.id===brand)?brand:undefined}/></main>;
}
