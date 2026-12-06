require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const ffmpeg = require('fluent-ffmpeg');

const path = require('path');
const fs = require('fs');

function resolveFfmpegPath() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'),
    'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe',
    'C:\\ffmpeg\\bin\\ffmpeg.exe'
  ];
  const wingetPackagesDir = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(wingetPackagesDir)) {
    try {
      const entries = fs.readdirSync(wingetPackagesDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name.toLowerCase().includes('ffmpeg')) {
          const pkgRoot = path.join(wingetPackagesDir, entry.name);
          const stack = [pkgRoot];
          while (stack.length > 0) {
            const current = stack.pop();
            const items = fs.readdirSync(current, { withFileTypes: true });
            for (const item of items) {
              const full = path.join(current, item.name);
              if (item.isDirectory()) stack.push(full);
              else if (item.name.toLowerCase() === 'ffmpeg.exe') candidates.push(full);
            }
          }
        }
      }
    } catch (_) {}
  }
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

const detectedFfmpeg = resolveFfmpegPath();
if (detectedFfmpeg) {
  ffmpeg.setFfmpegPath(detectedFfmpeg);
}
const { OAuth2Client } = require('google-auth-library');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'tubepro_super_secret_oauth_2026';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

const HAS_T_DRIVE = fs.existsSync('T:\\');
const DEFAULT_TUBEPRO_DATA = 'T:\\TubePro\\data';
const DEFAULT_TUBEPRO_UPLOADS = 'T:\\TubePro\\uploads';
const DEFAULT_TUBEPRO_STREAMS = 'T:\\TubePro\\streams';

const DATA_DIR = process.env.DATA_DIR
  ? process.env.DATA_DIR
  : (HAS_T_DRIVE ? DEFAULT_TUBEPRO_DATA : path.join(__dirname, '../data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');

const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? process.env.UPLOADS_DIR
  : (HAS_T_DRIVE ? DEFAULT_TUBEPRO_UPLOADS : path.join(__dirname, '../uploads'));

const STREAMS_DIR = process.env.STREAMS_DIR
  ? process.env.STREAMS_DIR
  : (HAS_T_DRIVE ? DEFAULT_TUBEPRO_STREAMS : path.join(__dirname, '../streams'));

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(STREAMS_DIR, { recursive: true });
console.log(`Almacenamiento -> Data: ${DATA_DIR} | Uploads: ${UPLOADS_DIR} | Streams: ${STREAMS_DIR}`);
const DIST_DIR = path.join(__dirname, '../../frontend/dist');

app.use(cors());
app.use(express.json());
app.use('/streams', express.static(STREAMS_DIR));
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
}

function loadDB() {
  const empty = {
    users: [],
    videos: [],
    comments: [],
    subscriptions: [],
    video_likes: [],
    watch_history: [],
    search_history: []
  };
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
  try {
    return { ...empty, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
  } catch {
    return empty;
  }
}

let db = loadDB();

function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function signUserToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, channel_name: user.channel_name, provider: user.provider || 'local' },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function upsertOAuthUser({ provider, providerId, email, name, picture }) {
  const normalizedEmail = (email || `${provider}_${providerId}@tubepro.local`).toLowerCase().trim();
  let user = db.users.find(
    u => (u.provider === provider && u.provider_id === providerId) || u.email === normalizedEmail
  );

  const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
  const avatarColor = colors[Math.floor(Math.random() * colors.length)];

  if (!user) {
    const baseUsername = (name || `${provider}_user`)
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 20) || 'usuario';
    let uniqueUsername = baseUsername;
    let counter = 1;
    while (db.users.some(u => u.username === uniqueUsername)) {
      uniqueUsername = `${baseUsername}_${counter++}`;
    }

    user = {
      id: uuidv4(),
      username: uniqueUsername,
      email: normalizedEmail,
      password_hash: null,
      provider,
      provider_id: providerId,
      channel_name: name || uniqueUsername,
      avatar_color: avatarColor,
      avatar_url: picture || null,
      bio: `Canal conectado con ${provider.toUpperCase()} en TubePro.`,
      created_at: new Date().toISOString()
    };
    db.users.push(user);
    saveDB();
  } else {
    if (picture && !user.avatar_url) user.avatar_url = picture;
    if (!user.provider) user.provider = provider;
    if (!user.provider_id) user.provider_id = providerId;
    saveDB();
  }

  const { password_hash, ...safeUser } = user;
  return { token: signUserToken(safeUser), user: safeUser };
}

const jobQueue = [];
let isProcessingJob = false;

