import { cn } from "@/lib/utils";

// Server-rendered bar charts in theme tokens; no chart library and no client JS.

export type BarListItem = { key: string; label: string; value: number; title: string };

/** Horizontal bars: label, bar, value. One series, so no legend. */
export function BarList({ items, caption }: { items: BarListItem[]; caption: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <>
      <ul className="flex flex-col gap-2" aria-hidden="true">
        {items.map((item) => (
          <li key={item.key} title={item.title} className="flex items-center gap-3">
            <span className="w-10 shrink-0 text-sm text-muted-foreground">{item.label}</span>
            <span className="flex h-3 flex-1 items-center">
              {item.value > 0 ? (
                <span
                  className="h-full rounded-r-[4px] bg-primary"
                  style={{ width: `${(item.value / max) * 100}%` }}
                />
              ) : (
                <span className="h-px w-full bg-border" />
              )}
            </span>
            <span className="w-6 shrink-0 text-right text-sm font-medium tabular-nums">
              {item.value}
            </span>
          </li>
        ))}
      </ul>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {items.map((item) => (
            <tr key={item.key}>
              <th scope="row">{item.title}</th>
              <td>{item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export type ColumnSeries = { key: string; label: string; className: string };

export type ColumnItem = { key: string; label: string; title: string; values: number[] };

/** Stacked columns, first series at the bottom, with a legend and first, middle and last day labels. */
export function StackedColumns({
  series,
  items,
  caption,
}: {
  series: ColumnSeries[];
  items: ColumnItem[];
  caption: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.values.reduce((sum, v) => sum + v, 0)));
  const labelAt = new Set([0, Math.floor((items.length - 1) / 2), items.length - 1]);

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" aria-hidden="true">
        {series.map((entry) => (
          <li key={entry.key} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-[2px]", entry.className)} />
            {entry.label}
          </li>
        ))}
      </ul>
      <div className="flex h-32 items-end gap-0.5 border-b" aria-hidden="true">
        {items.map((item) => {
          const total = item.values.reduce((sum, v) => sum + v, 0);
          return (
            <div
              key={item.key}
              title={item.title}
              className="flex h-full flex-1 flex-col-reverse hover:bg-muted/50"
            >
              <div
                className="flex flex-col-reverse gap-0.5 overflow-hidden rounded-t-[4px]"
                style={{ height: `${(total / max) * 100}%` }}
              >
                {item.values.map((value, i) =>
                  value > 0 ? (
                    <span
                      key={series[i].key}
                      className={series[i].className}
                      style={{ flexGrow: value, flexBasis: 0 }}
                    />
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-muted-foreground" aria-hidden="true">
        {[...labelAt].map((i) => (
          <span key={items[i].key}>{items[i].label}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {series.map((entry) => (
              <th key={entry.key} scope="col">
                {entry.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.key}>
              <th scope="row">{item.label}</th>
              {item.values.map((value, i) => (
                <td key={series[i].key}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
