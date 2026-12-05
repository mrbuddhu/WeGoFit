// Runs the real workout controller through every exercise and mode with faked
// phone sensors and a faked clock. It does not replace testing on a device.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
  .replace(/^import .*;\s*$/gm, '').replace(/^export \{[^}]*\};?$/gm, '').replace(/^export (async )?/gm, '$1');
const flush = async () => { for (let i = 0; i < 40; i++) await new Promise(setImmediate); };

function phone({ steps = 'granted', location = 'granted', background = true, store = {}, clock = { now: 1.8e12 } } = {}) {
  const device = { clock, store, stepListener: null, task: null, updates: false, watching: false, metres: 0 };
  const sandbox = {
    console: { log() {} }, setImmediate,
    Date: class extends Date { static now() { return clock.now; } },
    setInterval: fn => { device.tick = fn; return 1; }, clearInterval: () => { device.tick = null; },
    useState: () => [], useEffect: () => {},
    AppState: { currentState: 'active', addEventListener() {} }, Platform: { OS: 'android' },
    AsyncStorage: { getItem: async k => store[k] ?? null, setItem: async (k, v) => { store[k] = v; }, removeItem: async k => { delete store[k]; } },
    Crypto: { randomUUID: () => 'id-' + Math.random() },
    require: () => ({ Pedometer: {
      isAvailableAsync: async () => steps !== 'unavailable',
      getPermissionsAsync: async () => ({ status: steps, canAskAgain: false }),
      requestPermissionsAsync: async () => ({ status: steps }),
      watchStepCount: fn => { device.stepListener = fn; return { remove: () => { device.stepListener = null; } }; },
    } }),
    Location: {
      Accuracy: { BestForNavigation: 6 }, ActivityType: { Fitness: 3 },
      getForegroundPermissionsAsync: async () => ({ status: location, canAskAgain: false }),
      requestForegroundPermissionsAsync: async () => ({ status: location }),
      hasServicesEnabledAsync: async () => true,
      startLocationUpdatesAsync: async () => { if (!background) throw new Error('no background'); device.updates = true; },
      hasStartedLocationUpdatesAsync: async () => device.updates,
      stopLocationUpdatesAsync: async () => { device.updates = false; },
      watchPositionAsync: async (_o, fn) => { device.watching = true; device.watch = fn; return { remove: () => { device.watching = false; } }; },
    },
    TaskManager: { defineTask: (_n, fn) => { device.task = fn; } },
  };
  const source = [read('utils/calculations.js'), read('utils/tracking.js'), read('utils/workoutVerification.js'), read('lib/calories.js'),
    read('lib/workoutCore.js').replace(/^/, 'const core = (() => {\n') +
      '\nreturn { createSession, commitEnergy, pauseSession, resumeSession, finishSession, setSteps, addLocation, activeSeconds }; })();',
    read('services/workoutStore.js')].join('\n');
  device.api = vm.runInNewContext(source + ';({ workout, hydrateWorkout, core, calculateIntegrityScore, getWorkoutThreshold })', sandbox);
  return device;
}

// Advances time one second at a time, delivering steps and GPS as a phone would.
async function move(device, seconds, { kmh = 0, cadence = 0 } = {}) {
  let counted = 1;
  for (let t = 1; t <= seconds; t++) {
    device.clock.now += 1000;
    if (device.stepListener && cadence) device.stepListener({ steps: counted += cadence / 60 });
    if ((device.updates || device.watching) && t % 2 === 0) {
      device.metres += kmh / 3.6 * 2;
      const fix = { timestamp: device.clock.now, coords: { latitude: device.metres / 111195, longitude: 32, accuracy: 5, speed: kmh / 3.6 } };
      if (device.updates) await device.task({ data: { locations: [fix] } }); else device.watch(fix);
    }
    device.tick?.();
  }
  await flush();
}

const catalog = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/data/exercises.js'), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export \{[^}]*\};?$/gm, '').replace(/^export /gm, '') + ';EX_LIBRARY');
const MOVING = ['walking', 'running', 'cycling'];
const PACE = { walking: { kmh: 5, cadence: 110 }, running: { kmh: 10, cadence: 160 }, cycling: { kmh: 20, cadence: 0 } };

