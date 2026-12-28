import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {copyFileSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';

test('agency packaging reads pinned Git objects, rewrites canonical/share URLs, and defaults to private opt-out', () => {
  const temp = mkdtempSync(join(tmpdir(),'wgos-travel-'));
  try {
    const source = join(temp,'source');
    const project = join(temp,'project');
    mkdirSync(join(source,'dist'),{recursive:true});
    mkdirSync(join(project,'scripts'),{recursive:true});
    const git = args => execFileSync('git',args,{cwd:source,stdio:['ignore','pipe','pipe']}).toString().trim();
    git(['init','-q']);
    writeFileSync(join(source,'dist','index.html'),'<link rel="canonical" href="https://private.example/guides/one/"><meta property="og:image" content="https://private.example/assets/one.webp">');
    writeFileSync(join(source,'dist','deployment.json'),'{}');
    git(['add','dist']);
    git(['-c','user.name=QA','-c','user.email=qa@example.test','commit','-qm','fixture']);
    const commit = git(['rev-parse','HEAD']);
    writeFileSync(join(source,'dist','index.html'),'uncommitted edit');
    writeFileSync(join(project,'site-source.json'),JSON.stringify({commit,previewOrigin:'https://private.example'}));
    const script = join(project,'scripts','stage-site.mjs');
    copyFileSync(new URL('../../apps/williams-travel/scripts/stage-site.mjs',import.meta.url),script);
    const args = [script,source,'https://agency.example'];
    const options = {env:{...process.env,TRAVEL_ENABLE_REFERRALS:'false',TRAVEL_ENABLE_SUPPLIER_SEARCH:'false',TRAVEL_PUBLIC_AUDIENCE:'false'},stdio:['ignore','pipe','pipe']};
    execFileSync(process.execPath,args,options);
    assert.equal(readFileSync(join(project,'public','index.html'),'utf8'),'<link rel="canonical" href="https://agency.example/guides/one/"><meta property="og:image" content="https://agency.example/assets/one.webp">');
    assert.deepEqual(JSON.parse(readFileSync(join(project,'public','deployment.json'))),{supplierSearch:false,referrals:false,privatePreview:true});
    assert.throws(()=>execFileSync(process.execPath,args,options));
  } finally { rmSync(temp,{recursive:true,force:true}); }
});
