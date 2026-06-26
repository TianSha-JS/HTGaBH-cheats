/**
 * HTG Save Editor - Read and modify game state via CDP
 *
 * Usage:
 *   node htg_save_editor.js read          - Show current game state
 *   node htg_save_editor.js mass <value>  - Set black hole mass
 *   node htg_save_editor.js energy <val>  - Set accretion energy
 *   node htg_save_editor.js curvature <v> - Set curvature points
 *   node htg_save_editor.js max-upgrades  - Max all upgrade levels
 *   node htg_save_editor.js set <path> <value> - Set any value (e.g. run.blackHoleMass 1e30)
 *   node htg_save_editor.js exec <js>     - Execute arbitrary JS
 */

const http = require('http');
const WebSocket = require('ws');

async function getTargets() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch(e) { reject(e); } });
    }).on('error', reject);
  });
}

function connectWS(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

function cdpSend(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e9);
    const handler = (msg) => {
      const data = JSON.parse(msg);
      if (data.id === id) {
        ws.off('message', handler);
        if (data.error) reject(new Error(JSON.stringify(data.error)));
        else resolve(data.result);
      }
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { ws.off('message', handler); reject(new Error('CDP timeout')); }, 30000);
  });
}

async function evaluate(ws, expression) {
  const result = await cdpSend(ws, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || JSON.stringify(result.exceptionDetails));
  }
  return result.result.value;
}

async function loadGameState(ws) {
  return await evaluate(ws, `
    (async () => {
      const data = await window.electronAPI.save.load();
      return JSON.stringify(data);
    })()
  `);
}

async function saveGameState(ws, stateObj) {
  const stateJson = JSON.stringify(stateObj).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return await evaluate(ws, `
    (async () => {
      const state = JSON.parse('${stateJson}');
      await window.electronAPI.save.save(state);
      return 'saved';
    })()
  `);
}

// Deep set a value by dot-path
function deepSet(obj, path, value) {
  const parts = path.split('.');
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!(parts[i] in current)) current[parts[i]] = {};
    current = current[parts[i]];
  }
  current[parts[parts.length - 1]] = value;
}

function formatNumber(n) {
  if (typeof n !== 'number') return String(n);
  if (Math.abs(n) > 1e15 || (Math.abs(n) < 1e-5 && n !== 0)) return n.toExponential(4);
  return n.toFixed(2);
}

function printState(state) {
  console.log('\n=== Current Run ===');
  console.log(`  Black Hole Mass:     ${formatNumber(state.run.blackHoleMass)} kg`);
  console.log(`  Accretion Energy:    ${formatNumber(state.run.accretionEnergy)}`);
  console.log(`  Disk Matter:         ${formatNumber(state.run.diskMatter)}`);
  console.log(`  Background Mass Tier:${state.run.backgroundMassTier}`);

  console.log('\n=== Permanent ===');
  console.log(`  Curvature:           ${state.permanent.curvature}`);
  console.log(`  Total Collapses:     ${state.lifetime.totalCollapses}`);
  console.log('  Upgrades:');
  for (const [k, v] of Object.entries(state.permanent.upgrades)) {
    if (v > 0) console.log(`    ${k}: ${v}`);
  }
  console.log('  Research:');
  for (const [k, v] of Object.entries(state.permanent.research)) {
    if (v) console.log(`    ${k}: ✓`);
  }

  console.log('\n=== Lifetime Stats ===');
  console.log(`  Highest Mass Ever:   ${formatNumber(state.lifetime.highestMassEver)} kg`);
  console.log(`  Total Mass Earned:   ${formatNumber(state.lifetime.totalMassEarned)} kg`);
  console.log(`  Total Energy Earned: ${formatNumber(state.lifetime.totalEnergyEarned)}`);
  console.log(`  Total Play Time:     ${(state.lifetime.totalPlaySeconds / 60).toFixed(1)} min`);
  console.log(`  Curvature Earned:    ${state.lifetime.totalCurvatureEarned}`);
}

