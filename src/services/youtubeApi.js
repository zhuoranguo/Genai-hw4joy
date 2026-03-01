const API = process.env.REACT_APP_API_URL || '';

export const downloadChannelData = async (url, maxVideos = 10) => {
  const res = await fetch(`${API}/api/youtube/channel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, maxVideos }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || res.statusText);
  return text ? JSON.parse(text) : {};
};
