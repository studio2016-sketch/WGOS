export function masterBusinessLinks(brandId){
 if(typeof brandId!=="string"||!brandId||brandId.length>256||brandId.trim()!==brandId||/[\u0000-\u001f\u007f]/.test(brandId))throw Error("INVALID_BRAND");
 const query="?brand="+encodeURIComponent(brandId);
 return [{label:"Business command",href:"/admin"+query},{label:"Projects & finance",href:"/admin/operations"+query},{label:"People",href:"/admin/people"+query},{label:"Website audits",href:"/admin/agents"+query}];
}
