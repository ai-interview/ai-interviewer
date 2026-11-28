"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { formatTime } from "@/lib/format";
import { TARGET_EYE_CONTACT } from "@/lib/gaze/config";
import {
  bucketTrack,
  chooseBucketMs,
  summarizeGaze,
  type GazeBucket,
  type GazeTrack,
  type TrackState,
} from "@/lib/gaze/summarize";

type ChartState = Exclude<TrackState, "untracked">;

// Bottom to top. Camera sits on the baseline so the height of the brightest
// band reads directly as eye contact over time.
const STACK: ChartState[] = ["camera", "screen", "away", "no_face"];

// One-hue ordinal ramp (brightest = camera), validated against the #18181b
// card surface; no face is a neutral gray outside the ramp.
const COLORS: Record<ChartState, string> = {
  camera: "#6da7ec",
  screen: "#2a78d6",
  away: "#184f95",
  no_face: "#52525b",
};

const LABELS: Record<ChartState, string> = {
  camera: "Camera",
  screen: "Screen",
  away: "Away",
  no_face: "No face",
};

const PLOT_HEIGHT = 112;
// Room above the plot so the top axis label isn't clipped.
const PAD_TOP = 6;
const Y_AXIS_WIDTH = 32;
const X_AXIS_HEIGHT = 18;
const ANSWER_LABEL_HEIGHT = 16;
const MAX_BAR_WIDTH = 24;
const GAP = 2;
const ANSWER_GAP = 10;
const RADIUS = 4;

function pct(share: number) {
  return `${Math.round(share * 100)}%`;
}

function seconds(ms: number) {
  if (ms === 0) return "–";
  return ms < 60_000 ? `${Math.round(ms / 1000)}s` : formatTime(ms);
}

/** Share of a bucket's length in each state (untracked is left empty). */
function bucketShares(bucket: GazeBucket) {
  const length = bucket.end - bucket.start || 1;
  return Object.fromEntries(
    STACK.map((state) => [state, bucket.ms[state] / length]),
  ) as Record<ChartState, number>;
}

