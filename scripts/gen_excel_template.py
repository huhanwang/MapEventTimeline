#!/usr/bin/env python3
"""生成 Excel 导入模板（五个 Sheet）"""

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

HEADER_FILL   = PatternFill("solid", fgColor="2C3E50")
HEADER_FONT   = Font(color="FFFFFF", bold=True, size=10)
EXAMPLE_FILL  = PatternFill("solid", fgColor="EBF5FB")
EXAMPLE_FONT  = Font(color="5D6D7E", italic=True, size=10)
REQUIRED_FILL = PatternFill("solid", fgColor="FDFEFE")
SECTION_FILL  = PatternFill("solid", fgColor="D5F5E3")
SECTION_FONT  = Font(color="1E8449", bold=True, size=10)
THIN_BORDER   = Border(
    left=Side(style="thin", color="BDC3C7"),
    right=Side(style="thin", color="BDC3C7"),
    top=Side(style="thin", color="BDC3C7"),
    bottom=Side(style="thin", color="BDC3C7"),
)

def header(ws, row, col, text, width=None):
    c = ws.cell(row=row, column=col, value=text)
    c.fill = HEADER_FILL
    c.font = HEADER_FONT
    c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    c.border = THIN_BORDER
    if width:
        ws.column_dimensions[get_column_letter(col)].width = width

def example(ws, row, col, text):
    c = ws.cell(row=row, column=col, value=text)
    c.fill = EXAMPLE_FILL
    c.font = EXAMPLE_FONT
    c.alignment = Alignment(vertical="center", wrap_text=True)
    c.border = THIN_BORDER

def note(ws, row, col, text):
    c = ws.cell(row=row, column=col, value=text)
    c.fill = SECTION_FILL
    c.font = SECTION_FONT
    c.alignment = Alignment(vertical="center", wrap_text=True)
    c.border = THIN_BORDER

def add_dropdown(ws, col_letter, start_row, end_row, options):
    formula = '"' + ','.join(options) + '"'
    dv = DataValidation(type="list", formula1=formula, allow_blank=True)
    dv.sqref = f"{col_letter}{start_row}:{col_letter}{end_row}"
    ws.add_data_validation(dv)


# ─── Sheet1：项目信息 ──────────────────────────────────────────────────────────

def build_sheet1(wb):
    ws = wb.create_sheet("1_项目信息")
    ws.column_dimensions["A"].width = 18
    ws.column_dimensions["B"].width = 50
    ws.row_dimensions[1].height = 22

    fields = [
        ("标题",     "辽沈战役·廖兵团覆灭",          "必填"),
        ("背景",     "1948年10月，东北野战军发起对廖耀湘兵团的围歼战", "必填"),
        ("目标",     "展示廖兵团被围歼的全过程",       "必填"),
        ("我方颜色", "#e84040",                       "十六进制颜色，默认红"),
        ("敌方颜色", "#4488ff",                       "十六进制颜色，默认蓝"),
        ("中立颜色", "#888888",                       "十六进制颜色，默认灰"),
    ]

    header(ws, 1, 1, "字段")
    header(ws, 1, 2, "值")
    header(ws, 1, 3, "说明")

    for i, (field, val, desc) in enumerate(fields, start=2):
        ws.row_dimensions[i].height = 20
        example(ws, i, 1, field)
        example(ws, i, 2, val)
        note(ws, i, 3, desc)


# ─── Sheet2：幕 ───────────────────────────────────────────────────────────────

def build_sheet2(wb):
    ws = wb.create_sheet("2_幕")
    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 18

    cols = [
        ("序号",     6,  "从1开始，连续整数"),
        ("标题",     18, "这幕的标题，简短"),
        ("时长(秒)", 10, "这幕持续秒数，建议15-40"),
        ("焦点地名", 14, "镜头聚焦的地名（供参考）"),
        ("焦点经度", 10, "镜头中心经度，如 122.5"),
        ("焦点纬度", 10, "镜头中心纬度，如 41.2"),
        ("台词",     50, "旁白文字，支持换行"),
        ("视觉目标", 40, "这幕要让观众看到什么（给AI用）"),
    ]

    for i, (name, width, desc) in enumerate(cols, start=1):
        header(ws, 1, i, name, width)
        note(ws, 2, i, desc)

    examples = [
        (1, "态势总览", 25, "辽西走廊", 122.0, 41.5,
         "1948年10月，辽沈战役进入决定性阶段。廖耀湘兵团12万人被围困在辽西走廊，东北野战军从四面合围。",
         "展示整体战场态势，廖兵团被包围的大局"),
        (2, "塔山阻击", 20, "塔山",    120.8, 40.5,
         "塔山阵地，四纵死守六天六夜，以伤亡3000人的代价阻断国军增援通道。",
         "聚焦塔山防线，展示阻击态势"),
        (3, "合围收紧", 20, "胡家窝棚", 122.3, 41.3,
         "10月26日，廖兵团在胡家窝棚被全歼，廖耀湘被俘。",
         "展示包围圈收紧，廖兵团最终覆灭"),
    ]

    for r, row in enumerate(examples, start=3):
        ws.row_dimensions[r].height = 40
        for c, val in enumerate(row, start=1):
            example(ws, r, c, val)


