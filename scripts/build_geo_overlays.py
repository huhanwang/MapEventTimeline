#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List

import shapefile


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_DIR = ROOT / "public" / "data" / "geo" / "geojson" / "overlays"

MAJOR_MOTORWAY_REFS = {
    "G2", "G4", "G5", "G6", "G7", "G15", "G25", "G30", "G35", "G40", "G42", "G45",
    "G50", "G55", "G56", "G60", "G65", "G70", "G72", "G75", "G80", "G85",
}
MAJOR_TRUNK_REFS = {
    "G104", "G107", "G205", "G206", "G207", "G209", "G210", "G212", "G213", "G214",
    "G216", "G219", "G220", "G228", "G230", "G233", "G234", "G240", "G242",
    "G300", "G301", "G312", "G314", "G315", "G316", "G317", "G318", "G320",
    "G321", "G324", "G331",
}
MAJOR_RAIL_NAMES = {
    "京沪线", "京沪高铁", "京广线", "京广高速线", "京九线", "京哈线", "京哈高速线",
    "陇海线", "兰新线", "兰新客专线", "沪昆线", "沪昆高速线", "沪蓉线", "青藏线",
    "贵广高铁", "南昆铁路", "南昆高速铁路", "徐兰高速线", "杭深线", "京包线",
}
MAJOR_WATER_BASE_NAMES = {
    "长江", "黄河", "珠江", "黑龙江", "淮河", "松花江", "第二松花江", "汉江", "赣江",
    "湘江", "雅鲁藏布江", "澜沧江", "怒江", "塔里木河", "嘉陵江", "乌江", "岷江",
    "雅砻江", "渭河", "京杭运河", "金沙江", "额尔古纳河", "嫩江", "辽河", "海河",
}


def ref_tokens(ref_value: Any) -> List[str]:
    return [token.strip() for token in str(ref_value or "").split(";") if token.strip()]


def water_base_name(name: Any) -> str:
    text = str(name or "").strip()
    for sep in ("(", "（"):
        if sep in text:
            text = text.split(sep, 1)[0].strip()
    return text


def perpendicular_distance(point: List[float], start: List[float], end: List[float]) -> float:
    x, y = point[0], point[1]
    x1, y1 = start[0], start[1]
    x2, y2 = end[0], end[1]
    dx = x2 - x1
    dy = y2 - y1
    if dx == 0 and dy == 0:
        return math.hypot(x - x1, y - y1)
    numerator = abs(dy * x - dx * y + x2 * y1 - y2 * x1)
    denominator = math.hypot(dx, dy)
    return numerator / denominator


def simplify_line(points: List[List[float]], tolerance: float) -> List[List[float]]:
    if tolerance <= 0 or len(points) <= 2:
        return points

    keep = [False] * len(points)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(points) - 1)]

    while stack:
        start_idx, end_idx = stack.pop()
        max_distance = 0.0
        max_idx = None
        start = points[start_idx]
        end = points[end_idx]
        for idx in range(start_idx + 1, end_idx):
            distance = perpendicular_distance(points[idx], start, end)
            if distance > max_distance:
                max_distance = distance
                max_idx = idx
        if max_idx is not None and max_distance > tolerance:
            keep[max_idx] = True
            stack.append((start_idx, max_idx))
            stack.append((max_idx, end_idx))

    simplified = [pt for i, pt in enumerate(points) if keep[i]]
    return simplified if len(simplified) >= 2 else points[:2]


def simplify_ring(points: List[List[float]], tolerance: float) -> List[List[float]]:
    if len(points) <= 4:
        return points
    closed = points[0] == points[-1]
    work_points = points[:-1] if closed else points[:]
    simplified = simplify_line(work_points, tolerance)
    if len(simplified) < 3:
        simplified = work_points[:3]
    if simplified[0] != simplified[-1]:
        simplified.append(simplified[0])
    return simplified


