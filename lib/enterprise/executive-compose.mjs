import {readOperatingSnapshot} from "./operating-snapshot.mjs";
export function parseCommercialScope(raw) {
 if(typeof raw!=="string" || !raw.trim()) return [];
 const ids=JSON.parse(raw);
 if(!Array.isArray(ids)||ids.length>100||ids.some(x=>typeof x!=="string"||!x||x.length>256||x.trim()!==x)||new Set(ids).size!==ids.length) throw Error("INVALID_COMMERCIAL_SCOPE");
 return ids;
}
export async function composeExecutiveSnapshot({getOwner,sql,configuredScope},brandId) {
 const scope=parseCommercialScope(configuredScope);
 if(typeof brandId!=="string"||!scope.includes(brandId)) return null;
 const owner=await getOwner();
 if(!owner) return null;
 return readOperatingSnapshot(sql,owner.actorId,brandId,scope);
}
