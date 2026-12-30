# M Power: release notes

## Version 1.6.9: battery current and temperature

- **Details**: battery current and battery temperature come from the battery's own sensor, which the M3 answers. They show only when the car says the reading is valid. Minus on the current should mean charging; that is not checked on an M3 yet.
- **Check page**, Engine values: shorter, without what the M3 refuses, and with the oil service history as the car sends it. Distance on this oil stays "--" until a source for it is found.

## Version 1.6.8: the gear stays

- **Gear**: on a manual the last gear stays on every page until the car tells another one, neutral or reverse, instead of turning to "--" when its signal pauses. New gears show as fast as before.
- It goes to "--" when the car is off, 5 seconds after the engine stops, or after 30 seconds without any word of a gear.

## Version 1.6.7: the M3's bucket seats

- **The car picture**: both front seats are the M3's bucket seats, with the open slots beside the badge. The driver's seat has its badge too, a little of it showing through the steering wheel. Every seat color works on them.
- **The steering wheel** stands straight, a little lower, and its marker is the red of the seats. It stays red with every seat color.

## Version 1.6.6: Details has its numbers when it opens

- **Details**: from the start of M Power, while the engine runs, its values are read slowly behind the other pages: from five seconds after the start, one small request a second, so the page is full after about a minute and a half and stays current from then on. Nothing is read this way on Timer and Health, or after M Power is left.
- **Details**: where the engine computer has no oil level, the car's own reading in quarters shows as an estimated percent ("75% est.").
- **Warm Up**: a manual's oil pan is there to look at. The Ready sign and its time go by the engine oil, then the coolant.

## Version 1.6.5: the oil pan on Warm Up, more sources for Details

- **Warm Up**: a manual shows the oil pan's temperature where an automatic shows its gearbox. It counts as warm from 140 °F, and the Ready sign waits for it when the car sends it.
- **Details**: battery current, battery temperature and alternator are also asked for in a second way, for a car that refuses the first. Oil above minimum shows the car's own dipstick reading in quarters where the engine computer has no amount.
- **Check page**: Engine values shows the new sources and five more answers, in place of four that are settled.

What only the car can prove: that the new sources answer. If they don't, those rows stay "--".

## Version 1.6.4: a steadier gear, tabs at the top in Full screen, a balanced Overview

- **Gear**: when the car's signal pauses or sends an unknown number for a moment, the last gear stays for up to 2 seconds instead of "--". A new gear, neutral and reverse still show at once.
- **Full screen** (iDrive 8): the page tabs are at the top, so the hand that swipes does not cover them. With Full screen off they stay at the bottom.
- **Overview** (iDrive 8): the same room on both sides of the car. The MPG bar is shorter, its label is just MPG, and Average MPG stays on top.
- **Warm Up**: the bar is blue up to the warm point, then green, then red.
- **Gearbox temperature**: only what an automatic's own gearbox computer answers, on Warm Up and Details. A manual shows none, as the engine computer's number for it only followed the coolant.
- **License**: M Power is now under PolyForm Strict 1.0.0. Other people's parts keep their own licenses.

What only the car can prove: that the gear no longer blinks "--" while cruising, and that an automatic's gearbox temperature shows.

## Version 1.6.3: Stay in M Sport, and a shorter Settings page

- **Stay in M Sport** (iDrive 8, off by default): starts each drive in M Sport and keeps it there through M1 and M2. Picking ROAD with the M Mode button leaves it for that drive. It needs its own tool, "Stay in M Sport", from the Store, and a restart of the head unit. It is the one thing M Power can ask the car to do.
- **Check page**: a new M Mode part shows what the car and the tool report, the last 20 changes, and buttons to switch to SPORT or ROAD now.
- **Settings**: a new order in one list. Dials and Car are one row each, each opening one screen.

What only the car can prove: everything about Stay in M Sport. It has run only against a simulated car.

## Version 1.6.2: gear, Details, swiping and fixes from the drive with 1.6.1

