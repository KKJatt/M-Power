# M Power: report

## Version 1.5.0: three new pages

- **Fuel & Air**: boost, boost target, intake air, charge air, high and low pressure fuel, ignition timing and the exhaust temperature after the catalyst. Each has a line of its last two minutes, from left to right, with the lowest and highest under it.
- **Trips**: this trip (distance, average, time, fuel, cost, average and top speed, standing), totals for today, 7 days, 30 days and all time, and the last five trips. All time is the car's own: the odometer, and the lifetime fuel its engine computer keeps. If the car does not give that fuel, it is the miles divided by the car's own average MPG, and the page says "fuel estimated".
- **Details**: about 80 more values of the engine computer on one page. What moves is read every few seconds, what hardly changes about every 15 seconds.
- **Record trips** (Settings, on from the start): records from when you open M Power on a drive, also while another app is on screen, and stops when the car is switched off.
- **Gas price** (Settings): type it in cents, 389 is $3.89 a gallon. Until then the cost shows "--".

The trip computer and the engine values come from idrive7-apps, an open project that may be used with credit (NOTICE). The pages themselves are new.

What only the car can prove: which of the engine values a G80 M3 answers, and whether it gives its lifetime fuel. They are known from BMW's other six cylinder engines of these years, so some may stay at "--". Compare what you can (oil, coolant, tank, battery) with the car before trusting the rest.

## Version 1.4.1: what changed

- The horsepower and torque dials can be set from 100 to 1500 (it was 3000).
- A new install starts on **Detect automatically**. It shows "BMW" until it knows the car, or when it can't tell. A car that already has saved settings keeps them.

## Version 1.4.0: what changed after the first drive

- **Overview**: the average MPG is the number on top, and the bar shows the MPG of right now. The total miles are gone; the odometer is on the Data page.
- **Gear**: a manual's gear now also comes from the engine computer, when the car's own signals tell none. A gear the car only sends when it changes is no longer lost either, which was a bug.
- **Shifter**: on Power, a manual has a small six speed shifter under the gear, with the knob in the gear you are in.
- **Dials near their end**: when horsepower reaches 86% of its dial, both big dials glow red, their bands run hot and beat, and M's three stripes light up under the number. The idea is the Dodge Viper's rpm gauge, which glows red and lights its emblem near the limit.
- **Wheelspin**: when the rear wheels turn clearly faster than the front ones under power, Power shows a sliding car with its tire marks, and amber light from both sides.
- **Speed**: it takes the number the cluster itself shows, if the car sends it, and asks twenty times a second instead of ten.
- **Car color** (Settings): 24 of BMW's own paints. The names are BMW's, the shades are matched by eye.
- **Horsepower dial** and **Torque dial** (Settings): type the number where the circle ends.
- **Full screen**: the bars go away after 2.5 seconds instead of 5.
- **First start**: a new install opened as a G80 M3. 1.4.1 changed that.
- **EST.** is gone from horsepower. It is still worked out from torque and engine speed.

What only the car can prove: whether the engine computer tells the gear, whether the car sends the cluster's speed and the wheels' speeds, and whether it answers how much fuel it uses. The Check page has a row for each. What the car doesn't send stays "--", the bar stays empty and the wheelspin sign stays away.

## Version 1.3.2: what changed

A full walkthrough on both screens, by touch and with the controller, looked for bugs. These are fixed, and a test now watches for nearly all of them:

- If the car set its clock back, the Data page could freeze on an old number and boost could stop. Ages no longer depend on the clock.
- If the car's tire units were changed in its own menu, the old tire numbers were read in the new unit for a moment (95 °F shown as 203). Now they show "--" until the car sends them again.
- The Check page in demo mode showed the demo's horsepower as the car's.
- With an engine computer that takes longer than a second, more than one request could be waiting.
- A headlight color was lost if the app closed or was hidden while your finger was still on the bar.
- Moving a headlight bar filled up Settings history. One visit is one entry now.
- Settings history could bring back the removed theme.
- The help pages could not be opened with the controller. Push it right on a row with a question mark.
- A car model that came late from the car was not used.
- If the Store's Renderer stopped while Settings were open, the page showed "--" instead of the car's values.
- A car that only tells its state when asked would have kept the peaks from the last drive.
- An impossible G reading shows "--", as an empty value does.

