require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { Innertube } = require('youtubei.js');
const { YoutubeTranscript } = require('youtube-transcript');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const fetchJson = async (url) => {
  const fetch = (...args) => import('node-fetch').then(({ default: fetchImpl }) => fetchImpl(...args));
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (chatapp-websearch)' },
  });
  if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
  return res.text();
};

const URI = process.env.REACT_APP_MONGODB_URI || process.env.MONGODB_URI || process.env.REACT_APP_MONGO_URI;
const DB = 'chatapp';

let db;

async function connect() {
  const options = {};
  if (process.env.MONGO_TLS === 'true') options.tls = true;
  if (process.env.MONGO_TLS_INSECURE === 'true') {
    options.tls = true;
    options.tlsInsecure = true;
  }
  const client = await MongoClient.connect(URI, options);
  db = client.db(DB);
  console.log('MongoDB connected');
}

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family:sans-serif;padding:2rem;background:#00356b;color:white;min-height:100vh;display:flex;align-items:center;justify-content:center;margin:0">
        <div style="text-align:center">
          <h1>Chat API Server</h1>
          <p>Backend is running. Use the React app at <a href="http://localhost:3000" style="color:#ffd700">localhost:3000</a></p>
          <p><a href="/api/status" style="color:#ffd700">Check DB status</a></p>
        </div>
      </body>
    </html>
  `);
});

app.get('/api/status', async (req, res) => {
  try {
    const usersCount = await db.collection('users').countDocuments();
    const sessionsCount = await db.collection('sessions').countDocuments();
    res.json({ usersCount, sessionsCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Users ────────────────────────────────────────────────────────────────────

app.post('/api/users', async (req, res) => {
  try {
    const { username, password, email, firstName, lastName } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = String(username).trim().toLowerCase();
    const existing = await db.collection('users').findOne({ username: name });
    if (existing) return res.status(400).json({ error: 'Username already exists' });
    const hashed = await bcrypt.hash(password, 10);
    await db.collection('users').insertOne({
      username: name,
      password: hashed,
      email: email ? String(email).trim().toLowerCase() : null,
      firstName: firstName ? String(firstName).trim() : null,
      lastName: lastName ? String(lastName).trim() : null,
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = username.trim().toLowerCase();
    const user = await db.collection('users').findOne({ username: name });
    if (!user) return res.status(401).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid password' });
    res.json({
      ok: true,
      username: name,
      firstName: user.firstName || null,
      lastName: user.lastName || null,
      email: user.email || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions ─────────────────────────────────────────────────────────────────

app.get('/api/sessions', async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: 'username required' });
    const sessions = await db
      .collection('sessions')
      .find({ username })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(
      sessions.map((s) => ({
        id: s._id.toString(),
        agent: s.agent || null,
        title: s.title || null,
        createdAt: s.createdAt,
        messageCount: (s.messages || []).length,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const { username, agent } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const { title } = req.body;
    const result = await db.collection('sessions').insertOne({
      username,
      agent: agent || null,
      title: title || null,
      createdAt: new Date().toISOString(),
      messages: [],
    });
    res.json({ id: result.insertedId.toString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  try {
    await db.collection('sessions').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/title', async (req, res) => {
  try {
    const { title } = req.body;
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { title } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Messages ─────────────────────────────────────────────────────────────────

app.post('/api/messages', async (req, res) => {
  try {
    const { session_id, role, content, imageData, charts, toolCalls } = req.body;
    if (!session_id || !role || content === undefined)
      return res.status(400).json({ error: 'session_id, role, content required' });
    const msg = {
      role,
      content,
      timestamp: new Date().toISOString(),
      ...(imageData && {
        imageData: Array.isArray(imageData) ? imageData : [imageData],
      }),
      ...(charts?.length && { charts }),
      ...(toolCalls?.length && { toolCalls }),
    };
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(session_id) },
      { $push: { messages: msg } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) return res.status(400).json({ error: 'session_id required' });
    const doc = await db
      .collection('sessions')
      .findOne({ _id: new ObjectId(session_id) });
    const raw = doc?.messages || [];
    const msgs = raw.map((m, i) => {
      const arr = m.imageData
        ? Array.isArray(m.imageData)
          ? m.imageData
          : [m.imageData]
        : [];
      return {
        id: `${doc._id}-${i}`,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        images: arr.length
          ? arr.map((img) => ({ data: img.data, mimeType: img.mimeType }))
          : undefined,
        charts: m.charts?.length ? m.charts : undefined,
        toolCalls: m.toolCalls?.length ? m.toolCalls : undefined,
      };
    });
    res.json(msgs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── YouTube channel download ────────────────────────────────────────────────

const extractChannelMeta = (html) => {
  const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/i);
  const descMatch = html.match(/<meta property="og:description" content="([^"]*)"/i);
  const channelIdMatch = html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/);
  return {
    title: titleMatch ? titleMatch[1] : null,
    description: descMatch ? descMatch[1] : null,
    channel_id: channelIdMatch ? channelIdMatch[1] : null,
  };
};

const extractVideoIds = (html, max) => {
  const ids = [];
  const re = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
  let match;
  while ((match = re.exec(html)) !== null) {
    const id = match[1];
    if (!ids.includes(id)) ids.push(id);
    if (ids.length >= max) break;
  }
  return ids;
};

const numOrNull = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const cleanText = (t) => (t ? String(t).replace(/\s+/g, ' ').trim() : null);

const fetchPublishedDateFromWatch = async (videoId) => {
  try {
    const html = await fetchJson(`https://www.youtube.com/watch?v=${videoId}`);
    const uploadMatch = html.match(/"uploadDate":"([^"]+)"/);
    if (uploadMatch) return uploadMatch[1];
    const publishMatch = html.match(/"publishDate":"([^"]+)"/);
    return publishMatch ? publishMatch[1] : null;
  } catch {
    return null;
  }
};

