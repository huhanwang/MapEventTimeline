#!/usr/bin/env python3
from __future__ import annotations

import argparse
import contextlib
import csv
import fcntl
import json
import math
import re
from functools import lru_cache
from collections import Counter
from pathlib import Path
from typing import Any, Dict, Iterable, List, Tuple

import shapefile

from build_geo_overlays import (
    MAJOR_MOTORWAY_REFS,
    MAJOR_RAIL_NAMES,
    MAJOR_TRUNK_REFS,
    MAJOR_WATER_BASE_NAMES,
    ROOT,
    clean_geometry,
    simplify_geometry,
    stitch_lines,
    water_base_name,
)


DEFAULT_OUTPUT_DIR = ROOT / "public" / "data" / "geo" / "geojson" / "named"
DEFAULT_STATUS_PATH = DEFAULT_OUTPUT_DIR / "status.json"
DEFAULT_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "status.csv"
DEFAULT_CURATED_STATUS_PATH = DEFAULT_OUTPUT_DIR / "curated_status.json"
DEFAULT_CURATED_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "curated_status.csv"
DEFAULT_WATER_STATUS_PATH = DEFAULT_OUTPUT_DIR / "water_status.json"
DEFAULT_WATER_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "water_status.csv"
DEFAULT_ROAD_STATUS_PATH = DEFAULT_OUTPUT_DIR / "road_status.json"
DEFAULT_ROAD_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "road_status.csv"
DEFAULT_RAIL_STATUS_PATH = DEFAULT_OUTPUT_DIR / "rail_status.json"
DEFAULT_RAIL_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "rail_status.csv"
DEFAULT_ROAD_MOTORWAY_STATUS_PATH = DEFAULT_OUTPUT_DIR / "road_motorway_status.json"
DEFAULT_ROAD_MOTORWAY_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "road_motorway_status.csv"
DEFAULT_ROAD_TRUNK_STATUS_PATH = DEFAULT_OUTPUT_DIR / "road_trunk_status.json"
DEFAULT_ROAD_TRUNK_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "road_trunk_status.csv"
DEFAULT_RAIL_HSR_STATUS_PATH = DEFAULT_OUTPUT_DIR / "rail_hsr_status.json"
DEFAULT_RAIL_HSR_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "rail_hsr_status.csv"
DEFAULT_RAIL_CONVENTIONAL_STATUS_PATH = DEFAULT_OUTPUT_DIR / "rail_conventional_status.json"
DEFAULT_RAIL_CONVENTIONAL_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "rail_conventional_status.csv"
DEFAULT_ROAD_CLEAN_STATUS_PATH = DEFAULT_OUTPUT_DIR / "road_clean_status.json"
DEFAULT_ROAD_CLEAN_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "road_clean_status.csv"
DEFAULT_WATER_CLEAN_STATUS_PATH = DEFAULT_OUTPUT_DIR / "water_clean_status.json"
DEFAULT_WATER_CLEAN_STATUS_CSV_PATH = DEFAULT_OUTPUT_DIR / "water_clean_status.csv"
DEFAULT_BATCH_MANIFEST_PATH = DEFAULT_OUTPUT_DIR / "batch_build_summary.json"
DEFAULT_BATCH_PROGRESS_PATH = DEFAULT_OUTPUT_DIR / "batch_build_progress.json"
ROAD_BLACKLIST_PATH = ROOT / "scripts" / "road_blacklist.json"
WATER_BLACKLIST_PATH = ROOT / "scripts" / "water_blacklist.json"
RAIL_BLACKLIST_PATH = ROOT / "scripts" / "rail_blacklist.json"

KIND_DIRNAME = {
    "road": "road",
    "rail": "rail",
    "water": "water",
}

ROAD_PATH = ROOT / "public" / "data" / "geo" / "【915186359751】2025年全国道路铁路数据" / "2025年全国道路铁路数据" / "全国道路数据.shp"
RAIL_PATH = ROOT / "public" / "data" / "geo" / "【915186359751】2025年全国道路铁路数据" / "2025年全国道路铁路数据" / "全国铁路.shp"
HYD1_PATH = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系分级【shp】" / "一级河流" / "hyd1_4l.shp"
HYD23_PATH = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系分级【shp】" / "二三级河流" / "hyd2_4l.shp"
HYD4_PATH = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系分级【shp】" / "四级河流" / "River4_polyline.shp"
HYD5_PATH = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系分级【shp】" / "五级河流" / "River5_polyline.shp"


FOCUS_PRESET = {
    "road": ["京沪高速", "连霍高速", "沪渝高速", "京港澳高速"],
    "rail": ["京沪线", "京广线", "沪昆线", "京沪高铁"],
    "water": ["长江", "黄河", "淮河", "黑龙江", "松花江", "京杭运河"],
}

ROAD_NAME_ALIASES = {
    "京哈高速": {"refs": {"G1"}, "names": {"北京-哈尔滨高速公路"}},
    "京沪高速": {"refs": {"G2"}, "names": {"北京-上海高速公路"}},
    "京港澳高速": {"refs": {"G4"}, "names": {"北京-港澳高速公路"}},
    "连霍高速": {"refs": {"G30"}, "names": {"连云港-霍尔果斯高速公路"}},
    "沪渝高速": {"refs": {"G50"}, "names": {"上海-重庆高速公路"}},
}

ROAD_ALIAS_BY_NAME_OR_REF: Dict[str, str] = {}
for canonical_name, alias in ROAD_NAME_ALIASES.items():
    ROAD_ALIAS_BY_NAME_OR_REF[canonical_name] = canonical_name
    for name in alias.get("names", set()):
        ROAD_ALIAS_BY_NAME_OR_REF[name] = canonical_name
    for ref in alias.get("refs", set()):
        ROAD_ALIAS_BY_NAME_OR_REF[ref] = canonical_name

ROAD_EXTRACTION_CONFIG = {
    "default": {
        "bridge_gap": 0.05,
        "dedupe_endpoint_tol": 0.02,
        "dedupe_midpoint_tol": 0.01,
        "min_chain_length": 0.12,
        "min_ratio_of_longest": 0.08,
        "max_components": 8,
    },
    "京哈高速": {
        "bridge_gap": 0.05,
    },
    "京沪高速": {
        "bridge_gap": 0.12,
    },
    "京港澳高速": {
        "bridge_gap": 0.09,
    },
    "沪渝高速": {
        "bridge_gap": 0.22,
    },
    "连霍高速": {
        "bridge_gap": 0.23,
        "min_chain_length": 0.08,
        "max_components": 10,
    },
}


def slugify(value: str) -> str:
    text = re.sub(r"\s+", "-", value.strip())
    text = re.sub(r"[^0-9A-Za-z\u4e00-\u9fff_-]+", "-", text)
    return text.strip("-").lower() or "item"


def normalized_road_tokens(value: Any) -> set[str]:
    text = str(value or "").strip()
    if not text:
        return set()
    tokens = {text}
    compact = re.sub(r"\s+", "", text)
    compact = re.sub(r"[-－—]+$", "", compact)
    tokens.add(compact)
    for part in re.split(r"[;；,:/\\\\]+", compact):
        part = part.strip()
        if part:
            tokens.add(part)
    no_paren = re.sub(r"[（(][^()（）]*[)）]", "", compact).strip()
    if no_paren:
        tokens.add(no_paren)
        for part in re.split(r"[;；,:/\\\\]+", no_paren):
            part = part.strip()
            if part:
                tokens.add(part)
    paren_parts = re.findall(r"[（(]([^()（）]+)[)）]", compact)
    for part in paren_parts:
        part = part.strip()
        if part:
            tokens.add(part)
    return {token for token in tokens if token}


def extract_road_route_codes(value: Any) -> List[str]:
    text = re.sub(r"\s+", "", str(value or "").strip()).upper()
    if not text:
        return []
    seen: List[str] = []
    for prefix in ("G", "S", "X"):
        matches = re.findall(rf"{prefix}\d+", text)
        if matches:
            for match in matches:
                if match not in seen:
                    seen.append(match)
            if prefix == "G":
                return seen
    return seen


def filename_for(kind: str, name: str) -> str:
    return f"{kind}_{slugify(name)}.geojson"


def relative_output_path(kind: str, name: str) -> str:
    return f"/data/geo/geojson/named/{KIND_DIRNAME[kind]}/{filename_for(kind, name)}"


def disk_path_for(output_dir: Path, kind: str, name: str) -> Path:
    return output_dir / KIND_DIRNAME[kind] / filename_for(kind, name)


