import React from 'react'
import { createPortal } from 'react-dom'

// fork(issue-1): 本机宿主 0.2.2-rc.5 不提供 @deepseek-ai/dsh-client-ui-primitives,
// 原样依赖会让整个 client bundle 加载失败、设置页整块消失。这里按同仓库
// dsh-inventory 的做法自绘这 5 个基础组件,只依赖 react。
export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'default'

/** 宿主没有多行输入。令牌对齐单行 Input，不桥接成 Ant TextArea。 */
export function TextArea({ rows = 3, className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>): React.ReactElement {
  const classes = ['aag-textarea', className].filter(Boolean).join(' ')
  return React.createElement('textarea', { ...props, rows, className: classes })
}

export interface UnifiedInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  icon?: React.ReactNode
  prefix?: React.ReactNode
  allowClear?: boolean | { clearIcon?: React.ReactNode }
}

/** 单行直接用宿主 Input，多行挂本插件的 TextArea。不手写清除按钮，保持宿主原生行为与 DOM 结构稳定。 */
export function Input({ prefix, icon, className, allowClear: _allowClear, ...props }: UnifiedInputProps): React.ReactElement {
  const classes = ['aag-host-input', className].filter(Boolean).join(' ')
  const adornment = icon || prefix
  const input = React.createElement('input', { ...props, className: adornment ? undefined : classes })
  if (!adornment) return React.createElement('input', { ...props, className: classes })
  return React.createElement('span', { className: classes, style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
    React.createElement('span', { className: 'aag-input-icon', style: { display: 'inline-flex', flex: 'none' } }, adornment),
    React.cloneElement(input, { className: 'aag-input-native' }))
}
Input.TextArea = TextArea

/**
 * 调用方仍可传 onCancel。宿主只认 onClose、title 和 closeLabel，不认宽度、层级和遮罩开关。
 * closeLabel 只用于右上角的 ×：必须是「关闭弹窗」这类独立文案，复用例文会和页脚动作重名。
 */
export function Modal({
  open = true,
  title,
  description,
  children,
  footer,
  onCancel,
  onClose,
  className,
  contentClassName,
  closeLabel,
}: {
  open?: boolean
  title: string
  description?: string
  children?: React.ReactNode
  footer?: React.ReactNode
  onCancel?: () => void
  onClose?: () => void
  className?: string
  contentClassName?: string
  closeLabel?: string
}): React.ReactElement | null {
  const close = onClose || onCancel || (() => undefined)
  if (!open) return null
  const label = closeLabel ?? (documentUiLocale() === 'en' ? 'Close dialog' : '关闭弹窗')
  return React.createElement('div', {
    className: ['aag-theme', 'aag-host-modal', className].filter(Boolean).join(' '),
    role: 'dialog',
    'aria-modal': true,
    'aria-label': title,
    style: { position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.45)' },
    onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) close() },
  },
    React.createElement('div', {
      className: ['aag-host-modal-panel', contentClassName].filter(Boolean).join(' '),
      style: { background: 'var(--dsw-alias-bg-layer-1, #fff)', color: 'var(--dsw-alias-label-primary, #111)', borderRadius: 'var(--dsw-radius-lg, 12px)', maxWidth: 'min(760px, 92vw)', maxHeight: '88vh', overflow: 'auto', padding: 20, boxShadow: '0 12px 40px rgba(0,0,0,0.25)' },
    },
      React.createElement('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 } },
        React.createElement('div', { style: { flex: 1, minWidth: 0 } },
          React.createElement('div', { style: { fontSize: 15, fontWeight: 600 } }, title),
          description ? React.createElement('div', { style: { fontSize: 12, opacity: 0.7, marginTop: 4 } }, description) : null),
        React.createElement('button', { type: 'button', 'aria-label': label, title: label, onClick: close, style: { flex: 'none', border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 4 } }, '×')),
      children,
      footer ? React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 } }, footer) : null))
}

export interface UnifiedButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  variant?: ButtonVariant
  type?: 'primary' | 'ghost' | 'outline' | 'default' | 'text' | 'link' | 'button' | 'submit' | 'reset'
  danger?: boolean
  loading?: boolean
  block?: boolean
  size?: 'md' | 'sm' | 'middle' | 'small' | 'large'
  icon?: React.ReactNode
  href?: string
  target?: string
}

