import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

type HostingConfig = {
  headers: Array<{
    source: string;
    headers: Array<{ key: string; value: string }>;
  }>;
  rewrites: Array<{ source: string; destination: string }>;
};

const firebaseConfig = JSON.parse(
  readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'),
) as { hosting: HostingConfig };

function getHeader(source: string, key: string): string | undefined {
  return firebaseConfig.hosting.headers
    .find(rule => rule.source === source)
    ?.headers.find(header => header.key === key)
    ?.value;
}

describe('Firebase Hosting production configuration', () => {
  it('keeps SPA routes on the application entry point', () => {
    assert.ok(firebaseConfig.hosting.rewrites.some(
      rewrite => rewrite.source === '**' && rewrite.destination === '/index.html',
    ));
  });

  it('sets baseline browser security headers', () => {
    assert.equal(getHeader('**', 'X-Content-Type-Options'), 'nosniff');
    assert.equal(getHeader('**', 'X-Frame-Options'), 'DENY');
    assert.equal(getHeader('**', 'Referrer-Policy'), 'strict-origin-when-cross-origin');
    assert.equal(getHeader('**', 'Strict-Transport-Security'), 'max-age=31536000');
    assert.equal(getHeader('**', 'Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
    assert.ok(getHeader('**', 'Content-Security-Policy')?.includes("frame-ancestors 'none'"));
  });

  it('avoids stale SPA entry points while caching fingerprinted assets immutably', () => {
    assert.equal(getHeader('**', 'Cache-Control'), 'no-cache');
    assert.equal(getHeader('/assets/**', 'Cache-Control'), 'public, max-age=31536000, immutable');
  });
});
