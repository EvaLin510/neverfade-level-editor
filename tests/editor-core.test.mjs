import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createStageMenuFromGoals,
  analyzeIngredientAvailability,
  monsterDisplayName,
  mergeMenuTargetsIntoGoals,
  calculateDeliveryStarThresholds,
  buildDeliveryMenuConfig,
  getDishRuntimeItemId,
  snapObjectToLand,
  normalizeObjectsToLand,
  duplicateStagePreset,
  DEFAULT_INGREDIENTS,
  DEFAULT_DISHES,
  DEFAULT_PLAYER_JUMP_HEIGHT,
  JUMP_GUIDE_STEP_MULTIPLIER,
  getJumpGuideBaseY,
  getJumpGuideLines,
  snapYToJumpGuide,
  createZipArchive
} from "../src/editor-core.mjs";

test("a delivery stage menu starts from that stage's exact objective counts",()=>{
  const menu=createStageMenuFromGoals({stewed_chicken:2,roast_pork:2,roast_beef:2});
  assert.deepEqual(menu.map(d=>[getDishRuntimeItemId(d),d.target]),[
    ["stewed_chicken",2],["roast_pork",2],["roast_beef",2]
  ]);
  assert.ok(menu.every(d=>d.reserve===0));
});

test("non-delivery stages do not inherit or create food delivery goals",()=>{
  assert.deepEqual(createStageMenuFromGoals({killElite:1,herb:3}),[]);
  assert.deepEqual(mergeMenuTargetsIntoGoals({killElite:1,herb:3},[]),{killElite:1,herb:3});
});

test("menu target synchronization preserves other objectives and replaces only delivery targets",()=>{
  const result=mergeMenuTargetsIntoGoals(
    {stewed_chicken:2,roast_pork:2,herb:3,killElite:1},
    [{name:"烤雞",target:4,recipe:[{ingredient:"烤雞",qty:1}]},{name:"烤豬",target:1,recipe:[{ingredient:"烤豬",qty:1}]}]
  );
  assert.deepEqual(result,{herb:3,killElite:1,stewed_chicken:4,roast_pork:1});
});

test("delivery menu goals can be added alongside kill and resource objectives",()=>{
  const result=mergeMenuTargetsIntoGoals(
    {killElite:1,herb:3},
    [{name:"烤雞",target:2,recipe:[{ingredient:"烤雞",qty:1}]}]
  );
  assert.deepEqual(result,{killElite:1,herb:3,stewed_chicken:2});
});

test("automatic delivery star thresholds match the 60/85/110 percent policy",()=>{
  assert.deepEqual(calculateDeliveryStarThresholds([
    {target:2,price:120},{target:2,price:180},{target:2,price:220}
  ]),[624,884,1144]);
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/自動計算（雙人目標全額的 60%／85%／110%）/);
  assert.match(html,/通關與星級標準（雙人門檻）/);
  assert.match(html,/此門檻為雙人基準：雙人原值、3 人 ×1\.5、4 人 ×2/);
  assert.doesNotMatch(html,/60%／85%／100%/);
});

test("manual thresholds survive when menu revenue is zero",()=>{
  assert.deepEqual(calculateDeliveryStarThresholds([{target:0,price:120}],[40,80,120]),[40,80,120]);
});

test("duplicate runtime items cannot publish conflicting prices",()=>{
  // Same dish id at two prices conflicts, whatever the display names are.
  assert.throws(()=>buildDeliveryMenuConfig([
    {id:"stewed_chicken",name:"烤雞",target:1,price:120,recipe:[]},
    {id:"stewed_chicken",name:"燉雞",target:1,price:150,recipe:[]}
  ]),/同一遊戲品項（stewed_chicken）售價不一致[\s\S]*烤雞：120[\s\S]*燉雞：150/);
});

test("unsupported active menu items are rejected before publication",()=>{
  // No id and not an exact built-in name: no runtime item, even if the
  // name or recipe mentions chicken.
  assert.throws(()=>buildDeliveryMenuConfig([{name:"神秘料理",target:1,price:99,recipe:[]}]),/沒有對應的遊戲品項 id/);
  assert.throws(()=>buildDeliveryMenuConfig([{name:"宮保雞丁",target:1,price:20,recipe:[{ingredient:"獸肉",qty:2}]}]),/沒有對應的遊戲品項 id/);
});

test("camp and all 20 stage presets expose explicit editor-controlled player spawn points",()=>{
  const world=JSON.parse(fs.readFileSync(new URL("../data/default-world.json",import.meta.url),"utf8"));
  assert.equal(world.camp.width,910);
  const campSpawn=world.camp.objects.find(object=>object.type==="spawn");
  const publishedCamp=JSON.parse(fs.readFileSync(new URL("../published/camp.json",import.meta.url),"utf8").replace(/(?:\\n)+\s*$/u,"").trim());
  assert.deepEqual([campSpawn.x+campSpawn.w/2,campSpawn.y+campSpawn.h],[publishedCamp.layout.playerSpawn.x,publishedCamp.layout.playerSpawn.y]);
  assert.deepEqual([campSpawn.x+campSpawn.w/2,campSpawn.y+campSpawn.h],[491,360]);
  assert.equal(world.stages.length,20);
  for(const stage of world.stages){
    const spawn=stage.objects.find(object=>object.type==="spawn");
    assert.ok(spawn,stage.id+" must have an explicit spawn object");
    assert.deepEqual([spawn.x+spawn.w/2,spawn.y+spawn.h],[600,360],stage.id+" keeps the existing spawn location until edited");
  }
});


test("reserve quantities are exported separately and restored even for reserve-only dishes",()=>{
  const menu=[{name:"烤雞",price:120,target:4,reserve:3,recipe:[{ingredient:"烤雞",qty:1}]},{name:"烤豬",price:180,target:0,reserve:2,recipe:[{ingredient:"烤豬",qty:1}]}];
  const config=buildDeliveryMenuConfig(menu);
  assert.deepEqual(config.menuGoals,{stewed_chicken:4,roast_pork:0});
  assert.deepEqual(config.reserveGoals,{stewed_chicken:3,roast_pork:2});
  const restored=createStageMenuFromGoals(config.menuGoals,undefined,config.reserveGoals);
  assert.deepEqual(restored.map(d=>[getDishRuntimeItemId(d),d.target,d.reserve]),[
    ["stewed_chicken",4,3],["roast_pork",0,2]
  ]);
});

