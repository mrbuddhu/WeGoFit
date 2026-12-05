// Energy model and timestamp-based session rules (D1, D3), without a device.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
  .replace(/^import .*;\s*$/gm, '').replace(/^export \{[^}]*\};?$/gm, '').replace(/^export /gm, '');
const source = [read('utils/calculations.js'), read('utils/tracking.js'), read('lib/calories.js'), read('lib/workoutCore.js')].join('\n');
const api = vm.runInNewContext(source + `;({metForIntensity,energyFor,createSession,activeSeconds,pauseSession,resumeSession,finishSession,commitEnergy,setSteps,addLocation,averageKmh,paceText,clockText})`);

let checks = 0;
const test = (name, fn) => { fn(); checks++; console.log('PASS ' + name); };
const T0 = 1_800_000_000_000;
const walk = { name: 'Fast Walking', trackingType: 'walking', met: 4.5 };
const start = (exercise, outdoor) => api.createSession({ id: 's', userId: 'u', exercise, outdoor, maxKmh: 25 }, T0);
const run = (session, seconds, stepsPerMin, weight = 70) => {
  let s = api.setSteps(session, session.steps, T0);
  const base = s.steps;
  for (let t = 1; t <= seconds; t++) {
    const now = session.lastSeenAt + t * 1000;
    s = api.setSteps(s, base + Math.floor(stepsPerMin * t / 60), now);
    s = api.commitEnergy(s, weight, now);
  }
  return api.finishSession(s, weight, session.lastSeenAt + seconds * 1000);
};

