import { describe, it, expect } from 'vitest'
import indexHtml from '../../index.html?raw'
import { addContentSecurityPolicy, contentSecurityPolicyFor } from './csp'

// The Content-Security-Policy the build writes into the page.

const directives = (policy: string) =>
  Object.fromEntries(
    policy.split('; ').map((d) => {
      const [name, ...values] = d.split(' ')
      return [name, values]
    }),
  )

describe('content security policy', () => {
  it('allows an inline script only by its exact SHA-256 hash', async () => {
    // reference hashes worked out independently (Python hashlib)
    const one = await contentSecurityPolicyFor(
      '<meta charset="UTF-8" /><script>alert(1)</script>',
    )
    expect(directives(one)['script-src']).toEqual([
      "'self'",
      "'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='",
    ])
    const two = await contentSecurityPolicyFor(
      '<script>alert(1)</script><script type="module" src="/a.js"></script><script>console.log("hi")</script>',
    )
    expect(directives(two)['script-src']).toEqual([
      "'self'",
      "'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='",
      "'sha256-TMFma7PHrBUjZEUKY/MwBLuX3/HrQe2+A1FmjMS7ppA='",
    ])
  })

  it('a page with no inline script gets no hash at all', async () => {
    const policy = await contentSecurityPolicyFor(
      '<script type="module" src="/a.js"></script>',
    )
    expect(directives(policy)['script-src']).toEqual(["'self'"])
  })

  it('for the real page: everything is shut except what the page itself needs', async () => {
    const d = directives(await contentSecurityPolicyFor(indexHtml))
    expect(d['default-src']).toEqual(["'none'"])
    // its own script files, plus the one inline theme script by hash
    expect(d['script-src']).toHaveLength(2)
    expect(d['script-src'][0]).toBe("'self'")
    expect(d['script-src'][1]).toMatch(/^'sha256-[A-Za-z0-9+/]{43}='$/)
    expect(d['style-src']).toEqual(["'self'"])
    expect(d['style-src-attr']).toEqual(["'unsafe-inline'"])
    expect(d['img-src']).toEqual(["'self'", 'data:'])
    expect(d['font-src']).toEqual(["'self'"])
    expect(d['connect-src']).toEqual(["'self'"])
    expect(d['base-uri']).toEqual(["'none'"])
    expect(d['form-action']).toEqual(["'none'"])
    expect(d['object-src']).toEqual(["'none'"])
  })

  it('never opens the doors that make a policy pointless', async () => {
    const policy = await contentSecurityPolicyFor(indexHtml)
    expect(policy).not.toContain("'unsafe-eval'")
    expect(policy).not.toContain('*')
    expect(policy).not.toMatch(/https?:/)
    const d = directives(policy)
    // inline is allowed for style attributes only: never for scripts or style blocks
    expect(d['script-src']).not.toContain("'unsafe-inline'")
    expect(d['style-src']).not.toContain("'unsafe-inline'")
    expect(
      Object.entries(d)
        .filter(([, v]) => v.includes("'unsafe-inline'"))
        .map(([k]) => k),
    ).toEqual(['style-src-attr'])
  })

  it('goes into the page right after the charset, ahead of every script and stylesheet', async () => {
    const html = await addContentSecurityPolicy(indexHtml)
    const at = (needle: string) => html.indexOf(needle)
    expect(at('http-equiv="Content-Security-Policy"')).toBeGreaterThan(at('<meta charset'))
    expect(at('http-equiv="Content-Security-Policy"')).toBeLessThan(at('<script'))
    expect(html.match(/Content-Security-Policy/g)).toHaveLength(1)
    // the rest of the page is untouched
    expect(html.replace(/\n\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')).toBe(
      indexHtml,
    )
  })

  it('refuses to build a page it cannot protect', async () => {
    await expect(addContentSecurityPolicy('<html><head></head></html>')).rejects.toThrow(
      /no <meta charset>/,
    )
  })

  it('the page asks browsers not to pass its address on to other sites', () => {
    expect(indexHtml).toContain('<meta name="referrer" content="no-referrer" />')
  })
})
