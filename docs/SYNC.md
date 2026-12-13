# TeaForm sync API

Paths are relative to the API root (`/api` on teaform.ru). Send JSON and keep
the `jwt` cookie in a cookie jar. The API may renew it on successful responses.

## Sign in

`POST /sign-in` accepts `{"email":"taster@example.com","password":"your password"}`.
Its response includes `ok`, `message`, `token` and `language`. Use the
`Set-Cookie` header for authentication. It includes the same signed token and
expires with it. `JWT_TTL_DAYS` defaults to 30. After half the JWT lifetime, a
successful authenticated response can set a replacement cookie. Renewal keeps
the time of the most recent explicit authentication for account-deletion
confirmation.

A missing, expired, old-format, revoked or superseded cookie gives HTTP 401.
Pause sync and preserve local drafts. `POST /sign-out` revokes the submitted
token and clears the cookie. Password reset and password change revoke all
existing tokens. Password change issues a new cookie to the caller.

## Session representation

Bootstrap, the change feed and conflict responses use the same live session
shape. Field and count names match the site.

```json
{
  "sessionId": "f559149c-869e-4138-90fd-b604734e78b3",
  "seq": 37,
  "revision": 3,
  "createdAt": "2026-12-10T09:30:00.000Z",
  "updatedAt": "2026-12-12T11:45:00.000Z",
  "header": {
    "nameRU": "Spring oolong",
    "weight": 7,
    "water": "Spring water",
    "description": "Stone fruit"
  },
  "brewings": [
    {
      "brewingCount": 0,
      "aromas": [{"aromaCount": 1, "aromaStage1": "Floral"}],
      "tastes": []
    },
    {
      "brewingCount": 1,
      "description": "Rounded",
      "brewingRating": 8,
      "brewingTime": "0:0:35",
      "aromas": [],
      "tastes": [{"tasteCount": 1, "tasteStage1": "Fruit", "tasteStage2": "Peach"}]
    }
  ]
}
```

`createdAt` and `updatedAt` are the stored tasting timestamps in UTC ISO 8601
format. Each field is omitted if it is missing from an older tasting.
PUT rejects these server-managed fields with HTTP 400, just like other
unknown fields in the request.

The optional header fields are `nameRU`, `country`, `shop`, `type`, `weight`,
`water`, `volume`, `temperature`, `price`, `teaware`, `brewingtype`,
`averageRating`, `description` and `dryAromaDescription`. The optional
brewing fields are `description`, `brewingTime` and `brewingRating`.
Descriptors use an integer `aromaCount` or `tasteCount` and the matching
`Stage1`, `Stage2` and `Stage3` fields. Only Stage1 is required.
Counts must be unique within their respective arrays and need not be
consecutive. A group at count 0 can hold dry-leaf aromas without brewing
fields. Documented site limits apply. Retain historical descriptor strings
even when they no longer appear in the dictionary.

Publication, moderation, slug, photos and all voice data are outside this
sync payload. New sessions start private. The API preserves existing
server-managed values when replacing editable content.

## Bootstrap

`GET /sync/bootstrap?limit=25` returns HTTP 200:

```json
{"sessions": [], "cursor": "<change cursor>", "nextPage": null}
```

If `nextPage` is non-null, pass it back as `page` in the next bootstrap GET.
Keep the change cursor from the first page. All pages carry that same cursor.
Each page reads a consistent session snapshot. Pages can reflect changes
committed after bootstrap started. Once all pages are loaded, consume
changes from the initial cursor to catch changes, including deletions,
that landed during pagination. Apply responses by session ID and ignore
older revisions of sessions you already loaded.

## Pull changes

`GET /sync/changes?cursor=<change cursor>&limit=25` returns HTTP 200:

```json
{
  "changes": [
    {
      "sessionId": "f559149c-869e-4138-90fd-b604734e78b3",
      "seq": 38,
      "revision": 4,
      "deleted": true,
      "deletedAt": "2026-12-12T12:00:00.000Z"
    }
  ],
  "cursor": "<next change cursor>",
  "hasMore": false
}
```

Entries are in ascending owner sequence. Repeated edits may coalesce into the
latest complete session or tombstone. Apply each page and save its cursor
atomically. If `hasMore` is true, fetch again immediately. Keep the returned
cursor even for an empty result. Both GET limits default to 25 and accept
1–100.

