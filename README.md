# Andon 8D: 8D problem solving inside Jira

**Andon 8D** runs 8D (Eight Disciplines) problem solving inside Jira, and it remembers what every past problem taught you.
It is built for manufacturing quality teams, such as automotive suppliers, who must answer customer complaints on the customer's clock.

> Entry for **Atlassian Codegeist 2026**, category **Apps for Specialized Industries** (manufacturing / automotive).
> Demo video: https://youtu.be/j02WW899xSo

![8D board](docs/board.png)

## Install for judges

**[Install Andon 8D (Jira + Confluence)](https://developer.atlassian.com/console/install/2bcecdfd-4e59-4851-b0d9-0830f016f9ff?signature=AYABePIGFx7ZTtG0jyvtHt5THIAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBEIp3w9GRW%2FaIC63%2FAom%2BLgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLJ6hjDcYYZv5jMX8gIBEIA7sFLbwygeKD%2FtSacsbmgxYHIde0apac8aT9fi9i9u%2BDqHPISL1ROopuxYNIazCUxQEcEmsqBZswHH5DkAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFHbIr1dzAM3Z0iMkFdrdeeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMPTENVrvU8SYUY0ZnAgEQgDtpSx1H2Kkj7bVcj5CE3qbj8tUJdB%2F5m%2BhyHz8ng1q%2FeAjW4mAqxfMTcI0kDSaOLdaownm2bL7EzMktMQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAb3mvcM2zXPJKFeVNZNjeuwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwE1%2BlzSp1NOxVu6TUCARCAO8FuTJ6ncxmb91QiGL%2FJYtytiXmNJhtK6dpdeaABzGb687utoUt%2BAAjwAFq8qYTwibvgqfTvJfLWdCumAgAAAAAMAAAQAAAAAAAAAAAAAAAAAB8e2b7oQgUYsyodzatGMAf%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKDn7ri0qCVLaK%2FJM5XT5oCBmHFB7n2R3alPCqheE1ZFKKkNazV2fRivZBxIdI9DG%2FFOiDm6w6Em0w3AqlUa6H4UZ0%3D&product=jira&product=confluence)**. This is the production build, shared with anyone.
After installing, open any Jira issue, use the apps button next to the title → **Andon 8D** → **Start 8D**. The board is under **Apps → Andon 8D board**. The Rovo agent is **8D Coach**.

## The problem

When a car maker rejects a supplier's parts, three clocks start. The supplier must **contain** the problem within 24 hours, have **permanent corrective actions** in about 10 days, and **close** the 8D within about 30 days.
Most suppliers, especially the small and mid-size tiers that make up the supply chains in Thailand and the rest of Southeast Asia, still run 8Ds in spreadsheets. Deadlines slip unseen. Root causes are guessed rather than proven. The lesson of last year's 8D sits in a file nobody opens, so the same failure comes back.

## What Andon 8D does

| | |
|---|---|
| **8D panel on the Jira issue** | One click turns a complaint into an 8D. The panel walks the team through D0–D8. A **gate** lists exactly what is still missing before a discipline can close: a cross-functional team, 2+ "is not" facts, containment verified, two proven root causes, validation data… |
| **Customer clocks** | D3 containment (24 h), D5 corrective action (10 days), D8 closure (30 days), each shown as met / late / open / overdue, with an andon light (red = a deadline is missed). |
| **Lessons-learned recall** | While D2 is written, Andon 8D compares the problem with every past 8D on the site (TF-IDF similarity, boosted for the same part number). It shows their **verified root causes, fixes and the lesson learned**, before the team starts guessing. |
| **Real Jira tasks** | Containment (D3) and implementation (D6) actions become linked Jira tasks. When a task is done in Jira, the 8D follows. |
| **Fishbone + 5-Why (D4)** | Causes on an Ishikawa diagram across the 6M. Each is verified or ruled out. Andon 8D requires **two** root causes, one for why the problem *occurred* and one for why it *escaped detection*, each proven by a 5-Why chain. |
| **8D board** | A global Jira page: every 8D, its stage, its clocks, a Pareto of root-cause categories, and **repeat offenders** (part numbers with more than one 8D). |
| **Confluence report** | One click publishes (or updates) the full 8D report in a Confluence space, ready for the customer. |
| **Rovo agent "8D Coach"** | Three Rovo actions: *Get 8D status*, *List overdue 8Ds* and *Find similar past 8Ds*. Ask "Which 8Ds are past a customer deadline?" or "Have we seen burrs on a punched hole before?" and the agent answers from the real records. |

![D2 lessons learned](docs/lessons.png)
![D4 fishbone](docs/fishbone.png)

## How it is built

- **Atlassian Forge**, Custom UI (React + Vite) for `jira:issuePanel` and `jira:globalPage`, and a Forge function for resolvers and Rovo actions. Runtime `nodejs24.x`.
- **Data lives in Jira.** Each 8D is an issue property (`andon8d`) on its issue. A `jira:entityProperty` module indexes stage, part, customer, open/closed and opened date, so one JQL search (`andonStage IS NOT EMPTY`) returns every 8D with its data (`properties=andon8d`).
- **No outside servers and no egress.** Every product call runs `asUser()`, so Jira and Confluence permissions apply. The app is eligible for *Runs on Atlassian*.
- **No external AI.** Lessons-learned recall is plain TF-IDF in `src/lib/eightd.js`. Rovo supplies the language model for the 8D Coach.
- **One pure 8D model** (`src/lib/eightd.js`) holds the stages, gates, clocks, similarity, Pareto and the Confluence storage-format report. The panel, the board and the Rovo actions all use it. It is unit-tested (`npm test`).

```
manifest.yml            jira:issuePanel, jira:globalPage, jira:entityProperty, rovo:agent, 3 × action
src/index.js            resolvers (state, gates, Jira tasks, similarity, board, Confluence) + Rovo action handlers
src/lib/eightd.js       the 8D model (pure, tested)
src/agent/prompt.txt    8D Coach prompt
static/app/src/         Custom UI: Panel.jsx, Fishbone.jsx, Board.jsx
scripts/seed-demo.mjs   demo data: a fictional Thai auto-parts supplier with 11 past 8Ds
test/                   node:test unit tests
```

## Install and run

```bash
npm install
npm run build            # builds the Custom UI
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira
forge install --site <your-site>.atlassian.net --product confluence   # for the report
npm test
```

Demo data (optional):
```bash
ATLASSIAN_SITE=<site>.atlassian.net ATLASSIAN_EMAIL=<you> ATLASSIAN_TOKEN=<api token> npm run seed
```
Open any issue, choose **Andon 8D** from the issue's apps button, and press **Start 8D**. The board is under **Apps → Andon 8D board**.

## How it was made

Saran Pol, a solo developer in Thailand, built Andon 8D during Codegeist 2026 **with help from an AI coding assistant (Claude Code)**. The demo video uses real screen recordings of the working app, with a synthetic narration voice and captions. All companies, customers, people and part numbers in the demo data are fictional.

## License

MIT
