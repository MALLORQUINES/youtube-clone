const { Worker } = require('bullmq');
const ffmpeg = require('fluent-ffmpeg');
const { Pool } = require('pg');
const path = require('path');
const fs = require('fs');

const pool = new Pool({
  user: 'ytuser',
  host: 'localhost',
  database: 'youtube_db',
  password: 'ytpassword',
  port: 5432,
});

new Worker('video-transcode', async (job) => {
  const { videoId, inputPath } = job.data;
  const outputDir = path.join(__dirname, '../../streams', videoId);
  fs.mkdirSync(outputDir, { recursive: true });

  console.log(`Procesando video ${videoId}...`);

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

  const masterPlaylist = path.join(outputDir, 'index.m3u8');
  await new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions([
        '-profile:v baseline',
        '-level 3.0',
        '-start_number 0',
        '-hls_time 6',
        '-hls_list_size 0',
        '-f hls'
      ])
      .output(masterPlaylist)
      .on('end', resolve)
      .on('error', reject)
      .run();
  });

  if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);

  await pool.query(
    'UPDATE videos SET status = $1, hls_url = $2, thumbnail_url = $3 WHERE id = $4',
    ['ready', `http://localhost:4000/streams/${videoId}/index.m3u8`, `http://localhost:4000/streams/${videoId}/thumb.jpg`, videoId]
  );

  console.log(`Video ${videoId} listo para streaming.`);
}, {
  connection: { host: 'localhost', port: 6379 }
});