import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, renameSync, rmSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [checkout, targetOrigin] = process.argv.slice(2);
if (!checkout || !targetOrigin) throw new Error('Usage: node scripts/stage-site.mjs <authorized Site git checkout> <target HTTPS origin>');
const target = new URL(targetOrigin);
if (target.protocol !== 'https:' || target.origin !== targetOrigin) throw new Error('Supply an HTTPS origin without a path or trailing slash.');
const pin = JSON.parse(readFileSync(join(root,'site-source.json'),'utf8'));
if (!/^[a-f0-9]{40}$/.test(pin.commit) || new URL(pin.previewOrigin).origin !== pin.previewOrigin) throw new Error('Invalid Site source manifest.');
const git = args => execFileSync('git',['-C', resolve(checkout), ...args],{maxBuffer:32*1024*1024});
if (git(['rev-parse','--verify',`${pin.commit}^{commit}`]).toString().trim() !== pin.commit) throw new Error('Pinned Site commit unavailable.');
const files = git(['ls-tree','-rz',pin.commit,'--','dist']).toString().split('\0').filter(Boolean);
if (!files.length) throw new Error('No tracked static build at pinned revision.');
const output = join(root,'public');
if (existsSync(output)) throw new Error('Stage from a clean agency root or move the previous public directory aside.');
function enabled(name) {
  const value = process.env[name] || 'false';
  if (!['true','false'].includes(value)) throw new Error(`${name} must be true or false.`);
  return value === 'true';
}
const config = {supplierSearch:enabled('TRAVEL_ENABLE_SUPPLIER_SEARCH'),referrals:enabled('TRAVEL_ENABLE_REFERRALS'),privatePreview:!enabled('TRAVEL_PUBLIC_AUDIENCE')};
const temp = mkdtempSync(join(root,'.stage-'));
try {
  for (const entry of files) {
    const match = /^(100644|100755) blob ([a-f0-9]{40})\tdist\/(.+)$/.exec(entry);
    if (!match || match[3].split('/').some(x => !x || x === '.' || x === '..')) throw new Error('Unsupported Site build entry.');
    const dst = join(temp,match[3]);
    mkdirSync(dirname(dst),{recursive:true});
    const bytes = git(['cat-file','blob',match[2]]);
    if (dst.endsWith('.html') || dst.endsWith('.xml') || dst.endsWith('robots.txt')) {
      writeFileSync(dst,bytes.toString('utf8').replaceAll(pin.previewOrigin,target.origin));
    } else { writeFileSync(dst,bytes); }
  }
  if (!existsSync(join(temp,'index.html')) || !existsSync(join(temp,'deployment.json'))) throw new Error('Pinned build lacks deployment configuration.');
  writeFileSync(join(temp,'deployment.json'),JSON.stringify(config,null,2)+'\n');
  renameSync(temp,output);
  console.log(`Staged ${files.length} files from ${pin.commit} for ${target.origin}.`);
} finally { rmSync(temp,{force:true,recursive:true}); }
