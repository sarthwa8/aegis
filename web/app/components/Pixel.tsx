// Penny's pixel art: a copper penny stamped with a terminal prompt (money +
// code), and a few small icons in the same 1-bit-ish style. Drawn as SVG rects
// with crisp edges, so they stay sharp at any size and cost no image requests.

type Palette = Record<string, string>;

/** Renders a bitmap (one string per row, "." = empty) as merged horizontal runs. */
export function PixelArt({ rows, palette, size, title, className }: { rows: string[]; palette: Palette; size: number; title?: string; className?: string }) {
  const w = rows[0].length;
  const h = rows.length;
  const rects: React.ReactNode[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < w) {
      const c = row[x];
      let end = x + 1;
      while (end < w && row[end] === c) end++;
      if (c !== "." && palette[c]) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={end - x} height={1} fill={palette[c]} />);
      x = end;
    }
  });
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={(size * h) / w}
      shapeRendering="crispEdges"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {rects}
    </svg>
  );
}

const COIN = [
  "................",
  "....DDDDDDDD....",
  "...DDLLLLLLDD...",
  "..DDLhhCCCCCDD..",
  ".DDLhhCCCCCCCDD.",
  ".DLhCKCCCCCCCCD.",
  ".DLhCCKCCCCCCCD.",
  ".DLCCCCKCCCCCCD.",
  ".DLCCCKCCCCCCCD.",
  ".DLCCKCCCCCCCCD.",
  ".DLCCCCCKKKKCCD.",
  ".DDCCCCCCCCCCDD.",
  "..DDCCCCCCCCDD..",
  "...DDCCCCCCDD...",
  "....DDDDDDDD....",
  "................",
];

const COIN_PALETTE: Palette = { D: "#7a3d17", L: "#e7a463", h: "#ffd8a8", C: "#c4773a", K: "#4a220a" };

export function PixelCoin({ size = 24, title }: { size?: number; title?: string }) {
  return <PixelArt rows={COIN} palette={COIN_PALETTE} size={size} title={title} />;
}

const ICON_PALETTE: Palette = { x: "#d9925a", o: "#5c5c62" };

export const ICONS = {
  usage: [
    "............",
    "........xx..",
    "........xx..",
    "....xx..xx..",
    "....xx..xx..",
    "....xx..xx..",
    "xx..xx..xx..",
    "xx..xx..xx..",
    "xx..xx..xx..",
    "............",
    "oooooooooooo",
    "............",
  ],
  blame: [
    "..xxxx......",
    ".x....x.....",
    "x..oo..x....",
    "x.o....x....",
    "x......x....",
    ".x....x.....",
    "..xxxxxx....",
    "......xxx...",
    ".......xxx..",
    "........xxx.",
    ".........xx.",
    "............",
  ],
  notes: [
    ".xxxxxxx....",
    ".x.....xx...",
    ".x.oooo.xx..",
    ".x......xx..",
    ".x.oooooox..",
    ".x.......x..",
    ".x.ooooo.x..",
    ".x.......x..",
    ".x.oooooox..",
    ".x.......x..",
    ".xxxxxxxxx..",
    "............",
  ],
  handoff: [
    "............",
    "......x.....",
    "......xx....",
    "xxxxxxxxx...",
    "xxxxxxxxxx..",
    "xxxxxxxxx...",
    "......xx....",
    "......x.....",
    "............",
    "oo..oo..oo..",
    "............",
    "............",
  ],
};

export function PixelIcon({ name, size = 24 }: { name: keyof typeof ICONS; size?: number }) {
  return <PixelArt rows={ICONS[name]} palette={ICON_PALETTE} size={size} />;
}
