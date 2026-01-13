import { dirname, join, normalize } from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import open from 'open';
import { readChunks } from './read.js';
import log from './log.js';
import { render } from './markdownit.js';

// Parse command line arguments
function parseArgs(args: string[]): Record<string, string | boolean> {
  const result: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const eqIndex = arg.indexOf('=');
      if (eqIndex !== -1) {
        result[arg.substring(2, eqIndex)] = arg.substring(eqIndex + 1);
      } else if (args[i + 1] && !args[i + 1].startsWith('--')) {
        result[arg.substring(2)] = args[i + 1];
        i++;
      } else {
        result[arg.substring(2)] = true;
      }
    }
  }
  return result;
}

const __args = parseArgs(process.argv.slice(2));
const __dirname = dirname(fileURLToPath(import.meta.url));

const NODE_ENV = process.env.NODE_ENV;

const logger = log.setupLogger();
const version = process.version;

logger.info(`NODE_ENV: ${NODE_ENV}`, ...process.argv.slice(2));
logger.info(`bun/node: ${version}`);

// Type for Bun's ServerWebSocket (matches Bun.ServerWebSocket interface)
interface WebSocketData {
  id: string;
}

type BunWebSocket = {
  send(data: string | ArrayBuffer | ArrayBufferView): number;
  close(code?: number, reason?: string): void;
  readonly readyState: number;
  readonly data: WebSocketData;
};

// Global state for the active WebSocket connection
let activeSocket: BunWebSocket | null = null;
let lastMessage: { action: string; [key: string]: any } | null = null;

/**
 * Set the active WebSocket and send last known state.
 */
function setActiveSocket(socket: BunWebSocket) {
  logger.info('Setting active socket');
  activeSocket = socket;
  
  // Send last known state to new connection
  if (lastMessage) {
    const msgStr = JSON.stringify(lastMessage);
    logger.info(`Sending cached message to new connection, length: ${msgStr.length}, action: ${lastMessage.action}`);
    try {
      socket.send(msgStr);
      logger.info('Cached message sent successfully');
    } catch (e: any) {
      logger.error(`Failed to send cached message: ${e.message}`);
    }
  } else {
    logger.info('No cached message to send');
  }
}

/**
 * Send a message to the active WebSocket.
 */
function sendToClient(message: { action: string; [key: string]: any }) {
  // Cache the message for reconnections
  if (message.action === 'show' || message.action === 'base') {
    lastMessage = { ...lastMessage, ...message };
  }
  
  if (activeSocket && activeSocket.readyState === 1) { // 1 = OPEN
    logger.info(`Sending to client: ${message.action}`);
    activeSocket.send(JSON.stringify(message));
  } else {
    logger.info(`No active socket, caching message: ${message.action}`);
  }
}

/**
 * Start the stdin reader (only called once).
 */
async function startStdinReader() {
  logger.info('Starting stdin reader');
  const decoder = new TextDecoder();
  const generator = readChunks();

  try {
    for await (const chunk of generator) {
      const action = decoder.decode(chunk);
      logger.info(`Received action from stdin: ${action}`);

      switch (action) {
        case 'show': {
          const content = decoder.decode((await generator.next()).value!);
          logger.info(`Rendering content, length: ${content.length}`);
          const html = render(content);
          logger.info(`Rendered HTML length: ${html.length}`);
          sendToClient({
            action: 'show',
            html: html,
            lcount: (content.match(/(?:\r?\n)/g) || []).length + 1,
          });
          break;
        }
        case 'scroll': {
          sendToClient({
            action: 'scroll',
            line: decoder.decode((await generator.next()).value!),
          });
          break;
        }
        case 'base': {
          sendToClient({
            action: 'base',
            base: normalize(decoder.decode((await generator.next()).value!) + '/'),
          });
          break;
        }
        default:
          logger.info(`Unknown action: ${action}`);
          break;
      }
    }
  } catch (e: any) {
    logger.error(`Stdin reader error: ${e.message}`);
    if (e.name !== 'InvalidStateError' && e.message !== 'EOF') {
      throw e;
    }
  }
}

/**
 * Get MIME type for file extension
 */
