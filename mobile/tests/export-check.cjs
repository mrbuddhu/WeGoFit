const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../src/services/dataExport.js'),'utf8').replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
let count=0;
function fixture(authorized=true){
 const disk=new Map([['gf_profile_A','{"name":"A"}'],['gf_profile_B','{"name":"B"}'],['gf_chat_A','[]'],['sb-secret-auth-token','"private"'],['gf_cloud_journal_A','{"pending":[],"conflictArchive":[]}']]);let shared=null,removed=0;
 const context={AsyncStorage:{getAllKeys:async()=>[...disk.keys()],getItem:async k=>disk.get(k),multiGet:async keys=>keys.map(k=>[k,disk.get(k)])},FileSystem:{cacheDirectory:'/cache/',writeAsStringAsync:async(p,text)=>{shared=JSON.parse(text)},deleteAsync:async()=>removed++},Sharing:{isAvailableAsync:async()=>true,shareAsync:async()=>{}},supabase:{rpc:async()=>authorized?{data:[{client_id:'assigned',documents:[]}]}:{error:{message:'Authorized coach assignment required'}}},ownsDataKey:(key,user)=>key==='gf_profile_'+user||key.startsWith('gf_log_'+user+'_')};
 return{api:vm.runInNewContext(source+'\n;({exportUserData,exportCoachData})',context),result:()=>shared,removed:()=>removed};
}
async function test(name,fn){await fn();count++;console.log('PASS '+name)}
(async()=>{
 await test('personal export excludes foreign accounts and authentication secrets',async()=>{const f=fixture();await f.api.exportUserData('A');assert.deepEqual(Object.keys(f.result().records).sort(),['gf_chat_A','gf_profile_A']);assert.equal(f.removed(),1)});
 await test('personal export includes pending recovery data without exposing auth storage',async()=>{const f=fixture();await f.api.exportUserData('A');assert.ok(f.result().recovery);assert.ok(!JSON.stringify(f.result()).includes('private'))});
 await test('unauthenticated personal export is rejected',async()=>{await assert.rejects(fixture().api.exportUserData(null),/Sign in/)});
 await test('coach export propagates authorization denial without creating a file',async()=>{const f=fixture(false);await assert.rejects(f.api.exportCoachData(),/Authorized/);assert.equal(f.result(),null)});
 await test('coach export shares acknowledged assigned-client data',async()=>{const f=fixture();await f.api.exportCoachData();assert.equal(f.result().clients[0].client_id,'assigned');assert.equal(f.removed(),1)});
 console.log(count+' export checks passed; native sharing requires device testing.');
})().catch(error=>{console.error(error);process.exitCode=1});
