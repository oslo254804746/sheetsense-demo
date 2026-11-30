//! Generates deterministic multi-sheet `.xlsx` and `.csv` showcase files in `public/samples/`.
//!
//! Run from workspace root:
//! `cargo run -p sheetsense-wasm --example gen_samples`

use std::fs;
use std::path::Path;

use rust_xlsxwriter::{Workbook, XlsxError};

fn write_rows(sheet: &mut rust_xlsxwriter::Worksheet, rows: &[&[&str]]) -> Result<(), XlsxError> {
    for (r_idx, row) in rows.iter().enumerate() {
        let r = r_idx as u32;
        for (c_idx, val) in row.iter().enumerate() {
            let c = c_idx as u16;
            if val.is_empty() {
                continue;
            }
            if let Ok(int_v) = val.parse::<i64>() {
                // Keep leading-zero strings as text if any; otherwise write numeric
                if val.len() > 1 && val.starts_with('0') {
                    sheet.write_string(r, c, *val)?;
                } else {
                    sheet.write_number(r, c, int_v as f64)?;
                }
            } else if let Ok(flt_v) = val.parse::<f64>() {
                sheet.write_number(r, c, flt_v)?;
            } else {
                sheet.write_string(r, c, *val)?;
            }
        }
    }
    Ok(())
}