test("editor stores menus per preset and never persists the publisher password",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/<script type="module">/);
  assert.match(html,/ingredients:JSON\.parse\(JSON\.stringify\(ingredients\)\),dishes:JSON\.parse\(JSON\.stringify\(dishes\)\)/);
  assert.match(html,/createStageMenuFromGoals\(stageMeta\?\.goals,gameDishTemplates\(\),stageMeta\?\.reserveGoals\)/);
  assert.match(html,/const spawn=objects\.find\(o=>o\.type==='spawn'\)/);
  assert.match(html,/const spawnObject=objects\.find\(o=>o\.type==='spawn'\)/);
  assert.match(html,/playerSpawn=spawnObject\?\{x:Math\.round\(spawnObject\.x\+spawnObject\.w\/2\),y:Math\.round\(spawnObject\.y\+spawnObject\.h\)\}:null/);
  assert.match(html,/\.\.\.\(playerSpawn\?\{playerSpawn\}:\{\}\)/);
  assert.match(html,/currentPreset='draft:'\+draftId/);
  assert.match(html,/while\(workingPresets\['draft:custom_'\+n\]\)n\+\+/);
  assert.match(html,/key.startsWith\('draft:'\)/);
  assert.match(html,/未加入遊戲正式關卡清單的草稿/);
  assert.doesNotMatch(html,/localStorage\.setItem\(["']neverfade-publish-password/);
  assert.doesNotMatch(html,/localStorage\.getItem\(["']neverfade-publish-password/);
});


test("all non-land objects snap to the nearest land surface beneath their footprint",()=>{
  const land=[
    {id:"ground",type:"platform",x:0,y:340,w:1200,h:70},
    {id:"upper",type:"platform",x:240,y:268,w:170,h:14},
    {id:"moving",type:"movingPlatform",x:500,y:196,w:120,h:14}
  ];
  assert.equal(snapObjectToLand({type:"processing",x:260,y:100,w:64,h:48},land).y,220);
  assert.equal(snapObjectToLand({type:"resource",x:300,y:230,w:48,h:48},land).y,220);
  assert.equal(snapObjectToLand({type:"monsterRange",x:700,y:100,w:180,h:32},land).y,308);
  assert.equal(snapObjectToLand({type:"spawn",x:10,y:500,w:32,h:32},land).y,308);
});

test("land objects are exempt and unsupported objects are reported",()=>{
  const objects=[
    {id:"ground",type:"platform",x:0,y:340,w:400,h:70},
    {id:"platform2",type:"movingPlatform",x:50,y:200,w:100,h:14},
    {id:"floating",type:"processing",x:500,y:40,w:64,h:48}
  ];
  assert.deepEqual(snapObjectToLand(objects[1],objects),objects[1]);
  const result=normalizeObjectsToLand(objects);
  assert.deepEqual(result.invalid,["floating"]);
  assert.equal(result.objects[2].y,40);
});


test("an object intersecting a platform attaches to that platform instead of the lower floor",()=>{
  const land=[
    {id:"ground",type:"platform",x:0,y:340,w:1200,h:70},
    {id:"ledge",type:"platform",x:500,y:304,w:140,h:14}
  ];
  assert.equal(snapObjectToLand({type:"resource",x:600,y:284,w:48,h:48},land).y,256);
});


test("the editor default catalog matches the current game ingredients and food recipes",()=>{
  const catalog=JSON.parse(fs.readFileSync(new URL("../data/game-content.json",import.meta.url),"utf8"));
  assert.deepEqual(catalog.ingredients.map(item=>item.name),DEFAULT_INGREDIENTS);
  assert.deepEqual(catalog.dishes.map(item=>[item.id,item.deliveryValue,item.recipe.map(row=>[row.name,row.qty])]),[
    ["stewed_chicken",25,[["草藥",1],["果實",1],["獸肉",2]]],
    ["roast_pork",50,[["草藥",1],["果實",2],["獸肉",4]]],
    ["roast_beef",75,[["草藥",2],["果實",1],["獸肉",6]]]
  ]);
  assert.equal(catalog.collection.candidatePoints.length,13);
  assert.ok(catalog.ingredients.some(item=>item.id==="meat"&&item.source==="怪物掉落"));
});

test("duplicating a stage copies its complete editable state without shared references",()=>{
  const source={stage:{id:"s1_1",name:"關卡1",width:1200,height:544,gridSize:32,config:{timeSec:480,goals:{roast_pork:2},nodes:{berry:4}}},objects:[{id:1,type:"platform",x:0,y:340,w:1200,h:70},{id:2,type:"resource",x:200,y:292,w:48,h:48}],ingredients:["果實","草藥"],dishes:[{name:"烤豬",price:50,target:2,reserve:1,recipe:[{ingredient:"果實",qty:2}]}]};
  const copy=duplicateStagePreset(source,"copy_1","關卡1（複製）");
  assert.equal(copy.stage.id,"copy_1");
  assert.equal(copy.stage.name,"關卡1（複製）");
  assert.deepEqual(copy.stage.config,source.stage.config);
  assert.deepEqual(copy.objects,source.objects);
  assert.deepEqual(copy.ingredients,source.ingredients);
  assert.deepEqual(copy.dishes,source.dishes);
  copy.stage.config.nodes.berry=99;
  copy.objects[1].x=999;
  copy.dishes[0].recipe[0].qty=9;
  assert.equal(source.stage.config.nodes.berry,4);
  assert.equal(source.objects[1].x,200);
  assert.equal(source.dishes[0].recipe[0].qty,2);
  assert.throws(()=>duplicateStagePreset({stage:{},objects:null},"copy_2"),/資料不完整/);
});

test("the editor exposes stage copy/paste (no duplicate-stage button) and loads the game catalog",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.doesNotMatch(html,/id="duplicateBtn"/);
  assert.match(html,/id="copyStageBtn"/);
  assert.match(html,/id="pasteStageBtn"/);
  assert.match(html,/new URL\('\.\/data\/game-content\.json',import\.meta\.url\)/);
  assert.match(html,/migratePresetCatalog\(preset,key\)/);
  assert.match(html,/配額合計/);
});


test("jump guides start at camp ground and extend upward every 0.5x to the canvas top",()=>{
  assert.equal(DEFAULT_PLAYER_JUMP_HEIGHT,60);
  assert.equal(JUMP_GUIDE_STEP_MULTIPLIER,0.5);
  const camp=[{id:"ground",type:"platform",x:0,y:340,w:800,h:70,label:"營地主地面"}];
  const baseline=getJumpGuideBaseY(camp,544);
  assert.equal(baseline,340);
  assert.deepEqual(getJumpGuideLines(544,72,baseline).map(line=>[line.multiplier,line.height,line.y]),[
    [0.5,36,304],[1,72,268],[1.5,108,232],[2,144,196],[2.5,180,160],
    [3,216,124],[3.5,252,88],[4,288,52],[4.5,324,16]
  ]);
  assert.equal(getJumpGuideLines(544,72,baseline).at(-1).y,16);
  assert.equal(getJumpGuideLines(120,72,60).at(-1).y,24);
});

test("jump guide snapping only engages inside the configured tolerance",()=>{
  assert.deepEqual(snapYToJumpGuide(304,544,72,10,340),{y:304,delta:0,snapped:true,multiplier:0.5});
  assert.deepEqual(snapYToJumpGuide(320,544,72,10,340),{y:320,delta:0,snapped:false});
  assert.deepEqual(snapYToJumpGuide(304,544,72,0,340),{y:304,delta:0,snapped:true,multiplier:0.5});
});

test("the editor exposes selected-part duplication and configurable jump guides",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/id="duplicateSelectedBtn"/);
  assert.match(html,/function duplicateSelectedObject\(\)/);
  assert.match(html,/e\.key\.toLowerCase\(\)==='d'/);
  assert.match(html,/id="jumpHeightInput"/);
  assert.match(html,/id="jumpGuidesToggle"/);
  assert.match(html,/function renderJumpGuides\(\)/);
  assert.match(html,/snapLandToJumpGuide\(o,o\.y\)/);
  assert.match(html,/renderJumpGuides\(\);objects\.forEach/);
});


test("ZIP archive builder writes UTF-8 paths, file data, and a valid end record",()=>{
  const archive=createZipArchive([
    {name:"published/camp.json",content:'{"mapId":"camp"}'},
    {name:"published/stages/s1_1.json",content:'{"mapId":"s1_1"}'}
  ]);
  const view=new DataView(archive.buffer,archive.byteOffset,archive.byteLength);
  assert.equal(view.getUint32(0,true),0x04034b50);
  assert.equal(view.getUint32(archive.length-22,true),0x06054b50);
  assert.equal(view.getUint16(archive.length-12,true),2);
  const decoded=new TextDecoder().decode(archive);
  assert.ok(decoded.includes("published/camp.json"));
  assert.ok(decoded.includes("published/stages/s1_1.json"));
  assert.ok(decoded.includes('{"mapId":"camp"}'));
  assert.throws(()=>createZipArchive([{name:"../unsafe.json",content:"x"}]),/路徑不合法/);
  assert.throws(()=>createZipArchive([{name:"same.json",content:"a"},{name:"same.json",content:"b"}]),/路徑重複/);
});

test("editor exposes a batch export that packages camp, all official stages, and a manifest",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const world=JSON.parse(fs.readFileSync(new URL("../data/default-world.json",import.meta.url),"utf8"));
  assert.equal(world.stages.length,20);
  assert.match(html,/id="batchExportBtn"/);
  assert.match(html,/function collectAllPublishedMaps\(\)/);
  assert.match(html,/activatePreset\("camp:camp"\)/);
  assert.match(html,/for\(const stage of defaultWorld\.stages\)/);
  assert.match(html,/manifest\.maps\.stages\[stage\.id\]=result\.path/);
  assert.match(html,/createZipArchive\(files\)/);
  assert.match(html,/finally\{\s*activatePreset\(originalPreset\)/);
});


test("editor provides five independent object-layer visibility controls without changing map data",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  for(const [key,label] of [["resource","採集點"],["monster","怪物"],["land","土地"],["facility","設施"],["spawn","玩家出生點"]]){
    assert.match(html,new RegExp('data-layer="'+key+'" checked'));
    assert.ok(html.includes(label));
  }
  assert.match(html,/function objectLayer\(type\)/);
  assert.match(html,/if\(type==='resource'\)return 'resource'/);
  assert.match(html,/type==='monster'\|\|type==='monsterRange'\)return 'monster'/);
  assert.match(html,/type==='platform'\|\|type==='movingPlatform'\|\|type==='ladder'\)return 'land'/);
  assert.match(html,/if\(type==='spawn'\)return 'spawn'/);
  assert.match(html,/if\(!layerVisibility\[objectLayer\(o\.type\)\]\)return/);
  assert.match(html,/function setAllLayersVisibility\(visible\)/);
  assert.match(html,/id="showAllLayersBtn"/);
  assert.match(html,/id="hideAllLayersBtn"/);
  assert.match(html,/objects\.forEach\(o=>\{if\(!layerVisibility/);
});


test("editor module parses at startup and keeps selected parts visibly highlighted after redraw",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const start=html.indexOf('<script type="module">');
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,"module script exists");
  const moduleSource=html.slice(start+'<script type="module">'.length,end);
  const importStart=moduleSource.indexOf('import {');
  const importEnd=moduleSource.indexOf(';',importStart);
  assert.ok(importStart>=0&&importEnd>importStart,"module import exists");
  const script=(moduleSource.slice(0,importStart)+moduleSource.slice(importEnd+1)).replace(/import\.meta\.url/g,'"https://example.invalid/"');
  assert.doesNotThrow(()=>new Function(script),"editor module must parse before initialization");
  assert.match(html,/if\(o\.id===selected\)el\.classList\.add\('selected'\)/);
  assert.match(html,/\.item\.selected\{outline:3px solid #ff3b30/);
  assert.match(html,/\.item\.selected \.tag\{background:#c62828/);
  assert.match(html,/function initializeEditor\(\)/);
  assert.match(html,/正在讀取正式關卡資料/);
  assert.match(html,/正式配置載入失敗/);
});


test("ladders select the upper platform by their top edge instead of snapping to the lower ground",()=>{
  const land=[
    {id:"ground",type:"platform",x:0,y:340,w:1200,h:70},
    {id:"upper",type:"platform",x:100,y:220,w:300,h:24}
  ];
  const ladder={id:"ladder",type:"ladder",x:180,y:250,w:32,h:128};
  const snapped=snapObjectToLand(ladder,land);
  assert.equal(snapped.y,220,"ladder top should attach to the nearby upper platform");
  assert.equal(snapped.y+snapped.h,348,"ladder should extend downward from the upper platform");
  const normalized=normalizeObjectsToLand([...land,ladder]);
  assert.equal(normalized.objects[2].y,220,"normalization must select the same upper platform");
});

test("ladders align their top edge with the platform surface and extend downward",()=>{
  const land={id:"upper",type:"platform",x:100,y:220,w:300,h:24};
  const ladder={id:"ladder",type:"ladder",x:180,y:250,w:32,h:128};
  const snapped=snapObjectToLand(ladder,[land]);
  assert.equal(snapped.y,220,"ladder top must meet the platform surface");
  assert.equal(snapped.y+snapped.h,348,"ladder extends below the platform for a player to jump onto");
  const normalized=normalizeObjectsToLand([land,ladder]);
  assert.equal(normalized.objects[1].y,220,"normalization must preserve top-aligned ladder placement");
});

test("ingredient availability reports missing and estimated shortage sources",()=>{
 const catalog={ingredients:[{id:"cabbage",name:"高麗菜"},{id:"meat",name:"肉片"}],collection:{nodeTypes:[{id:"farm",name:"菜田",outputs:[{ingredient:"cabbage",qty:2}],harvestsPerNode:2}]},monsters:[{id:"boar",name:"野豬",meatYield:1,drops:[{item:"meat",rate:.1}]}]};
 const dishes=[{name:"火鍋",target:2,reserve:1,recipe:[{ingredient:"cabbage",qty:3},{ingredient:"meat",qty:2}]}];
 const result=analyzeIngredientAvailability(dishes,{nodes:{farm:1},enemies:[{id:"boar",count:2}]},catalog);
 assert.equal(result.rows.find(x=>x.id==="cabbage").expected,4);
 assert.equal(result.rows.find(x=>x.id==="meat").status,"possible-shortage");assert.equal(result.rows.find(x=>x.id==="meat").expected,2);
 assert.deepEqual(result.missing.map(x=>x.id),[]);
});

test("monster meat is counted from guaranteed meatYield, not its random drop rate",()=>{
 const catalog={ingredients:[{id:"meat",name:"獸肉"}],collection:{nodeTypes:[]},monsters:[{id:"boar",meatYield:1,drops:[{item:"meat",rate:.042}]}]};
 const result=analyzeIngredientAvailability([{name:"肉湯",target:1,recipe:[{ingredient:"meat",qty:1}]}],{enemies:[{id:"boar",count:3}]},catalog);
 assert.equal(result.rows[0].expected,3);assert.equal(result.rows[0].status,"sufficient");
});
test("respawning node sources are not falsely marked as shortage without a harvest estimate",()=>{
 const catalog={ingredients:[{id:"greens",name:"青菜"}],collection:{nodeTypes:[{id:"greens",name:"菜田",outputs:[{ingredient:"greens",qty:1}],harvestsPerNode:0}]},monsters:[]};
 const result=analyzeIngredientAvailability([{name:"火鍋",target:10,recipe:[{ingredient:"greens",qty:3}]}],{nodes:{greens:2}},catalog);
 assert.equal(result.rows[0].status,"source-only");
});

test("monster supply estimate includes scheduled respawn waves across stage duration",()=>{
 const catalog={ingredients:[{id:"meat",name:"獸肉"}],collection:{nodeTypes:[]},monsters:[{id:"boar",meatYield:1,drops:[{item:"meat",rate:.042}]}]};
 const result=analyzeIngredientAvailability([{name:"肉湯",target:20,recipe:[{ingredient:"meat",qty:1}]}],{timeSec:480,enemyWaveIntervalSec:90,enemies:[{id:"boar",count:4}]},catalog);
 assert.equal(result.rows[0].expected,24);
 assert.equal(result.rows[0].status,"sufficient");
});

test("stage one menu has an enabled source for every required ingredient",()=>{
 const catalog=JSON.parse(fs.readFileSync(new URL("../data/game-content.json",import.meta.url),"utf8"));
 const world=JSON.parse(fs.readFileSync(new URL("../data/default-world.json",import.meta.url),"utf8"));
 const stage=world.stages.find(x=>x.id==="s1_1");
 const dishes=catalog.dishes.filter(d=>Number(stage.goals[d.id])>0).map(d=>({...d,target:stage.goals[d.id],reserve:0,recipe:d.recipe.map(r=>({ingredient:r.ingredient,qty:r.qty}))}));
 const result=analyzeIngredientAvailability(dishes,stage,catalog);
 assert.deepEqual(result.missing.map(x=>x.id),[]);
 assert.equal(result.rows.find(x=>x.id==="meat").expected,24);
 assert.equal(result.rows.find(x=>x.id==="berry").expected,36);
});

test("editable catalogs contain all official monsters and valid item references",()=>{
 const catalog=JSON.parse(fs.readFileSync(new URL("../data/game-content.json",import.meta.url),"utf8"));
 assert.equal(catalog.monsters.length,16);
 assert.ok(catalog.collection.nodeTypes.length>=3);
 for(const monster of catalog.monsters)for(const drop of monster.drops)assert.ok(catalog.ingredients.some(item=>item.id===drop.item));
 for(const node of catalog.collection.nodeTypes)for(const output of node.outputs)assert.ok(catalog.ingredients.some(item=>item.id===output.ingredient));
});
test("editor exposes add controls for gathering nodes and monsters plus product weight",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/新增採集點/);assert.match(html,/新增怪物/);assert.match(html,/data-k="weight"/);assert.match(html,/data-node-enabled/);assert.match(html,/data-monster-enabled/);
});

test("ingredient visuals edited once in ingredient catalog, drop rates inline",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/data-ingredient-color/);
 assert.match(html,/data-ingredient-glyph/);
 assert.match(html,/data-ingredient-name/);
 assert.match(html,/data-monster-color/);
 assert.match(html,/data-monster-drop-item/);
 assert.match(html,/data-monster-drop-rate/);
 assert.match(html,/掉落機率（0–100%）/);
});
test("monster visuals expose inline color and size controls and product smoke toggle",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/data-monster-color/);
 assert.match(html,/data-monster-size/);
 assert.match(html,/冒煙/);
 assert.match(html,/data-k="smoke"/);
});
test("catalog data has stable color and glyph defaults for all ingredients and visual defaults for monsters",()=>{
 const catalog=JSON.parse(fs.readFileSync(new URL("../data/game-content.json",import.meta.url),"utf8"));
 assert.ok(catalog.ingredients.every(x=>/^#[0-9a-f]{6}$/i.test(x.color)&&Array.from(x.glyph).length===1));
 assert.ok(catalog.monsters.every(x=>/^#[0-9a-f]{6}$/i.test(x.color)&&x.size>=16&&x.size<=128));
});

test("preset initialization tolerates optional advanced controls absent from stage panel",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/const wave=\$\('metaWaveInterval'\);if\(wave\)wave\.onchange/);
 assert.match(html,/const nodeRespawn=\$\('metaNodeRespawn'\);if\(nodeRespawn\)nodeRespawn\.onchange/);
});
test("per-stage generation counts have exactly one entry (right stage panel)",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 // right stage panel owns quota/monster counts
 assert.match(html,/data-node-count/);
 assert.match(html,/data-monster-count/);
 // right catalog cards must not duplicate them
 assert.doesNotMatch(html,/data-node-catalog-enabled/);
 assert.doesNotMatch(html,/data-node-catalog-count/);
 assert.doesNotMatch(html,/data-monster-catalog-enabled/);
 assert.doesNotMatch(html,/data-monster-catalog-count/);
 // dead duplicate JSON entries removed (goals edited via dishes, stations via canvas)
 assert.doesNotMatch(html,/metaGoals/);
 assert.doesNotMatch(html,/metaStations/);
 // stage timing fields have a real entry on the right
 assert.match(html,/id="metaWaveInterval"/);
 assert.match(html,/id="metaNodeRespawn"/);
 assert.doesNotMatch(html,/id="metaNodeHp"|採集點 HP/);
 // ingredient identity edited in exactly one place (原料定義)
 assert.match(html,/data-ingredient-name/);
 assert.doesNotMatch(html,/data-node-output-name/);
 assert.doesNotMatch(html,/data-node-output-color/);
 assert.doesNotMatch(html,/data-node-output-glyph/);
 assert.doesNotMatch(html,/data-monster-drop-name/);
 assert.doesNotMatch(html,/data-monster-drop-color/);
 assert.doesNotMatch(html,/data-monster-drop-glyph/);
 // hierarchy (2026-12-24 user): left = global definitions, right = this stage
 const rightAt=html.indexOf('class="panel right"');
 assert.ok(html.indexOf("原料定義")<rightAt,"ingredient definitions must be in left panel");
 assert.ok(html.indexOf("採集點種類（含產出原料）")<rightAt,"node types must be in left panel");
 assert.ok(html.indexOf("怪物種類（含掉落原料）")<rightAt,"monster types must be in left panel");
 assert.ok(html.indexOf("菜色定義（含配方與冒煙）")<rightAt,"dish definitions (recipe/smoke) are global, left panel");
 assert.ok(html.indexOf("本關菜單（出現／備用道數）")>rightAt,"stage menu counts must be in right panel");
 assert.ok(html.indexOf("本關生成與參數")>rightAt,"stage generation must be in right panel");
 assert.ok(html.indexOf("<h3>選取物件")>rightAt,"inspector must be in right panel");
});
test("monster catalog supports inline drop ingredient and percentage editing",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/data-monster-drop-item/);
 assert.match(html,/data-monster-drop-rate/);
 assert.match(html,/Math\.max\(0,Math\.min\(100,Number\(x\.value\)\|\|0\)\)\/100/);
});

