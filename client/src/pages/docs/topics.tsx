import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CodeTabs } from '@/components/code-tabs'
import { row } from '@/pages/docs/row'
import { C, H, P, Response, Table, Try } from '@/pages/docs/docs-ui'

export type Topic = { id: string; title: string; intro: string; body: () => ReactNode }

export const TOPICS: Topic[] = [
  {
    id: 'quickstart',
    title: 'Quickstart',
    intro: 'From nothing to your first answer in three steps.',
    body: () => (
      <>
        <H>1. Get a key</H>
        <P>
          <Link to="/signin" className="text-brand-text underline">
            Sign in with your email
          </Link>
          . Your first API key is shown right away. Copy it: it is shown only once.
        </P>
        <H>2. Make a request</H>
        <P>
          Put the key in the <C>X-API-Key</C> header.
        </P>
        <CodeTabs request={{ method: 'GET', path: '/v1/profiles', query: { platform: 'youtube', user: 'nasa' } }} />
        <H>3. Read the answer</H>
        <Response
          code={`{
  "platform": "youtube",
  "username": "NASA",
  "name": "NASA",
  "verified": true,
  "stats": { "followers": 15200000, "posts": 6213 }
}`}
        />
        <Try to="/play">Try it in the playground</Try>
      </>
    ),
  },
  {
    id: 'authentication',
    title: 'Authentication',
    intro: 'Every request needs an API key.',
    body: () => (
      <>
        <Table
          rows={[
            row(<C>X-API-Key: sk_live_…</C>, 'Recommended.'),
            row(<C>Authorization: Bearer sk_live_…</C>, 'Also works.'),
            row(<C>?api_key=sk_live_…</C>, 'Only if you can’t set headers: URLs get logged.'),
          ]}
        />
        <H>Managing keys</H>
        <P>
          Create, regenerate and revoke keys on{' '}
          <Link to="/developers" className="text-brand-text underline">
            API & Developers
          </Link>
          . You can have up to 5. A revoked or regenerated key stops working within a minute.
        </P>
        <H>Keep keys on your server</H>
        <P>A key in a website or mobile app can be copied by anyone. Call the API from your own backend and pass the result on.</P>
      </>
    ),
  },
  {
    id: 'actions',
    title: 'Actions',
    intro: 'Pick a platform, see what it can do, run one.',
    body: () => (
      <>
        <H>See what a platform can do</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/catalog/youtube' }} />
        <P>Each action has an id, its inputs, which ones are required, and an example value.</P>
        <H>Run an action</H>
        <CodeTabs request={{ method: 'POST', path: '/v1/run', body: { platform: 'youtube', action: 'search', params: { query: 'lofi' } } }} />
        <Response
          code={`{
  "platform": "youtube",
  "action": "search",
  "next_cursor": "EpkDEgRsb2Zp…",
  "data": { "results": [ … ] }
}`}
        />
        <P>
          For the next page, send <C>next_cursor</C> back as the <C>cursor</C> param.
        </P>
        <Try to="/play/youtube/search">Try search</Try>
      </>
    ),
  },
  {
    id: 'unified',
    title: 'Unified data',
    intro: 'The same answer shape on every platform.',
    body: () => (
      <>
        <Table
          rows={[
            row(<C>/v1/profiles</C>, 'A profile. Use platform + user, or url.'),
            row(<C>/v1/posts</C>, 'One post. Use platform + id, or url.'),
            row(<C>/v1/users/posts</C>, 'A user’s recent posts.'),
            row(<C>/v1/posts/comments</C>, 'Comments on a post.'),
            row(<C>/v1/search</C>, 'Posts matching q (not on X).'),
          ]}
        />
        <H>Paste any link</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/posts', query: { url: 'https://youtu.be/kJQP7kiw5Fk' } }} />
        <H>Ask several platforms at once</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/profiles', query: { platform: 'all', user: 'nasa' } }} />
        <P>
          Missing values are <C>null</C>. Add <C>include_raw=true</C> to also get the platform’s own data.
        </P>
      </>
    ),
  },
  {
    id: 'downloads',
    title: 'Downloads',
    intro: 'Videos, images and audio from any post link.',
    body: () => (
      <>
        <H>1. List the files</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/media', query: { url: 'https://youtu.be/kJQP7kiw5Fk' } }} />
        <Response
          code={`{
  "items": [
    { "kind": "video", "default_quality": "1080p",
      "download_url": "/v1/download/eyJ…",
      "qualities": [ { "id": "1080p", "download_url": "…" }, { "id": "720p", "download_url": "…" } ] }
  ],
  "audio": { "formats": [ { "format": "mp3", "download_url": "…" } ] },
  "zip_url": null
}`}
        />
        <H>2. Download</H>
        <P>
          Put the API address in front of a <C>download_url</C> and open it. The link needs no key and works for 30 minutes. A post with several
          files also has a <C>zip_url</C>.
        </P>
        <P>YouTube files are prepared first, so a long video can take a minute before the download starts.</P>
        <Try to="/download">Open Downloads</Try>
      </>
    ),
  },
  {
    id: 'search-engines',
    title: 'Search engines',
    intro: 'Web, image, video, news and places search from DuckDuckGo and Yandex.',
    body: () => (
      <>
        <Table
          rows={[
            row(<C>/v1/duckduckgo/search</C>, 'Web results, plus the quick answer and knowledge panel when there is one.'),
            row(<C>/v1/duckduckgo/images/search</C>, 'About 100 images a page, with size, color, type and license filters.'),
            row(<C>/v1/duckduckgo/videos/search</C>, 'Videos with duration, views and publisher.'),
            row(<C>/v1/duckduckgo/news/search</C>, 'News articles with source and publish time.'),
            row(<C>/v1/duckduckgo/places/search</C>, 'Businesses near a place or a point: rating, phone, hours.'),
            row(<C>/v1/yandex/search</C>, 'Yandex web results. Also images, reverse image search and videos.'),
          ]}
        />
        <H>Search the web</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/duckduckgo/search', query: { query: 'best laptops 2026' } }} />
        <Response
          code={`{
  "current_page": 1,
  "next": "/search?query=best+laptops+2026&page=2",
  "results": [
    { "title": "…", "link": "https://…", "domain": "…", "description": "…" }
  ],
  "ai_answer": null,
  "knowledge_panel": null
}`}
        />
        <H>Find pages that use a picture</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/yandex/images/reverse-search', query: { image: 'https://example.com/photo.jpg' } }} />
        <H>Pages</H>
        <P>
          These use page numbers, not cursors: send <C>page=2</C>, <C>page=3</C>… while the answer has a <C>next</C>.{' '}
          <C>/v1/ddg/…</C> works as a short form of <C>/v1/duckduckgo/…</C>.
        </P>
        <Try to="/play/duckduckgo/search">Try DuckDuckGo search</Try>
      </>
    ),
  },
  {
    id: 'jobs',
    title: 'Jobs & webhooks',
    intro: 'For big pulls, like thousands of comments.',
    body: () => (
      <>
        <H>Start a job</H>
        <CodeTabs
          request={{
            method: 'POST',
            path: '/v1/jobs',
            body: { type: 'comments', url: 'https://youtu.be/kJQP7kiw5Fk', limit: 1000, webhook: 'https://your-app.com/hooks' },
          }}
        />
        <Response code={`{ "id": "job_…", "status": "queued" }`} />
        <P>
          Job types: <C>comments</C>, <C>user_posts</C>, <C>search</C>, <C>profiles</C>, <C>posts</C>.
        </P>
        <H>Get the results</H>
        <CodeTabs request={{ method: 'GET', path: '/v1/jobs/JOB_ID/results', query: { format: 'csv' } }} />
        <P>
          <C>format</C> is <C>json</C>, <C>csv</C> or <C>ndjson</C>. You can read results while the job runs.
        </P>
        <H>Webhook</H>
        <P>
          When a job ends we POST <C>{'{ event, job }'}</C> to your URL. If the server has a webhook secret, check the{' '}
          <C>X-Signature</C> header: the HMAC-SHA256 of <C>{'timestamp.body'}</C>.
        </P>
      </>
    ),
  },
  {
    id: 'limits',
    title: 'Errors & limits',
    intro: 'What can go wrong, and what to do about it.',
    body: () => (
      <>
        <Response code={`{ "error": { "code": "not_found", "message": "user not found", "request_id": "…" } }`} />
        <Table
          rows={[
            ['400 bad_request', 'Check the message: it names the wrong input.'],
            ['401 unauthorized', 'The key is missing, wrong or revoked.'],
            ['404 not_found', 'No such user or post, or it’s private.'],
            ['413 too_large', 'The file is too big. Pick a lower quality.'],
            ['429 rate_limited', 'Wait, then retry. See the Retry-After header.'],
            ['502 platform_blocked', 'The platform is blocking us. Retry later.'],
            ['503 / 504', 'Temporarily unavailable or too slow. Retry.'],
          ]}
        />
        <H>Limits</H>
        <Table
          rows={[
            ['Requests', '120 per minute, per account.'],
            ['API keys', '5 per account.'],
            ['Downloads', '3 at once, 2 GB per file.'],
            ['Jobs', '5 queued or running at once.'],
          ]}
        />
        <H>Platform differences</H>
        <P>X has no search, and shows visitors only recent posts and the first replies. Threads shows one page of replies.</P>
        <H>Use it responsibly</H>
        <P>Only public data is collected. Follow each platform’s terms and privacy law, and download only what you have the right to use.</P>
      </>
    ),
  },
]
