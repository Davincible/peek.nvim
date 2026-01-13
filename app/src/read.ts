/**
 * Read stdin in chunks with length-prefixed protocol.
 * Each message is: [4 bytes length (uint32 BE)][content]
 * 
 * Uses Node.js streams API for compatibility with both Node and Bun.
 */

let stdinBuffer = Buffer.alloc(0);
let resolveRead: ((value: Buffer) => void) | null = null;
let rejectRead: ((error: Error) => void) | null = null;

// Initialize stdin listener once
let initialized = false;

function initStdin(): void {
  if (initialized) return;
  initialized = true;

  process.stdin.on('data', (chunk: Buffer) => {
    stdinBuffer = Buffer.concat([stdinBuffer, chunk]);
    checkResolve();
  });

  process.stdin.on('end', () => {
    if (rejectRead) {
      rejectRead(new Error('EOF'));
      rejectRead = null;
      resolveRead = null;
    }
  });

  process.stdin.on('error', (err: Error) => {
    if (rejectRead) {
      rejectRead(err);
      rejectRead = null;
      resolveRead = null;
    }
  });
}

function checkResolve(): void {
  // This will be called when we have enough data
  // The actual check happens in readExact
}

/**
 * Read exactly `length` bytes from the buffer.
 */
function readExact(length: number): Promise<Buffer> {
  initStdin();

  return new Promise((resolve, reject) => {
    // Check if we already have enough data
    if (stdinBuffer.length >= length) {
      const result = stdinBuffer.subarray(0, length);
      stdinBuffer = stdinBuffer.subarray(length);
      resolve(result);
      return;
    }

    // Wait for more data
    resolveRead = (buffer: Buffer) => {
      resolve(buffer);
    };
    rejectRead = reject;

    // Set up a checker that runs when new data arrives
    const originalCheckResolve = checkResolve;
    checkResolve = () => {
      if (stdinBuffer.length >= length && resolveRead) {
        const result = stdinBuffer.subarray(0, length);
        stdinBuffer = stdinBuffer.subarray(length);
        const r = resolveRead;
        resolveRead = null;
        rejectRead = null;
        checkResolve = originalCheckResolve;
        r(result);
      }
    };
  });
}

/**
 * Generator that reads length-prefixed chunks from stdin.
 */
export async function* readChunks(): AsyncGenerator<Uint8Array> {
  while (true) {
    // Read 4-byte length prefix (big-endian uint32)
    const lenBuf = await readExact(4);
    const length = lenBuf.readUInt32BE(0);

    if (length === 0) continue;

    // Read content
    const content = await readExact(length);
    yield new Uint8Array(content);
  }
}
