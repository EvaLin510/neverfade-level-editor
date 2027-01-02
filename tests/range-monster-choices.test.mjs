import test from "node:test";
import assert from "node:assert/strict";
import { rangeMonsterChoices, releaseMonsterRanges, settleMonsterRanges, publishedMapObjects } from "../src/editor-core.mjs";

const monsters=[{id:"mob_1a",name:"甲"},{id:"mob_1b",name:"乙"},{id:"mob_1boss",name:"王",rank:"boss"}];
const values=choices=>choices.map(c=>c.value);

test("a range offers only the monsters this stage has switched on",()=>{
  const choices=rangeMonsterChoices(monsters,[{id:"mob_1boss",count:1},{id:"mob_1a",count:0}],undefined);
  assert.deepEqual(values(choices),["__random__","__disabled__","mob_1boss"]);
  assert.equal(choices.find(c=>c.selected).value,"__random__");
});

test("a monster that is off is never listed, even when an older range names it",()=>{
  const choices=rangeMonsterChoices(monsters,[{id:"mob_1a",count:2}],"mob_1b");
  assert.deepEqual(values(choices),["__random__","__disabled__","mob_1a"]);
  assert.equal(choices.find(c=>c.selected).value,"__random__");
});

test("loading an older map turns a range naming a monster that is off into random",()=>{
  const range=monsterTypeId=>({minX:0,maxX:100,y:360,monsterTypeId});
  const doc={layout:{enemyRanges:[range("mob_1a"),range("mob_1b"),range("__disabled__")]},stageConfig:{enemies:[{id:"mob_1a",count:2}]}};
  assert.deepEqual(publishedMapObjects(doc).map(o=>o.monsterTypeId),["mob_1a","__random__","__disabled__"]);
  const draft=[{type:"monsterRange",monsterTypeId:"mob_1b"},{type:"platform"}];
  assert.deepEqual(settleMonsterRanges(draft,[]),[{type:"monsterRange",monsterTypeId:"__random__"},{type:"platform"}]);
});

test("switching a monster off returns only its own ranges to random",()=>{
  const objects=[{type:"monsterRange",monsterTypeId:"mob_1a"},{type:"monsterRange",monsterTypeId:"mob_1b"},{type:"monsterRange",monsterTypeId:"__disabled__"}];
  assert.equal(releaseMonsterRanges(objects,"mob_1a"),1);
  assert.deepEqual(objects.map(o=>o.monsterTypeId),["__random__","mob_1b","__disabled__"]);
});
