import React, { useState, useEffect, useRef } from 'react';
import Hls from 'hls.js';
import { posKey, getSavedWatchInfo } from './utils/watchProgress';
import {
Menu, Search, Upload, Home, PlaySquare, Clock, ThumbsUp,
Share2, Maximize2, Minimize2, Tv, X, Send, MessageSquare, User, LogOut,
Video, Trash2, CheckCircle, Loader2, Sparkles, Heart, SlidersHorizontal,
History, RotateCcw, RefreshCw, Sun, Moon, Film, ImagePlus, Camera, Play
} from 'lucide-react';

const API_URL = '/api';
const CATEGORIES = ['Todo', 'Tecnología', 'Gaming', 'Música', 'Programación', 'Directos', 'Ciencia'];

function Avatar({ name, color, url, size = 'w-9 h-9 text-sm' }) {
const [imgFailed, setImgFailed] = useState(false);

useEffect(() => {
setImgFailed(false);
}, [url]);

if (url && !imgFailed) {
return (
  <img
    src={url}
    alt={name || 'Avatar'}
    referrerPolicy="no-referrer"
    onError={() => setImgFailed(true)}
      className={`${size} rounded-full object-cover shrink-0`}
  />
);
}
return (
<div style={{ backgroundColor: color || '#ef4444' }} className={`${size} rounded-full flex items-center justify-center font-bold text-white shrink-0`}>
  {(name || 'U')[0].toUpperCase()}
</div>
);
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

function ThumbnailBox({ video, compact = false }) {
  const [imgErr, setImgErr] = useState(false);
  const progress = getSavedWatchInfo(video?.id);
  const durationSec = video?.duration || video?.duration_sec;

  useEffect(() => {
    setImgErr(false);
  }, [video?.thumbnail_url, video?.id]);

  return (
    <div className={`relative aspect-video w-full rounded-xl overflow-hidden border bg-zinc-900/80 border-zinc-800 shrink-0 ${compact ? '' : 'shadow-sm'}`}>
      {video?.thumbnail_url && !imgErr ? (
        <img
          src={video.thumbnail_url}
          alt={video.title || 'Miniatura de video'}
          loading="lazy"
          onError={() => setImgErr(true)}
          className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 text-zinc-400 gap-1.5">
          <Film size={compact ? 18 : 26} className="text-zinc-500" />
          {!compact && <span className="text-xs font-medium">Sin miniatura</span>}
        </div>
      )}
      {durationSec > 0 && (
        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono">
          {fmtTime(durationSec)}
        </span>
      )}
      {progress?.percent > 0 && (
        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25">
          <div
            className="h-full bg-red-600"
            style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
          />
        </div>
      )}
    </div>
  );
}

function StudioUploadModal({ user, onClose, onUploaded, showToast }) {
const [dragActive, setDragActive] = useState(false);
const [videoFile, setVideoFile] = useState(null);
const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
const [thumbFile, setThumbFile] = useState(null);
const [thumbPreviewUrl, setThumbPreviewUrl] = useState('');
  const [resolution, setResolution] = useState('auto');
  const [visibility, setVisibility] = useState('public');
const [title, setTitle] = useState('');
const [description, setDescription] = useState('');
const [category, setCategory] = useState('Programación');
const [uploading, setUploading] = useState(false);
const [progress, setProgress] = useState(0);
const [errorMsg, setErrorMsg] = useState('');

const videoInputRef = useRef(null);
const thumbInputRef = useRef(null);

useEffect(() => {
return () => {
  if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
};
}, [videoPreviewUrl]);

const captureFrameFromVideo = (url) => {
const probe = document.createElement('video');
probe.src = url;
probe.muted = true;
probe.playsInline = true;
probe.addEventListener('loadedmetadata', () => {
  const targetTime = probe.duration && isFinite(probe.duration) ? Math.min(2, probe.duration * 0.15) : 1;
  probe.currentTime = Math.max(0.1, targetTime);
}, { once: true });
probe.addEventListener('seeked', () => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], 'miniatura-auto.jpg', { type: 'image/jpeg' });
      setThumbFile(file);
      setThumbPreviewUrl(URL.createObjectURL(blob));
    }, 'image/jpeg', 0.86);
  } catch {
  }
}, { once: true });
};

