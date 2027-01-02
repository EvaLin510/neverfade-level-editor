export const DEFAULT_INGREDIENTS = ["果實","草藥","礦石","獸肉","獸皮","魔晶","殘卷"];
export const DEFAULT_DISHES = [
  {id:"stewed_chicken",name:"烤雞",price:25,target:4,reserve:0,recipe:[{ingredient:"草藥",qty:1},{ingredient:"果實",qty:1},{ingredient:"獸肉",qty:2}]},
  {id:"roast_pork",name:"烤豬",price:50,target:2,reserve:0,recipe:[{ingredient:"草藥",qty:1},{ingredient:"果實",qty:2},{ingredient:"獸肉",qty:4}]},
  {id:"roast_beef",name:"烤牛",price:75,target:2,reserve:0,recipe:[{ingredient:"草藥",qty:2},{ingredient:"果實",qty:1},{ingredient:"獸肉",qty:6}]}
];
export const RUNTIME_DISH_IDS = ["stewed_chicken","roast_pork","roast_beef"];

// Custom dish contract (user decision 2026-12-30, same as game side):
// the runtime item id IS the dish id. Built-ins keep
// stewed_chicken/roast_pork/roast_beef; a custom dish such as 宮保雞丁
// (id dish_xxx, price 20) is its own item coexisting with 烤雞 (25).
// Only an id-less legacy dish maps by exact built-in name -- never by
// substring (宮保雞丁 is not stewed_chicken) and never by recipe.
const BUILTIN_DISH_ID_BY_NAME = {"烤雞":"stewed_chicken","烤豬":"roast_pork","烤牛":"roast_beef"};

export function getDishRuntimeItemId(dish) {
  const id=String(dish?.id||"").trim();
  if(id) return id;
  return BUILTIN_DISH_ID_BY_NAME[String(dish?.name||"").trim()]||null;
}

export function createStageMenuFromGoals(goals={}, templates=DEFAULT_DISHES, reserveGoals={}) {
  // Every template dish (built-in and custom alike), in template order,
  // whose target or reserve count is set -- read by dish id.
  const seen=new Set();
  const menu=[];
  for(const template of templates||[]) {
    const id=getDishRuntimeItemId(template);
    if(!id||seen.has(id)) continue;
    seen.add(id);
    const target=Math.max(0,Math.floor(Number(goals?.[id])||0));
    const reserve=Math.max(0,Math.floor(Number(reserveGoals?.[id])||0));
    if(target<=0&&reserve<=0) continue;
    menu.push({...template,id,target,reserve,recipe:(template.recipe||[]).map(row=>({...row}))});
  }
  return menu;
}

export function mergeMenuTargetsIntoGoals(existingGoals={}, dishes=[]) {
  // Drop every old dish goal (built-in ids, custom dish_* ids, and the ids
  // of dishes currently on the menu) so stale counts never accumulate or
  // linger; non-dish goals (killElite, herb, ...) are preserved.
  const menuIds=new Set((dishes||[]).map(getDishRuntimeItemId).filter(Boolean));
  const next=Object.fromEntries(Object.entries(existingGoals||{}).filter(([id])=>
    !RUNTIME_DISH_IDS.includes(id)&&!menuIds.has(id)&&!/^dish_/.test(id)));
  for(const dish of dishes||[]) {
    const id=getDishRuntimeItemId(dish);
    const target=Math.max(0,Math.floor(Number(dish.target)||0));
    if(id&&target>0) next[id]=(next[id]||0)+target;
  }
  return next;
}

export function calculateDeliveryStarThresholds(dishes=[], existing=[50,100,150]) {
  const total=dishes.reduce((sum,dish)=>sum+Math.max(0,Number(dish.target)||0)*Math.max(0,Number(dish.price)||0),0);
  if(total>0) return [Math.ceil(total*.6),Math.ceil(total*.85),Math.ceil(total*1.1)];
  return Array.isArray(existing)&&existing.length===3
    ? existing.map(value=>Math.max(1,Math.floor(Number(value)||1)))
    : [50,100,150];
}

// Price conflicts: the game stores one deliveryValue per dish id, so
// copies of the SAME dish id cannot publish with different prices.
// Different ids never conflict -- 宮保雞丁 (dish_xxx, 20) and 烤雞
// (stewed_chicken, 25) coexist. List every conflicting stage/dish/price
// so the author can find each copy, and offer one-click unify to the
// global catalog price of that dish id.
export function findDishPriceConflicts(stageMenus=[]) {
  const byRuntime=new Map();
  for(const menu of stageMenus||[]) {
    for(const dish of menu?.dishes||[]) {
      if((Number(dish.target)||0)+(Number(dish.reserve)||0)<=0) continue;
      const runtimeId=getDishRuntimeItemId(dish);
      if(!runtimeId) continue;
      const entry={stageId:menu.stageId||"",id:runtimeId,name:dish.name,price:Math.max(0,Math.floor(Number(dish.price)||0)),target:Number(dish.target)||0,reserve:Number(dish.reserve)||0};
      if(!byRuntime.has(runtimeId)) byRuntime.set(runtimeId,[]);
      byRuntime.get(runtimeId).push(entry);
    }
  }
  return [...byRuntime.entries()]
    .filter(([,entries])=>new Set(entries.map(e=>e.price)).size>1)
    .map(([runtimeId,entries])=>({runtimeId,entries}));
}

export function formatDishPriceConflicts(conflicts=[]) {
  return (conflicts||[]).map(conflict=>
    "同一遊戲品項（"+conflict.runtimeId+"）售價不一致：\n"+
    conflict.entries.map(e=>"・"+(e.stageId?e.stageId+" ":"")+e.name+"："+e.price+"（出現 "+e.target+"／備用 "+e.reserve+"）").join("\n")
  ).join("\n");
}

// Unify every copy of one dish id (global catalog definitions and all
// stage menu copies) to that dish's global catalog price. The canonical
// dish is identified by id (a display name is still accepted for legacy
// callers); other dish ids are never touched. Returns the changes made.
export function unifyDishPrices(globalDishes=[], stageMenus=[], canonicalIdOrName="") {
  const canonical=(globalDishes||[]).find(d=>getDishRuntimeItemId(d)===canonicalIdOrName)
    || (globalDishes||[]).find(d=>d.name===canonicalIdOrName)
    || (stageMenus||[]).flatMap(m=>m.dishes||[]).find(d=>getDishRuntimeItemId(d)===canonicalIdOrName)
    || (stageMenus||[]).flatMap(m=>m.dishes||[]).find(d=>d.name===canonicalIdOrName);
  if(!canonical) return [];
  const runtimeId=getDishRuntimeItemId(canonical);
  if(!runtimeId) return [];
  const price=Math.max(0,Math.floor(Number(canonical.deliveryValue??canonical.price)||0));
  const changed=[];
  for(const dish of globalDishes||[]) {
    if(getDishRuntimeItemId(dish)!==runtimeId) continue;
    if(Number(dish.deliveryValue??dish.price)!==price) {
      changed.push({where:"全域菜色",name:dish.name,from:Number(dish.deliveryValue??dish.price)||0,to:price});
      dish.deliveryValue=price;
    }
  }
  for(const menu of stageMenus||[]) {
    for(const dish of menu?.dishes||[]) {
      if(getDishRuntimeItemId(dish)!==runtimeId) continue;
      if(Number(dish.price)!==price) {
        changed.push({where:menu.stageId||"",name:dish.name,from:Number(dish.price)||0,to:price});
        dish.price=price;
      }
    }
  }
  return changed;
}

