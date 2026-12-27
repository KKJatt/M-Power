# M Power

Horsepower, torque, boost and gear on the center screen of a BMW, for the
[MGU Store](https://github.com/robertnisipeanu/mgu-store). Made for a 2024 G80 M3 with iDrive 8 and a 6-speed manual;
iDrive 7 is supported too.

- **Overview**: the car, its speed, oil temperature, fuel, gear, average MPG and miles.
- **Power**: two large dials for horsepower (an estimate, marked EST.) and torque, a boost gauge, and the gear.
- **Data**: everything the car tells on one page: the engine as bars, temperatures, driving, fuel and battery, and the four
  tires with a g-force circle between them.
- **Settings**: five themes, the car's seat color (BMW's own M3 and M4 leathers) and headlight color (any), US or metric units, full screen (iDrive 8), the car and transmission, a demo drive, and a
  **Check page** that shows every raw value the car sends.

It only reads. It never writes, codes or clears anything in the car, needs no internet and has no background service.
A value the car does not send, or an old one, shows "--".

## Install

1. The repository's owner installs the [mgu-store GitHub App](https://github.com/apps/mgu-store) for this repository only (it
   is private), and invites whoever installs the app in a car, unless the owner signs in there.
2. In the car: Store, Settings, **Accounts**, **Sign in with GitHub**, and scan the code.
3. Store, **Sources**, **Add source**: type this repository's name as its GitHub page shows it, choose **Branch**, `main`.
4. Install **M Power** and restart the head unit.

## For developers

- `apps/m_power` is the app, `kit` the app kit it runs on, `tests` the tests, `tools` what makes the pictures, fonts and tables.
- A build needs a folder `oap-sdk` with the BMW SDK (a stand-in is enough on a PC): `python3 kit/tools/build.py m_power`.
- The preview, the app in one HTML file: `node tools/make_preview.js` after a build.
- To change the car picture: replace `art/car-source.png` (a car on a plain green background) and run `python3 tools/make_car.py`.
- Everything decided along the way is in [DECISIONS.md](DECISIONS.md); where facts come from in [docs/SOURCES.md](docs/SOURCES.md).

## Credits

- **KKJatt**: M Power is built on [JattTube](https://github.com/KKJatt/JattTube).
- **cauliflowermossgrape** and contributors: the app kit JattTube uses, from [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT).
- **bdangal**: the look of the Overview page is inspired by [g80-apps](https://github.com/bdangal/g80-apps).
- The [Barlow](https://github.com/jpt/barlow) typeface (SIL Open Font License).

GPL-3.0-or-later. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [kit/LICENSE](kit/LICENSE).
