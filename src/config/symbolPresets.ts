export interface SymbolPreset {
  symbol: string
  name: string
  color?: string
  outlineColor?: string
}

export interface SymbolPresetGroup {
  group: string
  items: SymbolPreset[]
}

export const symbolPresetGroups: SymbolPresetGroup[] = [
  {
    group: '军事',
    items: [
      { symbol: '★', name: '指挥所', color: '#ffd54a', outlineColor: '#111111' },
      { symbol: '☆', name: '空心星标', color: '#ffd54a', outlineColor: '#111111' },
      { symbol: '✪', name: '星形标记', color: '#ffd54a', outlineColor: '#111111' },
      { symbol: '⚑', name: '旗帜', color: '#e84040', outlineColor: '#111111' },
      { symbol: '⚐', name: '空心旗帜', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⚔', name: '交叉兵器', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '☠', name: '危险/毁伤', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '☢', name: '辐射/危险', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '✚', name: '十字', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '✛', name: '粗十字', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '✜', name: '军用十字', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⌖', name: '目标点', color: '#e84040', outlineColor: '#111111' },
      { symbol: '☉', name: '中心点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '☒', name: '方框叉', color: '#e84040', outlineColor: '#111111' },
    ],
  },
  {
    group: '指挥/状态',
    items: [
      { symbol: '⌂', name: '据点', color: '#ffd54a', outlineColor: '#111111' },
      { symbol: '☍', name: '联络点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '☑', name: '已完成', color: '#e84040', outlineColor: '#111111' },
      { symbol: '☐', name: '未完成', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '☒', name: '取消/阻断', color: '#e84040', outlineColor: '#111111' },
      { symbol: '⚠', name: '警告', color: '#ffcc33', outlineColor: '#111111' },
      { symbol: '⛔', name: '禁止/封锁', color: '#e84040', outlineColor: '#111111' },
      { symbol: '⏺', name: '记录点', color: '#ffffff', outlineColor: '#111111' },
    ],
  },
  {
    group: '交通/舰船',
    items: [
      { symbol: '⚓', name: '锚地', color: '#4488ff', outlineColor: '#111111' },
      { symbol: '⛵', name: '帆船', color: '#4488ff', outlineColor: '#111111' },
      { symbol: '⛴', name: '渡船', color: '#4488ff', outlineColor: '#111111' },
      { symbol: '🚢', name: '船舶', color: '#4488ff', outlineColor: '#111111' },
      { symbol: '🛳', name: '客轮', color: '#4488ff', outlineColor: '#111111' },
      { symbol: '✈', name: '飞机', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '🚁', name: '直升机', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⛽', name: '补给', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '🚚', name: '运输', color: '#ffffff', outlineColor: '#111111' },
    ],
  },
  {
    group: '国家旗帜',
    items: [
      { symbol: '🇨🇳', name: '中国', outlineColor: '#111111' },
      { symbol: '🇺🇸', name: '美国', outlineColor: '#111111' },
      { symbol: '🇷🇺', name: '俄罗斯', outlineColor: '#111111' },
      { symbol: '🇬🇧', name: '英国', outlineColor: '#111111' },
      { symbol: '🇫🇷', name: '法国', outlineColor: '#111111' },
      { symbol: '🇩🇪', name: '德国', outlineColor: '#111111' },
      { symbol: '🇯🇵', name: '日本', outlineColor: '#111111' },
      { symbol: '🇰🇷', name: '韩国', outlineColor: '#111111' },
      { symbol: '🇮🇳', name: '印度', outlineColor: '#111111' },
      { symbol: '🇵🇰', name: '巴基斯坦', outlineColor: '#111111' },
      { symbol: '🇮🇷', name: '伊朗', outlineColor: '#111111' },
      { symbol: '🇮🇱', name: '以色列', outlineColor: '#111111' },
      { symbol: '🇺🇦', name: '乌克兰', outlineColor: '#111111' },
      { symbol: '🇹🇷', name: '土耳其', outlineColor: '#111111' },
      { symbol: '🇰🇵', name: '朝鲜', outlineColor: '#111111' },
      { symbol: '🇹🇼', name: '中国台湾', outlineColor: '#111111' },
      { symbol: '🇻🇳', name: '越南', outlineColor: '#111111' },
      { symbol: '🇵🇭', name: '菲律宾', outlineColor: '#111111' },
      { symbol: '🇮🇩', name: '印度尼西亚', outlineColor: '#111111' },
      { symbol: '🇦🇺', name: '澳大利亚', outlineColor: '#111111' },
      { symbol: '🇨🇦', name: '加拿大', outlineColor: '#111111' },
      { symbol: '🇧🇷', name: '巴西', outlineColor: '#111111' },
      { symbol: '🇲🇽', name: '墨西哥', outlineColor: '#111111' },
      { symbol: '🇸🇦', name: '沙特阿拉伯', outlineColor: '#111111' },
      { symbol: '🇦🇪', name: '阿联酋', outlineColor: '#111111' },
    ],
  },
  {
    group: '设施/地标',
    items: [
      { symbol: '⌂', name: '建筑', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⌘', name: '枢纽', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '♨', name: '热源/火点', color: '#e84040', outlineColor: '#111111' },
      { symbol: '♖', name: '营地', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '♜', name: '据点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⌧', name: '设施点', color: '#ffffff', outlineColor: '#111111' },
    ],
  },
  {
    group: '几何',
    items: [
      { symbol: '●', name: '实心圆', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '○', name: '空心圆', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '◉', name: '双圆点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '◎', name: '同心圆', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '◆', name: '实心菱形', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '◇', name: '空心菱形', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '▲', name: '实心三角', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '△', name: '空心三角', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '■', name: '实心方块', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '□', name: '空心方块', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '▣', name: '方框点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '▤', name: '横格', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '▥', name: '竖格', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '▦', name: '网格', color: '#ffffff', outlineColor: '#111111' },
    ],
  },
  {
    group: '方向/标记',
    items: [
      { symbol: '➤', name: '箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '➜', name: '圆头箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '➔', name: '细箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '➚', name: '右上箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '➘', name: '右下箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⇧', name: '上箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '⇩', name: '下箭头', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '✕', name: '叉号', color: '#e84040', outlineColor: '#111111' },
      { symbol: '✖', name: '粗叉号', color: '#e84040', outlineColor: '#111111' },
      { symbol: '⊗', name: '圆叉', color: '#e84040', outlineColor: '#111111' },
      { symbol: '✦', name: '星芒', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '✧', name: '空心星芒', color: '#ffffff', outlineColor: '#111111' },
    ],
  },
  {
    group: '地图标记',
    items: [
      { symbol: '📍', name: '定位点', color: '#e84040', outlineColor: '#111111' },
      { symbol: '⌖', name: '瞄准/靶点', color: '#e84040', outlineColor: '#111111' },
      { symbol: '◎', name: '圈点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '◍', name: '半填充圈', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '◌', name: '空点', color: '#ffffff', outlineColor: '#111111' },
      { symbol: '▸', name: '小箭头', color: '#ffffff', outlineColor: '#111111' },
    ],
  },
]

export const symbolPresets = symbolPresetGroups.flatMap(group => group.items)