export function buildDeliveryMenuConfig(dishes=[], stageLabel="") {
  const active=dishes.filter(dish=>(Number(dish.target)||0)+(Number(dish.reserve)||0)>0);
  const unsupported=active.filter(dish=>!getDishRuntimeItemId(dish));
  if(unsupported.length) throw new Error("以下菜色沒有對應的遊戲品項 id："+unsupported.map(dish=>dish.name).join("、")+"。請在全域菜色定義中建立菜色（自訂菜色會取得 dish_ 開頭的 id），或使用烤雞、烤豬、烤牛。");
  const conflicts=findDishPriceConflicts([{stageId:stageLabel,dishes}]);
  if(conflicts.length) throw new Error(formatDishPriceConflicts(conflicts)+"\n請統一售價後再發布（發布時可一鍵統一）。");
  const deliveryValues={};
  const menuGoals={};
  const reserveGoals={};
  for(const dish of active) {
    const id=getDishRuntimeItemId(dish);
    const price=Math.max(0,Math.floor(Number(dish.price)||0));
    deliveryValues[id]=price;
    menuGoals[id]=(menuGoals[id]||0)+Math.max(0,Math.floor(Number(dish.target)||0));
    reserveGoals[id]=(reserveGoals[id]||0)+Math.max(0,Math.floor(Number(dish.reserve)||0));
  }
  return {deliveryValues,menuGoals,reserveGoals};
}


export const LAND_OBJECT_TYPES = new Set(["platform","movingPlatform"]);

export function isLandObject(object) {
  return LAND_OBJECT_TYPES.has(object?.type);
}

// Main ground lock (user decision 2026-12-30): the main ground (stages and
// camp) is fixed at y=360. Dragging/inspector cannot move it vertically;
// loading a draft/published map or pasting a stage auto-corrects y to 360
// so the next publish exports 360. Height stays as authored.
export const GROUND_LOCKED_Y = 360;

// Ladder width lock (user decision 2027-01-02): every ladder is 28 wide.
// The inspector width field is disabled, new ladders are created at 28,
// loading a published map normalizes to 28 and publish exports 28, so a
// wider ladder can never round-trip back in.
export const LADDER_WIDTH = 28;

// Facility placement zones (user decision 2027-01-02): on a phone in
// landscape the left dpad and right action pad cover the lower corners of
// the 1200x410 view (camera clamped at the map edges), so processing
// stations and long tables may not sit there. A processing station also
// may not stand on a surface higher than 4x jump height above the ground
// (360 - 4*60 = 120), or its materials/amounts leave the top of the view.
// The delivery box only avoids the interact button itself, not the whole
// right pad. Dragging shows these as translucent grey zones and a drop
// inside one is rejected.
//
// Processing clearance (user decision 2027-01-02, later the same day): a
// processing station keeps one player width (26, the player body width)
// clear on both sides — the operator stands at its right side and another
// player deposits from the left. So for a processing station the control
// pads grow by that width, the map edges keep that width, and every other
// facility is greyed out expanded by that width; dragging another facility
// greys out each processing station expanded the same way.
export const PROCESSING_CLEARANCE = 26;
const CLEARANCE_FACILITY_TYPES = new Set(["processing", "longtable", "delivery", "trash"]);

export function facilityForbiddenZones(type, stageWidth = 1200, objects = [], self = null) {
  const width = Math.max(1, Number(stageWidth) || 1200);
  const zones = [];
  if (type === "delivery") zones.push({ x: width - 118, y: 284, w: 97, h: 97, label: "互動鈕" });
  if (type === "processing" || type === "longtable") {
    const grow = type === "processing" ? PROCESSING_CLEARANCE : 0;
    zones.push(
      { x: 0, y: 200, w: 185 + grow, h: 210, label: "手機左操作區" },
      { x: width - 185 - grow, y: 200, w: 185 + grow, h: 210, label: "手機右操作區" },
    );
  }
  if (type === "processing") {
    zones.push(
      { x: 0, y: 0, w: width, h: 72, label: "太高：加工材料會超出畫面" },
      { x: 0, y: 0, w: PROCESSING_CLEARANCE, h: 410, label: "加工臺左側需預留一人寬" },
      { x: width - PROCESSING_CLEARANCE, y: 0, w: PROCESSING_CLEARANCE, h: 410, label: "加工臺右側需預留一人寬" },
    );
  }
  if (CLEARANCE_FACILITY_TYPES.has(type)) {
    for (const other of objects || []) {
      if (!other || other === self || (self && other.id === self.id)) continue;
      if (type !== "processing" && other.type !== "processing") continue;
      if (type === "processing" && !CLEARANCE_FACILITY_TYPES.has(other.type)) continue;
      zones.push({
        x: (Number(other.x) || 0) - PROCESSING_CLEARANCE,
        y: Number(other.y) || 0,
        w: Math.max(1, Number(other.w) || 1) + PROCESSING_CLEARANCE * 2,
        h: Math.max(1, Number(other.h) || 1),
        label: "加工臺左右需預留一人寬",
      });
    }
  }
  return zones;
}

export function facilityPlacementForbidden(object, stageWidth = 1200, objects = []) {
  if (!object) return null;
  const x = Number(object.x) || 0, y = Number(object.y) || 0;
  const w = Math.max(1, Number(object.w) || 1), h = Math.max(1, Number(object.h) || 1);
  for (const zone of facilityForbiddenZones(object.type, stageWidth, objects, object)) {
    if (x < zone.x + zone.w && x + w > zone.x && y < zone.y + zone.h && y + h > zone.y) return zone;
  }
  return null;
}

export function isGroundObject(object) {
  return object?.type === "platform" && (
    object.id === "ground" || object.publishedId === "ground" ||
    /^(營地)?主地面$/.test(String(object.label || ""))
  );
}

export function lockGroundObjects(objects = []) {
  return (objects || []).map(object =>
    isGroundObject(object) ? { ...object, y: GROUND_LOCKED_Y } : object);
}

export function findSupportingLand(object, objects=[]) {
  if(!object || isLandObject(object)) return null;
  const centerX=Number(object.x||0)+Math.max(1,Number(object.w)||1)/2;
  const bottom=Number(object.y||0)+Math.max(1,Number(object.h)||1);
  const candidates=objects
    .filter(surface=>isLandObject(surface)&&(object.type==="monsterRange"
      ? Number(object.x||0)+Math.max(1,Number(object.w)||1)>Number(surface.x||0)&&Number(object.x||0)<Number(surface.x||0)+Math.max(1,Number(surface.w)||1)
      : centerX>=Number(surface.x||0)&&centerX<=Number(surface.x||0)+Math.max(1,Number(surface.w)||1)))
    .map(surface=>({...surface,_top:Number(surface.y)||0}));
  if(!candidates.length) return null;
  if(object.type==="ladder") {
    // A ladder attaches by its top edge; its lower end may be closer to the ground.
    candidates.sort((a,b)=>Math.abs(a._top-Number(object.y||0))-Math.abs(b._top-Number(object.y||0)));
    return candidates[0];
  }
  const intersecting=candidates.filter(surface=>surface._top>=Number(object.y||0)-2&&surface._top<=bottom+2);
  const pool=intersecting.length?intersecting:candidates;
  pool.sort((a,b)=>Math.abs(a._top-bottom)-Math.abs(b._top-bottom));
  return pool[0];
}