# ─── Sheet3：全局布景 ─────────────────────────────────────────────────────────

def build_sheet3(wb):
    ws = wb.create_sheet("3_全局布景")
    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 18

    cols = [
        ("名称",   20, "地理要素名称，需在内置地理数据库中存在"),
        ("类型",   14, "railway / road / river / border / region"),
        ("备注",   30, "可选"),
    ]

    for i, (name, width, desc) in enumerate(cols, start=1):
        header(ws, 1, i, name, width)
        note(ws, 2, i, desc)

    examples = [
        ("北宁铁路", "railway", "京沈铁路，贯穿战场"),
        ("辽河",     "river",   ""),
        ("中朝边界", "border",  ""),
    ]

    for r, row in enumerate(examples, start=3):
        ws.row_dimensions[r].height = 20
        for c, val in enumerate(row, start=1):
            example(ws, r, c, val)

    add_dropdown(ws, "B", 3, 100, ["railway", "road", "river", "border", "region"])


# ─── Sheet4：演员表 ───────────────────────────────────────────────────────────

def build_sheet4(wb):
    ws = wb.create_sheet("4_演员表")
    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 36

    cols = [
        ("id",      14, "唯一标识，建议 obj-001 格式，不能重复"),
        ("名称",    16, "对象显示名称"),
        ("类型",    20, "从模板目录选择（见下拉）"),
        ("阵营",    10, "us / enemy / neutral"),
        ("坐标",    40, "点: lon,lat  线/面: lon1,lat1|lon2,lat2  圆: lon,lat,radius(米)"),
        ("标注文字", 16, "地图上显示的文字，留空则用名称"),
        ("备注",    30, "可选，给人看的说明"),
    ]

    for i, (name, width, desc) in enumerate(cols, start=1):
        header(ws, 1, i, name, width)
        note(ws, 2, i, desc)

    examples = [
        ("obj-001", "廖兵团",   "armored-division", "enemy",
         "122.3,41.3",                                          "廖耀湘兵团", "12万人"),
        ("obj-002", "塔山防线", "defense-line",     "us",
         "120.6,40.4|120.8,40.5|121.0,40.4",                   "塔山阵地",   "四纵阵地"),
        ("obj-003", "黑山阵地", "defense-line",     "us",
         "122.1,41.7|122.4,41.5",                               "",           ""),
        ("obj-004", "沈阳",     "strategic-city",   "enemy",
         "123.43,41.80,8000",                                   "沈阳",       "圆形，半径8km"),
        ("obj-005", "锦州",     "strategic-city",   "us",
         "121.13,41.10,6000",                                   "锦州",       ""),
        ("obj-006", "包围圈",   "encirclement",     "us",
         "122.0,41.2|122.8,41.5|123.0,41.0|122.5,40.8|122.0,41.2", "",       "闭合多边形"),
    ]

    SEMANTIC_TYPES = [
        "infantry-division", "armored-division", "artillery-division",
        "naval-fleet", "air-squadron", "command-post",
        "defense-line", "frontline", "blockade-line", "supply-line",
        "advance-arrow", "retreat-arrow", "encirclement",
        "strategic-city", "operational-node", "reference-point",
    ]

    for r, row in enumerate(examples, start=3):
        ws.row_dimensions[r].height = 20
        for c, val in enumerate(row, start=1):
            example(ws, r, c, val)

    add_dropdown(ws, "C", 3, 200, SEMANTIC_TYPES)
    add_dropdown(ws, "D", 3, 200, ["us", "enemy", "neutral"])


# ─── Sheet5：出场表 ───────────────────────────────────────────────────────────

