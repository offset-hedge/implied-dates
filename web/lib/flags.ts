// Plain-words explanations of quality flags, and the overall quality badge.

export const FLAG_TEXT: Record<string, string> = {
  mostly_capped:
    "More than half of the probability lies after the last date these markets cover. The implied date counts all of that as the cap date, so it is pulled toward the cap; the median says more.",
  stale: "At least one price used is more than 72 hours old, or today's fetch failed and earlier data is shown.",
  thin: "Low trading volume on this ladder (under 100,000 contracts or USDC in total). Prices can move on small trades.",
  wide: "At least one market had a bid–ask spread above $0.10, so its last trade price was used instead of the midpoint.",
  isotonic_adjusted:
    "The raw prices weren't consistent (a later deadline was priced below an earlier one), so they were smoothed into a non-decreasing curve.",
  buckets_not_exhaustive:
    "This bucket market has no 'after the last date' bucket, so the bucket prices were not rescaled to sum to 100%.",
  deadline_mismatch: "A venue's rules text no longer matches the reviewed deadline. Needs a human check.",
  fetch_failed: "Today's fetch failed for at least one venue; the last good data for that venue is shown.",
  primary_unavailable: "The usual headline venue had no usable prices today, so another venue supplies the headline.",
  venues_disagree: "The venues' implied dates differ by more than 30 days when compared at the same cap.",
  no_usable_ladder: "No venue had enough usable prices to compute a date.",
};

export type Quality = { level: "good" | "caution" | "review" | "stale"; label: string; icon: string };

const STALE = ["stale", "fetch_failed", "no_usable_ladder"];
const REVIEW = ["deadline_mismatch", "venues_disagree", "primary_unavailable"];
const CAUTION = ["thin", "wide", "mostly_capped", "buckets_not_exhaustive"];

export function quality(flags: string[] = []): Quality {
  if (flags.some((f) => STALE.includes(f))) return { level: "stale", label: "Stale", icon: "↻" };
  if (flags.some((f) => REVIEW.includes(f))) return { level: "review", label: "Review", icon: "?" };
  if (flags.some((f) => CAUTION.includes(f))) return { level: "caution", label: "Caution", icon: "!" };
  return { level: "good", label: "Good", icon: "✓" };
}

export const QUALITY_RANK = { good: 0, caution: 1, review: 2, stale: 3 } as const;
