# Decisions

What was unclear, and the safe simple choice made.

**Readings**
- Fuel: BMW's unit for the tank level is not confirmed anywhere we could read, so it is shown in gallons (taken as liters), never as a percentage. Only the Data page shows it.
- How old a value may be before it shows "--": 1.5 s for speed, engine, torque, gear and boost, 6 s for oil, 35 s for fuel, range and miles.
- Below outside air pressure (idling, lifting) boost shows a negative number and the scale stays empty.
- The dials end at about 1.25 x the car's stock figure, rounded up to the next 100. G80 M3 manual: 600 hp and 600 lb-ft, which leaves room for a tune. Unknown car: 800 and 800. A car whose torque no source gives: 800 lb-ft or 1000 Nm, not worked out from its horsepower. Boost: 30 psi.
- Boost is only ever the engine computer's. The sport display's number has no confirmed scale, so it is on the Check page only, raw. An old saved "Boost source" is ignored.
- Boost also shows "--" when the last outside air reading is too old to subtract.

**Units**
- Settings, Units: US (default) or metric, on every page. Metric: km/h, km, C, L, L/100 km, Nm, bar, and horsepower as PS, as BMW gives it in Europe. The metric dials have ends of their own, so the numbers on them are round.
- What the car itself is set to does not matter: its tire pressures, tire temperatures and average are read with the unit it reports. Without a reported unit both show "--"; the size of a number is never used to tell its unit.

**Data page**
- Engine speed, horsepower, torque and boost have a bar; engine load is a number only. The engine speed's bar ends at 8000, the others end where the Power page's dials do. The marks are the same peaks as on the Power page.
- The g circle: up is pulling away, down is braking, left and right are the bends. Its rings are 0.5 and 1 g. The four numbers around it are the highest each way; holding the circle starts them over, and so does a new drive.
- G is the car's own value, from the first reading. No zero is taken: it would take off the slope the car happens to stand on.
- Engine load, intake air and battery voltage are asked from the engine computer only while the Data or Check page is open, one of the three about every 0.6 seconds; every other request is for boost. One refused three times is not asked again, which now takes about 6 seconds. The Power page asks for nothing but its own pressure.
- Not confirmed on a real M3: g forces, tires, average, driving time, outside temperature.

**Gear**
- Reverse on a manual comes from DataPowerTrain2 before anything else, because the first manual source shows the same number for neutral and maybe for reverse.
- A manual's three forward-gear signals (DisplayDataServer2, display data, cluster gear): whichever tells a new gear first is shown, and for 0.6 s another cannot contradict it, as it may only be late. One that sends an unknown number does not hide another's gear; "--" when none tells one.
- A gear the car told stays until another gear, neutral or reverse is told, whatever the signal does meanwhile (an unknown number, an empty answer, a pause). While the car's signals tell none, the engine computer is asked and can tell a new gear, but not neutral; so after 30 s without a word from either it is "--". Also "--" 5 s after the engine was last seen running, and at once when the car is off. Not kept: reverse from the gear selection, and a gear on a car where only the engine computer tells it.
- DisplayDataServer2's numbers were read on a 2024 G80 M3 manual with iDrive 8, parked, through the gears: 2 reverse, 3 neutral, 100 to 105 1st to 6th.
- A gear stays while its struct keeps coming without it: that is no word of another gear. Silent for 1.5 s, it is dropped as before.

**Peak markers**
- They keep real readings only. Torque, horsepower and boost are read only while the Power or Data page is open, so a peak reached on another page is not seen.
- A new drive (the car was parked and switched off, then drives again) starts them over. The demo has its own.

**Car**
- The table has BMWs sold in the US from model year 2019 on. M cars the kit cannot run on (F80, F82) are not in it.
- A model code that vPIC gives to more than one car shows "BMW".

