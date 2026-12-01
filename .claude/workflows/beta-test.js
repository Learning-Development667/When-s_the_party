export const meta = {
  name: 'beta-test',
  description: 'A beta test round: six tester personas use the app like real people, then a judge reproduces and ranks what they found',
  whenToUse: 'Before calling a batch of changes finished, and regularly on the way to launch. Pass args { round: N } to rotate to a different set of testers each time (or { personas: ["key", ...] }).',
  phases: [
    { title: 'Test', detail: 'six personas, each a different kind of user' },
    { title: 'Judge', detail: 'merge, reproduce or refute, rank for Mark' },
  ],
}

// The tester pool. Each round takes six, rotating, so every round looks at the app differently.
const POOL = [
  { key: 'organiser', who: 'The organiser of a big group (12 to 20 people) planning a birthday weekend. Creates the group, invites everyone, chases people who have not filled in, suggests and confirms the party. Checks the answers make sense at that size and that the screens cope with lots of names.' },
  { key: 'reluctant', who: 'The reluctant friend who gets a WhatsApp invite link, has never heard of the app, does not read anything, is signed out or signed in as someone else, and just wants to say when they are busy and leave. Every moment of confusion counts as a finding.' },
  { key: 'shifts', who: 'A shift worker (nurse or police) on a cycle such as 3 weeks on, 1 off, with nights and part days. Uses repeats, cycles, part days and Maybe heavily. Checks the group sees exactly what they meant.' },
  { key: 'parent', who: 'A parent who can only do weekends outside school holidays, sometimes only an afternoon or an evening. Marks free days rather than busy days. Checks the evening filter, part days and that untouched months are handled honestly.' },
  { key: 'access', who: 'An accessibility tester: keyboard only, a screen reader (check names, roles, live regions with the accessibility tree), 200% text, reduced motion, dark mode, high zoom. Judges against WCAG 2.2 AA and Apple and Google touch target sizes.' },
  { key: 'smallphone', who: 'Someone on a small, cheap Android phone (360 by 640) with a flaky connection: goes offline mid-edit, comes back, closes the app suddenly. Checks nothing is lost, nothing hangs on "Sending..." or "Saving...", and the layout never clips.' },
  { key: 'twophones', who: 'Someone with an iPhone and an iPad (two browser contexts on the same account) who edits dates, parties and settings on both, sometimes at the same moment. Checks nothing is overwritten or goes stale.' },
  { key: 'abroad', who: 'A friend living abroad (Sydney, New York, Madrid: set the browser timezone) in a UK group. Checks dates, weekdays, voting deadlines, countdowns and "today" are right for them and agree with what UK friends see.' },
  { key: 'importer', who: 'A heavy calendar user who imports their calendar file (.ics from Google, Outlook, Apple) on the web, with all-day events, multi-day trips, reminders, recurring events, cancelled events and time zones. Checks the import marks what a person would agree with, and never overwrites their own marks.' },
  { key: 'admin', who: 'A group admin who renames the group, changes the background, resets the invite link, removes someone, hands the group over, leaves, deletes the group, and finally deletes their account. Checks every step is safe, confirmed and leaves no mess for the others.' },
  { key: 'parties', who: 'A party planner running several parties in one group: suggests, edits, moves dates, lets voting close, reopens, confirms, cancels. Checks votes, badges, Home, countdowns and other groups all stay right.' },
  { key: 'privacy', who: 'A privacy-minded user (and a mild attacker). Checks what other members can and cannot see, that nothing leaks between groups, that why a day is busy is never shared, and probes the Firestore security rules from the browser with their own signed-in account.' },
  { key: 'reviewer', who: 'An App Store and Google Play reviewer going through the store review notes: every screen, account creation and deletion, Sign in with Apple, privacy policy, child safety, permission prompts and wording, anything that would get the app rejected.' },
  { key: 'copy', who: 'A copy editor reading every piece of text in the app: UK English, no em dashes, friendly and plain, correct plurals ("1 people"), labels that match what they do, and any text that contradicts the numbers or colours on screen.' },
]

const pick = () => {
  if (args && Array.isArray(args.personas) && args.personas.length) return POOL.filter((p) => args.personas.includes(p.key))
  const round = Math.max(1, Number((args && args.round) || 1))
  const start = ((round - 1) * 6) % POOL.length
  return Array.from({ length: 6 }, (_, i) => POOL[(start + i) % POOL.length])
}
const TESTERS = pick()
log(`Testers this round: ${TESTERS.map((t) => t.key).join(', ')}`)

