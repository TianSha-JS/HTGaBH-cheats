/**
 * HTG Cheat Tool - Direct memory modification via Chrome DevTools Protocol
 *
 * Usage:
 *   node htg_cheat.js read                  - Show current game state
 *   node htg_cheat.js energy [value]        - Set accretion energy (default: 999999)
 *   node htg_cheat.js curvature [value]     - Set curvature (default: 9999)
 *   node htg_cheat.js mass [value]          - Set black hole mass (default: 1e30)
 *   node htg_cheat.js max-all               - Max all values
 *   node htg_cheat.js upgrades              - Max all upgrades
 *   node htg_cheat.js runtime [seconds]     - Set longest run time (default: 99999)
 *   node htg_cheat.js set <path> <value>    - Set any value by dot path
 *   node htg_cheat.js watch                 - Watch game state in real-time
 */

const http = require('http');
const WebSocket = require('ws');

async function connect() {
  const targets = await new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch(e) { reject(e); } });
    }).on('error', reject);
  });
  const page = targets.find(t => t.type === 'page');
  if (!page) throw new Error('No game page found');
  const ws = await new Promise((resolve, reject) => {
    const w = new WebSocket(page.webSocketDebuggerUrl);
    w.on('open', () => resolve(w));
    w.on('error', reject);
  });
  let id = 1;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const myId = id++;
      const handler = msg => {
        const d = JSON.parse(msg);
        if (d.id === myId) { ws.off('message', handler); resolve(d.result); }
      };
      ws.on('message', handler);
      ws.send(JSON.stringify({ id: myId, method, params }));
      setTimeout(() => { ws.off('message', handler); reject(new Error('timeout')); }, 15000);
    });
  }
  async function eval_(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (!r) throw new Error('No result');
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result ? r.result.value : undefined;
  }
  return { ws, eval_, send };
}

// Find game state in React fiber tree and set up globals
async function setupGlobals(eval_) {
  return await eval_(`
    (function() {
      if (window.__htgDispatch && window.__htgGameState) {
        const s = window.__htgGameState;
        return {ready: true, mass: s.run.blackHoleMass, energy: s.run.accretionEnergy, curvature: s.permanent.curvature};
      }
      const root = document.getElementById('root');
      const key = Object.keys(root).find(k => k.startsWith('__reactContainer'));
      if (!key) return {ready: false, error: 'no react'};
      const fiber = root[key];
      const visited = new Set();
      const queue = [fiber];
      let count = 0;
      while (queue.length > 0 && count < 1000) {
        const node = queue.shift();
        count++;
        if (!node || visited.has(node)) continue;
        visited.add(node);
        let hook = node.memoizedState;
        while (hook) {
          try {
            const ms = hook.memoizedState;
            if (ms && typeof ms === 'object') {
              let gs = null;
              if (ms.run && ms.run.blackHoleMass !== undefined) gs = ms;
              if (!gs && Array.isArray(ms)) {
                for (const item of ms) {
                  if (item && typeof item === 'object' && item.run && item.run.blackHoleMass !== undefined) { gs = item; break; }
                }
              }
              if (gs) {
                window.__htgGameState = gs;
                window.__htgDispatch = hook.queue.dispatch;
                return {ready: true, mass: gs.run.blackHoleMass, energy: gs.run.accretionEnergy, curvature: gs.permanent.curvature};
              }
            }
          } catch(e) {}
          hook = hook.next;
        }
        if (node.child) queue.push(node.child);
        if (node.sibling) queue.push(node.sibling);
      }
      return {ready: false, error: 'state not found', searched: count};
    })()
  `);
}

