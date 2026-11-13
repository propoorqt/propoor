# -*- coding: utf-8 -*-
"""Small geodesic helpers (WGS84 lng/lat, spherical Earth) used to compute GIS feature metrics server-side."""
import math

EARTH_R = 6371008.8  # metres


def haversine_m(a, b):
    lng1, lat1 = math.radians(a[0]), math.radians(a[1])
    lng2, lat2 = math.radians(b[0]), math.radians(b[1])
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * EARTH_R * math.asin(min(1.0, math.sqrt(h)))


def line_length_m(coords):
    return sum(haversine_m(coords[i], coords[i + 1]) for i in range(len(coords) - 1))


def ring_area_m2(ring):
    """Spherical polygon area of one ring (closed or open) in square metres."""
    pts = list(ring)
    if pts and pts[0] != pts[-1]:
        pts.append(pts[0])
    total = 0.0
    for i in range(len(pts) - 1):
        lng1, lat1 = math.radians(pts[i][0]), math.radians(pts[i][1])
        lng2, lat2 = math.radians(pts[i + 1][0]), math.radians(pts[i + 1][1])
        total += (lng2 - lng1) * (2 + math.sin(lat1) + math.sin(lat2))
    return abs(total) * EARTH_R ** 2 / 2


def validate_geometry(feature_type, geom):
    """Return (coords, error). feature_type is Point | Line | Polygon."""
    want = {"Point": "Point", "Line": "LineString", "Polygon": "Polygon"}.get(feature_type)
    if not want:
        return None, "feature_type must be Point, Line or Polygon"
    if not isinstance(geom, dict) or geom.get("type") != want:
        return None, f"geometry type must be {want}"
    coords = geom.get("coordinates")

    def ok(p):
        return (isinstance(p, (list, tuple)) and len(p) >= 2
                and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in p[:2])
                and -180 <= p[0] <= 180 and -90 <= p[1] <= 90)

    try:
        if want == "Point":
            if not ok(coords):
                return None, "invalid Point coordinates"
            return [coords[0], coords[1]], None
        if want == "LineString":
            if not isinstance(coords, list) or len(coords) < 2 or not all(ok(p) for p in coords):
                return None, "LineString needs at least 2 valid points"
            return [[p[0], p[1]] for p in coords], None
        ring = coords[0] if isinstance(coords, list) and coords else None
        if not isinstance(ring, list) or len(ring) < 3 or not all(ok(p) for p in ring):
            return None, "Polygon needs at least 3 valid points"
        return [[p[0], p[1]] for p in ring], None
    except (TypeError, IndexError):
        return None, "malformed geometry"
