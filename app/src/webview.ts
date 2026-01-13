import { Webview } from 'webview-bun';

// Parse command line arguments
function parseArgs(args: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const eqIndex = arg.indexOf('=');
      if (eqIndex !== -1) {
        result[arg.substring(2, eqIndex)] = arg.substring(eqIndex + 1);
      } else if (args[i + 1] && !args[i + 1].startsWith('--')) {
        result[arg.substring(2)] = args[i + 1];
        i++;
      }
    }
  }
  return result;
}

const args = parseArgs(process.argv.slice(2));
const { url, theme, serverUrl } = args;

// Create native webview window using webview-bun
const webview = new Webview();

webview.title = 'Peek preview';

// Bind console.log for debugging from webview
webview.bind('_log', (...args: unknown[]) => {
  console.log('[webview]', ...args);
});

// Initialize with theme and server URL
webview.init(`
  window.peek = {};
  window.peek.theme = "${theme || 'dark'}";
  window.peek.serverUrl = "${serverUrl || ''}";
`);

// Navigate to the preview page
webview.navigate(url);

// Run the webview (blocks until closed)
webview.run();

// Exit when webview is closed
process.exit(0);
