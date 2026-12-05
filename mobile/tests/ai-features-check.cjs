// Each AI feature end to end: the app's request code, the real ai-coach function
// and a faked OpenAI. No call leaves this computer.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const plain = source => source.replace(/^import .*;?\s*$/gm, '').replace(/^export \{[^}]*\};?$/gm, '').replace(/^export (?:default )?/gm, '');

let openai; // what the faked OpenAI answers next
const sent = [];
function loadFunction() {
  let handler;
  vm.runInNewContext(plain(stripTypeScriptTypes(read('supabase/functions/ai-coach/index.ts'))), {
    Response, console: { error() {}, log() {} },
    Deno: { env: { get: () => 'test-key' }, serve: h => { handler = h; } },
    requireUser: async req => (req.headers.get('Authorization') === 'Bearer member' ? { id: 'u' } : null),
    fetch: async (_url, init) => { const request = JSON.parse(init.body); sent.push(request); return openai(request); },
  });
  return handler;
}
const handler = loadFunction();
const toFunction = (url, init) => handler(new Request('https://fixture.invalid/ai-coach', init));
const answers = content => () => Response.json({ choices: [{ message: { content } }] });
const noCredit = () => Response.json({ error: { message: 'You have no credits remaining.', code: 'credits' } }, { status: 429 });

const shared = {
  AbortController, setTimeout, clearTimeout, console: { log() {} }, fetch: toFunction,
  SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'public',
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'member' } } }) } },
};
const coach = vm.runInNewContext(plain(read('mobile/src/services/aiCoach.js')) + ';getAICoachReply', { ...shared });
const normalize = plain(read('mobile/src/utils/foodNutrition.js'));
const foodSource = read('mobile/src/components/shared.js');
const start = foodSource.indexOf('async function fetchNutrition');
const food = vm.runInNewContext(normalize + foodSource.slice(start, foodSource.indexOf('const ERROR_MESSAGES', start)) + ';fetchNutrition', { ...shared });
const planSource = read('mobile/src/screens/MealPlannerScreen.js');
const planStart = planSource.indexOf('async function generateMealPlanFromAPI');
const mealPlan = vm.runInNewContext(plain(read('mobile/src/utils/mealPlan.js')) +
  planSource.slice(planStart, planSource.indexOf('export function MealPlannerScreen')) + ';generateMealPlanFromAPI', { ...shared });

// A realistic reply: meals a little off target and day totals added up wrongly.
const meal = (name, calories, protein, carbs, fat) => ({ name, calories, protein, carbs, fat, ingredients: ['Beans'], description: 'x' });
const week = () => ({ coachMessage: 'Go!', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => ({
  day, totalCalories: 1800, totalProtein: 1, totalCarbs: 1, totalFat: 1,
  meals: { breakfast: meal('Eggs', 430, 28, 45, 15), lunch: meal('Tilapia', 650, 45, 70, 20), dinner: meal('Greens', 420, 35, 30, 17), snack: meal('Fruit', 220, 5, 45, 3) },
})) });
const profile = { name: 'Amina', goal: 'lose', activity_level: 'moderate' };
const targets = { calories: 1800, protein: 120, carbs: 190, fat: 60 };

(async () => {
  let checks = 0;
  const test = async (name, fn) => { await fn(); checks++; console.log('PASS ' + name); };

  await test('coach chat returns the AI reply', async () => {
    openai = answers('Assistant: Eat more greens 🥗');
    assert.equal(await coach('what should I eat', profile), 'Eat more greens 🥗');
    assert.equal(sent.at(-1).messages[0].role, 'system');
  });

  await test('food estimate returns numbers, even if the reply is fenced', async () => {
    openai = answers('```json\n{"foodName":"Boiled egg","servingDescription":"1","calories":78,"protein":6,"carbs":1,"fat":5}\n```');
    const result = await food('1 boiled egg');
    assert.deepEqual([result.foodName, result.calories, result.protein], ['Boiled egg', 78, 6]);
  });

  await test('meal plan request fits the server limit and totals are recalculated', async () => {
    openai = answers(JSON.stringify(week()));
    const plan = await mealPlan(profile, targets);
    assert.equal(plan.days.length, 7);
    assert.equal(plan.days[0].totalCalories, 1720);
    assert.ok(sent.at(-1).max_tokens >= 8000);
  });

  await test('a meal plan far from the target is still refused', async () => {
    const bad = week();
    bad.days[2].meals.lunch = meal('Feast', 1600, 100, 160, 62);
    openai = answers(JSON.stringify(bad));
    await assert.rejects(mealPlan(profile, targets), /PARSE_ERROR/);
  });

  await test('with no OpenAI credit every feature fails politely and hides billing text', async () => {
    openai = noCredit;
    assert.match(await coach('hello', profile), /unavailable/);
    await assert.rejects(food('1 egg'), /API_ERROR/);
    await assert.rejects(mealPlan(profile, targets), /API_ERROR/);
    for (const mode of ['coach', 'nutrition', 'meal-plan']) {
      const res = await toFunction('', { method: 'POST', headers: { Authorization: 'Bearer member' },
        body: JSON.stringify({ mode, foodQuery: 'egg', messages: [{ role: 'user', content: 'hi' }] }) });
      assert.deepEqual([res.status, await res.json()], [502, { error: 'API_ERROR' }], mode);
    }
  });

  await test('signed-out requests never reach OpenAI', async () => {
    const before = sent.length;
    const res = await toFunction('', { method: 'POST', headers: { Authorization: 'Bearer public' }, body: '{}' });
    assert.equal(res.status, 401);
    assert.equal(sent.length, before);
  });

  console.log(checks + ' AI feature checks passed with a faked OpenAI.');
})().catch(error => { console.error(error); process.exit(1); });