test("resource inspector exposes random and disabled collection modes",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/value="__random__"/);
 assert.match(html,/隨機生成（本關啟用的採集點種類）/);
 assert.match(html,/value="__disabled__"/);
 assert.match(html,/關閉採集點（保留位置、不產出）/);
 assert.match(html,/o\.nodeTypeId=\$\('objNodeType'\)\.value/);
});
test("right inspector uses collapsible sections and batch export explains the repository destination",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/data-pane="object"[^>]*><h3>選取物件/);
 assert.match(html,/<details class="section"><summary><h3>採集點種類/);
 assert.match(html,/將裡面的 <code>published\/<\/code> 資料夾整個上傳到/);
 assert.match(html,/neverfade-level-editor\//);
});

test("published resource spawn spots retain the selected resource mode",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/resourceTypeId:o\.nodeTypeId\|\|'__random__'/);
});

test("monster activity range inspector supports specific, random, and disabled monster modes",()=>{
 const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/id="objRangeMonsterType"/);
 assert.match(html,/隨機生成（本關啟用的怪物種類）/);
 assert.match(html,/關閉怪物（保留活動範圍、不產出）/);
 assert.match(html,/o\.monsterTypeId=\$\('objRangeMonsterType'\)\.value/);
 assert.match(html,/publishedMapObjects\(doc\)/);
});

