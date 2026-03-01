export default function VideoCard({ video }) {
  if (!video) return null;
  return (
    <a className="video-card" href={video.url} target="_blank" rel="noreferrer">
      <img src={video.thumbnail} alt={video.title} className="video-card-thumb" />
      <div className="video-card-info">
        <div className="video-card-title">{video.title}</div>
        <div className="video-card-meta">
          {video.view_count ? `${Number(video.view_count).toLocaleString()} views` : 'Views hidden'}
          {video.published_at ? ` · ${video.published_at}` : ''}
        </div>
      </div>
    </a>
  );
}
