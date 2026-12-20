"""Four quarters of equal people, again, from the CSVs in data/ (Python standard library only).

For Australia (every SA2) and Greater Adelaide (every SA1):
  1. the weighted places (data/places_*.csv: the middle of each part of an area, with the area's people shared by the
     parts' sizes) are put on a Lambert azimuthal equal-area plane centred on the middle of their extent;
  2. two lines at right angles are found that cut the people into four equal quarters: for each angle, each line sits
     at the weighted median along its direction, and the angle is searched until the four quarters are equal;
  3. the quarters' land comes from data/quarters_*.geojson (each quarter's outline), measured on the same plane;
  4. the capitals and the people are counted by their bearing from G, the centre of the land;
  5. every result is checked against data/numbers.json.
    python3 scripts/quarters.py
"""
import csv, json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data')
R = 6371007.2  # the authalic radius of GRS80
RAD = math.pi / 180


def equal_area(lat0, lng0):
    p0 = lat0 * RAD; s0, c0 = math.sin(p0), math.cos(p0)
    def fwd(lat, lng):
        p, l = lat * RAD, (lng - lng0) * RAD
        k = math.sqrt(2 / max(1e-12, 1 + s0 * math.sin(p) + c0 * math.cos(p) * math.cos(l)))
        return R * k * math.cos(p) * math.sin(l), R * k * (c0 * math.sin(p) - s0 * math.cos(p) * math.cos(l))
    return fwd


def read_places(name):
    with open(os.path.join(DATA, name), newline='') as f:
        rows = list(csv.DictReader(f))
    return [(float(r['latitude']), float(r['longitude']), float(r['people'])) for r in rows]


def median_line(proj, w, order, total):
    cum = 0.0
    for k, i in enumerate(order):
        cum += w[i]
        if cum >= total / 2: break
    if k >= len(order) - 1: return proj[order[-1]] + 1e-6
    before = cum - w[order[k]]
    lo = (proj[order[k - 1]] + proj[order[k]]) / 2 if k > 0 else proj[order[k]] - 1e-6
    hi = (proj[order[k]] + proj[order[k + 1]]) / 2
    return lo if abs(before - total / 2) < abs(cum - total / 2) else hi


def quadrants(pts, theta, total):
    c, s = math.cos(theta), math.sin(theta)
    pu = [x * c + y * s for x, y, _ in pts]; pv = [-x * s + y * c for x, y, _ in pts]; w = [q[2] for q in pts]
    idx = range(len(pts))
    a = median_line(pu, w, sorted(idx, key=lambda i: (pu[i], i)), total)
    b = median_line(pv, w, sorted(idx, key=lambda i: (pv[i], i)), total)
    q = [0.0] * 4
    for i in idx:
        su, sv = pu[i] > a, pv[i] > b
        q[(0 if sv else 3) if su else (1 if sv else 2)] += w[i]
    return {'theta': theta, 'a': a, 'b': b, 'q': q, 'dev': max(abs(x / total - 0.25) for x in q)}


def split(pts, tolerance=0.005, steps=360):
    """The angle (0 to 90 degrees) where the four quarters are equal: a scan, then bisection where the first two cross."""
    total = sum(q[2] for q in pts)
    scan = [quadrants(pts, k / steps * math.pi / 2, total) for k in range(steps + 1)]
    best = min(scan, key=lambda r: (r['dev'], r['theta']))
    f = lambda r: r['q'][0] - r['q'][1]
    for k in range(steps):
        if best['dev'] <= tolerance / 4: break
        lo, hi = scan[k], scan[k + 1]
        if f(lo) == 0 or (f(lo) > 0) == (f(hi) > 0): continue
        for _ in range(40):
            if hi['theta'] - lo['theta'] <= 1e-7 * RAD: break
            mid = quadrants(pts, (lo['theta'] + hi['theta']) / 2, total)
            if (mid['dev'], mid['theta']) < (best['dev'], best['theta']): best = mid
            if mid['dev'] <= tolerance / 4 or f(mid) == 0: break
            if (f(mid) > 0) == (f(lo) > 0): lo = mid
            else: hi = mid
    return best, total


