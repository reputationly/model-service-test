const app = document.querySelector('#app');
const EMBEDDED = new URLSearchParams(window.location.search).get('embed') === '1';
if (EMBEDDED) document.body.classList.add('embed');

const SCENARIO_LABELS = {
  'text.basic': '文字问答',
  'cache.prefix': '固定前缀重放',
  'text.long-output': '持续输出',
  'context.long': '长输入回忆',
  'modality.image': '图片输入',
  'modality.audio': '音频输入',
  'modality.video': '视频输入',
  'online.semantic': '在线语义评审',
};

const MODALITY_LABELS = { image: '图片', audio: '音频', video: '视频' };
const MODALITY_ORDER = ['image', 'audio', 'video'];

const RUN_STATUS = {
  pending: { label: '待开始', className: 'status-dim' },
  running: { label: '测试中', className: 'status-warn' },
  completed: { label: '已完成', className: 'status-ok' },
  partial: { label: '部分完成', className: 'status-warn' },
  cancelled: { label: '已取消', className: 'status-dim' },
};

const CAPABILITY_META = {
  supported: { label: '支持', className: 'status-ok' },
  rejected: { label: '拒绝', className: 'status-bad' },
  inconclusive: { label: '无法确认', className: 'status-warn' },
  not_applicable: { label: '不适用', className: 'status-dim' },
  not_tested: { label: '未测', className: 'status-dim' },
};

const CACHE_STATUS = {
  observed: { label: '观测到命中', className: 'status-ok' },
  not_observed: { label: '未观测到读取', className: 'status-warn' },
  not_observable: { label: '无法观测', className: 'status-dim' },
  not_completed: { label: '未完成', className: 'status-bad' },
  not_applicable: { label: '不适用', className: 'status-dim' },
};

const state = {
  config: null,
  authenticated: null,
  user: null,
  access: null,
  view: 'new',
  draft: null,
  starting: false,
  startError: null,
  history: [],
  historyLoading: false,
  historyError: null,
  currentRun: null,
  currentReport: null,
  runLoading: false,
  runError: null,
  activeApiKey: null,
  running: false,
  activeStepId: null,
  activeStepStartedAt: 0,
  waitingStepId: null,
  cancelRequested: false,
  ticker: null,
  storageError: null,
};

function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined) continue;
    if (key === 'class') {
      element.className = value;
    } else if (key === 'text') {
      element.textContent = value;
    } else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.assign(element.dataset, value);
    } else if (key in element && typeof element[key] !== 'string') {
      element[key] = value;
    } else if (value === true) {
      element.setAttribute(key, '');
    } else if (value !== false) {
      element.setAttribute(key, String(value));
    }
  }
  appendChildren(element, children);
  return element;
}

function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

function svgIcon(name) {
  const paths = {
    shield: 'M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Z',
    clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    spark: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[name] ?? paths.spark);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      accept: 'application/json',
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = new Error(payload?.error?.message ?? `请求失败（HTTP ${response.status}）`);
    error.code = payload?.error?.code;
    error.status = response.status;
    throw error;
  }
  return payload;
}

const ONLINE_HISTORY_LIMIT = 20;

function isOnline() {
  return state.config?.mode === 'online';
}

function onlineHistoryStorageKey() {
  return `mst.onlineHistory.v1:${state.user?.id ?? 'anonymous'}`;
}

function readOnlineHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(onlineHistoryStorageKey()) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry) => entry && typeof entry.id === 'string' && entry.run && entry.report,
    );
  } catch {
    return [];
  }
}

function writeOnlineHistory(entries) {
  try {
    localStorage.setItem(onlineHistoryStorageKey(), JSON.stringify(entries.slice(0, ONLINE_HISTORY_LIMIT)));
    state.storageError = null;
    return true;
  } catch {
    state.storageError = '浏览器本地存储空间不足，最新记录没有保存。请导出报告并删除旧记录后重试。';
    return false;
  }
}

function onlineHistoryEntry(run, report) {
  return {
    id: run.id,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    model: run.target.model,
    protocol: run.target.protocol,
    suite: run.suite,
    status: run.status,
    summary: report.summary,
    completedSteps: run.steps.filter((step) => step.result).length,
    totalSteps: run.steps.length,
    run,
    report,
  };
}

function rememberCurrentRun() {
  if (!isOnline() || !state.currentRun || !state.currentReport) return;
  const entry = onlineHistoryEntry(state.currentRun, state.currentReport);
  const entries = readOnlineHistory().filter((item) => item.id !== entry.id);
  entries.unshift(entry);
  writeOnlineHistory(entries);
}

function protocolById(id) {
  return state.config?.protocols.find((protocol) => protocol.id === id) ?? null;
}

function protocolLabel(id) {
  return protocolById(id)?.displayName ?? id;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function formatNumber(value, digits = 1) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';
}

function formatMs(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`;
  return `${Math.round(value)} ms`;
}

function formatSpeed(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${formatNumber(value)} tokens/s` : '—';
}

function formatPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '—';
}

function cacheStatusMessage(status) {
  if (status === 'observed') return '热请求返回的缓存读取 token 大于 0，说明这次固定前缀被读取。';
  if (status === 'not_observed') return '热请求已完成，但接口返回的缓存读取 token 为 0。';
  if (status === 'not_observable') return '接口没有返回可判断缓存读取的用量字段，不能推断支持或不支持缓存。';
  if (status === 'not_completed') return '冷请求或热请求未完成，无法判断缓存是否命中。';
  return '这次测试没有包含固定前缀重放。';
}

function modalityStatusReason(status) {
  if (status === 'supported') return '请求被接受，固定答案检查通过。';
  if (status === 'rejected') return '服务明确表示不接受这种输入类型。';
  if (status === 'inconclusive') return '请求被接受，但这次没有拿到足够的确定性证据。';
  if (status === 'not_applicable') return '当前协议没有标准的输入提交方式。';
  return '本次没有拿到该输入能力的结论。';
}

function medianPair(range, formatter) {
  if (!range) return '—';
  return formatter(range.median);
}

function rangeLine(range, formatter) {
  if (!range) return '—';
  return `${formatter(range.min)}–${formatter(range.max)} · n=${range.count}`;
}

function modeLabel() {
  return state.config?.mode === 'offline' ? '本地离线 · 可访问内网' : '在线版';
}

function offlineDownloadLink(label = '下载离线版', className = 'button button-quiet') {
  if (!isOnline()) return null;
  const href = state.config?.offlineDownloadUrl;
  if (!href) return null;
  return h('a', {
    class: className,
    href,
    target: '_blank',
    rel: 'noopener noreferrer',
    text: label,
  });
}

function clearTicker() {
  if (state.ticker !== null) {
    window.clearInterval(state.ticker);
    state.ticker = null;
  }
}

function updateElapsed() {
  const element = document.querySelector('[data-elapsed]');
  if (!element) return;
  const elapsed = Math.max(0, (Date.now() - state.activeStepStartedAt) / 1000);
  element.textContent = `${elapsed.toFixed(1)} 秒`;
}

function startTicker() {
  clearTicker();
  state.ticker = window.setInterval(updateElapsed, 500);
}

