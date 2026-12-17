# USTED Nav — Product Hunt Launch Kit

Prepared: 2026-12-17  
Status: **CONDITIONAL GO** — launch after Henry’s final ROB field test and one full live regression pass.

## 1. Verdict

Product Hunt is worth doing for USTED Nav as a credibility, feedback, and discovery launch. It is not a replacement for campus distribution through WhatsApp groups, halls, class reps, lecturers, and campus posters.

Launch when:

1. Henry completes the ROB indoor field test.
2. The live outdoor and indoor journeys pass one final regression pass.
3. Screenshots/demo are captured from the production build.
4. KINGENIOUS can monitor comments for at least 8–12 hours.

### Readiness score: 7/10

| Area | Score | Evidence / gap |
|---|---:|---|
| Working public product | 9/10 | `https://ustednav.app` |
| Outdoor navigation | 9/10 | Search, routed ETA, Directions preview, live navigation |
| Indoor navigation | 8/10 | ROB plan, room-to-room routing, PDR; real-phone calibration still pending |
| Offline/PWA | 9/10 | Service worker, installable PWA, Android APK path |
| Differentiation | 9/10 | Indoor room-level navigation + QR/PDR path is the story |
| Social proof | 5/10 | Field testing exists, but collect one clean quote/permissions before launch |
| Launch assets | 4/10 | Copy is ready here; final screenshots/video still need capture |
| Support readiness | 7/10 | Feedback routes exist; assign one launch-day monitor |

## 2. Recommended positioning

### Primary promise

USTED Nav helps AAMUSTED students find buildings, entrances, rooms, and walking routes on campus — including inside ROB — without depending on mobile data after the first load.

### Listing name

**USTED Nav**

### Recommended tagline — 58 / 60 characters

```text
Offline campus maps with indoor room-to-room walking routes
```

### Backup taglines

```text
Campus navigation that works offline and inside buildings
Find any lecture room indoors or outdoors, even offline
```

### Short description

```text
USTED Nav helps students find lecture rooms, offices, halls, and entrances across AAMUSTED Kumasi. Search outdoors, follow walking directions, or continue indoors with floor plans and room-to-room routing.
```

### Topics to select

Choose only topics shown by Product Hunt at submission time. Best fits:

- Productivity
- Education
- Navigation / Maps, if available
- Android, if available
- Web Apps, if available

## 3. Product Hunt listing copy

### Headline

USTED Nav — offline campus navigation, indoors too

### Body

Getting lost on a large campus is rarely only an outdoor-map problem. Students also need to find the correct building entrance, floor, corridor, and room — sometimes with weak mobile data.

USTED Nav was built for AAMUSTED Kumasi with:

- Search for buildings, rooms, services, and people
- Routed walking distance and ETA, not just straight-line distance
- Turn-by-turn live walking navigation
- Category lists for lecture blocks, halls, offices, and facilities
- ROB ground-floor indoor navigation
- Entrance and room-to-room starting points
- Offline PWA support after the initial load
- Android app download for students who prefer the installed experience

Try searching for a lecture block, opening Directions, and starting a live walk. For indoor navigation, open ROB and route between two rooms.

### Pricing / access wording

Free to use.

Open the web app at `https://ustednav.app` or install/download the Android build from the landing page.

### Support

Use the product’s existing feedback/support route from the landing page. Do not publish a private email or internal admin address in the listing.

## 4. Maker’s first comment

```text
Hi Product Hunt — I’m KINGENIOUS, maker of USTED Nav.

I built it after seeing how hard it is for new students to find the right lecture room, office, or hall on a large campus — especially once they step indoors, where normal maps usually stop being useful.

USTED Nav helps you search a building or room, see the real walking distance and ETA, follow turn-by-turn directions outdoors, and continue inside ROB with floor plans and room-to-room routing. It is designed to work offline after the first load.

We have been testing it with real students on campus. I would especially love feedback on:

1. Is the indoor flow clear enough for a first-time user?
2. Does the route preview make the live-walk step obvious?
3. What would you expect from a campus map at a university with weak connectivity?

Thanks for trying it — harsh, specific feedback is welcome.
```

