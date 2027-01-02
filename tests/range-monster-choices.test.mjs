import test from "node:test";
import assert from "node:assert/strict";
import { rangeMonsterChoices, releaseMonsterRanges } from "../src/editor-core.mjs";

const monsters=[{id:"mob_1a",name:"甲"},{id:"mob_1b",name:"乙"},{id:"mob_1boss",name:"王",rank:"boss"}];
const values=choices=>choices.map(c=>c.value);

test("a range offers only the monsters this stage has switched on",()=>{
  const choices=rangeMonsterChoices(monsters,[{id:"mob_1boss",count:1},{id:"mob_1a",count:0}],undefined);
  assert.deepEqual(values(choices),["__random__","__disabled__","mob_1boss"]);
  assert.equal(choices.find(c=>c.selected).value,"__random__");
});

test("an older range naming a monster that is off is shown but cannot be picked",()=>{
  const choices=rangeMonsterChoices(monsters,[{id:"mob_1a",count:2}],"mob_1b"),stale=choices.at(-1);
  assert.equal(stale.value,"mob_1b");
  assert.equal(stale.unavailable,true);
  assert.equal(stale.selected,true);
  assert.equal(choices.filter(c=>c.unavailable).length,1);
});

test("switching a monster off returns only its own ranges to random",()=>{
  const objects=[{type:"monsterRange",monsterTypeId:"mob_1a"},{type:"monsterRange",monsterTypeId:"mob_1b"},{type:"monsterRange",monsterTypeId:"__disabled__"}];
  assert.equal(releaseMonsterRanges(objects,"mob_1a"),1);
  assert.deepEqual(objects.map(o=>o.monsterTypeId),["__random__","mob_1b","__disabled__"]);
});