// Facilities and resource nodes never float (user rule 2027-01-03): when
// the object's centre is not over any platform, drop it onto the nearest
// platform below-or-beside, clamped inside that platform's span.
export function dropToNearestPlatform(object, objects=[]) {
  const land=(objects||[]).filter(isLandObject);
  if(!land.length) return null;
  const w=Math.max(1,Number(object.w)||1), h=Math.max(1,Number(object.h)||1);
  const centerX=Number(object.x||0)+w/2, bottom=Number(object.y||0)+h;
  let best=null;
  for(const surface of land){
    const left=Number(surface.x||0), right=left+Math.max(1,Number(surface.w)||1), top=Number(surface.y)||0;
    const dx=centerX<left?left-centerX:centerX>right?centerX-right:0;
    const dy=top>=bottom-2?top-bottom:Math.abs(top-bottom)+10000;
    const score=dx*4+dy;
    if(!best||score<best.score) best={surface,left,right,top,score};
  }
  const x=Math.round(Math.max(best.left,Math.min(best.right-w,Number(object.x||0))));
  return {...object,x,y:Math.max(0,Math.round(best.top-h))};
}

export function snapObjectToLand(object, objects=[]) {
  if(!object || isLandObject(object)) return {...object};
  const surface=findSupportingLand(object,objects);
  if(!surface) return object.type==='ladder' ? null : dropToNearestPlatform(object,objects);
  return {...object,y:Math.max(0,Math.round(object.type==='ladder' ? Number(surface.y) : Number(surface.y)-Number(object.h||0)))};
}

// Ladder anchoring (user report 2026-12-30, corrected same day): the top
// edge anchors to the upper platform, but the height NEVER auto-increases —
// a ladder may intentionally hang without reaching the surface below.
// The ladder only auto-SHORTENS when its bottom would penetrate the next
// surface below (dragging the upper platform down, or a lower surface
// moving up into it); it must never whole-move as a rider or push a
// platform/ground out of place.
// heightCaps (optional Map id->height): during one drag, pass the heights
// captured at drag start so guide-snap shortening mid-drag can restore up
// to — never beyond — the drag-start height. Without caps, the current
// height is the cap (load/publish: shorten-only, hanging preserved).
export function anchorLadders(objects=[],heightCaps=null) {
  const land=(objects||[]).filter(isLandObject);
  return (objects||[]).map(object=>{
    if(object.type!=="ladder") return object;
    const topSurface=findSupportingLand(object,land);
    if(!topSurface) return object;
    const top=Math.max(0,Math.round(Number(topSurface.y)||0));
    const cap=heightCaps?.get?.(object.id);
    const height=Math.max(1,Math.round(Number(cap??object.h)||1));
    const centerX=Number(object.x||0)+Math.max(1,Number(object.w)||1)/2;
    const below=land
      .filter(surface=>centerX>=Number(surface.x||0)&&centerX<=Number(surface.x||0)+Math.max(1,Number(surface.w)||1)
        &&Number(surface.y)>top+1)
      .map(surface=>Number(surface.y));
    if(!below.length) return {...object,y:top,h:height};
    const maxHeight=Math.round(Math.min(...below)-top);
    return {...object,y:top,h:Math.max(1,Math.min(height,maxHeight))};
  });
}

export function normalizeObjectsToLand(objects=[]) {
  objects=lockGroundObjects(objects);
  const land=objects.filter(isLandObject);
  const invalid=[];
  const normalized=objects.map(object=>{
    if(isLandObject(object)) return {...object};
    const snapped=snapObjectToLand(object,land);
    if(!snapped){invalid.push(object.id??object.type);return {...object};}
    return snapped;
  });
  return {objects:anchorLadders(normalized),invalid};
}


export function duplicateStagePreset(preset, newId, newName) {
  if (!preset || !preset.stage || !Array.isArray(preset.objects)) {
    throw new Error("關卡資料不完整，無法複製。");
  }
  const clone = value => JSON.parse(JSON.stringify(value));
  const copied = clone(preset);
  copied.stage.id = String(newId);
  copied.stage.name = String(newName || (preset.stage.name + "（複製）"));
  copied.objects = clone(preset.objects);
  copied.ingredients = clone(Array.isArray(preset.ingredients) ? preset.ingredients : DEFAULT_INGREDIENTS);
  copied.dishes = clone(Array.isArray(preset.dishes) ? preset.dishes : DEFAULT_DISHES);
  return copied;
}


// Whole-stage settings clipboard: copy one stage's entire preset, paste onto
// another stage overwriting all of its settings. Decision (2026-12-30): the
// target keeps its own stage id AND name (identity stays with the target
// slot); everything else — objects, map size, grid, stage config, menu and
// ingredient selection — comes from the source.
export function createStageClipboard(preset) {
  if (!preset || !preset.stage || !Array.isArray(preset.objects)) {
    throw new Error("關卡資料不完整，無法複製整關設定。");
  }
  const clone = value => JSON.parse(JSON.stringify(value));
  return {
    version: 1,
    sourceStageId: String(preset.stage.id || ""),
    sourceStageName: String(preset.stage.name || preset.stage.id || ""),
    preset: clone(preset),
  };
}

export function applyStageClipboard(clipboard, targetPreset) {
  if (!clipboard || !clipboard.preset || !clipboard.preset.stage || !Array.isArray(clipboard.preset.objects)) {
    throw new Error("剪貼簿裡沒有整關設定，請先複製。");
  }
  if (!targetPreset || !targetPreset.stage) {
    throw new Error("目標關卡資料不完整，無法貼上。");
  }
  const clone = value => JSON.parse(JSON.stringify(value));
  const pasted = clone(clipboard.preset);
  pasted.objects = lockGroundObjects(pasted.objects);
  pasted.stage.id = String(targetPreset.stage.id);
  pasted.stage.name = String(targetPreset.stage.name || targetPreset.stage.id);
  pasted.ingredients = clone(Array.isArray(pasted.ingredients) ? pasted.ingredients : DEFAULT_INGREDIENTS);
  pasted.dishes = clone(Array.isArray(pasted.dishes) ? pasted.dishes : DEFAULT_DISHES);
  return pasted;
}


