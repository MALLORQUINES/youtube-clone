import React, { useState, useEffect, useRef } from 'react';
import Hls from 'hls.js';
import {
  Menu, Search, Upload, Home, PlaySquare, Clock, ThumbsUp,
  Share2, Maximize2, Minimize2, Tv, X, Send, MessageSquare, User, LogOut,
  Video, Trash2, CheckCircle, Loader2, Sparkles, Heart, SlidersHorizontal,
  History, RotateCcw, RefreshCw
} from 'lucide-react';

const API_URL = '/api';
const CATEGORIES = ['Todo', 'Tecnología', 'Gaming', 'Música', 'Programación', 'Directos', 'Ciencia'];

function Avatar({ name, color, url, size = 'w-9 h-9 text-sm' }) {
  if (url) {
    return <img src={url} alt={name} className={`${size} rounded-full object-cover shrink-0`} />;
  }
  return (
    <div style={{ backgroundColor: color || '#ef4444' }} className={`${size} rounded-full flex items-center justify-center font-bold text-white shrink-0`}>
      {(name || 'U')[0].toUpperCase()}
    </div>
  );
}

function getSavedWatchInfo(video) {
  if (!video?.id) return { sec: 0, pct: 0, finished: false };
  const raw = Number(localStorage.getItem(`tubepro_pos_${video.id}`) || 0);
  const sec = Number.isFinite(raw) && raw > 0 ? raw : 0;
  const dur = Number(video?.duration || video?.duration_sec || 0);
  if (dur > 0 && sec > 0) {
    const pct = Math.min(100, Math.round((sec / dur) * 100));
    return { sec, pct, finished: pct >= 92 };
  }
  return { sec, pct: sec > 2 ? 35 : 0, finished: false };
}

function recordLocalWatchHistory(video) {
  if (!video?.id) return;
  try {
    const key = 'tubepro_watch_history';
    const current = JSON.parse(localStorage.getItem(key) || '[]');
    const filtered = Array.isArray(current)
      ? current.filter((item) => String(item?.id) !== String(video.id))
      : [];
    const updated = [{ ...video, watched_at: new Date().toISOString() }, ...filtered].slice(0, 40);
    localStorage.setItem(key, JSON.stringify(updated));
  } catch (_) {}
}
function sortFeedVideos(videos, sortBy = 'recent') {
  const list = Array.isArray(videos) ? [...videos] : [];
  if (sortBy === 'views') {
    return list.sort((a, b) => (Number(b?.views) || 0) - (Number(a?.views) || 0));
  }
  if (sortBy === 'trending') {
    return list.sort((a, b) => {
      const scoreA = (Number(a?.views) || 0) * 0.7 + (Number(a?.likes) || 0) * 3;
      const scoreB = (Number(b?.views) || 0) * 0.7 + (Number(b?.likes) || 0) * 3;
      return scoreB - scoreA;
    });
  }
  return list.sort((a, b) => new Date(b?.created_at || 0) - new Date(a?.created_at || 0));
}

