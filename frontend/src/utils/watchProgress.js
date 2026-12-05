const HISTORY_KEY = 'tubepro_watch_history';
export const posKey = (id) => (id ? `tubepro_pos_${id}` : null);

export function getSavedWatchInfo(video) {
  if (!video?.id) return { sec: 0, pct: 0, finished: false };
  const raw = Number(localStorage.getItem(posKey(video.id)) || 0);
  const sec = Number.isFinite(raw) && raw > 0 ? raw : 0;
  const dur = Number(video?.duration || video?.duration_sec || 0);
  if (dur > 0 && sec > 0) {
    const pct = Math.min(100, Math.round((sec / dur) * 100));
    return { sec, pct, finished: pct >= 92 };
  }
  return { sec, pct: sec > 2 ? 35 : 0, finished: false };
}

export function recordLocalWatchHistory(video) {
  if (!video?.id) return;
  try {
    const current = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    const filtered = Array.isArray(current) ? current.filter((item) => String(item?.id) !== String(video.id)) : [];
    const updated = [{ ...video, watched_at: new Date().toISOString() }, ...filtered].slice(0, 40);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch (_) {}
}


