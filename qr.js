// Generador de códigos QR SVG ligero en JS puro (Byte mode, ECC Level M, versiones 1-6)
(function (root) {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let v = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = v;
    LOG[v] = i;
    v <<= 1;
    if (v & 256) v ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const r = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], r);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, eccLen) {
    const gen = rsGenerator(eccLen);
    const res = new Uint8Array(data.length + eccLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // [version, totalDataCodewords, eccPerBlock, numBlocks, alignPos]
  const SPECS = [
    [1, 16, 10, 1, []],
    [2, 28, 16, 1, [6, 18]],
    [3, 44, 26, 1, [6, 22]],
    [4, 64, 18, 2, [6, 26]],
    [5, 86, 24, 2, [6, 30]],
    [6, 108, 16, 4, [6, 34]],
  ];

  function encodeQR(text) {
    const bytes = new TextEncoder().encode(text);
    const spec = SPECS.find((s) => bytes.length + 2 <= s[1]);
    if (!spec) throw new Error("Texto demasiado largo para QR");

    const [ver, totalData, eccLen, blocks, alignPos] = spec;
    const size = ver * 4 + 17;

    // Bit buffer
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    const maxBits = totalData * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = new Uint8Array(totalData);
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      data[i >> 3] = byte;
    }
    const padBytes = [0xec, 0x11];
    for (let i = bits.length >> 3, p = 0; i < totalData; i++, p ^= 1) {
      data[i] = padBytes[p];
    }

    // Split into blocks & compute ECC
    const blockLen = Math.floor(totalData / blocks);
    const dataBlocks = [];
    const eccBlocks = [];
    let off = 0;
    for (let b = 0; b < blocks; b++) {
      const slice = data.slice(off, off + blockLen);
      dataBlocks.push(slice);
      eccBlocks.push(rsEncode(slice, eccLen));
      off += blockLen;
    }

    const codewords = [];
    for (let i = 0; i < blockLen; i++) {
      for (let b = 0; b < blocks; b++) codewords.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < eccLen; i++) {
      for (let b = 0; b < blocks; b++) codewords.push(eccBlocks[b][i]);
    }

    // Matrix setup: -1 = empty, 0 = white, 1 = black
    const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const fixed = Array.from({ length: size }, () => new Uint8Array(size));

    const setFixed = (r, c, val) => {
      mat[r][c] = val;
      fixed[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const on =
            dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFixed(r, c, on ? 1 : 0);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFixed(6, i, i % 2 === 0 ? 1 : 0);
      setFixed(i, 6, i % 2 === 0 ? 1 : 0);
    }

    // Alignment patterns
    for (const r0 of alignPos) {
      for (const c0 of alignPos) {
        if (fixed[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setFixed(r0 + dr, c0 + dc, on ? 1 : 0);
          }
        }
      }
    }

    // Reserve format info + dark module
    setFixed(size - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        fixed[8][i] = 1;
        fixed[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      fixed[8][size - 1 - i] = 1;
      fixed[size - 1 - i][8] = 1;
    }

    // Place data bits
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? size - 1 - vert : vert;
          if (!fixed[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            mat[r][c] = bit;
          }
        }
      }
    }

    // Mask evaluation
    const maskFn = [
      (r, c) => (r + c) % 2 === 0,
      (r, c) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
    ];

    function formatBits(mask) {
      const data5 = (0b00 << 3) | mask; // ECC Level M = 00
      let rem = data5 << 10;
      for (let i = 14; i >= 10; i--) {
        if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
      }
      return ((data5 << 10) | rem) ^ 0x5412;
    }

    function applyMaskAndScore(maskIdx) {
      const m = mat.map((row) => Int8Array.from(row));
      const fn = maskFn[maskIdx];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!fixed[r][c] && fn(r, c)) m[r][c] ^= 1;
        }
      }
      const fmt = formatBits(maskIdx);
      for (let i = 0; i < 6; i++) {
        const b = (fmt >>> i) & 1;
        m[8][size - 1 - i] = b;
        m[i][8] = b;
      }
      m[8][size - 7] = (fmt >>> 6) & 1;
      m[7][8] = (fmt >>> 6) & 1;
      m[8][size - 8] = (fmt >>> 7) & 1;
      m[8][8] = (fmt >>> 7) & 1;
      m[8][7] = (fmt >>> 8) & 1;
      m[8][size - 6] = 0; // unused
      for (let i = 9; i < 15; i++) {
        const b = (fmt >>> i) & 1;
        m[8][14 - i] = b;
        m[size - 15 + i][8] = b;
      }
      // Simple penalty: runs of 5+ same color
      let penalty = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (m[r][c] === m[r][c - 1]) run++;
          else {
            if (run >= 5) penalty += run - 2;
            run = 1;
          }
        }
        if (run >= 5) penalty += run - 2;
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (m[r][c] === m[r - 1][c]) run++;
          else {
            if (run >= 5) penalty += run - 2;
            run = 1;
          }
        }
        if (run >= 5) penalty += run - 2;
      }
      return { m, penalty };
    }

    let best = null;
    for (let k = 0; k < 8; k++) {
      const res = applyMaskAndScore(k);
      if (!best || res.penalty < best.penalty) best = res;
    }
    return best.m;
  }

  root.renderQRSvg = function (text, pixelSize) {
    const m = encodeQR(text);
    const n = m.length;
    const pad = 3;
    const total = n + pad * 2;
    let paths = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r][c]) paths += `M${c + pad},${r + pad}h1v1h-1z`;
      }
    }
    const dim = pixelSize || 220;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${dim}" height="${dim}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="100%" height="100%" fill="#ffffff" rx="2"/><path d="${paths}" fill="#120a1f"/></svg>`;
  };
})(typeof window !== "undefined" ? window : globalThis);
