// The Content-Security-Policy written into the built page. Used by
// vite.config.ts at build time (not by the dev server, which needs inline
// scripts and a websocket for hot reload) and kept here so it can be tested.
//
// GitHub Pages cannot send response headers, so the policy travels as a <meta>
// tag. It tells the browser that this page may only run its own script files
// plus the inline script already in index.html (allowed by its hash, worked out
// from the final HTML so it can never go stale), may only load its own styles,
// images and fonts, may talk to no other server, and may not submit forms or
// embed plugins. If markup or script were ever injected into the page, the
// browser would refuse to run it.
//
// `style-src-attr 'unsafe-inline'` is there because React and the chart library
// position things with style attributes; inline <style> blocks stay blocked.
// Two protections cannot be set from a <meta> tag and so are not available on
// GitHub Pages: frame-ancestors (who may put this page in a frame) and
// violation reporting.

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g
const CHARSET = /<meta charset="[^"]*"\s*\/?>/i

async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
}

/** The policy for a page, given the HTML it will be served as. */
export async function contentSecurityPolicyFor(html: string): Promise<string> {
  const hashes: string[] = []
  for (const match of html.matchAll(INLINE_SCRIPT)) {
    hashes.push(`'sha256-${await sha256Base64(match[1])}'`)
  }
  return [
    "default-src 'none'",
    ["script-src 'self'", ...hashes].join(' '),
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ')
}

/** The page with its policy added right after the charset, before anything loads or runs. */
export async function addContentSecurityPolicy(html: string): Promise<string> {
  if (!CHARSET.test(html)) {
    throw new Error(
      'index.html has no <meta charset> to put the Content-Security-Policy after',
    )
  }
  const policy = await contentSecurityPolicyFor(html)
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`
  return html.replace(CHARSET, (charset) => `${charset}\n    ${tag}`)
}
