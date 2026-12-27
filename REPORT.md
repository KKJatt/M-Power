# M Power: report

## Version 1.1.0: what changed

- **Themes**: nothing tints the whole screen anymore. Fiona is charcoal with red accents, Night is black and dim. New theme **Kyalami**, after BMW's name for the orange seats; it also shows the car's seats in orange.
- **Car**: exactly in the middle on iDrive 8.
- **Units**: Settings, Units, US or metric, on every page.
- **Data page**: engine speed, horsepower, torque and boost as bars, temperatures, driving, fuel and battery, and the four tires with a g-force circle between them. The numbers around the circle are the highest each way; hold it to start over.
- **Not confirmed on a real M3**: g forces, tire pressures, average mpg, driving time and outside temperature. What the car doesn't send shows "--".
- G shows "--" until the car has stood still for 2 seconds with the Data page open, because the sensor needs a zero.

What follows is the report for 1.0.0, corrected where 1.1.0 changed something.

M Power is built and passes every test I could run without a car, on iDrive 8 and iDrive 7. It has not been in a real car yet.

## 1. What's done and what isn't

**iDrive 8: done**
- Overview, Power, Data, and all five themes: Fiona, Kyalami, M Blue, Stealth and Night
- Full screen, Settings and the Check page
- The extra touches: headlights lighting up, the needle sweep, peak markers and the purple glow at high horsepower

**iDrive 7: done**
- The same three pages, themes, Settings and Check page, laid out for the smaller screen
- Full screen is left out there, as you asked

**Tests**
- iDrive 8: 318 checks passed. iDrive 7: 307 passed. Both were run on the old software version BMW's screen uses (Node 8) and on a current one.
- A 31-minute endurance run passed on each screen, with no slowdown and never more than one request to the car at a time.
- The Store's own tools built M Power and installed it on their fake iDrive 7 and fake iDrive 8.
- Version 1.0.0 only: 38 iDrive 8 pictures were identical to the version marked `id8-ready`, so the iDrive 7 work changed nothing there. One Settings picture first came out different. The cause was how I had taken the reference picture (the list was scrolled differently), so I made the references again from `id8-ready` itself and all 38 matched.

**Not done:** nothing you asked for is missing. Section 5 lists what only your car can prove.

## 2. Screenshots

iDrive 8, Full screen off (top to bottom: Fiona, Kyalami, M Blue, Stealth, Night):

![iDrive 8](docs/screens/idrive8.jpg)

iDrive 8, Full screen on:

![iDrive 8, Full screen](docs/screens/idrive8-full-screen.jpg)

iDrive 7:

![iDrive 7](docs/screens/idrive7.jpg)

The black strips are where BMW draws its own bars, back arrow and clock.

## 3. How to open the preview

1. Download **m-power-preview.html** from the chat. It is also in the zip.
2. Double-click it. It opens in your browser and needs no internet.
3. Switch between **iDrive 8** and **iDrive 7** at the top right.
4. Click the screen as if you were touching it. Themes, Units, Full screen, Transmission and Demo are in Settings on that screen.
5. **Pause** and the slider move through the 44-second drive. **Car stops answering** shows the "--" state. The **Controller** buttons work like the iDrive knob.

It is the real app running with a made-up car, so none of its numbers are from your M3.

## 4. Decisions I made for you

**Readings**
- Fuel shows in gallons. BMW's unit for this signal isn't confirmed anywhere, so I took it as liters. **Check this against your gauge first.**
- The fuel bar uses the G80's real 15.6-gallon tank. Cars whose tank size I couldn't confirm show gallons without a bar.
- Speed, gear, torque and boost turn to "--" after 1.5 seconds without a new value, oil after 6, and fuel, range and miles after 35.
- Boost can go below zero at idle. The number shows it and the needle rests at zero.
- Your horsepower and torque dials end at 600, which leaves room for a tune. Boost ends at 30 psi. An unknown car gets 800 and 800.
- "Car's sport display" as a boost source is a best guess at the scale and is marked "not confirmed yet". The engine computer is the default.

