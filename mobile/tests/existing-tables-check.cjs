const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const load=p=>fs.readFileSync(p,'utf8').replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
const context=vm.createContext({Date,console});
const calculations=fs.readFileSync('src/utils/calculations.js','utf8').split('export {')[0];
const api=vm.runInContext(calculations+'\n'+load('src/services/existingTableCodec.js')+'\n'+load('src/services/existingTableTransport.js')+'\n'+load('src/services/cloudSync.js')+'\n;({createExistingTableTransport,createCloudSync,prepareExistingValue,snapshotRows,profileColumns})',context);
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',day='2026-10-15',key=`gf_log_${owner}_${day}`;
let counter=1;const uuid=()=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(counter++).padStart(12,'0')}`;
const hash=async s=>crypto.createHash('sha256').update(s).digest('hex');
function fixture(){
 const disk=new Map(),db=Object.fromEntries(['profiles','food_logs','exercise_logs','water_logs','weight_logs','sleep_logs','meal_plans'].map(t=>[t,[]]));
 let active=owner,fail=false,lose=false,writes=0;
 const storage={getItem:async k=>disk.get(k)??null,setItem:async(k,v)=>disk.set(k,v),removeItem:async k=>disk.delete(k),getAllKeys:async()=>[...disk.keys()]};
 const remote={auth:{getUser:async()=>({data:{user:{id:active}}})},from:table=>{
  let action='read',payload,options,filters=[],fields='*',start=0,end=99999;
  const query={select:s=>{fields=s;return query},eq:(k,v)=>{filters.push([k,v]);return query},is:(k,v)=>{filters.push([k,v]);return query},order:()=>query,range:(a,b)=>{start=a;end=b;return query},
   update:p=>{action='update';payload=p;return query},delete:()=>{action='delete';return query},upsert:(p,o)=>{action='insert';payload=p;options=o;return query},
   then:(resolve,reject)=>Promise.resolve().then(()=>{
    if(fail)return {error:{message:'offline'}};
    const matches=r=>filters.every(([k,v])=>typeof r[k]==='object'&&r[k]!==null?JSON.stringify(r[k])===v:r[k]===v);
    let selected=db[table].filter(matches);
    if(action!=='read')writes++;
    if(action==='update')selected.forEach(r=>Object.assign(r,payload));
    if(action==='delete')db[table]=db[table].filter(r=>!selected.includes(r));
    if(action==='insert'){
     assert.equal(options.ignoreDuplicates,true);assert.equal(options.onConflict,'id');
     if(db[table].some(r=>r.id===payload.id))selected=[];
     else {const row={...JSON.parse(JSON.stringify(payload)),logged_at:'2026-10-15T10:00:00Z',generated_at:'2026-10-15T10:00:00Z'};db[table].push(row);selected=[row]}
    }
    if(action!=='read'&&lose){lose=false;throw Error('response lost')}
    return {data:selected.slice(start,end+1).map(r=>fields==='*'?{...r}:Object.fromEntries(fields.split(',').map(k=>[k.trim(),r[k.trim()]])))};
   }).then(resolve,reject)};return query;
 }};
 const transport=api.createExistingTableTransport({remote,storage,userId:owner,hash});
 const make=()=>api.createCloudSync({remote,storage,userId:owner,uuid,transport});
 return {disk,db,storage,remote,transport,make,user:x=>active=x,offline:x=>fail=x,lose:()=>lose=true,writes:()=>writes};
}
const log=(foods=[],water=0,exercise=[])=>JSON.stringify({date:day,meals:{breakfast:foods,lunch:[],dinner:[],snacks:[]},exercise,water_litres:water});
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name)}
(async()=>{
 await test('profile DTO excludes entitlement, role and foreign ownership',async()=>{const row=api.profileColumns({id:other,name:'Test',subscription:'annual',is_vip:true,role:'coach'},owner);assert.equal(row.id,owner);assert.deepEqual(Object.keys(row).sort(),['id','name'])});
 await test('legacy record UUIDs become stable in normalized projection',async()=>{const value=api.prepareExistingValue(key,log([{id:'old',name:'Food'}]),uuid);assert.equal(api.prepareExistingValue(key,value,uuid),value);assert.match(JSON.parse(value).meals.breakfast[0].id,/^aaaaaaaa-/)});
 await test('meal plan date is persisted once and numeric timestamps work',async()=>{const value=api.prepareExistingValue('gofit_mealplan_'+owner,JSON.stringify({generatedAt:1792020000000}),uuid);assert.equal(api.prepareExistingValue('gofit_mealplan_'+owner,value,uuid),value);assert.match(JSON.parse(value).week_start,/^2026-/)});
 await test('workout calories aliases and whole minute schema are explicit',async()=>{const rows=api.snapshotRows(key,log([],0,[{id:uuid(),duration_sec:61,caloriesBurned:12}]),owner);assert.equal(rows.exercise_logs[0].calories_burned,12);assert.equal(rows.exercise_logs[0].duration_min,1);assert.equal(rows.exercise_logs[0].verified,false)});
 await test('food writes and hydration use existing tables without RPC',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([[key,log([{id:uuid(),name:'Rice',cal:100,p:3}])]]);assert.equal((await e.flush()).pending,0);assert.equal(f.db.food_logs.length,1);assert.equal(JSON.parse(f.disk.get(key)).totals.caloriesEaten,100)});
 await test('response loss retries same row and does not duplicate food',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([[key,log([{id:uuid(),name:'Rice'}])]]);f.lose();assert.equal((await e.flush()).pending,1);assert.equal((await e.flush(true)).pending,0);assert.equal(f.db.food_logs.length,1)});
 await test('offline journal survives restart and reconnect',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([[key,log([{id:uuid(),name:'Rice'}])]]);f.offline(true);await assert.rejects(e.flush(),/offline/);const restart=f.make();await restart.initialize();f.offline(false);assert.equal((await restart.flush(true)).pending,0)});
 await test('delete reconciles known row only and retains unrelated records',async()=>{const f=fixture(),e=f.make(),id=uuid();await e.initialize();await e.commit([[key,log([{id,name:'Rice'}])]]);await e.flush();f.db.food_logs.push({id:uuid(),user_id:other,date:day,food_name:'Private'});await e.commit([[key,log()]]);await e.flush();assert.equal(f.db.food_logs.length,1);assert.equal(f.db.food_logs[0].user_id,other)});
 await test('concurrent cloud edits retain conflict and local recovery value',async()=>{const f=fixture(),e=f.make(),id=uuid();await e.initialize();await e.commit([[key,log([{id,name:'Rice',cal:10}])]]);await e.flush();await e.commit([[key,log([{id,name:'Rice',cal:20}])]]);f.db.food_logs[0].calories=30;assert.equal((await e.flush()).conflicts,1);assert.equal(f.db.food_logs[0].calories,30);assert.equal(JSON.parse(f.disk.get(key)).meals.breakfast[0].cal,20)});
 await test('account switch blocks writes',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([[key,log([{id:uuid(),name:'Rice'}])]]);f.user(other);await assert.rejects(e.flush(),/account/);assert.equal(f.writes(),0)});
 await test('water edit updates same dated row with acknowledged quantity',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([[key,log([],1)]]);await e.flush();await e.commit([[key,log([],2)]]);assert.equal((await e.flush()).pending,0);assert.equal(f.db.water_logs.length,1);assert.equal(f.db.water_logs[0].litres,2)});
 await test('duplicate water records fail without deleting any rows',async()=>{const f=fixture(),e=f.make();f.db.water_logs.push(...[1,2].map(n=>({id:uuid(),user_id:owner,date:day,litres:n})));await e.initialize();await assert.rejects(e.flush(),/Duplicate water/);assert.equal(f.db.water_logs.length,2)});
 await test('cloud hydration restores calories and preserves matching exact local duration',async()=>{const f=fixture(),e=f.make(),id=uuid();await e.initialize();await e.commit([[key,log([],0,[{id,name:'Walking',duration_sec:61,caloriesBurned:12}])]]);await e.flush();const saved=JSON.parse(f.disk.get(key));assert.equal(saved.exercise[0].duration_sec,61);assert.equal(saved.totals.caloriesBurned,12)});
 await test('new device restores minute precision rather than fabricating exact seconds',async()=>{const f=fixture();f.db.exercise_logs.push({...api.snapshotRows(key,log([],0,[{id:uuid(),name:'Walking',duration_sec:61,caloriesBurned:12}]),owner).exercise_logs[0]});const e=f.make();await e.initialize();await e.flush();assert.equal(JSON.parse(f.disk.get(key)).exercise[0].duration_sec,60)});
 await test('initial conflicting profile is never silently overwritten',async()=>{const f=fixture(),e=f.make();f.db.profiles.push({id:owner,name:'Cloud'});await e.initialize();await e.commit([['gf_profile_'+owner,JSON.stringify({name:'Local'})]]);assert.equal((await e.flush()).conflicts,1);assert.equal(f.db.profiles[0].name,'Cloud')});
 await test('new account syncs onboarding over the empty sign-up row',async()=>{const f=fixture(),e=f.make();f.db.profiles.push({id:owner,name:'Amina',onboarded:false});await e.initialize();await e.commit([['gf_profile_'+owner,JSON.stringify({name:'Amina',weight_kg:70,onboarded:true})]]);await e.commit([['gf_onboarded_'+owner,'true']]);const r=await e.flush();assert.equal(r.pending,0);assert.ok(r.lastSynced);assert.equal(f.db.profiles[0].weight_kg,70);assert.equal(f.db.profiles[0].onboarded,true)});
 await test('profile update after hydration preserves paid subscription columns',async()=>{const f=fixture(),e=f.make();f.db.profiles.push({id:owner,name:'Cloud',subscription:'annual',is_vip:true});await e.initialize();await e.flush();const p=JSON.parse(f.disk.get('gf_profile_'+owner));await e.commit([['gf_profile_'+owner,JSON.stringify({...p,name:'Local',subscription:'monthly'})]]);assert.equal((await e.flush()).pending,0);assert.equal(f.db.profiles[0].name,'Local');assert.equal(f.db.profiles[0].subscription,'annual')});
 await test('meal plan persists in deployed table and hydrates on clean cache',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([['gofit_mealplan_'+owner,JSON.stringify({meals:['Rice'],week_start:day})]]);assert.equal((await e.flush()).pending,0);assert.equal(f.db.meal_plans.length,1)});
 await test('concurrent devices use one stable water record ID',async()=>{const f=fixture();const second=api.createExistingTableTransport({remote:f.remote,storage:f.storage,userId:owner,hash});const ops=[f.transport,second].map(t=>t.apply({id:uuid(),key,value:log([],1),baseValue:null}));const results=await Promise.all(ops);assert.ok(results.every(r=>r.data?.status==='applied'));assert.equal(f.db.water_logs.length,1)});
 await test('legacy queue migration archives operations and normalizes record IDs',async()=>{const f=fixture();f.disk.set('gf_cloud_journal_'+owner,JSON.stringify({version:1,documents:{[key]:{value:log([{id:'legacy',name:'Rice'}]),revision:2}},pending:[{id:'legacy-op',key,value:log([{id:'legacy',name:'Rice'}]),revision:2}]}));const e=f.make();await e.initialize();const state=await e.inspect();assert.equal(state.migrationArchive.length,1);assert.equal(state.pending.length,1);assert.match(JSON.parse(state.pending[0].value).meals.breakfast[0].id,/^aaaaaaaa-/);assert.equal((await e.flush()).pending,0)});
 await test('profile change never calls client-side subscription write',async()=>{const f=fixture(),e=f.make();await e.initialize();await e.commit([['gf_profile_'+owner,JSON.stringify({name:'Test',subscription:'active',is_vip:true})]]);await e.flush();assert.equal(f.db.profiles[0].subscription,undefined);assert.equal(f.db.profiles[0].is_vip,undefined)});
 await test('workout score, steps, whole minutes and food serving reach the tables',async()=>{
  const rows=vm.runInContext('snapshotRows',context)(key,JSON.stringify({meals:{dinner:[{id:uuid(),name:'Matoke',serving:'200g',cal:176}]},exercise:[{id:uuid(),name:'Walk',duration_sec:276,integrityScore:57,stepCount:412},{id:uuid(),name:'Short',duration_sec:20,integrityScore:null}],water_litres:0}),owner);
  assert.deepEqual([rows.exercise_logs[0].integrity_score,rows.exercise_logs[0].step_count,rows.exercise_logs[0].duration_min],[57,412,4]);
  assert.deepEqual([rows.exercise_logs[1].integrity_score,rows.exercise_logs[1].duration_min],[0,1]);
  assert.deepEqual([rows.food_logs[0].quantity,rows.food_logs[0].unit],[1,'200g']);
 });
 console.log(passed+' existing-table adapter checks passed with database/network doubles; live RLS and device persistence require separate verification.');
})().catch(e=>{console.error(e);process.exitCode=1});
