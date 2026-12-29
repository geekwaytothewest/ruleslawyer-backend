// The push services of Chrome (and Edge on Android), Firefox, Safari, and Edge
// on Windows. A name starting with a dot allows any host under it.
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
];

/**
 * Whether the URL is at a browser vendor's push service. The server sends
 * requests to the endpoints browsers give it, so any other URL would let a user
 * aim those requests at a host of their choosing.
 */
export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }

  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    PUSH_HOSTS.some((host) =>
      host.startsWith('.')
        ? url.hostname.endsWith(host)
        : url.hostname === host,
    )
  );
}
