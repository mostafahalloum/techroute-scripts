// A member's own link: the same pages, served under /t/<token> so the token travels with every page
// and the installed app opens on it.
const RESPONSE_HEADERS = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
  'cache-control': 'no-cache',
  'content-type': 'text/html; charset=utf-8',
};
const PAGES = { '': '/', script: '/script', shoot: '/shoot' };

export async function onRequestGet({ request, env, params }) {
  const [token = '', page = ''] = params.path || [];
  if (!/^[a-z0-9]{20,40}$/.test(token) || !(page in PAGES))
    return Response.redirect(new URL('/', request.url), 302);
  const response = await env.ASSETS.fetch(new URL(PAGES[page], request.url));
  return new HTMLRewriter()
    .on('link[rel=manifest]', {
      element: (element) => {
        element.setAttribute('href', '/api/manifest?s=' + token);
      },
    })
    .transform(new Response(response.body, { headers: RESPONSE_HEADERS }));
}