/** A rect with rounded top corners and a square base. */
function topRoundedRect(x: number, y: number, w: number, h: number) {
  const r = Math.min(RADIUS, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Eye contact results for one or more recordings: headline stats, a stacked
 * column chart of where the user looked over time, and a table view. Pass a
 * whole session's tracks to see answers side by side.
 */
export function EyeContactReport({
  tracks,
  labels,
}: {
  tracks: GazeTrack[];
  labels?: string[];
}) {
  const summary = useMemo(() => summarizeGaze(tracks), [tracks]);
  const share = summary.share;

  return (
    <div className="space-y-4 rounded-2xl bg-[#18181b] p-4 text-sm text-zinc-100 ring-1 ring-black/5 sm:p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-xs font-medium text-zinc-400">
          Eye contact
          {summary.answers > 1 ? ` · ${summary.answers} answers` : ""}
        </h3>
        <span className="text-xs text-zinc-500 tabular-nums">
          {formatTime(summary.durationMs)}
        </span>
      </div>

      {share ? (
        <>
          <div className="flex items-end gap-3">
            <span className="text-4xl leading-none font-semibold text-zinc-50">
              {pct(share.camera)}
            </span>
            <span className="pb-0.5 text-xs text-zinc-400">
              looking at the camera
              <br />
              {TARGET_EYE_CONTACT
                ? `Target ${pct(TARGET_EYE_CONTACT.min)}–${pct(TARGET_EYE_CONTACT.max)}`
                : "Target TBD"}
            </span>
          </div>

          <dl className="grid grid-cols-3 gap-2">
            <Stat label="Look-aways (2s+)" value={String(summary.lookAways)} />
            <Stat
              label="Longest look-away"
              value={seconds(summary.longestLookAwayMs)}
            />
            <Stat
              label="Longest eye contact"
              value={seconds(summary.longestEyeContactMs)}
            />
          </dl>

          <GazeChart tracks={tracks} labels={labels} />

          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-300">
            {STACK.map((state) => (
              <li key={state} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: COLORS[state] }}
                  aria-hidden
                />
                {LABELS[state]}
                <span className="text-zinc-500">{pct(share[state])}</span>
              </li>
            ))}
          </ul>

          {summary.ms.untracked >= 1000 && (
            <p className="text-xs text-zinc-500">
              The camera was off for {seconds(summary.ms.untracked)}.
            </p>
          )}

          <ReportTable tracks={tracks} labels={labels} />
        </>
      ) : (
        <p className="text-zinc-400">
          The camera was off, so there&apos;s no eye contact data for this
          answer.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/[0.03] px-2 py-1.5">
      <dt className="text-[11px] leading-tight text-zinc-500">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold text-zinc-100">{value}</dd>
    </div>
  );
}

type Column = {
  x: number;
  answer: number;
  bucket: GazeBucket;
  shares: Record<ChartState, number>;
};

function GazeChart({
  tracks,
  labels,
}: {
  tracks: GazeTrack[];
  labels?: string[];
}) {
  const [containerRef, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const multiple = tracks.length > 1;

  const layout = useMemo(() => {
    const bucketMs = chooseBucketMs(tracks);
    const perAnswer = tracks.map((track) => bucketTrack(track, bucketMs));
    const columnCount = perAnswer.reduce((sum, b) => sum + b.length, 0);
    const plotWidth = Math.max(
      0,
      width - Y_AXIS_WIDTH - ANSWER_GAP * (tracks.length - 1),
    );
    const slot = columnCount ? plotWidth / columnCount : 0;
    const barWidth = Math.max(2, Math.min(MAX_BAR_WIDTH, slot - GAP));

    const columns: Column[] = [];
    const answers: { start: number; end: number; durationMs: number }[] = [];
    let x = Y_AXIS_WIDTH;
    perAnswer.forEach((buckets, answer) => {
      const start = x;
      for (const bucket of buckets) {
        columns.push({
          x: x + (slot - barWidth) / 2,
          answer,
          bucket,
          shares: bucketShares(bucket),
        });
        x += slot;
      }
      answers.push({ start, end: x, durationMs: tracks[answer].durationMs });
      x += ANSWER_GAP;
    });
    return { bucketMs, columns, answers, barWidth, slot };
  }, [tracks, width]);

  const height =
    PAD_TOP +
    PLOT_HEIGHT +
    X_AXIS_HEIGHT +
    (multiple ? ANSWER_LABEL_HEIGHT : 0);
  const y = (share: number) => PLOT_HEIGHT * (1 - share);
  const activeColumn = active !== null ? layout.columns[active] : null;

  const onKeyDown = (event: KeyboardEvent) => {
    const last = layout.columns.length - 1;
    if (event.key === "ArrowRight") {
      setActive((i) => Math.min(last, (i ?? -1) + 1));
    } else if (event.key === "ArrowLeft") {
      setActive((i) => Math.max(0, (i ?? 1) - 1));
    } else if (event.key === "Escape") {
      setActive(null);
    } else {
      return;
    }
    event.preventDefault();
  };

  return (
    <div ref={containerRef} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          className="block overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
          role="img"
          aria-label={`Where you looked over time, in ${layout.bucketMs / 1000}-second slices. Use the left and right arrow keys to read each slice.`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((i) => i ?? 0)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          <g transform={`translate(0 ${PAD_TOP})`}>
            {[0, 0.5, 1].map((tick) => (
              <g key={tick}>
                <line
                  x1={Y_AXIS_WIDTH}
                  x2={width}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={tick === 0 ? "#3f3f46" : "#27272a"}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={Y_AXIS_WIDTH - 6}
                  y={y(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-zinc-500 text-[10px] tabular-nums"
                >
                  {pct(tick)}
                </text>
              </g>
            ))}

            {TARGET_EYE_CONTACT && (
              <rect
                x={Y_AXIS_WIDTH}
                width={width - Y_AXIS_WIDTH}
                y={y(TARGET_EYE_CONTACT.max)}
                height={y(TARGET_EYE_CONTACT.min) - y(TARGET_EYE_CONTACT.max)}
                fill="#ffffff"
                opacity={0.06}
              />
            )}

            {activeColumn && (
              // Marker under the selected column (the bar fills its slot, so
              // a background highlight would be hidden).
              <rect
                x={activeColumn.x}
                y={PLOT_HEIGHT + 2}
                width={layout.barWidth}
                height={2}
                rx={1}
                fill="#e4e4e7"
              />
            )}

            {layout.columns.map((column, i) => (
              <ColumnMarks key={i} column={column} width={layout.barWidth} />
            ))}

            {layout.answers.map((answer, i) => (
              <g key={i} className="fill-zinc-500 text-[10px] tabular-nums">
                <text x={answer.start} y={PLOT_HEIGHT + 13}>
                  0:00
                </text>
                <text x={answer.end} y={PLOT_HEIGHT + 13} textAnchor="end">
                  {formatTime(answer.durationMs)}
                </text>
                {multiple && (
                  <text
                    x={(answer.start + answer.end) / 2}
                    y={PLOT_HEIGHT + X_AXIS_HEIGHT + 11}
                    textAnchor="middle"
                    className="fill-zinc-400"
                  >
                    {labels?.[i] ?? `Answer ${i + 1}`}
                  </text>
                )}
              </g>
            ))}

            {/* Hit targets: the full slot height and width, bigger than the bar. */}
            {layout.columns.map((column, i) => (
              <rect
                key={i}
                x={column.x - (layout.slot - layout.barWidth) / 2}
                y={0}
                width={layout.slot}
                height={PLOT_HEIGHT}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
              />
            ))}
          </g>
        </svg>
      )}

      {activeColumn && (
        <Tooltip
          column={activeColumn}
          left={activeColumn.x + layout.barWidth / 2}
          containerWidth={width}
          answerLabel={
            multiple
              ? `${labels?.[activeColumn.answer] ?? `Answer ${activeColumn.answer + 1}`} · `
              : ""
          }
        />
      )}
    </div>
  );
}

function ColumnMarks({ column, width }: { column: Column; width: number }) {
  const visible = STACK.filter(
    (state) => column.shares[state] * PLOT_HEIGHT >= 1,
  );
  // Stack from the baseline up: each segment's top is the running total.
  const segments = visible.map((state, i) => {
    const below = visible
      .slice(0, i)
      .reduce((sum, s) => sum + column.shares[s] * PLOT_HEIGHT, 0);
    const h = column.shares[state] * PLOT_HEIGHT;
    return { state, top: PLOT_HEIGHT - below - h, h };
  });

  return (
    <g>
      {segments.map(({ state, top, h }, i) => {
        const isTop = i === segments.length - 1;
        // 2px surface gap above every segment except the topmost.
        const segmentHeight = Math.max(0.5, isTop ? h : h - GAP);
        const segmentY = isTop ? top : top + GAP;
        return isTop ? (
          <path
            key={state}
            d={topRoundedRect(column.x, segmentY, width, segmentHeight)}
            fill={COLORS[state]}
          />
        ) : (
          <rect
            key={state}
            x={column.x}
            y={segmentY}
            width={width}
            height={segmentHeight}
            fill={COLORS[state]}
          />
        );
      })}
    </g>
  );
}

function Tooltip({
  column,
  left,
  containerWidth,
  answerLabel,
}: {
  column: Column;
  left: number;
  containerWidth: number;
  answerLabel: string;
}) {
  const TOOLTIP_WIDTH = 156;
  const clamped = Math.min(
    Math.max(left - TOOLTIP_WIDTH / 2, 0),
    containerWidth - TOOLTIP_WIDTH,
  );
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-lg bg-zinc-800 p-2 text-xs shadow-lg ring-1 ring-white/10"
      // Sits just above the chart so it never covers the hovered column.
      style={{
        left: clamped,
        top: -6,
        width: TOOLTIP_WIDTH,
        transform: "translateY(-100%)",
      }}
      role="status"
    >
      <div className="mb-1 whitespace-nowrap text-zinc-400 tabular-nums">
        {answerLabel}
        {formatTime(column.bucket.start)}–{formatTime(column.bucket.end)}
      </div>
      {STACK.filter((state) => column.shares[state] > 0).map((state) => (
        <div key={state} className="flex items-center gap-2">
          <span
            className="h-0.5 w-3 rounded-full"
            style={{ backgroundColor: COLORS[state] }}
            aria-hidden
          />
          <span className="font-semibold text-zinc-50 tabular-nums">
            {pct(column.shares[state])}
          </span>
          <span className="text-zinc-400">{LABELS[state]}</span>
        </div>
      ))}
      {column.bucket.ms.untracked > 0 && (
        <div className="mt-1 text-zinc-500">Camera off for part of this</div>
      )}
    </div>
  );
}

function ReportTable({
  tracks,
  labels,
}: {
  tracks: GazeTrack[];
  labels?: string[];
}) {
  const rows = tracks.map((track, i) => ({
    label: labels?.[i] ?? (tracks.length > 1 ? `#${i + 1}` : ""),
    summary: summarizeGaze([track]),
  }));
  if (tracks.length > 1) {
    rows.push({ label: "All", summary: summarizeGaze(tracks) });
  }

  return (
    <details className="text-xs text-zinc-400">
      <summary className="cursor-pointer select-none hover:text-zinc-200">
        Show as table
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-[11px] tabular-nums">
          <thead className="text-zinc-500">
            <tr>
              <th className="py-1 pr-2 text-left font-normal">
                {tracks.length > 1 ? "Answer" : ""}
              </th>
              <th className="py-1 pr-1.5 text-right font-normal">Time</th>
              {STACK.map((state) => (
                <th key={state} className="py-1 pr-1.5 text-right font-normal">
                  {LABELS[state]}
                </th>
              ))}
              <th className="py-1 text-right font-normal">Look-aways</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {rows.map(({ label, summary }) => (
              <tr key={label} className="border-t border-white/5">
                <td className="py-1 pr-2 whitespace-nowrap">{label}</td>
                <td className="py-1 pr-1.5 text-right">
                  {formatTime(summary.durationMs)}
                </td>
                {STACK.map((state) => (
                  <td key={state} className="py-1 pr-1.5 text-right">
                    {summary.share ? pct(summary.share[state]) : "–"}
                  </td>
                ))}
                <td className="py-1 text-right">{summary.lookAways}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