function renderHeader(active) {
  const running = state.running;
  const showNav = state.authenticated !== false && state.access?.allowed !== false;
  const links = [
    { href: '#/new', label: '开始测试', key: 'new' },
    { href: '#/history', label: '测试记录', key: 'history' },
  ];
  const nav = showNav
    ? h(
        'nav',
        { class: 'nav', 'aria-label': '主要导航' },
        ...links.map((link) =>
          h('a', {
            class: active === link.key ? 'active' : '',
            href: link.href,
            'aria-current': active === link.key ? 'page' : null,
            'aria-disabled': running ? 'true' : null,
            onclick: (event) => {
              if (running) event.preventDefault();
            },
            text: link.label,
          }),
        ),
      )
    : null;
  if (EMBEDDED) {
    return nav ? h('header', { class: 'topbar embed-topbar' }, nav) : null;
  }
  return h(
    'header',
    { class: 'topbar' },
    h(
      'a',
      {
        class: 'brand',
        href: '#/new',
        onclick: (event) => {
          if (running) event.preventDefault();
        },
      },
      h('span', { class: 'brand-mark', text: 'M' }),
      h(
        'span',
        { class: 'brand-copy' },
        h('span', { class: 'brand-name', text: '模型测试' }),
        h('span', { class: 'brand-sub', text: 'MODEL SERVICE TEST' }),
      ),
    ),
    nav,
    h(
      'div',
      { class: 'top-actions' },
      offlineDownloadLink(),
      !isOnline()
        ? h('button', {
            class: 'button button-quiet',
            type: 'button',
            text: '退出离线版',
            onclick: () => void quitOffline(),
          })
        : null,
      state.user
        ? h('span', { class: 'user-pill', text: state.user.isAdmin ? '管理员' : `用户 #${state.user.id}` })
        : null,
      h(
        'span',
        { class: 'mode-badge' },
        h('span', { class: 'mode-dot' }),
        modeLabel(),
      ),
      state.user
        ? h(
            'button',
            {
              class: 'button button-quiet',
              type: 'button',
              text: '退出',
              onclick: () => void logout(),
            },
          )
        : null,
    ),
  );
}

function render() {
  const active = state.view === 'history' ? 'history' : state.view === 'new' ? 'new' : '';
  let content;
  if (state.authenticated === false) content = renderLoginView();
  else if (state.access?.allowed === false) content = renderAccessDeniedView();
  else if (state.view === 'history') content = renderHistoryView();
  else if (state.view === 'run') content = renderRunView();
  else if (state.view === 'new') content = renderNewView();
  else content = renderFatalView('页面不存在', '请返回开始测试。');

  app.replaceChildren(
    h(
      'div',
      { class: 'app-shell' },
      renderHeader(active),
      h(
        'main',
        { class: 'main' },
        state.storageError ? h('p', { class: 'form-error', role: 'alert', text: state.storageError }) : null,
        content,
      ),
    ),
  );
  updateElapsed();
}

function renderAccessDeniedView() {
  if (EMBEDDED) {
    return h(
      'section',
      { class: 'panel login-panel' },
      h('h1', { text: '当前账号暂未开通模型测试' }),
      h('p', { text: '这个账号暂时没有使用模型测试的权限。' }),
    );
  }
  return h(
    'section',
    { class: 'panel login-panel' },
    h('p', { class: 'eyebrow', text: 'INVITE ONLY' }),
    h('h1', { text: '当前在线测试为邀请制。' }),
    h('p', {
      text: '你的 new-api 账号已登录，但还没有在线测试资格。请让管理员把你的用户编号加入测试邀请名单。',
    }),
    h('p', { class: 'inline-note', text: `你的 new-api 用户编号：${state.user?.id ?? '未知'}` }),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'button', type: 'button', text: '退出登录', onclick: () => void logout() }),
      offlineDownloadLink(),
    ),
  );
}

function renderLoginView() {
  let loginUrl = state.config?.loginUrl || '/api/auth/login';
  if (EMBEDDED) {
    try {
      const url = new URL(loginUrl, window.location.href);
      url.searchParams.set('embed', '1');
      loginUrl = url.toString();
    } catch {
      // Keep the configured URL unchanged if it cannot be parsed.
    }
  }
  return h(
    'section',
    { class: 'panel login-panel' },
    h('p', { class: 'eyebrow', text: 'ONE ACCOUNT · ONE TEST HISTORY' }),
    h('h1', { text: '先登录 new-api 账号，再开始测试。' }),
    h('p', {
      text: '测试站沿用 new-api 的用户身份。导航入口只对已登录用户显示；直接打开地址也需要先完成授权。',
    }),
    h(
      'div',
      { class: 'actions' },
      h('a', { class: 'button button-primary', href: loginUrl, text: '使用 new-api 账号登录' }),
      offlineDownloadLink(),
    ),
    h('p', { class: 'inline-note', text: '登录后会回到测试站。API Key 不会传给 new-api，也不会被测试站保存。' }),
  );
}

function renderFatalView(title, message) {
  return h(
    'section',
    { class: 'panel' },
    h('h1', { text: title }),
    h('p', { class: 'inline-note', text: message }),
  );
}

