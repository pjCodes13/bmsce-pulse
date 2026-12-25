# BMSCE Pulse

**A full-stack web app that tells B.E. students at B.M.S. College of Engineering where they stand this semester, and what to do next.** It turns CIE marks and attendance into plain answers: how many classes you can still miss, the SEE score each grade needs, and where your CGPA is heading.

**Live:** https://bmsce-pulse.vercel.app

![Attendance page with made-up data](docs/attendance.png)

![Dashboard with made-up data](docs/dashboard.png)

## The project

| | |
| --- | --- |
| Problem | Attendance, CIE marks and grade rules live in different places, and one course under 85% means no exam |
| Built with | Plain JavaScript, HTML and CSS, Node.js with no npm packages, three.js for the 3D pages |
| Accounts | USN and password, or a college Google account; saves sync across devices |
| Storage | Redis (Upstash) when hosted, JSON files when run locally |
| Tests | Node's built-in test runner, with stand-ins for Redis and Google |
| Made with | Claude Code, directed and reviewed by the author |

An independent student project, not run by or affiliated with BMSCE. Everything a student sees is what they entered themselves; signed-out visitors can try the tools, and nothing they type is stored.

## What it does

- **Today:** a short list of what to do next, today's classes, CGPA with this semester's projection, SEE countdown.
- **Attendance:** log each class as present, missed or not held, catch up on the past week, paste the attendance table from the college portal, see what a few days away would cost, and how many classes can still be missed up to the last teaching day.
- **Courses:** CIE parts, the SEE score each grade needs, and "Aim for an SGPA", which finds the least demanding set of SEE scores for a target.
- **CGPA:** the calculator, AICTE activity points, backlogs, placement filters and finished semesters.
- **Planner:** timetable, a date and time for every SEE paper, a day-by-day study plan that stops at each paper, deadlines, and a calendar file (.ics).
- **Finish semester:** enter the grade card; the SGPA joins the CGPA, failed courses become backlogs, and the next semester starts empty.

## Run it

Needs Node 20 or newer. No packages to install. Optional settings go in a `.env` file (see `.env.example`).

```powershell
node server.js
```

Then open http://localhost:5178. Set `PORT` to use another port.

## Pages

| Page | What it is |
| --- | --- |
| `index.html` | 3D intro. Hold the button (or hold Space) to enter |
| `home.html` | Landing page. Signed out: the CGPA, SEE and attendance tools work on whatever the visitor types, and nothing is stored. Signed in on this device: the same page with the student's own semesters, courses and attendance |
| `login.html` | Sign in with a college Google account, or create an account with USN and password |
| `app.html` | Dashboard. New accounts go through a 5-step setup: about you, past semesters, courses and their CIE parts, marks and attendance, finish |
| `teacher.html` | Teacher and proctor view: students who chose to share their attendance and CIE standing with that teacher |

## Google sign-in and email (one-time setup, free)

Students sign in with their @bmsce.ac.in Google account and can email any teacher at @bmsce.ac.in from their own address. Teachers sign in the same way to see students who shared with them. Until you do the steps below, the Google button stays hidden and everything else works with USN and password; students' "Write to a teacher" opens their own mail app instead.

1. Go to https://console.cloud.google.com and create a project (free).
2. APIs & Services → Library → enable **Gmail API**.
3. APIs & Services → OAuth consent screen:
   - If BMSCE's Google Workspace admin will set this up for you, choose **Internal**. No Google review is needed and only @bmsce.ac.in accounts can use it.
   - Otherwise choose **External** and leave it in **Testing**. Add up to 100 student and teacher emails as test users. To open it to everyone, publish it; Google then reviews the `gmail.send` permission, which is free but needs a privacy policy page and a domain.
   - Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/gmail.send`.
4. APIs & Services → Credentials → Create credentials → OAuth client ID → **Web application**.
   - Authorized redirect URI: `http://localhost:5178/auth/google/callback` (and your real address later, like `https://pulse.example.com/auth/google/callback`).
5. Copy `.env.example` to `.env` next to `server.js` and paste in the client ID and secret, then start the server as usual with `node server.js`. The first line it prints says whether Google sign-in is on.

Only @bmsce.ac.in accounts get in: Google is asked to show only college accounts, and the server then checks the verified account's domain and address itself, so a personal Gmail is refused even if someone edits the sign-in link.

Never commit the client secret. Pulse never sees anyone's Google password; it stores only a Google refresh token, encrypted with a key in `data/secret.key` (or `TOKEN_KEY` if you set it).

