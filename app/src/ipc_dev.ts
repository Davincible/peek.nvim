import { normalize } from 'path';
import { readFileSync } from 'fs';
import { createInterface } from 'readline';
import { render } from './markdownit.js';
import type { WebSocket } from 'ws';

/**
 * Development mode IPC handler.
 * Reads commands from stdin in a simpler format: action:arg
 */
export default async function (socket: WebSocket) {
  const encoder = new TextEncoder();

  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });

  for await (const line of rl) {
    const [action, ...args] = line.split(':');

    switch (action) {
      case 'show':
        try {
          const content = readFileSync(args[0], 'utf-8');
          socket.send(
            encoder.encode(
              JSON.stringify({
                action,
                html: render(content),
                lcount: (content.match(/(?:\r?\n)/g) || []).length + 1,
              }),
            ),
          );
        } catch (e) {
          console.error(e);
        }
        break;

      case 'scroll':
        socket.send(
          encoder.encode(
            JSON.stringify({
              action,
              line: args[0],
            }),
          ),
        );
        break;

      case 'base':
        socket.send(
          encoder.encode(
            JSON.stringify({
              action,
              base: normalize(args[0] + '/'),
            }),
          ),
        );
        break;

      default:
        break;
    }
  }
}
