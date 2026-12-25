# Frontend Engineer

## 1. What you implemented
React 18 + TypeScript + Vite, Tailwind, Recharts, Axios. The full app starts in `src/main.tsx` and the GitHub Pages demo starts in `demo/entry.tsx`. Both use `api.ts` (client, types), `App.tsx` (navigation, shared actions) and `views.tsx` (six pages).

## 2. Important files
| File | Responsibility |
|---|---|
| `src/api.ts` | Axios instance on `/api`, response types, `pct`/`min`/`errorText` |
| `src/App.tsx` | User state, `run()` wrapper (busy, errors, 401 → sign-out), `refresh`, `open`, `submit`, `vote`, `close`, `evaluate` |
| `src/views.tsx` | `Dashboard`, `Inbox`, `NewTicket`, `Investigation`, `Incidents`, `Knowledge`, `Evaluation`, plus `Tiles` and `Source` |
| `vite.config.ts` | Proxies `/api` to the Node API (dev and preview) |

## 3. How it works internally
State lives in `App`: the signed-in user, current page, the open ticket and analytics. Pages receive data and callbacks as props. The Inbox keeps its own filter state and asks the server for one page at a time (`q`, `status`, `priority`, `source`, `page`), debounced 250 ms. Every action goes through `run()`, so loading and error handling are identical everywhere.

## 4. Step-by-step flow
1. Sign in → `POST /auth/login` → token stored in Axios headers (memory only) → `user` set.
2. `useEffect` loads `/analytics`.
3. New ticket → `POST /tickets` → returned ticket shown in Investigation.
4. Useful/Incorrect/Unresolved → `POST /feedback` with optional comment.
5. Close → `POST /tickets/:id/resolve` → ticket and analytics reloaded.

## 5. Important code explained
`run(fn)` is the error boundary: it sets busy, clears messages, catches errors, and on 401 clears the user. In `Investigation`, a null `resolution` renders "Withheld"; `guardrail.injection` renders a red banner; `trace` renders the agent steps; the "Close as assisted" button only appears when a fix exists.

## 6. APIs and data structures
All `/api` routes in 09 §3. Types `Ticket`, `AI`, `Stats`, `User` in `api.ts` mirror the backend JSON.

## 7. Common bugs and debugging
Blank page → check browser console and that `/api` is proxied. 401 loop → API restarted with a new random JWT secret; sign in again. Inbox empty → source filter set to "live" before any ticket exists; switch to "historical".

## 8. Likely interview questions
Why keep the token in memory? Safer against XSS than localStorage; cost is sign-in after refresh. Why server-side pagination? 768+ tickets; the client never downloads everything. Why no Redux? One small state tree.

## 9. How to explain it to the judges
"I built the analyst workspace. The key screen shows what the AI thinks, why (citations and scores), how sure it is, and what's withheld, with one-click feedback. Pages are split into three small files that map one-to-one to the APIs.