## Version 1.3.1: what changed

- There are four themes now: Fiona, Kyalami, M Blue and Stealth. A car that had the removed one saved starts in Fiona.
- The credit names KKJatt, his name on GitHub.

## Version 1.3.0: what changed

- **Seat color** (Settings): Black, Silverstone, Ivory White, Fiona Red, Kyalami Orange, Tartufo, Yas Marina Blue or Fjord Blue. These are the leathers BMW has offered for this M3 and M4. The shades on screen are matched by eye. "Same as the theme" is how it was before: orange with Kyalami, red with the rest.
- **Headlight color** (Settings): eight ready colors, or any color at all with three bars (color, white, brightness). The lights that come on when the app opens have it too.
- Both show the car as you pick, by touch or with the controller. Your badge, the BMW emblem and the paint never change color.
- **Average MPG** is on Overview with a bar (0 to 40), where the fuel in gallons was; the gallons are on the Data page. It is the car's own trip average, not something M Power works out.

## Version 1.2.0: what changed

**Numbers: nothing assumed**
- **G force** is the car's own value from the first reading. Nothing is taken off anymore, so on a slope it can show a little g while parked.
- **Tire pressures and temperatures** show "--" until the car has said which units it uses.
- **Boost** always comes from the engine computer. The "Boost source" setting is gone. The sport display's number is only on the Check page, raw, marked "scale not known". A car that still has the old setting saved starts normally.
- **Boost on the Data page** gets nearly all the requests now. Engine load, intake air or battery is asked for about every 0.6 seconds, one of them each time.
- **Cars with no confirmed torque figure** get the general dial, 800 lb-ft or 1000 Nm.
- **Tank sizes** are unchanged and now cite BMW in docs/SOURCES.md.

**Look: clean and flat**
- The left seat has your real badge, from your own photo, in place of the scrambled letters. The car's edges along the roof, pillars and mirrors are smooth.
- The stitching, glows, red underlines, slanted panels, dial rings and needle stubs are gone, on every page and in every theme.
- M Blue is the same black and graphite as Fiona, with blue only on gauges, bars and the selected tab.
- Overview's two sides share their rows, and the miles are under the car's name. Power's dials are about 20% bigger. Settings and the Check page have the same flat style.

## Values that still rest on something unconfirmed

I went through every value the app shows. These are shown as real, and this is what each one rests on. None could be checked without your car.

| Value | What it rests on | Why it is still shown |
|---|---|---|
| Fuel | BMW's unit isn't confirmed anywhere. I read it as whole liters. | Your first instructions asked for gallons and a note. **Compare it with your gauge first.** |
| Range, odometer | Read as kilometers. | Your first instructions list them that way (range as "probably"). Easy to compare with the cluster. |
| Horsepower | Torque x engine speed / 5252. | It's a calculation, not a dyno number. |
| Outside temperature, driving time, average mpg | Scales from idrive7-apps, an open project. BMW hasn't published them. | The cluster shows the same three. The average shows "--" if the car doesn't name its unit. |
| Tire pressures and temperatures | The step (0.1 of the car's unit, and minus 40 for temperature) is from idrive7-apps. | Shown only once the car names its units. Compare with the car's tire page. |
| G force | BMW's scale, raw x 0.002 - 65, from idrive7-apps and your instructions. | A sensor that is a little off shows as a little g. |
| Gear on a manual, from the car's signals | Numbers seen on a manual M4 (3 is neutral, 100 to 105 are 1st to 6th). | Any other number shows "--". The Gear test proves it on your car. |
| Speed as the cluster shows it | A field named so in the car's display data. Not confirmed on a car. | Used only within 3 mph and 8% of the measured speed. Otherwise the measured one shows. |
| Gear from the engine computer | A request an open app for manual cars uses (idrive7-apps). | 1 to 6 only. Anything else shows "--". |
| MPG of right now | Speed divided by the engine computer's fuel use (OBD 5E, or BMW's own 5656). | The bar stays empty without an answer. |
| Fuel & Air and Details | BMW's own identifiers and scales, from idrive7-apps. Not confirmed for this engine. | An impossible number shows "--", and so does a value the car refuses. |
| Fuel and mpg of a trip | The engine computer's fuel use. The car's own fuel counter takes over once it has been seen to agree with it. | Compare a full trip with the car's own average. |
| Wheelspin | The rear wheels' speed against the front ones'. | Shows only on real wheel speeds, with the engine pulling. |