export const DEFAULT_PLAYER_JUMP_HEIGHT = 60;
// The jump guide height mirrors game physics, it is not an author
// preference. A draft saved before the jump height changed 65 -> 60
// persisted editorGuides.jumpHeight=65; restoring it made relative snap
// target a 65px gap and the drag label judge green against 65, publishing
// platforms at y=198 above a 263 top that the player cannot jump
// (2026-12-30 s1_2). Always resolve to the current game constant.
export function resolveJumpGuideHeight(_saved) {
  return DEFAULT_PLAYER_JUMP_HEIGHT;
}
export const JUMP_GUIDE_STEP_MULTIPLIER = 0.5;
export function getJumpGuideBaseY(objects=[], stageHeight=544) {
  const ground=objects.filter(object=>isLandObject(object)&&(
    object.id==="ground" || /營地主地面|主地面/.test(String(object.label||""))
  )).sort((a,b)=>(Number(b.w)||0)-(Number(a.w)||0))[0];
  if(ground) return Math.max(0,Number(ground.y)||0);
  const widest=objects.filter(isLandObject).sort((a,b)=>(Number(b.w)||0)-(Number(a.w)||0))[0];
  return widest ? Math.max(0,Number(widest.y)||0) : Math.max(0,Number(stageHeight)-7);
}
export function getJumpGuideLines(stageHeight, jumpHeight=DEFAULT_PLAYER_JUMP_HEIGHT, baselineY=Math.max(0,Number(stageHeight)-7)) {
  const height=Math.max(1,Number(jumpHeight)||DEFAULT_PLAYER_JUMP_HEIGHT);
  const floorY=Math.max(0,Number(baselineY)||0);
  const maxSteps=Math.floor(floorY/(height*JUMP_GUIDE_STEP_MULTIPLIER));
  return Array.from({length:maxSteps},(_,index)=>{
    const multiplier=(index+1)*JUMP_GUIDE_STEP_MULTIPLIER;
    return {multiplier,height:height*multiplier,y:Math.round(floorY-height*multiplier)};
  }).filter(line=>line.y>=0);
}
export function getJumpDistance(jumpHeight=DEFAULT_PLAYER_JUMP_HEIGHT, moveSpeed=170, gravity=1800) {
  const height=Math.max(1,Number(jumpHeight)||DEFAULT_PLAYER_JUMP_HEIGHT);
  return Math.round(moveSpeed*2*Math.sqrt(2*height/gravity));
}
export function getJumpDistanceLines(stageWidth, jumpHeight=DEFAULT_PLAYER_JUMP_HEIGHT) {
  const distance=getJumpDistance(jumpHeight);
  const count=Math.floor(Math.max(0,Number(stageWidth)||0)/distance);
  return Array.from({length:count},(_,index)=>({multiplier:index+1,distance,x:distance*(index+1)}));
}
// Guide lines are jumpHeight*0.5 apart (30px at jump 60). Tolerance is half
// the line spacing so there is no dead zone between two lines where a
// dragged platform top silently stays off-guide (2026-12-30: top at 197,
// 12px from the 209 line, did not snap under the old tolerance 10).
export const JUMP_GUIDE_SNAP_TOLERANCE = 15;
// Relative top-to-top snap engages when the gap to the platform below is
// within this many px of the jump height.
export const PLATFORM_TOP_RELATIVE_TOLERANCE = 10;
// A platform below counts as the jump origin even without horizontal
// overlap, as long as the horizontal gap is within one jump width
// (2026-12-30 screenshot: moving platform offset 40px from the pink fixed
// platform below, overlap-only rule fell through to the ground and the
// label read 195px instead of 75px).
export const PLATFORM_BELOW_HORIZONTAL_REACH = 91;

export function snapYToJumpGuide(y, stageHeight, jumpHeight=DEFAULT_PLAYER_JUMP_HEIGHT, tolerance=JUMP_GUIDE_SNAP_TOLERANCE, baselineY=Math.max(0,Number(stageHeight)-7)) {
  const current=Number(y)||0;
  const nearest=getJumpGuideLines(stageHeight,jumpHeight,baselineY).sort((a,b)=>Math.abs(a.y-current)-Math.abs(b.y-current))[0];
  if(!nearest || Math.abs(nearest.y-current)>Math.max(0,Number(tolerance)||0)) return {y:current,delta:0,snapped:false};
  return {y:nearest.y,delta:nearest.y-current,snapped:true,multiplier:nearest.multiplier};
}

/**
 * Nearest land top strictly below the dragged platform's top, among land
 * objects (platform / movingPlatform, main ground included) that overlap
 * the dragged platform horizontally or sit within one jump width of it
 * (options.horizontalReach, default PLATFORM_BELOW_HORIZONTAL_REACH) --
 * a jump origin does not need to be directly underneath. The dragged
 * object itself is excluded (by reference or id).
 * Returns {object, top, gap, horizontalGap} or null.
 */
export function findBelowPlatformTop(dragged={}, objects=[], options={}) {
  const x=Number(dragged.x)||0, w=Math.max(1,Number(dragged.w)||1), top=Number(dragged.y)||0;
  const reach=Math.max(0,Number(options.horizontalReach??PLATFORM_BELOW_HORIZONTAL_REACH)||0);
  let best=null;
  for(const object of objects||[]){
    if(!object || object===dragged || !isLandObject(object)) continue;
    if(dragged.id!==undefined && object.id===dragged.id) continue;
    const ox=Number(object.x)||0, ow=Math.max(1,Number(object.w)||1), otop=Number(object.y)||0;
    if(otop<=top) continue;
    const horizontalGap=Math.max(0,ox-(x+w),x-(ox+ow));
    if(horizontalGap>reach) continue;
    if(!best || otop<best.top) best={object,top:otop,gap:otop-top,horizontalGap};
  }
  return best;
}

/**
 * Resolve a dragged platform top Y. Relative snap wins: when the gap to the
 * nearest land top below is within PLATFORM_TOP_RELATIVE_TOLERANCE of the
 * jump height, snap so the top-to-top gap is exactly the jump height (the
 * guide lines alone can leave a 66px gap that looks like 60 but cannot be
 * jumped). Otherwise fall back to the absolute jump-guide lines.
 * Always reports belowTop/gap (gap measured at the resolved Y) for the
 * drag label, even when guides are disabled or nothing snaps.
 */
export function resolvePlatformTopSnap(dragged={}, objects=[], options={}) {
  const rawY=Number(dragged.y)||0;
  const jumpHeight=Math.max(1,Number(options.jumpHeight)||DEFAULT_PLAYER_JUMP_HEIGHT);
  const below=findBelowPlatformTop(dragged,objects,{horizontalReach:options.horizontalReach});
  let y=rawY, snapped=false, snapKind=null;
  if(options.guidesEnabled!==false){
    const relativeTolerance=Math.max(0,Number(options.relativeTolerance??PLATFORM_TOP_RELATIVE_TOLERANCE)||0);
    if(below && Math.abs(below.gap-jumpHeight)<=relativeTolerance){
      y=below.top-jumpHeight; snapped=true; snapKind="relative";
    }else if(options.stageHeight!==undefined){
      const guide=snapYToJumpGuide(rawY,options.stageHeight,jumpHeight,
        options.guideTolerance??JUMP_GUIDE_SNAP_TOLERANCE,options.baselineY);
      y=guide.y; snapped=guide.snapped; snapKind=guide.snapped?"guide":null;
    }
  }
  return {
    y, delta:y-rawY, snapped, snapKind,
    belowTop:below?below.top:null,
    belowId:below?(below.object.id??null):null,
    gap:below?below.top-y:null,
  };
}

/** A/B path summary for a moving platform (A = x/y, B = endX/endY). */
export function movingPlatformPathInfo(object={}) {
  const dx=Math.round((Number(object.endX??object.x)||0)-(Number(object.x)||0));
  const dy=Math.round((Number(object.endY??object.y)||0)-(Number(object.y)||0));
  return {dx,dy,distance:Math.round(Math.hypot(dx,dy)),heightDiff:dy};
}

/**
 * Resolve a dragged B endpoint: clamp inside the stage and snap the ghost
 * top the same way as dragging the platform body (relative top-to-top snap
 * against options.objects first, then the absolute jump-guide lines).
 * Reports belowTop/gap/snapKind for the drag label.
 */