**Look**
- Overview shows the average MPG with a bar where the fuel in gallons was; the fuel is on the Data page. It is the all-time number, the same as All time on Trips (below), on Overview and on Data. In metric it says AVERAGE L/100 KM.
- The MPG bar runs from 0 to 40 mpg (0 to 25 L/100 km in metric, where less is better). The ends are only a scale; a higher average fills it.
- The car stands exactly in the middle on iDrive 8, in line with the bar below.
- The odometer is under the car's name with the transmission, small and gray, and there is no page name beside "M POWER".
- No theme tints the whole screen. Fiona is neutral charcoal with red only in the scales, bars and the selected tab. M Blue is the same black with blue.
- There is no dark theme for driving after sunset: the car dims its own screen. A car that has an earlier theme saved that is gone now starts in Fiona.
- Kyalami is BMW's name for the orange seats (Kyalami Orange). That theme also shows the car's seats in orange.
- Full screen makes everything on the page larger by the same amount. Nothing is stretched.
- Seat color has only leathers BMW has offered for the G80 M3 and G82 M4 (docs/SOURCES.md). Which ones can be ordered differs by year and country. The shades are matched by eye, since BMW publishes no screen values.
- Seat and headlight color start as they were (the theme's seats, purple lights), so an update changes nothing until something is picked. Your own pick of seats wins over Kyalami's orange.
- Only the leather and the lamps are recolored. The badge, the BMW emblem, the paint and the black parts of the seats stay as in the photo.
- The headlight's bars are color, white and brightness, not red, green and blue: every color can be reached and it is easier with a finger. The red, green and blue numbers are written under the car. A color bar moved while the light is white or off starts at the pure, bright color.
- The headlight color is saved when the finger lets go, and the car beside it follows a few times a second, to stay light on the screen's computer.
- The seat's badge is cut from a photo of a real one (art/seat-badge.png). tools/make_car.py scales it once for each size and writes where it is to apps/m_power/badge.js, so Kyalami's orange seats leave its red stripe alone.
- The front seats are M bucket seats, with the open slots beside the badge. art/seat.png is made from a photo of a real one: the leather is the photo's, the black frame round the slots is drawn. The driver's seat is the same one mirrored, with its own badge.
- The steering wheel is the car picture's own, set a little lower and nearer the seat's middle, so the driver's badge shows a little through it. Its marker is the red of the seats and stays red with every seat color.
- The car pictures for Full screen and iDrive 7 are now stored exactly as wide as they are drawn, so nothing in them is resized on the screen. The car's size on the page is the same.
- The panel lines on Overview are gone altogether: the page is cleaner with its two sides standing free.
- Every number is moved by the same amount to its left edge, so it stands still when its first digit changes. A 1 at the front therefore starts a few pixels further in.
- Power on Full screen: the dials are 1.2 times as large, not more, so they stay clear of the gear.
- The highest reading's mark is purple in Fiona, white in M Blue and Stealth, pale orange in Kyalami.
- Settings lists rest on whole rows, so none is cut off at the bottom.
- Past the Data page a swipe opens Settings, as the bar's order suggests.

**Settings**
- One flat list, no groups. The two dials are one row and one page, and so are the car model and transmission. Each setting keeps its own saved key, default and help.
- Car, seat and headlight colors stay three rows. One page for all of them, without scrolling or tabs, left no room for the color names and squeezed the headlight's three bars.
- On the Dials page, Set keeps what was typed for either dial. On the Car page a pick stays on the page, so both can be set in one visit.
- Settings has a history and a log page (a QR code, only shown when opened). There is no "Stop all apps" row, as M Power has no service, but M Power still obeys when another app of the kit uses it.
- M Power is in English.

**iDrive 7**
- The car stands on the left, and every reading is in two columns on the right, sharing their rows. The odometer is under the car's name there too.
- Nothing is drawn where BMW keeps its back arrow (left) and its clock and status icons (top right).

**Store**
- M Power asks the Store for its Renderer, 0.8.0 or newer, which draws the pages. The Store installs or updates it with the app. If it ever stops, M Power draws a slower, simpler version of the same pages by itself.
- The package is built in the car from the source, so there is no ready-made file to publish.

**Preview**
- It runs the app's own code with a made-up car and a made-up vehicle number. BMW's own bars around the app are plain black there.

**1.3.2**
- Ages and pauses use a time that never goes back (kit/runtime/steady.js). A step ahead of the clock still makes old readings old.
- An engine computer that has been answering quickly and then misses one has lost it, and the next request goes after a second. One not heard yet, or slow, gets up to five seconds, so two requests never wait at once.
- The car's own state is asked for every 10 seconds, only while a page is shown, a trip is recorded or Fuel & Air's lines go on behind.
- Pushing the controller right opens a setting's help, because left and up belong to the car on iDrive 8.

**1.4.0, after the first drive**
- The gear from the engine computer (22 5881, about five times a second) and its fuel use (01 5E, else 22 5656) are asked for besides boost. On Power only the gear is asked for besides boost. Still one request at a time, only reading, only while the page is open, and boost still gets most of them. On Overview the fuel use is asked for only while the engine runs, the gear only for a manual whose signals tell none.
- When the engine computer says no gear, the page shows "--", not N: nobody has confirmed what it sends in neutral. The Gear test shows a second raw value (22 564F) to learn it from.
- The shifter has reverse at the far left and up, beside 1st: G80 owners describe it to the left of 1st behind a catch, and BMW's pattern is reverse up left (docs/SOURCES.md).
- The cluster's speed is used only if it is within 3 mph and 8% of the measured one, so a wrong field can never show a wrong speed.
- The bar shows the MPG of right now (its number: see 1.6.0). It ends at 40 mpg (25 L/100 km) as before. Standing still it is empty.
- The red dial starts at 86% of the dial and is at its hottest at 95%. M's three stripes light up under the number.
- Wheelspin: see 1.6.0.
- Torque glows whenever horsepower does, and also near its own end. Horsepower glows only near its own.
- A new install starts on "Detect automatically". A car that already has saved settings keeps them.
- The dials end at 1500 at most, in the units they are typed in.
- With Animations off both are still shown, but stand still.
- Boost keeps its scale.
- A dial's end typed in hp is kept in hp, and changes with the units.
- The paint is recolored in the car from outlines around the painted panels, so the photo is untouched and Matte Black is the photo itself. Carbon, glass, lights and badges stay as they are.

**1.5.0, Fuel & Air, Trips and Details**
- All of it goes through the one loop that asks for the boost, so there is still never more than one request waiting, and only for the page that is open. Only reading (services 01, 09 and 22).
- On Power the engine computer is asked for boost, a manual's gear when the signals tell none, and once a second Fuel & Air's values (below).
- Trips are recorded with another app on screen as well, or half a drive would be missing. The speed, the engine speed and the fuel counter are asked for once a second, only while the car says it is being driven, and not once the engine has been off for 15 minutes. So the car can sleep. A setting turns it off.
- The fuel counter's step is not published. It is learned from the engine computer's fuel use, and used only once ten readings agree. Until then the engine computer is asked for its fuel use once a second, but not on Power.
- M Power does not start by itself with the car, so a trip counts from when it is first opened. A trip is over after ten minutes with the engine off.
- Miles without a fuel reading are left out of the average, and the page says how many there were.
- The gas price has no default: a made-up price would give a made-up cost. A trip keeps the price it was driven with. The cost is in dollars.
- Trips are written to trips.json once a minute and when the car is switched off. A file that is junk is put aside as trips.json.bad; one that cannot be read at that moment is left alone. Neither is written over.
- Cars with two engine computers (the V8s) show ignition timing for four cylinders: this one only has its own side.
- Fuel in the oil is left out, because BMW's value counts ethanol with it.
- Details is one page. What moves is asked for every few seconds, the rest about once a minute, the one most overdue first. A value this car refuses, or never answers, is asked for less and less often, so it does not hold up the others.
- Fuel & Air: Boost target stands beside Boost, to compare the two. Mixture and Fuel use now are on Details.
- All time comes from the car. The miles are the odometer. For the fuel, the engine computer is asked for the lifetime totals the law wants kept (09 17, or 22 F817), then for BMW's own (22 4102, 22 4095), with Trips or Data open, or Overview. With the engine off, Overview asks only until it has had an answer or none. Nobody has published what a BMW answers, so an answer counts only with exactly the right length, miles that go with the odometer and an MPG between 4 and 80. It is kept in trips.json.
- If none of them fits: the odometer divided by the car's own average, marked "fuel estimated". That average starts again whenever it is reset, so it can be off. All time's cost is all those gallons at today's gas price.
- Days are dropped by their number (31), not by date: one drive with the clock years ahead would have cleared them all.
- Seven tabs: on iDrive 7 the space between them is smaller, the words are the same size.
- The lines on Fuel & Air are kept from the start, not only while that page is open: behind the other pages, and after M Power is left, while the engine runs. The pressure and the seven values are then asked for a second apart, never more than one request waiting. Not on Timer and Health, where nothing is asked of the engine computer, so the lines have a gap for that time.
- Fuel & Air starts fresh with each drive: its lines and readings are dropped when the car's state says the drive is over, the same moment the peaks go by. Leaving M Power and an engine stopped at a light are not that. A car that does not say its state: the lines age out after their two minutes.
- "The car is on" is its engine running. Stopped by itself at a light, nothing but the engine speed is asked, and the lines go on when it starts.
- The lines on Fuel & Air begin at the left with the first reading and grow to the right. Two minutes fill the width, then the oldest leaves at the left. They are not stretched to the width before that, or the whole line would shrink all the time.

**1.6.0, Timer, Warm Up and Health, and after the second drive**
- The MPG of right now is the distance over the fuel of the last three seconds, with a new number every second, as cars do it. Standing it is 0, without fuel flowing it stops at 99.
- Speed: the cluster's own number when the car sends it. Otherwise the measured speed, rounded up, because the cluster read one higher on the road.
- Gear and the cluster's speed can come by themselves while the car's answers leave them out. Then what came by itself stays valid until it changes.
- The wheelspin sign goes by the car's own stability and traction control status. What its numbers mean is not published: 32 / 32 is what a G80 M3 says at rest, and any other value counts, however the wheels turn (not while standing with them even). A value that stays for 5 seconds is the new resting value. A flash is held 0.3 seconds. The Check page keeps the last 12 changes with their time, so they can be held against the cluster's light.
- On a car that says nothing of that status, the wheels alone decide: the rear ones 15% and 4 mph faster, three readings in a row, with the engine pulling. The small difference that tires of different sizes always have is learned while cruising and taken off.
- Boost target: the commanded pressure in PID 70 first, then BMW's own value (22 4AB0). One that stays at the outside pressure while the boost rises is no target and is dropped.
- Details keeps each last reading for up to ten minutes, gray after one. A new drive clears it. Nothing on it is older than the drive.
- Details is filled in while another page is open (not on Timer and Health): with the engine running, from five seconds after the start, one small request a second until everything was asked for once, about a minute and a half, then one every two seconds. After M Power is left it stops.
- What the car sends by itself (engine speed, torque, oil, coolant, outside, tank) is not asked of the engine computer on Details.
- Up to six values go into one request. How many the car takes is learned: a refusal halves it, two missing answers make it one at a time, and after a few minutes it is tried again. A value that falls silent is asked for alone, so it does not hold up the others. There is still never more than one request waiting.
- The gearbox temperature on Warm Up and Details is only what an automatic's own gearbox computer answers (22 6000, else 22 DA12). A manual shows none: the engine computer's number for it (22 4650) read 213 °F beside 214 °F coolant in the car, so it is not taken for a gearbox reading. In its place Warm Up shows a manual's oil pan temperature, warm from 140 °F: in the car it read about 20 °F below the engine oil while warming up. It does not hold up the Ready sign: it took twice as long as the engine oil. The sign's time is the engine oil's own, as on its card, and while that cannot be told yet, the temperature it is ready at.
- Fault codes are read when the button is pressed, parked or driving, with 19 02 0C. A read that was left in the middle is not kept.
- The codes stay on screen until M Power is left, the drive ends or the car is shut off. Then they are hidden until read again. The history behind first and last seen stays on the head unit.
- A best time stays when fifty newer runs push its run off the list. A speed that jumps from standing is a signal that came back, not a launch. A run whose speed is lost ends with what it had.
- On the Timer page the engine computer is not asked for anything: the times come from the car's own speed signal.

**After the Details photo from the car**
- A value and its target (cams, valve lift, high pressure fuel, mixture), and the wastegate's open and drive, are asked for equally often. Targets came every 15 seconds beside actual values of every 2, so they could not be compared.
- The Check page has a fourth part, Engine values: the answers as they come for what stayed "--" or looked wrong. It is asked for only while that part is open, one identifier a request, service 22 only. No scale or layout is changed until the bytes from the car are seen.
- The particulate filter rows (temperature and soot) are gone: M3s sold in the US do not appear to have that filter, and both rows said nothing useful in the car.
- Oil life (411A): the car's bytes fit BMW's DME8 description (DME8FF_R, OELZUSTAND) once the step is 1/512 of a percent; the 0.1953125 used before was 100 times too big. The MIT-licensed idrive7-apps (cauliflowermossgrape) reads it the same way. 2024 G80 M3: 27 DC 00 00 00 1A 64 13 is 19.9 % by hours, 0 % by fuel, 480 h.
- Battery charge comes from the car's own signal (CDS statusBattery2, conditionBatteryChargingCondition, %), as idrive7-apps' Redline HUD and Live Data read it; the engine computer is asked only where the car sends none. Not seen on a car with M Power yet.
- The Engine values part also asks the engine computer F150, 402B, 5853 and 40AD and shows the bytes only. No layout is used from them until the car's answers are seen.
- Oil above minimum: where the engine computer has no amount (a 2024 G80 M3 answers FF to 5811, parked, oil at 156 F), the car's own oil level signal stands there. It only has quarters, shown as 25, 50, 75 or 100 % est. from minimum to full (Vehicle2 statusOilDipstick2, as the MIT-licensed idrive7-apps reads it). Not seen on a car with M Power yet. An answer of 253 or more is taken for no amount.
- That car's engine computer (F150: 0F 26 E8, BMW's DME8FF_R) refuses 5852, 5854, 56F0, 4604, 4404, 402B and 5853 with code 31. 40AD answers: its first byte, 4B, is the battery charge (75 %).
- Battery current, battery temperature and alternator: every public app looked at asks for the identifiers that car refuses, or for a diesel's. BMW's description of its engine computer (DME8FF_R) has the same quantities a second time, so those are asked next, with its scales: 597F and 4606 (current, 0.08 A, -200), 589F (temperature, 0.75, -48) and 598A (alternator, 1/8 A). A raw 0 is no battery current. Not seen on a car yet: being in the description does not mean a car answers.
- The Engine values part shows the bytes only of 40C6 (battery sensor; alexp50/bmw-apps, MIT, reads it on a diesel G12 as volts, then amps where minus is charging), 562D (alternator current, no scale given), 5887 (alternator load), 5451 (odometer when the oil level was first found after the last oil change) and 5866 (oil fill), in place of F150, 402B, 5853 and 40AD, which are settled. No layout is used until the car's answers are seen.
- What that car answered on 1.6.7 (2026-12-30, driving): 598A 00 EC, 29.5 A from the alternator. 597F, 4606, 589F and 5866 are refused like the first ones. 40C6 answers 33 EF 00 2C 09 01, and DME8FF_R describes it (MESSWERTE_IBS2015): volts in 1/1000 (13.295), amps in 1/20, signed (2.2), degrees Celsius, signed (9), and a last byte that is 1 when they are valid. So battery current and temperature come from it first. The sign is as alexp50/bmw-apps found it on a G12: plus is what the battery gives, minus is charging; not checked on an M3.
- Distance on this oil stays "--": 4404 is refused and 5451 is 0, no odometer was stored at an oil change. The odometer itself is not used for it, as the oil may have been changed without the counter being reset. The Engine values part asks 404F (CBS engine oil history: three numbers of four bytes, the second is km driven) to see whether it holds the distance.