def simplify_geometry(geometry: Dict[str, Any], tolerance: float) -> Dict[str, Any]:
    if tolerance <= 0:
        return geometry

    gtype = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if not gtype or coordinates is None:
        return geometry

    if gtype == "LineString":
        return {"type": gtype, "coordinates": simplify_line(coordinates, tolerance)}
    if gtype == "MultiLineString":
        return {
            "type": gtype,
            "coordinates": [simplify_line(line, tolerance) for line in coordinates if len(line) >= 2],
        }
    if gtype == "Polygon":
        return {
            "type": gtype,
            "coordinates": [simplify_ring(ring, tolerance) for ring in coordinates if len(ring) >= 4],
        }
    if gtype == "MultiPolygon":
        return {
            "type": gtype,
            "coordinates": [
                [simplify_ring(ring, tolerance) for ring in polygon if len(ring) >= 4]
                for polygon in coordinates
            ],
        }
    return geometry


def clean_geometry(geometry: Dict[str, Any]) -> Dict[str, Any] | None:
    gtype = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if not gtype or coordinates is None:
        return None

    if gtype == "LineString" and len(coordinates) >= 2:
        return geometry
    if gtype == "MultiLineString":
        lines = [line for line in coordinates if len(line) >= 2]
        if not lines:
            return None
        return {"type": gtype, "coordinates": lines}
    if gtype == "Polygon":
        rings = [ring for ring in coordinates if len(ring) >= 4]
        if not rings:
            return None
        return {"type": gtype, "coordinates": rings}
    if gtype == "MultiPolygon":
        polygons = []
        for polygon in coordinates:
            rings = [ring for ring in polygon if len(ring) >= 4]
            if rings:
                polygons.append(rings)
        if not polygons:
            return None
        return {"type": gtype, "coordinates": polygons}
    return geometry


def point_key(point: List[float], precision: int = 5) -> tuple[float, float]:
    return (round(point[0], precision), round(point[1], precision))


def merge_two_lines(left: List[List[float]], right: List[List[float]]) -> List[List[float]]:
    if left[-1] == right[0]:
        return left + right[1:]
    if left[-1] == right[-1]:
        return left + list(reversed(right[:-1]))
    if left[0] == right[-1]:
        return right + left[1:]
    if left[0] == right[0]:
        return list(reversed(right)) + left[1:]
    return left + right


def stitch_lines(lines: List[List[List[float]]]) -> List[List[List[float]]]:
    next_chain_id = 0
    chains: Dict[int, List[List[float]]] = {}
    start_map: Dict[tuple[float, float], int] = {}
    end_map: Dict[tuple[float, float], int] = {}

    def remove_chain(chain_id: int) -> None:
        chain = chains.pop(chain_id, None)
        if not chain:
            return
        start_map.pop(point_key(chain[0]), None)
        end_map.pop(point_key(chain[-1]), None)

    def register_chain(chain_id: int, chain: List[List[float]]) -> None:
        chains[chain_id] = chain
        start_map[point_key(chain[0])] = chain_id
        end_map[point_key(chain[-1])] = chain_id

    for raw_line in lines:
        if len(raw_line) < 2:
            continue
        line = [pt[:] for pt in raw_line]
        start = point_key(line[0])
        end = point_key(line[-1])

        if start not in end_map and end not in start_map and end in end_map:
            line.reverse()
            start = point_key(line[0])
            end = point_key(line[-1])
        elif start not in end_map and end not in start_map and start in start_map:
            line.reverse()
            start = point_key(line[0])
            end = point_key(line[-1])

        left_id = end_map.pop(start, None)
        right_id = start_map.pop(end, None)

        if left_id is not None and right_id is not None and left_id != right_id:
            left_chain = chains[left_id]
            right_chain = chains[right_id]
            end_map.pop(point_key(left_chain[-1]), None)
            start_map.pop(point_key(right_chain[0]), None)
            merged = left_chain + line[1:] + right_chain[1:]
            remove_chain(left_id)
            remove_chain(right_id)
            register_chain(next_chain_id, merged)
            next_chain_id += 1
            continue

        if left_id is not None:
            left_chain = chains[left_id]
            end_map.pop(point_key(left_chain[-1]), None)
            merged = left_chain + line[1:]
            remove_chain(left_id)
            register_chain(next_chain_id, merged)
            next_chain_id += 1
            continue

        if right_id is not None:
            right_chain = chains[right_id]
            start_map.pop(point_key(right_chain[0]), None)
            merged = line + right_chain[1:]
            remove_chain(right_id)
            register_chain(next_chain_id, merged)
            next_chain_id += 1
            continue

        register_chain(next_chain_id, line)
        next_chain_id += 1

    return list(chains.values())