test("right panel UI density and catalog fields contract", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  // compact right panel matching left density
  assert.match(html, /\.right\{font-size:12px\}/);
  assert.match(html, /\.right input,\.right select\{padding:5px 6px[^}]*font-size:12px/);
  assert.match(html, /\.right label\{font-size:11px/);
  // catalog cards collapsible, first open only
  assert.match(html, /class="catalog-card"/);
  assert.match(html, /catalog-card"\'\+\(i===0\?' open':''\)/);
  // all node catalog fields preserved
  for (const attr of ["data-delete-node","data-node-name","data-node-output-ingredient","data-node-output-qty","data-node-output-add","data-node-output-delete","data-node-harvests","data-ingredient-name","data-ingredient-color","data-ingredient-glyph","data-delete-monster","data-monster-id","data-monster-name","data-monster-color","data-monster-size","data-monster-tier","data-monster-drop-item","data-monster-drop-rate","data-monster-drop-add","data-monster-drop-delete"]) {
    assert.ok(html.includes(attr), `missing field ${attr}`);
  }
  // field widths sized to content, multi-column rows (2026-12-24 user correction:
  // short fields must not stretch full panel width)
  assert.match(html, /\.fgrid\{display:flex;flex-wrap:wrap/);
  for (const cls of ["w52","w64","w80","w96","w150","w230"]) {
    assert.match(html, new RegExp(`\\.${cls}\\{width:${cls.slice(1)}px\\}`), `missing width class ${cls}`);
  }
  // short-content catalog fields are not full width anymore
  assert.doesNotMatch(html, /style="width:100%" aria-label="採集點名稱"/);
  assert.doesNotMatch(html, /<select style="width:100%" data-node-output-ingredient/);
  assert.doesNotMatch(html, /<select style="width:100%" data-monster-drop-item/);
  assert.doesNotMatch(html, /maxlength="1" style="width:100%"/);
  assert.doesNotMatch(html, /data-node-output-qty[^>]*style="width:100%"/);
  assert.doesNotMatch(html, /data-monster-drop-rate[^>]*style="width:100%"/);
});

test("catalog cards group node/monster settings above outputs/drops", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  // Node card: 採集點設定 heading, then name/harvests/enabled/count, then 產出原料
  const nodeCard = html.slice(html.indexOf("function renderNodeCatalog"), html.indexOf("function renderMonsterCatalog"));
  const nodeOrder = ["採集點設定", "data-node-name", "data-node-harvests", "產出原料", "data-node-output-ingredient"];
  let pos = -1;
  for (const marker of nodeOrder) {
    const next = nodeCard.indexOf(marker, pos + 1);
    assert.ok(next > pos, `node card order: ${marker} must come after previous group`);
    pos = next;
  }
  // Monster card: 怪物設定 heading, then id/name/enabled/count, then 掉落物
  const monsterCard = html.slice(html.indexOf("function renderMonsterCatalog"));
  const monsterOrder = ["怪物設定", "data-monster-id", "掉落物與掉落機率", "data-monster-drop-item"];
  pos = -1;
  for (const marker of monsterOrder) {
    const next = monsterCard.indexOf(marker, pos + 1);
    assert.ok(next > pos, `monster card order: ${marker} must come after previous group`);
    pos = next;
  }
});

test("stage selector is always visible in header, single entry outside collapsibles", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  // exactly one preset selector
  assert.equal((html.match(/id="presetSelect"/g) || []).length, 1);
  // it lives in the header, before <main>, labelled 目前關卡, with current label
  const header = html.slice(html.indexOf("<header>"), html.indexOf("</header>"));
  assert.ok(header.includes("目前關卡"), "header must label the selector 目前關卡");
  assert.ok(header.includes('id="presetSelect"'), "presetSelect must be in header");
  assert.ok(header.includes('id="currentStageLabel"'), "header must show current stage id/name");
  // not inside the collapsible 關卡設定 section, and old label gone
  const stageSettings = html.slice(html.indexOf("<h3>關卡設定</h3>"), html.indexOf("<h3>本關生成與參數</h3>"));
  assert.ok(!stageSettings.includes("presetSelect"), "selector must not be duplicated in 關卡設定");
  assert.ok(!html.includes("載入既有配置"), "old hidden label must be gone");
  // 關卡設定 keeps id/name/size/grid
  for (const id of ["stageId", "stageName", "mapW", "mapH", "gridSize"]) {
    assert.ok(stageSettings.includes(`id="${id}"`), `關卡設定 keeps ${id}`);
  }
});

