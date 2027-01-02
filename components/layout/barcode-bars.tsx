// Alternating bar and gap widths for a decorative barcode.
const BARCODE_WIDTHS = [
  3, 2, 1, 1, 2, 1, 4, 1, 1, 3, 2, 2, 1, 1, 3, 1, 2, 4, 1, 1, 2, 3, 1, 2, 1, 1,
  4, 2, 1, 3, 1, 1, 2, 2, 3, 1, 1, 2, 1, 4, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 4,
  1, 2, 2, 1, 1, 3, 2, 1, 1, 2, 4, 1, 1, 3, 2, 1, 3, 1, 2, 1, 1, 4, 2, 2, 1, 1,
];

function buildBars() {
  const bars: { x: number; width: number }[] = [];
  let x = 0;
  BARCODE_WIDTHS.forEach((width, index) => {
    if (index % 2 === 0) bars.push({ x, width });
    x += width;
  });
  return { bars, total: x };
}

const barcode = buildBars();

export function BarcodeBars() {
  return (
    <svg
      className="size-full"
      viewBox={`0 0 ${barcode.total} 10`}
      preserveAspectRatio="none"
    >
      {barcode.bars.map((bar) => (
        <rect
          key={bar.x}
          x={bar.x}
          width={bar.width}
          height="10"
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
