import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { skipUnlessModules } from './support/prerequisites.mjs';

const uiSkip = skipUnlessModules(['react', 'react-test-renderer']);
const testOrSkip = (title, fn) => (uiSkip === undefined ? test(title, fn) : test(title, { skip: uiSkip }, () => {}));

const React = uiSkip === undefined ? (await import('react')).default : undefined;
const { default: Renderer, act } = uiSkip === undefined ? await import('react-test-renderer') : {};

const settings = {
  enabled: true,
  threshold: 9,
  mode: 'shadow',
  notifyChannels: ['desktop'],
  copyLocale: 'zh',
};
const schema = [
  { key: 'enabled', type: 'boolean', group: 'General' },
  { key: 'threshold', type: 'number', group: 'General' },
  { key: 'mode', type: 'select', group: 'General', options: ['shadow', 'enforce'] },
  { key: 'notifyChannels', type: 'multi-select', group: 'Other', options: ['desktop', 'log'] },
  { key: 'copyLocale', type: 'text', group: 'Other' },
];

function setup() {
  let Panel;
  const pending = [];
  vm.runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), {
    navigator: { language: 'zh-CN' },
    window: { __ModuleLoader__: { load: definition => {
      if (definition.id !== 'dsh-stall-governor') return;
      Panel = definition.factory(() => React).apply;
    } } },
    fetch: (_url, options) => new Promise((resolve, reject) => {
      pending.push({ options, resolve, reject });
    }),
  });
  let registered;
  Panel({ slots: { inject: (_name, callback) => callback(), register: (_slot, component) => { registered = component; } }, effect: fn => fn(), locale: { bind: () => key => ({ section: '失速治理', otherGroup: '其他', loading: '正在读取设置…', saveApply: '保存并即时生效', saving: '保存中…', reload: '重新读取', savedDirty: '已生效', savedOk: '已保存', loadFailed: '读取失败：', saveFailed: '保存失败：', unknown: '未知', unavailable: '不可用', unsaved: '未保存', sourceKey: '源码键：', dualEngine: '说明', persistedMissing: '配置缺失', advancedToggle: n => n + ' 高级' }[key] || key), register: () => () => {} } });
  return { Panel: registered, pending };
}

function flush(body) {
  return { json: async () => body };
}

async function mount() {
  const fixture = setup();
  let view;
  await act(async () => { view = Renderer.create(React.createElement(fixture.Panel)); });
  assert.equal(fixture.pending.length, 1, 'initial settings load starts');
  await act(async () => { fixture.pending.shift().resolve(flush({ ok: true, settings, schema })); });
  return { ...fixture, view };
}

function buttons(view) {
  return view.root.findAllByType('button');
}

function saveButton(view) {
  return buttons(view).find(button => ['保存并即时生效', '保存中…'].includes(button.children.join('')));
}

function reloadButton(view) {
  return buttons(view).find(button => button.children.join('') === '重新读取');
}

testOrSkip('#364 saving disables every control and reload, then restores them', async () => {
  const fixture = await mount();
  assert.equal(fixture.view.root.findAllByType('input').length, 5);
  assert.equal(fixture.view.root.findAllByType('select').length, 1);
  await act(async () => { saveButton(fixture.view).props.onClick(); });
  assert.equal(fixture.pending.length, 1);
  for (const input of fixture.view.root.findAllByType('input')) assert.equal(input.props.disabled, true);
  for (const select of fixture.view.root.findAllByType('select')) assert.equal(select.props.disabled, true);
  assert.equal(saveButton(fixture.view).props.disabled, true);
  assert.equal(reloadButton(fixture.view).props.disabled, true);
  await act(async () => { fixture.pending.shift().resolve(flush({ ok: true, settings, saved: true })); });
  for (const input of fixture.view.root.findAllByType('input')) assert.equal(input.props.disabled, false);
  for (const select of fixture.view.root.findAllByType('select')) assert.equal(select.props.disabled, false);
  assert.equal(reloadButton(fixture.view).props.disabled, false);
  await act(async () => { fixture.view.unmount(); });
});

testOrSkip('#364 in-flight edit attempts are dropped, so the response applies the submitted draft', async () => {
  const fixture = await mount();
  await act(async () => { saveButton(fixture.view).props.onClick(); });
  const threshold = () => fixture.view.root.findAllByType('input').find(input => input.props.type === 'number');
  await act(async () => { threshold().props.onChange({ target: { value: '12' } }); });
  await act(async () => { reloadButton(fixture.view).props.onClick(); });
  assert.equal(fixture.pending.length, 1, 'reload is ignored during saving');
  await act(async () => { fixture.pending.shift().resolve(flush({ ok: true, settings, saved: true })); });
  assert.equal(threshold().props.value, '9', 'server values cannot overwrite a bypassed in-flight edit');
  assert.equal(fixture.pending.length, 0);
  await act(async () => { fixture.view.unmount(); });
});

testOrSkip('#364 failed save preserves the draft and unlocks editing', async () => {
  const fixture = await mount();
  const threshold = () => fixture.view.root.findAllByType('input').find(input => input.props.type === 'number');
  await act(async () => { threshold().props.onChange({ target: { value: '12' } }); });
  await act(async () => { saveButton(fixture.view).props.onClick(); });
  await act(async () => { fixture.pending.shift().resolve(flush({ ok: false, error: 'disk full' })); });
  assert.equal(threshold().props.value, '12');
  assert.equal(threshold().props.disabled, false);
  assert.equal(reloadButton(fixture.view).props.disabled, false);
  assert.match(fixture.view.root.findAllByType('span').map(span => span.children.join('')).join(' '), /disk full/);
  await act(async () => { fixture.view.unmount(); });
});

testOrSkip('#364 a stale reload response cannot overwrite a completed save', async () => {
  const fixture = await mount();
  const threshold = () => fixture.view.root.findAllByType('input').find(input => input.props.type === 'number');
  await act(async () => { reloadButton(fixture.view).props.onClick(); });
  assert.equal(fixture.pending.length, 1, 'reload GET is in flight');
  await act(async () => { threshold().props.onChange({ target: { value: '12' } }); });
  await act(async () => { saveButton(fixture.view).props.onClick(); });
  assert.equal(fixture.pending.length, 2, 'save POST starts while the GET is still pending');
  const savedSettings = { ...settings, threshold: 12 };
  await act(async () => { fixture.pending[1].resolve(flush({ ok: true, settings: savedSettings, saved: true })); });
  await act(async () => { fixture.pending[0].resolve(flush({ ok: true, settings, schema })); });
  assert.equal(threshold().props.value, '12', 'the stale GET must not restore the old value');
  await act(async () => { fixture.view.unmount(); });
});

testOrSkip('#364 a second save click while in flight does not issue another POST', async () => {
  const fixture = await mount();
  await act(async () => { saveButton(fixture.view).props.onClick(); });
  await act(async () => { saveButton(fixture.view).props.onClick(); });
  assert.equal(fixture.pending.length, 1, 'persist is idempotent while saving');
  await act(async () => { fixture.pending.shift().resolve(flush({ ok: true, settings, saved: true })); });
  await act(async () => { fixture.view.unmount(); });
});