/** 把旧的 type/danger/loading 映射到宿主 Button，不再经过 Ant。 */
export function Button({ variant, type, danger, loading, block, size, className, children, href, target, rel, icon, ...props }: UnifiedButtonProps): React.ReactElement {
  let mappedVariant: ButtonVariant = variant ?? 'outline'
  if (type === 'primary') mappedVariant = 'primary'
  else if (type === 'text' || type === 'link') mappedVariant = 'ghost'
  const classes = [
    'aag-host-btn',
    'aag-theme',
    href ? 'aag-link-btn' : '',
    className,
    mappedVariant === 'primary' ? 'is-primary' : '',
    danger ? 'is-danger' : '',
    block ? 'is-block' : '',
    loading ? 'is-loading' : '',
  ].filter(Boolean).join(' ')
  const mappedSize = (size === 'small' || size === 'sm') ? 'sm' : 'md'
  const hasChildren = children !== undefined && children !== null && children !== false
  const content = [
    icon ? React.createElement('span', {
      key: 'icon',
      className: 'aag-btn-icon',
      style: { display: 'inline-flex', alignItems: 'center', marginRight: hasChildren && !href ? 6 : undefined },
    }, icon) : null,
    children,
  ]
  if (href) {
    return React.createElement('a', {
      ...(props as unknown as React.AnchorHTMLAttributes<HTMLAnchorElement>),
      href,
      target,
      rel: rel || (target === '_blank' ? 'noreferrer' : undefined),
      className: classes,
      style: Object.assign({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }, props.style),
    }, content)
  }
  return React.createElement('button', {
    ...props,
    type: (props as { type?: 'button' }).type ?? 'button',
    className: classes,
    'data-variant': mappedVariant,
    'data-size': mappedSize,
    disabled: props.disabled || loading,
  }, content)
}

/** fork: 自绘开关,替代宿主 primitives.Switch(checked/onChange/label/title/disabled)。 */
export function Switch({ checked, disabled, label, title, onChange }: {
  checked: boolean
  disabled?: boolean
  label?: string
  title?: string
  onChange?: () => void
}): React.ReactElement {
  return React.createElement('button', {
    type: 'button',
    role: 'switch',
    'aria-checked': checked,
    'aria-label': label,
    title,
    disabled,
    className: 'aag-switch-native',
    onClick: (event: React.MouseEvent) => { event.stopPropagation(); if (!disabled) onChange?.() },
  }, React.createElement('span', null))
}

export interface MenuItem { readonly id: string; readonly label: string }

/** fork: 自绘下拉菜单,替代宿主 primitives.Menu(open/onClose/onSelect/selectedId/anchor)。 */
export function Menu({ open, onClose, onSelect, selectedId, anchor, className, items }: {
  open: boolean
  onClose: () => void
  onSelect: (id: string) => void
  selectedId?: string
  anchor?: React.ReactNode
  className?: string
  align?: 'start' | 'end'
  portal?: boolean
  dense?: boolean
  items: readonly MenuItem[]
}): React.ReactElement {
  const [position, setPosition] = React.useState<{ top: number; left: number } | null>(null)
  const wrapRef = React.useRef<HTMLSpanElement | null>(null)
  React.useEffect(() => {
    if (!open) { setPosition(null); return }
    const place = (): void => {
      const rect = wrapRef.current?.getBoundingClientRect()
      if (rect !== undefined) setPosition({ top: rect.bottom + 4, left: rect.left })
    }
    place()
    const onDown = (event: MouseEvent): void => {
      const target = event.target
      if (target instanceof Node && wrapRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('.aag-menu-native') !== null) return
      onClose()
    }
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', place)
    }
  }, [open, onClose])
  return React.createElement('span', { ref: wrapRef, className: 'aag-menu-wrap', style: { display: 'inline-flex', position: 'relative' } },
    anchor,
    open && position !== null && typeof document !== 'undefined'
      ? createPortal(
        React.createElement('div', {
          className: ['aag-menu-native', className].filter(Boolean).join(' '),
          role: 'menu',
          style: { top: position.top, left: position.left, position: 'fixed' },
        }, items.map(item => React.createElement('button', {
          key: item.id,
          type: 'button',
          role: 'menuitem',
          'aria-selected': item.id === selectedId,
          onClick: () => onSelect(item.id),
        }, item.label))),
        document.body,
      )
      : null)
}

/** fork: 自绘分段控件,替代宿主 primitives.SegmentedControl。 */
export function SegmentedControl<T extends string>({ id, label, value, options, onChange, className }: {
  id?: string
  label?: string
  value: T
  options: ReadonlyArray<{ readonly value: T; readonly label: string }>
  onChange: (value: T) => void
  className?: string
}): React.ReactElement {
  return React.createElement('div', {
    id,
    role: 'group',
    'aria-label': label,
    className: ['aag-segmented', className].filter(Boolean).join(' '),
  }, options.map(option => React.createElement('button', {
    key: option.value,
    type: 'button',
    'aria-pressed': option.value === value,
    onClick: () => onChange(option.value),
  }, option.label)))
}

/** fork: 自绘标签页,替代宿主 primitives.SegmentedTabs。 */
export function SegmentedTabs<T extends string>({ className, label, value, onChange, items }: {
  className?: string
  label?: string
  value: T
  onChange: (value: T) => void
  items: ReadonlyArray<{ readonly value: T; readonly id?: string; readonly panelId?: string; readonly label: React.ReactNode }>
}): React.ReactElement {
  return React.createElement('div', {
    role: 'tablist',
    'aria-label': label,
    className: ['aag-segmented', className].filter(Boolean).join(' '),
  }, items.map(item => React.createElement('button', {
    key: item.value,
    id: item.id,
    type: 'button',
    role: 'tab',
    'aria-selected': item.value === value,
    'aria-controls': item.panelId,
    onClick: () => onChange(item.value),
  }, item.label)))
}

