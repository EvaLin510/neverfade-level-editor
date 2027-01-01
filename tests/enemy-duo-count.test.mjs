import test from "node:test";
import assert from "node:assert/strict";
import {enemyCountForParty,storedEnemyCountFromDuo} from "../src/editor-core.mjs";

test("stored counts show what each party size meets in game",()=>{
 assert.deepEqual([1,2,3,4].map(n=>enemyCountForParty(2,n)),[2,3,4,5]);
 assert.deepEqual([1,2,3,4].map(n=>enemyCountForParty(1,n)),[1,2,2,3]);
 assert.equal(enemyCountForParty(undefined,2),0);
});

test("any two-player count typed in the editor is what two players meet",()=>{
 for(let duo=0;duo<=60;duo++)assert.equal(enemyCountForParty(storedEnemyCountFromDuo(duo),2),duo);
 // Retyping the displayed number leaves every published count unchanged.
 for(const stored of [1,2])assert.equal(storedEnemyCountFromDuo(enemyCountForParty(stored,2)),stored);
});

// User rule 2027-01-01: bosses get stronger with party size, never more numerous.
test("boss counts are the same for every party size",()=>{
 for(const n of [1,2,3,4])assert.equal(enemyCountForParty(1,n,"boss"),1);
 for(let duo=0;duo<=5;duo++)assert.equal(storedEnemyCountFromDuo(duo,"boss"),duo);
});
