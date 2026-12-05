const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('src/services/coachAwards.js','utf8').replace(/^import .*;$/mg,'').replace(/export /g,'').replace(/const awardCoachBadge = createCoachAwardClient\(supabase\);/,'');
const factory=vm.runInNewContext(src+';createCoachAwardClient');const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
function setup(role='coach',override){let calls=[];const award=factory({auth:{getUser:async()=>({data:{user:{id:'coach'}}})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{role}})})})}),rpc:async(name,args)=>{calls.push({name,args});return override?override(args):{data:{client_id:args.p_client_id,badge_id:args.p_badge_id,status:'awarded'}};}});return {award,calls};}
(async()=>{let h=setup();await h.award(B);assert.equal(h.calls[0].args.p_client_id,B);assert.equal(h.calls[0].args.p_points,undefined);console.log('PASS selected client is the server award target; client cannot submit points');
h=setup('client');await assert.rejects(h.award(A),/coach account/);assert.equal(h.calls.length,0);console.log('PASS ordinary client cannot invoke coach award through this handler');
h=setup();await assert.rejects(h.award('mock_client'),/valid client/);assert.equal(h.calls.length,0);console.log('PASS non-account mock identifiers are rejected');
h=setup('coach',()=>({data:{client_id:A,badge_id:'tinabarks_choice',status:'awarded'}}));await assert.rejects(h.award(B),/unverified/);console.log('PASS wrong-target acknowledgement is never reported successful');
h=setup('coach',()=>({error:{message:'endpoint unavailable'}}));await assert.rejects(h.award(B),/did not confirm/);console.log('PASS missing or rejecting backend does not become false success');
h=setup();await Promise.all([h.award(A),h.award(A)]);assert.equal(h.calls.length,1);console.log('PASS concurrent repeated taps share one in-flight award');
console.log('6 coach award contract checks passed; deployed RPC authorization/idempotency remain unverified.');})().catch(e=>{console.error(e);process.exitCode=1;});