export function snapMovingPlatformEnd(object={}, rawEndX=0, rawEndY=0, options={}) {
  const stageWidth=Math.max(0,Number(options.stageWidth)||0);
  const stageHeight=Math.max(0,Number(options.stageHeight)||0);
  const w=Math.max(0,Number(object.w)||0), h=Math.max(0,Number(object.h)||0);
  const clampY=value=>Math.round(Math.max(0,Math.min(Math.max(0,stageHeight-h),Number(value)||0)));
  const endX=Math.round(Math.max(0,Math.min(Math.max(0,stageWidth-w),Number(rawEndX)||0)));
  const resolved=resolvePlatformTopSnap(
    {...object,x:endX,y:clampY(rawEndY)},
    options.objects||[],
    {stageHeight,jumpHeight:options.jumpHeight??DEFAULT_PLAYER_JUMP_HEIGHT,
     baselineY:options.baselineY,guidesEnabled:options.guidesEnabled,
     guideTolerance:options.guideTolerance,relativeTolerance:options.relativeTolerance});
  const endY=clampY(resolved.y);
  return {endX,endY,snapped:resolved.snapped,snapKind:resolved.snapKind,
    belowTop:resolved.belowTop,belowId:resolved.belowId,
    gap:resolved.belowTop===null?null:resolved.belowTop-endY,
    ...movingPlatformPathInfo({...object,endX,endY})};
}



// Short monster label: "T{tier} {name}". Only when same tier+name collide
// (e.g. four T1 怪) append the smallest distinguishing marker:
// rankName for 菁英/首領, variant letter (A/B) for 一般 a/b.
export function monsterDisplayName(monster, allMonsters = []) {
  const raw = String(monster?.name || "").trim();
  const name = !raw || raw === String(monster?.id || "") ? "怪" : raw;
  const tier = Math.max(1, Number(monster?.tier) || 1);
  const base = `T${tier} ${name}`;
  const peers = (allMonsters || []).filter(
    (m) => m !== monster && (Math.max(1, Number(m?.tier) || 1)) === tier && monsterDisplayName(m, []) === `T${tier} ${name}`
  );
  if (!peers.length) return base;
  const rank = String(monster?.rankName || "").trim();
  if (rank && rank !== "一般") return `${base}·${rank}`;
  const suffix = String(monster?.id || "").match(/([a-z])$/i)?.[1];
  return suffix ? `${base}${suffix.toUpperCase()}` : base;
}

// New monster kinds: the game takes their fight values from the published definition,
// so they start from the built-in monster of the same tier and rank. `models` is the
// game's own list: published maps and drafts can carry older numbers.
export const MONSTER_RANKS = { normal: "一般", elite: "菁英", boss: "首領" };
export const isBuiltInMonster = id => /^mob_\d+(a|b|elite|boss)$/.test(String(id || ""));
export function applyMonsterRank(monster, rank, monsters = []) {
  const tier = Math.max(1, Math.min(4, Number(monster.tier) || 1));
  const model = monsters.find(m => m.id === "mob_" + tier + (rank === "normal" ? "a" : rank));
  Object.assign(monster, { rank, rankName: MONSTER_RANKS[rank] });
  for (const key of ["hp", "atk", "def", "speed", "exp"]) if (model) monster[key] = model[key];
  return monster;
}
// Two people adding something at the same time must not end up with the same id.
const newId = kind => kind + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5);
const nextNumber = (list, name) => { let n = 1; while (list.some(x => x.name === name + n)) n++; return n; };
export function createMonsterType(monsters = [], models = monsters) {
  return applyMonsterRank({ id: newId("monster"), name: "新怪物" + nextNumber(monsters, "新怪物"), tier: 1, meatYield: 1, color: "#c45d5d", size: 32,
    drops: [{ item: "meat", itemName: "獸肉", rate: 1, quantity: 1 }] }, "normal", models);
}
export function createNodeType(nodes = [], ingredient = "berry") {
  return { id: newId("node"), name: "新採集點" + nextNumber(nodes, "新採集點"), outputs: [{ ingredient, qty: 1 }], harvestsPerNode: 0 };
}

// Map a stage id (from the 關卡 ID dropdown) to its preset key.
// Legal ids are camp + official stages; anything else is an auto-numbered
// draft (custom_N / copy_N) created by 新增關卡/複製, never free-typed.
export function presetKeyForStageId(id, officialIds = []) {
  const stageId = String(id || "").trim();
  if (stageId === "camp") return "camp:camp";
  if ((officialIds || []).includes(stageId)) return "stage:" + stageId;
  return "draft:" + stageId;
}

// Inverse of presetKeyForStageId: the preset key is the source of truth for
// a map's id. Saved presets can carry a desynced stage.id (dropdown value
// written under the wrong preset), so export/save must derive from the key.
export function stageIdForPresetKey(key) {
  const presetKey = String(key || "");
  if (presetKey === "camp:camp") return "camp";
  const match = presetKey.match(/^(?:stage|draft):(.+)$/);
  return match ? match[1] : "";
}

// Published-map target for a preset: camp is a legal formal map, official
// stages publish as stages; drafts/unknown ids are rejected by name.
export function resolvePublishedMapTarget(presetKey, officialIds = []) {
  if (presetKey === "camp:camp") return { kind: "camp", mapId: "camp" };
  const stageId = stageIdForPresetKey(presetKey);
  if (presetKey.startsWith("stage:") && (officialIds || []).includes(stageId)) {
    return { kind: "stage", mapId: stageId };
  }
  throw Error("找不到正式關卡 " + (stageId || presetKey) + "；請先選擇既有關卡。");
}

// Turn a publisher Worker failure into cause + next action. status 0 means
// fetch itself threw (network down, or CORS: Worker only allows the
// GitHub Pages origin, so publishing from a local file/other host fails here).
export function describePublishFailure(status, data) {
  if (!status) return "無法連上發布 Worker：請確認網路，並從 GitHub Pages 線上編輯器發布（Worker 只接受該來源，本機檔案或其他網址會被 CORS 擋下）。";
  const serverError = data?.error || ("發布失敗（HTTP " + status + "）");
  const githubStatus = Number(data?.github?.status) || 0;
  if (status === 401) return serverError + "：發布密碼不正確，或與 Worker 的 PUBLISH_PASSWORD Secret 不一致。請確認密碼；若忘記，到 Cloudflare Worker 設定重設 PUBLISH_PASSWORD。";
  if (githubStatus === 401) return serverError + "：Worker 的 GITHUB_TOKEN 已過期或被撤銷（GitHub Bad credentials）。請在 GitHub 重新建立 fine-grained token（本 repo、Contents: Read and write），更新 Worker Secret GITHUB_TOKEN。";
  // Verify/read stages only read public repo data; a 403 there is usually
  // GitHub rate limiting (or an old Worker build calling the API without
  // the token), not token permissions. Only write-stage 403/404 blames it.
  const stage = String(data?.stage || "");
  const readStage = /^(verify|read)\b/.test(stage);
  if (githubStatus === 403 && readStage) return serverError + "：讀取階段被 GitHub 擋下（403），多半是 API 限額（rate limit）或 Worker 版本未帶 token，不是 GITHUB_TOKEN 權限問題。稍後重試；持續發生請確認 Worker 已部署最新版。";
  if (status === 403 || githubStatus === 403 || githubStatus === 404) return serverError + "：Worker 的 GITHUB_TOKEN 權限不足。請確認 token 限定本 repo 且有 Contents: Read and write 權限，必要時重新建立 token 並更新 Worker Secret。";
  if (status >= 500) return serverError + "（HTTP " + status + "）：發布 Worker 或 GitHub 暫時錯誤，稍後重試；持續失敗請看下方階段/GitHub 細節。";
  return serverError + "（HTTP " + status + "）";
}

