import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Chapter, ReaderSettings, ReaderTheme } from '../types/reader';
import { convertText, optimizeVerticalPunctuation } from '../utils/textProcessor';

interface VerticalReaderProps {
  rawParagraphs: string[];
  chapters: Chapter[];
  currentChapterIndex: number;
  /** 若由上層指定跳轉至特定段落或章節末頁 */
  jumpTarget: {
    paragraphIndex?: number;
    toEnd?: boolean;
    scrollRatio?: number;
    nonce: number;
  } | null;
  settings: ReaderSettings;
  theme: ReaderTheme;
  progress: number;
  ttsParagraphIndex: number | null;
  onChapterChange: (nextIndex: number, toEnd?: boolean) => void;
  onProgressUpdate: (
    overallProgress: number,
    visibleParagraphIndex: number,
    chapterScrollRatio: number
  ) => void;
  onToggleControls: () => void;
  onDoubleClickParagraph: (paragraphIndex: number) => void;
}

/** 將獨立的兩位數數字包成縱中橫 <span>（僅直式模式套用） */
function renderParagraphContent(
  text: string,
  tateChuYoko: boolean,
  isVertical: boolean
): React.ReactNode {
  if (!isVertical || !tateChuYoko) return text;
  const parts = text.split(/(?<![0-9])([0-9]{2})(?![0-9])/g);
  if (parts.length === 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <span key={idx} className="tcy">
        {part}
      </span>
    ) : (
      part
    )
  );
}

/** 判斷觸控滑動與邊界狀態的記錄結構 */
interface TouchStartState {
  x: number;
  y: number;
  startedAtStart: boolean;
  startedAtEnd: boolean;
}