test("left panel: map objects first, palette 3 columns compact", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const left = html.slice(html.indexOf('<aside class="panel">'), html.indexOf('<section class="workspace">'));
  // 2026-12-31 reorganisation: this stage's palette first, then the data shared
  // by every stage under its own clearly marked tab.
  const order = ["只影響這一關", "地圖物件", "影響全部關卡", "菜色定義", "怪物種類", "採集點種類", "原料定義"];
  let pos = -1;
  for (const marker of order) {
    const next = left.indexOf(marker, pos + 1);
    assert.ok(next > pos, `left panel order: ${marker} must come after previous section`);
    pos = next;
  }
  // palette: 3 columns, compact tool cells
  assert.match(html, /\.palette\{display:grid;grid-template-columns:repeat\(3,1fr\)/);
  assert.match(html, /\.tool\{[^}]*padding:5px 2px/);
  assert.match(html, /\.tool \.emoji\{font-size:15px/);
});

test("monster display name: tier + name only, no mob_ id, minimal same-tier marker", () => {
  const all = [
    { id: "mob_1a", name: "mob_1a", tier: 1, rankName: "一般" },
    { id: "mob_1b", name: "怪", tier: 1, rankName: "一般" },
    { id: "mob_1elite", name: "怪", tier: 1, rankName: "菁英" },
    { id: "mob_1boss", name: "怪", tier: 1, rankName: "首領" },
    { id: "mob_2a", name: "怪", tier: 2, rankName: "一般" },
    { id: "custom_wolf", name: "野狼", tier: 2, rankName: "一般" },
  ];
  const names = all.map((m) => monsterDisplayName(m, all));
  for (const n of names) assert.ok(!n.includes("mob_"), `no id in display: ${n}`);
  assert.equal(new Set(names).size, names.length, "all distinguishable");
  assert.match(names[0], /^T1 怪/);
  assert.match(names[2], /菁英/);
  assert.match(names[3], /首領/);
  assert.equal(names[5], "T2 野狼", "unique name stays short");
  // index.html list/summary/inspector must use the helper, not rankName/id concat
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(!html.includes("rankName||"), "no rankName concat in index.html");
  assert.ok(!html.includes("esc(m.name||m.id)+'（'+esc(m.id)"), "no id suffix in monster list");
  assert.ok((html.match(/monsterDisplayName\(/g) || []).length >= 3, "helper used in list, card summary, inspector");
});

test("stage id is a dropdown of legal ids, synced with header selector", async () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  // no free-text stage id input anywhere
  assert.ok(!/<input[^>]*id="stageId"/.test(html), "stageId must not be a free-text input");
  assert.ok(/<select[^>]*id="stageId"/.test(html), "stageId must be a select");
  // static options = camp + s1_1..s4_5 legal list
  const sel = html.slice(html.indexOf('<select id="stageId"'), html.indexOf("</select>", html.indexOf('<select id="stageId"')));
  const values = [...sel.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]);
  const legal = ["camp", ...[1,2,3,4].flatMap(a => [1,2,3,4,5].map(b => `s${a}_${b}`))];
  assert.deepEqual(values, legal);
  // changing stageId dropdown activates the same preset as header selector (sync both ways)
  assert.ok(html.includes("$('stageId').onchange"), "stageId select must have onchange syncing to preset");
  assert.ok(html.includes("presetKeyForStageId"), "sync must map id -> preset key via core helper");
  // renderPresetSelector rebuilds stageId options incl. drafts and sets its value
  const rps = html.slice(html.indexOf("function renderPresetSelector"), html.indexOf("function renderStageMeta"));
  assert.ok(rps.includes("$('stageId')"), "renderPresetSelector must sync stageId select");
  // core helper mapping
  const core = await import("../src/editor-core.mjs");
  assert.equal(core.presetKeyForStageId("camp", legal), "camp:camp");
  assert.equal(core.presetKeyForStageId("s2_3", legal), "stage:s2_3");
  assert.equal(core.presetKeyForStageId("custom_1", legal), "draft:custom_1");
  assert.equal(core.presetKeyForStageId("copy_2", legal), "draft:copy_2");
});