async function main() {
  const [,, cmd, ...args] = process.argv;

  const targets = await getTargets().catch(() => null);
  if (!targets) {
    console.error('Cannot connect. Start game with: --remote-debugging-port=9222');
    process.exit(1);
  }

  const page = targets.find(t => t.type === 'page');
  const ws = await connectWS(page.webSocketDebuggerUrl);

  try {
    // Load current state
    const stateStr = await loadGameState(ws);
    const state = JSON.parse(stateStr);

    switch (cmd) {
      case 'read':
      case undefined:
        printState(state);
        break;

      case 'mass': {
        const val = parseFloat(args[0]);
        if (isNaN(val)) { console.error('Usage: mass <number>'); break; }
        state.run.blackHoleMass = val;
        state.lifetime.highestMassEver = Math.max(state.lifetime.highestMassEver, val);
        await saveGameState(ws, state);
        console.log(`Black hole mass set to ${formatNumber(val)} kg`);
        break;
      }

      case 'energy': {
        const val = parseFloat(args[0]);
        if (isNaN(val)) { console.error('Usage: energy <number>'); break; }
        state.run.accretionEnergy = val;
        await saveGameState(ws, state);
        console.log(`Accretion energy set to ${formatNumber(val)}`);
        break;
      }

      case 'curvature': {
        const val = parseInt(args[0]);
        if (isNaN(val)) { console.error('Usage: curvature <integer>'); break; }
        state.permanent.curvature = val;
        state.lifetime.totalCurvatureEarned = Math.max(state.lifetime.totalCurvatureEarned, val);
        await saveGameState(ws, state);
        console.log(`Curvature set to ${val}`);
        break;
      }

      case 'max-upgrades': {
        const maxLevels = {
          'mass-increase': 100,
          'injection-rate-increase': 100,
          'accretion-efficiency-increase': 100,
          'disk-throughput-increase': 100,
          'compression-gain-increase': 100,
          'horizon-absorption-increase': 100,
          'manual-pulse-strength': 100,
          'starting-energy-increase': 100,
          'starting-pressure-buffer': 100,
          'grb-reserve-capacity': 100,
          'accretion-tolerance': 100,
          'overcharge-safety-margin': 100,
          'collapse-yield-increase': 100,
          'bh-upgrade-cost-reduction': 100,
          'feed-source-cost-reduction': 100,
          'forecast-calibration': 100,
          'gravitational-budgeting': 100,
          'offline-progress-gain': 100,
          'emitter-maintenance': 100,
        };
        for (const [k, v] of Object.entries(maxLevels)) {
          state.permanent.upgrades[k] = v;
        }
        // Max all research
        for (const k of Object.keys(state.permanent.research)) {
          state.permanent.research[k] = true;
        }
        await saveGameState(ws, state);
        console.log('All upgrades maxed and research unlocked!');
        break;
      }

      case 'set': {
        const path = args[0];
        let val = args.slice(1).join(' ');
        if (!path) { console.error('Usage: set <dot.path> <value>'); break; }
        // Try to parse as number
        const num = parseFloat(val);
        if (!isNaN(num) && val.trim() === String(num)) val = num;
        else if (val === 'true') val = true;
        else if (val === 'false') val = false;
        deepSet(state, path, val);
        await saveGameState(ws, state);
        console.log(`Set ${path} = ${JSON.stringify(val)}`);
        break;
      }

      case 'exec': {
        const code = args.join(' ');
        if (!code) { console.error('Usage: exec <javascript>'); break; }
        const result = await evaluate(ws, code);
        console.log(result);
        break;
      }

      case 'unlock-all': {
        // Unlock all scale discoveries
        const allScales = [
          "planck-length", "proton", "hydrogen-atom", "atom", "molecule",
          "virus", "bacterium", "red-blood-cell", "dust-mote", "pollen",
          "hair-width", "grain-of-sand", "sesame-seed", "grain-of-rice",
          "pea", "coffee-bean", "marble", "dime", "golf-ball", "tennis-ball",
          "basketball", "beach-ball", "yoga-ball", "person", "car", "house",
          "skyscraper", "mountain", "continent", "earth", "jupiter", "sun",
          "solar-system", "nebula", "galaxy", "galaxy-cluster", "observable-universe"
        ];
        state.discoveredScaleIds = allScales;
        await saveGameState(ws, state);
        console.log('All scale discoveries unlocked!');
        break;
      }

      default:
        console.log('Commands: read, mass, energy, curvature, max-upgrades, set, exec, unlock-all');
    }
  } finally {
    ws.close();
  }
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