## Forgot password

Pulse sends no reset emails. At sign-up every student picks a security question (from a list, or their own) and an answer. On the sign-in page, "Forgot your password?" asks for the USN, shows that question, and lets them set a new password with the right answer. Answers are not case-sensitive and ignore punctuation; they are stored only as salted scrypt hashes. Five wrong answers lock that account's reset for 15 minutes, and a successful reset signs out every other device. Students can change their question in Settings with their current password. Google accounts don't need one.

## Live on Vercel

Deploy with the Vercel CLI; pushing to GitHub does not deploy:

```powershell
vercel deploy --prod
```

- Vercel runs `server.js` as one serverless function. The build (`scripts/vercel-build.mjs`) packs the pages and `assets/` into `site-bundle.js` so they ship with it; nothing is served straight from disk.
- Accounts, sessions and sign-in lock counters live in an Upstash Redis database (the free plan is enough), connected through `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Locally, without those, Pulse uses the `data/` folder.
- `.vercelignore` keeps `data/`, `.env` files and the demo-credential files out of uploads.
- For Google sign-in on the live site, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with `vercel env add`, add your site's `/auth/google/callback` address as a redirect URI in Google Cloud, and deploy again.

## Putting it online

Any host that runs Node works. Behind HTTPS, also set `COOKIE_SECURE=1` and `PUBLIC_URL` to the https address, and add that redirect URI in Google Cloud. The server only answers to localhost and the `PUBLIC_URL` host; to open it from another device on your network, add that address to `ALLOWED_HOSTS` (comma-separated, like `192.168.1.5:5178`) and set `HOST=0.0.0.0`. Back up the `data` folder: it holds every account.

## How saving works

Every save carries the revision it was based on. If another device saved first, the server answers 409 with that copy and the browser merges the two (`mergeStates` in `assets/js/plan.js`), so edits from both survive. Unsent edits are kept on the device and go up on the next visit or when the connection returns.

With Redis, a request loads only the records it needs. Two indexes, `pulse:usn` and `pulse:share:<email>`, are built once from existing accounts on the first request after an upgrade (`pulse:schema` = 2).

## Tests

```powershell
node --test tests/
```

They cover the academic and planning maths, merging, and the server in both storage modes, against local stand-ins for Redis and Google. `DATA_DIR` points the server at another data folder.

## Security

- Only the site's pages and `assets/` are ever served: account data, `.env`, scripts and the server code can't be downloaded, whatever the letter case of the address.
- Passwords are scrypt hashes with a per-user salt; sessions are random tokens in an HttpOnly, SameSite cookie, renewed while the device is used (30 days).
- Sign-in is rate limited per address, and 10 wrong passwords lock that USN for 15 minutes; requests that change data must come from the same site and be JSON; a tab still showing another account can't save over the signed-in one; saves are size-checked and validated.
- Content Security Policy with hashes for the few inline scripts, plus `X-Frame-Options: DENY`, `nosniff` and a strict referrer policy.
- Mail goes only to @bmsce.ac.in addresses, from the student's own account, at most 20 an hour.
- A teacher sees a student only after the student turns sharing on for that teacher's address, and only a summary (attendance and CIE per course), never the full record. Only the real owner of that college address can sign in as it.

## API

| Endpoint | Does |
| --- | --- |
| `POST /api/signup` · `POST /api/login` · `POST /api/logout` | USN and password accounts |
| `GET /auth/google` · `GET /auth/google/callback` | College Google sign-in (`?as=teacher` for the teacher view) |
| `GET /api/state` · `PUT /api/state` | The signed-in student's data |
| `POST /api/mail` | Send `{ to, subject, text }` from the student's college Gmail |
| `GET /api/teacher/students` | Students who shared with the signed-in teacher |
| `GET /api/config` | Whether Google sign-in is set up |
| `POST /api/recovery/question` · `POST /api/recovery/reset` | Forgot password: show the question, reset with the answer |
| `PUT /api/recovery` | Change the security question (needs the current password) |
| `DELETE /api/account` | Delete the account and its data |

## Rules

Academic rules (attendance minimum, CIE eligibility, grade bands, percentage conversion) are in `assets/js/rules.js`, and each student can adjust them in Settings to match their batch's rule book. The branch list combines the B.E. programmes on bmsce.ac.in's Under Graduation page with ISE and the other B.E. departments the site lists.

## Credits

Icons from Lucide (ISC). 3D with three.js (MIT), loaded from jsDelivr. Set in Geist.
