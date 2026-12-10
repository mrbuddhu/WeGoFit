const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function source(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }
function load(file, names, dependencies = {}) {
  const text = source(file);
  const ast = parser.parse(text, {sourceType:'module', plugins:['jsx']});
  const chunks = [];
  for (let node of ast.program.body) {
    if (node.type === 'ExportNamedDeclaration') node = node.declaration;
    if (node && ['FunctionDeclaration', 'VariableDeclaration'].includes(node.type)) {
      chunks.push(text.slice(node.start, node.end));
    }
  }
  const context = vm.createContext({...dependencies});
  return vm.runInContext(chunks.join('\n') + '\n;({' + names.join(',') + '})', context);
}
let checks = 0;
function test(name, fn) { fn(); checks++; console.log('PASS ' + name); }
const subscription = load('src/utils/subscriptions.js', ['isActivePaidSubscription']);
test('trial, pending, expired and malformed records cannot be paid subscriptions', () => {
  const now = Date.parse('2026-10-08T00:00:00Z');
  for (const record of [null, {status:'active',plan:'trial'}, {status:'pending',plan:'monthly'},
    {status:'active',plan:'free'}, {status:'active',plan:'monthly',next_billing_date:'invalid'},
    {status:'active',plan:'annual',next_billing_date:'2026-10-07T00:00:00Z'}]) {
    assert.equal(subscription.isActivePaidSubscription(record, now), false);
  }
  for (const plan of ['monthly','annual']) {
    assert.equal(subscription.isActivePaidSubscription({status:'active',plan,next_billing_date:'2026-11-08T00:00:00Z'}, now), true);
  }
});
test('profile routes trial access separately from paid-plan display', () => {
  const text = source('src/screens/ProfileScreen.js');
  const ast = parser.parse(text,{sourceType:'module',plugins:['jsx']});
  let trialBranch=false, paidBranch=false;
  traverse(ast,{IfStatement(p) {
    const condition=text.slice(p.node.test.start,p.node.test.end);
    if (condition.includes('isActivePaidSubscription(subRecord)')) {
      paidBranch=true; assert.ok(!condition.includes('isPremium'));
    }
    if (condition === 'paywallCtx.subStatus === "trial"') trialBranch=true;
  }});
  assert.ok(paidBranch && trialBranch);
  assert.ok(text.includes('label: "FREE TRIAL"'));
  assert.ok(text.includes('.limit(1)'));
});
const calc = load('src/utils/calculations.js', ['haversine','calcMacroTargets','calcTargets','todayKey','fmtPace']);
const tracking = load('src/utils/tracking.js', ['trackingType','assessFix'], {haversine:calc.haversine});
const integrity = load('src/utils/workoutVerification.js', ['calculateIntegrityScore']);
const sleep = load('src/utils/sleep.js', ['calcSleepDuration','fmtSleepDur']);
const workout = load('src/utils/workoutProgress.js', ['isRealWorkout']);
const mealPlan = load('src/utils/mealPlan.js', ['validateMealPlan']);
const location = (lat, ts, speed=0, accuracy=5) => ({timestamp:ts,coords:{latitude:lat,longitude:32,accuracy,speed}});
const assessFix = tracking.assessFix;
tracking.assessFix = (previous, fix, maxKmh) => assessFix(previous, fix, maxKmh, fix.timestamp);
test('stationary GPS drift rejected', () => {
  const anchor = tracking.assessFix(null,location(0,1000)).point;
  for (let i=1;i<=50;i++) assert.equal(tracking.assessFix(anchor,location(i%3*0.00001,1000+i*1000)).accepted,false);
});
test('genuine walking fix accepted', () => {
  const anchor = tracking.assessFix(null,location(0,1000)).point;
  const result = tracking.assessFix(anchor,location(0.0001,11000,1.2));
  assert.equal(result.accepted,true); assert.ok(result.metres>10 && result.metres<12);
});
test('poor, stale and impossible GPS fixes rejected', () => {
  const anchor=tracking.assessFix(null,location(0,1000)).point;
  assert.equal(tracking.assessFix(anchor,location(1,1000)).accepted,false);
  assert.equal(tracking.assessFix(anchor,location(1,2000,50)).accepted,false);
  assert.equal(tracking.assessFix(anchor,location(0.0001,11000,1.2,100)).accepted,false);
});
test('exercise tracking identity is not category', () => {
  assert.equal(tracking.trackingType({name:'Fast Walking',category:'outdoor',trackingType:'walking'}),'walking');
  assert.equal(tracking.trackingType({name:'Cycling',trackingType:'cycling'}),'cycling');
  assert.equal(tracking.trackingType({name:'Bicycle Crunches'}),'timer');
});
test('stationary workouts never verified', () => {
  for (const type of ['walking','running','cycling','hiit']) assert.equal(integrity.calculateIntegrityScore({workoutType:type,distance_km:0,avgSpeed_kmh:0,duration_sec:600,stepCount:0}).isVerified,false);
});
test('valid walking requires duration and movement', () => {
  const valid={workoutType:'walking',distance_km:0.5,avgSpeed_kmh:4,duration_sec:450,stepCount:600};
  assert.equal(integrity.calculateIntegrityScore(valid).isVerified,true);
  assert.equal(integrity.calculateIntegrityScore({...valid,duration_sec:10}).isVerified,false);
  assert.equal(integrity.calculateIntegrityScore({...valid,avgSpeed_kmh:80}).isVerified,false);
});
test('macro budget preserved for high weight', () => {
  for (const calories of [1400,1600,2000,2800]) for(const weight of [50,100,250]) {
    const m=calc.calcMacroTargets(calories,weight,'lose','Belly Fat Reduction');
    assert.ok(Math.abs(m.protein*4+m.carbs*4+m.fat*9-calories)<=5);
  }
});
test('incomplete profile targets remain finite', () => {
  const targets=calc.calcTargets({});
  assert.ok(Number.isFinite(targets.calories));
});
test('equal sleep times are not 24 hours', () => {
  assert.equal(sleep.calcSleepDuration('22:00','22:00'),0);
  assert.equal(sleep.calcSleepDuration('22:00','06:00'),8);
  assert.equal(sleep.fmtSleepDur(7.999),'8h');
});
test('cloud workout calorie naming accepted', () => {
  assert.equal(workout.isRealWorkout({verified:true,calories_burned:100}),true);
  assert.equal(workout.isRealWorkout({verified:false,calories_burned:100}),false);
});
test('malformed meal plans rejected before rendering', () => {
  assert.throws(() => mealPlan.validateMealPlan({days:[]},2000));
  const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const plan={days:days.map(day=>({day,totalCalories:2000,totalProtein:100,totalCarbs:200,totalFat:80,
    meals:Object.fromEntries(['breakfast','lunch','dinner','snack'].map(name=>[name,{name,ingredients:['Beans'],calories:500,protein:25,carbs:50,fat:20}]))}))};
  assert.equal(mealPlan.validateMealPlan(plan,2000),plan);
  plan.days[0].meals.breakfast.ingredients={};
  assert.throws(() => mealPlan.validateMealPlan(plan,2000));
});
test('footer and correct project configured', () => {
  const profile=source('src/screens/ProfileScreen.js');
  assert.match(profile,/Crafted with ❤️ <Text[^>]*>@SanganakHQ<\/Text>/);
  assert.ok(profile.includes('https://www.sanganakhq.com'));
  const eas=JSON.parse(source('eas.json'));
  for(const config of Object.values(eas.build)) {
    assert.equal(config.env.EXPO_PUBLIC_SUPABASE_URL,'https://yswkyjfsxsbmshliphet.supabase.co');
    const claims=JSON.parse(Buffer.from(config.env.EXPO_PUBLIC_SUPABASE_ANON_KEY.split('.')[1],'base64url').toString());
    assert.equal(claims.role,'anon'); assert.equal(claims.ref,'yswkyjfsxsbmshliphet');
  }
});
test('password recovery has an app link and reset form', () => {
  const auth=source('src/contexts/AuthContext.js');
  const signIn=source('src/screens/SignInScreen.js');
  const root=source('src/navigation/GoFitRoot.js');
  assert.ok(auth.includes('exchangeCodeForSession'));
  assert.ok(auth.includes('setPasswordRecovery(true)'));
  assert.ok(signIn.includes('export function PasswordRecoveryScreen'));
  assert.ok(signIn.includes('completePasswordRecovery(password)'));
  assert.ok(root.includes('if (passwordRecovery) return <PasswordRecoveryScreen />'));
});
test('source guards for workout lifecycle (not device tests)', () => {
  const screen=source('src/screens/ExerciseScreen.js'), store=source('src/services/workoutStore.js');
  assert.ok(!screen.includes('paused in the background'));
  assert.ok(!/next === "background"[sS]{0,80}pause/.test(store));
  assert.ok(store.includes('foregroundService') && store.includes('TaskManager.defineTask'));
  assert.ok(screen.includes('await addExercise('));
});
test('all local imports resolve and source parses', () => {
  let files=0;
  function walk(dir) {
    for(const name of fs.readdirSync(dir)) {
      const file=path.join(dir,name);
      if(fs.statSync(file).isDirectory()) walk(file);
      else if(file.endsWith('.js')) {
        const ast=parser.parse(fs.readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx']}); files++;
        traverse(ast,{ImportDeclaration(p) {
          const spec=p.node.source.value;
          if(spec.startsWith('.')) assert.ok(['','.js','.json','/index.js'].some(ext=>fs.existsSync(path.resolve(path.dirname(file),spec)+ext)),file+': '+spec);
        }});
      }
    }
  }
  walk(path.join(root,'src')); assert.ok(files>=38);
});
console.log(`${checks} release checks passed. Native, backend and background tracking are not certified by these tests.`);
