const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),parser=require('@babel/parser'),traverse=require('@babel/traverse').default;
function functions(file,names,extra={}){const s=fs.readFileSync(file,'utf8'),ast=parser.parse(s,{sourceType:'module',plugins:['jsx']});let chunks=[];traverse(ast,{FunctionDeclaration(p){if(names.includes(p.node.id?.name))chunks.push(s.slice(p.node.start,p.node.end));}});return vm.runInNewContext(chunks.join('\n')+';({'+names.join(',')+'})',extra);}
let count=0;async function test(n,fn){await fn();count++;console.log('PASS '+n);}
(async()=>{
 const calc=functions('src/utils/calculations.js',['resolveWaterGoal']);
 await test('custom goal accepts quarter-litre increments and rejects malformed or unbounded values',()=>{for(const v of [.25,2.75,6])assert.equal(calc.resolveWaterGoal({water_goal_litres:v},3),v);for(const v of [0,-1,6.25,2.1,'oops',Infinity])assert.equal(calc.resolveWaterGoal({water_goal_litres:v},3),3);});
 const store=new Map([['gofit_pending_onboarding','foreign-signup']]);let error='',busy=false,buttons;
 const signup=functions('src/screens/PreAuthScreens.js',['handleCreate'],{suBusy:false,suName:'Tester',suEmail:'TEST@example.com',suPassword:'abcdefgh',suConfirm:'abcdefgh',agreed:true,pendingAbout:{age:30},pendingGoal:'lose',pendingChallenge:null,Keyboard:{dismiss(){}},setSuError:v=>error=v,setSuBusy:v=>busy=v,AsyncStorage:{setItem:async(k,v)=>store.set(k,v),removeItem:async k=>store.delete(k)},signUp:async()=>({ok:false,error:'Email already registered'}),Alert:{alert:(t,m,b)=>buttons=b},onLogin:()=>{screen='login'},onNext(){throw Error('must not succeed')}});
 await test('failed signup clears pending profile and offers working login exit',async()=>{await signup.handleCreate();assert.equal(store.size,0);assert.equal(error,'Email already registered');assert.equal(busy,false);buttons[1].onPress();assert.equal(screen,'login')});
 let records=[],awards=0;const app=functions('src/contexts/AppContext.js',['addExercise'],{Crypto:{randomUUID:()=> 'stable'},mutateLog:async f=>{records=f({exercise:records}).exercise},awardPoints:async()=>awards++,POINTS:{complete_workout:10},clientId:'user',recordSyncResult:async()=>{}});
 await test('retrying saved workout UUID produces one diary row and one reward attempt',async()=>{await app.addExercise({id:'same'},true);await app.addExercise({id:'same'},true);assert.equal(records.length,1);assert.equal(awards,1)});

 let draft='2.75',savedGoal=null,goalOpen=true,saveError='',goalBusy=false;const goalRef={current:false};
 const water=functions('src/components/shared.js',['saveWaterGoal'],{goalSaveRef:goalRef,goalDraft:draft,profile:{id:'A',water_goal_litres:2},saveProfile:async p=>{savedGoal=p},setEditingGoal:v=>goalOpen=v,setSavingGoal:v=>goalBusy=v,Alert:{alert:(t,m)=>saveError=m}});
 await test('water editor commits profile goal before closing',async()=>{await water.saveWaterGoal();assert.equal(savedGoal.water_goal_litres,2.75);assert.equal(goalOpen,false);assert.equal(goalBusy,false)});
 const failedWater=functions('src/components/shared.js',['saveWaterGoal'],{goalSaveRef:goalRef,goalDraft:'3',profile:{water_goal_litres:2},saveProfile:async()=>{throw Error('storage unavailable')},setEditingGoal:v=>goalOpen=v,setSavingGoal:v=>goalBusy=v,Alert:{alert:(t,m)=>saveError=m}});
 await test('failed water persistence keeps editor open and reports failure',async()=>{goalOpen=true;await failedWater.saveWaterGoal();assert.equal(goalOpen,true);assert.match(saveError,/previous goal/);assert.equal(goalRef.current,false)});
 console.log(count+' behavioural checks passed with native/API doubles; physical Android verification still required.');
})().catch(e=>{console.error(e);process.exitCode=1});
