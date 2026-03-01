// ── Tool declarations (sent to Gemini so it knows what functions exist) ───────

const FIELD_NOTE =
  'Use the exact field name from the [JSON fields: ...] header when possible. ' +
  'If the user uses a synonym (views, likes, comments, duration), map it to the closest field.';

export const JSON_TOOL_DECLARATIONS = [
  {
    name: 'compute_stats_json',
    description:
      'Compute descriptive statistics (mean, median, std, min, max, count) for a numeric field across channel videos. ' +
      FIELD_NOTE,
    parameters: {
      type: 'OBJECT',
      properties: {
        field: {
          type: 'STRING',
          description: 'Numeric field name (e.g. view_count, like_count, comment_count, duration_seconds).',
        },
      },
      required: ['field'],
    },
  },
  {
    name: 'plot_metric_vs_time',
    description:
      'Return a time-series chart payload for a numeric field vs publish date across channel videos. ' +
      'Use this when the user asks to plot a metric over time.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metric: {
          type: 'STRING',
          description: 'Numeric field to plot (e.g. view_count, like_count, comment_count, duration_seconds).',
        },
        date_field: {
          type: 'STRING',
          description: 'Date field to use for time (default published_at).',
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'play_video',
    description:
      'Select a video from the loaded channel JSON to play. Support queries like title match, ordinal (first, second, 3rd), or most viewed.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Partial video title to match.' },
        ordinal: { type: 'NUMBER', description: '1-based index of the video to play.' },
        most_viewed: { type: 'BOOLEAN', description: 'Play the most viewed video.' },
      },
    },
  },
  {
    name: 'generateImage',
    description:
      'Generate a new image from a text prompt and an optional anchor image the user provided. Returns image bytes for display.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prompt: { type: 'STRING', description: 'Text prompt describing the image to generate.' },
        anchor_image_name: {
          type: 'STRING',
          description: 'Name of the anchor image file to use, if provided by the user.',
        },
      },
      required: ['prompt'],
    },
  },
];

// ── Field helpers ────────────────────────────────────────────────────────────

const FIELD_ALIASES = {
  views: 'view_count',
  view: 'view_count',
  likes: 'like_count',
  like: 'like_count',
  comments: 'comment_count',
  comment: 'comment_count',
  duration: 'duration_seconds',
  date: 'published_at',
  publish_date: 'published_at',
  published: 'published_at',
  title: 'title',
};

const normalizeField = (value) => String(value || '').toLowerCase().replace(/[\s_-]+/g, '');

export const resolveField = (fields, name) => {
  if (!name) return name;
  if (fields.includes(name)) return name;
  const alias = FIELD_ALIASES[normalizeField(name)];
  if (alias && fields.includes(alias)) return alias;
  const normalized = normalizeField(name);
  return fields.find((f) => normalizeField(f) === normalized) || name;
};

// ── Math helpers ──────────────────────────────────────────────────────────────

const numericValues = (rows, field) =>
  rows.map((r) => parseFloat(r[field])).filter((v) => Number.isFinite(v));

const median = (sorted) =>
  sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[Math.floor(sorted.length / 2)];

const fmt = (n) => +n.toFixed(4);

// ── JSON summary for prompt context ───────────────────────────────────────────

export const buildSlimJson = (videos, limit = 30) => {
  if (!videos?.length) return '';
  const slim = videos.slice(0, limit).map((v) => ({
    title: v.title,
    published_at: v.published_at,
    view_count: v.view_count,
    like_count: v.like_count,
    comment_count: v.comment_count,
    duration_seconds: v.duration_seconds,
    url: v.url,
  }));
  return JSON.stringify(slim, null, 2);
};

export const computeJsonSummary = (videos) => {
  if (!videos?.length) return '';
  const fields = Object.keys(videos[0] || {});
  const lines = [`**Channel dataset: ${videos.length} videos**\n`];
  const numericFields = [];
  const categoricalFields = [];

  fields.forEach((field) => {
    const values = videos
      .map((v) => v[field])
      .filter((v) => v !== null && v !== undefined && v !== '');
    const numeric = values.map((v) => parseFloat(v)).filter((v) => Number.isFinite(v));
    const ratio = numeric.length / (values.length || 1);
    if (ratio >= 0.8 && numeric.length) {
      const mean = numeric.reduce((a, b) => a + b, 0) / numeric.length;
      numericFields.push({
        field,
        count: numeric.length,
        mean: +mean.toFixed(2),
        min: Math.min(...numeric),
        max: Math.max(...numeric),
      });
    } else {
      const counts = {};
      values.forEach((v) => {
        const key = String(v);
        counts[key] = (counts[key] || 0) + 1;
      });
      const top = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([v, n]) => `${v} (${n})`)
        .join(', ');
      categoricalFields.push({ field, unique: Object.keys(counts).length, top });
    }
  });

  if (numericFields.length) {
    lines.push('**Numeric fields** (exact names — use these in tool calls):');
    numericFields.forEach((f) => {
      lines.push(`  • "${f.field}": mean=${f.mean}, min=${f.min}, max=${f.max}, n=${f.count}`);
    });
  }
  if (categoricalFields.length) {
    lines.push('\n**Categorical fields** (exact names — use these in tool calls):');
    categoricalFields.forEach((f) => {
      lines.push(`  • "${f.field}": ${f.unique} unique values — top: ${f.top}`);
    });
  }
  return lines.join('\n');
};

