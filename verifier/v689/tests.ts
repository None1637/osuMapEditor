// v689 纯函数断言: 布局编辑器自身作用域过滤
import { isUiLayoutEditorOwnControl, buildUiControlTree } from '../../src/osu/uiControlTree';
import type { UiControlDefinition } from '../../src/osu/uiLayout';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }

assert(isUiLayoutEditorOwnControl('dialog.ui-layout-editor'), '作用域根自身算编辑器控件');
assert(isUiLayoutEditorOwnControl('dialog.ui-layout-editor.item.chrome.volume.select'), 'item.* 派生 ID 被排除');
assert(isUiLayoutEditorOwnControl('dialog.ui-layout-editor.group.chrome.toggle'), 'group.* 派生 ID 被排除 (旧版漏掉的就是它)');
assert(isUiLayoutEditorOwnControl('dialog.ui-layout-editor.search'), '浮窗搜索框等自身控件被排除');
assert(!isUiLayoutEditorOwnControl('chrome.volume'), '普通界面控件保留');
assert(!isUiLayoutEditorOwnControl('dialog.anchorStamp'), '其他弹窗控件保留在列表中');
assert(!isUiLayoutEditorOwnControl('dialog.ui-layout-editor-other'), '前缀相似但不同作用域不误伤');

const list: UiControlDefinition[] = [
  { id: 'chrome.volume', kind: 'button' },
  { id: 'dialog.ui-layout-editor.group.chrome.toggle', kind: 'button' },
  { id: 'dialog.ui-layout-editor.item.chrome.volume.select', kind: 'button' },
];
const filtered = list.filter(c => !isUiLayoutEditorOwnControl(c.id));
const tree = buildUiControlTree(filtered);
assert(tree.length === 1 && tree[0].id === 'chrome', '过滤后树只含普通界面控件');

if (failures) { console.error(`v689 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v689 tests.ts: 全部断言通过');
