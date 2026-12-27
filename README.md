# M Power

Live gauges for your BMW's center screen: horsepower, torque, boost, gear, temperatures, tires and g-force.
For BMWs with **iDrive 7 or iDrive 8**, installed from the [MGU Store](https://github.com/robertnisipeanu/mgu-store).

![Overview](docs/screens/overview.jpg)
![Power](docs/screens/power.jpg)
![Data](docs/screens/data.jpg)

*Made on a computer with a made-up drive.*

## What it shows

- **Overview**: your car's model and transmission, speed, gear, oil temperature, range, and average MPG with a bar for the MPG of right now.
- **Power**: big horsepower and torque dials, a boost gauge and the gear, with a mark at the highest reading of the drive.
  A manual gets a small shifter that shows where the lever is. The two big dials glow red near their end, and a sign comes up when the driven wheels spin.
- **Data**: everything on one page. Engine, temperatures, fuel, battery, all four tires and a live g-force circle.

## Make it yours

| Setting | Choices |
|---|---|
| Theme | Fiona, Kyalami, M Blue, Stealth |
| Car color | 24 BMW paints, such as Isle of Man Green, Portimao Blue, Sao Paulo Yellow and Alpine White |
| Seat color | Black, Silverstone, Ivory White, Fiona Red, Kyalami Orange, Tartufo, Yas Marina Blue, Fjord Blue |
| Headlight color | 8 ready colors, or mix any color you like |
| Horsepower and torque dials | Automatic for your car, or type the number where the circle should end |
| Units | US (mph, °F, gal, lb-ft, psi) or metric (km/h, °C, L, Nm, bar) |
| Full screen | Covers the car's top and climate bars (iDrive 8). Tap the middle to bring them back |
| Car and transmission | Starts as a G80 M3. Pick your own, or let it find your car |

Works with touch and the iDrive controller. In Settings, tap a question mark, or push the controller right, to see what a setting does.

## Will it work in my car?

It's built for any BMW with iDrive 7 or iDrive 8 that can run the MGU Store, not only M cars.

- **It starts as a G80 M3.** In Settings, Car model, pick yours or **Detect automatically** (BMWs sold in the US from 2019 on). What you pick stays.
- **M cars** can also be picked by hand: M2, M3, M4, M5, M8, X3 M, X4 M, X5 M, X6 M and XM.
- **Any other BMW** can use "Other BMW", with dials that suit a wide range of cars.
- **Manual or automatic**: both are supported.

Cars differ in what they send. If yours doesn't send a reading, it shows "--" and the rest keeps working.
The car in the picture is an M3 for everyone, for now.

### Tested in

| Car | Screen | Status |
|---|---|---|
| 2024 G80 M3, manual | iDrive 8 | First drive done with 1.3.2, 1.4.0 has the fixes from it |
| 2021 G82 M4, manual | iDrive 7 | Planned |

So far it has passed its tests on a computer, with a simulated car on both screens, and it has been on one drive in a real M3.

**Tried it in yours?** Open an [issue](https://github.com/KKJatt/M-Power/issues) with your model, year, iDrive version
and a photo of **Settings > Check page**. Good or bad, it helps the next person. The page doesn't show your VIN.

## Install

Your car needs the [MGU Store](https://github.com/robertnisipeanu/mgu-store) first. Then, parked and online:

1. In the Store, open **Sources**, then **Add source**.
2. Type `KKJatt/M-Power`, choose **Branch**, then `main`.
3. Open **M Power** and press **Install**. The car builds it, so give it a few minutes.
4. Restart the head unit.

Updates show up in the Store.

## Good to know

- **Read-only.** It only asks for readings. It never writes, codes or clears anything in the car, and it needs no internet once installed.
- **No made-up numbers.** Readings come from the car. A missing or old one shows "--".
- **Horsepower is worked out** from the car's own torque and engine speed, so it's an estimate, not a dyno number.
- **Boost** is measured pressure from the engine computer, minus the outside air pressure.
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
- Decisions are in [DECISIONS.md](DECISIONS.md), and where the facts come from in [docs/SOURCES.md](docs/SOURCES.md).

## Credits

- **KKJatt**: M Power is built on his app JattTube.
- **cauliflowermossgrape** and contributors: the app kit, from [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT).
- **bdangal**: the look of the Overview page is inspired by [g80-apps](https://github.com/bdangal/g80-apps).
- The [Barlow](https://github.com/jpt/barlow) typeface (SIL Open Font License).

Not a BMW product. GPL-3.0-or-later. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [kit/LICENSE](kit/LICENSE).
