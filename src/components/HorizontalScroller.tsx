import React, { useRef, useState } from 'react';

interface HorizontalScrollerProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  showArrows?: boolean;
  ariaLabel?: string;
  scrollStep?: number;
}

/**
 * Clean arrow-free horizontal scroll container:
 * - Native touch swipe on mobile & tablet
 * - Mouse click-and-drag left/right panning on desktop & laptop
 * - Zero left/right chevron arrow clutter
 */
export const HorizontalScroller: React.FC<HorizontalScrollerProps> = ({
  children,
  className = '',
  innerClassName = '',
  ariaLabel,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const [dragging, setDragging] = useState(false);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
      return;
    }
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;

    dragState.current = {
      active: true,
      startX: e.pageX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const el = scrollerRef.current;
    if (!el) return;
    const dx = e.pageX - dragState.current.startX;
    if (Math.abs(dx) > 5) {
      dragState.current.moved = true;
    }
    el.scrollLeft = dragState.current.startScrollLeft - dx;
  };

  const stopDrag = () => {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    setDragging(false);
    window.setTimeout(() => {
      dragState.current.moved = false;
    }, 40);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragState.current.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;
    if (Math.abs(e.deltaX) > 0) return;
    if (e.shiftKey && Math.abs(e.deltaY) > 0) {
      el.scrollBy({ left: e.deltaY, behavior: 'smooth' });
    }
  };

  return (
    <div className={`relative min-w-0 max-w-full ${className}`}>
      <div
        ref={scrollerRef}
        role={ariaLabel ? 'region' : undefined}
        aria-label={ariaLabel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        onWheel={handleWheel}
        onClickCapture={handleClickCapture}
        className={`no-scrollbar min-w-0 max-w-full overflow-x-auto scroll-smooth overscroll-x-contain ${
          dragging ? 'cursor-grabbing select-none' : 'cursor-grab'
        } ${innerClassName}`}
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
      >
        {children}
      </div>
    </div>
  );
};