export function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
}

const PUBLISHED_SECTION_NAMES = {
  platforms: "固定地面", movingPlatforms: "移動平台", nodeSpots: "採集點", props: "設施", enemyRanges: "怪物範圍",
  ladders: "梯子", deliveryBox: "交付台", playerSpawn: "玩家出生點", processingStations: "加工台", objects: "營地物件"
};

// Rules every published map must meet: exactly one ground at the locked height
// or above, and nothing below its bottom edge. Checked before publishing and again in CI, so both agree.
// Returns readable problems; an empty list means the map can be published.
export function publishedMapProblems(document) {
  const grounds = [], items = [];
  (function walk(value, section) {
    if (Array.isArray(value)) return value.forEach(entry => walk(entry, section));
    if (!value || typeof value !== "object") return;
    if (typeof value.y === "number") {
      if (value.id === "ground") grounds.push(value);
      items.push({ section, id: value.id, x: value.x, bottom: value.y + (typeof value.h === "number" ? value.h : 0) });
    }
    for (const [key, child] of Object.entries(value)) walk(child, PUBLISHED_SECTION_NAMES[key] || section);
  })(document, "物件");
  if (grounds.length !== 1) return ["主地面必須剛好一塊，目前有 " + grounds.length + " 塊"];
  const [ground] = grounds;
  if (!(ground.y > 0 && ground.h > 0)) return ["主地面的位置或高度不正確（Y=" + ground.y + "，高=" + ground.h + "）"];
  // Stage export names the lowest platform "ground", so a platform dropped
  // below the locked main ground would silently replace it.
  if (ground.y > GROUND_LOCKED_Y) return ["有固定地面（X=" + Math.round(ground.x) + "，Y=" + ground.y + "）放在主地面下方，匯出時會被誤當成主地面"];
  const stations = document.processingStations || [];
  if (stations.length && stations.every(station => Number(station.minPartySize) > 1)) return ["加工台全部勾選了「只在四人時出現」，1～3 人會沒有加工台；請至少留一座不勾選"];
  const bottom = ground.y + ground.h;
  return items.filter(item => item.bottom > bottom).map(item =>
    item.section + (item.id ? " " + item.id : "") + "（X=" + Math.round(item.x) + "）低於地面底部 " + Math.ceil(item.bottom - bottom) + "px");
}

export function summarizePublishResults(results = []) {
  const ok = results.filter(r => r.ok);
  const failed = results.filter(r => !r.ok);
  const lines = [`發布完成：成功 ${ok.length} 張，失敗 ${failed.length} 張`];
  if (ok.length) lines.push("成功：" + ok.map(r => r.label).join("、"));
  for (const r of failed) lines.push(`失敗：${r.label}（${r.error || "未知錯誤"}）`);
  return lines.join("\n");
}

export function documentHash(document) {
  const text = stableStringify(document);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return text.length + ":" + h1.toString(16) + ":" + h2.toString(16);
}

// Display name hides the internal stage code: s2_1 shows as 第 6關,
// s2_5 as 第10關 (two-digit space reserved so labels align).
export function stageDisplayName(id) {
  const match = /^s(\d+)_(\d+)$/.exec(String(id || ""));
  if (!match) return String(id || "");
  const number = (Number(match[1]) - 1) * 5 + Number(match[2]);
  return "第" + String(number).padStart(2, " ") + "關";
}

export const LAB_URL = "https://neverfade-carry-history-lab.eva5107911.workers.dev";

// Lab auto-deploy fires exactly once per publish action: always for a single
// publish, and for publish-all only when at least one map succeeded.
export function shouldTriggerLabDeploy(mode, results = []) {
  if (mode === "single") return true;
  return results.some(r => r && r.ok);
}

export function labDeployMessage(labDeploy) {
  if (labDeploy && labDeploy.triggered) return "Lab 部署中，約幾分鐘後可測：" + LAB_URL;
  const reason = labDeploy && labDeploy.error ? "（" + labDeploy.error + "）" : "";
  return "地圖已發布，但 Lab 自動部署未觸發" + reason + "；正式版未更動，Lab 需手動觸發部署後才會更新。";
}

// Global catalog (ingredients, node types, monsters incl. drop rates, and
// dish definitions: composition/recipe, price, weight, smoke) is shared by
// every stage; a stage only picks how many of each dish appear (target) and
// how many are reserve. The catalog is published inside each stage document
// as stageConfig.customContent so the game importer and a reopened editor
// both read the author's saved values instead of seeded defaults.
export function buildCustomContent(catalog = {}, dishes = []) {
  const globalDishes = Array.isArray(catalog.dishes) && catalog.dishes.length
    ? catalog.dishes
    : (dishes || []);
  return {
    ingredients: JSON.parse(JSON.stringify(catalog.ingredients || [])),
    nodeTypes: JSON.parse(JSON.stringify(catalog.collection?.nodeTypes || [])),
    monsters: JSON.parse(JSON.stringify(catalog.monsters || [])),
    ...(Array.isArray(catalog.backgrounds) ? { backgrounds: JSON.parse(JSON.stringify(catalog.backgrounds)) } : {}),
    // Global dish definitions only: strip per-stage target/reserve counts.
    dishes: globalDishes.map(d => {
      const { target, reserve, ...definition } = d || {};
      return { ...definition, recipe: (d.recipe || []).map(r => ({ ...r })) };
    })
  };
}

export function catalogFromCustomContent(baseCatalog = {}, custom = null) {
  if (!custom || typeof custom !== "object") return baseCatalog;
  const next = { ...baseCatalog, collection: { ...(baseCatalog.collection || {}) } };
  if (Array.isArray(custom.ingredients) && custom.ingredients.length) {
    next.ingredients = JSON.parse(JSON.stringify(custom.ingredients));
  }
  if (Array.isArray(custom.nodeTypes) && custom.nodeTypes.length) {
    next.collection.nodeTypes = JSON.parse(JSON.stringify(custom.nodeTypes));
  }
  if (Array.isArray(custom.monsters) && custom.monsters.length) {
    next.monsters = JSON.parse(JSON.stringify(custom.monsters));
  }
  if (Array.isArray(custom.backgrounds)) next.backgrounds = JSON.parse(JSON.stringify(custom.backgrounds));
  if (Array.isArray(custom.dishes) && custom.dishes.length) {
    // Dish definitions are global. Older publishes carried the stage menu
    // here; strip any per-stage counts so one stage cannot leak its
    // target/reserve into the shared catalog.
    next.dishes = custom.dishes.map(d => {
      const { target, reserve, ...definition } = d || {};
      return { ...definition, recipe: (d.recipe || []).map(r => ({ ...r })) };
    });
  }
  return next;
}