def ring_area(ring):
    return abs(sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))) / 2


def quarters_land(name, fwd):
    gj = json.load(open(os.path.join(DATA, name)))
    out = {}
    for ft in gj['features']:
        if 'quarter' not in ft['properties']: continue
        a = 0.0
        for poly in ft['geometry']['coordinates']:
            rings = [[fwd(lat, lng) for lng, lat in r] for r in poly]
            a += ring_area(rings[0]) - sum(ring_area(h) for h in rings[1:])
        out[ft['properties']['quarter']] = a / 1e6
    return out


def run(label, places_csv, quarters_geojson, expect):
    raw = read_places(places_csv)
    la = [q[0] for q in raw]; ln = [q[1] for q in raw]
    fwd = equal_area((min(la) + max(la)) / 2, (min(ln) + max(ln)) / 2)
    pts = [(*fwd(lat, lng), w) for lat, lng, w in raw]
    best, total = split(pts)
    shares = sorted(round(100 * x / total, 2) for x in best['q'])
    land = quarters_land(quarters_geojson, fwd)
    all_land = sum(land.values())
    pct = {k: round(100 * v / all_land, 2) for k, v in land.items()}
    ratio = max(land.values()) / min(land.values())
    print(f'{label}: {total:,.0f} people in {len(raw):,} places. Line angle {math.degrees(best["theta"]):.2f} degrees, '
          f'each quarter {", ".join(f"{s}%" for s in shares)} of the people (within {100 * best["dev"]:.2f} points of 25%).')
    for q in expect['quarters']:
        print(f'  {q["key"]} {q["side"]:<11} {pct[q["key"]]:6.2f}% of the land ({land[q["key"]]:,.1f} km2)')
    print(f'  largest over smallest: {ratio:.2f}')
    # the checks against numbers.json
    assert abs(total - expect['total']) < 1, (total, expect['total'])
    assert best['dev'] * 100 <= expect['dev_pct'] + 0.01, best['dev']
    for q in expect['quarters']:
        assert abs(pct[q['key']] - q['area_pct']) < 0.05, (q['key'], pct[q['key']], q['area_pct'])
    assert abs(ratio - expect['ratio']) / expect['ratio'] < 0.005, (ratio, expect['ratio'])
    return pct


if __name__ == '__main__':
    N = json.load(open(os.path.join(DATA, 'numbers.json')))
    run('Australia (SA2)', 'places_australia.csv', 'quarters_australia.geojson', N['australia'])
    run('Greater Adelaide (SA1)', 'places_greater_adelaide.csv', 'quarters_greater_adelaide.geojson', N['adelaide'])
    # the capitals from G
    G = N['australia']['G']
    with open(os.path.join(DATA, 'capitals.csv'), newline='') as f:
        caps = list(csv.DictReader(f))
    def bearing(a, b):
        p1, p2, dl = a[0] * RAD, b[0] * RAD, (b[1] - a[1]) * RAD
        return (math.degrees(math.atan2(math.sin(dl) * math.cos(p2), math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl))) + 360) % 360
    se = [c for c in caps if 90 <= bearing((G['lat'], G['lng']), (float(c['latitude']), float(c['longitude']))) < 180]
    print(f'Capitals between east and south of G: {len(se)} of {len(caps)} ({", ".join(c["city"] for c in se)})')
    assert len(se) == 6
    # and the people: the share of Australia's people between east and south of G
    pl = read_places('places_australia.csv')
    share = 100 * sum(w for lat, lng, w in pl if 90 <= bearing((G['lat'], G['lng']), (lat, lng)) < 180) / sum(w for *_, w in pl)
    print(f'Australians between east and south of G: {share:.1f}%')
    assert abs(share - N['australia']['people_from_G_pct']['south-east']) < 0.3
    print('Every check passed.')
