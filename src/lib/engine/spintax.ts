/**
 * Menguraikan ekspresi spintax seperti "{Halo|Hai|Kak}" termasuk nested spintax
 * seperti "{Halo {Kak|Bro}|Hai {teman|sob}}" secara acak.
 * Blok `{...}` yang tidak mengandung `|` dibiarkan utuh agar placeholder seperti
 * `{username}` atau `{comment}` tidak ikut terhapus.
 */
export function resolveSpintax(
  input: string,
  rng: () => number = Math.random
): string {
  if (!input || !input.includes('{') || !input.includes('|')) {
    return input;
  }

  let current = input;
  let guard = 0;
  const maxIterations = 25;

  while (guard < maxIterations) {
    guard += 1;

    // Cari pasangan `{...}` terdalam yang tidak mengandung `{` atau `}` di dalamnya
    const next = current.replace(/\{([^{}]+)\}/g, (match, inner: string) => {
      if (!inner.includes('|')) {
        return match;
      }

      const options = inner.split('|');
      const rawIndex = Math.floor(rng() * options.length);
      const safeIndex = Math.max(0, Math.min(options.length - 1, rawIndex));
      return options[safeIndex] ?? '';
    });

    if (next === current) {
      break;
    }

    current = next;
  }

  return current;
}

/**
 * Menghitung perkiraan jumlah kombinasi unik dari pola spintax.
 */
export function countSpintaxVariations(input: string): number {
  if (!input) return 1;

  let current = input;
  let total = 1;
  let guard = 0;

  while (guard < 25) {
    guard += 1;
    let matchedInPass = false;

    current = current.replace(/\{([^{}]+)\}/g, (match, inner: string) => {
      if (!inner.includes('|')) {
        return match;
      }
      matchedInPass = true;
      const options = inner.split('|');
      total *= Math.max(1, options.length);
      return options[0] ?? '';
    });

    if (!matchedInPass) {
      break;
    }
  }

  return total;
}