// ── Image generation (simple client-side synthesis) ──────────────────────────

const loadImage = (dataUrl) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });

const createGeneratedImage = async (prompt, anchorImage) => {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  if (anchorImage) {
    const img = await loadImage(anchorImage);
    ctx.drawImage(img, 0, 0, size, size);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, size, size);
  } else {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(1, '#9333ea');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 22px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = prompt.split(' ').slice(0, 14);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const test = `${line}${word} `;
    if (ctx.measureText(test).width > size * 0.75 && line) {
      lines.push(line.trim());
      line = `${word} `;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line.trim());
  const startY = size / 2 - (lines.length - 1) * 14;
  lines.forEach((l, i) => {
    ctx.fillText(l, size / 2, startY + i * 28);
  });

  return canvas.toDataURL('image/png').split(',')[1];
};

// ── Client-side tool executor ────────────────────────────────────────────────

export const executeTool = async (toolName, args, context) => {
  const videos = context?.videos || [];
  const fields = videos.length ? Object.keys(videos[0]) : [];
  const pickDateField = (preferred) => {
    const candidates = [
      preferred,
      'published_at',
      'publish_date',
      'upload_date',
      'published',
      'release_date',
      'date',
    ].filter(Boolean);
    return candidates.find((c) => fields.includes(c)) || preferred;
  };

  switch (toolName) {
    case 'compute_stats_json': {
      const field = resolveField(fields, args.field);
      const vals = numericValues(videos, field);
      if (!vals.length)
        return {
          error: `No numeric values found for "${field}". Available fields: ${fields.join(', ')}`,
        };
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sorted = [...vals].sort((a, b) => a - b);
      const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
      return {
        field,
        count: vals.length,
        mean: fmt(mean),
        median: fmt(median(sorted)),
        std: fmt(Math.sqrt(variance)),
        min: Math.min(...vals),
        max: Math.max(...vals),
      };
    }

    case 'plot_metric_vs_time': {
      const metric = resolveField(fields, args.metric);
      const dateField = resolveField(fields, pickDateField(args.date_field || 'published_at'));
      const data = videos
        .map((v) => {
          const date = v[dateField];
          const value = Number(v[metric]);
          return {
            date: date ? new Date(date) : null,
            value: Number.isFinite(value) ? value : null,
            title: v.title,
          };
        })
        .filter((d) => d.date && d.value !== null)
        .sort((a, b) => a.date - b.date)
        .map((d) => ({
          date: d.date.toISOString().slice(0, 10),
          value: d.value,
          title: d.title,
        }));
      if (!data.length) {
        return { error: `No valid data for ${metric} vs ${dateField}.` };
      }
      return {
        _chartType: 'metric_vs_time',
        metric,
        dateField,
        data,
      };
    }

    case 'play_video': {
      let selected = null;
      if (args.most_viewed) {
        selected = [...videos]
          .filter((v) => Number.isFinite(Number(v.view_count)))
          .sort((a, b) => Number(b.view_count) - Number(a.view_count))[0];
      } else if (args.ordinal) {
        const idx = Math.max(1, Math.floor(args.ordinal)) - 1;
        selected = videos[idx];
      } else if (args.title) {
        const needle = String(args.title).toLowerCase();
        selected = videos.find((v) => String(v.title || '').toLowerCase().includes(needle));
      }
      selected = selected || videos[0];
      if (!selected) return { error: 'No videos available to play.' };
      return {
        _cardType: 'video',
        video: {
          title: selected.title,
          url: selected.url,
          thumbnail: selected.thumbnail,
          view_count: selected.view_count,
          published_at: selected.published_at,
        },
      };
    }

    case 'generateImage': {
      const prompt = String(args.prompt || '').trim();
      if (!prompt) return { error: 'Prompt required for image generation.' };
      const anchorName = args.anchor_image_name;
      const anchor =
        context?.images?.find((img) => img.name === anchorName) ||
        context?.images?.[0] ||
        context?.fallbackImages?.[0];
      const anchorDataUrl = anchor ? `data:${anchor.mimeType};base64,${anchor.data}` : null;
      const data = await createGeneratedImage(prompt, anchorDataUrl);
      return {
        _imageData: { data, mimeType: 'image/png' },
        prompt,
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
};