test("stage generation labels state quota and wave semantics",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/同時存在數量（採完原地重生）/);
  assert.match(html,/每波數量（開場＋每波次間隔一波）/);
  assert.match(html,/怪物波次間隔（秒）[\s\S]{0,200}開場一批/);
});

test("batch export target derives from preset key, not desynced stageId dropdown", async () => {
  const core = await import("../src/editor-core.mjs");
  const legal = [1,2,3,4].flatMap(a => [1,2,3,4,5].map(b => `s${a}_${b}`));
  // camp is a legal published map, never "找不到正式關卡 camp"
  assert.deepEqual(core.resolvePublishedMapTarget("camp:camp", legal), { kind: "camp", mapId: "camp" });
  assert.deepEqual(core.resolvePublishedMapTarget("stage:s1_1", legal), { kind: "stage", mapId: "s1_1" });
  assert.equal(core.stageIdForPresetKey("camp:camp"), "camp");
  assert.equal(core.stageIdForPresetKey("stage:s2_3"), "s2_3");
  assert.equal(core.stageIdForPresetKey("draft:custom_1"), "custom_1");
  // batch export walks camp + every official stage without throwing
  const targets = ["camp:camp", ...legal.map(id => "stage:" + id)]
    .map(key => core.resolvePublishedMapTarget(key, legal));
  assert.equal(targets.length, 21);
  assert.equal(targets[0].mapId, "camp");
  // index.html must derive export/save ids from the preset key, not the dropdown,
  // so a desynced saved preset (stage:s1_1 carrying stage.id='camp') cannot break export
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const pub = html.slice(html.indexOf("function publishedMapDocument"), html.indexOf("async function publishCurrentMap"));
  assert.ok(pub.includes("resolvePublishedMapTarget(currentPreset"), "publishedMapDocument derives target from currentPreset");
  assert.ok(!pub.includes("$(\"stageId\")"), "publishedMapDocument must not trust stageId dropdown");
  const save = html.slice(html.indexOf("function saveCurrentPreset"), html.indexOf("function renderPresetSelector"));
  assert.ok(save.includes("stageIdForPresetKey(currentPreset)"), "saveCurrentPreset writes id from preset key");
  const act = html.slice(html.indexOf("function activatePreset"), html.indexOf("$('stageId').onchange"));
  assert.ok(act.includes("stageIdForPresetKey(key)"), "activatePreset sets dropdown from preset key");
});