function enqueueTranscode(job) {
  jobQueue.push(job);
  processNextJob();
}

function runFfmpegPromise(command) {
  return new Promise((resolve, reject) => {
    command.on('end', resolve).on('error', reject).run();
  });
}

async function processNextJob() {
  if (isProcessingJob || jobQueue.length === 0) return;
  isProcessingJob = true;

  const { videoId, inputPath } = jobQueue.shift();
  const outputDir = path.join(STREAMS_DIR, videoId);
  const dir720 = path.join(outputDir, '720p');
  const dir480 = path.join(outputDir, '480p');
  fs.mkdirSync(dir720, { recursive: true });
  fs.mkdirSync(dir480, { recursive: true });

  console.log(`[HLS Multi-Calidad] Procesando video ${videoId}...`);

  try {
    await new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .screenshots({
          timestamps: ['00:00:02'],
          filename: 'thumb.jpg',
          folder: outputDir,
          size: '1280x720'
        })
        .on('end', resolve)
        .on('error', reject);
    });

    await runFfmpegPromise(
      ffmpeg(inputPath)
        .outputOptions([
          '-vf scale=-2:720',
          '-c:v libx264',
          '-preset veryfast',
          '-crf 23',
          '-c:a aac',
          '-b:a 128k',
          '-hls_time 6',
          '-hls_playlist_type vod',
          '-hls_segment_filename',
          path.join(dir720, 'seg_%03d.ts').replace(/\\/g, '/')
        ])
        .output(path.join(dir720, 'index.m3u8'))
    );

    await runFfmpegPromise(
      ffmpeg(inputPath)
        .outputOptions([
          '-vf scale=-2:480',
          '-c:v libx264',
          '-preset veryfast',
          '-crf 24',
          '-c:a aac',
          '-b:a 96k',
          '-hls_time 6',
          '-hls_playlist_type vod',
          '-hls_segment_filename',
          path.join(dir480, 'seg_%03d.ts').replace(/\\/g, '/')
        ])
        .output(path.join(dir480, 'index.m3u8'))
    );

    const masterContent = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,NAME="720p"',
      '720p/index.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=854x480,NAME="480p"',
      '480p/index.m3u8',
      ''
    ].join('\n');

    fs.writeFileSync(path.join(outputDir, 'master.m3u8'), masterContent, 'utf8');
    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);

    const video = db.videos.find(v => v.id === videoId);
    if (video) {
      video.status = 'ready';
      video.hls_url = `http://localhost:${PORT}/streams/${videoId}/master.m3u8`;
      video.qualities = {
        auto: `http://localhost:${PORT}/streams/${videoId}/master.m3u8`,
        '720p': `http://localhost:${PORT}/streams/${videoId}/720p/index.m3u8`,
        '480p': `http://localhost:${PORT}/streams/${videoId}/480p/index.m3u8`
      };
      video.thumbnail_url = `http://localhost:${PORT}/streams/${videoId}/thumb.jpg`;
      saveDB();
    }

    console.log(`[HLS Multi-Calidad] Video ${videoId} listo.`);
  } catch (err) {
    console.error(`[HLS Multi-Calidad] Error en ${videoId}:`, err.message);
    const video = db.videos.find(v => v.id === videoId);
    if (video) {
      video.status = 'error';
      video.error_message = err.message || 'Error al procesar el video';
      saveDB();
    }
  } finally {
    isProcessingJob = false;
    processNextJob();
  }
}

function authOptional(req, res, next) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      req.user = jwt.verify(header.split(' ')[1], JWT_SECRET);
    } catch (_) {}
  }
  next();
}

function authRequired(req, res, next) {
  authOptional(req, res, () => {
    if (!req.user) return res.status(401).json({ error: 'Debes iniciar sesiÃ³n para realizar esta acciÃ³n' });
    next();
  });
}

function getSubscribersCount(channelId) {
  return db.subscriptions.filter(s => s.channel_id === channelId).length;
}

