const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../src/services/challengeMembership.js'),'utf8').replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
function fixture(){
 const disk=new Map(),rows=[{challenge_id:'walk',user_id:'A',progress:42,completed:false}];let owner='A',fail=false,writes=0;
 const api=vm.runInNewContext(source+'\n;({readCachedMembership,loadChallengeMembership,joinChallengeMembership})',{
  Crypto:{CryptoDigestAlgorithm:{SHA256:'sha256'},digestStringAsync:async s=>require('node:crypto').createHash('sha256').update(s).digest('hex')},
  AsyncStorage:{getItem:async k=>disk.get(k),setItem:async(k,v)=>disk.set(k,v)},
  supabase:{auth:{getUser:async()=>({data:{user:{id:owner}}})},from:()=>({
   select:()=>({eq:async()=>fail?{error:{message:'offline'}}:{data:rows.filter(r=>r.user_id===owner)}}),
   upsert:async(row,options)=>{writes++;assert.equal(options.ignoreDuplicates,true);assert.equal(row.progress,undefined);if(fail)return{error:{message:'denied'}};if(!rows.find(r=>r.user_id===row.user_id&&r.challenge_id===row.challenge_id))rows.push({...row,progress:0});return{};}
  })}
 });return{api,disk,rows,owner:v=>owner=v,fail:v=>fail=v,writes:()=>writes};
}
let count=0;async function test(name,fn){await fn();count++;console.log('PASS '+name)}
(async()=>{
 await test('account-scoped cache ignores legacy shared membership',async()=>{const f=fixture();f.disk.set('gofit_joined_challenges','{"walk":true}');assert.equal((await f.api.readCachedMembership('B')).length,0)});
 await test('rejoining never resets existing earned progress',async()=>{const f=fixture();await f.api.joinChallengeMembership('A','walk');assert.equal(f.rows[0].progress,42)});
 await test('concurrent taps submit only one join',async()=>{const f=fixture();await Promise.all([f.api.joinChallengeMembership('A','new'),f.api.joinChallengeMembership('A','new')]);assert.equal(f.writes(),1)});
 await test('server failure creates no local successful membership',async()=>{const f=fixture();f.fail(true);await assert.rejects(f.api.joinChallengeMembership('A','new'),/offline/);assert.equal((await f.api.readCachedMembership('A')).length,0)});
 await test('foreign authenticated identity cannot submit a join',async()=>{const f=fixture();f.owner('B');await assert.rejects(f.api.joinChallengeMembership('A','new'),/account changed/);assert.equal(f.writes(),0)});
 await test('empty cloud membership clears an old cache',async()=>{const f=fixture();f.rows.length=0;f.disk.set('gf_challenge_membership_A',JSON.stringify({version:1,userId:'A',rows:[{user_id:'A',challenge_id:'old',progress:1,is_active:true}]}));await f.api.loadChallengeMembership('A');assert.equal((await f.api.readCachedMembership('A')).length,0)});
 await test('foreign response is rejected before caching',async()=>{const f=fixture();f.disk.set('gf_challenge_membership_A',JSON.stringify({version:1,userId:'A',rows:[{user_id:'B',challenge_id:'old',progress:1,is_active:true}]}));await assert.rejects(f.api.readCachedMembership('A'),/Invalid/)});
 await test('participant loader filters membership by challenge and active status',async()=>{
 const calls=[];
 const api=vm.runInNewContext(source+'\n;({loadVisibleChallengeParticipants})',{AsyncStorage:{},supabase:{from:table=>({select:fields=>table==='challenge_progress'?{eq:(key,value)=>{calls.push([key,value]);return{eq:async(k,v)=>{calls.push([k,v]);return{data:[{user_id:'A',created_at:'2026-10-01'}]}}}}}:{in:async(key,ids)=>{assert.equal(key,'id');assert.equal(ids.join(','),'A');return{data:[{id:'A',name:'Owner'}]}}}})}});
 const rows=await api.loadVisibleChallengeParticipants('walk');assert.equal(rows[0].name,'Owner');assert.equal(JSON.stringify(calls),JSON.stringify([['challenge_id','walk'],['completed',false]]));
 });
 await test('participant network error is not converted to fake people',async()=>{
 const api=vm.runInNewContext(source+'\n;({loadVisibleChallengeParticipants})',{AsyncStorage:{},supabase:{from:()=>({select:()=>({eq:()=>({eq:async()=>({error:{message:'offline'}})})})})}});
 await assert.rejects(api.loadVisibleChallengeParticipants('walk'),/offline/);
 });
 console.log(count+' challenge membership checks passed; deployed RLS and device flows remain unverified.');
})().catch(error=>{console.error(error);process.exitCode=1});
