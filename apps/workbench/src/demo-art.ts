type Point = [number, number];

// Draw on an integer grid, then enlarge each pixel to a 3 × 3 block.
function landscape(sunset: boolean): string {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext("2d")!;
  let seed = sunset ? 729 : 1481;
  const rand = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  const box = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const oval = (x: number, y: number, rx: number, ry: number, c: string) => {
    for (let i = -ry; i <= ry; i++) {
      const w = Math.round(rx * Math.sqrt(1 - (i / ry) ** 2));
      box(x - w, y + i, 2 * w + 1, 1, c);
    }
  };
  const line = (x: number, y: number, u: number, v: number, c: string) => {
    const n = Math.max(1, Math.abs(u - x), Math.abs(v - y));
    for (let i = 0; i <= n; i++) {
      box(x + ((u - x) * i) / n, y + ((v - y) * i) / n, 1, 1, c);
    }
  };
  // Scanline fills keep diagonal edges as crisp as the one-pixel details.
  const poly = (c: string, ...points: Point[]) => {
    const ys = points.map((p) => p[1]);
    const last = Math.max(...ys);
    for (let y = Math.min(...ys); y < last; y++) {
      const xs: number[] = [];
      let [u, v] = points[points.length - 1]!;
      for (const [x, z] of points) {
        if (z > y !== v > y) xs.push(Math.round(x + ((u - x) * (y - z)) / (v - z)));
        u = x;
        v = z;
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i < xs.length; i += 2) box(xs[i]!, y, xs[i + 1]! - xs[i]!, 1, c);
    }
  };
  const bands = (y: number, h: number, colors: string[]) => {
    for (let i = 0; i < h; i++) {
      box(0, y + i, 256, 1, colors[Math.floor((i * colors.length) / h)]!);
    }
  };
  const sky = sunset
    ? ["#94639f", "#bd6fa2", "#de77a1", "#f88694", "#ff9d86", "#ffb47e", "#ffcb86", "#ffe59f"]
    : ["#289ab9", "#38b4c8", "#53cbd0", "#78ded4", "#9debd5", "#bdf3d8", "#e0f9db", "#fff7cd"];
  bands(0, 94, sky);
  const sx = sunset ? 92 : 139;
  const sy = sunset ? 60 : 30;
  const sr = sunset ? 21 : 12;
  oval(sx, sy, sr + 6, sr + 6, "#ffef9f42");
  oval(sx, sy, sr + 2, sr + 2, "#fff4a864");
  oval(sx, sy, sr, sr, "#fffdcf");
  for (let i = 0; i < 21; i++) {
    const x = rand(270) - 10;
    const y = rand(sunset ? 76 : 50) + 5;
    const c = sunset ? "#ffd59c" : "#e8ffeb";
    if (Math.abs(sx - x) < sr + 20 && Math.abs(sy - y) < sr + 4) continue;
    for (let k = 0; k < 6; k++) {
      const h = 1 + rand(sunset ? 4 : 7);
      const u = x + 5 * k + rand(5);
      oval(u, y - h, 4 + rand(6), h, c);
      box(u - 7, y + 1, 17, 1, sunset ? "#f7908a" : "#a9f4dc");
    }
    box(x - 13, y + 3, 27, 1, c);
  }
  const pine = (x: number, y: number, h: number, c: string) => {
    box(x, y - h, 1, h, c);
    for (let i = 2; i < h - 1; i++) {
      const w = Math.floor(i * 0.22 + rand(2)) - (i % 5 === 0 ? 1 : 0);
      if (w > 0) box(x - w, y - h + i, 2 * w + 1, 1, c);
    }
  };
  const surf = (x: number, y: number, r: number, c: string) => {
    for (let i = 0; i < 30; i++) {
      oval(x - r + rand(2 * r), y - rand(4), 2 + rand(6), 1 + rand(4), c);
    }
    for (let i = 0; i < 42; i++) {
      box(x - r + rand(2 * r), y - rand(12), 1, 1, c);
    }
    for (let k = 0; k < 5; k++) {
      const h = k % 2;
      box(x - r + (k * r) / 3, y - 3 + k, 5 + h * 4, 1, sunset ? "#ffdfba" : "#ffffff");
      box(x + r / 3 - k * 3, y + k, 7 + h * 2, 1, sunset ? "#ca7196" : "#75e4e3");
    }
  };
  if (!sunset) {
    // Limestone peaks recede through three layers of mist.
    for (let layer = 0; layer < 3; layer++) {
      const c = ["#8ddcd0", "#5dc1ba", "#328f9b"][layer]!;
      for (let x = -12; x < 270; x += rand(14) + 12) {
        const y = 16 + layer * 14 + Math.round(28 * Math.sin(x / 82)) - rand(17);
        poly(
          c,
          [x - 23, 103],
          [x - 11, y + 20],
          [x - 7, y + 4],
          [x + 2, y],
          [x + 8, y + 10],
          [x + 11, y + 32],
          [x + 23, 103],
        );
        for (let i = 0; i < 5; i++) pine(x + rand(10) - 6, y + 5, 3 + rand(9), c);
      }
      for (let i = 0; i < 18; i++) {
        box(rand(256), 58 + rand(39), 10 + rand(37), rand(2) + 1, "#b4fbe355");
      }
    }
    bands(99, 45, ["#8de8d4", "#4bcac4", "#2db2b6", "#198c9a", "#146988"]);
    for (let i = 0; i < 240; i++) {
      box(rand(256), 99 + rand(45), 1 + rand(13), 1, rand(2) ? "#c1fbe174" : "#0f72833d");
    }
    // Vertical rock strata, tree line and mossy lip of the waterfall.
    for (let x = 103; x < 270; x += 4) {
      const y = x < 128 ? 63 + rand(5) : x < 178 ? 48 + rand(3) : 43 - Math.floor((x - 178) / 4) + rand(5);
      const c = ["#136479", "#257d81", "#215770", "#245070"][rand(4)]!;
      box(x, y, 5, 103 - y, c);
      box(x, y + 7, 1, rand(25), "#439590");
      box(x, y, 5, 5 + rand(14), "#137267");
      box(x, y, 5, 2 + rand(8), "#349769");
      pine(x, y + 1, 3 + rand(16), "#17756b");
      box(x, y, 5, 2, "#8ce25c");
      const vine = 4 + rand(17);
      if (x % 12 !== 3) {
        box(x, y, 1, vine, "#48a65d");
        box(x - 1, y + vine - 3, 3, 2, "#48a65d");
      }
    }
    for (const [x, y, w] of [
      [111, 66, 6],
      [142, 49, 7],
      [151, 49, 22],
      [177, 49, 3],
    ] as const) {
      box(x, y, w, 56, "#a7f8e8");
      box(x - 1, y, w + 2, 2, "#f3ffdf");
      for (let i = 0; i < w; i++) {
        const c = ["#51dfe2", "#6ceeee", "#fffbdc", "#d4ffef"][rand(4)]!;
        box(x + i, y + rand(9), 1, 103 - y, c);
        box(x + i, y + rand(34), 1, 2 + rand(13), "#f5ffef");
      }
      surf(x + w / 2, 103, w, "#dffff3");
      box(x - 6, 107, w + 12, 1, "#e2ffed");
    }
    for (let i = 0; i < 44; i++) {
      box(130 + rand(48), 108 + rand(16), 2 + rand(9), 1, "#b4fef2");
    }
    for (let i = 0; i <= 62; i++) {
      const y = 58 + i * 0.19 + 8 * Math.sin((i * Math.PI) / 62);
      box(44 + i, y, 1, 2, "#174c56");
      box(44 + i, y - 5, 1, 1, "#174c56");
      if (i % 6 === 0) box(44 + i, y - 6, 1, 9, "#174c56");
    }
    poly("#164659", [0, 13], [23, 38], [51, 51], [57, 80], [79, 96], [80, 103], [0, 115]);
    poly("#104954", [195, 107], [220, 76], [225, 51], [256, 42], [256, 128]);
    for (let x = 0; x < 76; x += 3) {
      pine(x, 38 + x * 0.9, 16 + rand(27), rand(2) ? "#0e615e" : "#105055");
      pine(x + 195, 112 - x, 11 + rand(31), rand(2) ? "#0f5960" : "#18485a");
    }
    for (let i = 0; i < 70; i++) {
      const x = rand(80);
      const y = 18 - x / 4 + rand(7);
      if (i % 4 === 0) box(x, y, 1, rand(28), "#154b49");
      oval(x, y - 5, 4 + rand(10), 4 + rand(8), "#103949");
      oval(273 - x, y - 9, 8, 12, "#114758");
    }
    for (let i = 0; i < 180; i++) {
      const x = rand(77);
      const y = 20 - x / 4 + rand(8);
      const color = ["#0c474a", "#0f6353", "#20895d", "#69bf64"][rand(4)]!;
      box(x, y, 2 + rand(4), 1 + rand(2), color);
      box(254 - x * 0.8, y - 4, 2 + rand(4), 1 + rand(2), color);
    }
  } else {
    // Broken strips of reflected sunset light on the ocean.
    bands(86, 58, ["#dd7393", "#b96996", "#965c94", "#73568b", "#494778", "#30335d"]);
    poly("#c26883", [0, 52], [18, 59], [24, 77], [35, 70], [47, 85], [67, 86], [0, 86]);
    for (let i = 0; i < 120; i++) {
      box(rand(256), 85 + rand(56), 3 + rand(22), 1, rand(2) ? "#ffd6c370" : "#4f3c745e");
    }
    for (let i = 0; i < 180; i++) {
      const dy = rand(43);
      const w = 22 + Math.floor(dy / 3);
      box(sx - w + rand(w * 2), 86 + dy, 2 + rand(9), 1, dy < 14 ? "#ffe297" : "#ffab83");
    }
    poly(
      "#74517c",
      [0, 67],
      [19, 74],
      [24, 92],
      [41, 93],
      [46, 80],
      [52, 76],
      [58, 83],
      [61, 96],
      [74, 99],
      [0, 99],
    );
    surf(48, 100, 14, "#e293a5");
    // The headland and its winding path.
    poly(
      "#3d3159",
      [113, 113],
      [133, 98],
      [141, 84],
      [157, 81],
      [170, 69],
      [195, 67],
      [207, 72],
      [230, 77],
      [256, 74],
      [256, 125],
      [181, 115],
    );
    for (let x = 140; x < 256; x += 5) {
      const y = Math.round(70 + Math.abs(184 - x) / 3) + rand(5);
      poly(
        rand(2) ? "#774365" : "#54365c",
        [x, y],
        [x + 4, y - 2],
        [x + 3, y + 16],
        [x - 11, 108],
        [x - 8, y + 11],
      );
      line(x - 5, y + 4, x + 1, y, "#e77877");
    }
    poly(
      "#ad505e",
      [132, 98],
      [142, 83],
      [157, 80],
      [169, 68],
      [194, 66],
      [225, 76],
      [196, 71],
      [172, 72],
      [158, 83],
      [143, 86],
    );
    for (let i = 0; i < 11; i++) {
      box(142 + i * 3, 86 - i * 1.5, 4, 1, "#ffb06a");
    }
    for (let x = 211; x < 263; x += 4) pine(x, 78 + rand(5), 10 + rand(15), "#53375c");
    surf(133, 114, 16, "#fea6a4");
    surf(171, 118, 21, "#ffccc3");
    // Lighthouse with alternating bands, balcony, lantern and keeper's cottage.
    for (let x = 46; x < 180; x++) {
      const half = 1 + Math.floor((180 - x) / 10);
      const alpha = Math.floor((x - 46) * 0.92)
        .toString(16)
        .padStart(2, "0");
      box(x, 24 - half, 1, 2 * half + 1, "#ffe097" + alpha);
    }
    box(192, 58, 19, 12, "#e97862");
    box(193, 62, 4, 7, "#592d50");
    box(200, 61, 4, 4, "#fff58e");
    poly("#592d50", [188, 59], [196, 51], [207, 51], [215, 59]);
    poly("#482b4b", [172, 70], [177, 30], [191, 30], [196, 70]);
    for (let y = 31; y < 69; y++) {
      const w = 6 + Math.floor((y - 31) / 8);
      const red = (y >= 39 && y < 47) || y >= 59;
      box(184 - w, y, 2 * w, 1, red ? "#ca434e" : "#ffc99b");
      box(184 - w, y, 4, 1, red ? "#ff7852" : "#fff6bf");
      box(186, y, w - 2, 1, red ? "#822c47" : "#ae737d");
    }
    box(181, 60, 5, 9, "#472844");
    box(182, 50, 3, 5, "#542e4a");
    box(173, 29, 22, 3, "#4d2649");
    box(177, 20, 14, 9, "#5c2f50");
    box(178, 21, 10, 7, "#fff697");
    box(185, 21, 1, 7, "#d37856");
    box(173, 25, 22, 1, "#713549");
    for (let x = 173; x <= 195; x += 4) box(x, 25, 1, 5, "#5f314c");
    poly("#552849", [174, 20], [184, 13], [194, 20]);
    line(175, 19, 184, 13, "#ff8352");
    box(184, 8, 1, 7, "#522747");
    oval(184, 8, 1, 1, "#ffe68a");
  }

  const dark = sunset ? "#231c40" : "#092a3b";
  const edge = sunset ? "#69405c" : "#105256";
  const grass = sunset ? "#ca5255" : "#38905c";
  const rim = sunset ? "#ffac58" : "#cbf462";
  for (const [x, y, w] of [
    [92, 30, 5],
    [105, 24, 3],
    [113, 30, 2],
  ] as const) {
    const u = sunset ? x + 31 : x;
    line(u - w, y, u, y + 2, dark);
    line(u, y + 2, u + w, y - 1, dark);
  }
  poly(
    dark,
    [0, 94],
    [34, 104],
    [61, 112],
    [101, 112],
    [114, 118],
    [109, 122],
    [97, 123],
    [94, 133],
    [82, 138],
    [84, 144],
    [0, 144],
  );
  for (let x = 0; x < 108; x += 2) {
    const y = Math.floor(112 - Math.max(0, 60 - x) / 4 + Math.max(0, x - 99) / 2);
    box(x, y, 3, 6 + rand(8), edge);
    box(x, y, 3, 2 + rand(4), grass);
    box(x, y, 3, 1 + rand(2), rim);
    if (x < 62 || x > 92) line(x, y, x + rand(6) - 2, y - rand(7), grass);
    if (x < 66 && rand(4) === 0) box(x, y - 4, 2, 2, "#ffdd80");
  }
  for (let i = 0; i < 90; i++) {
    const x = 150 + rand(111);
    const y = 157 - (x - 150) / 3 + rand(18);
    oval(x, y, 4 + rand(10), 7, dark);
    line(x, y - 5, x - rand(7), y - rand(16), dark);
  }
  // A red-cloaked explorer on the near ridge, looking into the valley.
  oval(79, 112, 10, 1, edge);
  box(77, 106, 3, 6, dark);
  box(83, 106, 3, 6, dark);
  line(90, 97, 88, 112, dark);
  box(88, 97, 3, 2, "#ffc952");
  poly(dark, [76, 96], [83, 95], [88, 99], [89, 108], [73, 109]);
  poly("#c42339", [77, 96], [84, 97], [86, 108], [78, 107], [68, 109]);
  poly("#ff5034", [77, 96], [81, 96], [80, 104], [68, 109]);
  poly("#ff5933", [80, 97], [72, 96], [66, 98], [58, 94], [67, 96], [72, 93]);
  oval(81, 92, 5, 5, dark);
  oval(81, 92, 4, 5, "#b41d34");
  poly("#ff4e2b", [77, 94], [76, 91], [81, 86], [85, 88], [86, 91], [82, 90]);
  line(81, 86, 85, 88, "#ffe283");
  box(77, 96, 9, 2, "#ffad42");

  const png = document.createElement("canvas");
  png.width = 768;
  png.height = 432;
  const output = png.getContext("2d")!;
  output.imageSmoothingEnabled = false;
  output.drawImage(canvas, 0, 0, png.width, png.height);
  return png.toDataURL("image/png");
}

/** Fixed attachment order for the offline Mistfall draft. */
export function demoArt(): [string, string] {
  return [landscape(false), landscape(true)];
}