app.get('/api/auth/providers', (req, res) => {
  res.json({
    googleConfigured: Boolean(GOOGLE_CLIENT_ID),
    googleClientId: GOOGLE_CLIENT_ID,
    facebookConfigured: Boolean(process.env.FACEBOOK_APP_ID),
    facebookAppId: process.env.FACEBOOK_APP_ID || ''
  });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, password, channel_name } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Completa usuario, correo y contraseÃ±a' });
    }
    const normalizedEmail = email.toLowerCase().trim();
    if (db.users.some(u => u.email === normalizedEmail || u.username.toLowerCase() === username.toLowerCase())) {
      return res.status(400).json({ error: 'Ese usuario o correo ya estÃ¡ registrado' });
    }

    const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
    const id = uuidv4();
    const password_hash = await bcrypt.hash(password, 10);
    const newUser = {
      id,
      username: username.trim(),
      email: normalizedEmail,
      password_hash,
      provider: 'local',
      provider_id: id,
      channel_name: (channel_name || username).trim(),
      avatar_color: colors[Math.floor(Math.random() * colors.length)],
      avatar_url: null,
      bio: 'Creador oficial en TubePro.',
      created_at: new Date().toISOString()
    };

    db.users.push(newUser);
    saveDB();
    const { password_hash: _, ...safeUser } = newUser;
    res.json({ token: signUserToken(safeUser), user: safeUser });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = db.users.find(u => u.email === (email || '').toLowerCase().trim());
    if (!user || !user.password_hash || !(await bcrypt.compare(password || '', user.password_hash))) {
      return res.status(401).json({ error: 'Correo o contraseÃ±a incorrectos' });
    }
    const { password_hash: _, ...safeUser } = user;
    res.json({ token: signUserToken(safeUser), user: safeUser });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential, demoProfile } = req.body;
    if (credential && googleClient) {
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
      const payload = ticket.getPayload();
      return res.json(
        upsertOAuthUser({
          provider: 'google',
          providerId: payload.sub,
          email: payload.email,
          name: payload.name,
          picture: payload.picture
        })
      );
    }
    if (demoProfile) {
      return res.json(
        upsertOAuthUser({
          provider: 'google',
          providerId: demoProfile.id || 'google_account_user',
          email: demoProfile.email || 'canal.google@gmail.com',
          name: demoProfile.name || 'Canal Google',
          picture: demoProfile.picture || null
        })
      );
    }
    res.status(400).json({ error: 'Configura GOOGLE_CLIENT_ID en backend/.env o envÃ­a perfil' });
  } catch (err) {
    res.status(401).json({ error: `Error verificando Google: ${err.message}` });
  }
});

app.post('/api/auth/facebook', async (req, res) => {
  try {
    const { accessToken, demoProfile } = req.body;
    if (accessToken) {
      const fbRes = await fetch(
        `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(accessToken)}`
      );
      const fbData = await fbRes.json();
      if (fbData.error) return res.status(401).json({ error: fbData.error.message || 'Token de Facebook invÃ¡lido' });
      return res.json(
        upsertOAuthUser({
          provider: 'facebook',
          providerId: fbData.id,
          email: fbData.email,
          name: fbData.name,
          picture: fbData.picture?.data?.url || null
        })
      );
    }
    if (demoProfile) {
      return res.json(
        upsertOAuthUser({
          provider: 'facebook',
          providerId: demoProfile.id || 'fb_account_user',
          email: demoProfile.email || 'canal.facebook@meta.local',
          name: demoProfile.name || 'Canal Facebook',
          picture: demoProfile.picture || null
        })
      );
    }
    res.status(400).json({ error: 'Configura FACEBOOK_APP_ID en backend/.env o envÃ­a perfil' });
  } catch (err) {
    res.status(401).json({ error: `Error verificando Facebook: ${err.message}` });
  }
});

app.get('/api/auth/me', authRequired, (req, res) => {
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
  const { password_hash: _, ...safeUser } = user;
  res.json(safeUser);
});

app.get('/api/searches', authOptional, (req, res) => {
  const ownerKey = req.user ? req.user.id : 'guest';
  const items = db.search_history
    .filter(s => s.owner_key === ownerKey)
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    .slice(0, 12);
  res.json(items);
});

app.post('/api/searches', authOptional, (req, res) => {
  const term = (req.body.term || '').trim();
  if (!term) return res.status(400).json({ error: 'TÃ©rmino vacÃ­o' });
  const ownerKey = req.user ? req.user.id : 'guest';

  const existing = db.search_history.find(s => s.owner_key === ownerKey && s.term.toLowerCase() === term.toLowerCase());
  if (existing) {
    existing.term = term;
    existing.updated_at = new Date().toISOString();
  } else {
    db.search_history.push({
      id: uuidv4(),
      owner_key: ownerKey,
      term,
      updated_at: new Date().toISOString()
    });
  }
  saveDB();

  const items = db.search_history
    .filter(s => s.owner_key === ownerKey)
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    .slice(0, 12);
  res.json(items);
});