Cursors and page tokens are opaque, authenticated and scoped to the account.
A malformed, wrong-kind or foreign token gives HTTP 400. A valid token at least
180 days old, or ahead of the current owner sequence (for example after
database restore), gives HTTP 410 with
`{"code":"bootstrap_required","message":"Start sync again with bootstrap."}`.
Take a new bootstrap while retaining unsent local edits. Tombstones expire
after 180 days. A partial changes page preserves the original cursor age
until the client has caught up.

## Push a full replacement or delete

`PUT /sync/session/f559149c-869e-4138-90fd-b604734e78b3`:

```json
{
  "baseRevision": 3,
  "operationId": "c77cb94b-7a80-488b-bab5-6701d9c5ec81",
  "session": {
    "header": {"nameRU":"Spring oolong","weight":8},
    "brewings": [{"brewingCount":1,"brewingTime":"0:0:47","brewingRating":8}]
  }
}
```

Use a UUID v4 for new session and operation IDs. Existing server IDs can be
sent back unchanged. `baseRevision` is the last applied server revision, or
0 for a new session. `session.header` and `session.brewings` are required,
and `aromas` and `tastes` default to empty arrays. Omitted editable fields
and children are removed. Use `"session":null` to delete an existing session
at its current revision.

On success, HTTP 200 returns `{"sessionId":"…","revision":4}`. Create starts
at revision 1. Recreating an ID with a retained tombstone uses base 0 and
continues its revision counter. Keep the operation ID and body together in
the outbox and reuse both when retrying. Within the 7-day TTL, a valid retry
returns the original status and response, including conflicts. Generate a
new operation ID for each new edit or conflict resolution.

HTTP 409 returns `{"revision":4,"current":{…}}`. The current value is a
complete live session, a tombstone, or null (unknown session, revision 0).
The rejected session payload is recorded on the server, and a conflict leaves
the live session and feed unchanged. Keep the local edit for review, then
resolve it by what `current` holds:

| `current` | Keep the local version | Keep the server's version |
|---|---|---|
| A live session | A new operation with the local content, or `null` to delete, at base `revision` | Store `current` locally and send nothing |
| A tombstone or null | A new operation with the local content at base 0, which recreates the session | Drop the local copy and send nothing |

A deletion that meets a tombstone or null needs no choice. The session is
already gone, so drop the local copy.

Invalid parameters or payloads give HTTP 400. A request exceeding the API
JSON body limit gives HTTP 413. Sync uses the site's general rate limit
(HTTP 429). Retry transient HTTP 5xx responses with the same operation ID.

## Account deletion

`DELETE /profile/me` takes `{"password":"your password"}`. For a profile
linked to VK, an explicit authenticated sign-in less than 10 minutes ago
also permits an empty object. `GET /profile/me` exposes this readiness as
`canConfirmVkDeletion`. Missing or wrong confirmation gives HTTP 403.

HTTP 200 with `ok: true` confirms immediate deletion of the account and its
owned data and uploads and clears the cookie. All devices lose access as
soon as deletion starts. This includes sessions, voice state, suggestions,
sync records and staged uploads. The app keeps no retention copy of the
deleted account. Any operator backups are outside the app.

## Fill a form from transcripts

`POST /extract` takes one session's note transcripts and returns the form
fields the site's DeepSeek extraction suggests for them. It stores nothing:
the app confirms field by field and saves through the sync API afterwards.

```json
{"parts":[{"brewingNumber":0,"transcript":"..."},{"brewingNumber":1,"whole":false,"transcript":"..."}]}
```

`parts` holds 1 to 60 items. `brewingNumber` is a required integer from 0 to
50, where 0 is the note about the tea. `whole` is an optional boolean marking
a whole-session import. `transcript` is a required string of at most 20,000
characters, and blank ones are skipped. Two more checks answer 400 before the
allowance is touched or DeepSeek is called: every transcript blank, or the
transcripts together over 20,000 characters.

On success HTTP 200 returns the suggested form plus the remaining allowance:

```json
{"data":{},"droppedPaths":[],"offTopic":false,"topic":"","left":499}
```

`left` is the number of fillings left this month. Each account gets 500
fillings per calendar month; a new month starts the count over, and a filling
that DeepSeek failed is given back. A missing or invalid cookie gives HTTP
401, an invalid body or one of the two checks above gives HTTP 400, an
exhausted allowance gives HTTP 429 without calling DeepSeek, and a failed
extraction gives HTTP 502 with the reason in the message.