function getMimeType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    'html': 'text/html',
    'css': 'text/css',
    'js': 'application/javascript',
    'json': 'application/json',
    'woff2': 'font/woff2',
    'woff': 'font/woff',
    'ttf': 'font/ttf',
    'svg': 'image/svg+xml',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
  };
  return mimeTypes[ext || ''] || 'application/octet-stream';
}

// Main entry point
(() => {
  const appOption = __args['app'];
  const app = typeof appOption === 'string' ? appOption : 'webview';

  // __dirname is public/ since that's where main.bundle.js lives
  const publicDir = __dirname;
  
  let timeout: ReturnType<typeof setTimeout>;
  let wsClientId = 0;

  // Start stdin reader once
  startStdinReader();

  // Use Bun's native server with WebSocket support
  const server = Bun.serve({
    port: 0, // Let OS pick a port
    
    fetch(req, server) {
      const url = new URL(req.url);
      logger.info(`HTTP request: ${req.method} ${url.pathname}`);
      
      // Handle WebSocket upgrade
      if (req.headers.get('upgrade') === 'websocket') {
        logger.info('Upgrading to WebSocket');
        const success = server.upgrade(req, {
          data: { id: `client-${++wsClientId}` },
        });
        if (success) {
          logger.info('WebSocket upgrade successful');
          return undefined;
        }
        logger.error('WebSocket upgrade failed');
        return new Response('WebSocket upgrade failed', { status: 500 });
      }
      
      // Serve static files
      const pathname = url.pathname.replace(/^\/+/, '') || 'index.html';
      const filePath = join(publicDir, pathname);
      
      if (existsSync(filePath)) {
        const file = Bun.file(filePath);
        return new Response(file, {
          headers: { 'Content-Type': getMimeType(pathname) },
        });
      }
      
      return new Response('Not Found', { status: 404 });
    },
    
    websocket: {
      open(ws: BunWebSocket) {
        logger.info(`WebSocket client connected: ${ws.data.id}`);
        clearTimeout(timeout);
        setActiveSocket(ws);
      },
      
      message(ws: BunWebSocket, message) {
        logger.info(`Received message from client ${ws.data.id}: ${message}`);
      },
      
      close(ws: BunWebSocket, code, reason) {
        logger.info(`WebSocket client disconnected: ${ws.data.id}, code: ${code}, reason: ${reason}`);
        if (activeSocket === ws) {
          activeSocket = null;
        }
        timeout = setTimeout(() => {
          process.exit(0);
        }, 2000);
      },
      
      error(ws: BunWebSocket, error) {
        logger.error(`WebSocket error for ${ws.data.id}:`, error.message);
      },
    },
  });

  const serverUrl = `localhost:${server.port}`;
  logger.info(`listening on ${serverUrl}`);

  if (app === 'webview') {
    // Spawn webview process using bun
    const webviewScript = join(__dirname, 'webview.bundle.js');

    const webview = spawn(
      'bun',
      [
        'run',
        webviewScript,
        `--url=http://${serverUrl}/index.html`,
        `--theme=${__args['theme'] || 'dark'}`,
        `--serverUrl=${serverUrl}`,
      ],
      {
        cwd: __dirname,
        stdio: 'inherit',
      },
    );

    webview.on('close', (code) => {
      logger.info(`webview closed, code: ${code}`);
      process.exit(0);
    });

    webview.on('error', (err) => {
      logger.error(`webview error: ${err.message}`);
      process.exit(1);
    });
  } else {
    // Browser mode - open in system browser
    const url = new URL(`http://${serverUrl}`);
    url.searchParams.set('theme', String(__args['theme'] || 'dark'));

    const openOptions = app !== 'browser' ? { app: { name: app as string } } : undefined;
    open(url.href, openOptions).catch((e: Error) => {
      process.stderr.write(`${app}: ${e.message}\n`);
      process.exit(1);
    });
  }
})();

// Signal handlers for clean shutdown
const win_signals = ['SIGINT', 'SIGBREAK'] as const;
const unix_signals = ['SIGINT', 'SIGUSR2', 'SIGTERM', 'SIGPIPE', 'SIGHUP'] as const;
const signals = process.platform === 'win32' ? win_signals : unix_signals;

for (const signal of signals) {
  process.on(signal, () => {
    logger.info('SIGNAL:', signal);
    process.exit(0);
  });
}