Nothing else is worked out from a guess. The ends of the dials and bars (such as 30 psi and 8000 rpm) are only scales, not readings.

What follows is the report for 1.0.0, corrected where later versions changed something.

M Power is built and passes every test I could run without a car, on iDrive 8 and iDrive 7. Its first drive in a real M3 was with 1.3.2.

## 1. What's done and what isn't

**iDrive 8: done**
- Overview, Power, Data, Fuel & Air, Trips, Details, and all four themes: Fiona, Kyalami, M Blue and Stealth
- Full screen, Settings and the Check page
- The extra touches: headlights lighting up, the dials sweeping up and back once, and peak markers

**iDrive 7: done**
- The same pages, themes, Settings and Check page, laid out for the smaller screen
- Full screen is left out there, as you asked

**Tests**
- 1.5.0: iDrive 8, 950 checks passed. iDrive 7, 887 passed (Node 8). The 31-minute endurance run passed on both screens, with the new pages in it.
- 1.4.1: iDrive 8, 687 checks passed. iDrive 7, 639 passed, on the old software version BMW's screen uses (Node 8). The tests new in 1.4.0 fail on the version before it, as they should.
- The first 31-minute endurance run for 1.3.0 failed on both screens: sliding the headlight color bars slowly used up memory. That is fixed, a test now watches for it, and 1.3.1 passed the run on both screens. 1.3.2 and 1.4.0 passed it too (1.4.0: memory +0.4 MB in 31 minutes). 1.4.1 only changes a limit and a starting value, so it had no run of its own.
- The Store's own tools built M Power and installed it on their fake iDrive 7 and fake iDrive 8.
- Version 1.0.0 only: 38 iDrive 8 pictures were identical to the version marked `id8-ready`, so the iDrive 7 work changed nothing there. One Settings picture first came out different. The cause was how I had taken the reference picture (the list was scrolled differently), so I made the references again from `id8-ready` itself and all 38 matched.

**Not done:** nothing you asked for is missing. Section 5 lists what only your car can prove.

## 2. Screenshots

iDrive 8, Full screen off (top to bottom: Fiona, Kyalami, M Blue, Stealth):

![iDrive 8](docs/screens/idrive8.jpg)

iDrive 8, Full screen on:

![iDrive 8, Full screen](docs/screens/idrive8-full-screen.jpg)

iDrive 7:

![iDrive 7](docs/screens/idrive7.jpg)

The black strips are where BMW draws its own bars, back arrow and clock.

## 3. Seeing it move

That is best done in the car: turn on **Demo** in Settings and it plays a made-up drive, marked DEMO on every page. Turn it off again for real readings.

## 4. Decisions I made for you

**Readings**
- Fuel shows in gallons. BMW's unit for this signal isn't confirmed anywhere, so I took it as liters. **Check this against your gauge first.**
- The MPG bar on Overview runs from 0 to 40 mpg (0 to 25 L/100 km). Those ends are my choice.
- Speed, gear, torque and boost turn to "--" after 1.5 seconds without a new value, oil after 6, and fuel, range and miles after 35.
- Boost can go below zero at idle. The number shows it and the scale stays empty.
- Your horsepower and torque dials end at 600, which leaves room for a tune. Settings can change both. Boost ends at 30 psi. An unknown car gets 800 and 800, and so does the torque of a car with no confirmed figure.

