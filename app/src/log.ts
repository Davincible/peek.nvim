import { appendFileSync, existsSync, mkdirSync, statSync, renameSync } from 'fs';
import { dirname, join, normalize } from 'path';
import { fileURLToPath } from 'url';
import { parseArgs } from 'util';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Parse command line arguments for logfile location
function getLogfilePath(): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--logfile=')) {
      return normalize(args[i].substring('--logfile='.length));
    }
    if (args[i] === '--logfile' && args[i + 1]) {
      return normalize(args[i + 1]);
    }
  }
  return join(__dirname, '../../peek.log');
}

const logfile = getLogfilePath();
const MAX_LOG_SIZE = 1_000_000; // 1MB
const MAX_BACKUPS = 1;

interface Logger {
  info: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  debug: (...args: unknown[]) => void;
}

function formatTimestamp(): string {
  return new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function formatMessage(level: string, msg: string, args: unknown[]): string {
  const timestamp = formatTimestamp();
  const pid = String(process.pid).padEnd(8, ' ');
  const levelStr = level.padEnd(9, ' ');
  const argsStr = args.length > 0 ? ' ' + args.map(String).join(' ') : '';
  return `${levelStr} ${pid} ${timestamp}  ${msg}${argsStr}\n`;
}

function rotateLogIfNeeded(): void {
  try {
    if (!existsSync(logfile)) return;
    
    const stats = statSync(logfile);
    if (stats.size < MAX_LOG_SIZE) return;

    // Rotate logs
    for (let i = MAX_BACKUPS; i > 0; i--) {
      const oldPath = i === 1 ? logfile : `${logfile}.${i - 1}`;
      const newPath = `${logfile}.${i}`;
      if (existsSync(oldPath)) {
        renameSync(oldPath, newPath);
      }
    }
  } catch {
    // Ignore rotation errors
  }
}

function writeLog(level: string, msg: string, args: unknown[]): void {
  try {
    rotateLogIfNeeded();
    const dir = dirname(logfile);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    appendFileSync(logfile, formatMessage(level, msg, args));
  } catch {
    // Silently fail if logging fails
  }
}

function createLogger(): Logger {
  return {
    info: (msg: unknown, ...args: unknown[]) => writeLog('INFO', String(msg), args),
    error: (msg: unknown, ...args: unknown[]) => writeLog('ERROR', String(msg), args),
    warn: (msg: unknown, ...args: unknown[]) => writeLog('WARN', String(msg), args),
    debug: (msg: unknown, ...args: unknown[]) => writeLog('DEBUG', String(msg), args),
  };
}

let loggerInstance: Logger | null = null;

function setupLogger(): Logger {
  if (!loggerInstance) {
    loggerInstance = createLogger();
  }
  return loggerInstance;
}

function get(): Logger {
  return loggerInstance || setupLogger();
}

export default { setupLogger, get };