@dataclass
class LayerConfig:
    key: str
    label: str
    source: Path
    source_encoding: str
    include: Callable[[Dict[str, Any]], bool]
    properties: Callable[[Dict[str, Any]], Dict[str, Any]]
    simplify_tolerance: float
    group_key: Callable[[Dict[str, Any]], str] | None = None
    min_bbox_diagonal: float = 0.0
    min_area_field: str | None = None
    min_area_value: float = 0.0


def build_layers() -> List[LayerConfig]:
    road_path = ROOT / "public" / "data" / "geo" / "【915186359751】2025年全国道路铁路数据" / "2025年全国道路铁路数据" / "全国道路数据.shp"
    rail_path = ROOT / "public" / "data" / "geo" / "【915186359751】2025年全国道路铁路数据" / "2025年全国道路铁路数据" / "全国铁路.shp"
    hyd1_path = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系分级【shp】" / "一级河流" / "hyd1_4l.shp"
    hyd23_path = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系分级【shp】" / "二三级河流" / "hyd2_4l.shp"
    lakes_path = ROOT / "public" / "data" / "geo" / "全国水系数据【shp】" / "全国水系【shp】" / "全国水系.shp"

    return [
        LayerConfig(
            key="road_motorway",
            label="高速公路",
            source=road_path,
            source_encoding="gb18030",
            include=lambda rec: rec["fclass"] == "motorway"
            and any(token in MAJOR_MOTORWAY_REFS for token in ref_tokens(rec["ref"])),
            properties=lambda rec: {
                "ref": rec["ref"],
                "name": rec["name"],
            },
            simplify_tolerance=0.00008,
            group_key=lambda rec: str(rec["name"] or rec["ref"] or "").strip(),
        ),
        LayerConfig(
            key="road_trunk",
            label="干道",
            source=road_path,
            source_encoding="gb18030",
            include=lambda rec: rec["fclass"] == "trunk"
            and any(token in MAJOR_TRUNK_REFS for token in ref_tokens(rec["ref"])),
            properties=lambda rec: {
                "ref": rec["ref"],
                "name": rec["name"],
            },
            simplify_tolerance=0.00008,
            group_key=lambda rec: str(rec["ref"] or rec["name"] or "").strip(),
        ),
        LayerConfig(
            key="rail_main",
            label="铁路",
            source=rail_path,
            source_encoding="utf-8",
            include=lambda rec: rec["fclass"] == "rail"
            and str(rec["name"] or "").strip() in MAJOR_RAIL_NAMES,
            properties=lambda rec: {
                "name": rec["name"],
            },
            simplify_tolerance=0.00008,
            group_key=lambda rec: str(rec["name"] or "").strip(),
        ),
        LayerConfig(
            key="water_river_l1",
            label="一级河流",
            source=hyd1_path,
            source_encoding="gb18030",
            include=lambda rec: water_base_name(rec["NAME"]) in MAJOR_WATER_BASE_NAMES,
            properties=lambda rec: {
                "name": rec["NAME"],
                "level": 1,
                "gbcode": rec["GBCODE"],
            },
            simplify_tolerance=0.00003,
            group_key=lambda rec: water_base_name(rec["NAME"]),
        ),
        LayerConfig(
            key="water_river_l2_l3",
            label="二三级河流",
            source=hyd23_path,
            source_encoding="gb18030",
            include=lambda rec: water_base_name(rec["NAME"]) in MAJOR_WATER_BASE_NAMES,
            properties=lambda rec: {
                "name": rec["NAME"],
                "level": rec["LEVEL_RIVE"],
                "gbcode": rec["GBCODE"],
            },
            simplify_tolerance=0.00003,
            group_key=lambda rec: water_base_name(rec["NAME"]),
        ),
        LayerConfig(
            key="water_lakes_reservoirs",
            label="湖泊水库",
            source=lakes_path,
            source_encoding="utf-8",
            include=lambda rec: ("湖" in rec["REMARK"]) or ("水库" in rec["REMARK"]),
            properties=lambda rec: {
                "name": rec["NAME"],
                "remark": rec["REMARK"],
            },
            simplify_tolerance=0.0001,
            min_area_field="Shape_Area",
            min_area_value=0.005,
        ),
    ]