const handleSelectVideo = (file) => {
if (!file) return;
setErrorMsg('');
setVideoFile(file);
if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
const nextUrl = URL.createObjectURL(file);
setVideoPreviewUrl(nextUrl);
if (!title.trim()) {
  const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
  setTitle(cleanName);
}
if (!thumbFile) {
  captureFrameFromVideo(nextUrl);
}
};

const handleThumbChange = (e) => {
const file = e.target.files?.[0];
if (!file) return;
setThumbFile(file);
setThumbPreviewUrl(URL.createObjectURL(file));
};
const handleSubmit = (e) => {
  e.preventDefault();
  if (!videoFile) {
    setErrorMsg('Selecciona o arrastra un archivo de vídeo antes de subir.');
    return;
  }
  if (!title.trim()) {
    setErrorMsg('Escribe un título para el vídeo.');
    return;
  }

  setErrorMsg('');
  setUploading(true);
  setProgress(0);

  const token = localStorage.getItem('tubepro_token') || '';
  const formData = new FormData();
  formData.append('video', videoFile);
  formData.append('title', title.trim());
  formData.append('description', description.trim());
  formData.append('category', category);
  formData.append('resolution', resolution);
  formData.append('visibility', visibility);
  if (thumbFile) {
    formData.append('thumbnail', thumbFile);
  }

  const xhr = new XMLHttpRequest();
  xhr.open('POST', `${API_URL}/videos/upload`);
  if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

  xhr.upload.onprogress = (evt) => {
    if (evt.lengthComputable) {
      setProgress(Math.round((evt.loaded / evt.total) * 100));
    }
  };

  xhr.onload = () => {
    setUploading(false);
    if (xhr.status >= 200 && xhr.status < 300) {
      showToast('Vídeo subido. Procesando HLS...');
      onUploaded();
    } else {
      setErrorMsg('No se pudo completar la subida del vídeo.');
    }
  };

  xhr.onerror = () => {
    setUploading(false);
    setErrorMsg('Error de red al subir el vídeo.');
  };

  xhr.send(formData);
};

const visibilityLabel =
  visibility === 'unlisted' ? 'Oculto' : visibility === 'private' ? 'Privado' : 'Público';
const resolutionLabel =
  resolution === 'auto' ? 'Auto (720p/480p)' : resolution;