## 5. Gallery plan

Capture from the real production UI. Do not use mockups as screenshots.

| # | Image | Exact state to capture | Caption |
|---|---|---|---|
| 1 | Hero | Outdoor map with a selected building, routed ETA, and visible route | Search a room. Get the real walking route. |
| 2 | Route preview | Directions sheet with distance, walk time, steps, Start Walking, Clear | Preview the walk before you start. |
| 3 | Indoor plan | ROB ground floor with route from Main Entrance to Dept of Language Office Room 7 | Continue indoors with floor plans. |
| 4 | Room-to-room | ROB with Room 25 Entrance 1 set as start and another room as destination | Start from any room, not only an entrance. |
| 5 | Offline / install | Landing page or installed PWA/Android download surface | Built for weak campus connectivity. |
| 6 | Category discovery | Outdoor category list for Lecture Blocks | Browse places by category, then fly straight to one. |

If only five images are used, drop #6 or merge #5 into the hero caption.

### Screenshot rules

- Use real building/room names.
- Hide notifications, private tabs, tokens, emails, and unrelated browser UI.
- Use one consistent viewport per device class.
- Show the feature named in the caption.
- Do not exaggerate zoom level or crop out limitations dishonestly.

## 6. Demo video script — 60 seconds

**0–5s — Problem**

On-screen text: “Finding a new lecture room on a big campus is hard.”

Show a student searching for a room.

**5–18s — Outdoor route**

Search “T.L. Block,” open the card, show routed ETA, tap Directions.

**18–32s — Preview**

Show distance, walk time, steps, then tap Start Walking.

**32–50s — Indoor differentiator**

Open ROB, set one room as start, route to another room, show the indoor path and Start live walk.

**50–58s — Offline**

Toggle airplane mode or show the PWA/install surface with a caption: “Designed to keep working offline after first load.”

**58–60s — Close**

USTED Nav — `ustednav.app`

No voice-over is required. Add captions because many Product Hunt viewers watch muted.

## 7. Launch links and tracking

### Main listing URL

```text
https://www.ustednav.app/?utm_source=producthunt&utm_medium=launch&utm_campaign=2026-launch
```

### Direct map URL

```text
https://www.ustednav.app/map.html?utm_source=producthunt&utm_medium=launch&utm_campaign=2026-launch-map
```

### Indoor ROB URL

```text
https://www.ustednav.app/indoor.html?floor=rob_ground&utm_source=producthunt&utm_medium=launch&utm_campaign=2026-launch-indoor
```

Add the same UTM pattern to the Android download link only if the download endpoint preserves campaign reporting; otherwise track downloads separately.

### Metrics to record

| Metric | Source | Target / note |
|---|---|---|
| Product Hunt referrals | Analytics | Baseline for launch value |
| Landing-page sessions | Analytics | Compare with normal days |
| Map opens | Analytics/product events | Main activation signal |
| Directions opened | Product analytics | Intent signal |
| Live walks started | Product analytics | Strongest usage signal |
| Indoor rooms opened | Product analytics | Differentiator validation |
| Android downloads/installs | Download/PWA signals | Platform preference |
| Bugs reported | Launch log | Triage within 24h |
| Feature requests | Launch log | Next-release input |

## 8. Timeline

### T-14 to T-10 days

- Complete Henry’s ROB field test.
- Fix launch-blocking indoor issues only.
- Run outdoor/indoor regression on production URLs.
- Get permission for one short student tester quote, if used.

### T-9 to T-7 days

- Capture final screenshots.
- Record/edit the 60-second demo.
- Finalize logo/thumbnail files.
- Test every UTM link.
- Confirm Android APK and PWA install paths.

### T-6 to T-3 days

- Submit/prepare the Product Hunt draft if the interface allows it.
- Send personal notes to real testers/users.
- Prepare campus/community announcement drafts.
- Confirm launch-day support coverage.

### T-1 day

- Freeze nonessential changes.
- Recheck production.
- Send one reminder with the exact Pacific launch time.
- Prepare first comment and reply snippets.

### Launch day — Tuesday to Thursday Pacific Time

