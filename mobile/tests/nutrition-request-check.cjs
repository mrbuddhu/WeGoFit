const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),parser=require('@babel/parser'),traverse=require('@babel/traverse').default;
const src=fs.readFileSync('src/components/shared.js','utf8');let body;traverse(parser.parse(src,{sourceType:'module',plugins:['jsx']}),{FunctionDeclaration(p){if(p.node.id?.name==='fetchNutrition')body=src.slice(p.node.start,p.node.end);}});
function fixture({session=true,status=200,hang=false,broken=false}={}){let alarm,cleared=false,calls=0,headers;
 const fn=vm.runInNewContext(body+';fetchNutrition',{AbortController,supabase:{auth:{getSession:async()=>({data:{session:session?{access_token:'fixture-jwt'}:null}})}},SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-public',normalizeFoodNutrition:x=>x,
 setTimeout:f=>{alarm=f;return 1;},clearTimeout:()=>{cleared=true;},fetch:async(_url,args)=>{calls++;headers=args.headers;return {status,ok:status===200,json:()=>hang?new Promise((_,reject)=>args.signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})))):broken?Promise.reject(new SyntaxError('bad JSON')):Promise.resolve({calories:42})};}});
 return {fn,fire:()=>alarm(),get calls(){return calls},get headers(){return headers},get cleared(){return cleared}};}
(async()=>{
 let h=fixture();assert.equal((await h.fn('food')).calories,42);assert.equal(h.headers.Authorization,'Bearer fixture-jwt');assert.ok(h.cleared);console.log('PASS authenticated request returns result and cleans timer');
 h=fixture({session:false});await assert.rejects(h.fn('food'),/UNAUTHENTICATED/);assert.equal(h.calls,0);assert.ok(h.cleared);console.log('PASS missing session prevents outbound request');
 h=fixture({hang:true});const pending=h.fn('food');await new Promise(r=>setImmediate(r));assert.equal(h.cleared,false);h.fire();await assert.rejects(pending,/TIMEOUT/);assert.ok(h.cleared);console.log('PASS 200 headers with stalled body remain covered by timeout');
 h=fixture({broken:true});await assert.rejects(h.fn('food'),/bad JSON/);assert.ok(h.cleared);console.log('PASS malformed response settles and cleans timer');
 h=fixture({status:429});await assert.rejects(h.fn('food'),/QUOTA_EXCEEDED/);assert.ok(h.cleared);console.log('PASS rate limit produces explicit failure and cleans timer');
 h=fixture({status:401});await assert.rejects(h.fn('food'),/INVALID_KEY/);assert.ok(h.cleared);console.log('PASS unauthorized response does not create nutritional success');
 console.log('6 nutrition request behavior checks passed with network doubles.');
})().catch(e=>{console.error(e);process.exitCode=1;});