**Gear**
- Reverse on a manual is read from a different signal than the other gears, because the first one may show neutral and reverse the same way.
- If a signal that worked before sends something unknown, the gear shows "--" instead of a guess.

**Peak markers**
- They only record while the Power or Data page is open, because that is the only time those readings are asked for. A new drive resets them, and holding a gauge resets that one.

**Look**
- The car sits exactly in the middle on iDrive 8.
- On iDrive 7 the car is on the left and all readings are on the right.
- Swiping past Data opens Settings.

**Car and Store**
- Car detection covers BMWs sold in the US from 2019 on. A code that fits more than one model shows "BMW", and you can pick the car in Settings.
- M Power asks the Store for its Renderer, version 0.8.0 or newer. The Store installs it with the app.
- I kept JattTube's settings history and its log page (a QR code you can photograph if something goes wrong), and left out its translations and "Stop all apps" row.
- KKJatt's repository is the only one I pushed to. I checked that it was private before every push.

- GitHub did not let me upload the `id8-ready` tag from here (error 403), only the project itself. The tag is in the zip. In the repository, that same version is the commit `a36db2f`. The car doesn't need the tag.

The complete list is in DECISIONS.md.

## 5. What I could not test without a car

- Whether your M3 sends each signal the way it is documented, including the fuel unit and the manual gear signals
- Whether the engine computer gives boost, and how fast
- Whether the car's software hands the app your VIN. If not, pick G80 M3 and Manual in Settings.
- The exact edges of the app area on a real iDrive 8 screen
- Real touch, the real iDrive knob, and readability in sunlight and at night
- Signing in to GitHub from the Store, and the install itself. I used the Store's own tools with its fake iDrive 7 and iDrive 8, not a real head unit.
- iDrive 7 in any real car

## 6. Installing it in your M3 from KKJatt/m-power

The project is already in the repository, so there is nothing to upload. The Store has to be in your car first. If it isn't, install it from https://github.com/robertnisipeanu/mgu-store.

**Once, on a computer or phone. KKJatt does steps 1 and 2, because it's his account:**
1. Open https://github.com/apps/mgu-store, press **Install**, choose **Only select repositories**, pick **M-Power** and confirm.
2. Open the M-Power repository, then **Settings**, **Collaborators**, **Add people**, and add **jsktut**. On a personal account this also lets jsktut change the repository, so it's his call. If he would rather not, he can sign in himself at step 5 below.
3. Accept the invitation while signed in to GitHub as jsktut.

**In the car, parked, with internet:**

4. Open the **Store**, then **Settings**, **Accounts**, **Sign in with GitHub**.
5. Scan the code with your phone, type in the code the car shows, and sign in as **jsktut**.
6. Go to **Sources**, **Add source**, and type `KKJatt/m-power`.
7. Choose **Branch**, then **main**.
8. Go to the **Store** page, open **M Power** and press **Install**. The car builds it, so give it a few minutes.
9. Go to **Settings**, **Restart head unit**. On iDrive 8 the app appears after the restart.

If the Store can't find the repository, step 1 or 2 is missing. Later updates show up in the Store on their own, but install only when you press Update.

## 7. What to check first in the car

Do this parked, with the engine running:
1. Open M Power. It should say **G80 M3** and **MANUAL**. If not, choose them in Settings.
2. Open **Settings**, **Check page**. Every row should say "yes" under "Car answers". Take a photo of it.
3. Compare **fuel** and **range** with your cluster. If the gallons are far off, the unit is wrong. Tell me the raw value.
4. Open **Gear test** and go through 1 to 6, neutral and reverse with the clutch in.
5. Open **Boost test**. It should find a source and show a number near zero or below at idle.
6. Try each theme, then Full screen, and see whether anything is cut off at the edges.
7. Lock the car, come back later, and confirm it went to sleep as usual.

Have a passenger watch the Power page on the first drive.