- **Gear**: a manual's gear now also comes from Display data 2, the signal a G80 M3 sends. One source sending an unknown number no longer hides another's gear, and display data without a gear keeps the last one.
- **Wheelspin sign**: it follows the car's own traction control status. The wheel speeds decide only on a car that never sends it. So it can stay dark when the wheels spin with DSC off, and it can show when stability control steps in. The Check page keeps the last 12 status changes. After a change of DSC mode while rolling, the sign may show for up to 5 seconds.
- **Details**: oil life by hours and fuel is at the right scale (it was read 100 times too big, so it mostly showed "--"). Battery charge comes from the car's own signal, with the engine computer as a fallback. Engine values shows four more readings.
- **Fuel & Air**: starts fresh with each drive, on a car that reports its state.
- **Health**: fault codes you read are hidden again after you leave M Power, when the drive ends or the car is switched off. Press the button to read them again. Their history is kept.
- **Swiping**: in Full screen the page names show for a moment after a swipe. In Settings, swiping back goes up one level, then out to Health.
- **Average MPG**: on Overview and Data it is now the all-time number, the same as All time on Trips. Where the car does not give its lifetime fuel, it is an estimate from the car's own average.
- **Trips**: the column titles and the line under Distance and Average use the theme's color.
- **Memory**: less is held for the car pictures, the fonts and the drawn frame, and unused code is gone.

What only the car can prove: how close the gear and the wheelspin sign come to the cluster (neither is expected to match it exactly), that battery charge shows, and that the fault codes hide as described.

## Version 1.6.1: a new Warm Up page, Fuel & Air from the start, less going on after you leave

- **Warm Up**: oil and coolant temperatures, and an automatic's gearbox oil, with the time to ready, a Ready sign and the safe rev limit. It lists only the times the engine was revved past that limit while cold. The everyday start log is no longer shown, though starts are still saved.
- **Fuel & Air**: its lines are kept from when M Power opens, on every tab but Timer and Health, and after you leave it, while the engine runs.
- **Leaving M Power**: only trips and the Fuel & Air lines go on. Trips stop when the car is switched off. Peak marks, g-force highs and wheelspin are only taken, and cold starts and cold revs only counted, while M Power is on screen. The highs start again with the next drive. The app itself stays loaded.
- **Details**: targets are read as often as the values beside them. The two particulate filter rows are gone.
- **Timer**: the BEST TIMES and LAST RUNS titles and the line under the clock use the theme's color.
- **Check page**: the new **Engine values** shows what the engine computer sends for the rows that stayed "--" or looked wrong, and marks answers older than ten seconds "(old)".
- **Fixes**: after you come back to M Power, no more made-up or wrongly warm engine starts in Warm Up or a false wheelspin sign. On a car whose engine computer gives no boost pressure, fuel use and a manual's gear keep their pace.

What only the car can prove: which values Engine values shows as answered, that videos in other apps play as before while Fuel & Air goes on, and that Warm Up's temperatures and time to ready match the drive.

## Version 1.6.0: Timer, Warm Up and Health, and fixes from the second drive

New pages:
- **Timer**: standing starts, rolling 60-130, 1/8 and 1/4 mile and 60-0 braking, with best times, the last 50 runs and the road's slope. **One-foot rollout** is in Settings.
- **Warm Up**: the oil on its way to warm, the rev limit until then, and your cold starts.
- **Health**: the service list, and the fault codes whenever you press the button, parked or driving.

From the drive with 1.5.0:
- **Gear**: it could drop the gear the car sends and fall back to the slower engine computer, which knows none at a standstill. It now stays with the car's own.
- **Current MPG**: the word INSTANT is gone. Under the bar stands the number, over the last three seconds and new every second.
- **Boost target** has a second, standard source, tried first.
- **Speed** is the cluster's, or rounded up like it.
- **Details** asks for several values at once, starts with what it has not shown yet, and keeps the last reading, gray once it is over a minute old.
- **Wheelspin** goes by the car's own traction control status, like the light in the cluster. Until that is seen to work, the wheels must differ about twice as much as before.
- **Gear test** on the Check page also shows what the display data holds.

