import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookRecord, ConvertMode, LoadedBook, ReaderSettings } from './types/reader';
import { DEFAULT_SETTINGS, getThemeById } from './utils/themes';
import {
  convertText,
  parsePlainTextToBook,
  parseStructuredChaptersToBook,
} from './utils/textProcessor';
import { ttsEngine } from './utils/ttsEngine';
import {
  deleteWebBookContent,
  EMBEDDED_SAMPLE_BOOK,
  getWebBookContent,
  loadWebAppData,
  parseBrowserFile,
  saveWebAppData,
  saveWebBookContent,
  StoredBookPayload,
} from './utils/webStorage';
import { TitleBar } from './components/TitleBar';
import { Bookshelf } from './components/Bookshelf';
import { VerticalReader } from './components/VerticalReader';
import { ControlOverlay } from './components/ControlOverlay';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TocDrawer } from './components/TocDrawer';

const TTS_RATES = [0.8, 1.0, 1.25, 1.5, 1.8];

export default function App() {
  const isDesktop = Boolean(window.electronAPI);

  const [books, setBooks] = useState<BookRecord[]>([]);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [activeBook, setActiveBook] = useState<LoadedBook | null>(null);
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [jumpTarget, setJumpTarget] = useState<{
    paragraphIndex?: number;
    toEnd?: boolean;
    scrollRatio?: number;
    nonce: number;
  } | null>(null);

  const [controlsVisible, setControlsVisible] = useState(false);
  const [topHoverVisible, setTopHoverVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerState, setDrawerState] = useState<{
    open: boolean;
    tab: 'toc' | 'bookmarks' | 'search';
  }>({ open: false, tab: 'toc' });

  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isTtsPlaying, setIsTtsPlaying] = useState(false);
  const [ttsParagraphIndex, setTtsParagraphIndex] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dataLoadedRef = useRef(false);
  const currentParagraphRef = useRef(0);
  const currentProgressRef = useRef(0);
  const currentScrollRatioRef = useRef(0);

  const theme = useMemo(() => getThemeById(settings.themeId), [settings.themeId]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 2400);
  }, []);

  // 動態更新手機 PWA 狀態列 theme-color 配色
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.background);
  }, [theme.background]);

  // 初始化載入書櫃資料與設定（自動適配 Electron 桌面版與瀏覽器／手機 PWA）
  useEffect(() => {
    const api = window.electronAPI;
    if (api) {
      api.loadAppData().then((data) => {
        if (data.books) setBooks(data.books);
        if (data.settings) {
          setSettings((prev) => ({ ...prev, ...data.settings }));
        }
        dataLoadedRef.current = true;
      });

      api.getSystemFonts().then((fonts) => {
        if (fonts?.length) setSystemFonts(fonts);
      });

      const unsubBoss = api.onBossKeyTriggered(() => {
        ttsEngine.stop();
        setTtsParagraphIndex(null);
      });

      return () => {
        unsubBoss();
        ttsEngine.stop();
      };
    } else {
      const data = loadWebAppData();
      if (data.books) setBooks(data.books);
      if (data.settings) {
        setSettings((prev) => ({ ...prev, ...data.settings }));
      }
      dataLoadedRef.current = true;
      return () => ttsEngine.stop();
    }
  }, []);

  // 自動儲存書櫃與設定（防抖 400ms）
  useEffect(() => {
    if (!dataLoadedRef.current) return;
    const timer = setTimeout(() => {
      if (window.electronAPI) {
        window.electronAPI.saveAppData({ books, settings });
      } else {
        saveWebAppData({ books, settings });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [books, settings]);

  // 同步 TTS 設定
  useEffect(() => {
    ttsEngine.updateConfig(settings.ttsRate, settings.ttsVoiceURI);
  }, [settings.ttsRate, settings.ttsVoiceURI]);

  // 註冊 TTS 回呼：朗讀段落推進時同步切換章節與高亮
  useEffect(() => {
    ttsEngine.setCallbacks(
      (pIdx) => {
        setTtsParagraphIndex(pIdx);
        currentParagraphRef.current = pIdx;
        if (activeBook) {
          const chIdx = activeBook.chapters.findIndex(
            (c) => pIdx >= c.startParagraphIndex && pIdx < c.endParagraphIndex
          );
          if (chIdx !== -1 && chIdx !== currentChapterIndex) {
            setCurrentChapterIndex(chIdx);
          }
        }
      },
      (playing) => {
        setIsTtsPlaying(playing);
        if (!playing) setTtsParagraphIndex(null);
      }
    );
  }, [activeBook, currentChapterIndex]);

  // 共用載入書籍內容至閱讀畫布
  const mountLoadedBook = useCallback(
    (
      fileData: Omit<StoredBookPayload, 'id'>,
      filePathOrKey: string,
      existingRecord?: BookRecord,
      forcedId?: string
    ) => {
      ttsEngine.stop();
      const parsed = fileData.chapters?.length
        ? parseStructuredChaptersToBook(fileData.chapters)
        : parsePlainTextToBook(fileData.content);

      const totalChars = parsed.paragraphs.reduce((acc, p) => acc + p.length, 0);
      const now = Date.now();

      let record: BookRecord;
      if (existingRecord) {
        record = { ...existingRecord, lastReadAt: now, totalChars };
      } else {
        const found = books.find((b) => b.filePath === filePathOrKey);
        if (found) {
          record = { ...found, lastReadAt: now, totalChars };
        } else {
          record = {
            id: forcedId || `${now}-${Math.random().toString(36).slice(2, 8)}`,
            title: fileData.title,
            filePath: filePathOrKey,
            format: fileData.format,
            encoding: fileData.encoding,
            progress: 0,
            lastParagraphIndex: 0,
            scrollRatio: 0,
            totalChars,
            addedAt: now,
            lastReadAt: now,
            bookmarks: [],
          };
        }
      }

      setBooks((prev) => {
        const exists = prev.some((b) => b.id === record.id);
        return exists
          ? prev.map((b) => (b.id === record.id ? record : b))
          : [record, ...prev];
      });

      const targetP = Math.min(
        record.lastParagraphIndex || 0,
        Math.max(0, parsed.paragraphs.length - 1)
      );
      const chIdx = Math.max(
        0,
        parsed.chapters.findIndex(
          (c) => targetP >= c.startParagraphIndex && targetP < c.endParagraphIndex
        )
      );

      currentParagraphRef.current = targetP;
      currentProgressRef.current = record.progress || 0;
      currentScrollRatioRef.current = record.scrollRatio || 0;

      setActiveBook({
        record,
        rawParagraphs: parsed.paragraphs,
        chapters: parsed.chapters,
      });
      setCurrentChapterIndex(chIdx);
      setJumpTarget({
        scrollRatio: record.scrollRatio || 0,
        nonce: Date.now(),
      });
      setControlsVisible(false);

      showToast(`已載入《${record.title}》（編碼：${fileData.encoding}）`);
      return record;
    },
    [books, showToast]
  );

  // 電腦版：透過路徑開啟檔案
  const openBookByPath = useCallback(
    async (filePath: string, existingRecord?: BookRecord) => {
      const api = window.electronAPI;
      if (!api) return;
      try {
        const fileData = await api.readBookFile(filePath);
        mountLoadedBook(fileData, filePath, existingRecord);
      } catch (err) {
        showToast(`開啟檔案失敗：${String(err)}`);
      }
    },
    [mountLoadedBook, showToast]
  );

  // 手機／網頁版：開啟使用者挑選的 File 並寫入 IndexedDB 離線保存
  const openBrowserFile = useCallback(
    async (file: File) => {
      try {
        const parsedFile = await parseBrowserFile(file);
        const key = `web://${file.name}:${file.size}`;
        const existing = books.find((b) => b.filePath === key);
        const id = existing?.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        await saveWebBookContent({ id, ...parsedFile });
        mountLoadedBook(parsedFile, key, existing, id);
      } catch (err) {
        showToast(`讀取檔案失敗：${String(err)}`);
      }
    },
    [books, mountLoadedBook, showToast]
  );

  // 從書櫃點擊開啟書籍（雙模自動分流）
  const handleOpenBookFromShelf = useCallback(
    async (book: BookRecord) => {
      if (window.electronAPI) {
        await openBookByPath(book.filePath, book);
        return;
      }
      if (book.filePath === 'web://sample-book') {
        mountLoadedBook(EMBEDDED_SAMPLE_BOOK, 'web://sample-book', book, book.id);
        return;
      }
      const stored = await getWebBookContent(book.id);
      if (!stored) {
        showToast('找不到離線快取內容，請重新匯入此檔案');
        return;
      }
      mountLoadedBook(stored, book.filePath, book, book.id);
    },
    [openBookByPath, mountLoadedBook, showToast]
  );

  // 匯入檔案按鈕
  const handleImportFile = useCallback(async () => {
    if (window.electronAPI) {
      const res = await window.electronAPI.openFileDialog();
      if (res && !res.canceled && res.filePath) {
        await openBookByPath(res.filePath);
      }
    } else {
      fileInputRef.current?.click();
    }
  }, [openBookByPath]);

  // 開啟內建示範書
  const handleOpenSample = useCallback(async () => {
    if (window.electronAPI) {
      const samplePath = await window.electronAPI.getSampleBookPath();
      if (samplePath) {
        await openBookByPath(samplePath);
      }
    } else {
      mountLoadedBook(EMBEDDED_SAMPLE_BOOK, 'web://sample-book');
    }
  }, [openBookByPath, mountLoadedBook]);

  // 刪除書櫃書籍
  const handleDeleteBook = useCallback((id: string) => {
    setBooks((prev) => prev.filter((b) => b.id !== id));
    if (!window.electronAPI) {
      deleteWebBookContent(id).catch(() => {});
    }
  }, []);

  // 更新或移除書櫃書籍封面圖片
  const handleUpdateBookCover = useCallback(
    (id: string, coverImage: string | undefined) => {
      setBooks((prev) =>
        prev.map((b) => (b.id === id ? { ...b, coverImage } : b))
      );
      showToast(coverImage ? '已更新書籍封面' : '已移除自訂封面');
    },
    [showToast]
  );

  // 支援全視窗拖曳檔案開啟（電腦與網頁皆適用）
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setIsDraggingFile(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(false);
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        const first = files[0] as File & { path?: string };
        if (!/\.(txt|md|epub)$/i.test(first.name)) {
          showToast('請拖曳 .txt、.md 或 .epub 檔案');
          return;
        }
        if (window.electronAPI && first.path) {
          openBookByPath(first.path);
        } else {
          openBrowserFile(first);
        }
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [openBookByPath, openBrowserFile, showToast]);

  // 電腦版：滑鼠移到視窗最上方時自動浮現標題列（方便隨時關閉／縮放）
  useEffect(() => {
    if (!isDesktop) return;
    const onMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 14) {
        setTopHoverVisible(true);
      } else if (e.clientY > 48) {
        setTopHoverVisible(false);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    return () => window.removeEventListener('mousemove', onMouseMove);
  }, [isDesktop]);

  // 全域閱讀快捷鍵
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11' && window.electronAPI) {
        e.preventDefault();
        window.electronAPI.windowToggleFullscreen();
      } else if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (drawerState.open) setDrawerState((s) => ({ ...s, open: false }));
        else if (controlsVisible) setControlsVisible(false);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'f' && activeBook) {
        e.preventDefault();
        setDrawerState({ open: true, tab: 'search' });
      } else if (e.ctrlKey && e.key.toLowerCase() === 'b' && activeBook) {
        e.preventDefault();
        handleToggleBookmark();
      } else if (e.ctrlKey && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // 即時更新閱讀進度並同步至書櫃
  const handleProgressUpdate = useCallback(
    (overall: number, visiblePIdx: number, scrollRatio: number) => {
      currentProgressRef.current = overall;
      currentParagraphRef.current = visiblePIdx;
      currentScrollRatioRef.current = scrollRatio;

      setActiveBook((prev) => {
        if (!prev) return null;
        if (
          Math.abs(prev.record.progress - overall) < 0.2 &&
          prev.record.lastParagraphIndex === visiblePIdx
        ) {
          return prev;
        }
        const updatedRecord: BookRecord = {
          ...prev.record,
          progress: overall,
          lastParagraphIndex: visiblePIdx,
          scrollRatio,
          lastReadAt: Date.now(),
        };
        setBooks((list) =>
          list.map((b) => (b.id === updatedRecord.id ? updatedRecord : b))
        );
        return { ...prev, record: updatedRecord };
      });
    },
    []
  );

  // 切換章節
  const handleChapterChange = useCallback(
    (nextIndex: number, toEnd = false) => {
      if (!activeBook) return;
      const clamped = Math.max(
        0,
        Math.min(nextIndex, activeBook.chapters.length - 1)
      );
      setCurrentChapterIndex(clamped);
      setJumpTarget({ toEnd, nonce: Date.now() });
    },
    [activeBook]
  );

  // 跳轉至特定段落
  const handleJumpToParagraph = useCallback(
    (paragraphIndex: number) => {
      if (!activeBook) return;
      const chIdx = activeBook.chapters.findIndex(
        (c) =>
          paragraphIndex >= c.startParagraphIndex &&
          paragraphIndex < c.endParagraphIndex
      );
      if (chIdx !== -1) {
        setCurrentChapterIndex(chIdx);
        setJumpTarget({ paragraphIndex, nonce: Date.now() });
      }
    },
    [activeBook]
  );

  // 新增／移除書籤
  const handleToggleBookmark = useCallback(() => {
    if (!activeBook) return;
    const pIdx = currentParagraphRef.current;
    const exists = activeBook.record.bookmarks.find(
      (b) => Math.abs(b.paragraphIndex - pIdx) <= 2
    );

    let nextBookmarks;
    if (exists) {
      nextBookmarks = activeBook.record.bookmarks.filter((b) => b.id !== exists.id);
      showToast('已移除書籤');
    } else {
      const ch = activeBook.chapters[currentChapterIndex];
      const newBm = {
        id: `${Date.now()}`,
        paragraphIndex: pIdx,
        chapterTitle: ch?.title || '全文',
        excerpt: (activeBook.rawParagraphs[pIdx] || '').slice(0, 60),
        createdAt: Date.now(),
      };
      nextBookmarks = [newBm, ...activeBook.record.bookmarks];
      showToast('已加入書籤');
    }

    const updatedRecord = { ...activeBook.record, bookmarks: nextBookmarks };
    setActiveBook({ ...activeBook, record: updatedRecord });
    setBooks((list) =>
      list.map((b) => (b.id === updatedRecord.id ? updatedRecord : b))
    );
  }, [activeBook, currentChapterIndex, showToast]);

  const handleDeleteBookmark = useCallback(
    (bookmarkId: string) => {
      if (!activeBook) return;
      const updatedRecord = {
        ...activeBook.record,
        bookmarks: activeBook.record.bookmarks.filter((b) => b.id !== bookmarkId),
      };
      setActiveBook({ ...activeBook, record: updatedRecord });
      setBooks((list) =>
        list.map((b) => (b.id === updatedRecord.id ? updatedRecord : b))
      );
    },
    [activeBook]
  );

  // 切換簡繁轉換模式
  const handleCycleConvertMode = useCallback(() => {
    const order: ConvertMode[] = ['original', 's2tw', 'tw2s'];
    const labels: Record<ConvertMode, string> = {
      original: '已切換為：原文顯示',
      s2tw: '已轉換為：台灣繁體中文',
      tw2s: '已轉換為：簡體中文',
    };
    setSettings((prev) => {
      const next = order[(order.indexOf(prev.convertMode) + 1) % order.length];
      showToast(labels[next]);
      return { ...prev, convertMode: next };
    });
  }, [showToast]);

  // 啟動或停止離線語音朗讀
  const startTtsFrom = useCallback(
    (startIndex: number) => {
      if (!activeBook) return;
      const convertedAll = activeBook.rawParagraphs.map((p) =>
        convertText(p, settings.convertMode)
      );
      ttsEngine.updateConfig(settings.ttsRate, settings.ttsVoiceURI);
      ttsEngine.start(convertedAll, startIndex);
    },
    [activeBook, settings.convertMode, settings.ttsRate, settings.ttsVoiceURI]
  );

  const handleToggleTts = useCallback(() => {
    if (isTtsPlaying) {
      ttsEngine.stop();
      showToast('已停止語音朗讀');
    } else {
      startTtsFrom(currentParagraphRef.current);
      showToast('開始離線語音朗讀（雙擊任意段落可指定位置）');
    }
  }, [isTtsPlaying, startTtsFrom, showToast]);

  const handleCycleTtsRate = useCallback(() => {
    setSettings((prev) => {
      const idx = TTS_RATES.findIndex((r) => r >= prev.ttsRate - 0.01);
      const next = TTS_RATES[(idx + 1) % TTS_RATES.length];
      showToast(`朗讀語速：${next.toFixed(1)}x`);
      return { ...prev, ttsRate: next };
    });
  }, [showToast]);

  const currentChapter = activeBook?.chapters[currentChapterIndex];
  const isCurrentBookmarked = Boolean(
    activeBook?.record.bookmarks.some(
      (b) => Math.abs(b.paragraphIndex - currentParagraphRef.current) <= 2
    )
  );

  return (
    <div
      className="w-screen h-screen overflow-hidden relative select-none"
      style={{ backgroundColor: theme.background, color: theme.text }}
    >
      {/* 手機／瀏覽器模式專用的隱藏檔案選擇器 */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.md,.epub"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) openBrowserFile(file);
          e.target.value = '';
        }}
      />

      {/* 頂部無邊框標題列：僅於 Electron 電腦版顯示，閱讀時移至頂端或點擊中央浮現 */}
      {isDesktop && (
        <TitleBar
          theme={theme}
          title={activeBook ? activeBook.record.title : '墨韻直讀 — 桌面直式文字閱讀器'}
          bossKey={settings.bossKey}
          visible={
            !activeBook ||
            controlsVisible ||
            topHoverVisible ||
            settingsOpen ||
            drawerState.open
          }
          onToggleFullscreen={() => window.electronAPI?.windowToggleFullscreen()}
        />
      )}

      {/* 主畫面：書櫃 vs 直排閱讀器 */}
      {!activeBook ? (
        <Bookshelf
          books={books}
          theme={theme}
          isDraggingFile={isDraggingFile}
          onImportFile={handleImportFile}
          onOpenBook={handleOpenBookFromShelf}
          onDeleteBook={handleDeleteBook}
          onUpdateBookCover={handleUpdateBookCover}
          onOpenSample={handleOpenSample}
        />
      ) : (
        <>
          <VerticalReader
            rawParagraphs={activeBook.rawParagraphs}
            chapters={activeBook.chapters}
            currentChapterIndex={currentChapterIndex}
            jumpTarget={jumpTarget}
            settings={settings}
            theme={theme}
            progress={activeBook.record.progress}
            ttsParagraphIndex={ttsParagraphIndex}
            onChapterChange={handleChapterChange}
            onProgressUpdate={handleProgressUpdate}
            onToggleControls={() => setControlsVisible((v) => !v)}
            onDoubleClickParagraph={(pIdx) => {
              startTtsFrom(pIdx);
              showToast('從所選段落開始朗讀');
            }}
          />

          <ControlOverlay
            visible={controlsVisible}
            bookTitle={activeBook.record.title}
            chapterTitle={
              currentChapter
                ? convertText(currentChapter.title, settings.convertMode)
                : ''
            }
            chapterIndex={currentChapterIndex}
            totalChapters={activeBook.chapters.length}
            progress={activeBook.record.progress}
            settings={settings}
            theme={theme}
            isTtsPlaying={isTtsPlaying}
            isBookmarked={isCurrentBookmarked}
            onBackToShelf={() => {
              ttsEngine.stop();
              setActiveBook(null);
              setControlsVisible(false);
            }}
            onToggleBookmark={handleToggleBookmark}
            onOpenDrawer={(tab) => setDrawerState({ open: true, tab })}
            onOpenSettings={() => setSettingsOpen(true)}
            onCycleConvertMode={handleCycleConvertMode}
            onToggleReadingMode={() =>
              setSettings((prev) => {
                const next =
                  prev.readingMode === 'paginated' ? 'scroll' : 'paginated';
                showToast(
                  next === 'paginated' ? '已切換為：分頁翻頁模式' : '已切換為：橫向連續捲動模式'
                );
                return { ...prev, readingMode: next };
              })
            }
            onToggleTts={handleToggleTts}
            onCycleTtsRate={handleCycleTtsRate}
            onPrevChapter={() => handleChapterChange(currentChapterIndex - 1, false)}
            onNextChapter={() => handleChapterChange(currentChapterIndex + 1, false)}
          />

          <TocDrawer
            open={drawerState.open}
            initialTab={drawerState.tab}
            onClose={() => setDrawerState((s) => ({ ...s, open: false }))}
            chapters={activeBook.chapters}
            currentChapterIndex={currentChapterIndex}
            bookmarks={activeBook.record.bookmarks}
            rawParagraphs={activeBook.rawParagraphs}
            convertMode={settings.convertMode}
            theme={theme}
            onJumpToChapter={(idx) => handleChapterChange(idx, false)}
            onJumpToParagraph={handleJumpToParagraph}
            onDeleteBookmark={handleDeleteBookmark}
          />
        </>
      )}

      {/* 右側排版與設定抽屜 */}
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={(partial) =>
          setSettings((prev) => ({ ...prev, ...partial }))
        }
        theme={theme}
        systemFonts={systemFonts}
      />

      {/* 輕量浮動 Toast 提示 */}
      {toastMsg && (
        <div
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs shadow-xl border backdrop-blur-md transition-all pointer-events-none whitespace-nowrap"
          style={{
            backgroundColor: theme.panelBg,
            borderColor: theme.borderColor,
            color: theme.text,
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