app.delete('/api/searches/:id', authOptional, (req, res) => {
  const ownerKey = req.user ? req.user.id : 'guest';
  db.search_history = db.search_history.filter(s => !(s.id === req.params.id && s.owner_key === ownerKey));
  saveDB();
  res.json({ ok: true });
});

app.delete('/api/searches', authOptional, (req, res) => {
  const ownerKey = req.user ? req.user.id : 'guest';
  db.search_history = db.search_history.filter(s => s.owner_key !== ownerKey);
  saveDB();
  res.json({ ok: true });
});

const upload = multer({ dest: UPLOADS_DIR });

app.post('/api/videos/upload', authRequired, upload.single('video'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo de video' });
    const videoId = uuidv4();
    const { title, description, category } = req.body;

    const newVideo = {
      id: videoId,
      user_id: req.user.id,
      title: title || req.file.originalname,
      description: description || '',
      channel_name: req.user.channel_name,
      views: 0,
      likes: 0,
      status: 'processing',
      upload_filename: req.file.filename,
      hls_url: null,
      qualities: null,
      thumbnail_url: null,
      category: category || 'TecnologÃ­a',
      created_at: new Date().toISOString()
    };

    db.videos.unshift(newVideo);
    saveDB();
    enqueueTranscode({ videoId, inputPath: req.file.path });
    res.json({ id: videoId, status: 'processing', message: 'Video en cola HLS multi-calidad' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/videos', authOptional, (req, res) => {
  const { search, category, feed } = req.query;
  let list = db.videos.filter(v => v.status === 'ready');

  if (feed === 'subscriptions' && req.user) {
    const subIds = new Set(db.subscriptions.filter(s => s.subscriber_id === req.user.id).map(s => s.channel_id));
    list = list.filter(v => subIds.has(v.user_id));
  } else if (feed === 'history' && req.user) {
    const histMap = new Map(db.watch_history.filter(h => h.user_id === req.user.id).map(h => [h.video_id, h.watched_at]));
    list = list.filter(v => histMap.has(v.id)).sort((a, b) => new Date(histMap.get(b.id)) - new Date(histMap.get(a.id)));
  } else if (feed === 'liked' && req.user) {
    const likedIds = new Set(db.video_likes.filter(l => l.user_id === req.user.id).map(l => l.video_id));
    list = list.filter(v => likedIds.has(v.id));
  }

  if (category && category !== 'Todo') list = list.filter(v => v.category === category);
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(
      v =>
        (v.title || '').toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        (v.channel_name || '').toLowerCase().includes(q)
    );
  }

  res.json(
    list.map(v => {
      const owner = db.users.find(u => u.id === v.user_id);
      return {
        ...v,
        avatar_color: owner?.avatar_color || '#3f3f46',
        avatar_url: owner?.avatar_url || null,
        subscribers_count: v.user_id ? getSubscribersCount(v.user_id) : 0
      };
    })
  );
});

app.get('/api/studio/videos', authRequired, (req, res) => {
  res.json(db.videos.filter(v => v.user_id === req.user.id));
});

app.delete('/api/videos/:id', authRequired, (req, res) => {
  const { id } = req.params;
  const idx = db.videos.findIndex(v => v.id === id && v.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ error: 'Video no encontrado' });

  const removedVideo = db.videos[idx];
  db.videos.splice(idx, 1);
  db.comments = db.comments.filter(c => c.video_id !== id);
  db.video_likes = db.video_likes.filter(l => l.video_id !== id);
  db.watch_history = db.watch_history.filter(h => h.video_id !== id);
  saveDB();

  const streamDir = path.join(STREAMS_DIR, id);
  if (fs.existsSync(streamDir)) fs.rmSync(streamDir, { recursive: true, force: true });
  if (removedVideo?.upload_filename) {
    const rawUpload = path.join(UPLOADS_DIR, removedVideo.upload_filename);
    if (fs.existsSync(rawUpload)) fs.unlinkSync(rawUpload);
  }
  res.json({ ok: true });
});

app.patch('/api/videos/:id', authRequired, (req, res) => {
  const { id } = req.params;
  const video = db.videos.find(v => v.id === id && v.user_id === req.user.id);
  if (!video) return res.status(404).json({ error: 'Video no encontrado' });

  const { title, description, category } = req.body || {};
  if (typeof title === 'string') {
    const cleanTitle = title.trim();
    if (!cleanTitle) return res.status(400).json({ error: 'El titulo no puede estar vacio' });
    video.title = cleanTitle;
  }
  if (typeof description === 'string') {
    video.description = description.trim();
  }
  if (typeof category === 'string' && category.trim()) {
    video.category = category.trim();
  }
  video.updated_at = new Date().toISOString();
  saveDB();
  res.json(video);
});

