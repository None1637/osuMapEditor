// timeline 模块 zh-CN 词典分片 (上下时间轴: 播放控制/缩放/波形/插入红绿线/选区信息)
export const zhCN: Record<string, string> = {
  'timeline.wave_mode_title': '切换波形图/频谱图 (显示在时间轴上)',
  'timeline.wave_mode_wave': '波形图',
  'timeline.wave_mode_spectro': '频谱图',
  'timeline.wave_layer_title': '切换波形/频谱显示层级: 时间轴背景 / 时间轴上层',
  'timeline.wave_layer_top': '上层',
  'timeline.wave_layer_background': '背景',
  'timeline.wave_close_title': '关闭波形图/频谱图 (左侧栏「波形」可重新开启)',
  'timeline.add_red_title': '在当前时间插入红线 (克隆生效点默认值)',
  'timeline.add_red': '+红',
  'timeline.add_green_title': '在当前时间插入绿线 (克隆生效点默认值)',
  'timeline.add_green': '+绿',
  'timeline.zoom_in_title': '放大 (滚轮键位见快捷键设置)',
  'timeline.zoom_out_title': '缩小 (滚轮键位见快捷键设置)',
  'timeline.jump_title': '点击输入时间跳转 (mm:ss:ms 或纯毫秒); 也可粘贴复制的物件文本跳转到其起始时间并选中',
  'timeline.speed_title': '播放速度 (变速不变调时间拉伸, 对齐 lazer 编辑器慢放)',
  'timeline.speed_label': '播放速度', // v390-3: 原「倍速」, 对齐 lazer 截图文案
  'timeline.play_title': '空格',
  // v390: 'timeline.back_to_start_title' 删除 — 「回到开头」按钮移除 (底栏 lazer 布局)
  'timeline.slider_nodes': '滑条点 ×{n}',
  'timeline.node_first': '前 #{i} ←',
  'timeline.node_last': '后 #{i} →',
  'timeline.hover_node': '滑条点 #{i}/{n}',
  'timeline.no_selection': '未选中物件',
  'timeline.prev_slider_point': '上一个滑条点', // v728
  'timeline.next_slider_point': '下一个滑条点', // v728
  'timeline.edit_xy_tip': '点击编辑坐标 (x,y)', // v728
  'timeline.edit_node_index_tip': '点击输入滑条点编号', // v728
};
