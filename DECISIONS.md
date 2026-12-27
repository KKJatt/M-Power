# Decisions

What was unclear, and the safe simple choice made.

**Readings**
- Fuel: BMW's unit for the tank level is not confirmed anywhere we could read, so it is shown in gallons (taken as liters), never as a percentage. The bar uses the tank's real size (G80: 15.6 gal). A car whose tank size is not confirmed gets no bar, as an empty one would look like an empty tank.
- How old a value may be before it shows "--": 1.5 s for speed, engine, torque, gear and boost, 6 s for oil, 35 s for fuel, range and miles.
- Below outside air pressure (idling, lifting) boost shows a negative number and the needle rests at zero.
- The dials end at about 1.25 x the car's stock figure, rounded up to the next 100. G80 M3 manual: 600 hp and 600 lb-ft, which leaves room for a tune. Unknown car: 800 and 800. Boost: 30 psi.
- "Car's sport display" boost is read as 0.1 psi a step, as one car set to psi sent it. It is marked not confirmed.

**Gear**
- Reverse on a manual comes from DataPowerTrain2 before anything else, because the first manual source shows the same number for neutral and maybe for reverse.
- A source that has worked before and now sends an unknown number shows "--". The next source is only asked while a source has never given a gear.
- DisplayDataServer2 is only on the Check page.

**Peak markers**
- They keep real readings only. Torque, horsepower and boost are read only while the Power page is open, so a peak reached on another page is not seen.
- A new drive (the car was parked and switched off, then drives again) starts them over. The demo has its own.

**Car**
- The table has BMWs sold in the US from model year 2019 on. M cars the kit cannot run on (F80, F82) are not in it.
- A model code that vPIC gives to more than one car shows "BMW".

**Look**
- The fuel bar is right under the fuel number, so it cannot be taken for the gear's.
- The car is as large and in the same place as on Bishal's page, which is a little left of the middle.
- The odometer is under the car, small, and there is no page name beside "M POWER".
- Night turns the car picture red too, so nothing bright is left on the screen.
- Full screen makes everything on the page larger by the same amount. Nothing is stretched.
- Past the Power page a swipe opens Settings, as the bar's order suggests.

**Settings**
- JattTube's history of settings and its log page (a QR code, only shown when opened) are kept. Its "Stop all apps" row is left out, as M Power has no service, but M Power still obeys when another app of the kit uses it.
- JattTube's translations are left out: M Power is in English.

**iDrive 7**
- The car stands on the left, and every reading is in two columns on one panel on the right. The odometer is one of them, as there is no room under the car.
- Nothing is drawn where BMW keeps its back arrow (left) and its clock and status icons (top right).

**Store**
- M Power asks the Store for its Renderer, 0.8.0 or newer, which draws the pages. The Store installs or updates it with the app. If it ever stops, M Power draws a slower, simpler version of the same pages by itself.
- The package is built in the car from the source, as JattTube's is, so there is no ready-made file to publish.

**Preview**
- It runs the app's own code with a made-up car and a made-up vehicle number. BMW's own bars around the app are plain black there.
