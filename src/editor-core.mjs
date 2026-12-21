export const DEFAULT_INGREDIENTS = ["果實","草藥","礦石","獸肉","獸皮","魔晶","殘卷"];
export const DEFAULT_DISHES = [
  {name:"烤雞",price:25,target:4,reserve:0,recipe:[{ingredient:"草藥",qty:1},{ingredient:"果實",qty:1},{ingredient:"獸肉",qty:2}]},
  {name:"烤豬",price:50,target:2,reserve:0,recipe:[{ingredient:"草藥",qty:1},{ingredient:"果實",qty:2},{ingredient:"獸肉",qty:4}]},
  {name:"烤牛",price:75,target:2,reserve:0,recipe:[{ingredient:"草藥",qty:2},{ingredient:"果實",qty:1},{ingredient:"獸肉",qty:6}]}
];
export const RUNTIME_DISH_IDS = ["stewed_chicken","roast_pork","roast_beef"];

function classifyRuntimeItem(value) {
  const text=String(value||"").toLowerCase();
  if(/雞|chicken|stewed_chicken/.test(text)) return "stewed_chicken";
  if(/豬|pork|roast_pork/.test(text)) return "roast_pork";
  if(/牛|beef|roast_beef/.test(text)) return "roast_beef";
  return null;
}

export function getDishRuntimeItemId(dish) {
  const byName=classifyRuntimeItem(dish?.name);
  if(byName) return byName;
  const recipeIds=[...new Set((dish?.recipe||[]).map(row=>classifyRuntimeItem(row?.ingredient)).filter(Boolean))];
  return recipeIds.length===1?recipeIds[0]:null;
}

export function createStageMenuFromGoals(goals={}, templates=DEFAULT_DISHES, reserveGoals={}) {
  const byId=new Map(templates.map(dish=>[getDishRuntimeItemId(dish),dish]).filter(([id])=>id));
  return RUNTIME_DISH_IDS
    .filter(id=>Number(goals?.[id])>0||Number(reserveGoals?.[id])>0)
    .map(id=>{
      const template=byId.get(id)||DEFAULT_DISHES.find(dish=>getDishRuntimeItemId(dish)===id);
      if(!template) return null;
      return {...template,target:Math.max(0,Math.floor(Number(goals[id])||0)),reserve:Math.max(0,Math.floor(Number(reserveGoals?.[id])||0)),recipe:(template.recipe||[]).map(row=>({...row}))};
    })
    .filter(Boolean);
}

export function mergeMenuTargetsIntoGoals(existingGoals={}, dishes=[]) {
  const next=Object.fromEntries(Object.entries(existingGoals||{}).filter(([id])=>!RUNTIME_DISH_IDS.includes(id)));
  for(const dish of dishes) {
    const id=getDishRuntimeItemId(dish);
    if(id) next[id]=(next[id]||0)+Math.max(0,Math.floor(Number(dish.target)||0));
  }
  return next;
}

export function calculateDeliveryStarThresholds(dishes=[], existing=[50,100,150]) {
  const total=dishes.reduce((sum,dish)=>sum+Math.max(0,Number(dish.target)||0)*Math.max(0,Number(dish.price)||0),0);
  if(total>0) return [Math.ceil(total*.6),Math.ceil(total*.85),Math.ceil(total)];
  return Array.isArray(existing)&&existing.length===3
    ? existing.map(value=>Math.max(1,Math.floor(Number(value)||1)))
    : [50,100,150];
}

export function buildDeliveryMenuConfig(dishes=[]) {
  const active=dishes.filter(dish=>(Number(dish.target)||0)+(Number(dish.reserve)||0)>0);
  const unsupported=active.filter(dish=>!getDishRuntimeItemId(dish));
  if(unsupported.length) throw new Error("以下菜色尚未對應遊戲內建品項："+unsupported.map(dish=>dish.name).join("、")+"。請先使用烤雞、烤豬或烤牛配方／名稱。");
  const deliveryValues={};
  const menuGoals={};
  const reserveGoals={};
  for(const dish of active) {
    const id=getDishRuntimeItemId(dish);
    const price=Math.max(0,Math.floor(Number(dish.price)||0));
    if(Object.prototype.hasOwnProperty.call(deliveryValues,id)&&deliveryValues[id]!==price) {
      throw new Error("同一遊戲品項不可設定不同售價："+dish.name+"。請統一售價後再發布。");
    }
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

export function findSupportingLand(object, objects=[]) {
  if(!object || isLandObject(object)) return null;
  const centerX=Number(object.x||0)+Math.max(1,Number(object.w)||1)/2;
  const bottom=Number(object.y||0)+Math.max(1,Number(object.h)||1);
  const candidates=objects
    .filter(surface=>isLandObject(surface)&&centerX>=Number(surface.x||0)&&centerX<=Number(surface.x||0)+Math.max(1,Number(surface.w)||1))
    .map(surface=>({...surface,_top:Number(surface.y)||0}));
  if(!candidates.length) return null;
  const intersecting=candidates.filter(surface=>surface._top>=Number(object.y||0)-2&&surface._top<=bottom+2);
  const pool=intersecting.length?intersecting:candidates;
  pool.sort((a,b)=>Math.abs(a._top-bottom)-Math.abs(b._top-bottom));
  return pool[0];
}

export function snapObjectToLand(object, objects=[]) {
  if(!object || isLandObject(object)) return {...object};
  const surface=findSupportingLand(object,objects);
  if(!surface) return null;
  return {...object,y:Math.max(0,Math.round(Number(surface.y)-Number(object.h||0)))};
}

export function normalizeObjectsToLand(objects=[]) {
  const land=objects.filter(isLandObject);
  const invalid=[];
  const normalized=objects.map(object=>{
    if(isLandObject(object)) return {...object};
    const snapped=snapObjectToLand(object,land);
    if(!snapped){invalid.push(object.id??object.type);return {...object};}
    return snapped;
  });
  return {objects:normalized,invalid};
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


export const DEFAULT_PLAYER_JUMP_HEIGHT = 72;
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
export function snapYToJumpGuide(y, stageHeight, jumpHeight=DEFAULT_PLAYER_JUMP_HEIGHT, tolerance=10, baselineY=Math.max(0,Number(stageHeight)-7)) {
  const current=Number(y)||0;
  const nearest=getJumpGuideLines(stageHeight,jumpHeight,baselineY).sort((a,b)=>Math.abs(a.y-current)-Math.abs(b.y-current))[0];
  if(!nearest || Math.abs(nearest.y-current)>Math.max(0,Number(tolerance)||0)) return {y:current,delta:0,snapped:false};
  return {y:nearest.y,delta:nearest.y-current,snapped:true,multiplier:nearest.multiplier};
}
