import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=new URL('..',import.meta.url).pathname;
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
function grounds(o,out=[]){if(Array.isArray(o))o.forEach(v=>grounds(v,out));else if(o&&typeof o==='object'){if(o.id==='ground'&&typeof o.y==='number')out.push(o);Object.values(o).forEach(v=>grounds(v,out));}return out;}
test('all published maps have one authored ground and nothing below its bottom',()=>{
 // Published maps are the author's: ground y/h are whatever she published
 // (e.g. s1_2 ground y359), so derive the invariant from each file instead
 // of pinning y360/h50. Exactly one ground, positive height, and no object
 // extends below the ground's bottom edge.
 const files=['published/camp.json',...fs.readdirSync(path.join(root,'published/stages')).map(f=>'published/stages/'+f)];
 assert.equal(files.length,21);
 for(const f of files){const d=read(f);const g=grounds(d);assert.equal(g.length,1,f+' exactly one ground');
  const ground=g[0];assert.ok(ground.y>0&&ground.h>0,f+' ground geometry');
  const ys=[];(function walk(o){if(Array.isArray(o))o.forEach(walk);else if(o&&typeof o==='object'){if(typeof o.y==='number')ys.push(o.y+(typeof o.h==='number'?o.h:0));Object.values(o).forEach(walk);}})(d);
  assert.equal(Math.max(...ys),ground.y+ground.h,f+' maxBottom is ground bottom');}
});
test('default-world seed camp+20 stages ground y360 h50',()=>{
 const d=read('data/default-world.json');const g=grounds(d);
 assert.ok(g.length>=21);for(const x of g){assert.equal(x.y,360);assert.equal(x.h,50);}
});
test('shift script is idempotent-guarded by ground y360',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/shift-maps-down-20.mjs'),'utf8');
 assert.match(s,/360/);assert.match(s,/already/);
});