fn generate_game_config_workbooks(out_dir: &Path) -> Result<(), Box<dyn std::error::Error>> {
    // Old Workbook
    {
        let mut wb = Workbook::new();

        let equip = wb.add_worksheet().set_name("装备配置表")?;
        let old_equip_rows: &[&[&str]] = &[
            &[
                "##var",
                "item_id",
                "name",
                "rarity",
                "atk",
                "weight",
                "price",
                "updated_at",
                "desc",
            ],
            &[
                "##type", "int", "string", "string", "int", "float", "int", "string", "string",
            ],
            &[
                "##desc",
                "道具唯一ID",
                "装备名称",
                "品质阶级",
                "基础攻击力",
                "负重(kg)",
                "金币售价",
                "最后导出时间",
                "装备背景描述",
            ],
            &[
                "",
                "1001",
                "破晓长剑",
                "SR",
                "120",
                "3.5",
                "680",
                "2026-11-01 10:00",
                "制式精铁长剑，适合新兵训练",
            ],
            &[
                "",
                "1002",
                "橡木圆盾",
                "R",
                "15",
                "4.2",
                "220",
                "2026-11-01 10:00",
                "厚实的橡木盾牌，可抵挡轻箭",
            ],
            &[
                "",
                "1003",
                "破损木棒",
                "N",
                "8",
                "1.5",
                "25",
                "2026-10-15 09:30",
                "随处可见的枯木短棒",
            ],
            &[
                "",
                "1004",
                "猎鹰短弓",
                "R",
                "68",
                "2.0",
                "360",
                "2026-11-01 10:00",
                "轻便灵巧的巡林客短弓",
            ],
            &[
                "",
                "1005",
                "龙鳞重盾",
                "SSR",
                "45",
                "9.8",
                "800",
                "2026-11-01 10:00",
                "镶嵌古龙逆鳞的重装塔盾",
            ],
            &[
                "",
                "1006",
                "秘银护手",
                "SR",
                "32",
                "1.8",
                "540",
                "2026-11-01 10:00",
                "矮人锻造的轻盈秘银护腕",
            ],
            &[
                "",
                "1007",
                "疾风长靴",
                "SR",
                "18",
                "1.2",
                "510",
                "2026-11-01 10:00",
                "附魔风元素符文的斥候长靴",
            ],
            &[
                "",
                "1008",
                "星辉法杖",
                "SSR",
                "195",
                "2.4",
                "1650",
                "2026-11-01 10:00",
                "凝聚星界魔力的占星师法杖",
            ],
            &[
                "",
                "1009",
                "铁脊长枪",
                "R",
                "82",
                "5.0",
                "410",
                "2026-11-01 10:00",
                "重装步兵标准制式长枪",
            ],
            &[
                "",
                "1010",
                "暗影匕首",
                "SR",
                "110",
                "0.9",
                "720",
                "2026-11-01 10:00",
                "淬有夜露的潜行短刃",
            ],
            &[
                "",
                "1011",
                "圣光法典",
                "SSR",
                "160",
                "1.6",
                "1480",
                "2026-11-01 10:00",
                "记载古老祝祷词的黄金圣典",
            ],
            &[
                "",
                "1012",
                "荆棘皮甲",
                "R",
                "24",
                "3.8",
                "330",
                "2026-11-01 10:00",
                "硬化魔兽皮革缝制的轻甲",
            ],
            &[
                "",
                "1013",
                "霜语魔戒",
                "SR",
                "55",
                "0.2",
                "890",
                "2026-11-01 10:00",
                "散发微弱寒气的蓝宝石戒指",
            ],
            &[
                "",
                "1014",
                "雷鸣战锤",
                "SSR",
                "230",
                "11.5",
                "1880",
                "2026-11-01 10:00",
                "挥舞时伴随雷鸣轰响的巨锤",
            ],
        ];
        write_rows(equip, old_equip_rows)?;

        let drop = wb.add_worksheet().set_name("掉落权重_旧")?;
        let old_drop_rows: &[&[&str]] = &[
            &[
                "##var",
                "drop_id",
                "boss_name",
                "item_id",
                "rate",
                "min_cnt",
                "max_cnt",
            ],
            &["##type", "string", "string", "int", "float", "int", "int"],
            &["", "D_101", "灰烬巨龙", "1005", "0.05", "1", "1"],
            &["", "D_102", "灰烬巨龙", "1001", "0.25", "1", "2"],
            &["", "D_103", "星界守卫", "1008", "0.08", "1", "1"],
            &["", "D_104", "迷雾树精", "1002", "0.45", "1", "3"],
            &["", "D_105", "风暴领主", "1014", "0.04", "1", "1"],
        ];
        write_rows(drop, old_drop_rows)?;

        let consts = wb.add_worksheet().set_name("全局常量表")?;
        let const_rows: &[&[&str]] = &[
            &["key", "value", "comment"],
            &["MAX_BAG_SLOTS", "200", "角色背包最大格子数"],
            &["EQUIP_ENHANCE_CAP", "15", "装备强化等级上限"],
            &["DAILY_RESET_HOUR", "4", "每日刷新时间（凌晨4点）"],
        ];
        write_rows(consts, const_rows)?;

        let legacy = wb.add_worksheet().set_name("废弃测试表")?;
        let legacy_rows: &[&[&str]] = &[
            &["temp_id", "debug_flag", "note"],
            &["T_01", "true", "灰度压测临时开关"],
            &["T_02", "false", "旧版掉落补偿测试"],
        ];
        write_rows(legacy, legacy_rows)?;

        wb.save(out_dir.join("game_config_old.xlsx"))?;
    }

    // New Workbook
    {
        let mut wb = Workbook::new();

        let equip = wb.add_worksheet().set_name("装备配置表")?;
        let new_equip_rows: &[&[&str]] = &[
            &[
                "##var",
                "item_id",
                "name",
                "rarity",
                "attack_power",
                "element",
                "price",
                "updated_at",
                "desc",
            ],
            &[
                "##type", "int", "string", "string", "int", "string", "int", "string", "string",
            ],
            &[
                "##desc",
                "道具唯一ID",
                "装备名称",
                "品质阶级",
                "攻击力面板",
                "元素属性",
                "金币售价",
                "最后导出时间",
                "装备背景描述",
            ],
            &[
                "",
                "1001",
                "破晓长剑",
                "SR",
                "145",
                "光",
                "680",
                "2026-11-28 16:40",
                "精锻破晓长剑，附带破甲锋芒",
            ],
            &[
                "",
                "1008",
                "星辉法杖",
                "SSR",
                "195",
                "星界",
                "1650",
                "2026-11-01 10:00",
                "凝聚星界魔力的占星师法杖",
            ],
            &[
                "",
                "1002",
                "橡木圆盾",
                "R",
                "15",
                "无",
                "220",
                "2026-11-01 10:00",
                "厚实的橡木盾牌，可抵挡轻箭",
            ],
            &[
                "",
                "1004",
                "猎鹰短弓",
                "R",
                "68",
                "风",
                "360",
                "2026-11-28 16:40",
                "轻便灵巧的巡林客短弓",
            ],
            &[
                "",
                "1006",
                "秘银护手",
                "SR",
                "32",
                "无",
                "540",
                "2026-11-01 10:00",
                "矮人锻造的轻盈秘银护腕",
            ],
            &[
                "",
                "1007",
                "疾风长靴",
                "SR",
                "18",
                "风",
                "510",
                "2026-11-01 10:00",
                "附魔风元素符文的斥候长靴",
            ],
            &[
                "",
                "1009",
                "铁脊长枪",
                "R",
                "82",
                "无",
                "410",
                "2026-11-01 10:00",
                "重装步兵标准制式长枪",
            ],
            &[
                "",
                "1010",
                "暗影匕首",
                "SR",
                "118",
                "暗",
                "750",
                "2026-11-28 16:40",
                "淬有夜露的潜行短刃",
            ],
            &[
                "",
                "1005",
                "龙鳞重盾",
                "SSR",
                "55",
                "火",
                "950",
                "2026-11-28 16:40",
                "镶嵌古龙逆鳞的重装塔盾",
            ],
            &[
                "",
                "1011",
                "圣光法典",
                "SSR",
                "160",
                "光",
                "1480",
                "2026-11-01 10:00",
                "记载古老祝祷词的黄金圣典",
            ],
            &[
                "",
                "1012",
                "荆棘皮甲",
                "R",
                "24",
                "木",
                "330",
                "2026-11-01 10:00",
                "硬化魔兽皮革缝制的轻甲",
            ],
            &[
                "",
                "1013",
                "霜语魔戒",
                "SR",
                "55",
                "冰",
                "890",
                "2026-11-01 10:00",
                "散发微弱寒气的蓝宝石戒指",
            ],
            &[
                "",
                "1014",
                "雷鸣战锤",
                "SSR",
                "245",
                "雷",
                "1880",
                "2026-11-28 16:40",
                "挥舞时伴随雷鸣轰响的巨锤",
            ],
            &[
                "",
                "1019",
                "虚空战弓",
                "SSR",
                "210",
                "暗",
                "1760",
                "2026-11-28 16:40",
                "弦音穿梭裂隙的远古长弓",
            ],
        ];
        write_rows(equip, new_equip_rows)?;

        // Tab reordered: 全局常量表 moved before 掉落配置表
        let consts = wb.add_worksheet().set_name("全局常量表")?;
        let const_rows: &[&[&str]] = &[
            &["key", "value", "comment"],
            &["MAX_BAG_SLOTS", "200", "角色背包最大格子数"],
            &["EQUIP_ENHANCE_CAP", "15", "装备强化等级上限"],
            &["DAILY_RESET_HOUR", "4", "每日刷新时间（凌晨4点）"],
        ];
        write_rows(consts, const_rows)?;

        // Renamed from `掉落权重_旧` -> `掉落配置表`
        let drop = wb.add_worksheet().set_name("掉落配置表")?;
        let new_drop_rows: &[&[&str]] = &[
            &[
                "##var",
                "drop_id",
                "boss_name",
                "item_id",
                "rate",
                "min_cnt",
                "max_cnt",
            ],
            &["##type", "string", "string", "int", "float", "int", "int"],
            &["", "D_101", "灰烬巨龙", "1005", "0.08", "1", "1"],
            &["", "D_102", "灰烬巨龙", "1001", "0.25", "1", "2"],
            &["", "D_103", "星界守卫", "1008", "0.08", "1", "1"],
            &["", "D_104", "迷雾树精", "1002", "0.45", "2", "4"],
            &["", "D_105", "风暴领主", "1014", "0.04", "1", "1"],
            &["", "D_106", "虚空行者", "1019", "0.06", "1", "1"],
        ];
        write_rows(drop, new_drop_rows)?;

        let season = wb.add_worksheet().set_name("赛季通行证奖励")?;
        let season_rows: &[&[&str]] = &[
            &["tier", "free_reward", "premium_reward", "exp_required"],
            &["1", "金币×5000", "破晓长剑×1", "1000"],
            &["5", "强化石×10", "霜语魔戒×1", "5000"],
            &["10", "抽卡券×2", "虚空战弓×1", "12000"],
        ];
        write_rows(season, season_rows)?;

        wb.save(out_dir.join("game_config_new.xlsx"))?;
    }

    Ok(())
}

