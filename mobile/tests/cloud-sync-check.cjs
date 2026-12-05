const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const ctx=vm.createContext({});
const api=vm.runInContext(fs.readFileSync(path.join(root,'src/services/cloudSync.js'),'utf8').replace(/^export /gm,'')+'\n;({createCloudSync,ownsDataKey})',ctx);
let id=0,clock=10000,passed=0;
const uid='11111111-1111-4111-8111-111111111111',key='gf_profile_'+uid;
function fixture() {
 const disk=new Map(),docs=new Map(),ops=new Map(); let activeUser=uid,loseAck=false,fail=false,badAck=false;
 const storage={getItem:async k=>disk.get(k)??null,setItem:async(k,v)=>{disk.set(k,v)},removeItem:async k=>disk.delete(k),getAllKeys:async()=>[...disk.keys()]};
 const remote={auth:{getUser:async()=>({data:{user:{id:activeUser}}})},rpc:async(name,p)=>{
  if(fail) return {error:{message:'offline'}};
  if(name==='wegofit_sync_pull') return {data:[...docs].filter(([k])=>k>p.p_after).sort(([a],[b])=>a.localeCompare(b)).slice(0,100).map(([doc_key,d])=>({doc_key,...d}))};
  if(name==='wegofit_sync_read')return{data:{doc_key:p.p_doc_key,...docs.get(p.p_doc_key)}};
  if(badAck)return{data:{status:'applied',op_id:'wrong',revision:1}};
  if(ops.has(p.p_op_id))return{data:ops.get(p.p_op_id)};
  const old=docs.get(p.p_doc_key); const conflict=old && old.revision!==p.p_expected_revision;
  const revision=conflict?old.revision:(old?.revision||0)+1;
  const answer={op_id:p.p_op_id,status:conflict?'conflict':'applied',revision};
  if(!conflict)docs.set(p.p_doc_key,{value:p.p_value,revision});
  ops.set(p.p_op_id,answer);
  if(loseAck){loseAck=false;throw Error('response lost after commit')}
  return{data:answer};
 }};
 const make=()=>api.createCloudSync({storage,remote,userId:uid,uuid:()=>String(++id),now:()=>clock});
 return {disk,docs,ops,storage,make,user:u=>activeUser=u,lose:()=>loseAck=true,offline:b=>fail=b,bad:b=>badAck=b};
}
async function test(name,fn){await fn();passed++;console.log('PASS '+name)}
(async()=>{
 await test('account boundary rejects foreign profile and journal keys',async()=>{assert.equal(api.ownsDataKey('gf_profile_other',uid),false);assert.equal(api.ownsDataKey('gf_cloud_journal_'+uid,uid),false);const f=fixture();await assert.rejects(f.make().commit([['gf_profile_other','{}']]),/Invalid/)});
 await test('concurrent commits retain every pending operation',async()=>{const f=fixture(),e=f.make();await Promise.all([e.commit([[key,'{"name":"A"}']]),e.commit([[key,'{"name":"B"}']])]);assert.equal((await e.inspect()).pending.length,2);assert.equal(f.disk.get(key),'{"name":"B"}')});
 await test('journal survives projection failure and restores on restart',async()=>{const f=fixture(),original=f.storage.setItem;f.storage.setItem=async(k,v)=>{if(k===key)throw Error('disk fixture');return original(k,v)};await assert.rejects(f.make().commit([[key,'{}']]));f.storage.setItem=original;const e=f.make();await e.initialize();assert.equal(f.disk.get(key),'{}');assert.equal((await e.inspect()).pending.length,1)});
 await test('journal failure never reports success or changes projections',async()=>{const f=fixture();f.storage.setItem=async()=>{throw Error('disk full')};await assert.rejects(f.make().commit([[key,'{}']]));assert.equal(f.disk.has(key),false)});
 await test('offline failures remain queued and reconnect retries',async()=>{const f=fixture(),e=f.make();await e.commit([[key,'{}']]);f.offline(true);await assert.rejects(e.flush());assert.equal((await e.inspect()).pending.length,1);f.offline(false);const result=await e.flush(true);assert.equal(result.pending,0)});
 await test('lost acknowledgment retries the same operation without duplicate revision',async()=>{const f=fixture(),e=f.make();await e.commit([[key,'{}']]);f.lose();assert.equal((await e.flush()).pending,1);assert.equal((await e.flush(true)).pending,0);assert.equal(f.docs.get(key).revision,1)});
 await test('multiple edits rebase their revision only after acknowledged predecessor',async()=>{const f=fixture(),e=f.make();await e.commit([[key,'{}']]);await e.commit([[key,'{"name":"new"}']]);assert.equal((await e.flush()).pending,0);assert.equal(f.docs.get(key).revision,2);assert.equal(f.docs.get(key).value,'{"name":"new"}')});
 await test('conflicts retain local change and prevent cloud overwrite',async()=>{const f=fixture(),e=f.make();f.docs.set(key,{value:'{"name":"remote"}',revision:3});await e.commit([[key,'{"name":"local"}']]);const result=await e.flush();assert.equal(result.conflicts,1);assert.equal(f.disk.get(key),'{"name":"local"}');assert.equal(f.docs.get(key).revision,3)});
 await test('clean-device hydration restores remote values',async()=>{const f=fixture(),e=f.make();f.docs.set(key,{value:'{"name":"remote"}',revision:2});await e.initialize();await e.flush();assert.equal(f.disk.get(key),'{"name":"remote"}')});
 await test('explicit local conflict choice uses a new operation and archives both versions',async()=>{const f=fixture(),e=f.make();f.docs.set(key,{value:'{"name":"remote"}',revision:2});await e.commit([[key,'{"name":"local"}']]);await e.flush();await e.resolveConflict(key,'local');assert.equal((await e.flush(true)).pending,0);assert.equal(f.docs.get(key).value,'{"name":"local"}');assert.equal((await e.inspect()).conflictArchive.length,1)});
 await test('explicit cloud conflict choice replaces projection and retains local recovery copy',async()=>{const f=fixture(),e=f.make();f.docs.set(key,{value:'{"name":"remote"}',revision:2});await e.commit([[key,'{"name":"local"}']]);await e.flush();await e.resolveConflict(key,'cloud');assert.equal(f.disk.get(key),'{"name":"remote"}');assert.equal((await e.inspect()).conflictArchive[0].local,'{"name":"local"}')});
 await test('tombstone deletion survives restart and cloud hydration',async()=>{const f=fixture(),e=f.make();await e.commit([[key,'{}']]);await e.flush();await e.commit([[key,null]]);const next=f.make();await next.initialize();await next.flush();assert.equal(f.disk.has(key),false);assert.equal(f.docs.get(key).value,null)});
 await test('unverified acknowledgment cannot remove pending writes',async()=>{const f=fixture(),e=f.make();await e.commit([[key,'{}']]);f.bad(true);assert.equal((await e.flush()).pending,1)});
 await test('auth account switch blocks remote writes',async()=>{const f=fixture(),e=f.make();await e.commit([[key,'{}']]);f.user('other');await assert.rejects(e.flush(),/does not match/);assert.equal(f.docs.size,0)});
 await test('disposed session cannot save or synchronize',async()=>{const f=fixture(),e=f.make();e.dispose();await assert.rejects(e.commit([[key,'{}']]));await assert.rejects(e.flush())});
 await test('corrupted journal is retained rather than reset',async()=>{const f=fixture();f.disk.set('gf_cloud_journal_'+uid,'broken');await assert.rejects(f.make().initialize());assert.equal(f.disk.get('gf_cloud_journal_'+uid),'broken')});
 await test('hydration paginates beyond a hundred records',async()=>{const f=fixture(),e=f.make();for(let i=0;i<105;i++)f.docs.set('gf_log_'+uid+'_'+String(i).padStart(4,'0'),{value:'{}',revision:1});await e.flush();assert.equal(Object.keys((await e.inspect()).documents).length,105)});
 console.log(passed+' cloud queue tests passed. Supabase deployment and native disk behavior require separate tests.');
})().catch(error=>{console.error(error);process.exitCode=1});
