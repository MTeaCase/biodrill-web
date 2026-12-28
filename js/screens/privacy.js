import { buildCustomHeader, el } from '../ui/components.js';
import { webVersion } from '../version.js';

const SECTIONS = [
  [
    '一、存在本机的数据',
    '练习进度、错题、掌握度、每日统计、课节完成度、收藏、笔记、不确定标记、练习断点、外观与自动跳转偏好；以及你自愿填写的邀请码、自定义接口地址、模型名和 API Key。\n\n网页版写在浏览器的 localStorage 里。清除浏览器站点数据，这些内容一并删除。',
  ],
  [
    '二、什么时候会联网',
    '• 内置 AI 批改（可选）：把本轮的题干、标准答案与你的作答，发到 api.zzlltt.xyz（腾讯云 EdgeOne），再由它转给模型服务商判分。服务端不保存题目与作答，也不在服务端校验邀请码。\n\n• 自定义接口（可选）：同样的内容直接发给你填写的接口地址；API Key 只出现在该请求的 Authorization 头里，不经过本项目服务器。\n\n• 题库、题目、提示词都随网页静态资源提供，正常练习不会上传学习记录。',
  ],
  [
    '三、API Key 与邀请码',
    '两者都只保存在本机，不会上传到本项目服务器，也不包含在「导出备份」文件里。\n\n自定义接口的 Key 会直接发给对应服务商，其处理方式遵循该服务商的隐私政策；服务端已不再校验邀请码，2027 年 1 月 1 日前内置服务无需填写邀请码即可调用。',
  ],
  [
    '四、我们不做什么',
    '不要求注册或登录，不采集通讯录、定位、相册、设备标识，不接入统计或广告 SDK，不做用户画像，不会把学习记录用于任何推荐。',
  ],
  [
    '五、第三方服务',
    'AI 批改的请求内容会经过你选择的服务商（内置服务当前为蚂蚁数科 DTMaaS，自定义接口为你填写的服务商）。它们各自有独立的隐私政策，敏感内容请谨慎提交。',
  ],
  [
    '六、如何删除数据',
    '设置 → 学习数据 → 清空练习数据：删除进度、错题、打卡、课节记录、收藏、笔记、不确定标记与练习断点，保留题库和偏好（含自动下一题延时）。\n\n彻底删除：在浏览器里清除本站点数据。',
  ],
  [
    '七、题库与版权',
    '题库为教材同步的复习资料，题目与解析源自公开教学材料，仅供个人学习使用，不得用于商业用途。如权利人认为内容侵权，请联系删除。',
  ],
];

export function renderPrivacyScreen({ nav }) {
  return el(
    'div',
    null,
    buildCustomHeader({
      leadingIcon: 'arrowBack',
      onLeading: () => nav.pop(),
      title: '隐私政策',
      narrow: true,
    }),
    el(
      'div',
      { className: 'page-shell narrow-form' },
      el(
        'div',
        { style: { fontSize: '12px', color: 'var(--on-surface-variant)' } },
        `生物练习 v${webVersion}`
      ),
      el(
        'div',
        { style: { fontSize: '18px', fontWeight: '700', lineHeight: '1.5', margin: '4px 0 18px' } },
        '没有账号，没有埋点，学习数据默认只放在你自己的设备上。'
      ),
      SECTIONS.map(([title, body]) =>
        el(
          'div',
          { className: 'bio-card r20 privacy-card' },
          el(
            'div',
            { className: 'privacy-title-row' },
            el('span', { className: 'privacy-bar' }),
            el('span', null, title)
          ),
          el('div', { className: 'privacy-body' }, body)
        )
      ),
      el(
        'div',
        { style: { fontSize: '11px', color: 'var(--outline)', marginTop: '8px' } },
        '最近更新：2026-12-28'
      )
    )
  );
}
