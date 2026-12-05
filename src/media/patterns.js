const PATTERNS = {
  lattice: "Registration lattice",
  sweep: "Grayscale step wedge",
  stripes: "Color separation bars",
  flat: "Uniform test field",
};

function require(condition, text) {
  if (!condition) throw new Error(text);
}

function drawLattice(bounds, spacing) {
  const { width, height, foreground, background } = bounds;
  const half = Math.max(3, Math.floor(spacing * 0.17));
  return (x, y) => {
    const edge = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
    const xDistance = Math.abs((x % spacing) - Math.floor(spacing / 2));
    const yDistance = Math.abs((y % spacing) - Math.floor(spacing / 2));
    if (edge || (xDistance <= 1 && yDistance <= half) || (yDistance <= 1 && xDistance <= half)) {
      return foreground;
    }
    const at = Math.floor(x / spacing) + Math.floor(y / spacing);
    return at % 2 ? background : background.map(value => value + 8);
  };
}

function wedge(bounds, count) {
  const { width, height, background, strength } = bounds;
  return (x, y) => {
    if (y < height * 0.17 || y >= height * .83) return background;
    const cell = Math.min(count - 1, Math.floor(x * count / width));
    const value = Math.round(255 * strength * cell / (count - 1));
    return [value, value, value];
  };
}

function bars(bounds, count) {
  const { width, height, background, strength } = bounds;
  const palette = [[255, 255, 255], [255, 26, 35], [39, 255, 76], [45, 91, 255], [249, 198, 59],
    [63, 209, 239], [240, 87, 222], [25, 28, 29]];
  return (x, y) => {
    if (y < height / 6 || y >= height * 5 / 6) return background;
    const part = Math.floor(x * count / width);
    return palette[part % palette.length].map(value => Math.round(value * strength));
  };
}

export function examplePatterns() {
  return Object.entries(PATTERNS);
}

export function renderPattern({ type, width, height, spacing, strength, sections, ink }) {
  require(Object.hasOwn(PATTERNS, type), "Choose a test pattern.");
  require([width, height].every(value => Number.isInteger(value) && value >= 48 && value <= 1440),
    "Source width and height must be 48–1440 px.");
  require(Number.isInteger(spacing) && spacing >= 12 && spacing <= 240, "Set lattice spacing to 12–240 px.");
  require(Number.isFinite(strength) && strength >= 0 && strength <= 1, "Choose a level from 0 to 100 percent.");
  require(Number.isInteger(sections) && sections >= 2 && sections <= 16, "Use two to sixteen test sections.");
  require(typeof ink === "string" && /^#[\da-f]{6}$/i.test(ink), "Choose an RGB hex value.");
  const base = { width, height, strength, background: [13, 15, 19],
    foreground: ink.slice(1).match(/.{2}/g).map(item => Math.round(parseInt(item, 16) * strength)) };
  const renderer = { lattice: () => drawLattice(base, spacing), sweep: () => wedge(base, sections),
    stripes: () => bars(base, sections), flat: () => () => base.foreground }[type]();
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = (y * width + x) * 4;
      const [r, g, b] = renderer(x, y);
      data[pixel] = r;
      data[pixel + 1] = g;
      data[pixel + 2] = b;
      data[pixel + 3] = 255;
    }
  }
  return { data, width, height, name: PATTERNS[type] };
}
