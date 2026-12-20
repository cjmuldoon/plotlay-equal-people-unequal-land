# Equal people, unequal land

Two lines at right angles cut Australia's 27.6 million people into four quarters of equal people, 6.9 million each. The east quarter, a strip of the New South Wales coast from near Port Macquarie through Newcastle, Sydney and Wollongong to Jervis Bay, covers 0.4% of the land. The west quarter, with Perth and Adelaide, covers 65.9%: the same number of people on about 165 times the area. The same split for Greater Adelaide, SA1 by SA1, puts a quarter of the city's people on 6.0% of its land, the coastal suburbs from Glenelg to Noarlunga. **Live version, with the video:** [getplotlay.com/showcase/equal-people-unequal-land](https://www.getplotlay.com/showcase/equal-people-unequal-land/)

![Australia in four quarters of equal people, with G, the centre of the land, P, the centre of the people, and Q, where the lines cross](visuals/hero_16x9.jpg)

[![Open in Plotlay](https://img.shields.io/badge/Open_in-Plotlay-1d4f91)](https://app.plotlay.io/?example=equal-people-unequal-land)

## Australia, 2,450 SA2s

ABS estimated resident population, 30 June 2025: 27,608,504 people. The lines run at 135° and 46° and cross at Q (34.170°S, 149.489°E), about 70 km north of Goulburn. Each quarter holds 25% of the people to within 0.03 points.

| Quarter | Capitals | People | Share of land | Land (km²) | People per km² |
|---|---|---:|---:|---:|---:|
| Q1 north | Brisbane, Darwin | 6,899,125 | 31.09% | 2,394,757 | 2.9 |
| Q2 east | Sydney | 6,902,946 | 0.40% | 30,864 | 223.7 |
| Q3 south | Canberra, Melbourne, Hobart | 6,894,972 | 2.58% | 198,565 | 34.7 |
| Q4 west | Perth, Adelaide | 6,911,461 | 65.93% | 5,077,584 | 1.4 |

The largest quarter is 164.5 times the smallest. G, the centre of the land (25.775°S, 134.295°E), is 1,733 km from Q and 1,306 km from P, the centre of the people. Six of the eight capitals, and 84.2% of all Australians, lie between east and south of G.

![The east quarter close up](visuals/east_16x9.jpg)

![The capitals as a compass from G, with the line to Q](visuals/compass_16x9.jpg)

## Greater Adelaide, 3,219 SA1s

2021 Census usual residents, added up from mesh blocks to SA1s: 1,386,882 people. The lines cross at Q in North Adelaide; each quarter holds 25% of the people to within 0.11 points.

| Quarter | Places | People | Share of land | Land (km²) | People per km² |
|---|---|---:|---:|---:|---:|
| Q1 north-east | Modbury, Lobethal | 345,167 | 33.38% | 1,088 | 317 |
| Q2 south-east | Mount Barker, McLaren Vale | 348,290 | 40.42% | 1,318 | 264 |
| Q3 south-west | Glenelg, Noarlunga | 345,167 | 6.03% | 197 | 1,756 |
| Q4 north-west | Port Adelaide, Salisbury | 348,258 | 20.17% | 658 | 530 |

![Greater Adelaide in four quarters of equal people](visuals/adl_16x9.jpg)

## Files

| File | What it holds |
|---|---|
| `data/people_sa2.csv` | Each SA2: code, name, state, estimated resident population at 30 June 2025 |
| `data/people_sa1_greater_adelaide.csv` | Each SA1 of Greater Adelaide: code, its SA2, 2021 Census usual residents |
| `data/places_australia.csv`, `data/places_greater_adelaide.csv` | The places the split weighs: the middle of each part of an area (latitude, longitude), with the area's people shared by the parts' sizes |
| `data/quarters_australia.geojson`, `data/quarters_greater_adelaide.geojson` | The four quarters (with their people, share and land), the two lines and the points G, P and Q |
| `data/capitals.csv` | The eight capitals' people (Greater Capital City, 30 June 2025) and the point used for each |
| `data/numbers.json` | Every figure quoted above, with the check on the ABS 1 km population grid |
| `scripts/quarters.py` | Splits the places again, measures the quarters' land and checks every figure (Python standard library only) |
| `scripts/build_example.mjs` | Builds the Plotlay example, the numbers, the map pictures and the video frames, run inside the Plotlay source |
| `visuals/` | The map pictures, the compass, the videos and a 4:5 summary |

The CSVs load as they are in Power BI, Excel and Python. Join `people_sa2.csv` to the ABS SA2 boundaries on `sa2_code`, and `people_sa1_greater_adelaide.csv` to the SA1 boundaries on `sa1_code`. The GeoJSON loads in Power BI's Shape map and in QGIS.

```
python3 scripts/quarters.py
```

## Method

- Each area's people count at the middle of the area (an area in several parts shares its people by the parts' sizes).
- The places go on a Lambert azimuthal equal-area projection centred on the middle of their extent.
- For each angle, one line sits at the weighted median of the places along its direction, and the other at right angles to it at the weighted median along that one. The angle is searched (a scan at every quarter degree, then bisection) until all four quarters hold the same share of the people.
- The quarters are numbered clockwise from north by the middle of their wedge, and named by its direction from Q.
- Land is the area of the SA2s or SA1s inside each quarter on the same projection. The external territories and islands far offshore are left out.

## Read it carefully

- The answer depends on the areas. On the ABS Australian population grid 2025 (1 km cells) the same split gives the east quarter 0.38% of the land and the west 66.15%. On 50 km hexagons the east quarter is 0.59%, because hexagons reach out over the sea and spread the coast's people inland.
- Australia uses the estimated resident population at 30 June 2025. The ABS does not publish it for SA1s, so Adelaide uses the 2021 Census count of usual residents.
- Two lines at right angles give one set of equal quarters; a different rule gives different quarters.

## Sources and licences

- People: Australian Bureau of Statistics, Regional population (estimated resident population by SA2 and by Greater Capital City Statistical Area, 30 June 2025); Census of Population and Housing 2021, Mesh Block Counts; Australian population grid 2025. CC BY 4.0.
- Boundaries and areas: based on ABS data, Australian Statistical Geography Standard (ASGS) Edition 3, © Commonwealth of Australia, CC BY 4.0.
- Base map in the pictures: © OpenStreetMap contributors (ODbL), tiles Protomaps.

The tables are CC BY 4.0 (credit the sources above and Plotlay). The scripts are MIT. The pictures and videos are CC BY 4.0, Plotlay. Independent work, not endorsed by the ABS.