def build_sheet5(wb):
    ws = wb.create_sheet("5_出场表")
    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 54

    cols = [
        ("对象id",       14, "对应演员表的 id"),
        ("幕序号",       14, "单幕: 2  多幕: 1,3,5  范围: 2-4  全程: *"),
        ("角色",         10, "actor=叙事主体 / scenery=背景布景"),
        ("进场位置(可选)", 30, "覆盖演员表坐标。点: lon,lat  线: lon1,lat1|lon2,lat2\n留空则用演员表默认坐标"),
        ("备注",         30, "可选"),
    ]

    for i, (name, width, desc) in enumerate(cols, start=1):
        header(ws, 1, i, name, width)
        note(ws, 2, i, desc)

    examples = [
        ("obj-001", "2",   "actor",   "122.5,41.4", "第2幕廖兵团在此位置"),
        ("obj-001", "3",   "actor",   "122.3,41.2", "第3幕收缩到这里"),
        ("obj-002", "2,3", "scenery", "",            "塔山防线两幕都显示，位置不变"),
        ("obj-003", "3",   "actor",   "",            ""),
        ("obj-004", "*",   "scenery", "",            "沈阳全程可见"),
        ("obj-005", "*",   "scenery", "",            "锦州全程可见"),
        ("obj-006", "3",   "actor",   "",            "第3幕显示包围圈"),
    ]

    for r, row in enumerate(examples, start=3):
        ws.row_dimensions[r].height = 20
        for c, val in enumerate(row, start=1):
            example(ws, r, c, val)

    add_dropdown(ws, "C", 3, 200, ["actor", "scenery"])


# ─── 说明 Sheet ───────────────────────────────────────────────────────────────

def build_readme(wb):
    ws = wb.create_sheet("0_使用说明", 0)
    ws.column_dimensions["A"].width = 80
    ws.row_dimensions[1].height = 30

    lines = [
        ("【使用说明】", True),
        ("", False),
        ("本模板共5个数据Sheet，按顺序填写：", False),
        ("  1_项目信息  — 项目标题、背景、颜色方案", False),
        ("  2_幕        — 每幕的标题、时长、台词、视觉目标", False),
        ("  3_全局布景  — 全程可见的地理背景（铁路/河流/边界等）", False),
        ("  4_演员表    — 所有对象定义（每个对象只填一次）", False),
        ("  5_出场表    — 每个对象在哪幕出现、在哪个位置", False),
        ("", False),
        ("【坐标格式】", True),
        ("  点状要素（城市/指挥所等）：  lon,lat          例: 123.43,41.80", False),
        ("  圆形区域：                   lon,lat,radius   例: 123.43,41.80,8000  （radius单位：米）", False),
        ("  线状/面状要素：              多点用 | 分隔    例: 120.6,40.4|120.8,40.5|121.0,40.4", False),
        ("  闭合多边形：                 首尾坐标相同     例: 122.0,41.2|122.8,41.5|122.0,41.2", False),
        ("", False),
        ("【幕序号格式（出场表）】", True),
        ("  单幕：   2", False),
        ("  多幕：   1,3,5", False),
        ("  范围：   2-4  （等价于 2,3,4）", False),
        ("  全程：   *    （alwaysVisible=true）", False),
        ("", False),
        ("【类型枚举（演员表）】", True),
        ("  军事单位：infantry-division / armored-division / artillery-division", False),
        ("           naval-fleet / air-squadron / command-post", False),
        ("  战术要素：defense-line / frontline / blockade-line / supply-line", False),
        ("           advance-arrow / retreat-arrow / encirclement", False),
        ("  地理标注：strategic-city / operational-node / reference-point", False),
        ("", False),
        ("【注意事项】", True),
        ("  - 蓝色斜体行为示例数据，填写时请替换", False),
        ("  - id 不能重复，建议用 obj-001 格式", False),
        ("  - 幕序号从1开始，与2_幕Sheet的序号对应", False),
        ("  - 全局布景（3_全局布景）需要在内置地理数据库中存在", False),
        ("  - 填完后用 py 脚本转换：python scripts/excel_to_json.py <文件路径>", False),
    ]

    for i, (text, bold) in enumerate(lines, start=1):
        c = ws.cell(row=i, column=1, value=text)
        c.font = Font(bold=bold, size=10 if not bold else 11,
                      color="1A252F" if bold else "2C3E50")
        c.alignment = Alignment(vertical="center")
        ws.row_dimensions[i].height = 18 if text else 8


def main():
    wb = openpyxl.Workbook()
    wb.remove(wb.active)  # 删除默认 Sheet

    build_readme(wb)
    build_sheet1(wb)
    build_sheet2(wb)
    build_sheet3(wb)
    build_sheet4(wb)
    build_sheet5(wb)

    out = "/media/edward/MAPLOC/code/vue3/event_timeline（复件）/scripts/import_template.xlsx"
    wb.save(out)
    print(f"已生成：{out}")


if __name__ == "__main__":
    main()
