// v539: 永久控件 ID → 可折叠树; 搜索保留命中项的祖先链
import type { UiControlDefinition } from './uiLayout';

/**
 * v689: 布局编辑器自身的作用域 (DraggableDialog 的 UiScope = `dialog.ui-layout-editor`)。
 * 它内部的列表/树/按钮在渲染时会通过 UiAutoControl 动态注册到 UI_CONTROLS — 必须把整个作用域
 * 从自己的控件树里排除, 否则每次注册触发重渲 → 树里又出现新注册的派生控件 → 递归膨胀 (打开即卡死)。
 */
export const UI_LAYOUT_EDITOR_SCOPE = 'dialog.ui-layout-editor';
export function isUiLayoutEditorOwnControl(id: string): boolean {
  return id === UI_LAYOUT_EDITOR_SCOPE || id.startsWith(UI_LAYOUT_EDITOR_SCOPE + '.');
}

export interface UiControlTreeNode {
  /** 当前分组/控件的完整 ID 路径 */
  id: string;
  /** 树中显示的最后一段 */
  label: string;
  control?: UiControlDefinition;
  children: UiControlTreeNode[];
}

export function buildUiControlTree(controls: readonly UiControlDefinition[], search = ''): UiControlTreeNode[] {
  const query = search.trim().toLowerCase();
  const roots: UiControlTreeNode[] = [];
  const byId = new Map<string, UiControlTreeNode>();
  const visible = controls.filter(c => !query || c.id.toLowerCase().includes(query));
  for (const control of [...visible].sort((a, b) => a.id.localeCompare(b.id))) {
    const parts = control.id.split('.');
    let siblings = roots;
    let path = '';
    for (let i = 0; i < parts.length; i++) {
      path = path ? `${path}.${parts[i]}` : parts[i];
      let node = byId.get(path);
      if (!node) {
        node = { id: path, label: parts[i], children: [] };
        byId.set(path, node);
        siblings.push(node);
      }
      if (i === parts.length - 1) node.control = control;
      siblings = node.children;
    }
  }
  return roots;
}
