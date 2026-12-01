import AdminNav from "../AdminNav";
import {commandAccess} from "../../../lib/authz";
import {getOperationsReferenceData} from "../../../lib/operations-board";
import InvoiceForm from "./InvoiceForm";
export default async function Page({searchParams}:{searchParams:Promise<{brand?:string}>}) {
  const {identity,isGlobal}=await commandAccess();
  const {brands}=await getOperationsReferenceData(identity.auth_user_id,isGlobal);
  const {brand}=await searchParams;
  return <main className="admin"><AdminNav active="invoices" brands={brands} brand={brand}/>
    <header className="adminHead"><h1>Payable invoice links</h1></header>
    <InvoiceForm brands={brands.map(({id,name})=>({id,name}))} selected={brand}/></main>;
}
