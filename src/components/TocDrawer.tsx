import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, List, Bookmark as BookmarkIcon, Search, Trash2, LocateFixed } from 'lucide-react';
import { Bookmark, Chapter, ConvertMode, ReaderTheme } from '../types/reader';
import { convertText } from '../utils/textProcessor';

interface TocDrawerProps {
  open: boolean;
  initialTab?: 'toc' | 'bookmarks' | 'search';
  onClose: () => void;
  chapters: Chapter[];
  currentChapterIndex: number;
  bookmarks: Bookmark[];
  rawParagraphs: string[];
  convertMode: ConvertMode;
  theme: ReaderTheme;
  onJumpToChapter: (chapterIndex: number) => void;
  onJumpToParagraph: (paragraphIndex: number) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
}

export const TocDrawer: React.FC<TocDrawerProps> = ({
  open,
  initialTab = 'toc',
  onClose,
  chapters,
  currentChapterIndex,
  bookmarks,
  rawParagraphs,
  convertMode,
  theme,
  onJumpToChapter,
  onJumpToParagraph,
  onDeleteBookmark,
}) => {
  const [activeTab, setActiveTab] = useState<'toc' | 'bookmarks' | 'search'>(initialTab);
  const [query, setQuery] = useState('');
  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const activeChapterRef = useRef<HTMLButtonElement | null>(null);
  const activeBookmarkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [open, initialTab]);

  // 找出屬於目前章節或最接近目前閱讀位置的書籤
  const currentChapter = chapters[currentChapterIndex];
  const activeBookmarkId = useMemo(() => {
    if (!currentChapter || bookmarks.length === 0) return null;
    const inChapter = bookmarks.find(
      (bm) =>
        bm.paragraphIndex >= currentChapter.startParagraphIndex &&
        bm.paragraphIndex < currentChapter.endParagraphIndex
    );
    if (inChapter) return inChapter.id;
    // 若當前章節沒有剛好對應的書籤，找出段落距離最接近的一筆
    let closest = bookmarks[0];
    let minDist = Math.abs(closest.paragraphIndex - currentChapter.startParagraphIndex);
    for (const bm of bookmarks) {
      const dist = Math.abs(bm.paragraphIndex - currentChapter.startParagraphIndex);
      if (dist < minDist) {
        minDist = dist;
        closest = bm;
      }
    }
    return closest.id;
  }, [bookmarks, currentChapter]);

  // 打開抽屜或切換分頁時，自動定位捲動至目前閱讀中的章節／書籤
  useEffect(() => {
    if (!open) return;
    const scrollToCurrent = () => {
      if (activeTab === 'toc' && activeChapterRef.current) {
        activeChapterRef.current.scrollIntoView({ behavior: 'auto', block: 'center' });
      } else if (activeTab === 'bookmarks' && activeBookmarkRef.current) {
        activeBookmarkRef.current.scrollIntoView({ behavior: 'auto', block: 'center' });
      }
    };
    const raf = requestAnimationFrame(scrollToCurrent);
    return () => cancelAnimationFrame(raf);
  }, [open, activeTab, currentChapterIndex, activeBookmarkId]);

  const handleLocateCurrent = () => {
    if (activeTab === 'toc' && activeChapterRef.current) {
      activeChapterRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (activeTab === 'bookmarks' && activeBookmarkRef.current) {
      activeBookmarkRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // 全文搜尋（最多顯示 80 筆以確保流暢）
  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q || activeTab !== 'search') return [];
    const results: { paragraphIndex: number; text: string; chapterTitle: string }[] = [];
    for (let i = 0; i < rawParagraphs.length; i++) {
      const converted = convertText(rawParagraphs[i], convertMode);
      if (converted.includes(q) || rawParagraphs[i].includes(q)) {
        const ch =
          chapters.find(
            (c) => i >= c.startParagraphIndex && i < c.endParagraphIndex
          ) || chapters[0];
        results.push({
          paragraphIndex: i,
          text: converted,
          chapterTitle: ch ? convertText(ch.title, convertMode) : '',
        });
        if (results.length >= 80) break;
      }
    }
    return results;
  }, [query, activeTab, rawParagraphs, convertMode, chapters]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-start">
      <div
        className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside
        className="relative z-10 w-80 sm:w-96 h-full flex flex-col shadow-2xl border-r"
        style={{
          backgroundColor: theme.panelBg,
          borderColor: theme.borderColor,
          color: theme.text,
          backdropFilter: 'blur(20px)',
        }}
      >
        {/* 分頁標籤列 */}
        <div
          className="px-4 pt-3 pb-2 flex items-center justify-between border-b shrink-0"
          style={{ borderColor: theme.borderColor }}
        >
          <div className="flex items-center gap-1">
            {[
              { id: 'toc', label: '目錄', icon: List },
              { id: 'bookmarks', label: `書籤 (${bookmarks.length})`, icon: BookmarkIcon },
              { id: 'search', label: '搜尋', icon: Search },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as 'toc' | 'bookmarks' | 'search')}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all"
                  style={{
                    backgroundColor: isActive ? `${theme.accent}24` : 'transparent',
                    color: isActive ? theme.accent : theme.mutedText,
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            {(activeTab === 'toc' || (activeTab === 'bookmarks' && bookmarks.length > 0)) && (
              <button
                type="button"
                onClick={handleLocateCurrent}
                title="定位到目前閱讀位置"
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-white/10"
              >
                <LocateFixed className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 分頁內容 */}
        <div
          ref={listContainerRef}
          className="flex-1 overflow-y-auto thin-scrollbar p-3"
        >
          {activeTab === 'toc' && (
            <div className="space-y-1">
              {chapters.map((ch, idx) => {
                const isCurrent = idx === currentChapterIndex;
                return (
                  <button
                    key={ch.id}
                    ref={isCurrent ? activeChapterRef : null}
                    type="button"
                    onClick={() => {
                      onJumpToChapter(idx);
                      onClose();
                    }}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg text-sm transition-all flex items-center justify-between"
                    style={{
                      backgroundColor: isCurrent ? `${theme.accent}20` : 'transparent',
                      color: isCurrent ? theme.accent : theme.text,
                    }}
                  >
                    <span className="truncate font-serif">
                      {convertText(ch.title, convertMode)}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] shrink-0 ml-2 px-1.5 py-0.5 rounded bg-amber-500/20">
                        閱讀中
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'bookmarks' && (
            <div className="space-y-2">
              {bookmarks.length === 0 ? (
                <p className="text-center text-xs py-12 opacity-60">
                  尚未加入書籤，閱讀時可點擊上方書籤圖示收藏目前位置
                </p>
              ) : (
                bookmarks.map((bm) => {
                  const isCurrentBm = bm.id === activeBookmarkId;
                  return (
                    <div
                      key={bm.id}
                      ref={isCurrentBm ? activeBookmarkRef : null}
                      onClick={() => {
                        onJumpToParagraph(bm.paragraphIndex);
                        onClose();
                      }}
                      className="p-3 rounded-xl border cursor-pointer group transition-all hover:border-amber-500/40"
                      style={{
                        borderColor: isCurrentBm ? theme.accent : theme.borderColor,
                        backgroundColor: isCurrentBm
                          ? `${theme.accent}18`
                          : theme.isDark
                          ? 'rgba(255,255,255,0.03)'
                          : 'rgba(0,0,0,0.03)',
                      }}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium truncate" style={{ color: theme.accent }}>
                            {convertText(bm.chapterTitle, convertMode)}
                          </span>
                          {isCurrentBm && (
                            <span className="text-[10px] shrink-0 px-1.5 py-0.5 rounded bg-amber-500/20" style={{ color: theme.accent }}>
                              目前位置
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteBookmark(bm.id);
                          }}
                          className="opacity-0 group-hover:opacity-80 hover:!opacity-100 hover:text-red-400 p-1 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs opacity-80 line-clamp-2 leading-relaxed font-serif">
                        {convertText(bm.excerpt, convertMode)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="輸入關鍵字搜尋全書..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl text-sm outline-none border"
                  style={{
                    backgroundColor: theme.isDark
                      ? 'rgba(255,255,255,0.06)'
                      : 'rgba(0,0,0,0.05)',
                    borderColor: theme.borderColor,
                    color: theme.text,
                  }}
                />
              </div>

              {query.trim() && (
                <p className="text-[11px] opacity-60 px-1">
                  找到 {searchResults.length} 筆相符段落
                  {searchResults.length >= 80 ? '（顯示前 80 筆）' : ''}
                </p>
              )}

              <div className="space-y-2">
                {searchResults.map((res) => (
                  <button
                    key={res.paragraphIndex}
                    type="button"
                    onClick={() => {
                      onJumpToParagraph(res.paragraphIndex);
                      onClose();
                    }}
                    className="w-full text-left p-3 rounded-xl border transition-all hover:border-amber-500/40"
                    style={{
                      borderColor: theme.borderColor,
                      backgroundColor: theme.isDark
                        ? 'rgba(255,255,255,0.03)'
                        : 'rgba(0,0,0,0.03)',
                    }}
                  >
                    <div className="text-[11px] mb-1" style={{ color: theme.accent }}>
                      {res.chapterTitle}
                    </div>
                    <p className="text-xs opacity-85 line-clamp-2 leading-relaxed font-serif">
                      {res.text}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