def record_to_dict(field_names: List[str], record: shapefile._Record) -> Dict[str, Any]:
    return {field_names[idx]: value for idx, value in enumerate(record)}


def write_geojson(layer: LayerConfig, output_dir: Path) -> Dict[str, Any]:
    reader = shapefile.Reader(str(layer.source), encoding=layer.source_encoding, encodingErrors="ignore")
    field_names = [field[0] for field in reader.fields[1:]]
    output_path = output_dir / f"{layer.key}.geojson"
    feature_count = 0
    features_to_write: List[Dict[str, Any]] = []
    grouped_lines: Dict[str, Dict[str, Any]] = {}

    for shape_record in reader.iterShapeRecords():
        rec = record_to_dict(field_names, shape_record.record)
        if not layer.include(rec):
            continue
        if layer.min_area_field:
            area_value = float(rec.get(layer.min_area_field) or 0.0)
            if area_value < layer.min_area_value:
                continue
        if layer.min_bbox_diagonal > 0:
            xmin, ymin, xmax, ymax = shape_record.shape.bbox
            diagonal = math.hypot(xmax - xmin, ymax - ymin)
            if diagonal < layer.min_bbox_diagonal:
                continue

        geometry = shape_record.shape.__geo_interface__
        geometry = clean_geometry(geometry)
        if geometry is None:
            continue

        if layer.group_key and geometry["type"] in {"LineString", "MultiLineString"}:
            key = layer.group_key(rec)
            if not key:
                continue
            lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
            grouped = grouped_lines.setdefault(key, {"properties": layer.properties(rec), "lines": []})
            grouped["lines"].extend([[pt[:] for pt in line] for line in lines if len(line) >= 2])
            continue

        geometry = simplify_geometry(geometry, layer.simplify_tolerance)
        geometry = clean_geometry(geometry)
        if geometry is None:
            continue
        features_to_write.append({
            "type": "Feature",
            "properties": layer.properties(rec),
            "geometry": geometry,
        })

    for grouped in grouped_lines.values():
        stitched = stitch_lines(grouped["lines"])
        geometry: Dict[str, Any]
        if len(stitched) == 1:
            geometry = {"type": "LineString", "coordinates": stitched[0]}
        else:
            geometry = {"type": "MultiLineString", "coordinates": stitched}
        geometry = simplify_geometry(geometry, layer.simplify_tolerance)
        geometry = clean_geometry(geometry)
        if geometry is None:
            continue
        features_to_write.append({
            "type": "Feature",
            "properties": grouped["properties"],
            "geometry": geometry,
        })

    with output_path.open("w", encoding="utf-8") as fh:
        fh.write('{"type":"FeatureCollection","features":[\n')
        for idx, feature in enumerate(features_to_write):
            if idx > 0:
                fh.write(",\n")
            fh.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")))
        fh.write("\n]}\n")
    feature_count = len(features_to_write)

    return {
        "key": layer.key,
        "label": layer.label,
        "path": f"/data/geo/geojson/overlays/{layer.key}.geojson",
        "source": str(layer.source.relative_to(ROOT)),
        "features": feature_count,
        "size_bytes": output_path.stat().st_size,
        "simplify_tolerance": layer.simplify_tolerance,
        "min_bbox_diagonal": layer.min_bbox_diagonal,
        "min_area_field": layer.min_area_field,
        "min_area_value": layer.min_area_value,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build lightweight GeoJSON overlay layers from local shapefiles.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()

    output_dir = args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)

    manifest = {"layers": []}
    for layer in build_layers():
        meta = write_geojson(layer, output_dir)
        manifest["layers"].append(meta)
        size_mb = meta["size_bytes"] / 1024 / 1024
        print(f"{layer.key}: {meta['features']} features, {size_mb:.2f} MB")

    manifest_path = output_dir / "catalog.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"catalog: {manifest_path}")


if __name__ == "__main__":
    main()
