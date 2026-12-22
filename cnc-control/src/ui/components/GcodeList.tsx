import { memo, useCallback, useEffect, useRef, type ReactNode } from "react";
import { VirtualList, type VirtualListHandle } from "./VirtualList";
import { useT } from "../i18n";

export const GCODE_ROW_HEIGHT = 22;

export interface GcodeListProps {
  lines: string[];
  /** 1-based line currently executing (0 = none). */
  currentLine: number;
  /** 1-based selected line. */
  selectedLine: number;
  onSelect?: (line: number) => void;
  onRunFrom?: (line: number) => void;
  follow?: boolean;
  fallbackHeight?: number;
  /** Lines with parse errors (1-based). */
  errorLines?: ReadonlySet<number>;
}

const TOKEN_RE = /(\([^)]*\)|;.*$)|([GgMm]\d+(?:\.\d+)?)|([XYZABCxyzabc]-?[\d.]+)|([IJKRijkr]-?[\d.]+)|([FSTfst]-?[\d.]+)|([NnPpQqLlHhDdEe]-?[\d.]+)/g;

/** Light-weight syntax highlighting of one G-code line. */
export function highlightLine(text: string) {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const cls = m[1]
      ? "tk-comment"
      : m[2]
        ? /^[Mm]/.test(m[2])
          ? "tk-m"
          : "tk-g"
        : m[3]
          ? "tk-axis"
          : m[4]
            ? "tk-arc"
            : m[5]
              ? "tk-fs"
              : "tk-other";
    out.push(
      <span key={k++} className={cls}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN_RE.lastIndex++;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const Row = memo(function Row({
  n,
  text,
  current,
  selected,
  error,
  onSelect,
  onRunFrom,
}: {
  n: number;
  text: string;
  current: boolean;
  selected: boolean;
  error: boolean;
  onSelect?: (n: number) => void;
  onRunFrom?: (n: number) => void;
}) {
  return (
    <div
      className={`gline${current ? " current" : ""}${selected ? " selected" : ""}${error ? " err" : ""}`}
      onClick={() => onSelect?.(n)}
      onDoubleClick={() => onRunFrom?.(n)}
      aria-current={current ? "step" : undefined}
      aria-selected={selected}
      data-line={n}
    >
      <span className="gnum">{n}</span>
      <span className="gtext">{highlightLine(text)}</span>
    </div>
  );
});

export function GcodeList({
  lines,
  currentLine,
  selectedLine,
  onSelect,
  onRunFrom,
  follow = true,
  fallbackHeight,
  errorLines,
}: GcodeListProps) {
  const t = useT();
  const list = useRef<VirtualListHandle>(null);
  const userScrollAt = useRef(0);

  const onUserScroll = useCallback(() => {
    userScrollAt.current = Date.now();
  }, []);

  useEffect(() => {
    if (!follow || currentLine <= 0) return;
    if (Date.now() - userScrollAt.current < 4000) return;
    list.current?.scrollToIndex(currentLine - 1, "center");
  }, [currentLine, follow]);

  useEffect(() => {
    list.current?.scrollToIndex(Math.max(0, selectedLine - 1), "auto");
  }, [selectedLine]);

  const renderRow = (i: number) => (
    <Row
      n={i + 1}
      text={lines[i]}
      current={i + 1 === currentLine}
      selected={i + 1 === selectedLine}
      error={!!errorLines?.has(i + 1)}
      onSelect={onSelect}
      onRunFrom={onRunFrom}
    />
  );

  return (
    <VirtualList
      ref={list}
      className="gcode-list"
      count={lines.length}
      rowHeight={GCODE_ROW_HEIGHT}
      renderRow={renderRow}
      fallbackHeight={fallbackHeight}
      ariaLabel={t("gcode.listing")}
      onUserScroll={onUserScroll}
    />
  );
}
