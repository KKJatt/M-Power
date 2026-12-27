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
- A source that has worked before and now sends an unknown number shows "--". The next source is only asked while a source has never given a gear.
- DisplayDataServer2 is only on the Check page.

**Peak markers**
- They keep real readings only. Torque, horsepower and boost are read only while the Power or Data page is open, so a peak reached on another page is not seen.
- A new drive (the car was parked and switched off, then drives again) starts them over. The demo has its own.

**Car**
- The table has BMWs sold in the US from model year 2019 on. M cars the kit cannot run on (F80, F82) are not in it.
- A model code that vPIC gives to more than one car shows "BMW".

**Look**
- Overview shows the average MPG with a bar where the fuel in gallons was; the fuel is on the Data page. It is the car's own trip average, the number and its unit as the car sends them; nothing is worked out from fuel or miles, and the engine computer is not asked. In metric it says AVERAGE L/100 KM.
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
- The seat's badge is the owner's own photo of it (art/seat-badge.png). tools/make_car.py scales it once for each size and writes where it is to apps/m_power/badge.js, so Kyalami's orange seats leave its red stripe alone.
- The car pictures for Full screen and iDrive 7 are now stored exactly as wide as they are drawn, so nothing in them is resized on the screen. The car's size on the page is the same.
- The panel lines on Overview are gone altogether: the page is cleaner with its two sides standing free.
- Every number is moved by the same amount to its left edge, so it stands still when its first digit changes. A 1 at the front therefore starts a few pixels further in.
- Power on Full screen: the dials are 1.2 times as large, not more, so they stay clear of the gear.
- The highest reading's mark is purple in Fiona, white in M Blue and Stealth, pale orange in Kyalami.
- Settings lists rest on whole rows, so none is cut off at the bottom.
- Past the Data page a swipe opens Settings, as the bar's order suggests.

**Settings**
- JattTube's history of settings and its log page (a QR code, only shown when opened) are kept. Its "Stop all apps" row is left out, as M Power has no service, but M Power still obeys when another app of the kit uses it.
- JattTube's translations are left out: M Power is in English.

**iDrive 7**
- The car stands on the left, and every reading is in two columns on the right, sharing their rows. The odometer is under the car's name there too.
- Nothing is drawn where BMW keeps its back arrow (left) and its clock and status icons (top right).

**Store**
- M Power asks the Store for its Renderer, 0.8.0 or newer, which draws the pages. The Store installs or updates it with the app. If it ever stops, M Power draws a slower, simpler version of the same pages by itself.
- The package is built in the car from the source, as JattTube's is, so there is no ready-made file to publish.

**Preview**
- It runs the app's own code with a made-up car and a made-up vehicle number. BMW's own bars around the app are plain black there.

**1.3.2**
- Ages and pauses use a time that never goes back (kit/runtime/steady.js). A step ahead of the clock still makes old readings old.
- An engine computer that has been answering quickly and then misses one has lost it, and the next request goes after a second. One not heard yet, or slow, gets up to five seconds, so two requests never wait at once.
- The car's own state is asked for every 10 seconds, only while a page is shown.
- Pushing the controller right opens a setting's help, because left and up belong to the car on iDrive 8.

**1.4.0, after the owner's first drive**
- The gear from the engine computer (22 5881, about five times a second) and its fuel use (01 5E, else 22 5656) are asked for besides boost. The first instructions allowed no other request on Power; the owner then asked for the gear there, so that rule gives way for the gear alone. Still one request at a time, only reading, only while the page is open, and boost still gets most of them. On Overview the fuel use is asked for only while the engine runs, the gear only for a manual whose signals tell none.
- When the engine computer says no gear, the page shows "--", not N: nobody has confirmed what it sends in neutral. The Gear test shows a second raw value (22 564F) to learn it from.
- The shifter has reverse at the far left and up, beside 1st: G80 owners describe it to the left of 1st behind a catch, and BMW's pattern is reverse up left (docs/SOURCES.md).
- The cluster's speed is used only if it is within 3 mph and 8% of the measured one, so a wrong field can never show a wrong speed.
- The MPG of right now is the bar alone, without a number, as the average is the number. The bar ends at 40 mpg (25 L/100 km) as before. Standing still it is empty.
- The red dial starts at 86% of the dial and is at its hottest at 95%. The Viper's own emblem is not used: M's three stripes light up instead.
- Wheelspin needs the rear wheels 8% faster than the front ones, from 2 mph, with the engine pulling, and more than one reading in a row.
- Torque glows whenever horsepower does, and also near its own end. Horsepower glows only near its own.
- A new install starts on "Detect automatically" (the owner's choice in 1.4.1; 1.4.0 started as a G80 M3). A car that already has saved settings keeps them.
- The dials end at 1500 at most, in the units they are typed in: the owner's number. No confirmed record for these engines was found to set it by.
- With Animations off both are still shown, but stand still.
- Boost keeps its scale: only horsepower and torque were asked for.
- A dial's end typed in hp is kept in hp, and changes with the units.
- The paint is recolored in the car from outlines around the painted panels, so the photo is untouched and Matte Black is the photo itself. Carbon, glass, lights and badges stay as they are.