// Dispatch a state modification
async function modifyState(eval_, modifications) {
  const modsJson = JSON.stringify(modifications);
  return await eval_(`
    (async function() {
      const dispatch = window.__htgDispatch;
      if (!dispatch) return {error: 'not initialized - run setup first'};
      const mods = ${modsJson};

      return new Promise(resolve => {
        dispatch(function(prev) {
          const next = JSON.parse(JSON.stringify(prev));
          for (const [path, value] of Object.entries(mods)) {
            const parts = path.split('.');
            let obj = next;
            for (let i = 0; i < parts.length - 1; i++) {
              if (!(parts[i] in obj)) obj[parts[i]] = {};
              obj = obj[parts[i]];
            }
            obj[parts[parts.length - 1]] = value;
          }
          // Re-find state after update
          setTimeout(() => {
            const root = document.getElementById('root');
            const key = Object.keys(root).find(k => k.startsWith('__reactContainer'));
            const fiber = root[key];
            const visited = new Set();
            const q = [fiber];
            let c = 0;
            while (q.length > 0 && c < 1000) {
              const node = q.shift();
              c++;
              if (!node || visited.has(node)) continue;
              visited.add(node);
              let hook = node.memoizedState;
              while (hook) {
                try {
                  const ms = hook.memoizedState;
                  if (ms && typeof ms === 'object') {
                    let gs = null;
                    if (ms.run && ms.run.blackHoleMass !== undefined) gs = ms;
                    if (!gs && Array.isArray(ms)) {
                      for (const item of ms) {
                        if (item && typeof item === 'object' && item.run && item.run.blackHoleMass !== undefined) { gs = item; break; }
                      }
                    }
                    if (gs) {
                      window.__htgGameState = gs;
                      window.__htgDispatch = hook.queue.dispatch;
                      resolve({
                        success: true,
                        newState: {
                          mass: gs.run.blackHoleMass,
                          energy: gs.run.accretionEnergy,
                          curvature: gs.permanent.curvature,
                        }
                      });
                      return;
                    }
                  }
                } catch(e) {}
                hook = hook.next;
              }
              if (node.child) q.push(node.child);
              if (node.sibling) q.push(node.sibling);
            }
            resolve({success: false, error: 'state not found after update'});
          }, 50);
          return next;
        });
      });
    })()
  `);
}