test('kcal is MET x kg x hours; active removes the resting MET', () => {
  const e = api.energyFor(4, 70, 1800);
  assert.equal(e.total, 140); assert.equal(e.active, 105);
});
test('4 minutes idle gives at most 5 active kcal', () => {
  for (const exercise of [walk, { trackingType: 'running', met: 9.8 }, { trackingType: 'indoor_cardio', met: 9.8 }]) {
    const s = run(start(exercise, false), 240, 0);
    assert.ok(s.kcalActive <= 5, `active ${s.kcalActive}`);
    assert.ok(s.kcalTotal < 6, `total ${s.kcalTotal}`);
  }
});
test('10 minutes brisk walking at 70 kg is about 40-60 kcal', () => {
  const s = run(start(walk, false), 600, 115);
  assert.ok(s.kcalTotal >= 40 && s.kcalTotal <= 60, `total ${s.kcalTotal}`);
  assert.ok(s.kcalActive >= 35 && s.kcalActive <= 60, `active ${s.kcalActive}`);
});
test('outdoor walking uses GPS speed', () => {
  assert.equal(api.metForIntensity({ type: 'walking', speedKmh: 5.6 }), 4.8);
  assert.equal(api.metForIntensity({ type: 'walking', speedKmh: 0, cadence: 0 }), 1);
  assert.equal(api.metForIntensity({ type: 'running', speedKmh: 10 }), 9.8);
  assert.equal(api.metForIntensity({ type: 'cycling', speedKmh: 0 }), 1);
});
test('a delayed batch of steps cannot create an impossible intensity', () => {
  assert.equal(api.metForIntensity({ type: 'walking', cadence: 5000 }), 9.8);
});
test('paused time is excluded from duration and calories', () => {
  let s = start(walk, false);
  s = api.pauseSession(s, 70, T0 + 60000);
  assert.equal(api.activeSeconds(s, T0 + 3_600_000), 60);
  const paused = api.commitEnergy(s, 70, T0 + 3_600_000, true);
  assert.equal(paused.kcalTotal, s.kcalTotal);
  s = api.resumeSession(s, T0 + 360000);
  assert.equal(api.activeSeconds(s, T0 + 390000), 90);
  s = api.finishSession(s, 70, T0 + 390000);
  assert.equal(api.activeSeconds(s, T0 + 999999999), 90);
});
test('duration comes from timestamps, so a locked screen loses no time', () => {
  assert.equal(api.activeSeconds(start(walk, true), T0 + 300000), 300);
});
test('GPS fixes add distance, standing still does not', () => {
  const fix = (lat, ts) => ({ timestamp: ts, coords: { latitude: lat, longitude: 32, accuracy: 4, speed: 1.4 } });
  let s = start(walk, true);
  for (let i = 0; i <= 30; i++) s = api.addLocation(s, fix(i * 0.000126, T0 + i * 10000), T0 + i * 10000);
  assert.ok(s.distance > 400 && s.distance < 440, `distance ${s.distance}`);
  let still = start(walk, true);
  for (let i = 0; i <= 30; i++) still = api.addLocation(still, fix(0, T0 + i * 2000), T0 + i * 2000);
  assert.equal(still.distance, 0);
});
test('a batch delivered late in the background still counts', () => {
  const fix = (lat, ts) => ({ timestamp: ts, coords: { latitude: lat, longitude: 32, accuracy: 4, speed: 1.4 } });
  let s = start(walk, true);
  for (let i = 0; i <= 5; i++) s = api.addLocation(s, fix(i * 0.000126, T0 + i * 10000), T0 + 600000);
  assert.ok(s.distance > 60);
});
// Walks north at the given speed, a fix every 2 s; event(t) can disturb one.
const outdoor = (type, maxKmh, kmh, seconds, event = () => null) => {
  let s = api.createSession({ id: 's', userId: 'u', exercise: { trackingType: type, met: 4 }, outdoor: true, maxKmh }, T0);
  let metres = 0;
  for (let t = 2; t <= seconds; t += 2) {
    const e = event(t) || {};
    metres += (e.kmh ?? kmh) / 3.6 * 2;
    if (e.drop) continue;
    s = api.addLocation(s, { timestamp: T0 + t * 1000, coords: { latitude: (metres + (e.jump || 0)) / 111195, longitude: 32,
      accuracy: 5, speed: (e.speed ?? e.kmh ?? kmh) / 3.6 } }, T0 + t * 1000);
  }
  return { ...s, expected: metres };
};
test('one GPS jump or speed spike does not turn a walk or run into a vehicle', () => {
  for (const s of [outdoor('walking', 8, 5, 600, t => t === 100 ? { jump: 60 } : null),
                   outdoor('running', 25, 10, 600, t => t === 200 ? { speed: 60 } : null)]) {
    assert.equal(s.suspicious, false);
    assert.ok(s.distance > s.expected * 0.95, `distance ${s.distance} of ${s.expected}`);
  }
});
test('a brisk walker above the average limit is still tracked', () => {
  const s = outdoor('walking', 8, 8.5, 600);
  assert.equal(s.suspicious, false);
  assert.ok(s.distance > s.expected * 0.95);
});
test('distance carries on after lost signal', () => {
  const s = outdoor('cycling', 60, 22, 900, t => t > 300 && t <= 340 ? { drop: true } : null);
  assert.equal(s.suspicious, false);
  assert.ok(s.distance > s.expected * 0.93, `distance ${s.distance} of ${s.expected}`);
});
test('staying at driving speed is still flagged', () => {
  const s = outdoor('walking', 8, 45, 120);
  assert.equal(s.suspicious, true);
  assert.equal(s.distance, 0);
});
test('with no step sensor indoor exercise uses its standard value', () => {
  const exercise = { trackingType: 'indoor_cardio', met: 8 };
  const measured = api.finishSession({ ...start(exercise, false), noStepSensor: true }, 70, T0 + 600000);
  assert.ok(Math.abs(measured.kcalTotal - 8 * 70 / 6) < 1);
});
test('formatting', () => {
  assert.equal(api.paceText(6), '10:00'); assert.equal(api.paceText(0), '--:--');
  assert.equal(api.clockText(65), '01:05'); assert.equal(api.clockText(3665), '01:01:05');
});
console.log(`${checks} calorie and session checks passed; sensor behaviour needs a real phone.`);
