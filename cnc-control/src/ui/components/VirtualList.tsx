import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface VirtualListHandle {
  scrollToIndex(index: number, align?: "center" | "start" | "auto"): void;
  isNearBottom(): boolean;
  scrollToBottom(): void;
}

export interface VirtualListProps {
  count: number;
  rowHeight: number;
  renderRow: (index: number) => ReactNode;
  overscan?: number;
  /** Height used before the container has been measured (e.g. in tests). */
  fallbackHeight?: number;
  className?: string;
  ariaLabel?: string;
  role?: string;
  onUserScroll?: () => void;
}

/**
 * Minimal fixed-row-height windowed list. Only rows within the viewport (+
 * overscan) are mounted, so it stays fast with hundreds of thousands of rows.
 */
export const VirtualList = forwardRef<VirtualListHandle, VirtualListProps>(function VirtualList(
  { count, rowHeight, renderRow, overscan = 8, fallbackHeight = 600, className, ariaLabel, role = "list", onUserScroll },
  ref,
) {
  const outer = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(fallbackHeight);
  const programmatic = useRef(false);

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight || fallbackHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallbackHeight]);

  const onScroll = useCallback(() => {
    const el = outer.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    if (programmatic.current) programmatic.current = false;
    else onUserScroll?.();
  }, [onUserScroll]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex(index, align = "auto") {
        const el = outer.current;
        if (!el) return;
        const h = el.clientHeight || height;
        const top = index * rowHeight;
        let target = el.scrollTop;
        if (align === "center") target = top - h / 2 + rowHeight / 2;
        else if (align === "start") target = top;
        else if (top < el.scrollTop) target = top;
        else if (top + rowHeight > el.scrollTop + h) target = top + rowHeight - h;
        target = Math.max(0, Math.min(target, count * rowHeight - h));
        if (Math.abs(target - el.scrollTop) > 0.5) {
          programmatic.current = true;
          el.scrollTop = target;
          setScrollTop(target);
        }
      },
      isNearBottom() {
        const el = outer.current;
        if (!el) return true;
        return el.scrollHeight - el.scrollTop - el.clientHeight < rowHeight * 2;
      },
      scrollToBottom() {
        const el = outer.current;
        if (!el) return;
        programmatic.current = true;
        el.scrollTop = el.scrollHeight;
        setScrollTop(el.scrollTop);
      },
    }),
    [count, rowHeight, height],
  );

  // Keep scrollTop state valid when the list shrinks.
  useEffect(() => {
    const max = Math.max(0, count * rowHeight - height);
    if (scrollTop > max) setScrollTop(max);
  }, [count, rowHeight, height, scrollTop]);

  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const last = Math.min(count, Math.ceil((scrollTop + height) / rowHeight) + overscan);
  const rows: ReactNode[] = [];
  for (let i = first; i < last; i++) {
    rows.push(
      <div key={i} role={role === "list" ? "listitem" : undefined} className="vrow" style={{ top: i * rowHeight, height: rowHeight }} data-index={i}>
        {renderRow(i)}
      </div>,
    );
  }

  return (
    <div ref={outer} className={`vlist ${className ?? ""}`} onScroll={onScroll} aria-label={ariaLabel} role={role} tabIndex={0}>
      <div className="vlist-inner" style={{ height: count * rowHeight }}>
        {rows}
      </div>
    </div>
  );
});
