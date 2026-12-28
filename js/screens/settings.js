import { BackupCodec } from '../backup.js';
import { WebStorage } from '../storage.js';
import { playSound } from '../ui/feedback.js';
import {
  buildBioSegmented,
  buildCustomHeader,
  buildHairline,
  buildSectionHeader,
  el,
  icon,
  openDialog,
  showToast,
} from '../ui/components.js';
import { apkVersion, webVersion } from '../version.js';

export function createSettingsSession({ state, nav }) {
  let showKey = false;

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

  async function applyBackup(text, title) {
    if (!BackupCodec.isValid(text)) {
      showToast('不是有效的 BioDrill 备份');
      return;
    }
    const ok = await openDialog({
      title,
      body: '会把备份里的记录合并进当前数据：各项计数取较大值，不会降低已有进度。',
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
      body: '会删除练习记录、掌握度、每日打卡、错题本、收藏、笔记、不确定标记、练习断点与已完成课节；题库、备份与偏好（含自动下一题延时）保留。',
      actions: [
        { label: '取消', value: false, variant: 'ghost' },
        { label: '继续', value: true, variant: 'ghost' },
      ],
    });
    if (!first) return;
    const second = await openDialog({
      title: '再确认一次',
      body: '清空后无法撤销，确定要继续吗？',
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
    const free = state.builtinFree;
    if (!free && state.inviteCode.trim().length > 0) return;
    return openDialog({
      title: '内置 AI 服务',
      body: free
        ? '2027 年 1 月 1 日前，内置 AI 服务调用无需邀请码，也不限制次数。'
        : '还没有邀请码，填空题暂时按标准答案判分。',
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
        { style: { fontSize: '12px', color: 'var(--on-surface-variant)', marginBottom: '12px' } },
        '邀请码用于内置 AI 批改服务；不用内置服务可以留空。2027 年 1 月 1 日前内置服务免邀请码调用。'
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
        el('div', { style: { fontSize: '12px', marginTop: '6px' } }, `原生 Web 版 v${webVersion}（安卓版 v${apkVersion}）`),
        el('div', { style: { fontSize: '12px', marginTop: '12px', lineHeight: '1.6' } }, '题目资源如有侵权请联系删除。')
      ),
      actions: [{ label: '好的', value: true, variant: 'ghost' }],
    });
  }

  function row({ iconName, title, subtitle, trailing, danger, onClick }) {
    const bg = danger ? 'rgba(178, 58, 46, 0.10)' : 'rgba(11, 122, 87, 0.10)';
    const tint = danger ? 'var(--judge-false)' : 'var(--primary)';
    return el(
      'button',
      {
        type: 'button',
        className: 'settings-row',
        onClick,
      },
      el('div', { className: 'soft-icon', style: { background: bg, color: tint } }, icon(iconName, 19)),
      el(
        'div',
        { className: 'tile-main' },
        el(
          'div',
          {
            className: 'tile-title',
            style: { color: danger ? 'var(--judge-false)' : 'var(--on-surface)' },
          },
          title
        ),
        subtitle ? el('div', { className: 'tile-sub' }, subtitle) : null
      ),
      trailing ?? null,
      el('span', { style: { color: 'var(--outline)', display: 'flex' } }, icon('chevronRight', 19))
    );
  }

  return {
    render() {
      const themeValues = ['system', 'light', 'dark'];
      const themeIdx = Math.max(0, themeValues.indexOf(state.theme));
      const appearanceCard = el(
        'div',
        { className: 'bio-card r20', style: { padding: '14px 16px' } },
        buildBioSegmented({
          labels: ['跟随系统', '浅色', '深色'],
          values: themeValues,
          selected: themeIdx,
          heightClass: 'h44',
          onChanged: (val) => state.setTheme(val),
        }),
        el(
          'div',
          { style: { marginTop: '10px', fontSize: '11px', color: 'var(--on-surface-variant)' } },
          '题目页保持低干扰，深色会在夜里自动降低亮度。'
        ),
        el('div', { style: { marginTop: '12px' } }, buildHairline()),
        el(
          'button',
          {
            type: 'button',
            className: 'settings-row',
            style: { padding: '10px 2px 2px', width: '100%' },
            onClick: () => {
              const next = !state.soundEnabled;
              state.setSoundEnabled(next);
              if (next) playSound('ok', true);
            },
          },
          el(
            'div',
            { className: 'soft-icon', style: { background: 'rgba(11, 122, 87, 0.10)', color: 'var(--primary)' } },
            icon(state.soundEnabled ? 'volumeOn' : 'volumeOff', 19)
          ),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title' }, '提示音效'),
            el('div', { className: 'tile-sub' }, '轻柔按键与判题反馈音（默认关闭）')
          ),
          el('div', {
            className: `toggle-switch ${state.soundEnabled ? 'on' : ''}`,
            role: 'switch',
            'aria-checked': state.soundEnabled ? 'true' : 'false',
          })
        )
      );

      const dataCard = el(
        'div',
        { className: 'bio-card compact-list' },
        row({
          iconName: 'upload',
          title: '导出备份',
          subtitle: '保存为 .json 文件',
          onClick: exportBackup,
        }),
        buildHairline(true),
        row({
          iconName: 'download',
          title: '从文件恢复',
          subtitle: '选择备份文件并合并',
          onClick: importBackup,
        }),
        buildHairline(true),
        row({
          iconName: 'trash',
          title: '清空练习数据',
          subtitle: '保留题库与偏好',
          danger: true,
          onClick: confirmClear,
        }),
        el(
          'div',
          { className: 'muted-hint', style: { padding: '6px 14px 8px' } },
          '备份含进度、错题、打卡、课节、收藏、笔记与不确定标记，不含 API Key 与本机自动跳转偏好。恢复时保留已有进度和本机同题笔记。'
        )
      );

      const apiHintBanner =
        state.aiGrading && !state.aiReady
          ? el(
              'div',
              { className: 'info-banner' },
              el('span', { style: { color: 'var(--tertiary)', display: 'flex', flexShrink: '0' } }, icon('info', 15)),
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
        { className: 'bio-card', style: { padding: '0 6px 12px' } },
        el(
          'button',
          {
            type: 'button',
            className: 'settings-row',
            style: { padding: '12px 10px' },
            onClick: () => toggleAi(!state.aiGrading),
          },
          el(
            'div',
            { className: 'soft-icon', style: { background: 'rgba(11, 122, 87, 0.10)', color: 'var(--primary)' } },
            icon('sparkle', 19)
          ),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title' }, '主观题 AI 批改'),
            el(
              'div',
              { className: 'tile-sub' },
              '打开后填空题不再即时判分，整轮做完统一批改'
            )
          ),
          el('div', { className: `switch ${state.aiGrading ? 'on' : ''}` })
        ),
        buildHairline(true),
        el(
          'div',
          { style: { padding: '14px 14px 8px' } },
          el(
            'div',
            {
              style: {
                fontSize: '10.5px',
                fontWeight: '700',
                letterSpacing: '1.2px',
                color: 'var(--on-surface-variant)',
                marginBottom: '8px',
              },
            },
            '批改服务'
          ),
          buildBioSegmented({
            labels: ['内置服务', '自定义接口'],
            values: [false, true],
            selected: state.aiUseCustom ? 1 : 0,
            heightClass: 'h44',
            onChanged: (custom) => {
              state.setAiUseCustom(custom);
              if (!custom) showBuiltinNotice();
            },
          }),
          el(
            'div',
            { className: 'card-body-text', style: { marginTop: '10px' } },
            state.aiUseCustom
              ? '填任意 OpenAI 兼容接口（OpenAI、DeepSeek、硅基流动等都行）。模型名与地址按服务商文档填写。'
              : state.builtinFree
                ? '内置服务免费开放：无需邀请码，也不限制次数（2027 年 1 月 1 日前）。'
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
                  { className: 'muted-hint', style: { marginTop: '6px' } },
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
                  { className: 'muted-hint', style: { marginTop: '8px' } },
                  'Key 只保存在本机（清除站点数据即删除），批改时直接发给你填的接口，不经过本项目服务器。'
                )
              )
            : null,
          apiHintBanner
        )
      );

      const aboutCard = el(
        'div',
        { className: 'bio-card compact-list' },
        row({
          iconName: 'key',
          title: '邀请码',
          subtitle: state.inviteCode.trim()
            ? '已保存，用于内置 AI 批改服务'
            : state.builtinFree
              ? '2027-01-01 前内置服务免邀请码，可留空'
              : '用于内置 AI 批改服务，没有可以留空',
          trailing: el(
            'span',
            {
              style: {
                fontSize: '11.5px',
                fontWeight: '600',
                color: state.inviteCode.trim() ? 'var(--primary)' : 'var(--on-surface-variant)',
              },
            },
            state.inviteCode.trim() || '未填写'
          ),
          onClick: showInviteDialog,
        }),
        buildHairline(true),
        row({
          iconName: 'shield',
          title: '隐私政策',
          subtitle: '数据存在哪、什么时候会离开设备',
          onClick: () => nav.push('privacy'),
        }),
        buildHairline(true),
        row({
          iconName: 'info',
          title: '关于本应用',
          subtitle: '题目资源如有侵权请联系删除。',
          trailing: el(
            'span',
            { style: { fontSize: '11.5px', color: 'var(--on-surface-variant)' } },
            `v${webVersion}`
          ),
          onClick: showAbout,
        })
      );

      const delayValues = [0, 500, 1000, 2000, 3000];
      const delayCard = el(
        'div',
        { className: 'bio-card r20', style: { padding: '14px 16px' } },
        buildBioSegmented({
          labels: ['关闭', '0.5 秒', '1 秒', '2 秒', '3 秒'],
          values: delayValues,
          selected: Math.max(0, delayValues.indexOf(state.advanceMs)),
          heightClass: 'h44',
          onChanged: (ms) => state.setAdvanceMs(ms),
        }),
        el(
          'div',
          { style: { marginTop: '10px', fontSize: '11px', color: 'var(--on-surface-variant)' } },
          '仅对判断题与本地判分的填空题答对后生效；标了不确定、答错、不会、AI 待批改及最后一题需手动继续。此偏好仅保存在本机。'
        )
      );

      return el(
        'div',
        null,
        buildCustomHeader({
          leadingIcon: 'arrowBack',
          onLeading: () => nav.pop(),
          title: '设置',
          trailing: el('span', { className: 'bio-header-pill' }, `v${webVersion}`),
        }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el(
            'div',
            { className: 'two-pane equal-grid' },
            el(
              'div',
              { className: 'col-stack', style: { gap: '20px' } },
              el('div', null, buildSectionHeader('外观', 'palette'), appearanceCard),
              el('div', null, buildSectionHeader('答对后自动下一题', 'inventory'), delayCard),
              el('div', null, buildSectionHeader('学习数据', 'inventory'), dataCard)
            ),
            el(
              'div',
              { className: 'col-stack', style: { gap: '20px' } },
              el('div', null, buildSectionHeader('AI 批改', 'sparkle'), aiCard),
              el('div', null, buildSectionHeader('关于', 'info'), aboutCard)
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
          onFocus: (e) => {
            setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
          },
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