// A change to the shared definitions goes out inside every stage document while that stage's
// own map and settings stay exactly as published. Prices follow the definition (the game lets a
// stage's old price win), and a menu entry for a dish that no longer exists is dropped, because
// the game refuses to build with one.
export function withGlobalCatalog(publishedDocument, customContent) {
  if (!publishedDocument || publishedDocument.kind !== "stage") return publishedDocument;
  const { nodeHp: _legacyNodeHp, ...stageConfig } = publishedDocument.stageConfig || {};
  if (!customContent) return { ...publishedDocument, stageConfig };
  const dishes = new Map((customContent.dishes || []).map(dish => [getDishRuntimeItemId(dish), dish]));
  const known = counts => Object.fromEntries(Object.entries(counts).filter(([id]) => !/^dish_/.test(id) || dishes.has(id)));
  for (const key of ["goals", "reserveGoals", "deliveryValues"]) if (stageConfig[key]) stageConfig[key] = known(stageConfig[key]);
  for (const id of Object.keys(stageConfig.deliveryValues || {})) {
    const price = Number(dishes.get(id)?.deliveryValue ?? dishes.get(id)?.price);
    if (Number.isFinite(price)) stageConfig.deliveryValues[id] = Math.max(0, Math.floor(price));
  }
  return { ...publishedDocument, stageConfig: { ...stageConfig, customContent } };
}

// The editor renumbers objects on every load (ladder 9 -> 52, editor_platform_21
// -> editor_platform_64). Number them by first use so only real edits differ.
export function sameDocument(a, b) { return contentHash(a) === contentHash(b); }

function contentHash(document) {
  const seen = new Map();
  const rename = value => {
    if (Array.isArray(value)) return value.map(rename);
    if (!value || typeof value !== "object") return value;
    // The stamp says which shared settings a publish was based on, and an upload only travels in
    // this file; neither is part of the map.
    return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "sharedRevision" && key !== "upload").map(([key, child]) => {
      const serial = (key === "id" || key === "platformId") && /^(.*?)(\d+)$/.exec(String(child));
      if (!serial || !/^(editor_(moving_)?platform_|long_table_|trash_can_)?$/.test(serial[1])) return [key, rename(child)];
      if (!seen.has(child)) seen.set(child, serial[1] + "#" + seen.size);
      return [key, seen.get(child)];
    }));
  };
  const copy = JSON.parse(stableStringify(document));
  // Until 2027-01-02 a map chose its own touch keys; that choice now belongs to its background.
  if (copy?.layout) delete copy.layout.controls;
  return documentHash(rename(copy));
}

// False when a stage only picks up shared definitions (dishes, monsters,
// gathering points); its own map and settings are as already published.
export function mapContentChanged(document, published) {
  const own = ({ stageConfig: { customContent, deliveryValues, ...config } = {}, ...rest } = {}) => contentHash({ ...rest, config });
  return own(document) !== own(published);
}

// Ladder export: a ladder hangs from its top platform, so the height clamp
// must use the next surface strictly BELOW the ladder top. Including the
// top platform itself (pl.y >= o.y) clamped every platform ladder to h=8
// on publish, and loading that published map overwrote the draft with h=8.
export function exportLadders(objects=[], fallbackBottomY=360) {
  const plats=(objects||[]).filter(o=>o.type==="platform");
  return (objects||[]).filter(o=>o.type==="ladder").map(o=>{
    const below=plats.filter(pl=>o.x+o.w>pl.x&&o.x<pl.x+pl.w&&Number(pl.y)>Number(o.y)+1).map(pl=>Number(pl.y));
    const limit=below.length?Math.min(...below):Number(fallbackBottomY);
    return {id:String(o.id),x:Math.round(o.x),y:Math.round(o.y),w:LADDER_WIDTH,
      h:Math.min(Math.round(o.h),Math.max(8,Math.round(limit)-Math.round(o.y)))};
  });
}

// Moving platforms publish as layout.movingPlatforms[] (game-side contract):
// id, x/y/w/h (A point, top-left), endX/endY (B point, top-left), speed
// (px/s), dwell (seconds), moveMode (pingpong|loop|oneway), label.
// Coordinates use the same top-left convention as platforms, so reloading a
// published map restores A/B exactly. publishedId (set on reload) keeps the
// exported id stable across publish/reload cycles; the caller only writes
// the movingPlatforms key when this list is non-empty.
export const MOVING_PLATFORM_MODES = new Set(["pingpong", "loop", "oneway"]);

export function exportMovingPlatforms(objects = []) {
  // A copied platform carries the original's publishedId; the game refuses a map with two equal ids.
  const used = new Set();
  const uniqueId = o => {
    let id = o.publishedId ? String(o.publishedId) : "editor_moving_platform_" + o.id;
    for (let n = 2, base = id; used.has(id); n++) id = base + "_" + n;
    used.add(id);
    return id;
  };
  return (objects || []).filter(o => o.type === "movingPlatform").map(o => {
    const x = Math.round(Number(o.x) || 0), y = Math.round(Number(o.y) || 0);
    const speed = Number(o.speed), dwell = Number(o.dwell);
    return {
      id: uniqueId(o),
      x, y,
      w: Math.round(Number(o.w) || 0), h: Math.round(Number(o.h) || 0),
      endX: Number.isFinite(Number(o.endX)) && o.endX != null ? Math.round(Number(o.endX)) : x + 240,
      endY: Number.isFinite(Number(o.endY)) && o.endY != null ? Math.round(Number(o.endY)) : y,
      speed: Number.isFinite(speed) && speed > 0 ? speed : 80,
      dwell: Number.isFinite(dwell) && dwell >= 0 ? dwell : 1,
      moveMode: MOVING_PLATFORM_MODES.has(o.moveMode) ? o.moveMode : "pingpong",
      label: String(o.label || "移動地面"),
    };
  });
}

// Monster activity ranges must carry their surface: exporting only
// minX/maxX lost the platform, so reloading a published map put every
// range back on the ground (y=328) and the game spawned them randomly
// on any overlapping platform including the ground.
export function exportEnemyRanges(objects=[], platformIdFor=(o=>String(o.id))) {
  const plats=(objects||[]).filter(o=>o.type==="platform");
  return (objects||[]).filter(o=>o.type==="monsterRange"&&o.id!=="boss_range").map(o=>{
    const bottom=Math.round(Number(o.y)+Number(o.h));
    const surface=plats
      .filter(pl=>o.x+o.w>pl.x&&o.x<pl.x+pl.w)
      .sort((a,b)=>Math.abs(Number(a.y)-bottom)-Math.abs(Number(b.y)-bottom))[0];
    return {minX:Math.round(o.x),maxX:Math.round(o.x+o.w),
      ...(surface?{y:Math.round(surface.y),platformId:platformIdFor(surface)}:{y:bottom}),
      monsterTypeId:o.monsterTypeId||"__random__"};
  });
}

// An activity range may only name a monster this stage has switched on: the
// game spawns nothing in a range whose monster is off.
export function stageMonsterIds(enemies=[]) {
  return new Set((enemies||[]).filter(e=>Number(e?.count)>0).map(e=>String(e.id)));
}

// Choices for a range's 種類 select: a monster that is off is never listed.
export function rangeMonsterChoices(monsters=[], enemies=[], current="__random__") {
  const on=stageMonsterIds(enemies);
  const choices=[{value:"__random__",label:"隨機"},{value:"__disabled__",label:"關閉"},
    ...(monsters||[]).filter(m=>on.has(String(m.id))).map(m=>({value:String(m.id),label:monsterDisplayName(m,monsters)}))];
  const selected=choices.some(c=>c.value===current)?current:"__random__";
  return choices.map(c=>({...c,selected:c.value===selected}));
}

