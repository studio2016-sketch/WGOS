import {notFound,redirect} from "next/navigation";
import {currentExecutiveOwner} from "../../lib/authz";
import Workspace from "./Workspace";
import MasterPanel from "./MasterPanel";
import {genesisMasterInventory,genesisWorkflowAttention,genesisRecoveryHealth} from "../../lib/enterprise/master-server";
export const dynamic="force-dynamic";
export default async function Enterprise(){
 if(process.env.WGOS_ENTERPRISE_ENABLED!=="true")notFound();
 if(!await currentExecutiveOwner())redirect("/login?from=enterprise");
 const inventory=await genesisMasterInventory();
 const attention=inventory.status==="MASTER_INVENTORY_READY"?await genesisWorkflowAttention():null;
 const health=inventory.status==="MASTER_INVENTORY_READY"?await genesisRecoveryHealth():null;
 const labels=Object.fromEntries([1,2,3,4].map(n=>["GROUP_"+n,process.env["WGOS_OWNERSHIP_GROUP_"+n+"_LABEL"]||"Ownership group "+n]));
 return <Workspace masterPanel={inventory.status==="MASTER_INVENTORY_READY"&&"groups" in inventory?<MasterPanel inventory={inventory} labels={labels} health={health?.status==="RECOVERY_HEALTH_READY"?health:undefined} attention={attention?.status==='WORKFLOW_ATTENTION_READY'&&'businesses' in attention?attention.businesses:undefined}/>:null}/>;
}