(async () => {
  let checks = 0;
  const test = async (name, fn) => { await fn(); checks++; console.log('PASS ' + name); };

  // Start, 6 min of movement, 5 min paused, resume, 1 min, finish.
  async function session(exercise, outdoor, options) {
    const device = phone(options);
    const { workout } = device.api;
    const motion = PACE[exercise.trackingType] || { kmh: 0, cadence: exercise.trackingType === 'indoor_cardio' ? 100 : 0 };
    const speed = outdoor ? motion : { ...motion, kmh: 0 };
    await workout.start({ userId: 'u', exercise, outdoor, weightKg: 70 }); await flush();
    await move(device, 360, speed);
    await workout.pause(); await flush();
    const atPause = { ...workout.getState().session };
    assert.equal(device.updates || device.watching || !!device.stepListener, false, 'sensors stop on pause');
    await move(device, 300, speed);
    assert.equal(workout.getState().session.kcalTotal, atPause.kcalTotal, 'no calories while paused');
    workout.resume(); await flush();
    await move(device, 60, speed);
    await workout.finish(); await flush();
    const done = workout.getState().session;
    assert.equal(done.status, 'done');
    assert.equal(device.api.core.activeSeconds(done, device.clock.now + 999999), 420, 'paused time excluded');
    assert.equal(device.updates || device.watching || !!device.stepListener, false, 'sensors stop on finish');
    await workout.clear(); await flush();
    assert.deepEqual(Object.keys(device.store), [], 'nothing left behind');
    return done;
  }

  await test(`all ${catalog.length} exercises start, pause, resume and finish in every mode`, async () => {
    for (const exercise of catalog) {
      for (const outdoor of MOVING.includes(exercise.trackingType) ? [false, true] : [false]) {
        const label = `${exercise.name} (${outdoor ? 'outdoor' : 'indoor'})`;
        const done = await session(exercise, outdoor).catch(error => { throw new Error(`${label}: ${error.message}`); });
        assert.ok(done.kcalActive > 0 && done.kcalActive < 150, `${label}: ${done.kcalActive} active kcal`);
        assert.equal(done.suspicious, false, label);
        if (outdoor) {
          const expected = PACE[exercise.trackingType].kmh * 1000 * 420 / 3600;
          assert.ok(done.distance > expected * 0.85 && done.distance <= expected * 1.01, `${label}: ${Math.round(done.distance)} m of ${Math.round(expected)}`);
        } else assert.equal(done.distance, 0, label);
      }
    }
  });

  await test('indoor exercise still records calories when steps are refused or missing', async () => {
    for (const steps of ['denied', 'unavailable']) {
      for (const name of ['Fast Walking', 'Burpees', 'Running']) {
        const done = await session(catalog.find(e => e.name === name), false, { steps });
        assert.ok(done.kcalActive > 10, `${name} ${steps}: ${done.kcalActive}`);
      }
    }
  });

  await test('outdoor without background permission records with the screen on', async () => {
    const done = await session(catalog.find(e => e.name === 'Running'), true, { background: false });
    assert.ok(done.distance > 900, String(done.distance));
  });

  await test('outdoor with location refused still times the workout and counts steps', async () => {
    const done = await session(catalog.find(e => e.name === 'Running'), true, { location: 'denied' });
    assert.equal(done.distance, 0);
    assert.ok(done.steps > 900 && done.kcalActive > 30, `${done.steps} steps, ${done.kcalActive} kcal`);
  });

  await test('a workout survives the app being closed, and an abandoned one is paused', async () => {
    for (const [minutes, status] of [[5, 'active'], [45, 'paused']]) {
      const first = phone();
      await first.api.workout.start({ userId: 'u', exercise: catalog.find(e => e.name === 'Squats'), outdoor: false, weightKg: 70 }); await flush();
      await move(first, 120);
      first.clock.now += minutes * 60000;
      const second = phone({ store: first.store, clock: first.clock });
      await second.api.hydrateWorkout(); await flush();
      const restored = second.api.workout.getState().session;
      assert.equal(restored.status, status);
      const seconds = second.api.core.activeSeconds(restored, second.clock.now);
      assert.ok(status === 'active' ? seconds === 120 + minutes * 60 : seconds >= 115 && seconds <= 120, `${status} ${seconds}`);
    }
  });

  console.log(checks + ' workout mode checks passed with simulated sensors.');
})().catch(error => { console.error(error); process.exit(1); });
