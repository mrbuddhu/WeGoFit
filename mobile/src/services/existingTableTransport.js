import { canonicalJson, prepareExistingValue, profileFromRow, sameColumns, snapshotRows } from "./existingTableCodec";
import { emptyLog, recalc } from "../utils/calculations";

export function createExistingTableTransport({ remote, storage, userId, hash }) {
  const prefix = name => `${name}_${userId}`;
  const tables = ["profiles","food_logs","exercise_logs","water_logs","weight_logs","sleep_logs","meal_plans"];
  const assertRows = (rows, table) => {
    if (!Array.isArray(rows) || rows.some(row => (table === "profiles" ? row.id : row.user_id) !== userId)) throw new Error("Cloud rows do not match the signed-in account.");
    return rows;
  };
  async function authorize() {
    const { data, error } = await remote.auth.getUser();
    if (error || data?.user?.id !== userId) throw new Error("Sync account does not match signed-in user.");
  }
  async function readRows(table, day) {
    let all = [];
    for (let page = 0; page < 20; page++) {
      let query = remote.from(table).select("*").eq(table === "profiles" ? "id" : "user_id",userId).order("id");
      if (day) query = query.eq(table === "meal_plans" ? "week_start" : "date",day);
      const { data,error } = await query.range(page*500,page*500+499);
      if (error) throw new Error(`${table}: ${error.message}`);
      const rows = assertRows(data,table); all = [...all,...rows];
      if (rows.length < 500) return all;
    }
    throw new Error("Cloud history exceeds this sync window; no records were discarded.");
  }
  function limitToOwner(query, table, id) {
    return query.eq(table === "profiles" ? "id" : "user_id",userId).eq("id",id);
  }
  function condition(query, row) {
    for (const [field,value] of Object.entries(row)) {
      if (["id","user_id"].includes(field)) continue;
      query = value === null ? query.is(field,null) : query.eq(field, typeof value === "object" ? JSON.stringify(value) : value);
    }
    return query;
  }
  async function writeRow(table, before, after, actual, id) {
    await authorize();
    if (after && actual && sameColumns(actual,after)) return;
    if (actual && (!before || !sameColumns(actual,before))) throw Object.assign(new Error("This record changed in the cloud. Both versions are retained."),{conflict:true});
    let response;
    if (!after) {
      if (!actual) return;
      response = await condition(limitToOwner(remote.from(table).delete(),table,id),before).select("id"+(table === "profiles" ? "" : ",user_id"));
    } else if (actual) {
      response = await condition(limitToOwner(remote.from(table).update(after),table,id),before).select("id"+(table === "profiles" ? "" : ",user_id"));
    } else {
      // Stable PK provides idempotent retries; do not overwrite a concurrently inserted row.
      response = await remote.from(table).upsert({...after,id},{onConflict:"id",ignoreDuplicates:true}).select("id"+(table === "profiles" ? "" : ",user_id"));
    }
    if (response.error) throw new Error(response.error.message);
    if (!Array.isArray(response.data) || response.data.length !== 1 || response.data[0].id !== id || table !== "profiles" && response.data[0].user_id !== userId) {
      const current = (await readRows(table,after?.date||after?.week_start)).find(row=>row.id===id);
      if (after && current && sameColumns(current,after) || !after && !current) return;
      throw Object.assign(new Error("Cloud write was not acknowledged, or the record changed."),{conflict:true});
    }
  }
  const blank = key => key.startsWith(prefix("gf_log")) ? {meals:{},exercise:[],water_litres:0} : key.startsWith(prefix("gf_profile")) ? {} : key.startsWith(prefix("gf_onboarded")) ? false : [];
  async function apply(op) {
    await authorize();
    try {
      const after = snapshotRows(op.key,op.value,userId);
      const before = !op.baseValue && op.key === prefix("gofit_mealplan") ? {} : snapshotRows(op.key,op.baseValue ?? JSON.stringify(blank(op.key)),userId);
      for (const [table,next] of Object.entries(after)) {
        const prev = before[table] || [];
        const day = next[0]?.date||prev[0]?.date||next[0]?.week_start;
        const actualRows = await readRows(table,day);
        if (table === "profiles") {
          const wanted = next[0],old = prev[0] || {id:userId},actual=actualRows[0];
          const patch = Object.fromEntries(Object.entries(wanted).filter(([k,v])=>k==='id'||JSON.stringify(old[k])!==JSON.stringify(v)));
          if (Object.keys(patch).length > 1) {
            const expected = Object.fromEntries(Object.keys(patch).filter(k=>old[k]!==undefined).map(k=>[k,old[k]]));
            if (actual && sameColumns(actual,patch)) continue;
            // A first snapshot may fill the empty row sign-up creates (onboarded = false),
            // but never replaces a profile that has already completed onboarding.
            if (actual && !op.baseValue && actual.onboarded !== false) throw Object.assign(new Error("Review the existing cloud profile before replacing it."),{conflict:true});
            await writeRow(table,expected,patch,actual,userId);
          }
        } else if (["water_logs","meal_plans"].includes(table)) {
          if (actualRows.length > 1) throw new Error(`${table} has duplicate dated records. Review them before syncing.`);
          const wanted=next[0],old=prev[0],actual=actualRows[0];
          if (sameColumns(old,wanted)) continue;
          if (actual && sameColumns(actual,wanted)) continue;
          const digest = await hash(`${table}:${userId}:${day}`);
          const stableId = `${digest.slice(0,8)}-${digest.slice(8,12)}-5${digest.slice(13,16)}-a${digest.slice(17,20)}-${digest.slice(20,32)}`;
          await writeRow(table,old,wanted,actual,actual?.id||stableId);
        } else {
          const prior = new Map(prev.map(row=>[row.id,row])),following=new Map(next.map(row=>[row.id,row]));
          for (const row of next) {
            const old=prior.get(row.id);
            if (sameColumns(old,row)) continue;
            await writeRow(table,old,row,actualRows.find(item=>item.id===row.id),row.id);
          }
          for (const old of prev) if (!following.has(old.id)) await writeRow(table,old,null,actualRows.find(item=>item.id===old.id),old.id);
        }
      }
      const latest = await read(op.key);
      return {data:{op_id:op.id,status:"applied",revision:latest.data.revision}};
    } catch(error) {
      if (error.conflict) { const latest=await read(op.key); return {data:{op_id:op.id,status:"conflict",revision:latest.data.revision}}; }
      return {error:{message:error.message}};
    }
  }
  async function allDocuments() {
    await authorize();
    const fetched = await Promise.all(tables.map(async table=>[table,await readRows(table)]));
    const data=Object.fromEntries(fetched),docs={};
    const localProfile=JSON.parse(await storage.getItem(prefix("gf_profile"))||"{}");
    if (data.profiles[0]) {
      docs[prefix("gf_profile")]=profileFromRow(data.profiles[0],localProfile);
      docs[prefix("gf_onboarded")]=data.profiles[0].onboarded===true;
    }
    const localWeights=JSON.parse(await storage.getItem(prefix("gf_weights"))||"[]");
    docs[prefix("gf_weights")]=data.weight_logs.map(row=>({...localWeights.find(w=>w.id===row.id),id:row.id,date:row.date,weight:row.weight_kg,weight_kg:row.weight_kg})).sort((a,b)=>a.date.localeCompare(b.date));
    docs[prefix("gf_sleep_history")]=data.sleep_logs.map(row=>({id:row.id,date:row.date,bedTime:row.bed_time,wakeTime:row.wake_time,duration:row.duration,quality:row.quality,notes:row.notes,loggedAt:row.logged_at})).sort((a,b)=>a.date.localeCompare(b.date));
    const days = new Set([...data.food_logs,...data.exercise_logs,...data.water_logs,...data.sleep_logs].map(row=>row.date));
    const localKeys = await storage.getAllKeys();
    localKeys.filter(key=>key.startsWith(prefix("gf_log")+'_')).forEach(key=>days.add(key.slice((prefix("gf_log")+'_').length)));
    for (const day of days) {
      const key=prefix("gf_log")+'_'+day,local=JSON.parse(await storage.getItem(key)||"null")||emptyLog(day);
      const meals={breakfast:[],lunch:[],dinner:[],snacks:[]};
      for(const row of data.food_logs.filter(item=>item.date===day)) {
        const previous=Object.values(local.meals||{}).flat().find(item=>item.id===row.id);
        if(!meals[row.meal])meals[row.meal]=[];
        meals[row.meal].push({...previous,id:row.id,name:row.food_name,foodName:row.food_name,cal:row.calories,calories:row.calories,p:row.protein,protein:row.protein,c:row.carbs,carbs:row.carbs,f:row.fat,fat:row.fat,qty:row.quantity,unit:row.unit,serving:previous?.serving??(row.unit&&row.unit!=="g"?row.unit:undefined)});
      }
      const exercise=data.exercise_logs.filter(row=>row.date===day).map(row=>{
        const previous=(local.exercise||[]).find(item=>item.id===row.id);
        const preserved=previous && sameColumns(row,snapshotRows(key,JSON.stringify({...emptyLog(day),exercise:[previous]}),userId).exercise_logs[0]);
        return {...previous,id:row.id,name:row.name,duration_sec:preserved && Number.isFinite(previous.duration_sec)?previous.duration_sec:row.duration_min*60,durationMin:row.duration_min,calories:row.calories_burned,caloriesBurned:row.calories_burned,calories_burned:row.calories_burned,distance_km:row.distance_km,avg_speed:row.avg_speed,max_speed:row.max_speed,steps:row.step_count,step_count:row.step_count,stepCount:row.step_count,integrity_score:row.integrity_score,integrityScore:row.integrity_score,verified:row.verified,source:row.source};
      });
      const water=data.water_logs.filter(row=>row.date===day);if(water.length>1)throw new Error("Duplicate water records require review.");
      const sleeps=docs[prefix("gf_sleep_history")].filter(row=>row.date===day);
      docs[key]=recalc({...local,date:day,meals,exercise,water_litres:water[0]?.litres||0,sleep:sleeps[sleeps.length-1]||null});
    }
    const plans=data.meal_plans.slice().sort((a,b)=>String(a.generated_at).localeCompare(String(b.generated_at)));
    if(plans.length)docs[prefix("gofit_mealplan")]={...plans[plans.length-1].plan_data,week_start:plans[plans.length-1].week_start};
    return Promise.all(Object.entries(docs).sort(([a],[b])=>a.localeCompare(b)).map(async([doc_key,value])=>({doc_key,value:JSON.stringify(value),revision:await hash(canonicalJson(value))})));
  }
  let pullRows=null;
  async function pull(cursor) {
    if(!cursor)pullRows=await allDocuments();
    const data=(pullRows||[]).filter(row=>row.doc_key>cursor).slice(0,100);
    return {data};
  }
  async function read(key) {
    const docs=await allDocuments();
    const row=docs.find(item=>item.doc_key===key);
    return {data:row||{doc_key:key,value:null,revision:await hash('null')}};
  }
  return {apply,pull,read,prepareValue:prepareExistingValue,name:"existing-tables-v1"};
}
