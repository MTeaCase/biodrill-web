import { BackupCodec } from '../backup.js';
import { WebStorage } from '../storage.js';
import {
  buildAppBar,
  el,
  icon,
  openDialog,
  showToast,
} from '../ui/components.js';
import { appVersion } from '../version.js';

export function createSettingsSession({ state, nav }) {
  let showKey = false;

  function snapshotSummary() {
    const count = WebStorage.snapshotCount();
    if (count === 0) return '本机暂无快照';
    const at = WebStorage.latestSnapshotTime();
    if (!at) return `共 ${count} 份`;
    const two = (v) => String(v).padStart(2, '0');
    return `共 ${count} 份，最近 ${at.getMonth() + 1}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
  }

  function exportBackup() {
    const filename = WebStorage.exportFileName();
    const ok = WebStorage.downloadFile(filename, BackupCodec.build(state));
    showToast(ok ? `已导出 ${filename}` : '导出失败');
  }

  async function importBackup() {
    const text = await WebStorage.pickJsonFile();
    if (!text) return;
    await applyBackup(text, '从文件恢复？');
  }

  function backupNow() {
    const ok = state.backupNow();
    showToast(ok ? '已备份到本机浏览器存储' : '备份失败');
    nav.rerender();
  }

  async function restoreLatest() {
    const text = WebStorage.latestValidSnapshot((raw) => BackupCodec.isValid(raw));
    if (!text) {
      showToast('本机还没有可用快照');
      return;
    }
    await applyBackup(text, '恢复最近一份？');
  }

  async function applyBackup(text, title) {
    if (!BackupCodec.isValid(text)) {
      showToast('不是有效的 BioDrill 备份');
      return;
    }
    const ok = await openDialog({
      title,
      body: '将按并集合并进度、错题、打卡与课节记录，不会降低已有掌握度。',
      actions: [
        { label: '取消', value: false, variant: 'ghost' },
        { label: '恢复', value: true, variant: 'primary' },
      ],
    });
    if (ok) {
      const merged = state.restoreBackup(text);
      showToast(`已合并 ${merged} 条记录`);
    }
  }

  async function confirmClear() {
    const first = await openDialog({
      title: '清空练习数据？',
      body: '会删除所有题目的练习进度、掌握度、错题本、打卡和课节完成记录；题库、主题、邀请码和 AI 接口配置会保留。',
      actions: [
        { label: '取消', value: false, variant: 'ghost' },
        { label: '继续', value: true, variant: 'ghost' },
      ],
    });
    if (!first) return;
    const second = await openDialog({
      title: '真的要清空吗？',
      body: '清空后无法撤销，建议先「导出备份」。',
      actions: [
        { label: '取消', value: false, variant: 'ghost' },
        { label: '确认清空', value: true, variant: 'danger' },
      ],
    });
    if (second) {
      state.clearPracticeData();
      showToast('已清空');
    }
  }

  function showBuiltinNotice() {
    const msg = state.builtinFree
      ? '2027 年 1 月 1 日前，内置 AI 服务调用无需邀请码，也不限制次数。'
      : state.inviteCode.trim()
        ? '正在用邀请码调用内置服务。'
        : '还没有邀请码，填空题暂时按标准答案判分。';
    return openDialog({
      title: '内置 AI 批改服务',
      body: msg,
      actions: [{ label: '知道了', value: true, variant: 'primary' }],
    });
  }

  async function toggleAi(nextVal) {
    if (!nextVal) {
      state.setAiGrading(false);
      return;
    }
    const ok = await openDialog({
      title: '开启主观题 AI 批改？',
      body: el(
        'div',
        { style: { whiteSpace: 'pre-line' } },
        `批改结果由 AI 生成，不保证准确。整轮题目做完后一次性提交，模型较慢时首字等待会比较久。\n\n当前使用：${state.aiConfig.label}`
      ),
      actions: [
        { label: '取消', value: false, variant: 'ghost' },
        { label: '开启', value: true, variant: 'primary' },
      ],
    });
    if (ok) {
      state.setAiGrading(true);
      if (!state.aiReady) {
        showToast('还没配置批改服务，先填接口或邀请码');
      }
    }
  }

  async function showInviteDialog() {
    const input = el('input', {
      type: 'text',
      className: 'text-input',
      placeholder: '邀请码',
      value: state.inviteCode,
    });
    const body = el(
      'div',
      null,
      el(
        'div',
        { style: { fontSize: '12px', color: 'var(--outline)', marginBottom: '12px' } },
        '2027 年 1 月 1 日前内置 AI 服务免邀请码调用，可留空；之后或兼容旧版可填写邀请码。'
      ),
      input
    );
    queueMicrotask(() => input.focus());

    const save = await openDialog({
      title: '邀请码',
      body,
      actions: [
        { label: '取消', value: false, variant: 'ghost' },
        { label: '保存', value: true, variant: 'primary' },
      ],
    });
    if (!save) return;
    const code = input.value.trim();
    state.setInvite(code);
    state.setUnlocked(code.length > 0);
    showToast(code ? '邀请码已保存' : '已清空邀请码');
  }

  function showAbout() {
    openDialog({
      title: '关于本应用',
      body: el(
        'div',
        null,
        el('div', { style: { fontWeight: '700', color: 'var(--on-surface)' } }, '生物练习 · BioDrill'),
        el('div', { style: { fontSize: '12px', marginTop: '6px' } }, `原生 Web 版 ${appVersion}`),
        el('div', { style: { fontSize: '12px', marginTop: '12px' } }, '题目资源如有侵权请联系删除。')
      ),
      actions: [{ label: '好的', value: true, variant: 'ghost' }],
    });
  }

  function row({ iconName, title, subtitle, trailing, danger, onClick }) {
    return el(
      'button',
      {
        type: 'button',
        className: 'settings-row',
        onClick,
      },
      el(
        'span',
        {
          style: {
            display: 'flex',
            color: danger ? 'var(--judge-false)' : 'var(--on-surface-variant)',
          },
        },
        icon(iconName, 20)
      ),
      el(
        'div',
        { className: 'tile-main' },
        el(
          'div',
          {
            className: 'tile-title',
            style: {
              fontWeight: '500',
              color: danger ? 'var(--judge-false)' : 'var(--on-surface)',
            },
          },
          title
        ),
        subtitle ? el('div', { className: 'tile-sub' }, subtitle) : null
      ),
      trailing ?? null
    );
  }

  return {
    render() {
      const appearanceCard = el(
        'div',
        { className: 'card', style: { padding: '12px' } },
        el(
          'div',
          { className: 'chip-row', style: { padding: '0' } },
          [
            ['system', '跟随系统'],
            ['light', '浅色'],
            ['dark', '深色'],
          ].map(([val, label]) =>
            el(
              'button',
              {
                type: 'button',
                className: `chip ${state.theme === val ? 'selected' : ''}`,
                onClick: () => state.setTheme(val),
              },
              label
            )
          )
        )
      );

      const dataCard = el(
        'div',
        { className: 'card compact-list' },
        row({
          iconName: 'upload',
          title: '导出备份',
          subtitle: '保存为 .json 文件',
          onClick: exportBackup,
        }),
        el('div', { className: 'divider' }),
        row({
          iconName: 'download',
          title: '从文件恢复',
          subtitle: '选择备份文件并合并',
          onClick: importBackup,
        }),
        el('div', { className: 'divider' }),
        row({
          iconName: 'save',
          title: '立即备份',
          subtitle: snapshotSummary(),
          onClick: backupNow,
        }),
        el('div', { className: 'divider' }),
        row({
          iconName: 'restore',
          title: '恢复最近一份',
          subtitle: '自动备份的快照',
          onClick: restoreLatest,
        }),
        el('div', { className: 'divider' }),
        el(
          'button',
          {
            type: 'button',
            className: 'settings-row',
            onClick: () => state.setAutoBackup(!state.autoBackup),
          },
          el(
            'span',
            { style: { display: 'flex', color: 'var(--on-surface-variant)' } },
            icon('history', 20)
          ),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title', style: { fontWeight: '500' } }, '自动备份'),
            el(
              'div',
              { className: 'tile-sub' },
              `每 ${state.backupIntervalHours} 小时，保留 ${state.backupKeep} 份`
            )
          ),
          el('div', { className: `switch ${state.autoBackup ? 'on' : ''}` })
        ),
        el('div', { className: 'divider' }),
        row({
          iconName: 'trash',
          title: '清空练习数据',
          subtitle: '保留题库与偏好',
          danger: true,
          onClick: confirmClear,
        })
      );

      const apiHintBanner =
        state.aiGrading && !state.aiReady
          ? el(
              'div',
              { className: 'info-banner' },
              icon('info', 16),
              el(
                'span',
                null,
                state.aiUseCustom
                  ? '还没填完，填空题暂时按标准答案判分。'
                  : '还没有邀请码，填空题暂时按标准答案判分。'
              )
            )
          : null;

      const aiCard = el(
        'div',
        { className: 'card compact-list' },
        el(
          'button',
          {
            type: 'button',
            className: 'settings-row',
            onClick: () => toggleAi(!state.aiGrading),
          },
          el('span', { style: { display: 'flex', color: 'var(--primary)' } }, icon('sparkle', 20)),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title', style: { fontWeight: '500' } }, '主观题 AI 批改'),
            el(
              'div',
              { className: 'tile-sub' },
              '打开后填空题不再即时判分，整轮做完统一批改'
            )
          ),
          el('div', { className: `switch ${state.aiGrading ? 'on' : ''}` })
        ),
        el('div', { className: 'divider' }),
        el(
          'div',
          { style: { padding: '14px 16px 16px' } },
          el(
            'div',
            { style: { fontSize: '11px', letterSpacing: '1px', color: 'var(--outline)', marginBottom: '8px' } },
            '批改服务'
          ),
          el(
            'div',
            { className: 'kind-switcher', style: { marginBottom: '10px' } },
            el(
              'button',
              {
                type: 'button',
                className: `kind-pill ${!state.aiUseCustom ? 'active' : ''}`,
                onClick: () => {
                  const wasCustom = state.aiUseCustom;
                  state.setAiUseCustom(false);
                  if (wasCustom) showBuiltinNotice();
                },
              },
              '内置服务'
            ),
            el(
              'button',
              {
                type: 'button',
                className: `kind-pill ${state.aiUseCustom ? 'active' : ''}`,
                onClick: () => state.setAiUseCustom(true),
              },
              '自定义接口'
            )
          ),
          el(
            'div',
            { className: 'card-body-text' },
            state.aiUseCustom
              ? '填任意 OpenAI 兼容接口（OpenAI、DeepSeek、硅基流动等都行）。模型名与地址按服务商文档填写。'
              : state.builtinFree
                ? '2027 年 1 月 1 日前免费开放内置 AI 批改，无需邀请码，也不限制次数。'
                : state.inviteCode.trim()
                  ? '正在用邀请码调用内置服务。'
                  : '内置服务需要邀请码。没有邀请码也可以切到「自定义接口」，用自己的 Key。'
          ),
          state.aiUseCustom
            ? el(
                'div',
                null,
                el(
                  'div',
                  { className: 'muted-hint', style: { marginTop: '6px', lineHeight: '1.6' } },
                  '网页版受浏览器跨域（CORS）限制，自建接口必须允许跨域；安卓版没有这个限制。'
                ),
                apiField({
                  label: '接口地址',
                  value: state.aiBaseUrl,
                  placeholder: 'https://api.deepseek.com/v1',
                  type: 'url',
                  onChange: (v) => state.setAiCustomApi({ baseUrl: v }),
                }),
                apiField({
                  label: '模型名',
                  value: state.aiModel,
                  placeholder: 'deepseek-chat',
                  onChange: (v) => state.setAiCustomApi({ model: v }),
                }),
                apiField({
                  label: 'API Key',
                  value: state.aiApiKey,
                  placeholder: 'sk-...',
                  type: showKey ? 'text' : 'password',
                  suffix: el(
                    'button',
                    {
                      type: 'button',
                      className: 'field-suffix-btn',
                      title: showKey ? '隐藏' : '显示',
                      onClick: () => {
                        showKey = !showKey;
                        nav.rerender();
                      },
                    },
                    icon(showKey ? 'eyeOff' : 'eye', 18)
                  ),
                  onChange: (v) => state.setAiCustomApi({ apiKey: v }),
                }),
                el(
                  'div',
                  { className: 'muted-hint', style: { marginTop: '8px', lineHeight: '1.6' } },
                  'Key 只保存在本机（清除站点数据即删除），批改时直接发给你填的接口，不经过本项目服务器。'
                )
              )
            : null,
          apiHintBanner
        )
      );

      const aboutCard = el(
        'div',
        { className: 'card compact-list' },
        row({
          iconName: 'key',
          title: '邀请码',
          subtitle: state.inviteCode.trim()
            ? '已保存（2027-01-01 前内置服务也免邀请码）'
            : state.builtinFree
              ? '2027-01-01 前内置服务免邀请码，可留空'
              : '用于内置 AI 批改服务，没有可以留空',
          trailing: el(
            'span',
            {
              style: {
                fontSize: '12px',
                color: state.inviteCode.trim() ? 'var(--primary)' : 'var(--on-surface-variant)',
              },
            },
            state.inviteCode.trim() || '未填写'
          ),
          onClick: showInviteDialog,
        }),
        el('div', { className: 'divider' }),
        row({
          iconName: 'shield',
          title: '隐私政策',
          subtitle: '数据存在哪、什么时候会离开设备',
          onClick: () => nav.push('privacy'),
        }),
        el('div', { className: 'divider' }),
        row({
          iconName: 'info',
          title: '关于本应用',
          subtitle: '题目资源如有侵权请联系删除。',
          trailing: el(
            'span',
            { style: { fontSize: '12px', color: 'var(--on-surface-variant)' } },
            appVersion
          ),
          onClick: showAbout,
        })
      );

      return el(
        'div',
        null,
        buildAppBar({ title: '设置', onLeading: () => nav.pop() }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el(
            'div',
            { className: 'two-pane equal-grid' },
            el(
              'div',
              { className: 'col-stack' },
              el('div', null, el('div', { className: 'section-label' }, '外观'), appearanceCard),
              el('div', null, el('div', { className: 'section-label' }, '学习数据'), dataCard)
            ),
            el(
              'div',
              { className: 'col-stack' },
              el('div', null, el('div', { className: 'section-label' }, 'AI 自动批改'), aiCard),
              el('div', null, el('div', { className: 'section-label' }, '关于'), aboutCard)
            )
          )
        )
      );
    },
  };

  function apiField({ label, value, placeholder, type = 'text', suffix, onChange }) {
    return el(
      'div',
      { className: 'field-group' },
      el('label', { className: 'field-label' }, label),
      el(
        'div',
        { className: 'field-wrap' },
        el('input', {
          type,
          className: `text-input ${suffix ? 'has-suffix' : ''}`,
          placeholder,
          value,
          autocomplete: 'off',
          spellcheck: false,
          onInput: (e) => onChange(e.target.value),
          onBlur: () => {
            setTimeout(() => {
              if (!document.activeElement?.closest('.field-wrap')) {
                nav.rerender();
              }
            }, 0);
          },
        }),
        suffix ?? null
      )
    );
  }
}
