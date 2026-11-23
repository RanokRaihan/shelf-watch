import { SegmentLinks } from "@/components/manage/segment-links";
import { OVERVIEW_RANGES, type OverviewRange } from "@/lib/validations/overview.validation";

// 7 or 30 days, as links so the range survives refresh and back.
export function OverviewRangeLinks({ range }: { range: OverviewRange }) {
  return (
    <SegmentLinks
      label="Time range"
      links={OVERVIEW_RANGES.map((option) => ({
        href: option === 7 ? "/manage" : `/manage?range=${option}`,
        label: `${option} days`,
        active: option === range,
      }))}
    />
  );
}