def ensure_output_dirs(output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    for dirname in KIND_DIRNAME.values():
        (output_dir / dirname).mkdir(parents=True, exist_ok=True)


def scan_existing_features(output_dir: Path) -> List[Dict[str, Any]]:
    features: List[Dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for kind, dirname in KIND_DIRNAME.items():
        folder = output_dir / dirname
        if not folder.exists():
            continue
        for path in sorted(folder.glob(f"{kind}_*.geojson")):
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
                feature = (payload.get("features") or [])[0]
                name = str((feature.get("properties") or {}).get("name") or "").strip()
                geometry = feature.get("geometry") or {}
                if not name:
                    continue
                key = (kind, name)
                if key in seen:
                    continue
                seen.add(key)
                segment_count = 1 if geometry.get("type") == "LineString" else len(geometry.get("coordinates") or [])
                features.append(
                    {
                        "kind": kind,
                        "name": name,
                        "path": f"/data/geo/geojson/named/{dirname}/{path.name}",
                        "segments": segment_count,
                        "size_bytes": path.stat().st_size,
                    }
                )
            except Exception:
                continue
    return features


def refresh_manifest_from_disk(output_dir: Path, manifest: Dict[str, Any]) -> None:
    manifest["features"] = scan_existing_features(output_dir)


def migrate_flat_files(output_dir: Path) -> Dict[str, int]:
    moved = {"road": 0, "rail": 0, "water": 0}
    ensure_output_dirs(output_dir)
    for kind, dirname in KIND_DIRNAME.items():
        for path in output_dir.glob(f"{kind}_*.geojson"):
            target = output_dir / dirname / path.name
            if target.exists():
                path.unlink()
                continue
            path.rename(target)
            moved[kind] += 1
    return moved


@lru_cache(maxsize=1)
def load_rail_blacklist() -> Dict[str, Any]:
    if not RAIL_BLACKLIST_PATH.exists():
        return {"exact_names": [], "contains_tokens": [], "regex_patterns": []}
    try:
        data = json.loads(RAIL_BLACKLIST_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {"exact_names": [], "contains_tokens": [], "regex_patterns": []}
    return {
        "exact_names": data.get("exact_names", []),
        "contains_tokens": data.get("contains_tokens", []),
        "regex_patterns": data.get("regex_patterns", []),
    }


def load_blacklist(path: Path) -> Dict[str, Any]:
    if not path.exists():
        return {"exact_names": [], "contains_tokens": [], "regex_patterns": []}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {"exact_names": [], "contains_tokens": [], "regex_patterns": []}
    return {
        "exact_names": data.get("exact_names", []),
        "contains_tokens": data.get("contains_tokens", []),
        "regex_patterns": data.get("regex_patterns", []),
    }


@lru_cache(maxsize=1)
def load_road_blacklist() -> Dict[str, Any]:
    return load_blacklist(ROAD_BLACKLIST_PATH)


@lru_cache(maxsize=1)
def load_water_blacklist() -> Dict[str, Any]:
    return load_blacklist(WATER_BLACKLIST_PATH)


def is_blacklisted_rail_name(name: str) -> bool:
    text = str(name or "").strip()
    if not text:
        return False
    blacklist = load_rail_blacklist()
    if text in set(blacklist["exact_names"]):
        return True
    if any(token and token in text for token in blacklist["contains_tokens"]):
        return True
    if any(re.search(pattern, text) for pattern in blacklist["regex_patterns"]):
        return True
    return False


def is_blacklisted_name(name: str, blacklist: Dict[str, Any]) -> bool:
    text = str(name or "").strip()
    if not text:
        return False
    if text in set(blacklist["exact_names"]):
        return True
    if any(token and token in text for token in blacklist["contains_tokens"]):
        return True
    if any(re.search(pattern, text) for pattern in blacklist["regex_patterns"]):
        return True
    return False


def is_valid_water_name(name: str) -> bool:
    text = str(name or "").strip()
    if not text:
        return False
    if "_" in text:
        return False
    if len(text) <= 1:
        return False
    if re.fullmatch(r"[\W_]+", text):
        return False
    if not re.search(r"[\u4e00-\u9fff]", text):
        return False
    return True


def record_to_dict(reader: shapefile.Reader, record: shapefile._Record) -> Dict[str, Any]:
    fields = [field[0] for field in reader.fields[1:]]
    return {fields[idx]: value for idx, value in enumerate(record)}


def iter_records(path: Path, encoding: str) -> Iterable[Dict[str, Any]]:
    reader = shapefile.Reader(str(path), encoding=encoding, encodingErrors="ignore")
    for record in reader.iterRecords():
        yield record_to_dict(reader, record)


def endpoint_distance(a: List[float], b: List[float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def line_length(line: List[List[float]]) -> float:
    return sum(endpoint_distance(a, b) for a, b in zip(line, line[1:]))


def line_midpoint(line: List[List[float]]) -> List[float]:
    if len(line) <= 2:
        return line[len(line) // 2][:]

    target = line_length(line) / 2
    seen = 0.0
    for start, end in zip(line, line[1:]):
        segment = endpoint_distance(start, end)
        if seen + segment >= target and segment > 0:
            ratio = (target - seen) / segment
            return [
                start[0] + (end[0] - start[0]) * ratio,
                start[1] + (end[1] - start[1]) * ratio,
            ]
        seen += segment
    return line[len(line) // 2][:]


def dedupe_parallel_lines(
    lines: List[List[List[float]]],
    endpoint_tol: float,
    midpoint_tol: float,
) -> List[List[List[float]]]:
    if len(lines) <= 1:
        return [[pt[:] for pt in line] for line in lines if len(line) >= 2]

    kept: List[List[List[float]]] = []
    metadata: List[Tuple[List[float], List[float], List[float]]] = []
    ordered = sorted(
        ([[pt[:] for pt in line] for line in lines if len(line) >= 2]),
        key=line_length,
        reverse=True,
    )

    for line in ordered:
        start = line[0]
        end = line[-1]
        midpoint = line_midpoint(line)
        duplicate = False
        for kept_start, kept_end, kept_midpoint in metadata:
            endpoint_score = min(
                endpoint_distance(start, kept_start) + endpoint_distance(end, kept_end),
                endpoint_distance(start, kept_end) + endpoint_distance(end, kept_start),
            )
            if endpoint_score > endpoint_tol:
                continue
            if endpoint_distance(midpoint, kept_midpoint) > midpoint_tol:
                continue
            duplicate = True
            break
        if duplicate:
            continue
        kept.append(line)
        metadata.append((start[:], end[:], midpoint))

    return kept


def bridge_nearby_lines(lines: List[List[List[float]]], max_gap: float) -> List[List[List[float]]]:
    chains = [[pt[:] for pt in line] for line in lines if len(line) >= 2]
    if len(chains) <= 1 or max_gap <= 0:
        return chains

    changed = True
    while changed:
        changed = False
        best: tuple[float, int, int, str] | None = None
        for i in range(len(chains)):
            for j in range(i + 1, len(chains)):
                a = chains[i]
                b = chains[j]
                options = [
                    (endpoint_distance(a[-1], b[0]), "tail-head"),
                    (endpoint_distance(a[-1], b[-1]), "tail-tail"),
                    (endpoint_distance(a[0], b[0]), "head-head"),
                    (endpoint_distance(a[0], b[-1]), "head-tail"),
                ]
                dist, mode = min(options, key=lambda item: item[0])
                if dist > max_gap:
                    continue
                if best is None or dist < best[0]:
                    best = (dist, i, j, mode)
        if best is None:
            break

        dist, i, j, mode = best
        left = chains[i]
        right = chains[j]
        if mode == "tail-tail":
            right = list(reversed(right))
        elif mode == "head-head":
            left = list(reversed(left))
        elif mode == "head-tail":
            left, right = right, left

        merged = left + right
        chains[i] = merged
        chains.pop(j)
        changed = True

    return chains


def keep_major_chains(
    lines: List[List[List[float]]],
    *,
    min_chain_length: float,
    min_ratio_of_longest: float,
    max_components: int,
) -> List[List[List[float]]]:
    if len(lines) <= 1:
        return lines

    ranked = sorted(
        ((line_length(line), idx, line) for idx, line in enumerate(lines)),
        reverse=True,
    )
    if not ranked:
        return []

    longest = ranked[0][0]
    kept: List[List[List[float]]] = []
    for idx, (length, _order, line) in enumerate(ranked):
        if idx >= max_components:
            break
        if length < min_chain_length:
            continue
        if longest > 0 and length / longest < min_ratio_of_longest:
            continue
        kept.append(line)

    return kept or [ranked[0][2]]


def match_road(query: str, rec: Dict[str, Any]) -> bool:
    name = str(rec.get("name") or "").strip()
    ref = str(rec.get("ref") or "").strip()
    fclass = str(rec.get("fclass") or "").strip()
    if fclass not in {"motorway", "trunk"}:
        return False

    alias = ROAD_NAME_ALIASES.get(query, {})
    query_tokens = normalized_road_tokens(query)
    query_route_codes = set(extract_road_route_codes(query))
    ref_tokens = normalized_road_tokens(ref)
    ref_route_codes = set(extract_road_route_codes(ref))
    name_tokens = normalized_road_tokens(name)
    extra_names = set(alias.get("names", set()))
    extra_refs = set(alias.get("refs", set()))

    if query == name or query in name_tokens or query_tokens.intersection(name_tokens):
        return True
    if query_route_codes and query_route_codes.intersection(ref_route_codes):
        return True
    if query in ref_tokens or query_tokens.intersection(ref_tokens):
        return True
    if extra_names.intersection(name_tokens | ({name} if name else set())):
        return True
    if extra_refs.intersection(ref_tokens):
        return True
    return False


def match_rail(query: str, rec: Dict[str, Any]) -> bool:
    return str(rec.get("fclass") or "").strip() == "rail" and str(rec.get("name") or "").strip() == query


def match_water(query: str, rec: Dict[str, Any]) -> bool:
    return water_base_name(rec.get("NAME")) == query


def collect_lines(
    path: Path,
    encoding: str,
    match_fn,
    query: str,
    simplify_tolerance: float,
    bridge_gap: float = 0.0,
    dedupe_endpoint_tol: float = 0.0,
    dedupe_midpoint_tol: float = 0.0,
    min_chain_length: float = 0.0,
    min_ratio_of_longest: float = 0.0,
    max_components: int = 999,
) -> Tuple[List[List[List[float]]], Dict[str, Any]]:
    reader = shapefile.Reader(str(path), encoding=encoding, encodingErrors="ignore")
    grouped_lines: List[List[List[float]]] = []
    props: Dict[str, Any] | None = None

    for shape_record in reader.iterShapeRecords():
        rec = record_to_dict(reader, shape_record.record)
        if not match_fn(query, rec):
            continue
        geometry = clean_geometry(shape_record.shape.__geo_interface__)
        if geometry is None:
            continue
        if props is None:
            props = rec
        lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
        grouped_lines.extend([[pt[:] for pt in line] for line in lines if len(line) >= 2])

    if not grouped_lines:
        return [], {}

    grouped_lines = dedupe_parallel_lines(grouped_lines, dedupe_endpoint_tol, dedupe_midpoint_tol)
    stitched = stitch_lines(grouped_lines)
    stitched = bridge_nearby_lines(stitched, bridge_gap)
    stitched = keep_major_chains(
        stitched,
        min_chain_length=min_chain_length,
        min_ratio_of_longest=min_ratio_of_longest,
        max_components=max_components,
    )
    geometry: Dict[str, Any]
    if len(stitched) == 1:
        geometry = {"type": "LineString", "coordinates": stitched[0]}
    else:
        geometry = {"type": "MultiLineString", "coordinates": stitched}
    geometry = simplify_geometry(geometry, simplify_tolerance)
    geometry = clean_geometry(geometry)
    if geometry is None:
        return [], {}
    final_lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
    return final_lines, props or {}


def lines_to_geometry(
    lines: List[List[List[float]]],
    *,
    simplify_tolerance: float,
    bridge_gap: float,
    dedupe_endpoint_tol: float,
    dedupe_midpoint_tol: float,
    min_chain_length: float,
    min_ratio_of_longest: float,
    max_components: int,
) -> Dict[str, Any] | None:
    if not lines:
        return None

    grouped_lines = dedupe_parallel_lines(lines, dedupe_endpoint_tol, dedupe_midpoint_tol)
    stitched = stitch_lines(grouped_lines)
    stitched = bridge_nearby_lines(stitched, bridge_gap)
    stitched = keep_major_chains(
        stitched,
        min_chain_length=min_chain_length,
        min_ratio_of_longest=min_ratio_of_longest,
        max_components=max_components,
    )
    if len(stitched) == 1:
        geometry: Dict[str, Any] = {"type": "LineString", "coordinates": stitched[0]}
    else:
        geometry = {"type": "MultiLineString", "coordinates": stitched}
    geometry = simplify_geometry(geometry, simplify_tolerance)
    return clean_geometry(geometry)


def geometry_to_lines(geometry: Dict[str, Any] | None) -> List[List[List[float]]]:
    if geometry is None:
        return []
    if geometry["type"] == "LineString":
        return [geometry["coordinates"]]
    return geometry["coordinates"]


def collect_road_groups(requested: List[str]) -> Dict[str, Dict[str, Any]]:
    groups: Dict[str, Dict[str, Any]] = {name: {"lines": [], "props": None} for name in requested}
    if not requested:
        return groups

    ref_lookup: Dict[str, set[str]] = {}
    name_lookup: Dict[str, set[str]] = {}
    for query in requested:
        alias = ROAD_NAME_ALIASES.get(query, {})
        for token in normalized_road_tokens(query):
            name_lookup.setdefault(token, set()).add(query)
        for name in alias.get("names", set()):
            for token in normalized_road_tokens(name):
                name_lookup.setdefault(token, set()).add(query)
        for ref in list(alias.get("refs", set())) + extract_road_route_codes(query):
            ref_lookup.setdefault(ref.upper(), set()).add(query)

    reader = shapefile.Reader(str(ROAD_PATH), encoding="gb18030", encodingErrors="ignore")
    for shape_record in reader.iterShapeRecords():
        rec = record_to_dict(reader, shape_record.record)
        if str(rec.get("fclass") or "").strip() not in {"motorway", "trunk"}:
            continue
        name = str(rec.get("name") or "").strip()
        name_tokens = normalized_road_tokens(name)
        ref_tokens = {token.upper() for token in extract_road_route_codes(rec.get("ref"))}
        matched = set()
        for token in name_tokens:
            matched.update(name_lookup.get(token, set()))
        for token in ref_tokens:
            matched.update(ref_lookup.get(token, set()))
        if not matched:
            continue
        geometry = clean_geometry(shape_record.shape.__geo_interface__)
        if geometry is None:
            continue
        lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
        for query in matched:
            groups[query]["lines"].extend([[pt[:] for pt in line] for line in lines if len(line) >= 2])
            if groups[query]["props"] is None:
                groups[query]["props"] = rec
    return groups


def collect_rail_groups(requested: List[str]) -> Dict[str, Dict[str, Any]]:
    groups: Dict[str, Dict[str, Any]] = {name: {"lines": [], "props": None} for name in requested}
    if not requested:
        return groups
    requested_set = set(requested)
    reader = shapefile.Reader(str(RAIL_PATH), encoding="utf-8", encodingErrors="ignore")
    for shape_record in reader.iterShapeRecords():
        rec = record_to_dict(reader, shape_record.record)
        if str(rec.get("fclass") or "").strip() != "rail":
            continue
        name = str(rec.get("name") or "").strip()
        if name not in requested_set:
            continue
        geometry = clean_geometry(shape_record.shape.__geo_interface__)
        if geometry is None:
            continue
        lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
        groups[name]["lines"].extend([[pt[:] for pt in line] for line in lines if len(line) >= 2])
        if groups[name]["props"] is None:
            groups[name]["props"] = rec
    return groups


def collect_water_groups(requested: List[str]) -> Dict[str, Dict[str, Any]]:
    groups: Dict[str, Dict[str, Any]] = {name: {"lines": [], "props": None} for name in requested}
    if not requested:
        return groups
    requested_set = set(requested)
    for path in (HYD23_PATH, HYD1_PATH, HYD4_PATH, HYD5_PATH):
        reader = shapefile.Reader(str(path), encoding="gb18030", encodingErrors="ignore")
        for shape_record in reader.iterShapeRecords():
            rec = record_to_dict(reader, shape_record.record)
            base_name = water_base_name(rec.get("NAME"))
            if base_name not in requested_set:
                continue
            geometry = clean_geometry(shape_record.shape.__geo_interface__)
            if geometry is None:
                continue
            lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
            groups[base_name]["lines"].extend([[pt[:] for pt in line] for line in lines if len(line) >= 2])
            if groups[base_name]["props"] is None:
                groups[base_name]["props"] = rec
    return groups


def build_feature_from_group(kind: str, query: str, lines: List[List[List[float]]], props: Dict[str, Any] | None) -> Dict[str, Any] | None:
    if kind == "road":
        road_cfg = dict(ROAD_EXTRACTION_CONFIG["default"])
        road_cfg.update(ROAD_EXTRACTION_CONFIG.get(query, {}))
        geometry = lines_to_geometry(
            lines,
            simplify_tolerance=0.00005,
            bridge_gap=road_cfg["bridge_gap"],
            dedupe_endpoint_tol=road_cfg["dedupe_endpoint_tol"],
            dedupe_midpoint_tol=road_cfg["dedupe_midpoint_tol"],
            min_chain_length=road_cfg["min_chain_length"],
            min_ratio_of_longest=road_cfg["min_ratio_of_longest"],
            max_components=road_cfg["max_components"],
        )
        if geometry is None:
            return None
        return {
            "type": "Feature",
            "properties": {"name": query, "ref": (props or {}).get("ref", ""), "kind": "road"},
            "geometry": geometry,
        }
    if kind == "rail":
        geometry = lines_to_geometry(
            lines,
            simplify_tolerance=0.00005,
            bridge_gap=0.015,
            dedupe_endpoint_tol=0.01,
            dedupe_midpoint_tol=0.006,
            min_chain_length=0.1,
            min_ratio_of_longest=0.06,
            max_components=8,
        )
        if geometry is None:
            return None
        return {"type": "Feature", "properties": {"name": query, "kind": "rail"}, "geometry": geometry}

    geometry = lines_to_geometry(
        lines,
        simplify_tolerance=0.00002,
        bridge_gap=0.008,
        dedupe_endpoint_tol=0.004,
        dedupe_midpoint_tol=0.003,
        min_chain_length=0.08,
        min_ratio_of_longest=0.04,
        max_components=10,
    )
    if geometry is None:
        return None
    return {
        "type": "Feature",
        "properties": {"name": query, "kind": "water", "gbcode": (props or {}).get("GBCODE", "")},
        "geometry": geometry,
    }


def process_requests_batch(
    output_dir: Path,
    manifest: Dict[str, Any],
    requests: Dict[str, List[str]],
) -> Dict[str, Any]:
    features = manifest.setdefault("features", [])
    feature_index = {(item["kind"], item["name"]): idx for idx, item in enumerate(features)}
    summary: Dict[str, Any] = {
        "road": {"requested": 0, "built": 0, "missing": 0},
        "rail": {"requested": 0, "built": 0, "missing": 0},
        "water": {"requested": 0, "built": 0, "missing": 0},
        "missing_items": [],
    }

    grouped = {
        "road": collect_road_groups(list(dict.fromkeys(requests["road"]))),
        "rail": collect_rail_groups(list(dict.fromkeys(requests["rail"]))),
        "water": collect_water_groups(list(dict.fromkeys(requests["water"]))),
    }

    progress_path = DEFAULT_BATCH_PROGRESS_PATH
    progress_path.write_text(
        json.dumps(
            {
                "stage": "grouped",
                "requested": {kind: len(dict.fromkeys(requests[kind])) for kind in ("road", "rail", "water")},
                "built": {"road": 0, "rail": 0, "water": 0},
                "missing": {"road": 0, "rail": 0, "water": 0},
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    for kind in ("road", "rail", "water"):
        for query in dict.fromkeys(requests[kind]):
            summary[kind]["requested"] += 1
            data = grouped[kind].get(query, {"lines": [], "props": None})
            feature = build_feature_from_group(kind, query, data["lines"], data["props"])
            if not feature:
                summary[kind]["missing"] += 1
                summary["missing_items"].append({"kind": kind, "name": query})
                continue
            path = disk_path_for(output_dir, kind, query)
            size = write_collection(path, feature)
            geometry = feature["geometry"]
            segment_count = 1 if geometry["type"] == "LineString" else len(geometry["coordinates"])
            entry = {
                "kind": kind,
                "name": query,
                "path": relative_output_path(kind, query),
                "segments": segment_count,
                "size_bytes": size,
            }
            idx = feature_index.get((kind, query))
            if idx is None:
                features.append(entry)
                feature_index[(kind, query)] = len(features) - 1
            else:
                features[idx] = entry
            summary[kind]["built"] += 1
            if summary[kind]["built"] % 25 == 0:
                progress_path.write_text(
                    json.dumps(
                        {
                            "stage": f"building_{kind}",
                            "requested": {k: summary[k]["requested"] for k in ("road", "rail", "water")},
                            "built": {k: summary[k]["built"] for k in ("road", "rail", "water")},
                            "missing": {k: summary[k]["missing"] for k in ("road", "rail", "water")},
                            "current": {"kind": kind, "name": query},
                        },
                        ensure_ascii=False,
                        indent=2,
                    )
                    + "\n",
                    encoding="utf-8",
                )
    progress_path.write_text(
        json.dumps({"stage": "completed", **summary}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return summary


def build_feature(kind: str, query: str) -> Dict[str, Any] | None:
    if kind == "road":
        road_cfg = dict(ROAD_EXTRACTION_CONFIG["default"])
        road_cfg.update(ROAD_EXTRACTION_CONFIG.get(query, {}))
        lines, props = collect_lines(
            ROAD_PATH,
            "gb18030",
            match_road,
            query,
            0.00005,
            bridge_gap=road_cfg["bridge_gap"],
            dedupe_endpoint_tol=road_cfg["dedupe_endpoint_tol"],
            dedupe_midpoint_tol=road_cfg["dedupe_midpoint_tol"],
            min_chain_length=road_cfg["min_chain_length"],
            min_ratio_of_longest=road_cfg["min_ratio_of_longest"],
            max_components=road_cfg["max_components"],
        )
        if not lines:
            return None
        geometry = {"type": "LineString", "coordinates": lines[0]} if len(lines) == 1 else {"type": "MultiLineString", "coordinates": lines}
        return {
            "type": "Feature",
            "properties": {
                "name": query,
                "ref": props.get("ref", ""),
                "kind": "road",
            },
            "geometry": geometry,
        }
    if kind == "rail":
        lines, _props = collect_lines(
            RAIL_PATH,
            "utf-8",
            match_rail,
            query,
            0.00005,
            bridge_gap=0.015,
            dedupe_endpoint_tol=0.01,
            dedupe_midpoint_tol=0.006,
            min_chain_length=0.1,
            min_ratio_of_longest=0.06,
            max_components=8,
        )
        if not lines:
            return None
        geometry = {"type": "LineString", "coordinates": lines[0]} if len(lines) == 1 else {"type": "MultiLineString", "coordinates": lines}
        return {
            "type": "Feature",
            "properties": {
                "name": query,
                "kind": "rail",
            },
            "geometry": geometry,
        }

    hyd23_lines, props = collect_lines(
        HYD23_PATH,
        "gb18030",
        match_water,
        query,
        0.00002,
        bridge_gap=0.008,
        dedupe_endpoint_tol=0.004,
        dedupe_midpoint_tol=0.003,
        min_chain_length=0.08,
        min_ratio_of_longest=0.04,
        max_components=10,
    )
    hyd1_lines, hyd1_props = collect_lines(
        HYD1_PATH,
        "gb18030",
        match_water,
        query,
        0.00002,
        bridge_gap=0.008,
        dedupe_endpoint_tol=0.004,
        dedupe_midpoint_tol=0.003,
        min_chain_length=0.08,
        min_ratio_of_longest=0.04,
        max_components=10,
    )
    lines = hyd23_lines or hyd1_lines
    base_props = props or hyd1_props
    if not lines:
        return None
    geometry = {"type": "LineString", "coordinates": lines[0]} if len(lines) == 1 else {"type": "MultiLineString", "coordinates": lines}
    return {
        "type": "Feature",
        "properties": {
            "name": query,
            "kind": "water",
            "gbcode": base_props.get("GBCODE", ""),
        },
        "geometry": geometry,
    }


def write_collection(path: Path, feature: Dict[str, Any]) -> int:
    path.write_text(
        json.dumps({"type": "FeatureCollection", "features": [feature]}, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    return path.stat().st_size


def load_status_items(path: Path, kind: str) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    payload = json.loads(path.read_text(encoding="utf-8"))
    items = payload.get("items", [])
    return [item for item in items if item.get("kind") == kind]


def build_batch_requests() -> Dict[str, List[str]]:
    road_items = load_status_items(DEFAULT_ROAD_CLEAN_STATUS_PATH, "road")
    water_items = load_status_items(DEFAULT_WATER_CLEAN_STATUS_PATH, "water")
    rail_items = load_status_items(DEFAULT_RAIL_STATUS_PATH, "rail")
    return {
        "road": [item["name"] for item in road_items],
        "water": [item["name"] for item in water_items],
        "rail": [item["name"] for item in rail_items],
    }


def process_requests(
    output_dir: Path,
    manifest: Dict[str, Any],
    requests: Dict[str, List[str]],
) -> Dict[str, Any]:
    features = manifest.setdefault("features", [])
    feature_index = {(item["kind"], item["name"]): idx for idx, item in enumerate(features)}
    summary: Dict[str, Any] = {
        "road": {"requested": 0, "built": 0, "missing": 0},
        "rail": {"requested": 0, "built": 0, "missing": 0},
        "water": {"requested": 0, "built": 0, "missing": 0},
        "missing_items": [],
    }

    for kind in ("road", "rail", "water"):
        seen = set()
        for query in requests[kind]:
            if query in seen:
                continue
            seen.add(query)
            summary[kind]["requested"] += 1
            feature = build_feature(kind, query)
            if not feature:
                summary[kind]["missing"] += 1
                summary["missing_items"].append({"kind": kind, "name": query})
                print(f"missing: {kind} {query}")
                continue
            path = disk_path_for(output_dir, kind, query)
            size = write_collection(path, feature)
            geometry = feature["geometry"]
            segment_count = 1 if geometry["type"] == "LineString" else len(geometry["coordinates"])
            entry = {
                "kind": kind,
                "name": query,
                "path": relative_output_path(kind, query),
                "segments": segment_count,
                "size_bytes": size,
            }
            idx = feature_index.get((kind, query))
            if idx is None:
                features.append(entry)
                feature_index[(kind, query)] = len(features) - 1
            else:
                features[idx] = entry
            summary[kind]["built"] += 1
            print(f"{kind} {query}: segments={segment_count} sizeMB={size / 1024 / 1024:.2f}")

    return summary


def discover_road_candidates() -> List[Dict[str, Any]]:
    candidates: Dict[str, Dict[str, Any]] = {}
    for rec in iter_records(ROAD_PATH, "gb18030"):
        fclass = str(rec.get("fclass") or "").strip()
        if fclass not in {"motorway", "trunk"}:
            continue

        raw_name = str(rec.get("name") or "").strip()
        ref_value = str(rec.get("ref") or "").strip()
        ref_tokens = [token.strip() for token in re.split(r"[;；,:/\\\\]+", ref_value) if token.strip()]
        canonical_name = ""
        source_name = raw_name
        source_ref = ref_tokens[0] if ref_tokens else ""

        if raw_name and raw_name in ROAD_ALIAS_BY_NAME_OR_REF:
            canonical_name = ROAD_ALIAS_BY_NAME_OR_REF[raw_name]
        else:
            for token in ref_tokens:
                if token in ROAD_ALIAS_BY_NAME_OR_REF:
                    canonical_name = ROAD_ALIAS_BY_NAME_OR_REF[token]
                    break

        if not canonical_name:
            canonical_name = raw_name or source_ref
        if not canonical_name:
            continue

        entry = candidates.setdefault(
            canonical_name,
            {
                "kind": "road",
                "name": canonical_name,
                "source_names": set(),
                "source_refs": set(),
                "fclasses": set(),
                "records": 0,
            },
        )
        if raw_name:
            entry["source_names"].add(raw_name)
        if source_ref:
            entry["source_refs"].add(source_ref)
        entry["fclasses"].add(fclass)
        entry["records"] += 1

    return sorted(
        (
            {
                "kind": item["kind"],
                "name": item["name"],
                "source_names": sorted(item["source_names"]),
                "source_refs": sorted(item["source_refs"]),
                "fclasses": sorted(item["fclasses"]),
                "records": item["records"],
            }
            for item in candidates.values()
        ),
        key=lambda item: (item["name"]),
    )


def discover_road_candidates_clean() -> List[Dict[str, Any]]:
    blacklist = load_road_blacklist()
    return [item for item in discover_road_candidates() if not is_blacklisted_name(item["name"], blacklist)]


def discover_rail_candidates() -> List[Dict[str, Any]]:
    counts: Counter[str] = Counter()
    for rec in iter_records(RAIL_PATH, "utf-8"):
        if str(rec.get("fclass") or "").strip() != "rail":
            continue
        name = str(rec.get("name") or "").strip()
        if is_valid_rail_name(name):
            counts[name] += 1
    return [
        {
            "kind": "rail",
            "name": name,
            "records": count,
        }
        for name, count in sorted(counts.items())
    ]


def is_high_speed_rail_name(name: str) -> bool:
    text = str(name or "").strip()
    return any(token in text for token in ("高铁", "客专", "高速线", "高速铁路"))


def is_valid_rail_name(name: str) -> bool:
    text = str(name or "").strip()
    if not text:
        return False
    if is_blacklisted_rail_name(text):
        return False
    if re.fullmatch(r"\d+[道股]", text):
        return False
    if re.fullmatch(r"\d+道", text):
        return False
    if "铁轨实验线" in text:
        return False
    blocked_tokens = (
        "专用线",
        "联络线",
        "线路所",
        "动车走行线",
        "牵出线",
        "存车线",
        "渡线",
        "库线",
        "禁溜线",
        "迂回线",
        "三角线",
        "支线",
        "货联线",
        "入库线",
        "出库线",
        "油库线",
        "煤矿铁路",
        "专运线",
        "专线",
        "疏解线",
        "走行线",
        "货车线",
        "装卸线",
        "厂线",
        "矿线",
        "港线",
        "油田铁路",
        "工业线",
        "疏港",
        "实业",
        "煤",
    )
    if any(token in text for token in blocked_tokens):
        return False
    if "牵" in text:
        return False
    if re.search(r"^[A-Za-z0-9]+线$", text):
        return False
    if re.search(r"转\d+线", text):
        return False
    if "机待线" in text:
        return False
    if re.search(r"[A-Za-z]{1,4}线$", text):
        return False
    if re.search(r"^[一二三四五六七八九十0-9〇零两]+线$", text):
        return False
    if re.search(r"场", text) and text.endswith("线"):
        return False
    if not re.search(r"(线|铁路|高铁|客专|高速线|高速铁路)$", text):
        return False
    return True


def discover_water_candidates() -> List[Dict[str, Any]]:
    candidates: Dict[str, Dict[str, Any]] = {}
    for level, path in (("1", HYD1_PATH), ("2_3", HYD23_PATH)):
        for rec in iter_records(path, "gb18030"):
            base_name = water_base_name(rec.get("NAME"))
            if not base_name:
                continue
            entry = candidates.setdefault(
                base_name,
                {
                    "kind": "water",
                    "name": base_name,
                    "levels": set(),
                    "gbcodes": set(),
                    "records": 0,
                },
            )
            entry["levels"].add(level)
            gbcode = str(rec.get("GBCODE") or "").strip()
            if gbcode:
                entry["gbcodes"].add(gbcode)
            entry["records"] += 1

    return sorted(
        (
            {
                "kind": item["kind"],
                "name": item["name"],
                "levels": sorted(item["levels"]),
                "gbcodes": sorted(item["gbcodes"]),
                "records": item["records"],
            }
            for item in candidates.values()
        ),
        key=lambda item: (item["name"]),
    )


def filter_road_candidates_by_fclass(items: List[Dict[str, Any]], fclass: str) -> List[Dict[str, Any]]:
    filtered = []
    for item in items:
        if fclass in set(item.get("fclasses", [])):
            filtered.append(item)
    return filtered


def filter_rail_candidates_by_mode(items: List[Dict[str, Any]], mode: str) -> List[Dict[str, Any]]:
    filtered = []
    for item in items:
        is_hsr = is_high_speed_rail_name(item.get("name", ""))
        if mode == "hsr" and is_hsr:
            filtered.append(item)
        if mode == "conventional" and not is_hsr:
            filtered.append(item)
    return filtered


def discover_water_candidates_all_levels() -> List[Dict[str, Any]]:
    candidates: Dict[str, Dict[str, Any]] = {}
    for level, path in (("1", HYD1_PATH), ("2_3", HYD23_PATH), ("4", HYD4_PATH), ("5", HYD5_PATH)):
        for rec in iter_records(path, "gb18030"):
            base_name = water_base_name(rec.get("NAME"))
            if not is_valid_water_name(base_name):
                continue
            if not base_name:
                continue
            entry = candidates.setdefault(
                base_name,
                {
                    "kind": "water",
                    "name": base_name,
                    "levels": set(),
                    "gbcodes": set(),
                    "records": 0,
                },
            )
            entry["levels"].add(level)
            gbcode = str(rec.get("GBCODE") or "").strip()
            if gbcode:
                entry["gbcodes"].add(gbcode)
            entry["records"] += 1

    return sorted(
        (
            {
                "kind": item["kind"],
                "name": item["name"],
                "levels": sorted(item["levels"], key=lambda value: ("2_3" if value == "2_3" else value)),
                "gbcodes": sorted(item["gbcodes"]),
                "records": item["records"],
            }
            for item in candidates.values()
        ),
        key=lambda item: item["name"],
    )


def discover_water_candidates_clean() -> List[Dict[str, Any]]:
    blacklist = load_water_blacklist()
    return [item for item in discover_water_candidates_all_levels() if not is_blacklisted_name(item["name"], blacklist)]


def build_status_manifest(
    output_dir: Path,
    manifest: Dict[str, Any],
    *,
    status_path: Path = DEFAULT_STATUS_PATH,
) -> Dict[str, Any]:
    extracted_index = {(item["kind"], item["name"]): item for item in manifest.get("features", [])}
    candidate_groups = {
        "road": discover_road_candidates(),
        "rail": discover_rail_candidates(),
        "water": discover_water_candidates(),
    }

    status: Dict[str, Any] = {
        "generated_from": str(output_dir.relative_to(ROOT)),
        "summary": {},
        "items": [],
    }

    for kind, items in candidate_groups.items():
        extracted_count = 0
        pending_count = 0
        for item in items:
            extracted = extracted_index.get((kind, item["name"]))
            status["items"].append(
                {
                    **item,
                    "status": "extracted" if extracted else "pending",
                    "extracted": bool(extracted),
                    "output_path": extracted.get("path") if extracted else None,
                    "segments": extracted.get("segments") if extracted else None,
                    "size_bytes": extracted.get("size_bytes") if extracted else None,
                }
            )
            if extracted:
                extracted_count += 1
            else:
                pending_count += 1
        status["summary"][kind] = {
            "total": len(items),
            "extracted": extracted_count,
            "pending": pending_count,
        }

    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return status


def discover_curated_road_candidates() -> List[Dict[str, Any]]:
    candidates: Dict[str, Dict[str, Any]] = {}
    target_refs = MAJOR_MOTORWAY_REFS | MAJOR_TRUNK_REFS

    for rec in iter_records(ROAD_PATH, "gb18030"):
        fclass = str(rec.get("fclass") or "").strip()
        if fclass not in {"motorway", "trunk"}:
            continue

        raw_name = str(rec.get("name") or "").strip()
        ref_tokens = [token.strip().upper() for token in str(rec.get("ref") or "").split(";") if token.strip()]
        matched_refs = [token for token in ref_tokens if token in target_refs]
        if not matched_refs:
            continue

        canonical_name = ""
        if raw_name and raw_name in ROAD_ALIAS_BY_NAME_OR_REF:
            canonical_name = ROAD_ALIAS_BY_NAME_OR_REF[raw_name]
        else:
            for token in matched_refs:
                if token in ROAD_ALIAS_BY_NAME_OR_REF:
                    canonical_name = ROAD_ALIAS_BY_NAME_OR_REF[token]
                    break
        if not canonical_name:
            canonical_name = matched_refs[0]

        entry = candidates.setdefault(
            canonical_name,
            {
                "kind": "road",
                "name": canonical_name,
                "source_names": set(),
                "source_refs": set(),
                "fclasses": set(),
                "records": 0,
            },
        )
        if raw_name:
            entry["source_names"].add(raw_name)
        entry["source_refs"].update(matched_refs)
        entry["fclasses"].add(fclass)
        entry["records"] += 1

    return sorted(
        (
            {
                "kind": item["kind"],
                "name": item["name"],
                "source_names": sorted(item["source_names"]),
                "source_refs": sorted(item["source_refs"]),
                "fclasses": sorted(item["fclasses"]),
                "records": item["records"],
            }
            for item in candidates.values()
        ),
        key=lambda item: item["name"],
    )


def discover_curated_rail_candidates() -> List[Dict[str, Any]]:
    counts: Counter[str] = Counter()
    for rec in iter_records(RAIL_PATH, "utf-8"):
        if str(rec.get("fclass") or "").strip() != "rail":
            continue
        name = str(rec.get("name") or "").strip()
        if name in MAJOR_RAIL_NAMES:
            counts[name] += 1
    return [
        {
            "kind": "rail",
            "name": name,
            "records": count,
        }
        for name, count in sorted(counts.items())
    ]


def discover_curated_water_candidates() -> List[Dict[str, Any]]:
    candidates: Dict[str, Dict[str, Any]] = {}
    allowed = set(MAJOR_WATER_BASE_NAMES)
    for level, path in (("1", HYD1_PATH), ("2_3", HYD23_PATH)):
        for rec in iter_records(path, "gb18030"):
            base_name = water_base_name(rec.get("NAME"))
            if base_name not in allowed:
                continue
            entry = candidates.setdefault(
                base_name,
                {
                    "kind": "water",
                    "name": base_name,
                    "levels": set(),
                    "gbcodes": set(),
                    "records": 0,
                },
            )
            entry["levels"].add(level)
            gbcode = str(rec.get("GBCODE") or "").strip()
            if gbcode:
                entry["gbcodes"].add(gbcode)
            entry["records"] += 1

    return sorted(
        (
            {
                "kind": item["kind"],
                "name": item["name"],
                "levels": sorted(item["levels"]),
                "gbcodes": sorted(item["gbcodes"]),
                "records": item["records"],
            }
            for item in candidates.values()
        ),
        key=lambda item: item["name"],
    )


def build_curated_status_manifest(
    output_dir: Path,
    manifest: Dict[str, Any],
    *,
    status_path: Path = DEFAULT_CURATED_STATUS_PATH,
) -> Dict[str, Any]:
    extracted_index = {(item["kind"], item["name"]): item for item in manifest.get("features", [])}
    candidate_groups = {
        "road": discover_curated_road_candidates(),
        "rail": discover_curated_rail_candidates(),
        "water": discover_curated_water_candidates(),
    }

    status: Dict[str, Any] = {
        "generated_from": str(output_dir.relative_to(ROOT)),
        "scope": "curated_mainlines",
        "summary": {},
        "items": [],
    }

    for kind, items in candidate_groups.items():
        extracted_count = 0
        pending_count = 0
        for item in items:
            extracted = extracted_index.get((kind, item["name"]))
            status["items"].append(
                {
                    **item,
                    "status": "extracted" if extracted else "pending",
                    "extracted": bool(extracted),
                    "output_path": extracted.get("path") if extracted else None,
                    "segments": extracted.get("segments") if extracted else None,
                    "size_bytes": extracted.get("size_bytes") if extracted else None,
                }
            )
            if extracted:
                extracted_count += 1
            else:
                pending_count += 1
        status["summary"][kind] = {
            "total": len(items),
            "extracted": extracted_count,
            "pending": pending_count,
        }

    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return status


def build_water_status_manifest(
    output_dir: Path,
    manifest: Dict[str, Any],
    *,
    status_path: Path = DEFAULT_WATER_STATUS_PATH,
) -> Dict[str, Any]:
    extracted_index = {(item["kind"], item["name"]): item for item in manifest.get("features", [])}
    items = discover_water_candidates_all_levels()

    status: Dict[str, Any] = {
        "generated_from": str(output_dir.relative_to(ROOT)),
        "scope": "water_all_levels",
        "summary": {
            "water": {
                "total": len(items),
                "extracted": 0,
                "pending": 0,
            }
        },
        "items": [],
    }

    for item in items:
        extracted = extracted_index.get(("water", item["name"]))
        status["items"].append(
            {
                **item,
                "status": "extracted" if extracted else "pending",
                "extracted": bool(extracted),
                "output_path": extracted.get("path") if extracted else None,
                "segments": extracted.get("segments") if extracted else None,
                "size_bytes": extracted.get("size_bytes") if extracted else None,
            }
        )
        if extracted:
            status["summary"]["water"]["extracted"] += 1
        else:
            status["summary"]["water"]["pending"] += 1

    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return status


def build_single_kind_status_manifest(
    output_dir: Path,
    manifest: Dict[str, Any],
    *,
    kind: str,
    status_path: Path,
) -> Dict[str, Any]:
    extracted_index = {(item["kind"], item["name"]): item for item in manifest.get("features", [])}
    if kind == "road":
        items = discover_road_candidates()
    elif kind == "rail":
        items = discover_rail_candidates()
    else:
        raise ValueError(f"unsupported kind: {kind}")

    status: Dict[str, Any] = {
        "generated_from": str(output_dir.relative_to(ROOT)),
        "scope": f"{kind}_only",
        "summary": {
            kind: {
                "total": len(items),
                "extracted": 0,
                "pending": 0,
            }
        },
        "items": [],
    }

    for item in items:
        extracted = extracted_index.get((kind, item["name"]))
        status["items"].append(
            {
                **item,
                "status": "extracted" if extracted else "pending",
                "extracted": bool(extracted),
                "output_path": extracted.get("path") if extracted else None,
                "segments": extracted.get("segments") if extracted else None,
                "size_bytes": extracted.get("size_bytes") if extracted else None,
            }
        )
        if extracted:
            status["summary"][kind]["extracted"] += 1
        else:
            status["summary"][kind]["pending"] += 1

    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return status


def build_named_items_status_manifest(
    output_dir: Path,
    manifest: Dict[str, Any],
    *,
    kind: str,
    items: List[Dict[str, Any]],
    scope: str,
    status_path: Path,
) -> Dict[str, Any]:
    extracted_index = {(item["kind"], item["name"]): item for item in manifest.get("features", [])}
    status: Dict[str, Any] = {
        "generated_from": str(output_dir.relative_to(ROOT)),
        "scope": scope,
        "summary": {
            kind: {
                "total": len(items),
                "extracted": 0,
                "pending": 0,
            }
        },
        "items": [],
    }
    for item in items:
        extracted = extracted_index.get((kind, item["name"]))
        status["items"].append(
            {
                **item,
                "status": "extracted" if extracted else "pending",
                "extracted": bool(extracted),
                "output_path": extracted.get("path") if extracted else None,
                "segments": extracted.get("segments") if extracted else None,
                "size_bytes": extracted.get("size_bytes") if extracted else None,
            }
        )
        if extracted:
            status["summary"][kind]["extracted"] += 1
        else:
            status["summary"][kind]["pending"] += 1
    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return status


def build_filtered_status_manifest(
    output_dir: Path,
    manifest: Dict[str, Any],
    *,
    kind: str,
    items: List[Dict[str, Any]],
    scope: str,
    status_path: Path,
) -> Dict[str, Any]:
    extracted_index = {(item["kind"], item["name"]): item for item in manifest.get("features", [])}
    status: Dict[str, Any] = {
        "generated_from": str(output_dir.relative_to(ROOT)),
        "scope": scope,
        "summary": {
            kind: {
                "total": len(items),
                "extracted": 0,
                "pending": 0,
            }
        },
        "items": [],
    }

    for item in items:
        extracted = extracted_index.get((kind, item["name"]))
        status["items"].append(
            {
                **item,
                "status": "extracted" if extracted else "pending",
                "extracted": bool(extracted),
                "output_path": extracted.get("path") if extracted else None,
                "segments": extracted.get("segments") if extracted else None,
                "size_bytes": extracted.get("size_bytes") if extracted else None,
            }
        )
        if extracted:
            status["summary"][kind]["extracted"] += 1
        else:
            status["summary"][kind]["pending"] += 1

    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return status


def write_status_csv(status: Dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "kind",
        "name",
        "status",
        "extracted",
        "records",
        "segments",
        "size_bytes",
        "output_path",
        "source_names",
        "source_refs",
        "fclasses",
        "levels",
        "gbcodes",
    ]
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for item in status["items"]:
            writer.writerow(
                {
                    "kind": item["kind"],
                    "name": item["name"],
                    "status": item["status"],
                    "extracted": item["extracted"],
                    "records": item.get("records", ""),
                    "segments": item.get("segments", ""),
                    "size_bytes": item.get("size_bytes", ""),
                    "output_path": item.get("output_path", ""),
                    "source_names": "|".join(item.get("source_names", [])),
                    "source_refs": "|".join(item.get("source_refs", [])),
                    "fclasses": "|".join(item.get("fclasses", [])),
                    "levels": "|".join(item.get("levels", [])),
                    "gbcodes": "|".join(item.get("gbcodes", [])),
                }
            )


@contextlib.contextmanager
def locked_manifest(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+", encoding="utf-8") as fh:
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
        fh.seek(0)
        try:
            payload = fh.read().strip()
            manifest = json.loads(payload) if payload else {"features": []}
        except Exception:
            manifest = {"features": []}
        yield manifest
        fh.seek(0)
        fh.truncate()
        fh.write(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
        fh.flush()
        fcntl.flock(fh.fileno(), fcntl.LOCK_UN)


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract named major road/rail/water features for frontend use.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--status-path", type=Path, default=DEFAULT_STATUS_PATH)
    parser.add_argument("--status-csv-path", type=Path, default=DEFAULT_STATUS_CSV_PATH)
    parser.add_argument("--curated-status-path", type=Path, default=DEFAULT_CURATED_STATUS_PATH)
    parser.add_argument("--curated-status-csv-path", type=Path, default=DEFAULT_CURATED_STATUS_CSV_PATH)
    parser.add_argument("--water-status-path", type=Path, default=DEFAULT_WATER_STATUS_PATH)
    parser.add_argument("--water-status-csv-path", type=Path, default=DEFAULT_WATER_STATUS_CSV_PATH)
    parser.add_argument("--road-status-path", type=Path, default=DEFAULT_ROAD_STATUS_PATH)
    parser.add_argument("--road-status-csv-path", type=Path, default=DEFAULT_ROAD_STATUS_CSV_PATH)
    parser.add_argument("--rail-status-path", type=Path, default=DEFAULT_RAIL_STATUS_PATH)
    parser.add_argument("--rail-status-csv-path", type=Path, default=DEFAULT_RAIL_STATUS_CSV_PATH)
    parser.add_argument("--road-motorway-status-path", type=Path, default=DEFAULT_ROAD_MOTORWAY_STATUS_PATH)
    parser.add_argument("--road-motorway-status-csv-path", type=Path, default=DEFAULT_ROAD_MOTORWAY_STATUS_CSV_PATH)
    parser.add_argument("--road-trunk-status-path", type=Path, default=DEFAULT_ROAD_TRUNK_STATUS_PATH)
    parser.add_argument("--road-trunk-status-csv-path", type=Path, default=DEFAULT_ROAD_TRUNK_STATUS_CSV_PATH)
    parser.add_argument("--road-clean-status-path", type=Path, default=DEFAULT_ROAD_CLEAN_STATUS_PATH)
    parser.add_argument("--road-clean-status-csv-path", type=Path, default=DEFAULT_ROAD_CLEAN_STATUS_CSV_PATH)
    parser.add_argument("--rail-hsr-status-path", type=Path, default=DEFAULT_RAIL_HSR_STATUS_PATH)
    parser.add_argument("--rail-hsr-status-csv-path", type=Path, default=DEFAULT_RAIL_HSR_STATUS_CSV_PATH)
    parser.add_argument("--rail-conventional-status-path", type=Path, default=DEFAULT_RAIL_CONVENTIONAL_STATUS_PATH)
    parser.add_argument("--rail-conventional-status-csv-path", type=Path, default=DEFAULT_RAIL_CONVENTIONAL_STATUS_CSV_PATH)
    parser.add_argument("--water-clean-status-path", type=Path, default=DEFAULT_WATER_CLEAN_STATUS_PATH)
    parser.add_argument("--water-clean-status-csv-path", type=Path, default=DEFAULT_WATER_CLEAN_STATUS_CSV_PATH)
    parser.add_argument("--build-status", action="store_true", help="Build status list for extracted vs pending candidates.")
    parser.add_argument("--build-curated-status", action="store_true", help="Build curated mainline status list.")
    parser.add_argument("--build-water-status", action="store_true", help="Build water-only status list across levels 1/2-3/4/5.")
    parser.add_argument("--build-road-status", action="store_true", help="Build road-only status list.")
    parser.add_argument("--build-rail-status", action="store_true", help="Build rail-only status list.")
    parser.add_argument("--build-road-motorway-status", action="store_true", help="Build motorway-only road status list.")
    parser.add_argument("--build-road-trunk-status", action="store_true", help="Build trunk-only road status list.")
    parser.add_argument("--build-road-clean-status", action="store_true", help="Build cleaned road status list.")
    parser.add_argument("--build-rail-hsr-status", action="store_true", help="Build high-speed rail status list.")
    parser.add_argument("--build-rail-conventional-status", action="store_true", help="Build conventional rail status list.")
    parser.add_argument("--build-water-clean-status", action="store_true", help="Build cleaned water status list.")
    parser.add_argument("--build-clean-batch", action="store_true", help="Prebuild geojson files for road_clean, water_clean and rail clean lists.")
    parser.add_argument("--build-road-clean-batch", action="store_true", help="Prebuild geojson files for road_clean list.")
    parser.add_argument("--build-water-clean-batch", action="store_true", help="Prebuild geojson files for water_clean list.")
    parser.add_argument("--build-rail-clean-batch", action="store_true", help="Prebuild geojson files for rail clean list.")
    parser.add_argument("--migrate-flat-files", action="store_true", help="Move flat named geojson files into per-kind subdirectories.")
    parser.add_argument("--preset", choices=["focus"], help="Generate built-in focus preset.")
    parser.add_argument("--road", action="append", default=[], help="Road name or ref to extract. Repeatable.")
    parser.add_argument("--rail", action="append", default=[], help="Rail line name to extract. Repeatable.")
    parser.add_argument("--water", action="append", default=[], help="Water system name to extract. Repeatable.")
    args = parser.parse_args()

    requests = {
        "road": list(args.road),
        "rail": list(args.rail),
        "water": list(args.water),
    }
    if args.build_clean_batch or args.build_road_clean_batch or args.build_water_clean_batch or args.build_rail_clean_batch:
        batch_requests = build_batch_requests()
        if args.build_clean_batch or args.build_road_clean_batch:
            requests["road"].extend(batch_requests["road"])
        if args.build_clean_batch or args.build_rail_clean_batch:
            requests["rail"].extend(batch_requests["rail"])
        if args.build_clean_batch or args.build_water_clean_batch:
            requests["water"].extend(batch_requests["water"])
    if args.preset == "focus":
        for kind, names in FOCUS_PRESET.items():
            requests[kind].extend(names)

    output_dir = args.output_dir
    ensure_output_dirs(output_dir)

    if args.migrate_flat_files:
        moved = migrate_flat_files(output_dir)
        print(
            "migrated flat files: "
            f"road {moved['road']}, rail {moved['rail']}, water {moved['water']}"
        )

    manifest_path = output_dir / "catalog.json"
    with locked_manifest(manifest_path) as manifest:
        refresh_manifest_from_disk(output_dir, manifest)
        if args.build_clean_batch or args.build_road_clean_batch or args.build_water_clean_batch or args.build_rail_clean_batch:
            batch_summary = process_requests_batch(output_dir, manifest, requests)
        else:
            batch_summary = process_requests(output_dir, manifest, requests)
        refresh_manifest_from_disk(output_dir, manifest)
        if args.build_clean_batch or args.build_road_clean_batch or args.build_water_clean_batch or args.build_rail_clean_batch:
            summary_path = DEFAULT_BATCH_MANIFEST_PATH
            summary_path.write_text(json.dumps(batch_summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"batch summary: {summary_path}")

        if args.build_status or any(requests.values()):
            status = build_status_manifest(output_dir, manifest, status_path=args.status_path)
            write_status_csv(status, args.status_csv_path)
            summary = status["summary"]
            print(
                "status summary: "
                f"road {summary['road']['extracted']}/{summary['road']['total']}, "
                f"rail {summary['rail']['extracted']}/{summary['rail']['total']}, "
                f"water {summary['water']['extracted']}/{summary['water']['total']}"
            )

        if args.build_curated_status:
            curated_status = build_curated_status_manifest(output_dir, manifest, status_path=args.curated_status_path)
            write_status_csv(curated_status, args.curated_status_csv_path)
            summary = curated_status["summary"]
            print(
                "curated summary: "
                f"road {summary['road']['extracted']}/{summary['road']['total']}, "
                f"rail {summary['rail']['extracted']}/{summary['rail']['total']}, "
                f"water {summary['water']['extracted']}/{summary['water']['total']}"
            )

        if args.build_water_status:
            water_status = build_water_status_manifest(output_dir, manifest, status_path=args.water_status_path)
            write_status_csv(water_status, args.water_status_csv_path)
            summary = water_status["summary"]["water"]
            print(
                "water summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_road_status:
            road_status = build_single_kind_status_manifest(
                output_dir,
                manifest,
                kind="road",
                status_path=args.road_status_path,
            )
            write_status_csv(road_status, args.road_status_csv_path)
            summary = road_status["summary"]["road"]
            print(
                "road summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_rail_status:
            rail_status = build_single_kind_status_manifest(
                output_dir,
                manifest,
                kind="rail",
                status_path=args.rail_status_path,
            )
            write_status_csv(rail_status, args.rail_status_csv_path)
            summary = rail_status["summary"]["rail"]
            print(
                "rail summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_road_motorway_status:
            road_items = filter_road_candidates_by_fclass(discover_road_candidates(), "motorway")
            road_motorway_status = build_filtered_status_manifest(
                output_dir,
                manifest,
                kind="road",
                items=road_items,
                scope="road_motorway_only",
                status_path=args.road_motorway_status_path,
            )
            write_status_csv(road_motorway_status, args.road_motorway_status_csv_path)
            summary = road_motorway_status["summary"]["road"]
            print(
                "road motorway summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_road_trunk_status:
            road_items = filter_road_candidates_by_fclass(discover_road_candidates(), "trunk")
            road_trunk_status = build_filtered_status_manifest(
                output_dir,
                manifest,
                kind="road",
                items=road_items,
                scope="road_trunk_only",
                status_path=args.road_trunk_status_path,
            )
            write_status_csv(road_trunk_status, args.road_trunk_status_csv_path)
            summary = road_trunk_status["summary"]["road"]
            print(
                "road trunk summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_rail_hsr_status:
            rail_items = filter_rail_candidates_by_mode(discover_rail_candidates(), "hsr")
            rail_hsr_status = build_filtered_status_manifest(
                output_dir,
                manifest,
                kind="rail",
                items=rail_items,
                scope="rail_hsr_only",
                status_path=args.rail_hsr_status_path,
            )
            write_status_csv(rail_hsr_status, args.rail_hsr_status_csv_path)
            summary = rail_hsr_status["summary"]["rail"]
            print(
                "rail hsr summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_rail_conventional_status:
            rail_items = filter_rail_candidates_by_mode(discover_rail_candidates(), "conventional")
            rail_conventional_status = build_filtered_status_manifest(
                output_dir,
                manifest,
                kind="rail",
                items=rail_items,
                scope="rail_conventional_only",
                status_path=args.rail_conventional_status_path,
            )
            write_status_csv(rail_conventional_status, args.rail_conventional_status_csv_path)
            summary = rail_conventional_status["summary"]["rail"]
            print(
                "rail conventional summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_road_clean_status:
            road_clean_status = build_named_items_status_manifest(
                output_dir,
                manifest,
                kind="road",
                items=discover_road_candidates_clean(),
                scope="road_clean",
                status_path=args.road_clean_status_path,
            )
            write_status_csv(road_clean_status, args.road_clean_status_csv_path)
            summary = road_clean_status["summary"]["road"]
            print(
                "road clean summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

        if args.build_water_clean_status:
            water_clean_status = build_named_items_status_manifest(
                output_dir,
                manifest,
                kind="water",
                items=discover_water_candidates_clean(),
                scope="water_clean",
                status_path=args.water_clean_status_path,
            )
            write_status_csv(water_clean_status, args.water_clean_status_csv_path)
            summary = water_clean_status["summary"]["water"]
            print(
                "water clean summary: "
                f"{summary['extracted']}/{summary['total']} extracted, "
                f"{summary['pending']} pending"
            )

    print(f"catalog: {manifest_path}")
    if args.build_status or any(requests.values()):
        print(f"status: {args.status_path}")
        print(f"status csv: {args.status_csv_path}")
    if args.build_curated_status:
        print(f"curated status: {args.curated_status_path}")
        print(f"curated status csv: {args.curated_status_csv_path}")
    if args.build_water_status:
        print(f"water status: {args.water_status_path}")
        print(f"water status csv: {args.water_status_csv_path}")
    if args.build_road_status:
        print(f"road status: {args.road_status_path}")
        print(f"road status csv: {args.road_status_csv_path}")
    if args.build_rail_status:
        print(f"rail status: {args.rail_status_path}")
        print(f"rail status csv: {args.rail_status_csv_path}")
    if args.build_road_motorway_status:
        print(f"road motorway status: {args.road_motorway_status_path}")
        print(f"road motorway status csv: {args.road_motorway_status_csv_path}")
    if args.build_road_trunk_status:
        print(f"road trunk status: {args.road_trunk_status_path}")
        print(f"road trunk status csv: {args.road_trunk_status_csv_path}")
    if args.build_road_clean_status:
        print(f"road clean status: {args.road_clean_status_path}")
        print(f"road clean status csv: {args.road_clean_status_csv_path}")
    if args.build_rail_hsr_status:
        print(f"rail hsr status: {args.rail_hsr_status_path}")
        print(f"rail hsr status csv: {args.rail_hsr_status_csv_path}")
    if args.build_rail_conventional_status:
        print(f"rail conventional status: {args.rail_conventional_status_path}")
        print(f"rail conventional status csv: {args.rail_conventional_status_csv_path}")
    if args.build_water_clean_status:
        print(f"water clean status: {args.water_clean_status_path}")
        print(f"water clean status csv: {args.water_clean_status_csv_path}")


if __name__ == "__main__":
    main()