function renderNewView() {
  const config = state.config;
  if (!config) return h('div', { class: 'loading-box' }, h('span', { class: 'spinner' }), '正在读取本地配置…');

  const draft = state.draft ?? {
    protocol: config.protocols[0]?.id ?? 'openai-chat',
    baseUrl: '',
    model: '',
    suite: 'quick',
  };
  const protocol = protocolById(draft.protocol) ?? config.protocols[0];
  const timeoutSeconds = Math.max(1, Math.round((config.policy?.timeoutMs ?? 110000) / 1000));
  const online = isOnline();

  const protocolSelect = h(
    'select',
    { id: 'protocol', name: 'protocol' },
    ...config.protocols.map((item) =>
      h('option', { value: item.id, selected: item.id === protocol?.id }, item.displayName),
    ),
  );
  protocolSelect.value = protocol?.id ?? '';

  const modelInput = h('input', {
    id: 'model',
    name: 'model',
    type: 'text',
    placeholder: '例如 gpt-4.1-mini、claude-sonnet-4 或你的自定义模型名',
    autocomplete: 'off',
    value: draft.model ?? '',
  });
  const baseUrlInput = h('input', {
    id: 'baseUrl',
    name: 'baseUrl',
    type: 'url',
    placeholder: placeholderForProtocol(protocol?.id),
    autocomplete: 'off',
    value: draft.baseUrl ?? '',
  });
  const apiKeyInput = h('input', {
    id: 'apiKey',
    name: 'apiKey',
    type: 'password',
    placeholder: '只在本机内存中使用，不保存',
    autocomplete: 'off',
  });
  const toggleKey = h(
    'button',
    {
      type: 'button',
      class: 'button button-quiet',
      'aria-label': '切换 API Key 可见性',
      onclick: () => {
        const visible = apiKeyInput.type === 'text';
        apiKeyInput.type = visible ? 'password' : 'text';
        toggleKey.textContent = visible ? '显示' : '隐藏';
      },
    },
    '显示',
  );

  const form = h(
    'form',
    {
      class: 'panel form-stack',
      id: 'test-form',
      novalidate: true,
      onsubmit: handleStartSubmit,
    },
    h(
      'div',
      { class: 'section-heading' },
      h('h2', { text: '配置待测服务' }),
      h('p', { text: '一次只测一个接口协议和模型' }),
    ),
    state.startError
      ? h('p', { class: 'form-error', role: 'alert', text: state.startError })
      : null,
    h(
      'div',
      { class: 'field-row' },
      h('label', { class: 'field', for: 'protocol' }, h('span', { class: 'field-label', text: '接口协议' }), protocolSelect),
      h(
        'label',
        { class: 'field', for: 'model' },
        h('span', { class: 'field-label', text: '目标模型' }),
        modelInput,
      ),
    ),
    h(
      'label',
      { class: 'field', for: 'baseUrl' },
      h('span', { class: 'field-label', text: 'API 接口地址' }),
      baseUrlInput,
      h('span', {
        class: 'field-help',
        id: 'base-url-help',
        'aria-live': 'polite',
        text: inspectBaseUrl(protocol?.id, draft.baseUrl ?? '', draft.model ?? '').message,
      }),
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field-label', for: 'apiKey', text: 'API Key' }),
      h('div', { class: 'input-with-button' }, apiKeyInput, toggleKey),
      h('span', { class: 'field-help', text: '只会发往你填写的目标服务。历史、报告和日志均不保存完整 Key。' }),
    ),
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'field-label', text: '测试范围' }),
      h(
        'div',
        { class: 'suite-options', role: 'radiogroup', 'aria-label': '测试范围' },
        suiteOption('quick', '快速体检', draft.suite === 'quick'),
        suiteOption('full', '完整测试', draft.suite === 'full'),
      ),
    ),
    h('div', { id: 'modality-hints' }),
    h(
      'div',
      { class: 'panel-soft', id: 'test-scope-info' },
      h('p', { class: 'inline-note', id: 'test-scope-text' }),
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', {
        class: 'button button-primary',
        type: 'submit',
        disabled: state.starting,
        text: state.starting ? '正在准备测试…' : '开始测试',
      }),
      h('span', {
        class: 'inline-note',
        text: '测试会消耗你的模型额度；离开后只有同一浏览器能继续未完成步骤，并需要重新输入 Key。',
      }),
    ),
  );

  const syncHints = () => {
    const selected = protocolById(protocolSelect.value) ?? config.protocols[0];
    if (!selected) return;
    baseUrlInput.placeholder = placeholderForProtocol(selected.id);
    const help = form.querySelector('#base-url-help');
    const checked = inspectBaseUrl(selected.id, baseUrlInput.value, modelInput.value);
    if (help) {
      help.textContent = checked.message;
      help.dataset.kind = checked.kind;
    }
    baseUrlInput.setAttribute('aria-invalid', checked.kind === 'error' ? 'true' : 'false');
    const counts = stepCounts(selected);
    const quickCount = form.querySelector('#quick-count');
    const fullCount = form.querySelector('#full-count');
    if (quickCount) quickCount.textContent = `约 ${counts.quick} 个步骤`;
    if (fullCount) fullCount.textContent = `约 ${counts.full} 个步骤`;
    const hints = form.querySelector('#modality-hints');
    if (hints) {
      hints.replaceChildren(renderProtocolModalities(selected));
    }
    const scope = form.querySelector('#test-scope-text');
    if (scope) scope.textContent = scopeSummary(selected);
  };

  protocolSelect.addEventListener('change', syncHints);
  baseUrlInput.addEventListener('input', syncHints);
  modelInput.addEventListener('input', syncHints);
  syncHints();

  return h(
    'div',
    {},
    h(
      'section',
      { class: 'hero' },
      EMBEDDED ? null : h('p', { class: 'eyebrow', text: 'WHAT WORKS — HOW FAST — WHAT CAN IT SEE' }),
      h('h1', { text: EMBEDDED ? '模型测试' : '给任何一个模型 API，做一次可复现的体检。' }),
      h('p', {
        text: EMBEDDED
          ? '检查接口是否可用、响应速度、缓存读取，以及图片、音频、视频输入是否生效。'
          : '看接口是否可用、首 token 多快、缓存是否真的读取，以及图片、音频、视频输入到底有没有生效。结论按证据说话，不判断模型厂商。',
      }),
    ),
    h(
      'div',
      { class: 'config-layout' },
      form,
      h(
        'aside',
        { class: 'side-notes' },
        h(
          'div',
          { class: 'note-box' },
          h('strong', { text: '你的 Key 去哪了' }),
          h('p', {
            text: '它只在当前内存中随步骤经过测试函数并发送到你填写的目标服务。浏览器本地记录、报告和日志不保存完整 Key。',
          }),
        ),
        h(
          'div',
          { class: 'note-box' },
          h('strong', { text: online ? '在线版记录放哪里' : '离线版可以测什么' }),
          h('p', {
            text: online
              ? '测试结果只保存在当前浏览器，换设备看不到；服务端不保存 Run，也不保存 API Key。'
              : '可以直接访问 localhost 和内网地址。协议无法表达的能力会标为不适用，不会拿文字回答冒充多模态。',
          }),
        ),
        isOnline() && state.config.offlineDownloadUrl
          ? h(
              'div',
              { class: 'note-box' },
              h('strong', { text: '离线版' }),
              h('p', { text: '不想在线登录时，也可以下载在本机运行的离线版；支持 localhost 和内网地址。' }),
              offlineDownloadLink(),
            )
          : null,
        h(
          'div',
          { class: 'note-box' },
          h('strong', { text: '不会做的事' }),
          h('p', {
            text: '不猜模型身份和上游；不把速度、缓存和回答质量合成总分；没有价格就不做费用倍率判断。',
          }),
        ),
      ),
    ),
    h(
      'p',
      { class: 'footer-note', text: `单个步骤最长约 ${timeoutSeconds} 秒；完整测试由多个步骤顺序组成，不等于所有请求都在 120 秒内完成。` },
    ),
  );
}

function placeholderForProtocol(protocolId) {
  if (protocolId === 'anthropic-messages') return 'https://api.anthropic.com';
  if (protocolId === 'gemini-generate-content') return 'https://generativelanguage.googleapis.com';
  return 'https://api.openai.com';
}

function baseUrlHelp(protocolId) {
  if (protocolId === 'anthropic-messages') return '只填域名或网关根地址，不用带 /v1；程序会自动拼上 /v1/messages。';
  if (protocolId === 'gemini-generate-content') return '只填域名或网关根地址，不用带 /v1beta；程序会自动拼上 /v1beta/models/<模型>:streamGenerateContent。';
  if (protocolId === 'openai-responses') return '只填域名或网关根地址，不用带 /v1；程序会自动拼上 /v1/responses。';
  return '只填域名或网关根地址，不用带 /v1；程序会自动拼上 /v1/chat/completions。';
}

const ENDPOINT_SUFFIXES = {
  'openai-chat': ['/chat/completions'],
  'openai-responses': ['/responses'],
  'anthropic-messages': ['/messages'],
};

