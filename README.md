# M Power

Live gauges and a trip computer for your BMW's center screen: horsepower, torque, boost, gear, temperatures, tires, g-force and about 80 more engine values.
For BMWs with **iDrive 7 or iDrive 8**, installed from the [MGU Store](https://github.com/robertnisipeanu/mgu-store).

![Overview](docs/screens/overview.jpg)
![Power](docs/screens/power.jpg)

*All pictures here are made on a computer with a made-up drive.*

## The pages

**Overview**: your car, its transmission, speed, gear, oil temperature, range, and all-time average MPG (the same as All time on Trips) with a bar for the MPG of right now.

**Power**: big horsepower and torque dials, a boost gauge and the gear, with a mark at the highest reading of the drive. A manual gets a small shifter that shows where the lever is. The two big dials glow red near their end, and a wheelspin sign comes up when the car's traction or stability control steps in (on a car that doesn't send that, when the rear wheels spin).

![The dials near their end, and wheelspin](docs/screens/hot.jpg)

**Data**: engine, temperatures, fuel, battery, all four tires and a live g-force circle.

![Data](docs/screens/data.jpg)

**Fuel & Air**: boost and its target, intake and charge air, fuel pressures, ignition timing and exhaust temperature, each with a graph of the last two minutes, kept while the engine runs, also on the other pages (not Timer and Health) or in another app.

![Fuel & Air](docs/screens/fuelair.jpg)

**Trips**: distance, MPG, fuel, cost and time of this drive, totals for today, 7 days, 30 days and all time, and your last five trips. All time is the car's own mileage.

![Trips](docs/screens/trips.jpg)

**Timer**: 0-30, 0-60, 0-100 and 60-130 mph, 1/8 and 1/4 mile and 60-0 braking, timed by themselves from a standstill or on the roll. It keeps your best times and last 50 runs, and says when the road was sloped.

![Timer](docs/screens/timer.jpg)

**Details**: everything else the engine computer tells, on one page: oil, fuel, boost, valves, ignition, battery, and timing, misfires and roughness for each cylinder.

![Details](docs/screens/details.jpg)

A reading that has not come for a while stays, in gray, until a new one arrives.

**Warm Up**: how warm the oil, the coolant and an automatic's gearbox (on a manual, the oil pan) are and about when they will be ready, how high the engine may rev until then, and the times it was revved past that while cold.

![Warm Up](docs/screens/warmup.jpg)

**Health**: what service is due, and the fault codes of the car's computers when you press the button, parked or driving. They are hidden again when you leave M Power or the drive ends.

![Health](docs/screens/health.jpg)

## Make it yours

| Setting | Choices |
|---|---|
| Stay in M Sport | On or off (iDrive 8, see below) |
| Units | US (mph, °F, gal, lb-ft, psi) or metric (km/h, °C, L, Nm, bar) |
| Full screen | Covers the car's top and climate bars (iDrive 8). Tap the middle to bring them back. M Power's page bar is then at the top, and a swipe shows it for a moment |
| Theme | Fiona, Kyalami, M Blue, Stealth |
| Car color | 24 BMW paints, such as Isle of Man Green, Portimao Blue, Sao Paulo Yellow and Alpine White |
| Seat color | Black, Silverstone, Ivory White, Fiona Red, Kyalami Orange, Tartufo, Yas Marina Blue, Fjord Blue |
| Headlight color | 8 ready colors, or mix any color you like |
| Dials | Horsepower and torque on one page: automatic for your car, or type the number where each circle should end (100 to 1500) |
| Car | Model and transmission on one page: found by itself, or pick your own |
| Record trips | On or off |
| Gas price | Type yours to see what each trip costs |
| One-foot rollout | Starts the 0-60 clock after the first foot, like a drag strip |
| Animations | On or off |
| Demo | A made-up drive, to look around |

![Four of the 24 car colors](docs/screens/colors.jpg)

Works with touch and the iDrive controller. In Settings, tap a question mark, or push the controller right, to see what a setting does.

## Will it work in my car?

It's built for any BMW with iDrive 7 or iDrive 8 that can run the MGU Store, not only M cars.