**Gear**
- Reverse on a manual is read from a different signal than the other gears, because the first one may show neutral and reverse the same way.
- If a signal that worked before sends something unknown, the gear shows "--" instead of a guess.

**Peak markers**
- They only record while the Power or Data page is open, because that is the only time those readings are asked for. A new drive resets them, and holding a gauge resets that one.

**Look**
- The car sits exactly in the middle on iDrive 8.
- On iDrive 7 the car is on the left and all readings are on the right.
- Swiping past Details opens Settings.

**Car and Store**
- Car detection covers BMWs sold in the US from 2019 on. A code that fits more than one model shows "BMW", and you can pick the car in Settings.
- M Power asks the Store for its Renderer, version 0.8.0 or newer. The Store installs it with the app.
- I kept JattTube's settings history and its log page (a QR code you can photograph if something goes wrong), and left out its translations and "Stop all apps" row.
- KKJatt's repository is the only one I pushed to.

- GitHub did not let me upload the `id8-ready` tag from here (error 403), only the project itself. The tag is in the zip. In the repository, that same version is the commit `2a54ad8`. The car doesn't need the tag.

The complete list is in DECISIONS.md.

## 5. What I could not test without a car

- Whether your M3 sends each signal the way it is documented, including the fuel unit and the manual gear signals
- Whether the engine computer gives boost, and how fast
- Whether the car's software hands the app your VIN. If not, pick G80 M3 and Manual in Settings.
- The exact edges of the app area on a real iDrive 8 screen
- Real touch, the real iDrive knob, and readability in sunlight and at night
- Signing in to GitHub from the Store, and the install itself. I used the Store's own tools with its fake iDrive 7 and iDrive 8, not a real head unit.
- iDrive 7 in any real car

## 6. Installing it in your M3 from KKJatt/M-Power

The project is already in the repository, so there is nothing to upload. The Store has to be in your car first. If it isn't, install it from https://github.com/robertnisipeanu/mgu-store.

The repository is public, so no sign-in is needed. In the car, parked, with internet:

1. Open the **Store**, then **Sources**. If the project's old address is listed, remove M Power and that source first, or the car installs a second copy beside it.
2. Press **Add source** and type `KKJatt/M-Power`.
3. Choose **Branch**, then **main**.
4. Go to the **Store** page, open **M Power** and press **Install**. The car builds it, so give it a few minutes.
5. Go to **Settings**, **Restart head unit**. On iDrive 8 the app appears after the restart.

Later updates show up in the Store on their own, but install only when you press Update.

## 7. What to check first in the car

Do this parked, with the engine running:
1. Open M Power. It should say **G80 M3** and **MANUAL**. If not, choose them in Settings: the gear from the engine computer needs **Manual**.
2. Open **Settings**, **Check page**. Every row should say "yes" under "Car answers". Take a photo of it.
3. Compare **fuel**, **range** and the **miles** with your cluster, and the **tires** with the car's own tire page. If the gallons are far off, the unit is wrong. Tell me the raw value.
4. Open **Gear test**, engine running and clutch in, and go through neutral, 1 to 6 and reverse. Take a photo of each. The column **Engine computer** is the new one. If it stays at "--" while parked, look again while driving (a passenger).
5. Open **Boost test**. It should find a source and show a number near zero or below at idle.
6. Try each theme, then Full screen, and see whether anything is cut off at the edges.
7. Open **Fuel & Air** and **Details**, engine warm and running, and take a photo of each after 20 seconds. "--" then means your car does not give that value.
8. After a drive, compare **Trips** with the car's own trip distance and average. See what stands under **All time**: "from the car" or "fuel estimated".
9. Lock the car, come back later, and confirm it went to sleep as usual.

Have a passenger watch the Power page on the first drive.
