import { createRequire } from 'node:module';

type SharpFactory = (input: Buffer) => {
  greyscale: () => {
    resize: (
      width: number,
      height: number,
      opts: { fit: 'fill' },
    ) => { raw: () => { toBuffer: () => Promise<Buffer> } };
  };
};

let cachedSharp: SharpFactory | null | undefined;

function loadSharp(): SharpFactory | null {
  if (cachedSharp !== undefined) return cachedSharp;
  try {
    const req = createRequire(__filename);
    cachedSharp = req('sharp') as SharpFactory;
  } catch {
    cachedSharp = null;
  }
  return cachedSharp;
}

/**
 * Pure 64-bit difference hash (dHash) over a 9x8 grayscale pixel buffer.
 * Compares adjacent horizontal pixels (8 comparisons x 8 rows = 64 bits)
 * and returns a signed 64-bit BigInt compatible with PostgreSQL BIGINT.
 */
export function computeDhash64FromLuma(pixels9x8: Uint8Array): bigint {
  if (pixels9x8.length < 72) {
    throw new Error('Expected at least 72 grayscale bytes (9x8)');
  }
  let bits = 0n;
  for (let row = 0; row < 8; row++) {
    const rowOffset = row * 9;
    for (let col = 0; col < 8; col++) {
      bits <<= 1n;
      if (pixels9x8[rowOffset + col]! > pixels9x8[rowOffset + col + 1]!) {
        bits |= 1n;
      }
    }
  }
  return BigInt.asIntN(64, bits);
}

/**
 * Counts differing bits (Hamming distance 0..64) between two 64-bit perceptual hashes.
 * Distances <= 6 typically indicate resized, recompressed, or screenshotted copies.
 */
export function hammingDistance64(a: bigint, b: bigint): number {
  let xor = BigInt.asUintN(64, a ^ b);
  let count = 0;
  while (xor > 0n) {
    count += Number(xor & 1n);
    xor >>= 1n;
  }
  return count;
}

/**
 * Computes a 64-bit perceptual dHash for image buffers using sharp when available.
 * Returns null gracefully for non-images or environments without native sharp.
 */
export async function computeImageDhash64(
  buffer: Buffer,
  mimeType: string,
): Promise<bigint | null> {
  if (!mimeType.startsWith('image/')) return null;
  const sharp = loadSharp();
  if (!sharp) return null;
  try {
    const raw = await sharp(buffer)
      .greyscale()
      .resize(9, 8, { fit: 'fill' })
      .raw()
      .toBuffer();
    if (raw.length < 72) return null;
    return computeDhash64FromLuma(raw);
  } catch {
    return null;
  }
}