function endpointPreview(protocolId, baseUrl, model) {
  let url;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  let path = url.pathname.replace(/\/+$/, '');
  if (protocolId === 'gemini-generate-content') {
    const cleanModel = (model || '<模型>').replace(/^models\//, '');
    if (!path.includes(':streamGenerateContent')) {
      if (!path) path = '/v1beta';
      if (!path.endsWith('/models')) path = `${path}/models`;
      path = `${path}/${encodeURIComponent(cleanModel)}:streamGenerateContent`;
    }
    url.pathname = path;
    url.searchParams.set('alt', 'sse');
    return url.toString();
  }
  const suffix = (ENDPOINT_SUFFIXES[protocolId] ?? ['/chat/completions'])[0];
  if (!path) path = '/v1';
  if (!path.endsWith(suffix)) path = `${path}${suffix}`;
  url.pathname = path;
  return url.toString();
}

function inspectBaseUrl(protocolId, raw, model = '') {
  const value = raw.trim();
  if (!value) return { kind: 'hint', message: baseUrlHelp(protocolId) };
  if (/\s/.test(value)) return { kind: 'error', message: '地址中不能有空格，请删除空格后再试。' };
  if (!/^https?:\/\//i.test(value)) {
    return {
      kind: 'error',
      message: `地址需要以 https:// 开头，例如 https://${value.replace(/^\/+/, '')}`,
    };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return { kind: 'error', message: '这不是有效的地址，请填写完整的 https://域名 地址。' };
  }
  if (url.username || url.password) {
    return { kind: 'error', message: '地址里不要包含用户名或密码，请删除账号部分只保留域名和路径。' };
  }
  if (url.protocol === 'http:' && !state.config?.policy?.allowInsecureHttp) {
    return { kind: 'error', message: '在线测试只允许 HTTPS，请把开头的 http:// 改成 https://。' };
  }
  if (url.search || url.hash) {
    return { kind: 'error', message: '地址里不要带 ? 参数或 # 片段，只填写域名或网关路径即可。' };
  }
  const path = url.pathname.replace(/\/+$/, '');
  const labels = {
    'openai-chat': 'OpenAI 兼容 Chat Completions',
    'openai-responses': 'OpenAI Responses',
    'anthropic-messages': 'Anthropic Messages',
    'gemini-generate-content': 'Gemini 原生接口',
  };
  for (const [otherProtocol, suffixes] of Object.entries(ENDPOINT_SUFFIXES)) {
    if (otherProtocol === protocolId) continue;
    if (suffixes.some((suffix) => path.endsWith(suffix))) {
      return {
        kind: 'error',
        message: `这个地址看起来是 ${labels[otherProtocol]} 的接口路径，但当前选的是 ${labels[protocolId]}。请切换接口协议，或删掉末尾路径只填网关地址。`,
      };
    }
  }
  if (protocolId !== 'gemini-generate-content' && /\/models\/[^/]+:(streamGenerateContent|generateContent)$/.test(path)) {
    return {
      kind: 'error',
      message: '这个地址看起来是 Gemini 原生接口；请把接口协议切换为 Gemini 原生 generateContent。',
    };
  }
  if (protocolId === 'openai-chat' && /\/completions$/.test(path) && !path.endsWith('/chat/completions')) {
    return {
      kind: 'error',
      message: '这是旧版 Completions 地址，当前测试使用 Chat Completions；请改用 /v1/chat/completions，或只填网关根地址。',
    };
  }
  if (
    !state.config?.policy?.allowPrivateNetwork &&
    (/^https?:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.origin) ||
      /\.local$/i.test(url.hostname))
  ) {
    return {
      kind: 'error',
      message: '在线测试不能访问本机或内网地址，请使用公网地址；内网服务需要下载离线版测试。',
    };
  }
  const preview = endpointPreview(protocolId, value, model);
  if (!preview) return { kind: 'error', message: '无法生成请求地址，请检查接口地址。' };
  const notes = [];
  if (/\/v1(beta)?\/?$/.test(path)) notes.push('这个版本路径可以保留，也可以删掉让系统自动补。');
  if (ENDPOINT_SUFFIXES[protocolId]?.some((suffix) => path.endsWith(suffix))) notes.push('已识别为完整接口地址，将直接使用。');
  return {
    kind: 'preview',
    message: `将请求：${preview}${notes.length ? `（${notes.join(' ')}）` : ''}`,
  };
}

function stepCounts(capability) {
  const modalities = capability?.modalities?.length ?? 0;
  return { quick: 6 + modalities, full: 8 + modalities };
}

function suiteOption(value, title, checked) {
  const id = `suite-${value}`;
  return h(
    'label',
    { class: 'suite-option', for: id },
    h('input', { id, type: 'radio', name: 'suite', value, checked }),
    h('span', { class: 'suite-title', text: title }),
    h('span', { class: 'suite-detail', text: value === 'quick' ? '基础文字、缓存和当前协议可表达的输入模态' : '增加持续输出、长输入和更多会消耗模型的场景' }),
    h('span', {
      class: 'suite-detail',
      id: value === 'quick' ? 'quick-count' : 'full-count',
      text: value === 'quick' ? '约 6 个步骤' : '约 8 个步骤',
    }),
  );
}

function renderProtocolModalities(capability) {
  const pills = MODALITY_ORDER.map((modality) => {
    const supported = capability?.modalities?.includes(modality);
    return h('span', {
      class: supported ? 'pill pill-ok' : 'pill pill-dim',
      text: supported ? `${MODALITY_LABELS[modality]}输入` : `${MODALITY_LABELS[modality]}不适用`,
    });
  });
  return h('div', { class: 'pills' }, ...pills);
}

function scopeSummary(capability) {
  const count = capability?.modalities?.length ?? 0;
  return `该协议最多可以验证 ${count} 种输入模态。快速体检会顺序执行基础问答、固定前缀重放和这些模态；完整测试另外增加持续输出和长输入。`;
}

function renderHistoryView() {
  if (state.historyLoading) {
    return h('div', { class: 'loading-box' }, h('span', { class: 'spinner' }), '读取历史记录…');
  }
  if (state.historyError) {
    return h(
      'section',
      { class: 'panel' },
      h('h2', { text: '记录读取失败' }),
      h('p', { class: 'form-error', text: state.historyError }),
      h('div', { class: 'actions' }, h('button', { class: 'button button-primary', onclick: () => void showHistory() }, '重试')),
    );
  }
  const runs = state.history ?? [];
  return h(
    'div',
    {},
    h(
      'section',
      { class: 'hero' },
      h('p', { class: 'eyebrow', text: 'TEST HISTORY' }),
      h('h1', { text: '测试记录' }),
      h('p', {
        text: isOnline()
          ? '在线版记录只保存在当前浏览器，换设备或清除浏览器数据后看不到。完整 Key 不在任何记录中，继续未完成的测试需要重新输入。'
          : '这些记录保存在本机。完整 Key 不在任何记录中，继续未完成的测试需要重新输入。',
      }),
    ),
    runs.length === 0
      ? h(
          'div',
          { class: 'panel empty-state' },
          h('strong', { text: '还没有测试记录' }),
          h('p', { text: '填一个接口地址、API Key 和目标模型，先做一次快速体检。' }),
          h('a', { class: 'button button-primary', href: '#/new', text: '开始测试' }),
        )
      : h(
          'div',
          { class: 'history-list' },
          ...runs.map((run) => {
            const status = RUN_STATUS[run.status] ?? { label: run.status, className: 'status-dim' };
            return h(
              'article',
              { class: 'history-item' },
              h(
                'a',
                { class: 'history-link', href: `#/run/${encodeURIComponent(run.id)}` },
                h(
                  'span',
                  { class: 'history-title' },
                  h('span', { class: 'history-model', text: run.model }),
                  h('span', { class: `status-badge ${status.className}`, text: status.label }),
                ),
                h('span', {
                  class: 'history-meta',
                  text: `${protocolLabel(run.protocol)} · ${run.suite === 'quick' ? '快速体检' : '完整测试'} · ${formatDate(run.createdAt)} · ${run.completedSteps}/${run.totalSteps} 步`,
                }),
                h('span', { class: 'history-summary', text: run.summary }),
              ),
              h(
                'div',
                { class: 'history-actions' },
                h('a', { class: 'button button-quiet', href: `#/run/${encodeURIComponent(run.id)}`, text: '打开' }),
                h('button', {
                  class: 'button button-quiet',
                  type: 'button',
                  onclick: () => void deleteHistoryRun(run.id, run.model),
                }, '删除'),
              ),
            );
          }),
        ),
  );
}

