import type { CompareOptionsConfig } from '../types/diff';

export interface SamplePreset {
  id: string;
  title: string;
  badge: string;
  description: string;
  oldFileName: string;
  newFileName: string;
  oldUrl: string;
  newUrl: string;
  recommendedPatch?: Partial<CompareOptionsConfig>;
  highlights: string[];
}

const baseUrl = import.meta.env.BASE_URL;

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'game-config-xlsx',
    title: '多 Sheet 游戏导表 (.xlsx)',
    badge: 'Excel · Luban',
    description:
      '涵盖 ##var/##type/##desc 多行冻结表头、列重命名识别 (atk → attack_power)、行跨区移动、Sheet 重命名配对与增删工作表。',
    oldFileName: 'game_config_old.xlsx',
    newFileName: 'game_config_new.xlsx',
    oldUrl: `${baseUrl}samples/game_config_old.xlsx`,
    newUrl: `${baseUrl}samples/game_config_new.xlsx`,
    highlights: [
      '自动冻结 ## 多行元数据表头',
      '识别列重命名 atk → attack_power',
      'Sheet 重命名 掉落权重_旧 → 掉落配置表',
      '可试着在参数里忽略 updated_at 列',
    ],
  },
  {
    id: 'finance-reconcile-xlsx',
    title: '财务渠道对账单 (.xlsx)',
    badge: 'Excel · 精度容差',
    description:
      '多工作表结算台账，展示复合主键定位、浮点尾差容差 (ε = 1e-5) 降噪，以及尾随空白字符可视化 (␣)。',
    oldFileName: 'finance_reconcile_old.xlsx',
    newFileName: 'finance_reconcile_new.xlsx',
    oldUrl: `${baseUrl}samples/finance_reconcile_old.xlsx`,
    newUrl: `${baseUrl}samples/finance_reconcile_new.xlsx`,
    highlights: [
      '开启 ε = 1e-5 即可消除浮点舍入微差',
      '尾随空格自动以 ␣ 符号高亮展示',
      '支持复合主键 order_no + channel',
    ],
  },
  {
    id: 'row-moves-dup-csv',
    title: '跨区行移动与重复列名 (.csv)',
    badge: 'CSV · 移动策略',
    description:
      '包含两个同名「备注」列及跨删除行的任务排期移动，可一键切换 FollowTarget 与 SplitDeleteInsert 对比效果。',
    oldFileName: 'row_moves_dup_old.csv',
    newFileName: 'row_moves_dup_new.csv',
    oldUrl: `${baseUrl}samples/row_moves_dup_old.csv`,
    newUrl: `${baseUrl}samples/row_moves_dup_new.csv`,
    highlights: [
      '同名重复列「备注」按锚点间隙顺序配对',
      'T-106 跨位置上移且同时修改状态与工时 (:->)',
      '切换移动策略观察并排跟随 vs 删增拆分',
    ],
  },
];
