# M Power: report

## Version 1.3.0: what changed

- **Seat color** (Settings): Black, Silverstone, Ivory White, Fiona Red, Kyalami Orange, Tartufo, Yas Marina Blue or Fjord Blue. These are the leathers BMW has offered for this M3 and M4. The shades on screen are matched by eye. "Same as the theme" is how it was before: orange with Kyalami, red with the rest.
- **Headlight color** (Settings): eight ready colors, or any color at all with three bars (color, white, brightness). The lights that come on when the app opens have it too.
- Both show the car as you pick, by touch or with the controller. Your badge, the BMW emblem and the paint never change color, and Night dims it all.
- **Average MPG** is on Overview in place of the range. It is the car's own trip average, not something M Power works out.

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
- Overview's two sides share their rows, and the miles are under the car's name. Average MPG is where the range was; the range is on the Data page. Power's dials are about 20% bigger. Settings and the Check page have the same flat style.

## Values that still rest on something unconfirmed

I went through every value the app shows. These are shown as real, and this is what each one rests on. None could be checked without your car.

| Value | What it rests on | Why it is still shown |
|---|---|---|
| Fuel | BMW's unit isn't confirmed anywhere. I read it as whole liters. | Your first instructions asked for gallons and a note. **Compare it with your gauge first.** |
| Range, odometer | Read as kilometers. | Your first instructions list them that way (range as "probably"). Easy to compare with the cluster. |
| Horsepower | Torque x engine speed / 5252. | It's a calculation, so it is marked EST. |
| Outside temperature, driving time, average mpg | Scales from idrive7-apps, an open project. BMW hasn't published them. | The cluster shows the same three. The average shows "--" if the car doesn't name its unit. |
| Tire pressures and temperatures | The step (0.1 of the car's unit, and minus 40 for temperature) is from idrive7-apps. | Shown only once the car names its units. Compare with the car's tire page. |
| G force | BMW's scale, raw x 0.002 - 65, from idrive7-apps and your instructions. | A sensor that is a little off shows as a little g. |
| Gear on a manual | Numbers seen on a manual M4 (3 is neutral, 100 to 105 are 1st to 6th). | Any other number shows "--". The Gear test proves it on your car. |

Nothing else is worked out from a guess. The ends of the dials and bars (such as 30 psi and 8000 rpm) are only scales, not readings.

What follows is the report for 1.0.0, corrected where later versions changed something.

M Power is built and passes every test I could run without a car, on iDrive 8 and iDrive 7. It has not been in a real car yet.

## 1. What's done and what isn't

**iDrive 8: done**
- Overview, Power, Data, and all five themes: Fiona, Kyalami, M Blue, Stealth and Night
- Full screen, Settings and the Check page
- The extra touches: headlights lighting up, the dials sweeping up and back once, and peak markers

**iDrive 7: done**
- The same three pages, themes, Settings and Check page, laid out for the smaller screen
- Full screen is left out there, as you asked

**Tests**
- iDrive 8: 393 checks passed. iDrive 7: 369 passed. Both were run on the old software version BMW's screen uses (Node 8) and on a current one.
- The 31-minute endurance run for 1.3.0 is under way on both screens (1.2.0 passed it).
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
- Boost can go below zero at idle. The number shows it and the scale stays empty.
- Your horsepower and torque dials end at 600, which leaves room for a tune. Boost ends at 30 psi. An unknown car gets 800 and 800, and so does the torque of a car with no confirmed figure.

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
3. Compare **fuel**, **range** and the **miles** with your cluster, and the **tires** with the car's own tire page. If the gallons are far off, the unit is wrong. Tell me the raw value.
4. Open **Gear test** and go through 1 to 6, neutral and reverse with the clutch in.
5. Open **Boost test**. It should find a source and show a number near zero or below at idle.
6. Try each theme, then Full screen, and see whether anything is cut off at the edges.
7. Lock the car, come back later, and confirm it went to sleep as usual.

Have a passenger watch the Power page on the first drive.
