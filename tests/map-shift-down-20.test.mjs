import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=new URL('..',import.meta.url).pathname;
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
function grounds(o,out=[]){if(Array.isArray(o))o.forEach(v=>grounds(v,out));else if(o&&typeof o==='object'){if(o.id==='ground'&&typeof o.y==='number')out.push(o);Object.values(o).forEach(v=>grounds(v,out));}return out;}
test('default-world seed camp+20 stages ground y360 h50',()=>{
 const d=read('data/default-world.json');const g=grounds(d);
 assert.ok(g.length>=21);for(const x of g){assert.equal(x.y,360);assert.equal(x.h,50);}
});
test('shift script is idempotent-guarded by ground y360',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/shift-maps-down-20.mjs'),'utf8');
 assert.match(s,/360/);assert.match(s,/already/);
});