async function deleteHistoryRun(id, model) {
  if (!window.confirm(`删除「${model}」的这次测试记录？`)) return;
  if (isOnline()) {
    const entries = readOnlineHistory().filter((entry) => entry.id !== id);
    writeOnlineHistory(entries);
    state.history = entries;
    if (state.currentRun?.id === id) {
      state.currentRun = null;
      state.currentReport = null;
    }
    render();
    return;
  }
  try {
    await api(`/api/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await showHistory();
  } catch (error) {
    state.historyError = error.message;
    render();
  }
}

function renderRunView() {
  if (state.runLoading) {
    return h('div', { class: 'loading-box' }, h('span', { class: 'spinner' }), '读取测试记录…');
  }
  const run = state.currentRun;
  const report = state.currentReport;
  if (!run || !report) {
    return h(
      'section',
      { class: 'panel' },
      h('h2', { text: '找不到这次测试' }),
      h('p', { class: 'inline-note', text: state.runError ?? '这个记录可能已经删除。' }),
      h('a', { class: 'button', href: '#/history', text: '返回测试记录' }),
    );
  }

  const pending = run.steps.some((step) => !step.result);
  const isActive = state.running || Boolean(state.activeStepId) || Boolean(state.waitingStepId);
  if (isActive) return renderProgressView(run, report);
  if (pending && run.status !== 'cancelled') return renderResumeView(run, report);
  return renderReportView(run, report);
}

function renderProgressView(run, report) {
  const completed = run.steps.filter((step) => step.result).length;
  const total = run.steps.length;
  const activeStep = run.steps.find((step) => step.id === state.activeStepId);
  const waitingStep = run.steps.find((step) => step.id === state.waitingStepId);
  const headline = state.cancelRequested
    ? '正在取消，当前请求结束后停止后续步骤'
    : state.activeStepId
      ? `正在测试：${activeStep?.label ?? ''}`
      : waitingStep
        ? `等待缓存生效：${waitingStep.label}`
        : '准备下一步';

  return h(
    'section',
    { class: 'panel progress-panel' },
    h(
      'div',
      { class: 'progress-top' },
      h(
        'div',
        { class: 'progress-title' },
        h('p', { class: 'eyebrow', text: 'TEST IN PROGRESS' }),
        h('h1', { text: headline }),
        h('p', { text: `${protocolLabel(run.target.protocol)} · ${run.target.model} · ${run.suite === 'quick' ? '快速体检' : '完整测试'}` }),
      ),
      h(
        'button',
        {
          class: 'button button-danger',
          type: 'button',
          disabled: state.cancelRequested,
          text: state.cancelRequested ? '正在取消…' : '取消测试',
          onclick: () => void requestCancel(),
        },
      ),
    ),
    state.runError ? h('p', { class: 'run-error', role: 'alert', text: state.runError }) : null,
    h('progress', { max: total, value: completed, 'aria-label': '测试步骤进度' }),
    h('p', { class: 'inline-note', text: `已完成 ${completed} / ${total} 步。离开页面不会自动继续；再次打开可以重新输入 Key 接着做。` }),
    h(
      'ol',
      { class: 'step-list', 'aria-live': 'polite' },
      ...run.steps.map((step) => renderProgressStep(step)),
    ),
  );
}

function renderProgressStep(step) {
  const result = step.result;
  let symbol = '○';
  let extra = '';
  let className = '';
  let detail = '';
  if (result) {
    if (result.status === 'completed') {
      symbol = result.check?.passed === false ? '△' : '✓';
      className = 'completed';
      extra = result.check?.passed === false ? '检查未通过' : '完成';
      detail = stepDetailLine(step);
    } else if (result.status === 'timeout') {
      symbol = '!';
      className = 'timeout';
      extra = '超时';
      detail = result.error?.message ?? '';
    } else if (result.status === 'failed') {
      symbol = '×';
      className = 'failed';
      extra = '失败';
      detail = result.error?.message ?? '';
    } else if (result.status === 'skipped') {
      symbol = '–';
      extra = '已跳过';
      detail = '前置步骤未完成。';
    } else if (result.status === 'cancelled') {
      symbol = '–';
      extra = '已取消';
    }
  } else if (step.id === state.activeStepId) {
    symbol = '…';
    className = 'current';
    extra = '请求中';
    detail = step.waitBeforeMs ? '等待缓存生效后发送请求。' : '正在等待上游返回。';
  } else if (step.id === state.waitingStepId) {
    symbol = '…';
    className = 'current';
    extra = '等待缓存';
    detail = '固定前缀刚写入，稍后发送热请求。';
  } else {
    extra = '';
  }
  return h(
    'li',
    { class: `step-row ${className}`, dataset: { stepId: step.id } },
    h('span', { class: 'step-symbol', text: symbol }),
    h(
      'span',
      { class: 'step-main' },
      h('span', { class: 'step-label', text: step.label }),
      detail ? h('span', { class: 'step-detail', text: detail }) : null,
    ),
    h(
      'span',
      { class: 'step-right' },
      step.id === state.activeStepId
        ? h('span', { dataset: { elapsed: 'true' } }, '0.0 秒')
        : extra,
    ),
  );
}

function stepDetailLine(step) {
  const metrics = step.result?.metrics;
  if (!metrics) return '';
  const parts = [];
  if (metrics.ttftMs !== null) parts.push(`TTFT ${formatMs(metrics.ttftMs)}`);
  if (metrics.tpotMs !== null) parts.push(`TPOT ${formatMs(metrics.tpotMs)}`);
  if (metrics.outputTokensPerSecond !== null) parts.push(formatSpeed(metrics.outputTokensPerSecond));
  const result = [];
  if (parts.length > 0) result.push(parts.join(' · '));
  const cache = metrics.cacheReadInputTokens;
  if (step.scenario === 'cache.prefix' && cache !== null) {
    result.push(`缓存读取 ${cache} tokens`);
  }
  return result.join(' · ');
}

function renderResumeView(run, report) {
  return h(
    'div',
    {},
    renderReportView(run, report, { readOnly: false }),
    h(
      'section',
      { class: 'panel', style: undefined },
      h('h2', { text: '这次测试还没有完成' }),
      h('p', { class: 'inline-note', text: '已完成的步骤都保存在记录里。出于安全考虑，API Key 不会保存；重新输入后可以从下一个步骤继续。' }),
      state.runError ? h('p', { class: 'run-error', text: state.runError }) : null,
      h(
        'form',
        {
          class: 'resume-box',
          onsubmit: (event) => {
            event.preventDefault();
            const input = event.currentTarget.querySelector('#resume-key');
            if (!input.value.trim()) {
              input.focus();
              return;
            }
            void resumeRun(input.value.trim());
          },
        },
        h('p', { text: '继续未完成的步骤' }),
        h(
          'div',
          { class: 'resume-row' },
          h('input', {
            id: 'resume-key',
            type: 'password',
            placeholder: '重新输入 API Key',
            autocomplete: 'off',
          }),
          h('button', { class: 'button button-primary', type: 'submit', text: '继续测试' }),
        ),
      ),
    ),
  );
}

function renderReportView(run, report, options = {}) {
  const runStatus = RUN_STATUS[run.status] ?? { label: run.status, className: 'status-dim' };
  const performance = report.performance.filter(
    (item) => item.plannedSamples > 0 || item.completedSamples > 0,
  );
  const actions =
    run.status === 'running' || state.running
      ? []
      : [
          h('button', { class: 'button', type: 'button', text: '导出 JSON', onclick: () => exportReport('json') }),
          h('button', { class: 'button', type: 'button', text: '导出 Markdown', onclick: () => exportReport('markdown') }),
          h('button', { class: 'button', type: 'button', text: '打印报告', onclick: () => window.print() }),
          h('button', { class: 'button', type: 'button', text: '重新测试', onclick: () => beginRetest(run) }),
        ];

  return h(
    'div',
    {},
    h(
      'section',
      { class: 'hero' },
      h('p', { class: 'eyebrow', text: 'REPORT' }),
      h('h1', { text: '模型测试报告' }),
      h('p', { class: 'report-summary', text: report.summary }),
    ),
    h(
      'section',
      { class: 'panel' },
      h(
        'div',
        { class: 'report-header' },
        h(
          'div',
          { class: 'pills' },
          h('span', { class: `status-badge ${runStatus.className}`, text: runStatus.label }),
          h('span', { class: 'pill', text: run.suite === 'quick' ? '快速体检' : '完整测试' }),
          h('span', { class: 'pill', text: `规范 ${report.suiteVersion}` }),
        ),
      ),
      h(
        'dl',
        { class: 'meta-grid' },
        metaItem('目标模型', report.target.model),
        metaItem('接口协议', protocolLabel(report.target.protocol)),
        metaItem('接口地址', hostOf(report.target.baseUrl)),
        metaItem('测试时间', formatDate(report.createdAt)),
      ),
      performance.length > 0
        ? h(
            'section',
            { class: 'report-section' },
            h('h2', { text: '性能（各场景独立统计）' }),
            h(
              'div',
              { class: 'perf-grid' },
              ...performance.map(renderPerformanceCard),
            ),
          )
        : null,
      renderCacheSection(report.cache),
      renderModalitiesSection(report.modalities),
      h(
        'section',
        { class: 'report-section' },
        h('h2', { text: '仍需知道' }),
        h('ul', { class: 'notes-list' }, ...report.notes.map((note) => h('li', { text: note }))),
      ),
      renderStepDetails(report.steps),
      actions.length > 0 ? h('div', { class: 'actions' }, ...actions) : null,
      options.readOnly === false ? null : null,
    ),
  );
}

function metaItem(term, value) {
  return h('div', {}, h('dt', { text: term }), h('dd', { text: value }));
}

function renderPerformanceCard(item) {
  return h(
    'article',
    { class: 'metric-card' },
    h(
      'h3',
      {},
      h('span', { text: item.label }),
      h('span', { class: 'metric-count', text: `${item.completedSamples}/${item.plannedSamples} 完成` }),
    ),
    h(
      'p',
      { class: 'inline-note', text: item.checkedSamples > 0 ? `${item.correctSamples}/${item.checkedSamples} 答案检查通过` : '无固定答案检查' },
    ),
    h(
      'dl',
      { class: 'metric-grid' },
      metricItem('TTFT 中位', medianPair(item.ttftMs, formatMs)),
      metricItem('TTFT 范围', rangeLine(item.ttftMs, formatMs)),
      metricItem('TPOT 中位', medianPair(item.tpotMs, formatMs)),
      metricItem('输出速度中位', medianPair(item.outputTokensPerSecond, formatSpeed)),
      metricItem('总耗时中位', medianPair(item.totalMs, formatMs)),
      metricItem('总耗时范围', rangeLine(item.totalMs, formatMs)),
    ),
  );
}

function metricItem(term, value) {
  return h('div', { class: 'metric-item' }, h('dt', { text: term }), h('dd', { text: value }));
}

function renderCacheSection(cache) {
  const meta = CACHE_STATUS[cache.status] ?? { label: cache.status, className: 'status-dim' };
  return h(
    'section',
    { class: 'report-section' },
    h('h2', { text: '缓存观测' }),
    h('div', { class: 'pills' }, h('span', { class: `status-badge ${meta.className}`, text: meta.label })),
    h('p', { class: 'inline-note', text: cacheStatusMessage(cache.status) }),
    cache.cold || cache.warm
      ? h(
          'table',
          { class: 'report-table' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              h('th', { text: '请求' }),
              h('th', { text: '输入 tokens' }),
              h('th', { text: '缓存读取' }),
              h('th', { text: '缓存写入' }),
              h('th', { text: '观测命中率' }),
            ),
          ),
          h(
            'tbody',
            {},
            cacheRow('冷请求', cache.cold),
            cacheRow('热请求', cache.warm),
          ),
        )
      : null,
    h('p', { class: 'inline-note', text: '来源：接口返回的 usage 字段。未观测到读取不等于不支持缓存；读取为 0 也不等于一定没有命中。' }),
  );
}

function cacheRow(label, round) {
  const completed = round?.completed ?? false;
  return h(
    'tr',
    {},
    h('td', { text: label }),
    h('td', { class: 'mono', text: completed ? String(round.inputTokens ?? '—') : '—' }),
    h('td', { class: 'mono', text: completed ? String(round.cacheReadInputTokens ?? '—') : '—' }),
    h('td', { class: 'mono', text: completed ? String(round.cacheWriteInputTokens ?? '—') : '—' }),
    h('td', { class: 'mono', text: completed ? formatPercent(round.cacheHitRate) : '—' }),
  );
}

function renderModalitiesSection(modalities) {
  return h(
    'section',
    { class: 'report-section' },
    h('h2', { text: '图片 / 音频 / 视频' }),
    h(
      'div',
      { class: 'modality-grid' },
      ...modalities.map((item) => {
        const meta = CAPABILITY_META[item.status] ?? { label: item.status, className: 'status-dim' };
        return h(
          'article',
          { class: 'modality-card' },
          h('span', { class: 'modality-name', text: MODALITY_LABELS[item.modality] }),
          h('span', { class: `status-badge ${meta.className}`, text: meta.label }),
          h('span', { class: 'modality-reason', text: modalityStatusReason(item.status) }),
        );
      }),
    ),
  );
}

function renderStepDetails(steps) {
  if (!steps?.length) return null;
  return h(
    'section',
    { class: 'report-section' },
    h('h2', { text: '步骤明细' }),
    h(
      'div',
      { class: 'step-details' },
      ...steps.map((step) => {
        const result = step.result;
        const statusLabel =
          result?.status === 'completed'
            ? result.check?.passed === false
              ? '完成 · 检查未通过'
              : result.check
                ? '完成 · 通过'
                : '完成'
            : result?.status === 'failed'
              ? '失败'
              : result?.status === 'timeout'
                ? '超时'
                : result?.status === 'skipped'
                  ? '已跳过'
                  : result?.status === 'cancelled'
                    ? '已取消'
                    : '未开始';
        return h(
          'details',
          {},
          h(
            'summary',
            {},
            h('span', { text: step.label }),
            h('span', { class: 'inline-note', text: statusLabel }),
          ),
          h(
            'div',
            { class: 'step-detail-body' },
            result
              ? h(
                  'dl',
                  { class: 'detail-kv' },
                  detailPair('步骤状态', result.status),
                  result.error ? detailPair('错误类型', result.error.kind) : null,
                  result.error?.httpStatus ? detailPair('HTTP 状态', String(result.error.httpStatus)) : null,
                  result.metrics ? detailPair('HTTP 状态', String(result.metrics.httpStatus)) : null,
                  result.metrics?.ttftMs != null ? detailPair('TTFT', formatMs(result.metrics.ttftMs)) : null,
                  result.metrics?.tpotMs != null ? detailPair('TPOT', formatMs(result.metrics.tpotMs)) : null,
                  result.metrics?.outputTokensPerSecond != null ? detailPair('输出速度', formatSpeed(result.metrics.outputTokensPerSecond)) : null,
                  result.metrics?.inputTokens != null ? detailPair('输入 tokens', String(result.metrics.inputTokens)) : null,
                  result.metrics?.outputTokens != null ? detailPair('输出 tokens', String(result.metrics.outputTokens)) : null,
                  result.metrics?.cacheReadInputTokens != null ? detailPair('缓存读取 tokens', String(result.metrics.cacheReadInputTokens)) : null,
                  result.metrics?.cacheWriteInputTokens != null ? detailPair('缓存写入 tokens', String(result.metrics.cacheWriteInputTokens)) : null,
                  result.metrics?.finishReason ? detailPair('结束原因', result.metrics.finishReason) : null,
                  result.check ? detailPair('检查方式', result.check.method) : null,
                  result.check?.expected ? detailPair('期望答案', result.check.expected) : null,
                  result.check?.observed ? detailPair('实际回答', result.check.observed) : null,
                  result.error ? detailPair('错误信息', result.error.message) : null,
                )
              : null,
            result?.answerPreview
              ? h('p', { class: 'preview', text: result.answerPreview })
              : null,
          ),
        );
      }),
    ),
  );
}

function detailPair(term, value) {
  return [h('dt', { text: term }), h('dd', { text: value })];
}

function exportReport(format) {
  const report = state.currentReport;
  if (!report) return;
  const stamp = new Date(report.createdAt).toISOString().replace(/[:.]/g, '-');
  if (format === 'json') {
    downloadFile(`model-service-test-${stamp}.json`, JSON.stringify(report, null, 2), 'application/json');
  } else {
    downloadFile(`model-service-test-${stamp}.md`, reportToMarkdown(report), 'text/markdown');
  }
}

function downloadFile(name, content, contentType) {
  const blob = new Blob([content], { type: `${contentType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = h('a', { href: url, download: name });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reportToMarkdown(report) {
  const lines = [
    '# 模型测试报告',
    '',
    report.summary,
    '',
    `- 模型：${report.target.model}`,
    `- 协议：${protocolLabel(report.target.protocol)}`,
    `- 接口：${report.target.baseUrl}`,
    `- 测试时间：${formatDate(report.createdAt)}`,
    `- 测试规范：${report.suiteVersion}`,
    '',
    '## 性能',
    '',
  ];
  for (const p of report.performance) {
    if (p.plannedSamples === 0) continue;
    lines.push(
      `### ${p.label}`,
      `- 完成：${p.completedSamples}/${p.plannedSamples}；答案检查：${p.correctSamples}/${p.checkedSamples}`,
      `- TTFT 中位：${medianPair(p.ttftMs, formatMs)}；范围：${rangeLine(p.ttftMs, formatMs)}`,
      `- TPOT 中位：${medianPair(p.tpotMs, formatMs)}`,
      `- 输出速度中位：${medianPair(p.outputTokensPerSecond, formatSpeed)}`,
      `- 总耗时中位：${medianPair(p.totalMs, formatMs)}`,
      '',
    );
  }
  lines.push('## 缓存观测', '', `${CACHE_STATUS[report.cache.status]?.label ?? report.cache.status}：${cacheStatusMessage(report.cache.status)}`, '');
  for (const [name, round] of [['冷请求', report.cache.cold], ['热请求', report.cache.warm]]) {
    if (!round) continue;
    lines.push(
      `- ${name}：输入 ${round.inputTokens ?? '—'}，缓存读取 ${round.cacheReadInputTokens ?? '—'}，缓存写入 ${round.cacheWriteInputTokens ?? '—'}，观测命中率 ${formatPercent(round.cacheHitRate)}`,
    );
  }
  lines.push('', '## 图片 / 音频 / 视频', '');
  for (const item of report.modalities) {
    lines.push(`- ${MODALITY_LABELS[item.modality]}：${CAPABILITY_META[item.status]?.label ?? item.status} — ${modalityStatusReason(item.status)}`);
  }
  lines.push('', '## 仍需知道', '');
  for (const note of report.notes) lines.push(`- ${note}`);
  lines.push('', '## 步骤明细', '');
  for (const step of report.steps) {
    lines.push(`### ${step.label}`, `- 状态：${step.result?.status ?? '未开始'}`, '');
    if (step.result?.error) lines.push(`- 错误：${step.result.error.kind} — ${step.result.error.message}`);
    if (step.result?.answerPreview) lines.push(`- 回答摘要：${step.result.answerPreview.replace(/\n/g, ' ')}`);
    lines.push('');
  }
  return lines.join('\n');
}

function beginRetest(run) {
  state.draft = {
    protocol: run.target.protocol,
    baseUrl: run.target.baseUrl,
    model: run.target.model,
    suite: run.suite,
  };
  state.startError = null;
  state.starting = false;
  location.hash = '#/new';
}

function readNewForm() {
  const form = document.querySelector('#test-form');
  if (!form) return null;
  const data = new FormData(form);
  return {
    protocol: String(data.get('protocol') ?? ''),
    baseUrl: String(data.get('baseUrl') ?? '').trim(),
    model: String(data.get('model') ?? '').trim(),
    suite: String(data.get('suite') ?? 'quick'),
    apiKey: String(data.get('apiKey') ?? '').trim(),
  };
}

async function handleStartSubmit(event) {
  event.preventDefault();
  if (state.starting) return;
  const input = readNewForm();
  if (!input) return;
  if (!input.baseUrl || !input.model || !input.apiKey) {
    state.startError = '请填写 API 地址、目标模型和 API Key。';
    state.draft = { protocol: input.protocol, baseUrl: input.baseUrl, model: input.model, suite: input.suite };
    render();
    return;
  }
  const checked = inspectBaseUrl(input.protocol, input.baseUrl, input.model);
  if (checked.kind === 'error') {
    state.startError = null;
    document.querySelector('#test-form .form-error')?.remove();
    const urlInput = document.querySelector('#baseUrl');
    urlInput?.setAttribute('aria-invalid', 'true');
    urlInput?.focus();
    return;
  }
  state.draft = { protocol: input.protocol, baseUrl: input.baseUrl, model: input.model, suite: input.suite };
  state.starting = true;
  state.startError = null;
  render();
  try {
    const created = await api(isOnline() ? '/api/test/start' : '/api/runs', {
      method: 'POST',
      body: JSON.stringify({
        protocol: input.protocol,
        baseUrl: input.baseUrl,
        model: input.model,
        suite: input.suite,
      }),
    });
    state.starting = false;
    state.currentRun = created.run;
    state.currentReport = created.report;
    state.runError = null;
    state.view = 'run';
    state.activeApiKey = input.apiKey;
    rememberCurrentRun();
    history.pushState(null, '', `#/run/${encodeURIComponent(created.run.id)}`);
    render();
    void runPendingSteps();
  } catch (error) {
    state.starting = false;
    state.startError = error.message;
    render();
  }
}

async function resumeRun(apiKey) {
  if (state.running) return;
  state.activeApiKey = apiKey;
  state.runError = null;
  state.cancelRequested = false;
  await runPendingSteps();
}

async function runPendingSteps() {
  if (!state.currentRun || !state.activeApiKey) return;
  state.running = true;
  state.runError = null;
  state.cancelRequested = false;
  state.activeStepId = null;
  state.waitingStepId = null;
  render();

  try {
    while (true) {
      if (state.cancelRequested) break;
      const run = state.currentRun;
      if (!run || ['cancelled', 'completed', 'partial'].includes(run.status)) break;
      const next = run.steps.find((step) => !step.result);
      if (!next) break;

      if (next.waitBeforeMs && next.waitBeforeMs > 0) {
        state.waitingStepId = next.id;
        render();
        await sleep(next.waitBeforeMs);
        state.waitingStepId = null;
        if (state.cancelRequested) break;
      }

      state.activeStepId = next.id;
      state.activeStepStartedAt = Date.now();
      startTicker();
      render();
      try {
        const updated = isOnline()
          ? await api('/api/test/step', {
              method: 'POST',
              body: JSON.stringify({ run, apiKey: state.activeApiKey }),
            })
          : await api(`/api/runs/${encodeURIComponent(run.id)}/steps/${encodeURIComponent(next.id)}`, {
              method: 'POST',
              body: JSON.stringify({ apiKey: state.activeApiKey }),
            });
        state.currentRun = updated.run;
        state.currentReport = updated.report;
        rememberCurrentRun();
        state.activeStepId = null;
        state.activeStepStartedAt = 0;
        if (state.cancelRequested) break;
        clearTicker();
        render();
      } catch (error) {
        state.activeStepId = null;
        state.activeStepStartedAt = 0;
        state.runError = error.message;
        clearTicker();
        if (state.cancelRequested) break;
        break;
      }
    }
  } finally {
    clearTicker();
    state.activeStepId = null;
    state.activeStepStartedAt = 0;
    state.waitingStepId = null;
    if (state.cancelRequested) {
      await cancelCurrentRun();
    }
    state.running = false;
    state.cancelRequested = false;
    state.activeApiKey = null;
    render();
  }
}

async function cancelCurrentRun() {
  if (!state.currentRun) return;
  try {
    const data = isOnline()
      ? await api('/api/test/cancel', {
          method: 'POST',
          body: JSON.stringify({ run: state.currentRun }),
        })
      : await api(`/api/runs/${encodeURIComponent(state.currentRun.id)}/cancel`, { method: 'POST' });
    state.currentRun = data.run;
    state.currentReport = data.report;
    rememberCurrentRun();
  } catch (error) {
    state.runError = error.message;
  }
}

async function requestCancel() {
  if (!state.running || state.cancelRequested) return;
  state.cancelRequested = true;
  render();
}

async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } finally {
    window.location.reload();
  }
}

async function quitOffline() {
  if (!window.confirm('退出离线版？已保存的测试记录会保留在 data 目录。')) return;
  if (typeof window.mstDesktopQuit === 'function') {
    await window.mstDesktopQuit();
    return;
  }
  try {
    await fetch('/api/app/quit', { method: 'POST' });
  } catch {
    window.alert('无法通知离线服务退出，请关闭终端窗口。');
    return;
  }
  app.replaceChildren(
    h(
      'div',
      { class: 'app-shell' },
      h(
        'main',
        { class: 'main' },
        h(
          'section',
          { class: 'panel login-panel' },
          h('h1', { text: '离线版已退出' }),
          h('p', {
            text: '已保存的测试记录会保留在 data 目录。现在可以关闭这个页面，下次打开应用还能继续使用这些记录。',
          }),
        ),
      ),
    ),
  );
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function showHistory() {
  state.view = 'history';
  state.historyLoading = true;
  state.historyError = null;
  render();
  if (isOnline()) {
    state.history = readOnlineHistory();
    state.historyLoading = false;
    render();
    return;
  }
  try {
    const data = await api('/api/runs');
    state.history = data.runs ?? [];
  } catch (error) {
    state.historyError = error.message;
  } finally {
    state.historyLoading = false;
    render();
  }
}

async function loadRun(id) {
  state.view = 'run';
  state.runLoading = true;
  state.runError = null;
  state.currentRun = null;
  state.currentReport = null;
  state.activeApiKey = null;
  render();
  if (isOnline()) {
    const entry = readOnlineHistory().find((item) => item.id === id);
    if (entry) {
      state.currentRun = entry.run;
      state.currentReport = entry.report;
    } else {
      state.runError = '当前浏览器里没有找到这次测试，可能已清除本地记录。';
    }
    state.runLoading = false;
    render();
    return;
  }
  try {
    const data = await api(`/api/runs/${encodeURIComponent(id)}`);
    state.currentRun = data.run;
    state.currentReport = data.report;
  } catch (error) {
    state.runError = error.message;
  } finally {
    state.runLoading = false;
    render();
  }
}

async function handleLocation() {
  if (state.authenticated === false) {
    state.view = 'login';
    render();
    return;
  }
  if (state.access?.allowed === false) {
    render();
    return;
  }
  if (state.running) {
    if (state.currentRun) {
      history.replaceState(null, '', `#/run/${encodeURIComponent(state.currentRun.id)}`);
    }
    return;
  }
  const hash = location.hash || '#/new';
  if (hash.startsWith('#/history')) {
    await showHistory();
    return;
  }
  if (hash.startsWith('#/run/')) {
    let id;
    try {
      id = decodeURIComponent(hash.slice('#/run/'.length));
    } catch {
      id = '';
    }
    if (!id) {
      state.view = 'new';
      render();
      return;
    }
    await loadRun(id);
    return;
  }
  state.view = 'new';
  state.startError = null;
  render();
}

async function init() {
  try {
    state.config = await api('/api/config');
    state.draft = {
      protocol: state.config.protocols[0]?.id ?? 'openai-chat',
      baseUrl: '',
      model: '',
      suite: 'quick',
    };
    if (state.config.features?.login) {
      try {
        const session = await api('/api/auth/session');
        state.user = session.user ?? null;
        state.authenticated = Boolean(state.user);
        state.access = session.access ?? null;
      } catch {
        state.user = null;
        state.authenticated = false;
        state.access = null;
      }
    } else {
      state.authenticated = true;
    }
    window.addEventListener('hashchange', () => void handleLocation());
    window.addEventListener('popstate', () => void handleLocation());
    window.addEventListener('beforeunload', (event) => {
      if (state.running) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
    if (state.authenticated === false) {
      state.view = 'login';
      render();
      return;
    }
    if (state.access?.allowed === false) {
      state.view = 'new';
      render();
      return;
    }
    await handleLocation();
  } catch (error) {
    app.replaceChildren(
      h(
        'div',
        { class: 'app-shell' },
        h(
          'main',
          { class: 'main' },
          h(
            'section',
            { class: 'panel' },
            h('h1', { text: '模型测试无法启动' }),
            h('p', { class: 'form-error', text: error.message }),
            h('button', { class: 'button button-primary', type: 'button', text: '重试', onclick: () => window.location.reload() }),
          ),
        ),
      ),
    );
  }
}

void init();