What only the car can prove: that the gear shows at a light with the clutch down, that it gives a boost target, and that the traction status changes with the light.

## Version 1.5.0: three new pages

- **Fuel & Air**: boost, boost target, intake air, charge air, high and low pressure fuel, ignition timing and the exhaust temperature after the catalyst. Each has a line of its last two minutes, from left to right, with the lowest and highest under it.
- **Trips**: this trip (distance, average, time, fuel, cost, average and top speed, standing), totals for today, 7 days, 30 days and all time, and the last five trips. All time is the car's own: the odometer, and the lifetime fuel its engine computer keeps. If the car does not give that fuel, it is the miles divided by the car's own average MPG, and the page says "fuel estimated".
- **Details**: about 80 more values of the engine computer on one page. What moves is read every few seconds, what hardly changes about every 15 seconds.
- **Record trips** (Settings, on from the start): records from when you open M Power on a drive, also while another app is on screen, and stops when the car is switched off.
- **Gas price** (Settings): type it in cents, 389 is $3.89 a gallon. Until then the cost shows "--".

What only the car can prove: which of the engine values a G80 M3 answers, and whether it gives its lifetime fuel. They are known from BMW's other six cylinder engines of these years, so some may stay at "--". Compare what you can (oil, coolant, tank, battery) with the car before trusting the rest.

## Version 1.4.1: what changed

- The horsepower and torque dials can be set from 100 to 1500 (it was 3000).
- A new install starts on **Detect automatically**. It shows "BMW" until it knows the car, or when it can't tell. A car that already has saved settings keeps them.

## Version 1.4.0: after the first drive

- **Overview**: the average MPG is the number on top, and the bar shows the MPG of right now. The total miles are gone; the odometer is on the Data page.
- **Gear**: a manual's gear now also comes from the engine computer, when the car's own signals tell none. A gear the car only sends when it changes is no longer lost either, which was a bug.
- **Shifter**: on Power, a manual has a small six speed shifter under the gear, with the knob in the gear you are in.
- **Dials near their end**: when horsepower reaches 86% of its dial, both big dials glow red, their bands run hot and beat, and M's three stripes light up under the number.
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

## Version 1.3.0: what changed

- **Seat color** (Settings): Black, Silverstone, Ivory White, Fiona Red, Kyalami Orange, Tartufo, Yas Marina Blue or Fjord Blue. These are the leathers BMW has offered for this M3 and M4. The shades on screen are matched by eye. "Same as the theme" is how it was before: orange with Kyalami, red with the rest.
- **Headlight color** (Settings): eight ready colors, or any color at all with three bars (color, white, brightness). The lights that come on when the app opens have it too.
- Both show the car as you pick, by touch or with the controller. The badge, the BMW emblem and the paint never change color.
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
- The left seat has the real M3 badge. The car's edges along the roof, pillars and mirrors are smooth.
- The stitching, glows, red underlines, slanted panels, dial rings and needle stubs are gone, on every page and in every theme.
- M Blue is the same black and graphite as Fiona, with blue only on gauges, bars and the selected tab.
- Overview's two sides share their rows, and the miles are under the car's name. Power's dials are about 20% bigger. Settings and the Check page have the same flat style.

## Values that are not confirmed yet

BMW doesn't publish most of these. This is what each one rests on, and why it is shown.

