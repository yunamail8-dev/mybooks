import React, { useRef, useState } from 'react';
import {
  BookOpen,
  FolderOpen,
  Trash2,
  Sparkles,
  Clock,
  Upload,
  ImagePlus,
  ImageOff,
} from 'lucide-react';
import { BookRecord, ReaderTheme } from '../types/reader';

interface BookshelfProps {
  books: BookRecord[];
  theme: ReaderTheme;
  isDraggingFile: boolean;
  onImportFile: () => void;
  onOpenBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => void;
  onUpdateBookCover: (bookId: string, coverDataUrl: string | undefined) => void;
  onOpenSample: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '剛剛閱讀';
  if (min < 60) return `${min} 分鐘前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小時前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-TW');
}

/** 將上傳的封面圖片等比例壓縮為適合書卡的 JPEG DataURL，節省本機離線儲存空間 */
function compressCoverImage(file: File, maxWidth = 480, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('無法解析圖片格式'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.round(img.width * scale);
        const targetH = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const Bookshelf: React.FC<BookshelfProps> = ({
  books,
  theme,
  isDraggingFile,
  onImportFile,
  onOpenBook,
  onDeleteBook,
  onUpdateBookCover,
  onOpenSample,
}) => {
  const isDesktop = Boolean(window.electronAPI);
  const sortedBooks = [...books].sort((a, b) => b.lastReadAt - a.lastReadAt);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [targetBookId, setTargetBookId] = useState<string | null>(null);

  const handlePickCover = (e: React.MouseEvent, bookId: string) => {
    e.stopPropagation();
    setTargetBookId(bookId);
    coverInputRef.current?.click();
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !targetBookId) return;
    try {
      const dataUrl = await compressCoverImage(file);
      onUpdateBookCover(targetBookId, dataUrl);
    } catch {
      // 忽略單次圖片解析失敗
    } finally {
      setTargetBookId(null);
    }
  };

  return (
    <div
      className={`w-full h-full ${
        isDesktop ? 'pt-14' : 'pt-8'
      } pb-10 px-5 sm:px-8 md:px-14 overflow-y-auto thin-scrollbar relative transition-colors duration-300`}
      style={{ backgroundColor: theme.background, color: theme.text }}
    >
      {/* 隱藏的封面圖片選擇器 */}
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCoverFileChange}
      />

      {/* 拖曳檔案覆蓋提示 */}
      {isDraggingFile && (
        <div
          className="fixed inset-4 top-12 z-40 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-3 backdrop-blur-md transition-all"
          style={{
            borderColor: theme.accent,
            backgroundColor: theme.panelBg,
          }}
        >
          <Upload className="w-12 h-12 animate-bounce" style={{ color: theme.accent }} />
          <p className="text-lg font-medium tracking-wide">放開滑鼠即可匯入並直式閱讀</p>
          <p className="text-xs opacity-65">支援 .txt（自動防亂碼）、.epub、.md</p>
        </div>
      )}

      {/* 書櫃頂部標頭 */}
      <div className="max-w-6xl mx-auto">
        <div
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b"
          style={{ borderColor: theme.borderColor }}
        >
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <span
                className="text-xs tracking-[0.25em] uppercase px-2.5 py-0.5 rounded-full font-medium"
                style={{
                  backgroundColor: `${theme.accent}22`,
                  color: theme.accent,
                }}
              >
                InkVertical Studio
              </span>
            </div>
            <h1 className="text-3xl font-serif font-semibold tracking-wider">
              墨韻書閣
            </h1>
            <p className="text-sm mt-1.5" style={{ color: theme.mutedText }}>
              將 TXT、EPUB 或 Markdown 檔案拖曳至此，享受純粹護眼的中文直排體驗
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenSample}
              className="px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{
                backgroundColor: `${theme.accent}18`,
                color: theme.accent,
                border: `1px solid ${theme.accent}44`,
              }}
            >
              <Sparkles className="w-4 h-4" />
              體驗示範書
            </button>

            <button
              type="button"
              onClick={onImportFile}
              className="px-5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 shadow-lg transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{
                backgroundColor: theme.accent,
                color: '#1A1816',
              }}
            >
              <FolderOpen className="w-4 h-4" />
              開啟文字檔
            </button>
          </div>
        </div>

        {/* 書櫃空狀態 */}
        {sortedBooks.length === 0 ? (
          <div className="mt-20 flex flex-col items-center justify-center text-center max-w-md mx-auto">
            <div
              className="w-20 h-24 rounded-lg mb-6 flex items-center justify-center shadow-inner border"
              style={{
                backgroundColor: theme.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                borderColor: theme.borderColor,
              }}
            >
              <BookOpen className="w-8 h-8 opacity-50" style={{ color: theme.accent }} />
            </div>
            <h2 className="text-lg font-serif font-medium mb-2 tracking-wide">
              書架尚無典藏
            </h2>
            <p className="text-sm leading-relaxed mb-7" style={{ color: theme.mutedText }}>
              點擊上方「開啟文字檔」，或直接把電腦裡的 TXT／EPUB 小說拖進視窗。
              軟體會自動辨識 Big5／GBK／UTF-8 編碼，絕不亂碼。
            </p>
            <button
              type="button"
              onClick={onOpenSample}
              className="px-6 py-2.5 rounded-xl text-sm font-medium transition-all hover:opacity-90"
              style={{
                backgroundColor: theme.accent,
                color: '#1A1816',
              }}
            >
              立即試讀《蒼穹鏡影》直排示範
            </button>
          </div>
        ) : (
          /* 中式典雅書卡格線（支援滿版自訂封面圖片） */
          <div className="mt-9 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
            {sortedBooks.map((book) => {
              const hasCover = Boolean(book.coverImage);
              return (
                <div
                  key={book.id}
                  onClick={() => onOpenBook(book)}
                  className="group relative cursor-pointer rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 shadow-md hover:shadow-xl"
                  style={{
                    backgroundColor: theme.isDark
                      ? 'rgba(255,255,255,0.04)'
                      : 'rgba(0,0,0,0.035)',
                    border: `1px solid ${theme.borderColor}`,
                    aspectRatio: '2 / 3',
                    minHeight: '240px',
                  }}
                >
                  {/* 滿版封面背景圖片 */}
                  {hasCover && (
                    <>
                      <img
                        src={book.coverImage}
                        alt={book.title}
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      {/* 底部柔和漸層遮罩確保進度文字清晰可讀 */}
                      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/45 to-transparent pointer-events-none" />
                    </>
                  )}

                  {/* 頂部操作列：刪除、更換封面、移除封面、格式標籤 */}
                  <div className="relative z-10 flex items-start justify-between p-2.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteBook(book.id);
                        }}
                        title="從書櫃移除"
                        className="p-1.5 rounded-lg backdrop-blur-sm opacity-60 sm:opacity-0 group-hover:opacity-90 hover:!opacity-100 hover:bg-red-500/80 hover:text-white transition-all"
                        style={{
                          backgroundColor: hasCover ? 'rgba(0,0,0,0.45)' : 'transparent',
                          color: hasCover ? '#F4F4F4' : theme.text,
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handlePickCover(e, book.id)}
                        title={hasCover ? '更換封面圖片' : '加上封面圖片'}
                        className="p-1.5 rounded-lg backdrop-blur-sm opacity-60 sm:opacity-0 group-hover:opacity-90 hover:!opacity-100 transition-all"
                        style={{
                          backgroundColor: hasCover ? 'rgba(0,0,0,0.45)' : 'transparent',
                          color: hasCover ? '#F4F4F4' : theme.text,
                        }}
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                      </button>

                      {hasCover && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateBookCover(book.id, undefined);
                          }}
                          title="移除封面"
                          className="p-1.5 rounded-lg backdrop-blur-sm opacity-60 sm:opacity-0 group-hover:opacity-90 hover:!opacity-100 transition-all"
                          style={{
                            backgroundColor: 'rgba(0,0,0,0.45)',
                            color: '#F4F4F4',
                          }}
                        >
                          <ImageOff className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <span
                      className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded font-mono backdrop-blur-sm"
                      style={{
                        backgroundColor: hasCover
                          ? 'rgba(0,0,0,0.5)'
                          : theme.isDark
                          ? 'rgba(255,255,255,0.08)'
                          : 'rgba(0,0,0,0.07)',
                        color: hasCover ? '#E5E5E5' : theme.mutedText,
                      }}
                    >
                      {book.format}
                    </span>
                  </div>

                  {/* 無封面時顯示中央直排書名設計（仿傳統線裝書封） */}
                  {!hasCover && (
                    <div className="my-2 flex items-center justify-center flex-1 px-4">
                      <div
                        className="h-32 px-3 py-2 border-x flex items-center justify-center"
                        style={{ borderColor: `${theme.accent}40` }}
                      >
                        <h3
                          className="font-serif text-base font-medium tracking-[0.2em] max-h-28 overflow-hidden text-ellipsis"
                          style={{
                            writingMode: 'vertical-rl',
                            textOrientation: 'upright',
                          }}
                        >
                          {book.title}
                        </h3>
                      </div>
                    </div>
                  )}

                  {/* 底部閱讀進度與時間 */}
                  <div className="relative z-10 p-3.5 pt-2">
                    {hasCover && (
                      <div className="text-xs font-serif font-medium text-white/95 truncate mb-1 drop-shadow">
                        {book.title}
                      </div>
                    )}
                    <div
                      className="flex items-center justify-between text-[11px] mb-1.5"
                      style={{ color: hasCover ? 'rgba(255,255,255,0.8)' : theme.mutedText }}
                    >
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatRelativeTime(book.lastReadAt)}
                      </span>
                      <span
                        className="font-mono font-medium"
                        style={{ color: hasCover ? '#F5D0A9' : theme.accent }}
                      >
                        {Math.round(book.progress)}%
                      </span>
                    </div>
                    <div
                      className="w-full h-1 rounded-full overflow-hidden"
                      style={{
                        backgroundColor: hasCover
                          ? 'rgba(255,255,255,0.28)'
                          : theme.isDark
                          ? 'rgba(255,255,255,0.08)'
                          : 'rgba(0,0,0,0.08)',
                      }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, Math.max(0, book.progress))}%`,
                          backgroundColor: theme.accent,
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
