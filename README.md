# Lunch Break Links

A daily mini golf game. Nine new holes every day at each player's local midnight, built from the date so everyone plays the same course. The look follows the season. Your first finished round each day counts; replays of it are practice.

- **Global leaderboard and office leagues.** Make a league, share its link, and your team gets its own daily board.
- **Checked scores.** A round is posted as its list of shots. The server replays them with the same physics (`engine.js`) and saves the score it gets, so made-up scores are rejected.
- **Replays and ghosts.** Once you've posted, you can watch anyone's round, or play practice against the leader's ghost ball.
- **Phones.** When a phone is held upright, the course turns to fit. The site can also be installed like an app, and it works offline.
- **Boss key.** Press **B** to hide the game behind a spreadsheet.

## Files

| File | What it is |
|---|---|
| `index.html`, `game.js` | The page and the game |
| `engine.js` | Course generator and physics, shared with the server. Results must be the same on every device, so it uses only exact arithmetic (no `Math.sin`, `Math.random` and so on). |
| `config.js` | Site address and Supabase project (public values only) |
| `supabase.sql` | Database tables and functions |
| `supabase/functions/submit-round` | Server function that checks and saves rounds |
| `tests/` | `engine.test.mjs`, `submit.test.mjs` (Node), `e2e.cjs` (Playwright), `db.test.sql` (Postgres) |

## Setup

### 1. Database (Supabase, free)
1. Create a project at supabase.com.
2. Go to **SQL Editor > New query**, paste all of `supabase.sql` and press **Run**.
3. In **Project Settings > API**, copy the **Project URL** and the **anon / publishable** key into `config.js`.

### 2. Score-checking function
Pick one of these:
- **Automatic:** In the GitHub repo, go to **Settings > Secrets and variables > Actions** and add:
  - a variable `SUPABASE_PROJECT_REF`: the project ID (the `abcdefgh` in `abcdefgh.supabase.co`)
  - a secret `SUPABASE_ACCESS_TOKEN`: create one at supabase.com/dashboard/account/tokens

  After that, every push to `main` tests the code and deploys the function.
- **By hand:** Install the Supabase CLI, then run:
  ```
  supabase functions deploy submit-round --no-verify-jwt --project-ref <project-id>
  ```

### 3. Website (GitHub Pages)
In the repo, go to **Settings > Pages**. Under **Source**, pick **Deploy from a branch**, then branch **main** and folder **/ (root)**. Then put the site's address in `config.js` as `siteUrl`, and use it to make the `og:image` link in `index.html` absolute. Link previews need a full URL.

## Changing the physics
`engine.js` decides every score. If you change how the ball moves, rounds already played that day will no longer replay the same, so ship physics changes just before midnight. The copy at `supabase/functions/_shared/engine.js` must match `engine.js` exactly; the tests check this.

## Moderation
To delete a rude name or bad score, open **Table Editor > scores** in Supabase and delete the row.
