# Where the facts come from

**Model codes** (`apps/m_power/models.json`, made by `tools/make_models.py`): NHTSA vPIC, through its published database
package. Only codes that name one model are in it; anything else shows "BMW". Chassis names:
https://turnermotorsport.com/t-BMW-Chassis-Codes

**Tank sizes**
- G80 M3 15.6 gal: https://www.bmwusa.com/vehicles/m-series/m3-series/bmw-m3-sedan-technical-highlights.html/m3-sedan.bmw
- G82 M4 59 l / 15.6 gal: https://www.bmw.co.uk/en/all-models/m-series/m4-series/bmw-m4-coupe-technical-data.html
- G87 M2 52 l / 13.7 gal: https://www.bmwusa.com/vehicles/m-series/m2-series/m2-coupe-2024-g87-technical-data.html
- Other cars: not confirmed, so only the gallons are shown there.

**Torque** (for the dials' ends; a model not listed here gets the general range, 800 lb-ft or 1000 Nm)
- M3 and M4: 406 lb-ft manual, 479 Competition (automatic only): https://www.press.bmwgroup.com/usa/article/detail/T0317577EN_US/the-new-2021-bmw-m3-sedan-and-m4-coupe
- M2 G87: 406 manual, 443 automatic: https://www.bmwusa.com/vehicles/m-series/m2-series/m2-coupe-2024-g87-technical-data.html
- M5 G90: 738: https://www.press.bmwgroup.com/usa/article/detail/T0443395EN_US/the-all-new-2025-bmw-m5

**Boost requests** (OBD service 01, SAE J1979): https://github.com/OBDb/SAEJ1979
- PID 70: byte 0 says what is there (bit 1: measured A in bytes 3-4, bit 4: measured B in bytes 7-8), 1/32 kPa a step
- PID 87: byte 0 (bit 0: A in bytes 1-2, bit 1: B in bytes 3-4), 1/32 kPa a step
- PID 0B: one byte, kPa, 255 is its limit. PID 33: outside air, one byte, kPa
- PID 04: engine load, one byte, 100/255 % a step. PID 0F: intake air, one byte, C less 40. PID 42: voltage, two bytes, 0.001 V a step

**Kyalami Orange** (the seats' name): https://www.edmunds.com/bmw/m3/2024/features-specs and
https://www.bmw-m.com/en/topics/magazine-article-pool/bmw-m3-m4-seats.html

**Seat colors** (BMW's Merino leathers for the G80 M3 and G82 M4; BMW's own pages could not be opened from where this was
built, so these were read as quoted by a web search)
- Black, Silverstone, Kyalami Orange, Yas Marina Blue: https://www.bmw-m.com/en/topics/magazine-article-pool/bmw-m3-m4-seats.html
- Ivory White, Fiona Red, Fjord Blue, Tartufo (BMW Individual): https://www.bmwblog.com/2020/09/23/g80-m3-g82-m4-bmw-individual
- All eight for the 2025 M3: https://www.bmwblog.com/2024/07/13/2025-bmw-m3-build-your-own-model/

**Signals**: the names and scales in the owner's instructions, read with the kit's `car.js` and `signals.js`.
The Data page's g forces, tires, average, driving time and outside temperature: names and scales as in idrive7-apps (MIT).
The g forces are BMW's own scale, raw x 0.002 - 65 in m/s2, with nothing taken off.
Tire pressures and temperatures are shown only after the car has said its units (`statusNewCurrentUnitsStatusExt`).
The sport display's `displayBoostPressure` has no source for its scale: only its raw number is shown, on the Check page.

**Gear, fuel use** (engine computer, only read)
- 22 5881 (gear), 22 564F and 22 5656 (fuel use, 0.00119209 a step): as in idrive7-apps (MIT).
- The fuel counter `statusInjectionVolume`, and learning its step from the engine computer: idrive7-apps, `apps/live_data/signals.js` (MIT).
- PID 5E: engine fuel rate, two bytes, 0.05 l/h a step: https://en.wikipedia.org/wiki/OBD-II_PIDs

**Fuel & Air, Details, Trips** (engine computer, only read)
- Every identifier of service 22 in `apps/m_power/engine.js`, its number format, scale and order: idrive7-apps, `apps/live_data/useful.js` and `builtin/DME8FF_R.json` (MIT), commit 7db496adfb58f2fcaaa98918a6ee814bfcedddc8. That table is for BMW's B58, B48 and B38 engines; for the S58 of the M3 nobody has confirmed it.
- The standard PIDs (04 to 07, 0B to 11, 1F, 23, 33, 34, 42 to 49, 5C, 01): the same project's `apps/live_data/std.js`, after https://en.wikipedia.org/wiki/OBD-II_PIDs
- Lifetime distance and fuel, service 09 InfoType 17 (22 F817 on newer cars): four numbers of four bytes, distance lately and in all (0.1 km), fuel lately and in all (0.01 l). Layout from https://github.com/Anush-aj/obfcm (MIT). That US cars must keep it (all from model year 2021): 13 CCR 1968.2 (g)(6), https://www.law.cornell.edu/regulations/california/13-CCR-1968.2, read as quoted by a web search. No recording of a BMW's answer was found.
- 22 4102 (all-time fuel, liters) and 22 4095 (average and distance): https://raw.githubusercontent.com/emdzej/ediabasx-docs-sgbd/main/docs/sgbd/dme8ff_r.md. One source, not confirmed on the S58; the positions are counted from the order of its fields.
- The trip computer: `apps/live_data/trips.js` of the same project, adapted.

**The red dial**: the Dodge Viper's rpm gauge glows red and lights its emblem near the limit:
https://embargoed.stellantisnorthamerica.com/pdf.do?id=12198

**Car colors** (names; BMW publishes no screen colors, so the shades are by eye). Read as quoted by a web search:
- https://www.bmwblog.com/2020/12/09/g80-bmw-m3-colors/ and https://www.motor1.com/news/445479/bmw-individual-m3-m4/
- https://www.bmwblog.com/2024/07/13/2025-bmw-m3-build-your-own-model/ and https://www.bmwblog.com/2025/07/22/2026-bmw-m3-individual-colors-configurator/
- Classic M colors: https://bmw-m.com/en/topics/magazine-article-pool/classic-bmw-m-paint-finishes.html
- Known names, no page confirmed for this car: Java Green, Dravit Grey, Black Sapphire, Interlagos Blue, Marina Bay Blue, Yas Marina Blue, Sakhir Orange, Austin Yellow, Sao Paulo Yellow

**Shift pattern** (reverse left of 1st behind a catch; BMW: reverse up left)
- https://g80.bimmerpost.com/forums/showthread.php?t=1848352
- https://en.wikipedia.org/wiki/Gear_stick
