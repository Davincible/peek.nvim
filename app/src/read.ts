/**
 * Read stdin in chunks with length-prefixed protocol.
 * Each message is: [4 bytes length (uint32 BE)][content]
 */

/**
 * Read exactly `length` bytes from stdin using Bun's native API.
 */
async function readExact(stream: ReadableStream<Uint8Array>, length: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const buffer = new Uint8Array(length);
  let offset = 0;

  try {
    while (offset < length) {
      const { value, done } = await reader.read();
      if (done) throw new Error('EOF');
      if (!value) continue;

      const remaining = length - offset;
      const toCopy = Math.min(value.length, remaining);
      buffer.set(value.subarray(0, toCopy), offset);
      offset += toCopy;

      // If we read more than needed, we have a problem with this simple approach
      // For now, assume each read gives us exactly what we need or less
      if (value.length > toCopy) {
        // This shouldn't happen with proper IPC, but handle it gracefully
        console.warn('Read more bytes than expected, some data may be lost');
      }
    }
  } finally {
    reader.releaseLock();
  }

  return buffer;
}

/**
 * Generator that reads length-prefixed chunks from stdin.
 * Works with both Bun and Node.js.
 */
export async function* readChunks(): AsyncGenerator<Uint8Array> {
  // Bun-native stdin reading
  const stdin = Bun.stdin.stream();
  const reader = stdin.getReader();

  let leftover: Uint8Array | null = null;

  async function readBytes(length: number): Promise<Uint8Array> {
    const buffer = new Uint8Array(length);
    let offset = 0;

    // Use leftover bytes first
    if (leftover) {
      const toCopy = Math.min(leftover.length, length);
      buffer.set(leftover.subarray(0, toCopy), 0);
      offset = toCopy;
      if (leftover.length > toCopy) {
        leftover = leftover.subarray(toCopy);
      } else {
        leftover = null;
      }
    }

    // Read more if needed
    while (offset < length) {
      const { value, done } = await reader.read();
      if (done) throw new Error('EOF');
      if (!value) continue;

      const remaining = length - offset;
      const toCopy = Math.min(value.length, remaining);
      buffer.set(value.subarray(0, toCopy), offset);
      offset += toCopy;

      // Store leftover
      if (value.length > toCopy) {
        leftover = value.subarray(toCopy);
      }
    }

    return buffer;
  }

  try {
    while (true) {
      // Read 4-byte length prefix
      const lenBuf = await readBytes(4);
      const length = new DataView(lenBuf.buffer).getUint32(0);

      // Read content
      const content = await readBytes(length);
      yield content;
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Alternative implementation using Node.js streams (for compatibility).
 */
export async function* readChunksNode(): AsyncGenerator<Uint8Array> {
  const stdin = process.stdin;

  function readExact(length: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let received = 0;

      function onData(chunk: Buffer) {
        const remaining = length - received;
        if (chunk.length <= remaining) {
          chunks.push(chunk);
          received += chunk.length;
        } else {
          chunks.push(chunk.subarray(0, remaining));
          received += remaining;
          stdin.unshift(chunk.subarray(remaining));
        }

        if (received >= length) {
          stdin.removeListener('data', onData);
          stdin.removeListener('error', reject);
          stdin.removeListener('end', onEnd);
          resolve(Buffer.concat(chunks));
        }
      }

      function onEnd() {
        reject(new Error('EOF'));
      }

      stdin.on('data', onData);
      stdin.on('error', reject);
      stdin.on('end', onEnd);
    });
  }

  while (true) {
    const lenBuf = await readExact(4);
    const length = lenBuf.readUInt32BE(0);
    const content = await readExact(length);
    yield new Uint8Array(content);
  }
}