test("publish failure messages name the cause and next action", async () => {
  const core = await import("../src/editor-core.mjs");
  assert.match(core.describePublishFailure(401, { error: "發布驗證失敗" }), /密碼.*不正確|PUBLISH_PASSWORD/);
  assert.match(core.describePublishFailure(403, { error: "Forbidden", github: { status: 403, message: "Resource not accessible" } }), /GITHUB_TOKEN.*權限|Contents/);
  const verify403 = core.describePublishFailure(502, { error: "GitHub API 403: Forbidden", stage: "verify repository access", github: { status: 403, message: "Forbidden" } });
  assert.match(verify403, /限額|rate limit|未帶 token/);
  assert.doesNotMatch(verify403, /GITHUB_TOKEN 權限不足/);
  const read403 = core.describePublishFailure(502, { error: "GitHub API 403: Forbidden", stage: "read manifest", github: { status: 403, message: "Forbidden" } });
  assert.doesNotMatch(read403, /GITHUB_TOKEN 權限不足/);
  assert.match(core.describePublishFailure(502, { error: "GitHub API 403: Forbidden", stage: "write map", github: { status: 403, message: "Resource not accessible" } }), /GITHUB_TOKEN.*權限|Contents/);
  assert.match(core.describePublishFailure(502, { error: "GitHub 寫入失敗", stage: "write-map", github: { status: 401, message: "Bad credentials" } }), /GITHUB_TOKEN.*過期|重新.*token/i);
  assert.match(core.describePublishFailure(0, null), /GitHub Pages|CORS|網路/);
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("describePublishFailure(response.status"), "publish flow uses failure describer");
  assert.ok(html.includes("describePublishFailure(0"), "network/CORS failure is explained, not raw Failed to fetch");
});

test("all published map JSON files are valid JSON (no trailing literal \\n)",()=>{
  const files=["published/manifest.json","published/camp.json",
    ...fs.readdirSync(new URL("../published/stages/",import.meta.url)).filter(f=>f.endsWith(".json")).map(f=>"published/stages/"+f)];
  for(const f of files){
    const text=fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
    assert.doesNotThrow(()=>JSON.parse(text),f+" must be valid JSON");
    assert.ok(!text.endsWith("}\\n")&&!text.endsWith("\\n"),f+" must not end with literal backslash-n");
  }
});

import { selectChangedMaps, summarizePublishResults, stableStringify } from "../src/editor-core.mjs";

