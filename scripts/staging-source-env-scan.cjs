// Build-time source inspection supplements the explicit application namespaces.
const fs=require("node:fs"),path=require("node:path");
function referencedApplicationEnvKeys(root=process.cwd()){
 const keys=new Set();
 function visit(dir){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   const file=path.join(dir,entry.name);
   if(entry.isDirectory())visit(file);
   else if(entry.isFile()&&/\.(?:[cm]?[jt]sx?)$/.test(entry.name)){
    const source=fs.readFileSync(file,"utf8");
    for(const m of source.matchAll(/process\s*\.\s*env\s*(?:\.\s*([A-Za-z_][A-Za-z0-9_]*)|\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\])/g))keys.add(m[1]||m[2]);
   }
  }
 }
 for(const dir of ["app","lib"])visit(path.join(root,dir));
 return [...keys].sort();
}
module.exports={referencedApplicationEnvKeys};