app.get('/api/videos/:id', authOptional, (req, res) => {
  const { id } = req.params;
  const video = db.videos.find(v => v.id === id);
  if (!video) return res.status(404).json({ error: 'Video no encontrado' });

  video.views = (video.views || 0) + 1;
  if (req.user) {
    const existing = db.watch_history.find(h => h.user_id === req.user.id && h.video_id === id);
    if (existing) existing.watched_at = new Date().toISOString();
    else db.watch_history.push({ user_id: req.user.id, video_id: id, watched_at: new Date().toISOString() });
  }
  saveDB();

  const owner = db.users.find(u => u.id === video.user_id);
  const isLiked = req.user ? db.video_likes.some(l => l.user_id === req.user.id && l.video_id === id) : false;
  const isSubscribed =
    req.user && video.user_id
      ? db.subscriptions.some(s => s.subscriber_id === req.user.id && s.channel_id === video.user_id)
      : false;

  const comments = db.comments
    .filter(c => c.video_id === id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  res.json({
    ...video,
    avatar_color: owner?.avatar_color || '#3f3f46',
    avatar_url: owner?.avatar_url || null,
    bio: owner?.bio || '',
    subscribers_count: video.user_id ? getSubscribersCount(video.user_id) : 0,
    isLiked,
    isSubscribed,
    comments
  });
});

app.post('/api/videos/:id/like', authRequired, (req, res) => {
  const { id } = req.params;
  const video = db.videos.find(v => v.id === id);
  if (!video) return res.status(404).json({ error: 'Video no encontrado' });

  const idx = db.video_likes.findIndex(l => l.user_id === req.user.id && l.video_id === id);
  let isLiked = false;
  if (idx !== -1) {
    db.video_likes.splice(idx, 1);
    video.likes = Math.max((video.likes || 0) - 1, 0);
  } else {
    db.video_likes.push({ user_id: req.user.id, video_id: id });
    video.likes = (video.likes || 0) + 1;
    isLiked = true;
  }
  saveDB();
  res.json({ likes: video.likes, isLiked });
});

app.post('/api/channels/:channelId/subscribe', authRequired, (req, res) => {
  const { channelId } = req.params;
  if (channelId === req.user.id) return res.status(400).json({ error: 'No puedes suscribirte a tu propio canal' });

  const idx = db.subscriptions.findIndex(s => s.subscriber_id === req.user.id && s.channel_id === channelId);
  let isSubscribed = false;
  if (idx !== -1) {
    db.subscriptions.splice(idx, 1);
  } else {
    db.subscriptions.push({ subscriber_id: req.user.id, channel_id: channelId, created_at: new Date().toISOString() });
    isSubscribed = true;
  }
  saveDB();
  res.json({ isSubscribed, subscribers_count: getSubscribersCount(channelId) });
});

app.get('/api/channels/:channelId', authOptional, (req, res) => {
  const { channelId } = req.params;
  const ch = db.users.find(u => u.id === channelId);
  if (!ch) return res.status(404).json({ error: 'Canal no encontrado' });

  const channelVideos = db.videos.filter(v => v.user_id === channelId && v.status === 'ready');
  const isSubscribed = req.user ? db.subscriptions.some(s => s.subscriber_id === req.user.id && s.channel_id === channelId) : false;

  res.json({
    channel: {
      id: ch.id,
      username: ch.username,
      channel_name: ch.channel_name,
      avatar_color: ch.avatar_color,
      avatar_url: ch.avatar_url || null,
      provider: ch.provider || 'local',
      bio: ch.bio,
      created_at: ch.created_at,
      subscribers_count: getSubscribersCount(channelId),
      isSubscribed
    },
    videos: channelVideos
  });
});

app.post('/api/videos/:id/comments', authRequired, (req, res) => {
  const { id } = req.params;
  const { content, parent_id } = req.body;
  const comment = {
    id: uuidv4(),
    video_id: id,
    user_id: req.user.id,
    parent_id: parent_id || null,
    author: req.user.channel_name,
    content,
    created_at: new Date().toISOString()
  };
  db.comments.push(comment);
  saveDB();
  res.json(comment);
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/streams')) return next();
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) return res.sendFile(indexHtml);
  res.status(404).send('Frontend no compilado');
});

app.listen(PORT, () => {
  console.log(`TubePro listo en http://localhost:${PORT}`);
});