return (
  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto">
    <div className="bg-[#181818] border border-zinc-800 rounded-2xl w-full max-w-5xl p-4 sm:p-5 shadow-2xl my-auto">
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400">
            <Upload size={16} />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">Subir vídeo a TubePro Studio</h2>
            <p className="text-xs text-zinc-400">Configura calidad, visibilidad y detalles antes de publicar</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={uploading}
          className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-zinc-800 transition"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4">
        <div className="lg:col-span-7 space-y-3">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleSelectVideo(f);
            }}
            onClick={() => videoInputRef.current?.click()}
            className={`border border-dashed rounded-xl px-4 py-3 text-center cursor-pointer transition ${
              dragActive
                ? 'border-red-500 bg-red-500/10'
                : videoFile
                  ? 'border-emerald-500/50 bg-zinc-900/90'
                  : 'border-zinc-700 bg-zinc-900/50 hover:border-zinc-500'
            }`}
          >
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              onChange={(e) => handleSelectVideo(e.target.files?.[0])}
              className="hidden"
            />
            {videoFile ? (
              <div className="flex items-center justify-between gap-3 text-left">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-400 truncate">{videoFile.name}</p>
                  <p className="text-[11px] text-zinc-400">
                    {(videoFile.size / (1024 * 1024)).toFixed(1)} MB · Clic para cambiar archivo
                  </p>
                </div>
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 shrink-0">
                  Cambiar
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3 py-1">
                <div className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300 shrink-0">
                  <Film size={18} />
                </div>
                <div className="text-left">
                  <p className="text-xs font-semibold">Arrastra tu vídeo aquí o haz clic para elegir</p>
                  <p className="text-[11px] text-zinc-400">MP4, MKV, MOV o WEBM</p>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">Título</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título del vídeo"
              className="w-full bg-zinc-900 border border-zinc-700/90 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">Categoría</label>
              <StudioSelect
                  value={category}
                  onChange={setCategory}
                  options={CATEGORIES.filter((c) => c !== 'Todo').map((c) => ({ value: c, label: c }))}
                />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">Resolución</label>
              <StudioSelect
                  value={resolution}
                  onChange={setResolution}
                  options={[
                    { value: 'auto', label: 'Automática (HLS)' },
                    { value: '1080p', label: '1080p Full HD' },
                    { value: '720p', label: '720p HD' },
                    { value: '480p', label: '480p SD' },
                  ]}
                />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">Visibilidad</label>
              <StudioSelect
                  value={visibility}
                  onChange={setVisibility}
                  options={[
                    { value: 'public', label: 'Público' },
                    { value: 'unlisted', label: 'Oculto' },
                    { value: 'private', label: 'Privado' },
                  ]}
                />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">Descripción</label>
            <textarea
              rows="2"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe el contenido o añade capítulos (ej. 00:00 Introducción)"
              className="w-full bg-zinc-900 border border-zinc-700/90 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <input ref={thumbInputRef} type="file" accept="image/*" onChange={handleThumbChange} className="hidden" />
              <button
                type="button"
                onClick={() => thumbInputRef.current?.click()}
                className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-xl px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition"
              >
                <ImagePlus size={14} /> Miniatura
              </button>
              {videoPreviewUrl && (
                <button
                  type="button"
                  onClick={() => captureFrameFromVideo(videoPreviewUrl)}
                  className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-xl px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition"
                  title="Capturar fotograma del vídeo"
                >
                  <Camera size={14} /> Fotograma
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={uploading}
                className="px-3.5 py-1.5 rounded-full text-xs bg-zinc-800 hover:bg-zinc-700 transition"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-4 py-1.5 rounded-full text-xs font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-50 flex items-center gap-1.5 transition"
              >
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                {uploading ? `Subiendo (${progress}%)` : 'Publicar vídeo'}
              </button>
            </div>
          </div>

          {uploading && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 flex items-center gap-2">
                  <Loader2 size={13} className="animate-spin text-red-500" /> Subiendo archivo...
                </span>
                <span className="font-mono text-zinc-200">{progress}%</span>
              </div>
              <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-red-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="lg:col-span-5 bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Play size={12} className="text-red-500" /> Vista previa en el feed
              </p>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                {visibilityLabel} · {resolutionLabel}
              </span>
            </div>

            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800">
              {thumbPreviewUrl ? (
                <img src={thumbPreviewUrl} alt="Vista previa de miniatura" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-zinc-500 gap-1">
                  <Film size={22} />
                  <span className="text-xs">Miniatura 16:9</span>
                </div>
              )}
            </div>

            <div className="flex gap-2.5 mt-3">
              <Avatar
                name={user?.channel_name}
                color={user?.avatar_color}
                url={user?.avatar_url}
                size="w-8 h-8 text-xs"
              />
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-sm leading-snug line-clamp-2 text-white">
                  {title.trim() || 'Título de tu próximo vídeo en TubePro'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5 truncate">
                  {user?.channel_name || 'Tu canal'} · {category}
                </p>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-zinc-500 mt-3 pt-2.5 border-t border-zinc-800">
            Al publicar, el servidor procesará el vídeo ({resolutionLabel}) para reproducción HLS.
          </p>
        </div>
      </form>
    </div>
  </div>
);
}

function StudioSelect({ value, onChange, options, size = 'sm' }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) || options[0] || { label: '', value: '' };

  return (
    <div ref={boxRef} className="relative select-none">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-[#212121] hover:bg-[#2a2a2a] border ${
          open ? 'border-zinc-500' : 'border-zinc-700/80'
        } rounded-xl text-left text-[#f1f1f1] transition-colors cursor-pointer ${
          size === 'md' ? 'px-3.5 py-2 text-sm' : 'px-3 py-2 text-xs font-medium'
        }`}
      >
        <span className="truncate">{current.label}</span>
        <svg
          className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-[#212121] border border-zinc-700/90 rounded-xl shadow-2xl py-1 overflow-hidden">
          {options.map((opt) => {
            const active = opt.value === current.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  size === 'md' ? 'text-sm' : 'text-xs'
                } ${
                  active
                    ? 'bg-[#383838] text-white font-medium'
                    : 'text-zinc-200 hover:bg-[#2e2e2e]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {active && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function sortFeedVideos(list, sortBy = 'recent') {
  const arr = Array.isArray(list) ? [...list] : [];
  if (sortBy === 'views' || sortBy === 'popular') {
    return arr.sort((a, b) => (Number(b?.views ?? b?.view_count ?? 0) - Number(a?.views ?? a?.view_count ?? 0)));
  }
  if (sortBy === 'likes') {
    return arr.sort((a, b) => (Number(b?.likes ?? b?.like_count ?? 0) - Number(a?.likes ?? a?.like_count ?? 0)));
  }
  return arr.sort((a, b) => {
    const da = Date.parse(a?.created_at || a?.createdAt || 0) || 0;
    const db = Date.parse(b?.created_at || b?.createdAt || 0) || 0;
    if (db !== da) return db - da;
    return Number(b?.id || 0) - Number(a?.id || 0);
  });
}
export default function App() {
const [user, setUser] = useState(null);
const [token, setToken] = useState(() => localStorage.getItem('tubepro_token') || '');
const [providers, setProviders] = useState({ googleConfigured: false });
const [authModal, setAuthModal] = useState(false);
const [authMode, setAuthMode] = useState('login');
const [authError, setAuthError] = useState('');
  const [theme] = useState('dark');      useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  useEffect(() => {
    const syncLiveData = () => {
      try {
        if (document.hidden) return;
        if (typeof fetchVideos === 'function') {
          Promise.resolve(fetchVideos(true)).catch(() => {});
        }
      } catch {}
    };
    const intervalId = setInterval(syncLiveData, 5000);
    const onVisibility = () => {
      if (!document.hidden) syncLiveData();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncLiveData);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncLiveData);
    };
  }, []);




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
showToast(data.isLiked ? 'Añadido a Vídeos que me gustan' : 'Quitado de Vídeos que me gustan');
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

const deleteVideo = async (id) => {
await fetch(`${API_URL}/videos/${id}`, { method: 'DELETE', headers: authHeaders });
setStudioVideos(studioVideos.filter(v => v.id !== id));
fetchVideos();
showToast('Vídeo eliminado');
};

const navigateFeed = (target) => {
if (['subscriptions', 'history', 'liked'].includes(target) && !user) {
  setAuthModal(true);
  return;
}
if (activeVideo) setIsMiniPlayer(true);
setView(target);
};

const sortedVideos = sortFeedVideos(videos, feedSort);

return (
<div className="min-h-screen flex flex-col bg-[#0f0f0f] text-zinc-100">
  {toast && (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] bg-zinc-800 border border-zinc-600 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-2xl">
      {toast}
    </div>
  )}

<div className="sticky top-0 z-40 bg-[#0f0f0f]/95 border-b border-zinc-800/80 px-4 h-14 flex items-center justify-between">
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
            placeholder="Buscar vídeos, canales o categorías..."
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


    <div className="flex items-center gap-2.5 shrink-0">
    <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => (user ? setShowUploadModal(true) : setAuthModal(true))}
            className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 px-3.5 py-1.5 rounded-full text-sm font-medium transition"
          >
            <Upload size={16} className="text-red-500" />
            <span className="hidden sm:inline">Subir</span>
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
                      <p className="text-xs text-zinc-400 truncate">@{user.username} · {user.provider || 'local'}</p>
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
    </div>
    </div>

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
          { id: 'liked', icon: Heart, label: 'Vídeos que me gustan' },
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
                  {activeVideo.views} visualizaciones · {activeVideo.category}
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
            <h3 className="font-semibold text-sm text-zinc-400">Siguientes vídeos</h3>
            {getRecommendedVideos(videos, activeVideo, 8).map((vid) => (
              <div key={vid.id} onClick={() => openVideo(vid)} className="flex gap-2.5 cursor-pointer group">
                <div className="w-40 shrink-0">
                  <ThumbnailBox video={vid} compact />
                </div>
                <div className="min-w-0">
                  <h4 className="font-semibold text-sm line-clamp-2 group-hover:text-blue-400 transition">{vid.title}</h4>
                  <p className="text-xs text-zinc-400 mt-1 truncate">{vid.channel_name}</p>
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
              <p className="text-sm text-zinc-400">Gestiona tus vídeos, calidad HLS (720p/480p) y métricas</p>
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
                <Upload size={16} /> Subir vídeo
              </button>
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-800/70 text-zinc-400 text-xs uppercase">
                <tr>
                  <th className="p-4">Vídeo</th>
                  <th className="p-4">Estado HLS</th>
                  <th className="p-4">Vistas</th>
                  <th className="p-4">Likes</th>
                  <th className="p-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {studioVideos.length === 0 ? (
                  <tr><td colSpan="5" className="p-8 text-center text-zinc-500">Aún no has subido ningún vídeo.</td></tr>
                ) : studioVideos.map((v) => (
                  <tr key={v.id} className="hover:bg-zinc-800/40">
                    <td className="p-4 flex items-center gap-3">
                      <div className="w-24 shrink-0">
                        <ThumbnailBox video={v} compact />
                      </div>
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
                <p className="text-sm text-zinc-400">@{selectedChannel.channel.username} · {selectedChannel.channel.subscribers_count} suscriptores · {selectedChannel.videos.length} vídeos</p>
                <p className="text-xs text-zinc-400 mt-1">{selectedChannel.channel.bio}</p>
              </div>
            </div>
            {selectedChannel.channel.id !== user?.id && (
              <button
                type="button"
                onClick={() => handleSubscribe(selectedChannel.channel.id)}
                  className={`px-5 py-2.5 rounded-full font-semibold text-sm transition ${
                    selectedChannel.channel.isSubscribed
                      ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                      : 'bg-red-600 hover:bg-red-500 text-white'
                  }`}
                >
                {selectedChannel.channel.isSubscribed ? 'Suscrito ✓' : 'Suscribirse'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 mt-6">
            {selectedChannel.videos.map((vid) => (
              <div key={vid.id} onClick={() => openVideo(vid)} className="cursor-pointer group">
                <ThumbnailBox video={vid} />
                <div className="mt-2.5">
                  <h3 className="font-semibold text-sm line-clamp-2 group-hover:text-blue-400 transition">{vid.title}</h3>
                  <p className="text-xs text-zinc-400 mt-1">{vid.views} vistas · {vid.category}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="max-w-[1600px] mx-auto">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition ${
                      activeCategory === cat
                        ? 'bg-white text-black'
                        : 'bg-[#272727] hover:bg-zinc-700 text-zinc-100'
                    }`}
                  >
                  {cat}
                </button>
              ))}
            </div>

            <StudioSelect
                value={feedSort}
                onChange={setFeedSort}
                options={[
                  { value: 'recent', label: 'Más recientes' },
                  { value: 'views', label: 'Más vistos' },
                  { value: 'likes', label: 'Más gustados' },
                ]}
              />
          </div>

          {sortedVideos.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-12 text-center">
              <p className="text-zinc-300 font-semibold">No hay vídeos para mostrar en esta vista.</p>
              <p className="text-xs text-zinc-500 mt-1">Prueba cambiando de categoría, limpiando el filtro o subiendo un vídeo.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
              {sortedVideos.map((vid) => (
                <div key={vid.id} onClick={() => openVideo(vid)} className="cursor-pointer group flex flex-col">
                  <ThumbnailBox video={vid} />
                  <div className="flex gap-3 mt-3">
                    <div
                      onClick={(e) => { e.stopPropagation(); openChannel(vid.user_id); }}
                      className="shrink-0"
                    >
                      <Avatar name={vid.channel_name} color={vid.avatar_color} url={vid.avatar_url} size="w-9 h-9 text-sm" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-sm leading-snug line-clamp-2 text-white group-hover:text-blue-400 transition">
                        {vid.title}
                      </h3>
                      <p
                        onClick={(e) => { e.stopPropagation(); openChannel(vid.user_id); }}
                        className="text-xs text-zinc-400 hover:text-zinc-200 mt-1 truncate"
                      >
                        {vid.channel_name}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">
                        {vid.views} vistas · {vid.category}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  </div>

  {activeVideo && isMiniPlayer && (
    <div className="fixed bottom-4 right-4 z-40">
      <VideoPlayer
        video={activeVideo}
        isMini
        onExpandMini={() => { setIsMiniPlayer(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
        onCloseMini={() => { setActiveVideo(null); setIsMiniPlayer(false); }}
      />
    </div>
  )}

  {showUploadModal && (
    <StudioUploadModal
      user={user}
      onClose={() => setShowUploadModal(false)}
      onUploaded={() => {
        setShowUploadModal(false);
        openStudio();
      }}
      showToast={showToast}
    />
  )}

  {authModal && (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#181818] border border-zinc-700 rounded-2xl w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{authMode === 'login' ? 'Iniciar sesión en TubePro' : 'Crear cuenta en TubePro'}</h2>
          <button type="button" onClick={() => setAuthModal(false)} className="text-zinc-400 hover:text-white">
            <X size={20} />
          </button>
        </div>

        {authError && (
          <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2 mb-3">
            {authError}
          </p>
        )}

        <form onSubmit={handleAuthSubmit} className="space-y-3">
          {authMode === 'register' && (
            <>
              <input name="username" required placeholder="Usuario (ej. canal_pro)" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-500" />
              <input name="channel_name" required placeholder="Nombre del canal" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-500" />
            </>
          )}
          <input name="email" type="email" required placeholder="Correo electrónico" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-500" />
          <input name="password" type="password" required placeholder="Contraseña" className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-500" />
          <button type="submit" className="w-full bg-red-600 hover:bg-red-500 py-2.5 rounded-xl text-sm font-semibold transition">
            {authMode === 'login' ? 'Entrar' : 'Registrarse'}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-zinc-800 space-y-2.5">
          <div ref={googleBtnContainer} className="flex justify-center" />
          {!providers.googleConfigured && (
            <button type="button" onClick={handleGoogleLogin} className="w-full bg-zinc-800 hover:bg-zinc-700 py-2 rounded-xl text-xs font-medium text-zinc-200 transition">
              Acceso rápido con cuenta demo de Google
            </button>
          )}
          <button
            type="button"
            onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError(''); }}
            className="w-full text-xs text-blue-400 hover:underline pt-1"
          >
            {authMode === 'login' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión'}
          </button>
        </div>
      </div>
    </div>
  )}
</div>
);
}