// Maps saved before that rule can still name a monster that is off. Loading
// turns such a range into 隨機, so the menu, the draft and the export agree.
export function settleMonsterRanges(objects=[], enemies=[]) {
  const on=stageMonsterIds(enemies);
  return (objects||[]).map(o=>o.type!=="monsterRange"||o.id==="boss_range"||!o.monsterTypeId||["__random__","__disabled__"].includes(o.monsterTypeId)||on.has(String(o.monsterTypeId))?o:{...o,monsterTypeId:"__random__"});
}

// Switching a monster off hands its ranges back to 隨機. Returns how many changed.
export function releaseMonsterRanges(objects=[], monsterId="") {
  const ranges=(objects||[]).filter(o=>o.type==="monsterRange"&&o.monsterTypeId===monsterId);
  for(const range of ranges)range.monsterTypeId="__random__";
  return ranges.length;
}

export function publishedRangeObject(range={}) {
  const surfaceY=Number(range.y);
  return {type:"monsterRange",x:range.minX,
    y:Number.isFinite(surfaceY)&&surfaceY>0?surfaceY-32:328,
    w:Math.max(32,Number(range.maxX)-Number(range.minX)),h:32,
    label:"怪物活動範圍",monsterTypeId:range.monsterTypeId||"__random__"};
}

// Convert a published map document back into editor objects (left/top).
// Facility x conventions must invert productionPatch export exactly:
// long table / processing / delivery / spawn x is the CENTER, resource
// x/y is the center, trash x is the left edge, y is the support surface.
// (Long table previously imported center as left edge, shifting it right
// by half its width on every publish -> reload cycle.)
export function publishedMapObjects(doc) {
  const L = doc?.layout || {};
  const objs = [];
  let nid = 1;
  const add = o => objs.push({ id: nid++, ...o });
  (L.platforms || []).forEach(pl => add({ type: 'platform', x: pl.x, y: pl.id === 'ground' ? GROUND_LOCKED_Y : pl.y, w: pl.w, h: pl.h, label: pl.id === 'ground' ? '主地面' : '固定地面' }));
  (L.movingPlatforms || []).forEach(mp => add({ type: 'movingPlatform', x: mp.x, y: mp.y, w: mp.w, h: mp.h,
    endX: mp.endX ?? mp.x, endY: mp.endY ?? mp.y, speed: mp.speed ?? 80, dwell: mp.dwell ?? 1,
    moveMode: mp.moveMode || 'pingpong', label: mp.label || '移動地面',
    ...(mp.id ? { publishedId: String(mp.id) } : {}) }));
  (L.ladders || []).forEach(la => add({ type: 'ladder', x: la.x, y: la.y, w: LADDER_WIDTH, h: la.h, label: '梯子' }));
  (L.nodeSpots || []).forEach(n => add({ type: 'resource', x: n.x - 24, y: n.y - 24, w: 48, h: 48, label: '資源點', nodeTypeId: n.resourceTypeId || '__random__' }));
  (L.enemyRanges || []).forEach(r => add(publishedRangeObject(r)));
  (L.props || []).forEach(pr => {
    if (pr.type === 'table') { const w = pr.width || 128; add({ type: 'longtable', x: pr.x - w / 2, y: pr.y - 48, w, h: 48, label: '長桌' }); }
    if (pr.type === 'trash') add({ type: 'trash', x: pr.x, y: pr.y - 48, w: 48, h: 48, label: '垃圾桶' });
  });
  (doc?.processingStations || L.processingStations || []).forEach(st => add({ type: 'processing', x: st.x - 32, y: st.y - 48, w: 64, h: 48, label: '加工台', ...(Number(st.minPartySize) === 4 ? { fourPlayerOnly: true } : {}) }));
  if (L.deliveryBox) add({ type: 'delivery', x: L.deliveryBox.x - 32, y: L.deliveryBox.y - 48, w: 64, h: 48, label: '交付台' });
  if (L.playerSpawn) add({ type: 'spawn', x: L.playerSpawn.x - 16, y: L.playerSpawn.y - 32, w: 32, h: 32, label: '玩家出生點' });
  (L.objects || []).forEach(o => add(o.type === 'ladder' ? { ...o, w: LADDER_WIDTH } : { ...o }));
  return doc?.stageConfig ? settleMonsterRanges(objs, doc.stageConfig.enemies) : objs;
}

// ---- Scene backgrounds (layout.background) ----
// The game shows the top 410px of a map and draws the picture behind it.
// Camp without a choice uses the forest; a stage without one keeps the plain
// night sky. Same rule as src/render/scene-background.mjs in the game repo.
export const GAME_VIEW_HEIGHT = 410;
export const DEFAULT_CAMP_BACKGROUND = "forest";
export function effectiveBackground(id, isCamp, catalog) {
  const known = value => (catalog || []).some(b => b.id === value);
  if (id && known(id)) return id;
  return isCamp && known(DEFAULT_CAMP_BACKGROUND) ? DEFAULT_CAMP_BACKGROUND : "";
}
// A draft can still name a picture that was taken out of the list. The game build
// stops on an unknown one, so it is left out of the published map. With no list
// loaded nothing can be judged, and the saved choice goes through unchanged.
export function publishedBackground(id, catalog) {
  if (!id || (catalog?.length && !catalog.some(b => b.id === id))) return {};
  return { background: id };
}
export function backgroundChoices(catalog, isCamp) {
  return isCamp ? [...(catalog || [])] : [{ id: "", name: "原本夜空" }, ...(catalog || [])];
}

// ---- Touch key look ----
// "" = the look for dark scenes; "bright" = the same glass with dark-outlined labels.
// Chosen per background (src/backgrounds.mjs), no longer per map.
export const CONTROL_STYLES = [{ id: "", name: "暗背景版（預設）" }, { id: "bright", name: "亮背景版" }];

// Published enemy counts keep the game's own unit (solo baseline; the game
// spawns ceil(count * (1 + 0.5 * (party - 1)))). The editor shows and accepts
// what a two-player party really meets, so these two convert at the input only.
// Bosses never multiply (user rule 2027-01-01): the game raises their HP and
// attack instead, so their stored count is the real count for every party.
export function enemyCountForParty(stored,partySize,rank){
 if(rank==="boss")return Math.ceil(Math.max(0,Number(stored)||0));
 return Math.ceil(Math.max(0,Number(stored)||0)*(1+0.5*(partySize-1)));
}
// Halves (not thirds) keep the round trip exact: 1,2,3,4 -> 0.5,1,2,2.5.
export function storedEnemyCountFromDuo(duo,rank){
 const count=Math.max(0,Math.floor(Number(duo)||0));
 if(rank==="boss")return count;
 return Math.floor(count/3)*2+(count%3)/2;
}

// Stage locks (user decision 2027-01-02): finished stages stay locked so a
// stray edit or publish cannot change them. Stages 1-5 are locked by
// default; the author's toggle is remembered per browser.
export const DEFAULT_LOCKED_STAGES = ["s1_1", "s1_2", "s1_3", "s1_4", "s1_5"];
export function lockedStageIds(stored) {
  return new Set(Array.isArray(stored) ? stored.filter(id => typeof id === "string") : DEFAULT_LOCKED_STAGES);
}
export function toggleStageLock(stored, stageId) {
  const locked = lockedStageIds(stored);
  if (locked.has(stageId)) locked.delete(stageId); else locked.add(stageId);
  return [...locked].sort();
}