- **It finds your car by itself** (BMWs sold in the US from 2019 on). If it only shows "BMW", pick yours in Settings, Car. What you pick stays.
- **M cars** can also be picked by hand: M2, M3, M4, M5, M8, X3 M, X4 M, X5 M, X6 M and XM.
- **Any other BMW** can use "Other BMW", with dials that suit a wide range of cars.
- **Manual or automatic**: both are supported.

Cars differ in what they send. If yours doesn't send a reading, it shows "--" and the rest keeps working.
The car in the picture is an M3 for everyone, for now.

### Tested in

| Car | Screen | Status |
|---|---|---|
| 2024 G80 M3, manual | iDrive 8 | Driven with 1.3.2, 1.5.0, 1.6.0 (a short drive), 1.6.1 most likely 1.6.3, and 1.6.7. 1.6.8 and 1.6.9 have not been in a car yet |
| 2021 G82 M4, manual | iDrive 7 | Planned |

Every version passes its tests on a computer first, with a simulated car on both screens.

**Tried it in yours?** Open an [issue](https://github.com/KKJatt/M-Power/issues) with your model, year, iDrive version
and a photo of **Settings > Check page**. Good or bad, it helps the next person. The page doesn't show your VIN.

## Install

Your car needs the [MGU Store](https://github.com/robertnisipeanu/mgu-store) first. Then, parked and online:

1. In the Store, open **Sources**, then **Add source**.
2. Type `KKJatt/M-Power`, choose **Branch**, then `main`.
3. Open **M Power** and press **Install**. The car builds it, so give it a few minutes.
4. Restart the head unit.

Updates show up in the Store.

## Stay in M Sport (iDrive 8)

The car starts every drive with M Mode on ROAD. With **Settings > Stay in M Sport** on, it goes to SPORT by itself and stays there through M1 and M2. Pick ROAD with the M Mode button to leave it for that drive. SPORT turns off some driver assistance, such as lane departure steering. If Overlays or PP DATA has its own M Mode option on, turn theirs off.

It needs a second entry from the Store, **Stay in M Sport**, installed once, then a restart of the head unit. It is a small background tool: no tile, no screen. It only ever presses the M Mode button for ROAD or SPORT, never M1, M2, TRACK or an engine or chassis setting.

The Check page's **M Mode** part shows what the tool sees and has two buttons to try it. Not yet proven in a car.

## Good to know

- **Read-only, but for one thing.** It asks for readings, and never codes or clears anything. The one thing it can ask the car to do is Stay in M Sport, which is off until you turn it on; the two test buttons on the Check page are the only other use. It needs no internet once installed.
- **No made-up numbers.** Readings come from the car. A missing or old one shows "--".
- **Horsepower is worked out** from the car's own torque and engine speed, so it's an estimate, not a dyno number.
- **Boost** is measured pressure from the engine computer, minus the outside air pressure.
- **When you leave M Power**, it stops drawing and asking for its pages. Trips go on until the car is switched off, and the Fuel & Air lines while the engine runs. Cold starts, peak marks and the g-force circle's highs are only taken while M Power is on screen.
- **Trips count while M Power is running**, also with another app on screen. All time's fuel is the car's own count if it gives one. If not, it's worked out from the mileage and the car's average, and marked "fuel estimated".
- **Your VIN stays in the car.** It's only used to find your model, and it's never saved, logged or sent.
- **Demo** in Settings plays a made-up drive, clearly marked, so you can look around while parked.

Keep your eyes on the road. Leave the gauges to your passenger.

## Themes

![Overview and Power in all four themes](docs/screens/themes.jpg)

## For developers

- `apps/m_power` is the app, `kit` the app kit it runs on, `tests` the tests, `tools` what makes the pictures, fonts and tables.
- A build needs a folder `oap-sdk` with the BMW SDK (a stand-in is enough on a PC): `python3 kit/tools/build.py m_power`.
- The preview, the app in one HTML file: `node tools/make_preview.js` after a build.
- To use another car picture: replace `art/car-source.png` (a car on a plain green background) and run `python3 tools/make_car.py`.
- What changed in each version is in [REPORT.md](REPORT.md), decisions in [DECISIONS.md](DECISIONS.md), and sources for the numbers in [docs/SOURCES.md](docs/SOURCES.md).

Not a BMW product.

## License

The code is under [PolyForm Strict 1.0.0](LICENSE). Other people's parts keep their own licenses: see [NOTICE](NOTICE) and [kit/LICENSE](kit/LICENSE).
