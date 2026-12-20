import React, { useEffect, useState } from 'react';
import { X, Type, Palette, Volume2, ShieldAlert, Check, Sun } from 'lucide-react';
import { ReaderSettings, ReaderTheme } from '../types/reader';
import { READER_THEMES, RECOMMENDED_FONTS } from '../utils/themes';
import { ttsEngine, VoiceOption } from '../utils/ttsEngine';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: ReaderSettings;
  onUpdateSettings: (partial: Partial<ReaderSettings>) => void;
  theme: ReaderTheme;
  systemFonts: string[];
}

const BOSS_KEY_PRESETS = ['Alt+Q', 'Alt+W', 'Ctrl+Shift+H', 'F9'];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  theme,
  systemFonts,
}) => {
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [bossKeyMsg, setBossKeyMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    const loadVoices = () => setVoices(ttsEngine.getAvailableVoices());
    loadVoices();
    window.speechSynthesis?.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis?.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [open]);

  if (!open) return null;

  const handleBossKeyChange = async (key: string) => {
    setBossKeyMsg('');
    const res = await window.electronAPI?.setBossKey(key);
    if (res && !res.ok) {
      setBossKeyMsg(res.error || '快捷鍵註冊失敗');
      return;
    }
    onUpdateSettings({ bossKey: key });
    setBossKeyMsg(`已生效：按下 ${key} 即可秒隱藏／恢復`);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* 點擊背景關閉 */}
      <div
        className="absolute inset-0 bg-black/35 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      {/* 右側設定抽屜 */}
      <aside
        className="relative z-10 w-80 sm:w-96 h-full flex flex-col shadow-2xl border-l overflow-hidden"
        style={{
          backgroundColor: theme.panelBg,
          borderColor: theme.borderColor,
          color: theme.text,
          backdropFilter: 'blur(20px)',
        }}
      >
        {/* 標題列 */}
        <div
          className="px-5 py-4 flex items-center justify-between border-b shrink-0"
          style={{ borderColor: theme.borderColor }}
        >
          <span className="font-medium tracking-wider text-sm">排版與閱讀設定</span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-white/10 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 設定內容捲動區 */}
        <div className="flex-1 overflow-y-auto thin-scrollbar p-5 space-y-7 text-sm">
          {/* 1. 護眼主題 */}
          <section>
            <div className="flex items-center gap-2 mb-3 text-xs font-medium tracking-wider opacity-75">
              <Palette className="w-3.5 h-3.5" />
              護眼配色主題
            </div>
            <div className="grid grid-cols-5 gap-2">
              {READER_THEMES.map((t) => {
                const active = t.id === settings.themeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onUpdateSettings({ themeId: t.id })}
                    className="flex flex-col items-center gap-1.5 group"
                  >
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 shadow-sm"
                      style={{
                        backgroundColor: t.background,
                        border: active
                          ? `2px solid ${theme.accent}`
                          : `1px solid ${t.borderColor}`,
                      }}
                    >
                      {active ? (
                        <Check className="w-4 h-4" style={{ color: t.accent }} />
                      ) : (
                        <span className="font-serif text-xs" style={{ color: t.text }}>
                          文
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] opacity-80">{t.name.slice(0, 2)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 1.2 文字亮度調整（深淺主題皆可柔和降對比護眼） */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium tracking-wider opacity-75">
                <Sun className="w-3.5 h-3.5" />
                文字亮度
              </span>
              <span className="font-mono" style={{ color: theme.accent }}>
                {Math.round((settings.textBrightness ?? 1) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1.0}
              step={0.05}
              value={settings.textBrightness ?? 1}
              onChange={(e) => onUpdateSettings({ textBrightness: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '柔和 60%', value: 0.6 },
                { label: '適中 80%', value: 0.8 },
                { label: '標準 100%', value: 1.0 },
              ].map((preset) => {
                const active = Math.abs((settings.textBrightness ?? 1) - preset.value) < 0.01;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => onUpdateSettings({ textBrightness: preset.value })}
                    className="py-1.5 px-2 rounded-lg text-[11px] transition-all border"
                    style={{
                      backgroundColor: active
                        ? `${theme.accent}24`
                        : theme.isDark
                        ? 'rgba(255,255,255,0.04)'
                        : 'rgba(0,0,0,0.04)',
                      borderColor: active ? theme.accent : theme.borderColor,
                      color: active ? theme.accent : theme.text,
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 1.5 排版方向（預設直式，可切換橫式） */}
          <section>
            <div className="flex items-center gap-2 mb-3 text-xs font-medium tracking-wider opacity-75">
              <Type className="w-3.5 h-3.5" />
              排版方向
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'vertical' as const, label: '直式排版', desc: '由右至左（預設）' },
                { id: 'horizontal' as const, label: '橫式排版', desc: '由上至下' },
              ].map((dir) => {
                const active = settings.writingDirection === dir.id;
                return (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() => onUpdateSettings({ writingDirection: dir.id })}
                    className="py-2.5 px-3 rounded-xl text-left transition-all border"
                    style={{
                      backgroundColor: active
                        ? `${theme.accent}24`
                        : theme.isDark
                        ? 'rgba(255,255,255,0.04)'
                        : 'rgba(0,0,0,0.04)',
                      borderColor: active ? theme.accent : theme.borderColor,
                    }}
                  >
                    <div
                      className="text-xs font-medium"
                      style={{ color: active ? theme.accent : theme.text }}
                    >
                      {dir.label}
                    </div>
                    <div className="text-[11px] opacity-60 mt-0.5">{dir.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. 字型與排版參數 */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium tracking-wider opacity-75">
              <Type className="w-3.5 h-3.5" />
              字體與版面微調
            </div>

            {/* 字體選單 */}
            <div>
              <label className="block text-xs opacity-70 mb-1.5">閱讀字體</label>
              <select
                value={settings.fontFamily}
                onChange={(e) => onUpdateSettings({ fontFamily: e.target.value })}
                className="w-full px-3 py-2 rounded-lg text-xs outline-none border"
                style={{
                  backgroundColor: theme.isDark ? '#1F1F22' : '#FFFFFF',
                  borderColor: theme.borderColor,
                  color: theme.text,
                }}
              >
                <optgroup label="精選推薦字型">
                  {RECOMMENDED_FONTS.map((f) => (
                    <option key={f.label} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
                {systemFonts.length > 0 && (
                  <optgroup label="本機已安裝字體">
                    {systemFonts.map((fontName) => (
                      <option key={fontName} value={`"${fontName}", serif`}>
                        {fontName}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            {/* 字體大小 */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-75">字體大小</span>
                <span className="font-mono" style={{ color: theme.accent }}>
                  {settings.fontSize} px
                </span>
              </div>
              <input
                type="range"
                min={16}
                max={40}
                step={1}
                value={settings.fontSize}
                onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            {/* 行距 */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-75">行距（直行間距）</span>
                <span className="font-mono" style={{ color: theme.accent }}>
                  {settings.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={1.4}
                max={3.0}
                step={0.05}
                value={settings.lineHeight}
                onChange={(e) => onUpdateSettings({ lineHeight: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            {/* 字距 */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-75">字距</span>
                <span className="font-mono" style={{ color: theme.accent }}>
                  {settings.letterSpacing.toFixed(2)} em
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.35}
                step={0.02}
                value={settings.letterSpacing}
                onChange={(e) => onUpdateSettings({ letterSpacing: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            {/* 上下留白 */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-75">上下邊距</span>
                <span className="font-mono" style={{ color: theme.accent }}>
                  {settings.paddingY} px
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={4}
                value={settings.paddingY}
                onChange={(e) => onUpdateSettings({ paddingY: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            {/* 首行縮排 */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs opacity-75">段落首行縮排</span>
              <div className="flex gap-1.5">
                {[0, 1, 2].map((indent) => (
                  <button
                    key={indent}
                    type="button"
                    onClick={() => onUpdateSettings({ textIndent: indent })}
                    className="px-3 py-1 rounded-md text-xs transition-all"
                    style={{
                      backgroundColor:
                        settings.textIndent === indent
                          ? theme.accent
                          : theme.isDark
                          ? 'rgba(255,255,255,0.07)'
                          : 'rgba(0,0,0,0.06)',
                      color: settings.textIndent === indent ? '#1A1816' : theme.text,
                    }}
                  >
                    {indent === 0 ? '無' : `${indent} 字`}
                  </button>
                ))}
              </div>
            </div>

            {/* 進階直排開關 */}
            <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: theme.borderColor }}>
              {[
                {
                  label: '直排標點最佳化（轉換直式引號）',
                  checked: settings.verticalPunctuation,
                  onChange: (v: boolean) => onUpdateSettings({ verticalPunctuation: v }),
                },
                {
                  label: '兩位數數字縱中橫（如 24 橫排）',
                  checked: settings.tateChuYoko,
                  onChange: (v: boolean) => onUpdateSettings({ tateChuYoko: v }),
                },
                {
                  label: '顯示左上角進度標籤（0%）',
                  checked: settings.showProgressBadge,
                  onChange: (v: boolean) => onUpdateSettings({ showProgressBadge: v }),
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-center justify-between cursor-pointer text-xs"
                >
                  <span className="opacity-85">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* 3. 系統離線 TTS 語音設定 */}
          <section className="space-y-3 pt-4 border-t" style={{ borderColor: theme.borderColor }}>
            <div className="flex items-center gap-2 text-xs font-medium tracking-wider opacity-75">
              <Volume2 className="w-3.5 h-3.5" />
              系統語音朗讀（免費離線）
            </div>

            <div>
              <label className="block text-xs opacity-70 mb-1.5">選擇本機語音</label>
              <select
                value={settings.ttsVoiceURI}
                onChange={(e) => onUpdateSettings({ ttsVoiceURI: e.target.value })}
                className="w-full px-3 py-2 rounded-lg text-xs outline-none border"
                style={{
                  backgroundColor: theme.isDark ? '#1F1F22' : '#FFFFFF',
                  borderColor: theme.borderColor,
                  color: theme.text,
                }}
              >
                <option value="">自動優先選擇繁體中文語音</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-75">朗讀語速</span>
                <span className="font-mono" style={{ color: theme.accent }}>
                  {settings.ttsRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.0}
                step={0.05}
                value={settings.ttsRate}
                onChange={(e) => onUpdateSettings({ ttsRate: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>
          </section>

          {/* 4. 全域老闆鍵設定（僅電腦 Electron 版顯示） */}
          {Boolean(window.electronAPI) && (
            <section className="space-y-3 pt-4 border-t" style={{ borderColor: theme.borderColor }}>
              <div className="flex items-center gap-2 text-xs font-medium tracking-wider opacity-75">
                <ShieldAlert className="w-3.5 h-3.5" />
                老闆鍵（一鍵隱藏並靜音朗讀）
              </div>
              <p className="text-[11px] leading-relaxed opacity-65">
                按下快捷鍵會瞬間將視窗隱藏至右下角系統匣，並自動停止語音朗讀；再按一次即刻恢復閱讀。
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOSS_KEY_PRESETS.map((key) => {
                  const active = settings.bossKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleBossKeyChange(key)}
                      className="py-2 px-3 rounded-lg text-xs font-mono transition-all border"
                      style={{
                        backgroundColor: active
                          ? `${theme.accent}26`
                          : theme.isDark
                          ? 'rgba(255,255,255,0.04)'
                          : 'rgba(0,0,0,0.04)',
                        borderColor: active ? theme.accent : theme.borderColor,
                        color: active ? theme.accent : theme.text,
                      }}
                    >
                      {key}
                    </button>
                  );
                })}
              </div>
              {bossKeyMsg && (
                <p className="text-[11px]" style={{ color: theme.accent }}>
                  {bossKeyMsg}
                </p>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
};
