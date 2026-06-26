/**
 * HTG Inject - Connect to running game via Chrome DevTools Protocol
 * and inject JavaScript to read/modify game data
 *
 * Usage: node htg_inject.js [command] [args...]
 *
 * Commands:
 *   status    - Read current game state (mass, upgrades, etc.)
 *   mass <n>  - Set black hole mass to value n
 *   freeze    - Freeze mass at current value (disable decay)
 *   unfreeze  - Unfreeze mass
 *   exec <js> - Execute arbitrary JS in renderer context
 */

const http = require('http');
const WebSocket = require('ws');

const CDP_HOST = '127.0.0.1';
const CDP_PORT = 9222;

// Fetch available debugger targets
async function getTargets() {
  return new Promise((resolve, reject) => {
    http.get(`http://${CDP_HOST}:${CDP_PORT}/json`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

// Connect to a target via WebSocket
function connectWS(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

// Send CDP command and wait for result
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

// Execute JS in the renderer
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

// Main injection script to read game state
const READ_STATE_JS = `
(function() {
  try {
    // Try to find game state via various methods
    const results = {};

    // Method 1: Check window/globalThis for game-related objects
    const keys = Object.keys(window).filter(k =>
      !['chrome','webkitURL','webkitRTCPeerConnection'].includes(k) &&
      typeof window[k] === 'object' && window[k] !== null
    );

    // Look for common game framework patterns
    // React/Redux stores, game state managers, etc.
    for (const key of keys) {
      try {
        const obj = window[key];
        if (obj && obj.getState && typeof obj.getState === 'function') {
          results['redux_store_' + key] = JSON.stringify(obj.getState()).substring(0, 2000);
        }
        if (obj && obj._state) {
          results['state_' + key] = JSON.stringify(obj._state).substring(0, 2000);
        }
      } catch(e) {}
    }

    // Method 2: Check for save API from preload
    if (window.electronAPI && window.electronAPI.save) {
      results.hasSaveApi = true;
    }

    // Method 3: Search for mass-related variables on all window properties
    for (const key of keys) {
      try {
        const val = window[key];
        if (typeof val === 'number' && val > 1e20) {
          results['num_' + key] = val;
        }
        if (typeof val === 'object' && val !== null) {
          const str = JSON.stringify(val);
          if (str && (str.includes('mass') || str.includes('Mass') || str.includes('blackHole'))) {
            results['obj_' + key] = str.substring(0, 3000);
          }
        }
      } catch(e) {}
    }

    // Method 4: Check __NEXT_DATA__, __GAME_STATE__, etc.
    for (const special of ['__GAME_STATE__', '__NEXT_DATA__', '__INITIAL_STATE__', 'gameState', 'game', 'state', 'app', 'store']) {
      if (window[special]) {
        results[special] = JSON.stringify(window[special]).substring(0, 3000);
      }
    }

    return JSON.stringify(results, null, 2);
  } catch(e) {
    return 'Error: ' + e.message;
  }
})()
`;

// Script to dump all window property names
const DUMP_KEYS_JS = `
(function() {
  const own = Object.getOwnPropertyNames(window).filter(k => {
    try {
      return typeof window[k] !== 'function' && k.length < 50;
    } catch(e) { return false; }
  });
  return JSON.stringify(own);
})()
`;

// Script to inject mass value (needs to be adapted based on game internals)
const SET_MASS_JS = (targetMass) => `
(function() {
  // This will be customized after we understand the game's data structure
  // For now, try common patterns

  let modified = false;

  // Try to find and modify mass in window properties
  const props = Object.getOwnPropertyNames(window);
  for (const key of props) {
    try {
      const obj = window[key];
      if (typeof obj === 'object' && obj !== null) {
        // Check for direct mass property
        if ('blackHoleMass' in obj) {
          obj.blackHoleMass = ${targetMass};
          modified = true;
        }
        if ('mass' in obj && typeof obj.mass === 'number' && obj.mass > 1e20) {
          obj.mass = ${targetMass};
          modified = true;
        }
        // Check nested
        for (const subkey of Object.keys(obj)) {
          try {
            const sub = obj[subkey];
            if (typeof sub === 'object' && sub !== null && 'blackHoleMass' in sub) {
              sub.blackHoleMass = ${targetMass};
              modified = true;
            }
          } catch(e) {}
        }
      }
    } catch(e) {}
  }

  return modified ? 'Mass modified to ${targetMass}' : 'Could not find mass property - need deeper analysis';
})()
`;

async function main() {
  const [,, cmd, ...args] = process.argv;

  console.log(`Connecting to game at ${CDP_HOST}:${CDP_PORT}...`);

  let targets;
  try {
    targets = await getTargets();
  } catch (e) {
    console.error('Cannot connect to game. Make sure the game was started with --remote-debugging-port=9222');
    console.error('Run: htg_debug_launcher.bat');
    process.exit(1);
  }

  // Find the renderer target (page type)
  const page = targets.find(t => t.type === 'page') || targets[0];
  if (!page) {
    console.error('No debugger targets found');
    process.exit(1);
  }

  console.log(`Connected to: ${page.title || page.url}`);
  const ws = await connectWS(page.webSocketDebuggerUrl);

  try {
    switch (cmd) {
      case 'keys': {
        console.log('Dumping window property names...');
        const keys = await evaluate(ws, DUMP_KEYS_JS);
        console.log(keys);
        break;
      }

      case 'status': {
        console.log('Reading game state...');
        const state = await evaluate(ws, READ_STATE_JS);
        console.log(state);
        break;
      }

      case 'mass': {
        const targetMass = parseFloat(args[0]);
        if (isNaN(targetMass)) {
          console.error('Usage: node htg_inject.js mass <number>');
          process.exit(1);
        }
        console.log(`Setting mass to ${targetMass}...`);
        const result = await evaluate(ws, SET_MASS_JS(targetMass));
        console.log(result);
        break;
      }

      case 'exec': {
        const code = args.join(' ');
        if (!code) {
          console.error('Usage: node htg_inject.js exec <javascript code>');
          process.exit(1);
        }
        console.log('Executing...');
        const result = await evaluate(ws, code);
        console.log(result);
        break;
      }

      default:
        console.log('Commands: keys, status, mass <n>, exec <js>');
        console.log('Starting with "keys" to discover game structure...');
        const keys = await evaluate(ws, DUMP_KEYS_JS);
        console.log('Window properties:', keys);
    }
  } finally {
    ws.close();
  }
}

main().then(() => process.exit(0)).catch(e => {
  console.error('Fatal:', e.message);
  process.exit(1);
});