const extractVideoIdFromUrl = (input) => {
  try {
    const u = new URL(input);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.replace('/', '') || null;
    }
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const match = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
};

app.post('/api/youtube/channel', async (req, res) => {
  try {
    const { url, maxVideos, saveToPublic } = req.body || {};
    if (!url) return res.status(400).json({ error: 'Channel URL required' });
    const limit = Math.min(Math.max(Number(maxVideos) || 10, 1), 100);
    const directVideoId = extractVideoIdFromUrl(url);
    let channelMeta = { title: null, description: null, channel_id: null };
    let videoIds = [];

    if (directVideoId) {
      videoIds = [directVideoId];
    } else {
      const videosUrl = url.replace(/\/$/, '') + '/videos';
      const html = await fetchJson(videosUrl);
      channelMeta = extractChannelMeta(html);
      videoIds = extractVideoIds(html, limit);
    }

    if (!videoIds.length) return res.status(400).json({ error: 'No videos found for channel' });

    const yt = await Innertube.create({ retrieve_player: false });

    const videos = [];
    for (const videoId of videoIds) {
      let info;
      try {
        info = await yt.getBasicInfo(videoId);
      } catch (err) {
        console.warn('Video info error:', videoId, err.message);
        continue;
      }
      const basic = info?.basic_info || {};
      const micro = basic?.microformat || {};
      let publishedAt =
        micro?.publish_date ||
        micro?.upload_date ||
        basic?.publish_date ||
        basic?.publishDate ||
        basic?.published ||
        basic?.publish_date ||
        info?.primary_info?.published?.text ||
        info?.primary_info?.published_time_text?.text ||
        null;
      if (!publishedAt) {
        publishedAt = await fetchPublishedDateFromWatch(videoId);
      }
      let transcript = null;
      try {
        const transcriptParts = await YoutubeTranscript.fetchTranscript(videoId);
        transcript = transcriptParts?.map((p) => p.text).join(' ') || null;
      } catch {
        transcript = null;
      }

      const durationSeconds =
        numOrNull(basic?.duration) ||
        numOrNull(basic?.length_seconds) ||
        numOrNull(basic?.duration_seconds) ||
        numOrNull(basic?.lengthSeconds);

      const inferredChannelTitle = basic?.channel?.name || basic?.author || null;
      const inferredChannelId = basic?.channel?.id || null;
      if (!channelMeta.title) channelMeta.title = inferredChannelTitle || channelMeta.title;
      if (!channelMeta.channel_id) channelMeta.channel_id = inferredChannelId || channelMeta.channel_id;

      videos.push({
        video_id: videoId,
        title: cleanText(basic?.title || micro?.title),
        description: cleanText(basic?.short_description || micro?.description),
        transcript,
        duration_seconds: durationSeconds,
        published_at: publishedAt,
        view_count: numOrNull(basic?.view_count || basic?.viewCount),
        like_count: numOrNull(basic?.like_count || basic?.likeCount),
        comment_count: numOrNull(basic?.comment_count || basic?.commentCount),
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail:
          basic?.thumbnail?.[basic.thumbnail.length - 1]?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });
    }

    const payload = {
      channel: {
        title: channelMeta.title,
        description: channelMeta.description,
        channel_id: channelMeta.channel_id,
        url,
      },
      fetched_at: new Date().toISOString(),
      videos,
    };

    if (saveToPublic) {
      const outPath = path.join(__dirname, '..', 'public', saveToPublic);
      fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