fn generate_finance_workbooks(out_dir: &Path) -> Result<(), Box<dyn std::error::Error>> {
    {
        let mut wb = Workbook::new();
        let s1 = wb.add_worksheet().set_name("渠道结算明细")?;
        let rows: &[&[&str]] = &[
            &[
                "order_no",
                "channel",
                "merchant",
                "gross_amount",
                "fee_rate",
                "net_settlement",
                "status",
                "remark",
            ],
            &[
                "ORD-202611-001",
                "支付宝",
                "华东旗舰店",
                "12580.5",
                "0.006",
                "12505.017",
                "已清算",
                "T+1自动对账",
            ],
            &[
                "ORD-202611-002",
                "微信支付",
                "华东旗舰店",
                "8420",
                "0.006",
                "8369.48",
                "已清算",
                "正常",
            ],
            &[
                "ORD-202611-003",
                "银联云闪付",
                "华北分仓",
                "3200",
                "0.005",
                "3184",
                "待复核",
                "跨行批次清算",
            ],
            &[
                "ORD-202611-004",
                "Stripe",
                "海外直营站",
                "6400",
                "0.029",
                "6214.4",
                "已清算",
                "USD实时结汇",
            ],
            &[
                "ORD-202611-005",
                "支付宝",
                "华南体验店",
                "990",
                "0.006",
                "984.06",
                "已取消",
                "超时关闭",
            ],
            &[
                "ORD-202611-006",
                "微信支付",
                "华南体验店",
                "4560.25",
                "0.006",
                "4532.8885",
                "已清算",
                "正常",
            ],
        ];
        write_rows(s1, rows)?;

        let s2 = wb.add_worksheet().set_name("汇率基准表")?;
        write_rows(
            s2,
            &[
                &["pair", "mid_rate", "effective_date"],
                &["USD/CNY", "7.185", "2026-11-01"],
                &["EUR/CNY", "7.792", "2026-11-01"],
                &["JPY/CNY", "0.0472", "2026-11-01"],
            ],
        )?;
        wb.save(out_dir.join("finance_reconcile_old.xlsx"))?;
    }

    {
        let mut wb = Workbook::new();
        let s1 = wb.add_worksheet().set_name("渠道结算明细")?;
        let rows: &[&[&str]] = &[
            &[
                "order_no",
                "channel",
                "merchant",
                "gross_amount",
                "fee_rate",
                "net_settlement",
                "tax_code",
                "status",
                "remark",
            ],
            // Micro floating-point difference (`12505.0170004`) + trailing whitespace (`"支付宝 "`)
            &[
                "ORD-202611-001",
                "支付宝 ",
                "华东旗舰店",
                "12580.5",
                "0.006",
                "12505.0170004",
                "VAT-6",
                "已清算",
                "T+1自动对账",
            ],
            &[
                "ORD-202611-002",
                "微信支付",
                "华东旗舰店",
                "8420",
                "0.006",
                "8369.48",
                "VAT-6",
                "已清算",
                "正常",
            ],
            // Genuine amount discrepancy
            &[
                "ORD-202611-003",
                "银联云闪付",
                "华北分仓",
                "3450",
                "0.005",
                "3432.75",
                "VAT-6",
                "已清算",
                "补录差额调整",
            ],
            &[
                "ORD-202611-004",
                "Stripe",
                "海外直营站",
                "6400",
                "0.029",
                "6214.4",
                "ZERO-EX",
                "已清算",
                "USD实时结汇",
            ],
            &[
                "ORD-202611-006",
                "微信支付",
                "华南体验店",
                "4560.25",
                "0.006",
                "4532.8885002",
                "VAT-6",
                "已清算",
                "正常",
            ],
            &[
                "ORD-202611-007",
                "Apple Pay",
                "海外直营站",
                "2180",
                "0.015",
                "2147.3",
                "ZERO-EX",
                "新增入账",
                "黑五促销首单",
            ],
        ];
        write_rows(s1, rows)?;

        let s2 = wb.add_worksheet().set_name("汇率基准表")?;
        write_rows(
            s2,
            &[
                &["pair", "mid_rate", "effective_date"],
                &["USD/CNY", "7.212", "2026-11-28"],
                &["EUR/CNY", "7.792", "2026-11-28"],
                &["JPY/CNY", "0.0472", "2026-11-28"],
            ],
        )?;
        wb.save(out_dir.join("finance_reconcile_new.xlsx"))?;
    }

    Ok(())
}