function fmt(n) {
  if (typeof n !== 'number') return String(n);
  if (Math.abs(n) > 1e15 || (Math.abs(n) < 1e-5 && n !== 0)) return n.toExponential(4);
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

async function main() {
  const [,, cmd, ...args] = process.argv;

  let conn;
  try {
    conn = await connect();
  } catch (e) {
    console.error('Cannot connect to game. Start with: --remote-debugging-port=9222');
    process.exit(1);
  }

  const { ws, eval_ } = conn;

  try {
    // Always setup globals first
    const init = await setupGlobals(eval_);
    if (!init.ready) {
      console.error('Failed to find game state:', init.error);
      process.exit(1);
    }

    switch (cmd) {
      case 'read':
        console.log('\n=== Game State ===');
        console.log(`  Black Hole Mass:  ${fmt(init.mass)} kg`);
        console.log(`  Accretion Energy: ${fmt(init.energy)}`);
        console.log(`  Curvature:        ${fmt(init.curvature)}`);
        // Get more details
        const details = await eval_(`
          (function() {
            const s = window.__htgGameState;
            return JSON.stringify({
              diskMatter: s.run.diskMatter,
              totalCollapses: s.lifetime?.totalCollapses,
              highestMass: s.lifetime?.highestMassEver,
              totalPlaySeconds: s.lifetime?.totalPlaySeconds,
              longestRunSeconds: s.lifetime?.longestRunSeconds,
              upgrades: s.permanent?.upgrades,
            });
          })()
        `);
        const d = JSON.parse(details);
        console.log(`  Disk Matter:      ${fmt(d.diskMatter)}`);
        console.log(`  Total Collapses:  ${d.totalCollapses}`);
        console.log(`  Highest Mass:     ${fmt(d.highestMass)} kg`);
        console.log(`  Play Time:        ${(d.totalPlaySeconds / 60).toFixed(1)} min`);
        console.log(`  Longest Run:      ${(d.longestRunSeconds / 60).toFixed(1)} min (${(d.longestRunSeconds / 3600).toFixed(1)} hours)`);
        console.log('\n  Upgrades:');
        for (const [k, v] of Object.entries(d.upgrades || {})) {
          if (v > 0) console.log(`    ${k}: ${v}`);
        }
        break;

      case 'energy': {
        const val = parseFloat(args[0]) || 999999;
        console.log(`Setting accretion energy to ${fmt(val)}...`);
        const r = await modifyState(eval_, { 'run.accretionEnergy': val });
        console.log(r.success ? `✓ Energy set to ${fmt(r.newState.energy)}` : `✗ ${r.error}`);
        break;
      }

      case 'curvature': {
        const val = parseFloat(args[0]) || 9999;
        console.log(`Setting curvature to ${val}...`);
        const r = await modifyState(eval_, { 'permanent.curvature': val });
        console.log(r.success ? `✓ Curvature set to ${r.newState.curvature}` : `✗ ${r.error}`);
        break;
      }

      case 'mass': {
        const val = parseFloat(args[0]) || 1e30;
        console.log(`Setting black hole mass to ${fmt(val)}...`);
        const r = await modifyState(eval_, {
          'run.blackHoleMass': val,
          'lifetime.highestMassEver': Math.max(val, init.mass),
        });
        console.log(r.success ? `✓ Mass set to ${fmt(r.newState.mass)} kg` : `✗ ${r.error}`);
        break;
      }

      case 'max-all': {
        console.log('Setting all values to maximum...');
        const maxRuntime = 999999;
        const r = await modifyState(eval_, {
          'run.accretionEnergy': 999999999,
          'run.blackHoleMass': 1e35,
          'run.diskMatter': 999999999,
          'permanent.curvature': 99999,
          'lifetime.highestMassEver': 1e35,
          'lifetime.totalMassEarned': 1e35,
          'lifetime.totalEnergyEarned': 999999999,
          'lifetime.longestRunSeconds': maxRuntime,
          'lifetime.longestCollapsedRunSeconds': maxRuntime,
          'run.elapsedSeconds': maxRuntime,
          'run.runStartedAt': Date.now() - maxRuntime * 1000,
        });
        if (r.success) {
          console.log('✓ All values maxed!');
          console.log(`  Mass: ${fmt(r.newState.mass)} kg`);
          console.log(`  Energy: ${fmt(r.newState.energy)}`);
          console.log(`  Curvature: ${r.newState.curvature}`);
        } else {
          console.log(`✗ ${r.error}`);
        }
        break;
      }

      case 'upgrades': {
        console.log('Maxing all upgrades...');
        const upgradeMods = {};
        const upgradeNames = [
          'mass-increase', 'injection-rate-increase', 'accretion-efficiency-increase',
          'disk-throughput-increase', 'compression-gain-increase', 'horizon-absorption-increase',
          'manual-pulse-strength', 'starting-energy-increase', 'starting-pressure-buffer',
          'grb-reserve-capacity', 'accretion-tolerance', 'overcharge-safety-margin',
          'collapse-yield-increase', 'bh-upgrade-cost-reduction', 'feed-source-cost-reduction',
          'forecast-calibration', 'gravitational-budgeting', 'offline-progress-gain',
          'emitter-maintenance',
        ];
        for (const name of upgradeNames) {
          upgradeMods[`permanent.upgrades.${name}`] = 100;
        }
        const r = await modifyState(eval_, upgradeMods);
        console.log(r.success ? '✓ All upgrades set to 100!' : `✗ ${r.error}`);
        break;
      }

      case 'runtime': {
        const val = parseFloat(args[0]) || 99999;
        console.log(`Setting longest run time to ${val} seconds (${(val/3600).toFixed(1)} hours)...`);
        const r = await modifyState(eval_, {
          'lifetime.longestRunSeconds': val,
          'lifetime.longestCollapsedRunSeconds': val,
          'run.elapsedSeconds': val,
          'run.runStartedAt': Date.now() - val * 1000,
        });
        console.log(r.success ? `✓ Longest run time set to ${val}s (${(val/3600).toFixed(1)}h)` : `✗ ${r.error}`);
        break;
      }

      case 'set': {
        const path = args[0];
        let val = args.slice(1).join(' ');
        if (!path) { console.error('Usage: set <dot.path> <value>'); break; }
        if (val === 'true') val = true;
        else if (val === 'false') val = false;
        else {
          const num = parseFloat(val);
          if (!isNaN(num) && val.trim() !== '') val = num;
        }
        console.log(`Setting ${path} = ${JSON.stringify(val)}...`);
        const r = await modifyState(eval_, { [path]: val });
        console.log(r.success ? `✓ Done` : `✗ ${r.error}`);
        break;
      }

      case 'watch': {
        console.log('Watching game state (Ctrl+C to stop)...\n');
        const timer = setInterval(async () => {
          try {
            const s = await eval_(`
              (function() {
                const s = window.__htgGameState;
                if (!s) return null;
                return JSON.stringify({
                  mass: s.run.blackHoleMass,
                  energy: s.run.accretionEnergy,
                  curvature: s.permanent.curvature,
                  disk: s.run.diskMatter,
                });
              })()
            `);
            if (s) {
              const d = JSON.parse(s);
              process.stdout.write(`\r  Mass: ${fmt(d.mass)} kg | Energy: ${fmt(d.energy)} | Curvature: ${d.curvature} | Disk: ${fmt(d.disk)}     `);
            }
          } catch(e) {
            clearInterval(timer);
          }
        }, 500);
        // Wait for Ctrl+C, then clean up
        process.on('SIGINT', () => {
          clearInterval(timer);
          ws.close();
          ws.terminate();
          process.exit(0);
        });
        // Keep process alive, prevent finally from closing ws immediately
        await new Promise(() => {});
      }

      default:
        console.log('Commands: read, energy [val], curvature [val], mass [val], runtime [sec], max-all, upgrades, set <path> <val>, watch');
    }
  } finally {
    ws.close();
    ws.terminate();
  }
}

main().then(() => process.exit(0)).catch(e => { console.error('Error:', e.message); process.exit(1); });