- Publish at the planned Pacific morning slot.
- Post maker comment immediately.
- Monitor and reply throughout the day.
- Share the live link once from owned channels.
- Log every bug and request.
- Avoid unrelated deployments unless fixing a launch blocker.

### T+1 to T+7 days

- Thank commenters.
- Fix top launch bugs.
- Follow up with anyone who reported an issue.
- Publish a short lessons-learned update.
- Decide the next release from actual feedback.

## 9. Outreach messages

### Existing tester/user — personal message

```text
Hi [Name], we’re launching USTED Nav on Product Hunt today.

If you have a minute to try the indoor ROB route or the outdoor Directions flow, honest feedback would really help. I’m especially interested in whether the starting-point and live-walk steps are clear.

Here’s the launch page: [LINK]
```

### Campus/community announcement

```text
USTED Nav is launching on Product Hunt today.

It helps AAMUSTED students find buildings, rooms, and walking routes on campus — including indoor routes inside ROB — and is built to work offline after the first load.

If you try it, I’d love your honest feedback on what is clear, confusing, or missing:
[LINK]
```

### Reminder — two hours before launch

```text
Quick reminder: USTED Nav launches on Product Hunt at [TIME PT / TIME GMT].

If you tested it, a short honest comment about the indoor or outdoor navigation would mean a lot. No pressure to upvote — real feedback is more useful.
```

### Thank-you

```text
Thank you for checking out USTED Nav and for the feedback. I’m going through every comment today and logging bugs/requests for the next release.
```

## 10. Launch-day reply templates

### Feature question

```text
Yes — [direct answer]. In the current build, [one concrete example]. The main limitation is [honest limitation], and that is currently handled by [workaround/roadmap].
```

### Bug report

```text
Sorry about that, and thank you for reporting it. I’ve logged it as [short issue]. If you can share the device/browser and the room or route you used, I’ll follow up here once it is fixed.
```

### Feature request

```text
That’s a useful suggestion. I’ve added it to the post-launch list. I’m prioritising [actual next priority] first because [reason], but this is now tracked.
```

### Comparison with Google Maps

```text
Google Maps is excellent outdoors. USTED Nav focuses on the campus-specific parts Google Maps usually does not solve: named entrances, lecture-room metadata, indoor floor plans, room-to-room starts, and offline use after the initial load.
```

### Offline question

```text
After the first load, the PWA caches the app shell and core data so key flows can continue without mobile data. The first visit still needs a connection to load the map/data.
```

## 11. Pre-launch blockers

Do not launch until these are checked:

- [ ] Henry’s ROB field-test results reviewed
- [ ] Production outdoor search → Directions → Start Walking tested
- [ ] Production indoor room-to-room route tested
- [ ] Arrival announcement fires once in live nav
- [ ] Category pills frame items instead of zooming off-plan
- [ ] Android download and PWA install paths tested
- [ ] Food dock does not block map controls
- [ ] No private keys, stats keys, tokens, or admin links in screenshots/copy
- [ ] UTM links tested
- [ ] Gallery and demo use real UI
- [ ] Maker available for the launch window
- [ ] Support inbox/feedback route monitored

## 12. Copy risks to avoid

- Do not claim “works fully offline” without the first-load qualification.
- Do not claim every building/room is mapped unless verified.
- Do not present the old 50/50 food experiment as current if the product now uses the fixed dock for everyone.
- Do not invent user counts, university adoption, or testimonials.
- Do not promise hardware-perfect indoor positioning; describe QR/start-point + PDR accurately if mentioned.
- Do not ask supporters to upvote. Ask them to try it and give honest feedback.

## 13. Final launch asset checklist

- [ ] Logo/thumbnail exported from existing `logo.png` or `icons/icon-512.png`
- [ ] Hero screenshot
- [ ] Route preview screenshot
- [ ] ROB indoor screenshot
- [ ] Room-to-room screenshot
- [ ] Offline/install screenshot
- [ ] 60-second captioned demo
- [ ] Product URL with UTMs
- [ ] Maker first comment finalized
- [ ] Supporter message list
- [ ] Launch-day monitor assigned
- [ ] Metrics sheet/log created
