import { dirname, join, normalize } from 'path';
import { fileURLToPath } from 'url';
import { createServer, type IncomingMessage, type ServerResponse } from 'http';
import { WebSocketServer, type WebSocket } from 'ws';
import { spawn } from 'child_process';
import { createReadStream, existsSync } from 'fs';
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

/**
 * Handle IPC communication with Neovim via WebSocket.
 */
async function init(socket: WebSocket) {
  if (NODE_ENV === 'development') {
    const devModule = await import('./ipc_dev.js');
    return devModule.default(socket);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const generator = readChunks();

  try {
    for await (const chunk of generator) {
      const action = decoder.decode(chunk);

      switch (action) {
        case 'show': {
          const content = decoder.decode((await generator.next()).value!);
          socket.send(
            encoder.encode(
              JSON.stringify({
                action: 'show',
                html: render(content),
                lcount: (content.match(/(?:\r?\n)/g) || []).length + 1,
              }),
            ),
          );
          break;
        }
        case 'scroll': {
          socket.send(
            encoder.encode(
              JSON.stringify({
                action,
                line: decoder.decode((await generator.next()).value!),
              }),
            ),
          );
          break;
        }
        case 'base': {
          socket.send(
            encoder.encode(
              JSON.stringify({
                action,
                base: normalize(decoder.decode((await generator.next()).value!) + '/'),
              }),
            ),
          );
          break;
        }
        default:
          break;
      }
    }
  } catch (e: any) {
    if (e.name !== 'InvalidStateError' && e.message !== 'EOF') {
      throw e;
    }
  }
}

/**
 * Serve static files from public directory.
 * Note: After bundling, main.bundle.js runs from the public/ directory,
 * so __dirname IS the public directory.
 */
function serveFile(url: string, res: ServerResponse): void {
  const pathname = new URL(url, 'http://localhost').pathname;
  const path = pathname.replace(/^\/+/, '') || 'index.html';
  // __dirname is public/ since that's where main.bundle.js lives
  const publicDir = __dirname;
  const filePath = join(publicDir, path);

  if (existsSync(filePath)) {
    const stream = createReadStream(filePath);
    
    // Set content type based on extension
    const ext = path.split('.').pop();
    const contentTypes: Record<string, string> = {
      'html': 'text/html',
      'css': 'text/css',
      'js': 'application/javascript',
      'json': 'application/json',
      'woff2': 'font/woff2',
    };
    
    res.setHeader('Content-Type', contentTypes[ext || ''] || 'application/octet-stream');
    res.writeHead(200);
    stream.pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not Found');
  }
}

// Main entry point
(() => {
  const appOption = __args['app'];
  const app = typeof appOption === 'string' ? appOption : 'webview';

  // Create HTTP server and WebSocket server
  const server = createServer();
  const wss = new WebSocketServer({ server });

  if (app === 'webview') {
    // Webview mode - spawn native webview
    server.on('request', (req: IncomingMessage, res: ServerResponse) => {
      serveFile(req.url || '/', res);
    });

    server.listen(0, () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        const serverUrl = `localhost:${address.port}`;
        logger.info(`listening on ${serverUrl}`);

        // Spawn webview process using bun
        // __dirname is public/ since that's where main.bundle.js lives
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
      }
    });

    wss.on('connection', (socket) => {
      init(socket);
    });

    return;
  }

  // Browser mode - open in system browser
  server.on('request', (req: IncomingMessage, res: ServerResponse) => {
    serveFile(req.url || '/', res);
  });

  let timeout: NodeJS.Timeout;

  server.listen(0, () => {
    const address = server.address();
    if (address && typeof address === 'object') {
      const serverUrl = `localhost:${address.port}`;
      logger.info(`listening on ${serverUrl}`);

      const url = new URL(`http://${serverUrl}`);
      url.searchParams.set('theme', String(__args['theme'] || 'dark'));

      // Open in browser
      const openOptions = app !== 'browser' ? { app: { name: app as string } } : undefined;
      open(url.href, openOptions).catch((e: Error) => {
        process.stderr.write(`${app}: ${e.message}\n`);
        process.exit(1);
      });
    }
  });

  wss.on('connection', (socket) => {
    clearTimeout(timeout);
    init(socket);

    socket.on('close', () => {
      timeout = setTimeout(() => {
        process.exit(0);
      }, 2000);
    });
  });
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
