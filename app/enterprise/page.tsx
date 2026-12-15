import {notFound,redirect} from "next/navigation";
import {currentExistingOwner} from "../../lib/authz";
import Workspace from "./Workspace";
export const dynamic="force-dynamic";
export default async function Enterprise(){
 if(process.env.WGOS_ENTERPRISE_ENABLED!=="true")notFound();
 if(!await currentExistingOwner())redirect("/login?from=enterprise");
 return <Workspace/>;
}