const COMMON = `
You are a beta tester for "The Get Together" (this repository): a Preact PWA plus Capacitor store apps that helps a group of friends find a date when everyone is free and agree a party. Read docs/BUILD_BRIEF.md and the recent entries at the end of docs/DECISIONS.md first, so you know what is intended and what was just changed.

Test it like a real person would use it, then judge by common sense: what a sensible user would expect to see and do. Past rounds found that the most damaging bugs were not crashes but answers that looked wrong to a group of friends (wrong colour, wrong best date, contradictory text), so look hard for those as well as anything broken.

HOW TO RUN IT
- Make a scratch folder with mktemp -d and keep all your scripts, screenshots and notes there. Do not edit, commit or push anything in the repository.
- Local servers: the Firebase emulators (auth on 9099, firestore on 8080, project demo-get-together) and the app on http://127.0.0.1:5174 talking to them. If they are not running, start them (detached, so they keep running): npx firebase emulators:start --only auth,firestore --project demo-get-together, and VITE_USE_EMULATORS=1 npx vite --host 127.0.0.1 --port 5174 --strictPort. Never stop servers someone else started. Never use the real Firebase project.
- Drive the app with Playwright (pre-installed: const { chromium, devices } = createRequire(import.meta.url)('playwright')). The login page opens on "Create account": fill #email and #password, click 'form button[type=submit]', then fill #pf-name and click "Let's go". Use unique emails (your persona name plus a counter). Phone sizes mostly (devices['iPhone 13'], or 360 by 640 for small Android).
- For logic, import the real functions in node scripts (src/lib/scoring.js, src/lib/dates.js, src/lib/icsImport.js and others).
- Never print secrets or anyone's personal data.

WHAT TO REPORT
Only real problems a user would notice or be misled by. For each: a plain-English title Mark (the owner, not a developer) would understand, severity, exact steps or a script that reproduces it, expected vs actual, evidence (file:line, screenshot path or script output), and a suggested fix. Prefer a few solid, reproduced findings over many guesses. In "covered", list what you tried that was fine.`

const FINDINGS = {
  type: 'object',
  properties: {
    covered: { type: 'array', items: { type: 'string' } },
    findings: { type: 'array', items: { type: 'object', properties: {
      title: { type: 'string' },
      severity: { type: 'string', enum: ['wrong-answer', 'broken-flow', 'data-loss-or-privacy', 'store-rejection-risk', 'confusing', 'cosmetic'] },
      steps: { type: 'string' }, expected: { type: 'string' }, actual: { type: 'string' },
      evidence: { type: 'string' }, fix: { type: 'string' }, reproduced: { type: 'boolean' },
    }, required: ['title', 'severity', 'steps', 'expected', 'actual', 'evidence', 'fix', 'reproduced'] } },
  },
  required: ['covered', 'findings'],
}

phase('Test')
const got = (await parallel(TESTERS.map((t) => () =>
  agent(`${COMMON}\n\nYOU ARE: ${t.who}\nYour persona name, for emails and file names, is "${t.key}".`, { label: `test:${t.key}`, phase: 'Test', schema: FINDINGS })
    .then((r) => r && { persona: t.key, ...r })))).filter(Boolean)
const raw = got.reduce((n, r) => n + r.findings.length, 0)
log(`${raw} raw findings from ${got.length} of ${TESTERS.length} testers`)
const missing = TESTERS.map((t) => t.key).filter((k) => !got.some((r) => r.persona === k))
if (missing.length) log(`No report from: ${missing.join(', ')}`)

phase('Judge')
const report = await agent(`${COMMON}

You are the JUDGE for this round. The testers' raw findings and what they covered (JSON):
${JSON.stringify(got, null, 1)}

1. Merge duplicates (same root cause = one item).
2. For each, try hard to REFUTE it: read the code and reproduce it yourself (script or browser). Drop it if it does not reproduce, is already fixed in the current code, or a sensible person would agree with the app.
3. Rank survivors: data loss or privacy, wrong answers, store rejection risks, broken flows, confusing, cosmetic.
4. For each: a plain-English description for Mark, and the technical cause and fix for the developer.
Also list what was tested and fine, and the gaps nobody tested (so the next round can pick personas to cover them).`, {
  label: 'judge', phase: 'Judge', effort: 'high',
  schema: {
    type: 'object',
    properties: {
      confirmed: { type: 'array', items: { type: 'object', properties: {
        rank: { type: 'number' }, title: { type: 'string' }, severity: { type: 'string' },
        forMark: { type: 'string' }, technical: { type: 'string' }, fix: { type: 'string' }, evidence: { type: 'string' },
      }, required: ['rank', 'title', 'severity', 'forMark', 'technical', 'fix', 'evidence'] } },
      dropped: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, why: { type: 'string' } }, required: ['title', 'why'] } },
      testedFine: { type: 'array', items: { type: 'string' } },
      gaps: { type: 'array', items: { type: 'string' } },
    },
    required: ['confirmed', 'dropped', 'testedFine', 'gaps'],
  },
})
return { testers: TESTERS.map((t) => t.key), rawCount: raw, report }
