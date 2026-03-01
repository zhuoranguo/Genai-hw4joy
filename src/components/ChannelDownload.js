import { useRef, useState } from 'react';
import { downloadChannelData } from '../services/youtubeApi';

export default function ChannelDownload({ onDownloaded }) {
  const [url, setUrl] = useState('https://www.youtube.com/@veritasium');
  const [maxVideos, setMaxVideos] = useState(10);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const progressTimer = useRef(null);

  const startProgress = () => {
    setProgress(5);
    progressTimer.current = setInterval(() => {
      setProgress((p) => (p < 90 ? p + 4 : p));
    }, 400);
  };

  const stopProgress = () => {
    if (progressTimer.current) clearInterval(progressTimer.current);
    progressTimer.current = null;
    setProgress(100);
    setTimeout(() => setProgress(0), 1200);
  };

  const handleDownload = async (e) => {
    e.preventDefault();
    setError('');
    setDownloadUrl('');
    setFileName('');
    setIsDownloading(true);
    startProgress();
    try {
      const payload = await downloadChannelData(url, maxVideos);
      const text = JSON.stringify(payload, null, 2);
      const fields = payload?.videos?.[0] ? Object.keys(payload.videos[0]) : [];
      const preview = JSON.stringify(payload?.videos?.slice(0, 3) || [], null, 2);
      const name = `channel-${(payload?.channel?.title || 'youtube').replace(/\s+/g, '-').toLowerCase()}.json`;
      const blob = new Blob([text], { type: 'application/json' });
      const objUrl = URL.createObjectURL(blob);
      setDownloadUrl(objUrl);
      setFileName(name);
      onDownloaded?.({ name, data: payload, text, fields, preview });
    } catch (err) {
      setError(err.message || 'Download failed');
    } finally {
      setIsDownloading(false);
      stopProgress();
    }
  };

  return (
    <div className="download-card">
      <h3>Download Channel Data</h3>
      <p className="download-subtitle">
        Fetch metadata, transcripts (when available), and engagement stats for a YouTube channel.
      </p>
      <form onSubmit={handleDownload} className="download-form">
        <label>
          Channel URL
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/@veritasium"
            required
          />
        </label>
        <label>
          Max videos (1-100)
          <input
            type="number"
            min={1}
            max={100}
            value={maxVideos}
            onChange={(e) => setMaxVideos(Number(e.target.value))}
          />
        </label>
        <button type="submit" disabled={isDownloading}>
          {isDownloading ? 'Downloading…' : 'Download Channel Data'}
        </button>
      </form>

      {isDownloading && (
        <div className="download-progress">
          <div className="progress-bar" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && <div className="download-error">{error}</div>}

      {downloadUrl && (
        <div className="download-complete">
          <a href={downloadUrl} download={fileName}>
            Download JSON file
          </a>
          <span>{fileName}</span>
        </div>
      )}
    </div>
  );
}