function getRecommendedVideos(videos, currentVideo, limit = 8) {
  if (!Array.isArray(videos) || !currentVideo) return [];
  const candidates = videos.filter((v) => String(v?.id) !== String(currentVideo?.id));
  const scored = candidates.map((v) => {
    let score = Number(v?.views) || 0;
    if (v?.category && currentVideo?.category && v.category === currentVideo.category) score += 5000;
    if (v?.channel_id && currentVideo?.channel_id && String(v.channel_id) === String(currentVideo.channel_id)) score += 3500;
    if (v?.user_id && currentVideo?.user_id && String(v.user_id) === String(currentVideo.user_id)) score += 3500;
    return { video: v, score };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.video);
}
function parseChapters(video) {
  if (Array.isArray(video?.chapters) && video.chapters.length > 0) return video.chapters;
  const desc = video?.description || '';
  const list = [];
  const re = /(?:^|\r?\n)\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+(.+)/g;
  let m;
  while ((m = re.exec(desc)) !== null) {
    const t = (m[1] ? Number(m[1]) : 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    const title = m[4].trim();
    if (title) list.push({ time: t, title });
  }
  return list.sort((a, b) => a.time - b.time);
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(r).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

function VideoPlayer({ video, theaterMode, onToggleTheater, isMini, onExpandMini, onCloseMini, onMinimize }) {
  const videoRef = useRef(null);
  const boxRef = useRef(null);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState('auto');
  const [nowSec, setNowSec] = useState(0);
  const [resumeSec, setResumeSec] = useState(null);

  const chapters = !isMini ? parseChapters(video) : [];
  const src = quality !== 'auto' && video?.qualities?.[quality] ? video.qualities[quality] : video?.hls_url;

  const goToTime = (sec) => {
    const v = videoRef.current;
    if (!v) return;
    const t = Math.max(0, Number(sec) || 0);
    v.currentTime = t;
    setNowSec(t);
    v.play().catch(() => {});
  };

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !src) return;
    const key = video?.id ? `tubepro_pos_${video.id}` : null;
    const saved = key ? Number(localStorage.getItem(key) || 0) : 0;
    let done = false;

    const applyPos = () => {
      if (done || !saved || saved <= 2) return;
      if (el.duration && isFinite(el.duration) && saved >= el.duration - 5) {
        if (key) localStorage.removeItem(key);
        return;
      }
      el.currentTime = saved;
      done = true;
      if (!isMini) {
        setResumeSec(saved);
        setTimeout(() => setResumeSec(null), 3500);
      }
    };

    let hls;
    if (Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(el);
      hls.on(Hls.Events.MANIFEST_PARSED, () => { applyPos(); el.play().catch(() => {}); });
    } else if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = src;
      el.addEventListener('loadedmetadata', applyPos, { once: true });
      el.play().catch(() => {});
    }

    const onMeta = () => applyPos();
    const onTick = () => {
      const cur = el.currentTime || 0;
      setNowSec(cur);
      if (key && cur > 2) localStorage.setItem(key, String(Math.floor(cur)));
    };
    const onEnd = () => { if (key) localStorage.removeItem(key); };

    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('timeupdate', onTick);
    el.addEventListener('ended', onEnd);

    return () => {
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('timeupdate', onTick);
      el.removeEventListener('ended', onEnd);
      if (hls) hls.destroy();
    };
  }, [src, video?.id, isMini]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (isMini) return;
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;
      const v = videoRef.current;
      if (!v) return;
      if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        v.paused ? v.play().catch(() => {}) : v.pause();
      } else if (e.key.toLowerCase() === 'j') {
        v.currentTime = Math.max(0, v.currentTime - 10);
      } else if (e.key.toLowerCase() === 'l') {
        v.currentTime = Math.min(v.duration || Infinity, v.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        v.currentTime = Math.max(0, v.currentTime - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        v.currentTime = Math.min(v.duration || Infinity, v.currentTime + 5);
      } else if (e.key.toLowerCase() === 'm') {
        v.muted = !v.muted;
      } else if (e.key.toLowerCase() === 'f') {
        const target = boxRef.current || v;
        if (!document.fullscreenElement && target.requestFullscreen) target.requestFullscreen().catch(() => {});
        else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } else if (e.key.toLowerCase() === 't' && onToggleTheater) {
        onToggleTheater();
      } else if (/^[0-9]$/.test(e.key) && v.duration && isFinite(v.duration)) {
        v.currentTime = v.duration * (Number(e.key) / 10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMini, onToggleTheater]);

  return (
    <div className="space-y-3">
      <div
        ref={boxRef}
        className={`relative bg-black group overflow-hidden select-none ${
          isMini
            ? 'w-80 rounded-xl shadow-2xl border border-zinc-700 bg-zinc-900'
            : theaterMode
              ? 'w-full h-[76vh] rounded-none'
              : 'w-full aspect-video rounded-2xl shadow-xl border border-zinc-800/80'
        }`}
      >
        <video ref={videoRef} poster={video?.thumbnail_url} controls className={`w-full object-contain bg-black ${isMini ? 'h-44' : 'h-full'}`} />

        {!isMini && resumeSec && (
          <div className="absolute bottom-14 left-4 bg-zinc-950/90 border border-zinc-700 text-zinc-200 text-xs px-3 py-1.5 rounded-lg flex items-center gap-3 shadow-lg">
            <span>Continuando desde <strong>{fmtTime(resumeSec)}</strong></span>
            <button type="button" onClick={() => { goToTime(0); setResumeSec(null); }} className="text-red-400 hover:underline font-medium">
              Desde el inicio
            </button>
          </div>
        )}

        {!isMini && (
          <div className="absolute top-3 right-3 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition">
            {video?.qualities && (
              <div className="flex items-center gap-1 bg-black/85 border border-zinc-700 rounded-lg px-2 py-1 text-xs">
                <SlidersHorizontal size={13} className="text-zinc-400" />
                <select value={quality} onChange={(e) => setQuality(e.target.value)} className="bg-transparent text-white outline-none cursor-pointer">
                  <option value="auto" className="bg-zinc-900">Auto (HLS)</option>
                  <option value="720p" className="bg-zinc-900">720p HD</option>
                  <option value="480p" className="bg-zinc-900">480p SD</option>
                </select>
              </div>
            )}
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} title="Velocidad" className="bg-black/85 text-xs text-white border border-zinc-700 rounded-lg px-2 py-1.5 outline-none cursor-pointer">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map(s => <option key={s} value={s} className="bg-zinc-900">{s}x</option>)}
            </select>
            <button type="button" onClick={onToggleTheater} title="Modo Cine (T)" className="bg-black/85 hover:bg-zinc-800 p-2 rounded-lg border border-zinc-700">
              <Tv size={16} />
            </button>
            {onMinimize && (
              <button type="button" onClick={onMinimize} title="Mini-reproductor" className="bg-black/85 hover:bg-zinc-800 p-2 rounded-lg border border-zinc-700">
                <Minimize2 size={16} />
              </button>
            )}
          </div>
        )}

        {isMini && (
          <>
            <div className="absolute top-2 right-2 flex gap-1.5">
              <button type="button" onClick={onExpandMini} title="Expandir" className="bg-black/80 p-1.5 rounded-full hover:bg-zinc-700"><Maximize2 size={14} /></button>
              <button type="button" onClick={onCloseMini} title="Cerrar" className="bg-black/80 p-1.5 rounded-full hover:bg-red-600"><X size={14} /></button>
            </div>
            <div className="px-3 py-2 text-xs font-medium truncate text-zinc-200">{video?.title}</div>
          </>
        )}
      </div>

      {!isMini && chapters.length > 0 && (
        <div className="bg-[#181818] border border-zinc-800/80 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Capítulos</span>
            <span className="text-[11px] text-zinc-500">Espacio/K pausar · J/L ±10s · M silenciar · F pantalla completa</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {chapters.map((ch, idx) => {
              const nextT = chapters[idx + 1]?.time ?? Infinity;
              const active = nowSec >= ch.time && nowSec < nextT;
              return (
                <button
                  key={`${ch.time}-${idx}`}
                  type="button"
                  onClick={() => goToTime(ch.time)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs border transition flex items-center gap-1.5 ${
                    active
                      ? 'bg-red-600/20 border-red-500/60 text-white font-semibold'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <span className="font-mono text-[11px] text-red-400">{fmtTime(ch.time)}</span>
                  <span>{ch.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('tubepro_token') || '');
  const [providers, setProviders] = useState({ googleConfigured: false });
  const [authModal, setAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authError, setAuthError] = useState('');

  const [toast, setToast] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [view, setView] = useState('home');
  const [selectedChannel, setSelectedChannel] = useState(null);
  const [studioVideos, setStudioVideos] = useState([]);

  const [videos, setVideos] = useState([]);
  const [activeCategory, setActiveCategory] = useState('Todo');
  const [feedSort, setFeedSort] = useState('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState([]);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);

  const [activeVideo, setActiveVideo] = useState(null);
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const googleBtnContainer = useRef(null);
  const searchBoxRef = useRef(null);
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  useEffect(() => {
    const onClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    fetch(`${API_URL}/auth/providers`)
      .then(r => r.json())
      .then(setProviders)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!token) { setUser(null); return; }
    fetch(`${API_URL}/auth/me`, { headers: authHeaders })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(setUser)
      .catch(() => { localStorage.removeItem('tubepro_token'); setToken(''); setUser(null); });
  }, [token]);

  const loadSearches = async () => {
    const res = await fetch(`${API_URL}/searches`, { headers: authHeaders });
    if (res.ok) setSearchHistory(await res.json());
  };

  useEffect(() => {
    loadSearches();
  }, [token]);

  useEffect(() => {
    if (!authModal || !providers.googleConfigured || !providers.googleClientId) return;
    const scriptId = 'google-gis-script';
    const renderButton = () => {
      if (window.google?.accounts?.id && googleBtnContainer.current) {
        window.google.accounts.id.initialize({
          client_id: providers.googleClientId,
          callback: async (response) => {
            const res = await fetch(`${API_URL}/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: response.credential })
            });
            const data = await res.json();
            if (res.ok) completeLogin(data);
            else setAuthError(data.error);
          }
        });
        googleBtnContainer.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnContainer.current, {
          theme: 'filled_black',
          size: 'large',
          width: 360
        });
      }
    };

    if (!document.getElementById(scriptId)) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = renderButton;
      document.body.appendChild(s);
    } else {
      renderButton();
    }
  }, [authModal, providers]);

  const completeLogin = (data) => {
    localStorage.setItem('tubepro_token', data.token);
    setToken(data.token);
    setUser(data.user);
    setAuthModal(false);
    setAuthError('');
    showToast(`Sesión iniciada como ${data.user.channel_name}`);
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    if (!providers.googleConfigured) {
      const res = await fetch(`${API_URL}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          demoProfile: {
            id: 'google_account_user',
            name: 'Canal Google',
            email: 'canal.google@gmail.com'
          }
        })
      });
      const data = await res.json();
      if (res.ok) completeLogin(data);
      else setAuthError(data.error);
    }
  };

  const fetchVideos = async (overrideFeed, overrideSearch) => {
    const currentFeed = overrideFeed || view;
    const currentSearch = overrideSearch !== undefined ? overrideSearch : searchQuery;
    const params = new URLSearchParams();
    if (activeCategory !== 'Todo') params.append('category', activeCategory);
    if (currentSearch) params.append('search', currentSearch);
    if (['subscriptions', 'history', 'liked'].includes(currentFeed)) params.append('feed', currentFeed);

    const res = await fetch(`${API_URL}/videos?${params}`, { headers: authHeaders });
    const data = await res.json();
    setVideos(Array.isArray(data) ? data : []);
  };

  useEffect(() => {
    if (['home', 'subscriptions', 'history', 'liked'].includes(view)) {
      fetchVideos(view);
    }
  }, [activeCategory, view, token]);

  const executeSearch = async (termToUse) => {
    const clean = (termToUse !== undefined ? termToUse : searchQuery).trim();
    setSearchQuery(clean);
    setSearchDropdownOpen(false);
    if (activeVideo) setIsMiniPlayer(true);
    setView('home');

    if (clean) {
      const res = await fetch(`${API_URL}/searches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ term: clean })
      });
      if (res.ok) setSearchHistory(await res.json());
    }
    fetchVideos('home', clean);
  };

  const deleteSearchItem = async (e, id) => {
    e.stopPropagation();
    await fetch(`${API_URL}/searches/${id}`, { method: 'DELETE', headers: authHeaders });
    setSearchHistory(prev => prev.filter(item => item.id !== id));
    showToast('Búsqueda eliminada');
  };

  const clearSearchHistory = async () => {
    await fetch(`${API_URL}/searches`, { method: 'DELETE', headers: authHeaders });
    setSearchHistory([]);
    showToast('Historial de búsquedas borrado');
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const payload = Object.fromEntries(new FormData(e.target).entries());
    const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
    const res = await fetch(`${API_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return setAuthError(data.error || 'Error de autenticación');
    completeLogin(data);
  };

  const logout = () => {
    localStorage.removeItem('tubepro_token');
    setToken('');
    setUser(null);
    setUserMenuOpen(false);
    setView('home');
    showToast('Sesión cerrada');
  };

  const openVideo = async (video) => {
    setIsMiniPlayer(false);
    const res = await fetch(`${API_URL}/videos/${video.id}`, { headers: authHeaders });
    const fullData = await res.json();
    setActiveVideo(fullData);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openChannel = async (channelId) => {
    if (!channelId) return;
    if (activeVideo) setIsMiniPlayer(true);
    const res = await fetch(`${API_URL}/channels/${channelId}`, { headers: authHeaders });
    if (res.ok) {
      setSelectedChannel(await res.json());
      setView('channel');
    }
  };

  const loadStudioVideos = async () => {
    const res = await fetch(`${API_URL}/studio/videos`, { headers: authHeaders });
    if (res.ok) setStudioVideos(await res.json());
  };

  const openStudio = async () => {
    if (!user) return setAuthModal(true);
    if (activeVideo) setIsMiniPlayer(true);
    setView('studio');
    await loadStudioVideos();
  };

  const handleLike = async () => {
    if (!user) return setAuthModal(true);
    const res = await fetch(`${API_URL}/videos/${activeVideo.id}/like`, { method: 'POST', headers: authHeaders });
    const data = await res.json();
    setActiveVideo({ ...activeVideo, likes: data.likes, isLiked: data.isLiked });
    showToast(data.isLiked ? 'Añadido a Videos que me gustan' : 'Quitado de Videos que me gustan');
  };

  const handleSubscribe = async (channelId) => {
    if (!user) return setAuthModal(true);
    const res = await fetch(`${API_URL}/channels/${channelId}/subscribe`, { method: 'POST', headers: authHeaders });
    if (!res.ok) return;
    const data = await res.json();
    if (activeVideo?.user_id === channelId) {
      setActiveVideo({ ...activeVideo, isSubscribed: data.isSubscribed, subscribers_count: data.subscribers_count });
    }
    if (selectedChannel?.channel?.id === channelId) {
      setSelectedChannel({
        ...selectedChannel,
        channel: { ...selectedChannel.channel, isSubscribed: data.isSubscribed, subscribers_count: data.subscribers_count }
      });
    }
    showToast(data.isSubscribed ? 'Suscripción activada' : 'Suscripción cancelada');
  };

  const handleComment = async (e) => {
    e.preventDefault();
    if (!user) return setAuthModal(true);
    if (!commentText.trim()) return;
    const res = await fetch(`${API_URL}/videos/${activeVideo.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ content: commentText, parent_id: replyTo })
    });
    const newComment = await res.json();
    setActiveVideo({ ...activeVideo, comments: [newComment, ...(activeVideo.comments || [])] });
    setCommentText('');
    setReplyTo(null);
    showToast('Comentario publicado');
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!user) return setAuthModal(true);
    setUploading(true);
    const formData = new FormData(e.target);
    await fetch(`${API_URL}/videos/upload`, { method: 'POST', headers: authHeaders, body: formData });
    setUploading(false);
    setShowUploadModal(false);
    showToast('Video subido. Procesando HLS...');
    openStudio();
  };

  const deleteVideo = async (id) => {
    await fetch(`${API_URL}/videos/${id}`, { method: 'DELETE', headers: authHeaders });
    setStudioVideos(studioVideos.filter(v => v.id !== id));
    fetchVideos();
    showToast('Video eliminado');
  };

  const navigateFeed = (target) => {
    if (['subscriptions', 'history', 'liked'].includes(target) && !user) {
      setAuthModal(true);
      return;
    }
    if (activeVideo) setIsMiniPlayer(true);
    setView(target);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0f0f0f] text-zinc-100">
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] bg-zinc-800 border border-zinc-600 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-2xl">
          {toast}
        </div>
      )}

      <header className="sticky top-0 z-40 bg-[#0f0f0f]/95 backdrop-blur-md border-b border-zinc-800/80 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 hover:bg-zinc-800 rounded-full transition">
            <Menu size={20} />
          </button>
          <div onClick={() => navigateFeed('home')} className="flex items-center gap-2 cursor-pointer">
            <div className="bg-red-600 w-8 h-6 rounded-lg flex items-center justify-center shadow-md shadow-red-600/20">
              <span className="text-white text-xs font-bold">▶</span>
            </div>
            <span className="font-bold text-lg tracking-tight">TubePro</span>
          </div>
        </div>

        <div ref={searchBoxRef} className="relative flex flex-1 max-w-xl mx-4">
          <form onSubmit={(e) => { e.preventDefault(); executeSearch(); }} className="flex w-full">
            <div className="flex w-full bg-[#121212] border border-zinc-700/90 rounded-full overflow-hidden focus-within:border-blue-500">
              <input
                type="text"
                placeholder="Buscar videos, canales o categorías..."
                value={searchQuery}
                onFocus={() => setSearchDropdownOpen(true)}
                onChange={(e) => { setSearchQuery(e.target.value); setSearchDropdownOpen(true); }}
                className="w-full bg-transparent px-4 py-1.5 text-sm focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); fetchVideos('home', ''); }}
                  className="px-2 text-zinc-400 hover:text-white"
                >
                  <X size={16} />
                </button>
              )}
              <button type="submit" className="bg-zinc-800/90 hover:bg-zinc-700 px-5 border-l border-zinc-700 transition">
                <Search size={18} />
              </button>
            </div>
          </form>

          {searchDropdownOpen && searchHistory.length > 0 && (
            <div className="absolute top-11 left-0 right-0 bg-[#1b1b1b] border border-zinc-700 rounded-2xl shadow-2xl py-2 z-50">
              <div className="flex items-center justify-between px-4 py-1 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1.5 font-medium"><History size={13} /> Búsquedas guardadas</span>
                <button type="button" onClick={clearSearchHistory} className="text-blue-400 hover:underline flex items-center gap-1">
                  <RotateCcw size={11} /> Borrar todo
                </button>
              </div>
              {searchHistory.map((item) => (
                <div
                  key={item.id}
                  onClick={() => executeSearch(item.term)}
                  className="flex items-center justify-between px-4 py-2 hover:bg-zinc-800/80 cursor-pointer text-sm"
                >
                  <span className="truncate">{item.term}</span>
                  <button
                    type="button"
                    onClick={(e) => deleteSearchItem(e, item.id)}
                    className="text-zinc-500 hover:text-red-400 p-1 rounded"
                    title="Eliminar búsqueda"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => (user ? setShowUploadModal(true) : setAuthModal(true))}
            className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 px-3.5 py-1.5 rounded-full text-sm font-medium transition"
          >
            <Upload size={16} className="text-red-500" />
            <span className="hidden sm:inline">Crear</span>
          </button>

          {user ? (
            <div className="relative">
              <button type="button" onClick={() => setUserMenuOpen(!userMenuOpen)} className="flex items-center">
                <Avatar name={user.channel_name} color={user.avatar_color} url={user.avatar_url} size="w-9 h-9 text-sm" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-[#1e1e1e] border border-zinc-700 rounded-2xl shadow-2xl py-2 z-50">
                  <div className="px-4 py-3 border-b border-zinc-800 flex items-center gap-3">
                    <Avatar name={user.channel_name} color={user.avatar_color} url={user.avatar_url} size="w-10 h-10 text-sm" />
                    <div className="overflow-hidden">
                      <p className="font-semibold text-sm truncate">{user.channel_name}</p>
                      <p className="text-xs text-zinc-400 truncate">@{user.username} • {user.provider || 'local'}</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => { setUserMenuOpen(false); openChannel(user.id); }} className="w-full px-4 py-2.5 text-left text-sm hover:bg-zinc-800 flex items-center gap-3">
                    <User size={16} /> Tu canal
                  </button>
                  <button type="button" onClick={() => { setUserMenuOpen(false); openStudio(); }} className="w-full px-4 py-2.5 text-left text-sm hover:bg-zinc-800 flex items-center gap-3">
                    <Video size={16} /> TubePro Studio
                  </button>
                  <button type="button" onClick={() => { setUserMenuOpen(false); setAuthMode('login'); setAuthError(''); setAuthModal(true); }} className="w-full px-4 py-2.5 text-left text-sm hover:bg-zinc-800 flex items-center gap-3">
                    <User size={16} /> Cambiar de cuenta
                  </button>
                  <button type="button" onClick={logout} className="w-full px-4 py-2.5 text-left text-sm hover:bg-zinc-800 text-red-400 flex items-center gap-3 border-t border-zinc-800 mt-1">
                    <LogOut size={16} /> Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => { setAuthMode('login'); setAuthError(''); setAuthModal(true); }}
              className="flex items-center gap-2 border border-zinc-700 hover:bg-blue-500/10 hover:border-blue-500 text-blue-400 px-3.5 py-1.5 rounded-full text-sm font-medium transition"
            >
              <User size={16} /> Iniciar sesión
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-1">
        {sidebarOpen && !theaterMode && (
          <aside className="w-56 shrink-0 border-r border-zinc-800/70 p-3 hidden md:flex flex-col gap-1">
            {[
              { id: 'home', icon: Home, label: 'Inicio' },
              { id: 'subscriptions', icon: PlaySquare, label: 'Suscripciones' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateFeed(item.id)}
                className={`flex items-center gap-4 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  view === item.id && !activeVideo ? 'bg-zinc-800 text-white' : 'hover:bg-zinc-800/60 text-zinc-300'
                }`}
              >
                <item.icon size={19} />
                <span>{item.label}</span>
              </button>
            ))}

            <div className="my-2 border-t border-zinc-800" />
            <p className="px-3 py-1 text-xs font-semibold text-zinc-500 uppercase tracking-wider">Biblioteca</p>

            {[
              { id: 'history', icon: Clock, label: 'Historial' },
              { id: 'liked', icon: Heart, label: 'Videos que me gustan' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateFeed(item.id)}
                className={`flex items-center gap-4 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  view === item.id && !activeVideo ? 'bg-zinc-800 text-white' : 'hover:bg-zinc-800/60 text-zinc-300'
                }`}
              >
                <item.icon size={19} />
                <span>{item.label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={openStudio}
              className={`flex items-center gap-4 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                view === 'studio' ? 'bg-zinc-800 text-white' : 'hover:bg-zinc-800/60 text-zinc-300'
              }`}
            >
              <Sparkles size={19} className="text-red-500" />
              <span>Tu Estudio</span>
            </button>
          </aside>
        )}

        <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
          {activeVideo && !isMiniPlayer ? (
            <div className={`mx-auto ${theaterMode ? 'max-w-full' : 'max-w-7xl grid grid-cols-1 lg:grid-cols-3 gap-6'}`}>
              <div className={theaterMode ? 'w-full mb-6' : 'lg:col-span-2'}>
                <VideoPlayer
                  video={activeVideo}
                  theaterMode={theaterMode}
                  onToggleTheater={() => setTheaterMode(!theaterMode)}
                  onMinimize={() => setIsMiniPlayer(true)}
                />

                <div className="mt-4">
                  <h1 className="text-xl font-bold leading-snug">{activeVideo.title}</h1>
                  <div className="flex flex-wrap items-center justify-between gap-4 mt-3 pb-4 border-b border-zinc-800">
                    <div className="flex items-center gap-3">
                      <div onClick={() => openChannel(activeVideo.user_id)} className="cursor-pointer">
                        <Avatar name={activeVideo.channel_name} color={activeVideo.avatar_color} url={activeVideo.avatar_url} size="w-10 h-10 text-sm" />
                      </div>
                      <div onClick={() => openChannel(activeVideo.user_id)} className="cursor-pointer">
                        <p className="font-semibold hover:text-blue-400 transition">{activeVideo.channel_name}</p>
                        <p className="text-xs text-zinc-400">{activeVideo.subscribers_count || 0} suscriptores</p>
                      </div>

                      {activeVideo.user_id && activeVideo.user_id !== user?.id && (
                        <button
                          type="button"
                          onClick={() => handleSubscribe(activeVideo.user_id)}
                          className={`ml-3 font-semibold px-4 py-2 rounded-full text-sm transition ${
                            activeVideo.isSubscribed
                              ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                              : 'bg-white text-black hover:bg-zinc-200'
                          }`}
                        >
                          {activeVideo.isSubscribed ? 'Suscrito ✓' : 'Suscribirse'}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleLike}
                        className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition ${
                          activeVideo.isLiked ? 'bg-blue-600 text-white' : 'bg-zinc-800 hover:bg-zinc-700'
                        }`}
                      >
                        <ThumbsUp size={16} /> {activeVideo.likes}
                      </button>
                      <button type="button" onClick={() => setIsMiniPlayer(true)} className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 px-4 py-2 rounded-full text-sm">
                        <Minimize2 size={16} /> Miniplayer
                      </button>
                      <button
                        type="button"
                        onClick={() => { navigator.clipboard?.writeText(window.location.href); showToast('Enlace copiado'); }}
                        className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 px-4 py-2 rounded-full text-sm"
                      >
                        <Share2 size={16} /> Compartir
                      </button>
                    </div>
                  </div>

                  <div className="bg-zinc-900 p-4 rounded-2xl mt-3 text-sm border border-zinc-800/80">
                    <p className="font-semibold text-zinc-200 mb-1">
                      {activeVideo.views} visualizaciones • {activeVideo.category}
                    </p>
                    <p className="text-zinc-300 whitespace-pre-line">{activeVideo.description || 'Sin descripción.'}</p>
                  </div>

                  <div className="mt-6">
                    <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                      <MessageSquare size={18} /> {activeVideo.comments?.length || 0} Comentarios
                    </h3>

                    <form onSubmit={handleComment} className="flex gap-3 mb-6">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder={user ? (replyTo ? 'Escribe una respuesta...' : `Comentar como ${user.channel_name}...`) : 'Inicia sesión para comentar...'}
                        className="flex-1 bg-transparent border-b border-zinc-700 py-2 focus:outline-none focus:border-white text-sm"
                      />
                      {replyTo && (
                        <button type="button" onClick={() => setReplyTo(null)} className="text-xs text-zinc-400">Cancelar</button>
                      )}
                      <button type="submit" className="bg-blue-600 hover:bg-blue-500 px-4 py-1.5 rounded-full text-sm font-medium flex items-center gap-1.5">
                        <Send size={14} /> Comentar
                      </button>
                    </form>

                    <div className="space-y-3">
                      {activeVideo.comments?.filter(c => !c.parent_id).map((comment) => (
                        <div key={comment.id} className="bg-zinc-900/60 border border-zinc-800/60 p-3.5 rounded-2xl">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-sm text-zinc-200">@{comment.author}</span>
                            <button type="button" onClick={() => setReplyTo(comment.id)} className="text-xs text-blue-400 hover:underline">
                              Responder
                            </button>
                          </div>
                          <p className="text-sm text-zinc-300 mt-1">{comment.content}</p>
                          <div className="ml-5 mt-2.5 space-y-2 border-l-2 border-zinc-800 pl-3">
                            {activeVideo.comments.filter(r => r.parent_id === comment.id).map(reply => (
                              <div key={reply.id} className="text-sm">
                                <span className="font-semibold text-xs text-zinc-400">@{reply.author}: </span>
                                <span className="text-zinc-300">{reply.content}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-semibold text-sm text-zinc-400">Siguientes videos</h3>
                {getRecommendedVideos(videos, activeVideo, 8).map((vid) => (
                  <div key={vid.id} onClick={() => openVideo(vid)} className="flex gap-2.5 cursor-pointer group">
                    <img src={vid.thumbnail_url} alt={vid.title} className="w-40 h-24 object-cover rounded-xl bg-zinc-800 shrink-0" />
                    <div>
                      <h4 className="font-semibold text-sm line-clamp-2 group-hover:text-blue-400 transition">{vid.title}</h4>
                      <p className="text-xs text-zinc-400 mt-1">{vid.channel_name}</p>
                      <p className="text-xs text-zinc-500">{vid.views} vistas</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : view === 'studio' ? (
            <div className="max-w-5xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold">TubePro Studio</h1>
                  <p className="text-sm text-zinc-400">Gestiona tus videos, calidad HLS (720p/480p) y métricas</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { loadStudioVideos(); fetchVideos(); showToast('Estado actualizado'); }}
                    className="bg-zinc-800 hover:bg-zinc-700 px-3.5 py-2 rounded-full text-sm font-medium flex items-center gap-1.5"
                  >
                    <RefreshCw size={15} /> Actualizar
                  </button>
                  <button type="button" onClick={() => setShowUploadModal(true)} className="bg-red-600 hover:bg-red-500 px-4 py-2 rounded-full text-sm font-semibold flex items-center gap-2">
                    <Upload size={16} /> Subir video
                  </button>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-800/70 text-zinc-400 text-xs uppercase">
                    <tr>
                      <th className="p-4">Video</th>
                      <th className="p-4">Estado HLS</th>
                      <th className="p-4">Vistas</th>
                      <th className="p-4">Likes</th>
                      <th className="p-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {studioVideos.length === 0 ? (
                      <tr><td colSpan="5" className="p-8 text-center text-zinc-500">Aún no has subido ningún video.</td></tr>
                    ) : studioVideos.map((v) => (
                      <tr key={v.id} className="hover:bg-zinc-800/40">
                        <td className="p-4 flex items-center gap-3">
                          {v.thumbnail_url ? (
                            <img src={v.thumbnail_url} className="w-24 h-14 object-cover rounded-lg bg-zinc-800" />
                          ) : (
                            <div className="w-24 h-14 bg-zinc-800 rounded-lg flex items-center justify-center text-xs text-zinc-500">HLS...</div>
                          )}
                          <div>
                            <p className="font-semibold">{v.title}</p>
                            <p className="text-xs text-zinc-400">{v.category}</p>
                          </div>
                        </td>
                        <td className="p-4">
                          {v.status === 'ready' ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full text-xs">
                              <CheckCircle size={13} /> Listo (720p/480p)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full text-xs">
                              <Loader2 size={13} className="animate-spin" /> Procesando
                            </span>
                          )}
                        </td>
                        <td className="p-4">{v.views}</td>
                        <td className="p-4">{v.likes}</td>
                        <td className="p-4 text-right">
                          <button type="button" onClick={() => deleteVideo(v.id)} className="text-zinc-400 hover:text-red-500 p-2 rounded-lg">
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : view === 'channel' && selectedChannel ? (
            <div className="max-w-6xl mx-auto">
              <div className="h-36 rounded-2xl bg-gradient-to-r from-zinc-800 via-zinc-900 to-red-950/50 border border-zinc-800 mb-6" />
              <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-zinc-800">
                <div className="flex items-center gap-4">
                  <Avatar name={selectedChannel.channel.channel_name} color={selectedChannel.channel.avatar_color} url={selectedChannel.channel.avatar_url} size="w-20 h-20 text-3xl" />
                  <div>
                    <h1 className="text-2xl font-bold">{selectedChannel.channel.channel_name}</h1>
                    <p className="text-sm text-zinc-400">@{selectedChannel.channel.username} • {selectedChannel.channel.subscribers_count} suscriptores • {selectedChannel.videos.length} videos</p>
                    <p className="text-xs text-zinc-400 mt-1">{selectedChannel.channel.bio}</p>
                  </div>
                </div>
                {selectedChannel.channel.id !== user?.id && (
                  <button
                    type="button"
                    onClick={() => handleSubscribe(selectedChannel.channel.id)}
                    className={`px-5 py-2.5 rounded-full font-semibold text-sm ${
                      selectedChannel.channel.isSubscribed ? 'bg-zinc-800 text-white' : 'bg-white text-black'
                    }`}
                  >
                    {selectedChannel.channel.isSubscribed ? 'Suscrito ✓' : 'Suscribirse'}
                  </button>
                )}
              </div>

              <h2 className="font-bold text-lg my-5">Videos del canal</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {selectedChannel.videos.map((video) => (
                  <div key={video.id} onClick={() => openVideo(video)} className="cursor-pointer group">
                    <div className="aspect-video rounded-xl overflow-hidden bg-zinc-800">
                      <img src={video.thumbnail_url} className="w-full h-full object-cover group-hover:scale-105 transition" />
                    </div>
                    <h3 className="font-semibold text-sm mt-2 line-clamp-2 group-hover:text-blue-400">{video.title}</h3>
                    <p className="text-xs text-zinc-400 mt-1">{video.views} vistas</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              {view === 'home' && (
                <div className="flex gap-2 overflow-x-auto pb-4 mb-4">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                        activeCategory === cat ? 'bg-white text-black' : 'bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {view !== 'home' && (
                <h2 className="text-xl font-bold mb-5">
                  {view === 'subscriptions' ? 'Suscripciones' : view === 'history' ? 'Historial de reproducción' : 'Videos que te gustan'}
                </h2>
              )}

              {videos.length === 0 ? (
                <div className="text-center py-24 text-zinc-400">
                  <p className="text-lg font-medium">No hay videos disponibles aquí todavía</p>
                  <p className="text-sm mt-1">Inicia sesión (con Google o cuenta local) y pulsa <strong>Crear</strong> para subir tu primer video.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {sortFeedVideos(videos, feedSort).map((video) => (
                    <div key={video.id} className="group">
                      <div onClick={() => openVideo(video)} className="relative aspect-video rounded-2xl overflow-hidden bg-zinc-800 cursor-pointer">
                        <img
                          src={video.thumbnail_url}
                          alt={video.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                        <span className="absolute bottom-2 right-2 bg-black/80 text-[11px] font-medium px-1.5 py-0.5 rounded">HLS HD</span>
                      </div>
                      <div className="flex gap-3 mt-3">
                        <div onClick={() => openChannel(video.user_id)} className="cursor-pointer">
                          <Avatar name={video.channel_name} color={video.avatar_color} url={video.avatar_url} size="w-9 h-9 text-sm" />
                        </div>
                        <div className="overflow-hidden">
                          <h3 onClick={() => openVideo(video)} className="font-semibold text-sm line-clamp-2 cursor-pointer group-hover:text-blue-400 transition">
                            {video.title}
                          </h3>
                          <p onClick={() => openChannel(video.user_id)} className="text-xs text-zinc-400 mt-1 hover:text-white cursor-pointer">
                            {video.channel_name}
                          </p>
                          <p className="text-xs text-zinc-500">{video.views} visualizaciones</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {activeVideo && isMiniPlayer && (
        <div className="fixed bottom-4 right-4 z-50">
          <VideoPlayer
            video={activeVideo}
            isMini={true}
            onExpandMini={() => setIsMiniPlayer(false)}
            onCloseMini={() => { setActiveVideo(null); setIsMiniPlayer(false); }}
          />
        </div>
      )}

      {authModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#181818] border border-zinc-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <div className="bg-red-600 px-2 py-0.5 rounded-lg text-white text-xs font-bold">▶</div>
                <h2 className="text-lg font-bold">{authMode === 'login' ? 'Iniciar sesión en TubePro' : 'Crear cuenta en TubePro'}</h2>
              </div>
              <button type="button" onClick={() => setAuthModal(false)} className="text-zinc-400 hover:text-white"><X size={20} /></button>
            </div>

            {authError && (
              <div className="bg-red-500/10 border border-red-500/40 text-red-400 text-xs p-3 rounded-xl mb-4">
                {authError}
              </div>
            )}

            <div className="space-y-2.5 mb-4">
              {providers.googleConfigured ? (
                <div ref={googleBtnContainer} className="flex justify-center" />
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="w-full bg-white hover:bg-zinc-200 text-black font-semibold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2.5 transition"
                >
                  <span className="font-bold text-base">G</span>
                  <span>Continuar con Google</span>
                </button>
              )}


            </div>

            <div className="relative my-4 text-center">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-800" /></div>
              <span className="relative bg-[#181818] px-3 text-xs text-zinc-500">o con correo</span>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === 'register' && (
                <>
                  <input name="username" required placeholder="Nombre de usuario" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm focus:border-blue-500 outline-none" />
                  <input name="channel_name" required placeholder="Nombre público del canal" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm focus:border-blue-500 outline-none" />
                </>
              )}
              <input name="email" type="email" required placeholder="Correo electrónico" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm focus:border-blue-500 outline-none" />
              <input name="password" type="password" required placeholder="Contraseña" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm focus:border-blue-500 outline-none" />

              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-500 py-2.5 rounded-xl font-semibold text-sm transition">
                {authMode === 'login' ? 'Entrar' : 'Crear cuenta y canal'}
              </button>
            </form>

            <div className="mt-4 text-center text-xs text-zinc-400">
              {authMode === 'login' ? (
                <>¿No tienes cuenta? <button type="button" onClick={() => { setAuthMode('register'); setAuthError(''); }} className="text-blue-400 hover:underline font-medium">Crea una aquí</button></>
              ) : (
                <>¿Ya tienes cuenta? <button type="button" onClick={() => { setAuthMode('login'); setAuthError(''); }} className="text-blue-400 hover:underline font-medium">Inicia sesión</button></>
              )}
            </div>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleUpload} className="bg-[#181818] border border-zinc-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Publicar video en {user?.channel_name}</h2>
              <button type="button" onClick={() => setShowUploadModal(false)}><X size={20} /></button>
            </div>
            <input name="title" required placeholder="Título atractivo del video" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm" />
            <select name="category" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm">
              {CATEGORIES.filter(c => c !== 'Todo').map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <textarea name="description" rows="3" placeholder="Descripción, enlaces o capítulos..." className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm" />
            <div className="border border-dashed border-zinc-700 rounded-xl p-4 text-center">
              <input type="file" name="video" accept="video/*" required className="w-full text-sm text-zinc-400" />
            </div>
            <button disabled={uploading} type="submit" className="w-full bg-red-600 hover:bg-red-500 py-2.5 rounded-xl font-semibold text-sm disabled:opacity-50">
              {uploading ? 'Subiendo archivo...' : 'Subir y Transcodificar a HLS'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
