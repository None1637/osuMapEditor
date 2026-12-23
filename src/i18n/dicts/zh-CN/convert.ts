// v346: convert 模块 zh-CN 词典分片 (对称滑条/批量复制/滑条转连打/拆分滑条/多边形生成 + split.ts 错误)
export const zhCN: Record<string, string> = {
  // 通用 (多弹窗复用)
  'convert.apply': '应用',
  'convert.cancel': '取消',
  'convert.create': '创建',
  'convert.custom': '自定义',
  'convert.mode': '模式',
  'convert.copies': '份数',
  'convert.join': '拼接',
  'convert.axis': '对称轴',
  'convert.anchor': '锚点',
  'convert.anchor_coords': '锚点坐标',
  'convert.draggable_on_canvas': '画布上可拖拽',
  'convert.rotate_per_copy': '旋转 °/份',
  'convert.clockwise_positive': '顺时针为正',
  'convert.vector_per_copy': '向量/份',
  'convert.increment_per_copy': '增量/份',
  'convert.scale_per_copy': '缩放/份',
  'convert.scale_formula': '第 i 份 = (1 + 此值)^i (逐份连乘)', // v694: -0.5 => 0.5x, 0.25x, ...
  'convert.scale_mode_geometric': '等比 (连乘)', // v695
  'convert.scale_mode_arithmetic': '等差 (线性)', // v695
  'convert.scale_formula_arithmetic': '第 i 份 = 1 + i×此值 (等差)', // v695
  'convert.scale_formula_anchor': '第 i 份 = 1 + i×此值 (绕锚点)',
  'convert.will_generate_count': '(将生成 {n} 条)',

  // 对称滑条 (SymSliderDialog)
  'convert.sym_title': '对称滑条',
  'convert.sym_mode_axis': '轴对称',
  'convert.sym_mode_point': '中心对称',
  'convert.sym_mode_rotate': '中心旋转',
  'convert.sym_mode_translate': '方向平移',
  'convert.sym_join_tail': '拼到尾部',
  'convert.sym_join_head': '拼到头部',
  'convert.sym_join_none': '独立副本',
  'convert.sym_axis_fixed_one': '轴/中心对称恒 1 份',
  'convert.sym_axis_v': '竖直线',
  'convert.sym_axis_h': '水平线',
  'convert.sym_axis_point_1': '轴点 1',
  'convert.sym_axis_point_2': '轴点 2',
  'convert.sym_axis_two_points': '两点决定的直线, 画布可拖拽',
  'convert.sym_axis_through_join': '轴过拼接点 (拼尾=滑条尾, 拼头=滑条头, 副本=滑条尾)',
  'convert.sym_increment_formula': '第 i 份 = i×向量 + i(i-1)/2×增量',
  'convert.sym_anchor_tail': '滑条尾',
  'convert.sym_anchor_head': '滑条头',
  'convert.sym_summary_copies': '将生成 {n} 个独立副本 (原滑条保留, 预览已隐藏)',
  'convert.sym_summary_join_tail': '将拼接为 1 条滑条 ({n} 个节点, 拼到尾部, endTime 延长, 替换原滑条)',
  'convert.sym_summary_join_head': '将拼接为 1 条滑条 ({n} 个节点, 拼到头部, time 提前, 替换原滑条)',
  'convert.sym_need_one_slider': '需要恰好选中 1 个滑条 (当前选中变化, 请重新选择)',
  'convert.sym_axis_degenerate': '自定义对称轴两点重合, 无法镜像',

  // 批量复制 (DuplicateDialog)
  'convert.dup_title': '批量复制 ({n} 个源物件)',
  'convert.dup_count': '复制次数',
  'convert.dup_interval': '间隔 (拍)',
  'convert.dup_beat_unit': '拍',
  'convert.dup_interval_hint': '每份相对上一份',
  'convert.dup_vector_hint': 'dx, dy px · 非 0 时画布可拖箭头',
  'convert.dup_copy_green': '复制绿线',
  'convert.dup_copy_green_lines': '同时复制物件范围内的绿线',
  'convert.dup_green_scale': '滑条缩放',
  'convert.dup_add_scale_lines': '同时缩放滑条 (加绿线保持时长)', // v691: 显式勾选框决定缩放是否作用于滑条
  'convert.dup_anchor': '旋转锚点',
  'convert.dup_mirror': '镜像重复', // v437
  'convert.dup_mirror_hint': '第 1/3/5… 份绕锚点镜像 (平移不受影响)', // v582: 原 v437 偶数份改为奇数份
  'convert.dup_mirror_v': '竖直轴 (左右翻转)', // v437
  'convert.dup_mirror_h': '水平轴 (上下翻转)', // v437
  'convert.dup_mirror_p1': '对称轴点 1', // v582
  'convert.dup_mirror_p2': '对称轴点 2', // v582
  'convert.dup_mirror_degenerate': '对称轴两点重合, 无法镜像', // v582
  'convert.polygon_star': '生成 n 角星', // v592
  'convert.polygon_star_hint': '全部顶点在外圈, 按隔点数连接形成星形', // v592
  'convert.polygon_star_step': '隔点数', // v608
  'convert.polygon_star_step_hint': '1 = 每隔一个顶点, 2 = 每隔两个顶点',
  'convert.origin_selection': '选区中心',
  'convert.origin_playfield': '游玩区中心',
  'convert.dup_summary': '将生成 {a} × {b} = {n} 个副本 (原物件保留, 预览已显示)',
  'convert.dup_spinner_no_anchor': '只选中转盘时无选区锚点 (转盘位置固定)',

  // 滑条转连打 (StreamDialog)
  'convert.stream_title': '滑条转连打 ({n} 条滑条)',
  'convert.stream_method': '方式',
  'convert.stream_mode_spacing': '按间距',
  'convert.stream_mode_count': '按数量',
  'convert.stream_count': '数量',
  'convert.stream_spacing': '间距 (拍)',
  'convert.stream_snap_hint': '时间对齐网格',
  'convert.stream_curve': '间距曲线',
  // v398: 曲线下拉改为自定义勾选 + 三项 (指数底数/倍率/重复次数+镜像); 旧 curve_* / end_percent / exponent 键移除
  'convert.stream_custom_spacing': '自定义连打间距',
  'convert.stream_fixed_hint': '不勾选 = 固定间距',
  'convert.stream_expo_base': '指数底数',
  'convert.stream_ramp_percent': '倍率 %',
  'convert.stream_repeats': '重复次数',
  'convert.stream_mirror': '镜像重复',
  'convert.stream_denser': '变密',
  'convert.stream_sparser': '变疏',
  'convert.stream_unchanged': '不变',
  'convert.stream_expo_linear': '同线性',
  'convert.stream_expo_slow_fast': '前慢后快',
  'convert.stream_expo_fast_slow': '前快后慢',
  'convert.stream_summary': '将生成 {n} 个单点 (预览已显示在游玩区)',

  // 拆分滑条 (SplitDialog + split.ts 错误)
  'convert.split_title': '拆分滑条 (等时间)',
  'convert.split_count': '拆分数',
  'convert.split_count_hint': '2~64 段, 路径等长',
  'convert.split_time_gap': '时间间隙 ms',
  'convert.split_time_gap_hint': '0 = 首尾相接',
  'convert.split_dist_gap': '距离间隙 px',
  'convert.split_dist_gap_hint': '0 = 路径无间隔',
  'convert.split_select_one': '请选中单个滑条',
  'convert.split_summary': '将生成 {n} 段滑条 (预览已显示在游玩区)',
  'convert.split_err_not_slider': '仅支持拆分滑条',
  'convert.split_err_count': '拆分数需在 2~64 之间',
  'convert.split_err_invalid': '滑条长度或速度无效',
  'convert.split_err_gap_too_large': '距离间隙过大: 每段长度 {len} <= 0',
  'convert.split_err_control_points': '控制点不足',
  'convert.split_err_geometry': '路径几何长度不足, 无法剖分',

  // 多边形生成 (PolygonDialog)
  'convert.polygon_title': '多边形生成',
  'convert.polygon_output': '输出', // v690
  'convert.polygon_output_slider': '多边形滑条', // v690
  'convert.polygon_output_circles': '单点', // v690
  'convert.polygon_vertices': '顶点数',
  'convert.polygon_repeats': '圈数',
  'convert.polygon_offset_angle': '起始角 °',
  'convert.polygon_distance_snap': '间距倍率',
  'convert.polygon_ds_hint': '(同锁定间距 1x)',
  'convert.polygon_new_combo': '新 Combo',
  'convert.polygon_first_only': '仅首个物件',
  'convert.polygon_summary': '起始 {time}ms · 圆心 (256,192) · 将生成 {n} 个单点',
  'convert.polygon_summary_slider': '起始 {time}ms · 圆心 (256,192) · 将生成 1 条多边形滑条 (经过 {n} 个顶点)', // v690
  // v395: polygon_out_of_bounds 移除 (顶点出游玩区照常生成)
  // v387: B4 全图转贝塞尔 toast
  'convert.b4_none': '谱面中没有 B4 (B 样条) 滑条',
  'convert.b4_converted': '已将 {count} 个 B4 滑条转为贝塞尔 (stable 兼容)',
  // v464: 反向 — 贝塞尔转 B4 toast
  'convert.bez_b4_none': '谱面中没有贝塞尔 (B) 滑条',
  'convert.bez_b4_converted': '已将 {count} 个贝塞尔滑条转为 B4 (B 样条)',
  // v486: 批量插入锚点 (弹簧滑条)
  'convert.stamp_title': '插入锚点 (弹簧)',
  'convert.stamp_priority': '优先级',
  'convert.stamp_capture': '捕获选中滑条',
  'convert.stamp_interval': '间隔',
  'convert.stamp_erase': '消除',
  'convert.stamp_add_rule': '+ 添加规则',
  'convert.stamp_keep_duration': '保留主滑条时长 (改 SV)',
  'convert.stamp_sv_preview': 'SV: {from} → {to}',
  'convert.stamp_need_main': '没有主滑条 (请关闭窗口, 选中 1 根主滑条后重开)',
  'convert.stamp_summary': '将插入 {n} 处模板 (预览已显示在游玩区)',
  // v519: 窗口内子滑条编辑器
  'convert.stamp_curve': '曲线',
  'convert.stamp_editor_hint': 'Alt 选择 / Ctrl 加点或转红 / 右键删除',
  'convert.stamp_collapse': '折叠',
  'convert.stamp_expand': '展开',
  // v488: 模板旋转角 (默认 90° = 垂直于主滑条)
  'convert.stamp_rotate': '旋转',
  'convert.stamp_rotate_hint': '(90 = 垂直于主滑条, 0 = 沿切线)',
  // v489: 时间偏移 (相位)
  'convert.stamp_offset': '偏移',
  // v493: 批量插入锚点 warning 文案 (anchorStamp.ts 由中文字面量改走 i18n, 修 v346 规约)
  'convert.astamp_warn_no_path': '主滑条无有效路径',
  'convert.astamp_warn_too_short': '主滑条行程过短',
  'convert.astamp_warn_no_template': '优先级{p}: 未设置模板 (跳过)',
  'convert.astamp_warn_step_small': '优先级{p}: 间隔过小 (跳过)',
  'convert.astamp_warn_tpl_invalid': '优先级{p}: 模板路径无效 (跳过)',
  'convert.astamp_warn_no_stamps': '无可插入的锚点 (检查模板与间隔)',
  'convert.astamp_warn_all_erased': '插入点全部被吞除区覆盖',
  'convert.astamp_warn_degenerate': '结果路径退化',
  'convert.astamp_warn_too_dense': '弹簧太密 (预计 {work} 个控制点 > 上限 {max}), 已停止预览; 请增大间隔或减少规则', // v688
  'convert.astamp_warn_template_complex': '优先级{p}: 模板过于复杂 ({n} 点 > {max}), 已跳过', // v688
  'convert.astamp_warn_sv_clamped': '所需 SV {sv} 超出 {min}~{max}, 已钳制 (时长会变化)',
  'convert.astamp_warn_sv_failed': 'SV 反解失败 (时长参数非法), 未生成绿线',
  // v690: 在选中控制点后插入图形 (ShapeGenDialog / shapeGen.ts)
  'convert.shape_title': '在选中点后插入图形',
  'convert.shape_kind': '图形',
  'convert.shape_arc': '正圆弧 (整圆环)',
  'convert.shape_polygon': '正多边形',
  'convert.shape_radius': '半径 (px)',
  'convert.shape_edge_distance': '两点距离', // v700: 选中锚点→下一个锚点 (自动尺寸)
  'convert.shape_edge_as_diameter': '= 整圆直径 (半径 {r} px)',
  'convert.shape_edge_as_side': '= 生成图形的一条边长',
  'convert.shape_radius_fallback': '最后一个锚点，无下一个锚点，使用手动半径',
  'convert.shape_dir': '转向',
  'convert.shape_dir_cw': '顺时针 (右转)',
  'convert.shape_dir_ccw': '逆时针 (左转)',
  'convert.shape_sides': '顶点数',
  'convert.shape_rotate': '旋转 °',
  'convert.shape_rotate_hint': '沿原行进方向续接',
  'convert.shape_arc_hint': '用选中锚点到下一个锚点的距离作为整圆直径（最后一个锚点无下一个锚点时改用手动半径）；插入一条回到该点的完整圆形环，对面的白点是大小控制点，应用后可直接拖动。前后原有锚点全部保留。',
  'convert.shape_polygon_hint': '用选中锚点到下一个锚点的距离作为一条边长（最后一个锚点无下一个锚点时改用手动半径），在选中点后插入一个回到该点的闭合正多边形（或 n 角星）环；原有前后的所有锚点全部保留。',
  'convert.shape_summary': '将在选中点后插入 {n} 个控制点；原有的前后缀全部保留。',
  'convert.shape_need_node': '请先在滑条上只选中一个控制点 (左键点击或 Alt+点击)，然后重新打开此窗口',
  'convert.shape_err_node': '请先在滑条上只选中一个有效的控制点',
  'convert.shape_err_bspline': '暂不支持 B 样条 (B4) 滑条，请先转为贝塞尔 (B)',
  'convert.shape_err_no_path': '滑条路径无效',
  'convert.shape_err_degenerate': '选中点附近没有可用的行进方向',
  'convert.shape_err_params': '图形参数无效',
  'convert.shape_err_shape': '无法生成此图形',
};