fn generate_csv_samples(out_dir: &Path) -> Result<(), Box<dyn std::error::Error>> {
    let old_csv = "\
task_id,模块,负责人,状态,工时(h),备注,备注
T-101,对齐内核,林深,已完成,16,四阶段锚点锁定,已通过Golden基准
T-102,Excel流式IO,苏澄,已完成,12,预检ZIP/OLE2炸弹,零OOM保护
T-103,旧版CLI原型,周牧,已废弃,6,早期实验脚本,准备移除
T-104,HTML渲染器,陈曦,进行中,8,吸顶表头样式,待补充空白符可视化
T-105,Daff兼容回放,林深,已完成,10,对齐daff 1.4.2,100%无损patch
T-106,WASM在线工作台,苏澄,待排期,14,浏览器纯本地比对,支持双栏并排视图
";

    let new_csv = "\
task_id,模块,负责人,状态,工时(h),备注,备注
T-106,WASM在线工作台,苏澄,进行中,16,浏览器纯本地比对,已接入Vite+TS+WASM
T-101,对齐内核,林深,已完成,16,四阶段锚点锁定,已通过Golden基准
T-102,Excel流式IO,苏澄,已完成,12,预检ZIP/OLE2炸弹,零OOM保护
T-104,HTML渲染器,陈曦,已完成,10,吸顶表头与行内高亮,已支持零宽字符可视化
T-105,Daff兼容回放,林深,已完成,10,对齐daff 1.4.2,100%无损patch
T-107,GitHub Pages部署,陈曦,新增,4,自动化构建流水线,合入main即发布
";

    fs::write(out_dir.join("row_moves_dup_old.csv"), old_csv)?;
    fs::write(out_dir.join("row_moves_dup_new.csv"), new_csv)?;
    Ok(())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let out_dir = Path::new("public/samples");
    fs::create_dir_all(out_dir)?;
    generate_game_config_workbooks(out_dir)?;
    generate_finance_workbooks(out_dir)?;
    generate_csv_samples(out_dir)?;
    println!(
        "Generated sample workbooks and CSVs in {}",
        out_dir.display()
    );
    Ok(())
}