/** 独立挂载的界面按页面语言选择中英文。 */
export function documentUiLocale(): 'zh' | 'en' {
  const lang = typeof document === 'undefined' ? '' : document.documentElement.lang.toLowerCase()
  return lang.startsWith('en') ? 'en' : 'zh'
}

/** 宿主原语接不住的少量版式。确认框保持宿主 380px，长表单只加宽自己的类。 */
export const PLUGIN_UI_CSS = `
.aag-theme .is-danger{color:var(--dsw-alias-state-error-primary,#ef4444)!important;border:0.5px solid var(--dsw-alias-state-error-primary,#ef4444)!important;background:transparent!important}
.aag-theme .is-danger:hover:not(:disabled){background:var(--dsw-alias-state-error-tertiary,rgba(239,68,68,0.15))!important;color:var(--dsw-alias-state-error-primary,#ef4444)!important;border-color:var(--dsw-alias-state-error-primary,#ef4444)!important}
.aag-host-input{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;width:100%;min-width:0;height:32px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.aag-input-native{flex:1 1 auto;min-width:0;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;outline:none;padding:0}
.aag-host-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer;transition:background 120ms ease,border-color 120ms ease}
.aag-host-btn[data-size="sm"]{height:28px;padding:0 10px;font-size:12px}
.aag-host-btn[data-variant="primary"]{background:var(--dsw-alias-brand-primary,#2563eb);border-color:var(--dsw-alias-brand-primary,#2563eb);color:#fff}
.aag-host-btn[data-variant="ghost"]{background:transparent;border-color:transparent}
.aag-host-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,0.05))}
.aag-host-btn[data-variant="primary"]:hover:not(:disabled){filter:brightness(1.08)}
.aag-host-btn:disabled{opacity:0.5;cursor:not-allowed}
.aag-switch-native{position:relative;display:inline-flex;align-items:center;width:34px;height:20px;border-radius:999px;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,0.12));cursor:pointer;transition:background 120ms ease;flex:none;padding:0}
.aag-switch-native[aria-checked="true"]{background:var(--dsw-alias-brand-primary,#2563eb);border-color:var(--dsw-alias-brand-primary,#2563eb)}
.aag-switch-native > span{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform 120ms ease}
.aag-switch-native[aria-checked="true"] > span{transform:translateX(14px)}
.aag-menu-native{position:absolute;z-index:1100;min-width:160px;max-height:320px;overflow:auto;padding:4px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 8px 28px rgba(0,0,0,0.18)}
.aag-menu-native button{display:block;width:100%;text-align:left;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;padding:7px 10px;border-radius:6px;cursor:pointer}
.aag-menu-native button:hover{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,0.06))}
.aag-menu-native button[aria-selected="true"]{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,0.08));font-weight:600}
.aag-segmented{display:inline-flex;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.aag-segmented button{border:0;background:transparent;color:inherit;font:inherit;font-size:13px;padding:6px 12px;cursor:pointer}
.aag-segmented button[aria-pressed="true"]{background:var(--dsw-alias-brand-primary,#2563eb);color:#fff}
.aag-textarea{box-sizing:border-box;width:100%;min-width:0;padding:8px 12px;font:inherit;font-size:13px;line-height:20px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);resize:vertical;transition:border-color 120ms ease}
.aag-textarea:focus,.aag-textarea:focus-visible{outline:var(--dsw-focus-ring-width,1px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:0;border-color:var(--dsw-alias-brand-primary)}
.aag-host-modal.aag-editor-modal,.aag-host-modal.agt-editor-modal,.aag-host-modal.agt-picker,.aag-host-modal.agt-detail{width:min(760px,100%)!important;max-height:100%!important}
.aag-menu-select-trigger{display:inline-flex!important;align-items:center;justify-content:space-between;gap:6px;width:auto!important;max-width:100%;min-width:0!important;height:32px!important;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-sizing:border-box;font:inherit;font-size:13px;cursor:pointer}
.aag-select-label{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:normal;text-align:left}
.aag-theme button.is-block{display:flex!important;width:100%!important}
.aag-theme button.is-loading{position:relative;pointer-events:none;color:transparent!important}
.aag-theme button.is-loading::after{content:"";position:absolute;width:14px;height:14px;top:50%;left:50%;margin:-7px 0 0 -7px;border:1.5px solid currentColor;border-top-color:transparent;border-radius:50%;animation:aag-spin .6s linear infinite;color:var(--dsw-alias-label-primary)}
@keyframes aag-spin{to{transform:rotate(360deg)}}
.aag-theme button.is-danger.is-loading::after{color:var(--dsw-alias-state-error-primary,#ef4444)}
`