export const VerticalReader: React.FC<VerticalReaderProps> = ({
  rawParagraphs,
  chapters,
  currentChapterIndex,
  jumpTarget,
  settings,
  theme,
  progress,
  ttsParagraphIndex,
  onChapterChange,
  onProgressUpdate,
  onToggleControls,
  onDoubleClickParagraph,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef<number>(0);
  const chapterSwitchLockRef = useRef<number>(0);
  const touchStartRef = useRef<TouchStartState | null>(null);
  const edgeWheelAccumRef = useRef<{ dir: 'prev' | 'next' | null; amount: number; lastTime: number }>({
    dir: null,
    amount: 0,
    lastTime: 0,
  });

  const isVertical = settings.writingDirection !== 'horizontal';
  const textBrightness = Math.min(1, Math.max(0.3, settings.textBrightness ?? 1));
  const chapter = chapters[currentChapterIndex] || chapters[0];

  // 僅取出目前章節的段落進行即時簡繁與標點處理（大檔零卡頓）
  const displayParagraphs = useMemo(() => {
    if (!chapter) return [];
    const list: { globalIndex: number; text: string; isHeading: boolean }[] = [];
    for (let i = chapter.startParagraphIndex; i < chapter.endParagraphIndex; i++) {
      const raw = rawParagraphs[i] ?? '';
      const converted = optimizeVerticalPunctuation(
        convertText(raw, settings.convertMode),
        isVertical && settings.verticalPunctuation
      );
      list.push({
        globalIndex: i,
        text: converted,
        isHeading: i === chapter.startParagraphIndex && chapters.length > 1,
      });
    }
    return list;
  }, [
    chapter,
    rawParagraphs,
    settings.convertMode,
    settings.verticalPunctuation,
    isVertical,
    chapters.length,
  ]);

  // 跨瀏覽器精準取得捲動邊界狀態（容錯 24px 避免高解析度螢幕與 subpixel 誤差卡住）
  const getScrollMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      return { maxScroll: 0, offset: 0, atStart: true, atEnd: true };
    }
    if (isVertical) {
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const offset = Math.min(maxScroll, Math.abs(el.scrollLeft));
      return {
        maxScroll,
        offset,
        atStart: maxScroll <= 2 || offset <= 24,
        atEnd: maxScroll <= 2 || offset >= maxScroll - 24,
      };
    }
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    const offset = Math.min(maxScroll, Math.max(0, el.scrollTop));
    return {
      maxScroll,
      offset,
      atStart: maxScroll <= 2 || offset <= 24,
      atEnd: maxScroll <= 2 || offset >= maxScroll - 24,
    };
  }, [isVertical]);

  // 帶冷卻保護的安全章節切換，避免連續滑動時一次連跳兩章
  const safeChapterChange = useCallback(
    (nextIndex: number, toEnd = false) => {
      const now = Date.now();
      if (now - chapterSwitchLockRef.current < 320) return;
      if (nextIndex < 0 || nextIndex >= chapters.length) return;
      chapterSwitchLockRef.current = now;
      edgeWheelAccumRef.current = { dir: null, amount: 0, lastTime: 0 };
      onChapterChange(nextIndex, toEnd);
    },
    [chapters.length, onChapterChange]
  );

  // 計算翻頁步長（直式對齊直行寬度、橫式對齊橫行高度，避免切字）
  const getPageStep = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return 600;
    const lineSpan = settings.fontSize * settings.lineHeight;
    if (isVertical) {
      const usable = Math.max(lineSpan, el.clientWidth - settings.paddingX * 2);
      const colsPerPage = Math.max(1, Math.floor(usable / lineSpan));
      return colsPerPage * lineSpan;
    }
    const usable = Math.max(lineSpan, el.clientHeight - settings.paddingY * 2);
    const rowsPerPage = Math.max(1, Math.floor(usable / lineSpan));
    return rowsPerPage * lineSpan;
  }, [
    isVertical,
    settings.fontSize,
    settings.lineHeight,
    settings.paddingX,
    settings.paddingY,
  ]);

  // 翻至下一頁（直式向左、橫式向下）
  const goNextPage = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { maxScroll, offset, atEnd } = getScrollMetrics();

    if (atEnd) {
      if (currentChapterIndex < chapters.length - 1) {
        safeChapterChange(currentChapterIndex + 1, false);
      }
      return;
    }

    const nextOffset = Math.min(maxScroll, offset + getPageStep());
    if (isVertical) {
      el.scrollTo({ left: -nextOffset, behavior: 'smooth' });
    } else {
      el.scrollTo({ top: nextOffset, behavior: 'smooth' });
    }
  }, [isVertical, currentChapterIndex, chapters.length, getPageStep, getScrollMetrics, safeChapterChange]);

  // 回到上一頁（直式向右、橫式向上）
  const goPrevPage = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { offset, atStart } = getScrollMetrics();

    if (atStart) {
      if (currentChapterIndex > 0) {
        safeChapterChange(currentChapterIndex - 1, true);
      }
      return;
    }

    const prevOffset = Math.max(0, offset - getPageStep());
    if (isVertical) {
      el.scrollTo({ left: -prevOffset, behavior: 'smooth' });
    } else {
      el.scrollTo({ top: prevOffset, behavior: 'smooth' });
    }
  }, [isVertical, currentChapterIndex, getPageStep, getScrollMetrics, safeChapterChange]);

  // 處理章節切換、指定段落跳轉或直／橫式切換後的定位
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const applyPosition = () => {
      if (jumpTarget?.paragraphIndex !== undefined) {
        const targetEl = el.querySelector(
          `[data-pidx="${jumpTarget.paragraphIndex}"]`
        ) as HTMLElement | null;
        if (targetEl) {
          targetEl.scrollIntoView(
            isVertical
              ? { behavior: 'auto', inline: 'center' }
              : { behavior: 'auto', block: 'center' }
          );
          return;
        }
      }

      if (isVertical) {
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        if (jumpTarget?.toEnd) {
          el.scrollTo({ left: -maxScroll, top: 0, behavior: 'auto' });
        } else if (jumpTarget?.scrollRatio && jumpTarget.scrollRatio > 0) {
          el.scrollTo({
            left: -Math.round(maxScroll * jumpTarget.scrollRatio),
            top: 0,
            behavior: 'auto',
          });
        } else {
          el.scrollTo({ left: 0, top: 0, behavior: 'auto' });
        }
      } else {
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        if (jumpTarget?.toEnd) {
          el.scrollTo({ left: 0, top: maxScroll, behavior: 'auto' });
        } else if (jumpTarget?.scrollRatio && jumpTarget.scrollRatio > 0) {
          el.scrollTo({
            left: 0,
            top: Math.round(maxScroll * jumpTarget.scrollRatio),
            behavior: 'auto',
          });
        } else {
          el.scrollTo({ left: 0, top: 0, behavior: 'auto' });
        }
      }
    };

    const raf1 = requestAnimationFrame(() => {
      applyPosition();
    });
    // 部分手機瀏覽器在首幀尚未完成版面寬高計算，再補一次微延遲定位確保不偏位
    const raf2 = jumpTarget?.toEnd ? requestAnimationFrame(() => setTimeout(applyPosition, 40)) : null;

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [currentChapterIndex, jumpTarget, isVertical]);

  // TTS 朗讀段落跟隨自動捲動
  useEffect(() => {
    if (ttsParagraphIndex === null) return;
    const el = scrollRef.current;
    if (!el) return;
    const targetEl = el.querySelector(
      `[data-pidx="${ttsParagraphIndex}"]`
    ) as HTMLElement | null;
    if (targetEl) {
      targetEl.scrollIntoView(
        isVertical
          ? { behavior: 'smooth', inline: 'center' }
          : { behavior: 'smooth', block: 'center' }
      );
    }
  }, [ttsParagraphIndex, isVertical]);

  // 監聽捲動並即時計算全書進度
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !chapter || rawParagraphs.length === 0) return;

    const { maxScroll, offset } = getScrollMetrics();
    const ratio = maxScroll > 0 ? offset / maxScroll : 0;

    const chapterLen = Math.max(
      1,
      chapter.endParagraphIndex - chapter.startParagraphIndex
    );
    const estimatedPIdx = Math.min(
      chapter.endParagraphIndex - 1,
      chapter.startParagraphIndex + Math.floor(ratio * chapterLen)
    );
    const overall =
      rawParagraphs.length <= 1
        ? 0
        : (estimatedPIdx / Math.max(1, rawParagraphs.length - 1)) * 100;

    onProgressUpdate(overall, estimatedPIdx, ratio);
  }, [chapter, rawParagraphs.length, getScrollMetrics, onProgressUpdate]);

  // 監聽鍵盤翻頁（自動適配直式與橫式方向感）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (isVertical) {
        if (e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === ' ') {
          e.preventDefault();
          goNextPage();
        } else if (e.key === 'ArrowRight' || e.key === 'PageUp') {
          e.preventDefault();
          goPrevPage();
        }
      } else {
        if (
          e.key === 'ArrowRight' ||
          e.key === 'ArrowDown' ||
          e.key === 'PageDown' ||
          e.key === ' '
        ) {
          e.preventDefault();
          goNextPage();
        } else if (
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowUp' ||
          e.key === 'PageUp'
        ) {
          e.preventDefault();
          goPrevPage();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVertical, goNextPage, goPrevPage]);

  // 輔助函式：連續捲動模式下偵測邊界滾輪推力，達到門檻即切換章節
  const tryEdgeWheelSwitch = (direction: 'prev' | 'next', deltaMagnitude: number) => {
    const now = Date.now();
    const acc = edgeWheelAccumRef.current;
    if (acc.dir !== direction || now - acc.lastTime > 650) {
      acc.dir = direction;
      acc.amount = 0;
    }
    acc.lastTime = now;
    acc.amount += Math.abs(deltaMagnitude);

    if (acc.amount >= 90) {
      if (direction === 'next' && currentChapterIndex < chapters.length - 1) {
        safeChapterChange(currentChapterIndex + 1, false);
      } else if (direction === 'prev' && currentChapterIndex > 0) {
        safeChapterChange(currentChapterIndex - 1, true);
      }
    }
  };

  // 監聽滑鼠滾輪（分頁與連續捲動模式皆支援跨章節切換）
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;

    if (isVertical) {
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      if (delta === 0) return;

      if (settings.readingMode === 'paginated') {
        e.preventDefault();
        const now = Date.now();
        if (now - wheelLockRef.current < 210) return;
        wheelLockRef.current = now;
        if (delta > 0) goNextPage();
        else goPrevPage();
      } else {
        e.preventDefault();
        const { atStart, atEnd } = getScrollMetrics();
        if (delta > 0 && atEnd) {
          tryEdgeWheelSwitch('next', delta);
        } else if (delta < 0 && atStart) {
          tryEdgeWheelSwitch('prev', delta);
        } else {
          el.scrollLeft -= delta * 1.15;
        }
      }
    } else {
      if (e.deltaY === 0) return;
      if (settings.readingMode === 'paginated') {
        e.preventDefault();
        const now = Date.now();
        if (now - wheelLockRef.current < 210) return;
        wheelLockRef.current = now;
        if (e.deltaY > 0) goNextPage();
        else goPrevPage();
      } else {
        const { atStart, atEnd } = getScrollMetrics();
        if (e.deltaY > 0 && atEnd) {
          tryEdgeWheelSwitch('next', e.deltaY);
        } else if (e.deltaY < 0 && atStart) {
          tryEdgeWheelSwitch('prev', e.deltaY);
        }
      }
    }
  };

  // 點擊畫面區域翻頁或呼出控制列
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const selection = window.getSelection()?.toString();
    if (selection && selection.trim().length > 0) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;

    if (relX < 0.24) {
      if (isVertical) goNextPage();
      else goPrevPage();
    } else if (relX > 0.76) {
      if (isVertical) goPrevPage();
      else goNextPage();
    } else {
      onToggleControls();
    }
  };

  // 手機觸控滑動翻頁（分頁與連續捲動模式皆支援跨章節切換）
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const { atStart, atEnd } = getScrollMetrics();
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      startedAtStart: atStart,
      startedAtEnd: atEnd,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || e.changedTouches.length !== 1) return;
    touchStartRef.current = null;

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    const isPaginated = settings.readingMode === 'paginated';
    const edgeThreshold = 38;
    const pageThreshold = 40;

    if (isVertical) {
      // 忽略純垂直誤觸
      if (absX < edgeThreshold || absX < absY * 1.1) return;

      // 直式由右至左：手指往右滑 (dx > 0) = 往左前進下一頁／下一章
      if (dx > 0) {
        if (start.startedAtEnd) {
          if (currentChapterIndex < chapters.length - 1) {
            safeChapterChange(currentChapterIndex + 1, false);
          }
        } else if (isPaginated && absX >= pageThreshold) {
          goNextPage();
        }
      } else {
        // 手指往左滑 (dx < 0) = 往右退回上一頁／上一章
        if (start.startedAtStart) {
          if (currentChapterIndex > 0) {
            safeChapterChange(currentChapterIndex - 1, true);
          }
        } else if (isPaginated && absX >= pageThreshold) {
          goPrevPage();
        }
      }
    } else {
      // 橫式閱讀：同時支援手機上下滑動與左右滑動
      const horizontalSwipe = absX >= edgeThreshold && absX >= absY * 1.1;
      const verticalSwipe = absY >= edgeThreshold && absY >= absX * 1.1;

      const isForwardSwipe = (verticalSwipe && dy < 0) || (horizontalSwipe && dx < 0);
      const isBackwardSwipe = (verticalSwipe && dy > 0) || (horizontalSwipe && dx > 0);

      if (isForwardSwipe) {
        if (start.startedAtEnd) {
          if (currentChapterIndex < chapters.length - 1) {
            safeChapterChange(currentChapterIndex + 1, false);
          }
        } else if (isPaginated && (absY >= pageThreshold || absX >= pageThreshold)) {
          goNextPage();
        }
      } else if (isBackwardSwipe) {
        if (start.startedAtStart) {
          if (currentChapterIndex > 0) {
            safeChapterChange(currentChapterIndex - 1, true);
          }
        } else if (isPaginated && (absY >= pageThreshold || absX >= pageThreshold)) {
          goPrevPage();
        }
      }
    }
  };

  const hasPrevChapter = currentChapterIndex > 0;
  const hasNextChapter = currentChapterIndex < chapters.length - 1;

  return (
    <div
      className="relative w-full h-full overflow-hidden transition-colors duration-300"
      style={{ backgroundColor: theme.background, color: theme.text }}
    >
      {/* 左上角極簡進度標籤 */}
      {settings.showProgressBadge && (
        <div
          className="fixed top-2 left-2 z-30 px-2 py-0.5 text-xs font-mono font-medium rounded-sm shadow-sm pointer-events-none select-none transition-all duration-300"
          style={{
            backgroundColor: theme.badgeBg,
            color: theme.badgeText,
            opacity: Math.max(0.45, textBrightness),
          }}
        >
          {Math.round(progress)}%
        </div>
      )}

      {/* 核心直式／橫式閱讀捲動畫布 */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onWheel={handleWheel}
        onClick={handleStageClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`${
          isVertical
            ? 'vertical-stage overflow-x-auto overflow-y-hidden'
            : 'horizontal-stage overflow-y-auto overflow-x-hidden'
        } hide-scrollbar w-full h-full cursor-default`}
        style={{
          fontFamily: settings.fontFamily,
          fontSize: `${settings.fontSize}px`,
          lineHeight: settings.lineHeight,
          letterSpacing: `${settings.letterSpacing}em`,
          paddingTop: `${settings.paddingY}px`,
          paddingBottom: `${settings.paddingY}px`,
          paddingLeft: `min(${settings.paddingX}px, 7vw)`,
          paddingRight: `min(${settings.paddingX}px, 7vw)`,
          overscrollBehavior: 'contain',
        }}
      >
        <div className={isVertical ? 'contents' : 'max-w-4xl mx-auto'}>
          {displayParagraphs.map((p) => {
            const isTtsActive = ttsParagraphIndex === p.globalIndex;
            return (
              <p
                key={p.globalIndex}
                data-pidx={p.globalIndex}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onDoubleClickParagraph(p.globalIndex);
                }}
                className={`m-0 ${
                  p.isHeading ? 'font-semibold tracking-[0.2em]' : ''
                } ${isTtsActive ? 'tts-active-paragraph' : ''}`}
                style={{
                  textIndent: p.isHeading ? '0em' : `${settings.textIndent}em`,
                  marginLeft: isVertical
                    ? p.isHeading
                      ? '1.6em'
                      : '0.45em'
                    : undefined,
                  marginBottom: !isVertical
                    ? p.isHeading
                      ? '1.4em'
                      : '0.75em'
                    : undefined,
                  color: p.isHeading ? theme.accent : theme.text,
                  opacity: textBrightness,
                }}
              >
                {renderParagraphContent(p.text, settings.tateChuYoko, isVertical)}
              </p>
            );
          })}

          {/* 章節結尾互動導覽（支援直接點擊跳轉，也支援繼續滑動自動換章） */}
          <div
            className={`${
              isVertical ? 'h-full px-8' : 'w-full py-14'
            } flex items-center justify-center gap-4 select-none`}
          >
            {hasNextChapter ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  safeChapterChange(currentChapterIndex + 1, false);
                }}
                className={`${
                  isVertical ? 'py-6 px-3.5' : 'px-6 py-3'
                } rounded-full text-sm tracking-[0.25em] border transition-all duration-200 hover:opacity-100 active:scale-95 opacity-75`}
                style={{
                  borderColor: theme.accent,
                  color: theme.accent,
                  backgroundColor: `${theme.accent}14`,
                }}
              >
                {isVertical ? '下一章（繼續往右滑）' : '下一章（繼續滑動）'}
              </button>
            ) : (
              <div
                className="text-sm tracking-[0.3em] opacity-40"
                style={{ color: theme.mutedText }}
              >
                — 全書完 —
              </div>
            )}

            {hasPrevChapter && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  safeChapterChange(currentChapterIndex - 1, true);
                }}
                className={`${
                  isVertical ? 'py-4 px-3' : 'px-4 py-2'
                } rounded-full text-xs tracking-[0.2em] border transition-all duration-200 hover:opacity-90 active:scale-95 opacity-45`}
                style={{
                  borderColor: theme.borderColor,
                  color: theme.mutedText,
                }}
              >
                上一章
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
