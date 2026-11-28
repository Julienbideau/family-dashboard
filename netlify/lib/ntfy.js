// Envoi de notifications via ntfy (app iOS/Android gratuite : on s'abonne à un "topic").
export const isNtfyConfigured = () => Boolean(process.env.NTFY_TOPIC);

export async function sendNtfy({ title, message, priority = 3, tags = [] }) {
  if (!isNtfyConfigured()) return { skipped: true };

  const server = process.env.NTFY_SERVER || 'https://ntfy.sh';
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.NTFY_TOKEN) headers.Authorization = `Bearer ${process.env.NTFY_TOKEN}`;

  const res = await fetch(server, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      topic: process.env.NTFY_TOPIC,
      title,
      message,
      priority,
      tags,
      click: process.env.DASHBOARD_URL || process.env.URL // URL = URL du site, fournie par Netlify
    })
  });
  if (!res.ok) throw new Error(`ntfy ${res.status}`);
  return { sent: true };
}