test("publish-all selects only maps differing from published content, camp first", () => {
  const candidates = [
    { path: "published/camp.json", label: "營地", document: { mapId: "camp", layout: { a: 1 } } },
    { path: "published/stages/s1_1.json", label: "s1_1", document: { mapId: "s1_1", layout: { b: 2 } } },
    { path: "published/stages/s1_2.json", label: "s1_2", document: { mapId: "s1_2", layout: { c: 3 } } },
  ];
  const published = {
    "published/camp.json": { layout: { a: 1 }, mapId: "camp" },
    "published/stages/s1_1.json": { mapId: "s1_1", layout: { b: 99 } },
    // s1_2 missing on GitHub -> counts as changed
  };
  assert.deepEqual(selectChangedMaps(candidates, published).map(m => m.label), ["s1_1", "s1_2"]);
  assert.equal(stableStringify({ b: 1, a: [2, { d: 4, c: 3 }] }), stableStringify({ a: [2, { c: 3, d: 4 }], b: 1 }));
});

test("publish-all summary keeps going after a failure and reports each result", () => {
  const text = summarizePublishResults([
    { label: "營地", ok: true },
    { label: "s1_1", ok: false, error: "HTTP 502" },
    { label: "s1_2", ok: true },
  ]);
  assert.match(text, /成功 2/);
  assert.match(text, /失敗 1/);
  assert.match(text, /s1_1.*HTTP 502/);
});

test("generated published JSON ends with a real newline, not a literal backslash-n", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(!html.includes('+"\\\\n"'), "index.html must not append a literal \\n to JSON content");
});

import { documentHash, selectChangedByHash } from "../src/editor-core.mjs";
test("publish-all hash tracking: unchanged hash skipped, missing hash included", () => {
  const a = { label: "營地", document: { mapId: "camp", x: 1 } };
  const b = { label: "s1_1", document: { mapId: "s1_1", x: 2 } };
  const c = { label: "s1_2", document: { mapId: "s1_2", x: 3 } };
  const hashes = { "營地": documentHash(a.document), "s1_1": "stale" };
  assert.deepEqual(selectChangedByHash([a, b, c], hashes).map(m => m.label), ["s1_1", "s1_2"]);
  assert.equal(documentHash({ b: 1, a: 2 }), documentHash({ a: 2, b: 1 }));
});

import { labDeployMessage, shouldTriggerLabDeploy } from "../src/editor-core.mjs";
test("publish triggers Lab deploy exactly once: single publish, or publish-all with >=1 success", () => {
  assert.equal(shouldTriggerLabDeploy("single", []), true);
  assert.equal(shouldTriggerLabDeploy("all", [{ ok: true }, { ok: false }]), true);
  assert.equal(shouldTriggerLabDeploy("all", [{ ok: false }]), false);
  assert.equal(shouldTriggerLabDeploy("all", []), false);
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("deployLab:true"), "single publish asks Worker to deploy Lab");
  assert.ok(html.includes('action:"deploy-lab"'), "publish-all triggers Lab once after the batch");
  assert.ok(!html.includes("neverfade.eva5107911.workers.dev"), "editor must not auto-deploy production");
});
test("lab deploy message tells user Lab is deploying with link, or warns on failure", () => {
  assert.match(labDeployMessage({ triggered: true }), /Lab 部署中.*neverfade-carry-history-lab\.eva5107911\.workers\.dev/);
  assert.match(labDeployMessage({ triggered: false, error: "HTTP 500" }), /Lab.*未觸發|Lab.*失敗/);
  assert.match(labDeployMessage(null), /Lab/);
});

import { exportLadders, exportEnemyRanges, publishedRangeObject } from "../src/editor-core.mjs";
test("old-save round trip: ladder top on a platform keeps its height, not clamped to 8 by its own platform",()=>{
  const objects=[
    {id:"ground",type:"platform",x:0,y:340,w:1200,h:70},
    {id:81,type:"platform",x:87,y:243,w:170,h:14},
    {id:87,type:"ladder",x:106,y:243,w:28,h:97},
    {id:88,type:"ladder",x:346,y:178,w:28,h:65}
  ];
  const ladders=exportLadders(objects,340);
  assert.equal(ladders[0].h,97);
  assert.equal(ladders[1].h,65);
});
test("old-save round trip: platform monster range exports its surface and reloads on the platform",()=>{
  const objects=[
    {id:"ground",type:"platform",x:0,y:340,w:1200,h:70},
    {id:81,type:"platform",x:87,y:243,w:170,h:14},
    {id:9,type:"monsterRange",x:76,y:211,w:160,h:32,monsterTypeId:"__random__"}
  ];
  const ranges=exportEnemyRanges(objects,o=>o.id==="ground"?"ground":"editor_platform_"+o.id);
  assert.deepEqual(ranges,[{minX:76,maxX:236,y:243,platformId:"editor_platform_81",monsterTypeId:"__random__"}]);
  const reloaded=publishedRangeObject(ranges[0]);
  assert.equal(reloaded.y,211,"range reloads on its platform, not the ground");
  // legacy range without y still loads (ground fallback, data already lost)
  assert.equal(publishedRangeObject({minX:0,maxX:100}).y,328);
});
test("normalizing an old save does not drop a wide platform monster range to the ground",()=>{
  const objects=[
    {id:"ground",type:"platform",x:0,y:340,w:1200,h:70},
    {id:81,type:"platform",x:87,y:243,w:170,h:14},
    {id:9,type:"monsterRange",x:0,y:211,w:160,h:32}
  ];
  const normalized=normalizeObjectsToLand(objects);
  assert.equal(normalized.objects[2].y,211);
});

test("loading published map rebuilds menu target and reserve counts",()=>{
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const handler=html.split("$('fetchPublishedBtn').onclick")[1]?.split("})();")[0]||"";
  assert.match(handler,/dishes=createStageMenuFromGoals\(stageMeta\?\.goals,gameDishTemplates\(\),stageMeta\?\.reserveGoals\)/);
  assert.match(html,/goals:source\.goals,reserveGoals:source\.reserveGoals\|\|\{\}/);
  // Round trip: published goals+reserveGoals restore both counts per dish.
  const restored=createStageMenuFromGoals(
    {stewed_chicken:2,roast_pork:2,roast_beef:1},undefined,
    {stewed_chicken:2,roast_pork:1,roast_beef:1});
  assert.deepEqual(restored.map(d=>[getDishRuntimeItemId(d),d.target,d.reserve]),[
    ["stewed_chicken",2,2],["roast_pork",2,1],["roast_beef",1,1]
  ]);
});