| Value | What it rests on | Why it is still shown |
|---|---|---|
| Fuel | BMW's unit isn't confirmed anywhere. Read as whole liters. | **Compare it with your gauge first.** |
| Range, odometer | Read as kilometers. | Easy to compare with the cluster. |
| Horsepower | Torque x engine speed / 5252. | It's a calculation, not a dyno number. |
| Outside temperature, driving time, average mpg | BMW hasn't published the scales. | The cluster shows the same three. The average shows "--" if the car doesn't name its unit. |
| Tire pressures and temperatures | The step is 0.1 of the car's unit, and minus 40 for temperature. | Shown only once the car names its units. Compare with the car's tire page. |
| G force | BMW's scale, raw x 0.002 - 65. | A sensor that is a little off shows as a little g. |
| Gear on a manual, from the car's signals | Numbers seen on a manual M4 (3 is neutral, 100 to 105 are 1st to 6th). | Any other number shows "--". The Gear test proves it on your car. |
| Speed as the cluster shows it | A field named so in the car's display data. Not confirmed on a car. | Used only within 3 mph and 8% of the measured speed. Otherwise the measured one shows. |
| Gear from the engine computer | BMW's identifier 5881. | 1 to 6 only. Anything else shows "--". |
| MPG of right now | Speed divided by the engine computer's fuel use (OBD 5E, or BMW's own 5656). | The bar stays empty without an answer. |
| Fuel & Air and Details | BMW's own identifiers and scales, not confirmed for this engine. | An impossible number shows "--", and so does a value the car refuses. |
| Fuel and mpg of a trip | The engine computer's fuel use. The car's own fuel counter takes over once it has been seen to agree with it. | Compare a full trip with the car's own average. |
| Wheelspin | The car's own traction control status, whose numbers BMW hasn't published. The wheel speeds only on a car that doesn't send it. | Compare it with the cluster's light. The Check page keeps the last 12 changes. |

The ends of the dials and bars (such as 30 psi and 8000 rpm) are only scales, not readings.

## Tests (1.6.0)

- iDrive 8: 1109 checks passed. iDrive 7: 1043 passed. Both on Node 8, the version BMW's screen uses.
- A 31-minute endurance run passed on both screens, with steady memory.
- The Store's own tools built M Power and installed it on a simulated iDrive 7 and iDrive 8.
- In a real car so far: a drive with 1.3.2, one with 1.5.0 and a short, rough one with 1.6.0, in a 2024 G80 M3 with iDrive 8. With 1.6.0 the gear showed while moving, but not stopped with the clutch in. 1.6.0 has not had a detailed test.

## Screenshots

iDrive 8, Full screen off (top to bottom: Fiona, Kyalami, M Blue, Stealth):

![iDrive 8](docs/screens/idrive8.jpg)

iDrive 8, Full screen on:

![iDrive 8, Full screen](docs/screens/idrive8-full-screen.jpg)

iDrive 7:

![iDrive 7](docs/screens/idrive7.jpg)

The black strips are where BMW draws its own bars, back arrow and clock.

## What to check first in the car

Do this parked, with the engine running:
1. Open M Power. It should say **G80 M3** and **MANUAL**. If not, choose them in Settings: the gear from the engine computer needs **Manual**.
2. Open **Settings**, **Check page**. Every row should say "yes" under "Car answers". Take a photo of it.
3. Compare **fuel**, **range** and the **miles** with your cluster, and the **tires** with the car's own tire page. If the gallons are far off, the unit is wrong. Report the raw value.
4. Open **Gear test**, engine running and clutch in, and go through neutral, 1 to 6 and reverse. Take a photo of each. If the column **Engine computer** stays at "--" while parked, look again while driving (a passenger).
5. Open **Boost test**. It should find a source and show a number near zero or below at idle.
6. Try each theme, then Full screen, and see whether anything is cut off at the edges.
7. Open **Fuel & Air** and **Details**, engine warm and running, and take a photo of each after 20 seconds. "--" then means your car does not give that value.
   For what stays "--" or looks wrong, open **Settings**, **Check page**, **Engine values**, wait 10 seconds and take a photo: it shows what the engine computer sends for each, next to what the app reads from it.
8. After a drive, compare **Trips** with the car's own trip distance and average, and see what stands under **All time**: "from the car" or "fuel estimated".
9. At a light with the clutch down, engine on: move the lever and see whether the gear follows. If not, take a photo of **Settings**, **Check page**, **Gear test**.
10. Lock the car, come back later, and confirm it went to sleep as usual.

Have a passenger watch the Power page on the first drive.
