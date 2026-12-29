(function () {
  'use strict';

  var API_BASE = '/v0/management/plugins/cpa-codex-pace';
  var PLUGIN_ID = 'cpa-codex-pace';
  var THEME_STORE = 'cpa-codex-pace-theme';
  var LANG_STORE = 'cpa-codex-pace-language';
  var POLL_MS = 10000;
  var PAGE_SIZE = 20;

  var CONFIG_KEYS = ['mode', 'refreshMinutes', 'idleMinutes', 'ttlMinutes', 'resetDelaySeconds', 'concurrency', 'activeMinutes', 'startupRefresh', 'protect', 'threshold', 'minimumHours', 'tiePercent', 'retentionDays', 'samplePercent', 'maxRecords'];
  var DEFAULTS = {
    mode: 'observe', refreshMinutes: 30, idleMinutes: 120, ttlMinutes: 120, resetDelaySeconds: 60,
    concurrency: 1, activeMinutes: 30, startupRefresh: false, protect: true, threshold: 10,
    minimumHours: 0.5, tiePercent: 2, retentionDays: 30, samplePercent: 100, maxRecords: 5000
  };
  var FIELD_DEFS = [
    { key: 'refreshMinutes', group: 'refresh', kind: 'int', min: 1, max: 10080, unit: 'minutes' },
    { key: 'idleMinutes', group: 'refresh', kind: 'int', min: 1, max: 10080, unit: 'minutes' },
    { key: 'ttlMinutes', group: 'refresh', kind: 'int', min: 1, max: 10080, unit: 'minutes' },
    { key: 'resetDelaySeconds', group: 'refresh', kind: 'int', min: 0, max: 86400, unit: 'seconds' },
    { key: 'concurrency', group: 'refresh', kind: 'int', min: 1, max: 16, unit: 'accounts' },
    { key: 'activeMinutes', group: 'refresh', kind: 'int', min: 1, max: 10080, unit: 'minutes' },
    { key: 'protect', group: 'schedule', kind: 'bool' },
    { key: 'threshold', group: 'schedule', kind: 'float', min: 0, max: 100, unit: 'percent' },
    { key: 'minimumHours', group: 'schedule', kind: 'float', min: 0.01, max: 168, unit: 'hours' },
    { key: 'tiePercent', group: 'schedule', kind: 'float', min: 0, max: 100, unit: 'percent' },
    { key: 'retentionDays', group: 'records', kind: 'int', min: 1, max: 365, unit: 'days' },
    { key: 'samplePercent', group: 'records', kind: 'int', min: 0, max: 100, unit: 'percent' },
    { key: 'maxRecords', group: 'records', kind: 'int', min: 1, max: 100000, unit: 'records' }
  ];
  var FIELD_BY_KEY = {};
  FIELD_DEFS.forEach(function (f) { FIELD_BY_KEY[f.key] = f; });

  var I18N = {
    zh: {
      appName: 'Codex 额度调度',
      skip: '跳到主要内容',
      navOverview: '概览',
      navAccounts: '账号',
      navHistory: '记录',
      navSettings: '设置',
      switchLang: '切换语言',
      switchTheme: '切换主题',
      syncOk: '已同步',
      syncStale: '同步延迟',
      boot: '正在读取调度状态…',
      retry: '重试',
      close: '关闭',
      fatalAuthMissingTitle: '需要管理密钥',
      fatalAuthMissingDesc: '在 CPAMC 登录时勾选“记住密码”，或在下面输入管理密钥。',
      fatalAuthInvalidTitle: '管理密钥已失效',
      fatalAuthInvalidDesc: '请重新登录 CPAMC，或在下面输入管理密钥。',
      fatalForbiddenTitle: '没有管理访问权限',
      fatalForbiddenDesc: '当前 CPAMC 管理凭据无权访问 Codex Pace 接口。请检查 CPA 的管理鉴权配置。',
      fatalNotFoundTitle: '插件还没准备好',
      fatalNotFoundDesc: '请确认插件已启用，且版本与 CPA 匹配。',
      fatalNetworkTitle: '无法连接 CPA',
      fatalNetworkDesc: '请检查 CPA 是否在运行，以及网络是否正常。',
      fatalTimeoutTitle: '请求超时',
      fatalTimeoutDesc: 'CPA 在预期时间内没有响应，请稍后重试。',
      fatalBadResponseTitle: '响应格式异常',
      fatalBadResponseDesc: 'CPA 返回了无法识别的数据。请确认插件版本与 CPA 版本匹配。',
      fatalGenericTitle: '无法读取调度状态',
      fatalGenericDesc: '加载 Codex Pace 状态时发生错误。请稍后重试。',
      fatalAuthNote: '密钥只在当前页面使用，不会保存。',
      globalErrorTitle: '同步中断',
      globalErrorStale: '当前显示的是上次成功同步的数据。',
      errAuthMissing: '未找到 CPAMC 管理凭据，请登录并勾选“记住密码”后重试。',
      errAuthInvalid: '管理凭据已失效，请重新登录 CPAMC。',
      errForbidden: '当前凭据没有管理访问权限。',
      errNotFound: '调度管理接口不可用。',
      errNetwork: '无法连接 CPA，请检查服务与网络。',
      errTimeout: '请求超时，请稍后重试。',
      errBadResponse: 'CPA 返回了无法识别的响应。',
      errServerNoDetail: '请求失败，请稍后重试。',
      errServerDetail: '请求失败：{detail}',
      refreshAll: '刷新额度',
      refreshSelected: '刷新所选 ({n})',
      refreshOne: '刷新额度',
      refreshSuccess: '已提交额度刷新请求',
      refreshFailed: '额度刷新请求失败',
      summaryStrategy: 'CPA 选号方式',
      summaryAffinity: '会话亲和',
      modeNative: '关闭',
      modeObserve: '只观察',
      modePace: '智能调度',
      modeUnknown: '未知模式',
      modeNativeDesc: '完全由 CPA 选号',
      modeObserveDesc: '只给建议，不影响选号',
      modePaceDesc: '优先用掉快要重置的额度',
      strategyRR: '轮询',
      strategyFill: '优先填充',
      strategyWeighted: '加权轮询',
      strategyUnknown: '未知策略',
      affinityOn: '已开启',
      affinityOff: '未开启',
      affinityUnknown: '未知',
      rtNativeDesc: '所有请求都由 CPA 选号。',
      rtObserveDesc: '只给建议，请求仍由 CPA 选号。',
      rtPaceDesc: '优先使用快要重置的额度。',
      rtAdvisorPace: '智能调度中',
      rtAdvisorPaceDesc: '新会话由 Pace 推荐账号，已有会话保持不变。',
      rtAdvisorObserveDesc: '只为新会话给出建议，不影响选号。',
      rtYield: '暂由 CPA 选号',
      rtObserve: '正在观察',
      rtPace: '智能调度中',
      rtNoEffect: '当前未生效',
      rtUnknown: '状态未知',
      rtSchedulerAffinityOnPace: 'CPA 开启了会话亲和，需要把插件的 role 改为 advisor 才能调度。',
      rtSchedulerAffinityOnObserve: 'CPA 开启了会话亲和，正式启用前需要把插件的 role 改为 advisor。',
      rtSchedulerAffinityUnknownPace: '还不确定 CPA 是否开启了会话亲和，收到请求后会自动判断。',
      rtSchedulerAffinityUnknownObserve: '还不确定 CPA 是否开启了会话亲和，收到请求后会自动判断。',
      rtAdvisorNoAffinity: 'CPA 没有开启会话亲和，请把插件的 role 改为 scheduler。',
      rtAdvisorNoAffinityObserve: 'CPA 没有开启会话亲和，请把插件的 role 改为 scheduler。',
      rtUnknownDesc: '无法识别插件的 role，请求由 CPA 选号。',
      storageErrorTitle: '数据无法保存',
      storageErrorDesc: '当前额度仍可查看，但设置和记录可能丢失。请检查数据目录是否可写。',
      refreshDisabledTitle: '主动刷新未开启',
      refreshDisabledDesc: '额度只会随业务请求更新。要主动查询，请为 CPA 配置 PACE_MANAGEMENT_KEY_FILE。',
      droppedText: '{n} 条记录未保存',
      statAvailable: '可用账号',
      statExhausted: '已耗尽',
      statStale: '数据不准',
      statReset: '即将重置',
      trendTitle: '周额度趋势',
      trendDesc: '各账号剩余周额度的每小时平均值，不是总和。',
      trendEmpty: '数据还不够画趋势',
      trendAria: '额度趋势图，共 {n} 个数据点',
      trendPoint: '数据点 {i} / {n}',
      trendLatest: '最近一次：剩余 {pct}',
      distributionTitle: '账号使用分布',
      distributionDesc: '已记录的实际调用次数，不含只有推荐的记录。',
      distributionEmpty: '还没有调用记录',
      distributionCount: '{n} 次',
      distributionUnknown: '未知账号',
      recentTitle: '最近调度',
      recentDesc: '只记录调度信息，不保存请求内容、提示词或令牌。',
      viewAll: '全部记录',
      recentEmpty: '还没有调度记录',
      recentEmptyHint: '有 Codex 请求经过后会显示在这里。',
      recentCandidates: '{n} 个候选，优先级 {p}',
      searchAccounts: '搜索账号',
      filterStatusAria: '按状态筛选',
      filterTierAria: '按优先级筛选',
      statusAll: '全部状态',
      statusAvailable: '可用',
      filterTierAll: '全部优先级',
      tierOption: '优先级 {p}',
      displayCount: '{shown} / {total}',
      scrollHint: '左右滑动查看更多',
      detailsFor: '查看 {name} 的详情',
      refreshOneAria: '刷新 {name} 的额度',
      selectAccountAria: '选择 {name}',
      selectAllAria: '选择当前列表全部账号',
      emptyFilteredTitle: '没有匹配的账号',
      clearFilters: '清除筛选',
      emptyAccountsTitle: '还没有 Codex 账号',
      emptyAccountsText: '在 CPA 添加认证文件后会自动出现。',
      retryLoad: '重新加载',
      refreshDrawer: '刷新额度',
      drawerMissingTitle: '这个账号已不存在',
      windowShortLabel: '5 小时额度',
      windowLongLabel: '周额度',
      noData: '暂无数据',
      windowUnknownNote: '没有数据不代表已用完，可以刷新试试。',
      windowEnded: '窗口重置时间已过',
      windowUnknownReset: '重置时间未知',
      windowResetsIn: '距重置 {duration}',
      drawerBaseFormula: '{remaining}% ÷ {hours} 小时',
      drawerScoreDiff: '5 小时额度偏低等保护会降低排序。',
      drawerScoreUnavailable: '缺少周额度数据，暂时不能排序。',
      factConfidence: '可信度',
      factUpdated: '更新时间',
      factNextRefresh: '下次刷新',
      factFailure: '上次刷新失败',
      factSelected: '实际使用',
      factKey: '内部标识',
      noneRecorded: '暂无说明',
      selectedCount: '{n} 次',
      confidenceHigh: '高',
      confidenceMedium: '中',
      confidenceLow: '低',
      confidenceUnknown: '未知',
      drawerHistoryTitle: '额度变化',
      drawerHistoryLoading: '正在读取额度历史…',
      drawerHistoryEmpty: '还没有历史数据',
      drawerHistoryError: '无法加载额度历史',
      searchHistory: '搜索模型、账号或原因',
      filterOutcomeAria: '按调度结果筛选',
      outcomeAll: '全部结果',
      outcomeObserve: '只观察',
      outcomePace: '智能调度',
      outcomeFallback: '交还 CPA',
      outcomeAffinity: '因会话亲和让行',
      outcomeNative: '关闭',
      historyCount: '共 {n} 条',
      historyEmptyTitle: '没有匹配的记录',
      historyScrollHint: '左右滑动查看更多',
      fallbackGeneric: '已回退 CPA 原生调度',
      pageInfo: '第 {from}–{to} 条，共 {total} 条',
      pageNumber: '第 {page} / {pages} 页',
      prevPage: '上一页',
      nextPage: '下一页',
      save: '保存',
      saving: '正在保存…',
      discard: '放弃更改',
      allSaved: '所有更改已保存',
      unsaved: '有未保存的更改',
      invalidSummary: '请检查标红的输入项',
      savingSummary: '正在保存更改…',
      saveSuccess: '设置已保存',
      secMode: '工作模式',
      secRefresh: '刷新',
      secSchedule: '排序',
      secRecord: '记录',
      fieldRefreshMinutes: '刷新间隔',
      helpRefreshMinutes: '有请求时，多久查询一次额度。',
      fieldIdleMinutes: '空闲时间隔',
      helpIdleMinutes: '没有请求时，多久查询一次额度。',
      fieldTtlMinutes: '数据有效期',
      helpTtlMinutes: '超过后不再用于调度。不要短于空闲时间隔，否则数据会经常过期。',
      fieldResetDelaySeconds: '重置后等待',
      helpResetDelaySeconds: '额度重置后，等多久再去确认。',
      fieldConcurrency: '同时刷新',
      helpConcurrency: '一次最多查询几个账号。',
      fieldActiveMinutes: '多久算空闲',
      helpActiveMinutes: '超过这么久没有请求，就按空闲间隔刷新。',
      fieldStartupRefresh: '启动后刷新一次',
      helpStartupRefresh: 'CPA 重启后马上更新所有账号',
      fieldProtect: '保护 5 小时额度',
      helpProtect: '快用完时少用这个账号',
      fieldThreshold: '低于',
      helpThreshold: '5 小时额度低于这个比例时开始保护。',
      fieldMinimumHours: '最短重置时间',
      helpMinimumHours: '避免快重置的账号分数过高。通常不用改。',
      fieldTiePercent: '同分范围',
      helpTiePercent: '分数相差不到这个比例时轮流使用。',
      fieldRetentionDays: '保留时间',
      helpRetentionDays: '更早的记录会自动删除。',
      fieldSamplePercent: '记录比例',
      helpSamplePercent: '请求很多时可以调低，不影响调度。',
      fieldMaxRecords: '最多保留',
      helpMaxRecords: '超出后先删除最早的记录。',
      unitMinutes: '分钟',
      unitSeconds: '秒',
      unitAccounts: '个',
      unitPercent: '%',
      unitHours: '小时',
      unitDays: '天',
      unitRecords: '条',
      clearTitle: '清空记录',
      clearText: '删除调度记录和额度趋势，不影响设置和当前额度。',
      clearButton: '清空',
      clearSuccess: '记录已清空',
      clearFailed: '清理历史失败',
      confirmCancel: '取消',
      clearConfirmTitle: '清空所有记录？',
      clearConfirmMessage: '调度记录和额度趋势会被删除，无法恢复。',
      clearConfirmAction: '清空',
      errNumber: '请输入数值。',
      errInteger: '请输入整数。',
      errRange: '请输入 {min}–{max} 之间的数值。',
      resetDue: '等待新额度',
      resetDueTitle: '重置时间已过，等待新窗口证据',
      resetIn: '{duration}后',
      inDuration: '{duration}后',
      justNow: '刚刚',
      minutesAgo: '{n} 分钟前',
      hoursAgo: '{n} 小时前',
      daysAgo: '{n} 天前',
      dueSoon: '即将刷新',
      dueNow: '已到刷新时间',
      durationUnderMinute: '不到 1 分钟',
      durationDays: '{d} 天 {h} 小时',
      durationHours: '{h} 小时 {m} 分钟',
      durationMinutes: '{m} 分钟',
      statusFresh: '正常',
      statusAging: '稍旧',
      statusStale: '已过期',
      statusUnknown: '无数据',
      statusExhaustedShort: '5 小时额度用完',
      statusExhaustedLong: '周额度用完',
      statusCooldown: '冷却中',
      statusDisabled: '已停用',
      statusRefreshFailed: '刷新失败',
      srcResponse: '业务响应',
      srcBackground: '后台刷新',
      srcManual: '手动刷新',
      srcCache: '本地缓存',
      srcHost: 'CPA 宿主',
      srcUnknown: '未知来源',
      rHighestPace: '最先推荐',
      rTieRotation: '分数接近，轮流使用',
      rShortProtected: '5 小时额度偏低，少用',
      rLowerPriority: '优先级较低',
      rExhaustedShort: '等待 5 小时额度重置',
      rExhaustedLong: '等待周额度重置',
      rCooldown: '冷却中',
      rDisabled: '已停用',
      rUnknownData: '还没有额度数据',
      rStaleData: '额度数据已过期',
      rRefreshFailed: '沿用上次数据',
      rSelected: '已选用',
      rNotSelected: '有更合适的账号',
      eNative: 'Pace 已关闭',
      eObserve: '只观察',
      eSessionAffinity: '会话亲和，由 CPA 选号',
      ePinned: '请求指定了账号',
      eSingleCandidate: '只有一个可用账号',
      eNoCandidate: '没有可用账号',
      eAllExhausted: '额度都已用完，由 CPA 选号',
      eUncertain: '额度数据不足，由 CPA 选号',
      ePluginError: 'Pace 出错，由 CPA 选号',
      eTied: '分数接近，轮流使用',
      eModePace: '按推荐顺序选用',
      eFallback: '由 CPA 选号',
      tipStrategy: 'Pace 不接管时，CPA 按这个方式选账号。',
      tipAffinity: '开启后，同一会话会固定使用同一个账号。这是 CPA 的功能，Pace 不会改动已有会话。',
      changeMode: '切换模式',
      tipObserve: '适合刚装好的时候。先跑一两天，在“记录”里看看推荐是否合理。',
      tipPace: '只在 CPA 优先级最高的可用账号里挑选，不会越级。额度数据不全时自动交还给 CPA。',
      tipNative: 'Pace 不再参与选号，也不给建议。账号、优先级和其他设置都不变。',
      rtRosterStale: '账号列表还没同步，稍后会自动恢复。',
      rtWaiting: '等待第一个新会话',
      rtWaitingDesc: '收到新会话后就能确认是否生效。',
      droppedTip: '因采样比例、写入繁忙或存储问题没有保存，不影响选号。',
      tipAvailable: '没有耗尽、冷却或停用的账号。',
      tipExhausted: '5 小时额度用完 {short} 个，周额度用完 {long} 个。重置后自动恢复。',
      tipStale: '过期 {stale} 个，未知 {unknown} 个，刷新失败 {failed} 个。数据不准时由 CPA 选号。',
      tipReset: '1 小时内有额度窗口重置的账号。',
      colTime: '时间',
      colModel: '模型',
      colAccount: '账号',
      colMode: '模式',
      colReason: '原因',
      colLatency: '耗时',
      tipEventAccount: '实际使用的账号。CPA 没有回传时，显示 Pace 推荐的账号。',
      tipLatency: 'Pace 做决定花的时间，不是请求耗时。',
      eventOnlyRecommended: '仅推荐',
      eventRecommended: '推荐的是 {name}',
      colRank: '推荐顺序',
      tipRank: '剩余周额度 ÷ 距重置小时数，分数越高越先用。例：剩 30%、2 小时后重置，得 15 分。小时数最少按 {min} 计算。',
      colStatus: '状态',
      tipStatus: '下方小字是被推荐或跳过的原因。',
      colPriority: '优先级',
      tipPriority: '来自 CPA 认证文件，这里不能修改。始终先用优先级高的账号。',
      tipShort: '剩余比例。快用完时会少用这个账号。',
      tipLong: '剩余比例，推荐顺序主要看它。',
      resetShort: '{duration}重置',
      moreInfo: '更多信息',
      tipConfidence: '数据越新越可信。过期后不再用于调度。',
      secQuota: '额度',
      frequency: '刷新频率',
      tipFrequency: '省查询：每 60 分钟；均衡：每 30 分钟；勤刷新：每 10 分钟。空闲时会自动放慢。',
      freqEco: '省查询',
      freqBalanced: '均衡（推荐）',
      freqFast: '勤刷新',
      freqCustom: '自定义',
      advanced: '高级设置',
      secScenario: '常见情况',
      tipScenario: '点“套用”只会填好上面的选项，保存后才生效。',
      sceneNew: '刚装好，不确定靠不靠谱',
      sceneNewDo: '用“只观察”跑一两天',
      sceneReady: '推荐看着合理，想正式用',
      sceneReadyDo: '切换到“智能调度”',
      sceneWaste: '总有额度没用完就重置',
      sceneWasteDo: '智能调度 + 勤刷新',
      sceneMany: '账号很多，想少查几次',
      sceneManyDo: '刷新频率用“省查询”',
      sceneAffinity: 'CPA 开启了会话亲和',
      sceneAffinityDo: '把插件的 role 改为 advisor',
      sceneTrouble: '选号不对劲，先停掉',
      sceneTroubleDo: '关闭 Pace，全部交给 CPA',
      tipRole: '在 CPAMC 的 插件 → Codex Pace → 设置 里修改 role，这里不能改。',
      apply: '套用',
      applied: '已选用',
      scenarioFilled: '已填好，保存后生效'
    },
    en: {
      appName: 'Codex Pace',
      skip: 'Skip to main content',
      navOverview: 'Overview',
      navAccounts: 'Accounts',
      navHistory: 'History',
      navSettings: 'Settings',
      switchLang: 'Switch language',
      switchTheme: 'Switch color theme',
      syncOk: 'Synced',
      syncStale: 'Sync delayed',
      boot: 'Reading scheduling state…',
      retry: 'Retry',
      close: 'Close',
      fatalAuthMissingTitle: 'Management key required',
      fatalAuthMissingDesc: 'Sign in to CPAMC with “Remember password”, or enter the management key below.',
      fatalAuthInvalidTitle: 'Management key expired',
      fatalAuthInvalidDesc: 'Sign in to CPAMC again, or enter the management key below.',
      fatalForbiddenTitle: 'Management access denied',
      fatalForbiddenDesc: 'The current CPAMC management credentials cannot access the Codex Pace API. Check the CPA management authentication configuration.',
      fatalNotFoundTitle: 'Plugin not ready',
      fatalNotFoundDesc: 'Check that the plugin is enabled and matches your CPA version.',
      fatalNetworkTitle: 'Cannot reach CPA',
      fatalNetworkDesc: 'Check that CPA is running and reachable.',
      fatalTimeoutTitle: 'Request timed out',
      fatalTimeoutDesc: 'CPA did not respond in time. Try again shortly.',
      fatalBadResponseTitle: 'Unexpected response',
      fatalBadResponseDesc: 'CPA returned data that could not be read. Make sure the plugin and CPA versions match.',
      fatalGenericTitle: 'Unable to read scheduling state',
      fatalGenericDesc: 'An error occurred while loading Codex Pace state. Try again shortly.',
      fatalAuthNote: 'The key is used on this page only and never saved.',
      globalErrorTitle: 'Sync interrupted',
      globalErrorStale: 'Showing data from the last successful sync.',
      errAuthMissing: 'No CPAMC management credential found. Sign in with “Remember password” enabled, then retry.',
      errAuthInvalid: 'Management credentials expired. Sign in to CPAMC again.',
      errForbidden: 'These credentials do not have management access.',
      errNotFound: 'The scheduling management API is unavailable.',
      errNetwork: 'Cannot reach CPA. Check the server and network.',
      errTimeout: 'The request timed out. Try again shortly.',
      errBadResponse: 'CPA returned an unreadable response.',
      errServerNoDetail: 'The request failed. Try again shortly.',
      errServerDetail: 'Request failed: {detail}',
      refreshAll: 'Refresh quotas',
      refreshSelected: 'Refresh selected ({n})',
      refreshOne: 'Refresh quota',
      refreshSuccess: 'Quota refresh requested',
      refreshFailed: 'Quota refresh request failed',
      summaryStrategy: 'CPA routing',
      summaryAffinity: 'Session affinity',
      modeNative: 'Off',
      modeObserve: 'Observe',
      modePace: 'Smart routing',
      modeUnknown: 'Unknown mode',
      modeNativeDesc: 'CPA picks every account',
      modeObserveDesc: 'Suggests only, changes nothing',
      modePaceDesc: 'Uses quota that resets soon first',
      strategyRR: 'Round-robin',
      strategyFill: 'Fill-first',
      strategyWeighted: 'Weighted round-robin',
      strategyUnknown: 'Unknown strategy',
      affinityOn: 'Enabled',
      affinityOff: 'Disabled',
      affinityUnknown: 'Unknown',
      rtNativeDesc: 'CPA picks the account for every request.',
      rtObserveDesc: 'Suggestions only. CPA still picks the account.',
      rtPaceDesc: 'Quota that resets soon is used first.',
      rtAdvisorPace: 'Smart routing on',
      rtAdvisorPaceDesc: 'Pace advises new sessions. Existing sessions stay put.',
      rtAdvisorObserveDesc: 'Suggests accounts for new sessions without changing routing.',
      rtYield: 'CPA is routing for now',
      rtObserve: 'Observing',
      rtPace: 'Smart routing on',
      rtNoEffect: 'Not in effect',
      rtUnknown: 'Unknown state',
      rtSchedulerAffinityOnPace: 'Session affinity is on. Set the plugin role to advisor to enable routing.',
      rtSchedulerAffinityOnObserve: 'Session affinity is on. Set the plugin role to advisor before enabling routing.',
      rtSchedulerAffinityUnknownPace: 'Session affinity is not known yet. It is detected once requests arrive.',
      rtSchedulerAffinityUnknownObserve: 'Session affinity is not known yet. It is detected once requests arrive.',
      rtAdvisorNoAffinity: 'Session affinity is off. Set the plugin role to scheduler.',
      rtAdvisorNoAffinityObserve: 'Session affinity is off. Set the plugin role to scheduler.',
      rtUnknownDesc: 'Unrecognized plugin role. CPA routes requests.',
      storageErrorTitle: 'Data cannot be saved',
      storageErrorDesc: 'Current quotas remain visible, but settings and history may be lost. Check that the data directory is writable.',
      refreshDisabledTitle: 'Active refresh is off',
      refreshDisabledDesc: 'Quotas update only with business traffic. To query actively, configure PACE_MANAGEMENT_KEY_FILE for CPA.',
      droppedText: '{n} records not kept',
      statAvailable: 'Available',
      statExhausted: 'Exhausted',
      statStale: 'Outdated data',
      statReset: 'Resetting soon',
      trendTitle: 'Weekly quota trend',
      trendDesc: 'Hourly average of weekly quota left across accounts, not a sum.',
      trendEmpty: 'Not enough data for a trend yet',
      trendAria: 'Quota trend chart with {n} data points',
      trendPoint: 'Data point {i} / {n}',
      trendLatest: 'Latest: {pct} left',
      distributionTitle: 'Account usage',
      distributionDesc: 'Recorded actual calls. Suggestions are not counted.',
      distributionEmpty: 'No calls recorded yet',
      distributionCount: '{n} calls',
      distributionUnknown: 'Unknown account',
      recentTitle: 'Recent activity',
      recentDesc: 'Only routing details are recorded, never request content, prompts or tokens.',
      viewAll: 'View all',
      recentEmpty: 'No activity yet',
      recentEmptyHint: 'Codex requests will show up here.',
      recentCandidates: '{n} candidates at priority {p}',
      searchAccounts: 'Search accounts',
      filterStatusAria: 'Filter by status',
      filterTierAria: 'Filter by priority',
      statusAll: 'All statuses',
      statusAvailable: 'Available',
      filterTierAll: 'All priorities',
      tierOption: 'Priority {p}',
      displayCount: '{shown} / {total}',
      scrollHint: 'Swipe to see more',
      detailsFor: 'View details for {name}',
      refreshOneAria: 'Refresh quota for {name}',
      selectAccountAria: 'Select {name}',
      selectAllAria: 'Select all visible accounts',
      emptyFilteredTitle: 'No accounts match',
      clearFilters: 'Clear filters',
      emptyAccountsTitle: 'No Codex accounts yet',
      emptyAccountsText: 'They appear once you add auth files in CPA.',
      retryLoad: 'Reload',
      refreshDrawer: 'Refresh quota',
      drawerMissingTitle: 'This account no longer exists',
      windowShortLabel: '5h quota',
      windowLongLabel: 'Weekly quota',
      noData: 'No data',
      windowUnknownNote: 'No data does not mean exhausted. Try refreshing.',
      windowEnded: 'Reset time has passed',
      windowUnknownReset: 'Reset time unknown',
      windowResetsIn: 'Resets in {duration}',
      drawerBaseFormula: '{remaining}% ÷ {hours} h',
      drawerScoreDiff: 'Protections such as low 5h quota lower the ranking.',
      drawerScoreUnavailable: 'Weekly quota data is missing, so it cannot be ranked yet.',
      factConfidence: 'Confidence',
      factUpdated: 'Updated',
      factNextRefresh: 'Next refresh',
      factFailure: 'Last refresh failed',
      factSelected: 'Used',
      factKey: 'Internal ID',
      noneRecorded: 'No details',
      selectedCount: '{n} runs',
      confidenceHigh: 'High',
      confidenceMedium: 'Medium',
      confidenceLow: 'Low',
      confidenceUnknown: 'Unknown',
      drawerHistoryTitle: 'Quota history',
      drawerHistoryLoading: 'Loading quota history…',
      drawerHistoryEmpty: 'No history yet',
      drawerHistoryError: 'Could not load quota history',
      searchHistory: 'Search model, account or reason',
      filterOutcomeAria: 'Filter by outcome',
      outcomeAll: 'All results',
      outcomeObserve: 'Observe',
      outcomePace: 'Smart routing',
      outcomeFallback: 'Returned to CPA',
      outcomeAffinity: 'Yielded to affinity',
      outcomeNative: 'Off',
      historyCount: '{n} records',
      historyEmptyTitle: 'No matching records',
      historyScrollHint: 'Swipe to see more',
      fallbackGeneric: 'Fell back to CPA native scheduling',
      pageInfo: '{from}–{to} of {total}',
      pageNumber: 'Page {page} of {pages}',
      prevPage: 'Previous',
      nextPage: 'Next',
      save: 'Save',
      saving: 'Saving…',
      discard: 'Discard',
      allSaved: 'All changes saved',
      unsaved: 'Unsaved changes',
      invalidSummary: 'Check the highlighted fields',
      savingSummary: 'Saving changes…',
      saveSuccess: 'Settings saved',
      secMode: 'Mode',
      secRefresh: 'Refresh',
      secSchedule: 'Ranking',
      secRecord: 'Records',
      fieldRefreshMinutes: 'Refresh interval',
      helpRefreshMinutes: 'How often to query quota while there is traffic.',
      fieldIdleMinutes: 'Idle interval',
      helpIdleMinutes: 'How often to query quota without traffic.',
      fieldTtlMinutes: 'Data validity',
      helpTtlMinutes: 'Older data is not used for routing. Keep it no shorter than the idle interval.',
      fieldResetDelaySeconds: 'Wait after reset',
      helpResetDelaySeconds: 'How long to wait before confirming a reset.',
      fieldConcurrency: 'Parallel refreshes',
      helpConcurrency: 'Accounts queried at the same time.',
      fieldActiveMinutes: 'Idle after',
      helpActiveMinutes: 'Switches to the idle interval after this long without requests.',
      fieldStartupRefresh: 'Refresh on startup',
      helpStartupRefresh: 'Update every account right after CPA restarts',
      fieldProtect: 'Protect 5h quota',
      helpProtect: 'Use an account less when it runs low',
      fieldThreshold: 'Below',
      helpThreshold: 'Protection starts below this share of 5h quota.',
      fieldMinimumHours: 'Minimum hours',
      helpMinimumHours: 'Stops accounts about to reset from scoring too high. Rarely needs changing.',
      fieldTiePercent: 'Tie range',
      helpTiePercent: 'Accounts within this score gap take turns.',
      fieldRetentionDays: 'Keep for',
      helpRetentionDays: 'Older records are deleted automatically.',
      fieldSamplePercent: 'Sampling',
      helpSamplePercent: 'Lower it under heavy traffic. Routing is not affected.',
      fieldMaxRecords: 'Keep at most',
      helpMaxRecords: 'The oldest records are removed first.',
      unitMinutes: 'min',
      unitSeconds: 'sec',
      unitAccounts: 'accounts',
      unitPercent: '%',
      unitHours: 'h',
      unitDays: 'days',
      unitRecords: 'records',
      clearTitle: 'Clear history',
      clearText: 'Deletes activity and quota trends. Settings and current quotas stay.',
      clearButton: 'Clear',
      clearSuccess: 'History cleared',
      clearFailed: 'Could not clear history',
      confirmCancel: 'Cancel',
      clearConfirmTitle: 'Clear all history?',
      clearConfirmMessage: 'Activity and quota trends will be deleted. This cannot be undone.',
      clearConfirmAction: 'Clear',
      errNumber: 'Enter a number.',
      errInteger: 'Enter a whole number.',
      errRange: 'Enter a value from {min} to {max}.',
      resetDue: 'Awaiting new quota',
      resetDueTitle: 'Reset time has passed; waiting for new-window evidence',
      resetIn: 'in {duration}',
      inDuration: 'in {duration}',
      justNow: 'Just now',
      minutesAgo: '{n} min ago',
      hoursAgo: '{n} h ago',
      daysAgo: '{n} d ago',
      dueSoon: 'Due shortly',
      dueNow: 'Due now',
      durationUnderMinute: '<1 min',
      durationDays: '{d} d {h} h',
      durationHours: '{h} h {m} min',
      durationMinutes: '{m} min',
      statusFresh: 'OK',
      statusAging: 'Aging',
      statusStale: 'Outdated',
      statusUnknown: 'No data',
      statusExhaustedShort: '5h exhausted',
      statusExhaustedLong: 'Weekly exhausted',
      statusCooldown: 'Cooling down',
      statusDisabled: 'Disabled',
      statusRefreshFailed: 'Refresh failed',
      srcResponse: 'Business response',
      srcBackground: 'Background refresh',
      srcManual: 'Manual refresh',
      srcCache: 'Local cache',
      srcHost: 'CPA host',
      srcUnknown: 'Unknown source',
      rHighestPace: 'Suggested first',
      rTieRotation: 'Similar score, taking turns',
      rShortProtected: '5h quota is low, used less',
      rLowerPriority: 'Lower priority',
      rExhaustedShort: 'Waiting for 5h reset',
      rExhaustedLong: 'Waiting for weekly reset',
      rCooldown: 'Cooling down',
      rDisabled: 'Disabled',
      rUnknownData: 'No quota data yet',
      rStaleData: 'Quota data expired',
      rRefreshFailed: 'Using previous data',
      rSelected: 'Selected',
      rNotSelected: 'A better account is available',
      eNative: 'Pace is off',
      eObserve: 'Observe only',
      eSessionAffinity: 'Session affinity, CPA picks',
      ePinned: 'Account set by request',
      eSingleCandidate: 'Only one account available',
      eNoCandidate: 'No account available',
      eAllExhausted: 'All exhausted, CPA picks',
      eUncertain: 'Not enough data, CPA picks',
      ePluginError: 'Pace error, CPA picks',
      eTied: 'Similar score, taking turns',
      eModePace: 'Picked by rank',
      eFallback: 'CPA picks',
      tipStrategy: 'How CPA picks accounts when Pace is not in control.',
      tipAffinity: 'Keeps a session on the same account. This belongs to CPA; Pace never moves existing sessions.',
      changeMode: 'Change mode',
      tipObserve: 'Best right after installing. Run it for a day or two, then check the suggestions in History.',
      tipPace: 'Only picks among available accounts with the highest CPA priority. Falls back to CPA when quota data is incomplete.',
      tipNative: 'Pace stops picking and suggesting. Accounts, priorities and other settings stay as they are.',
      rtRosterStale: 'The account list is not synced yet. This recovers by itself.',
      rtWaiting: 'Waiting for a new session',
      rtWaitingDesc: 'Confirmed once a new session arrives.',
      droppedTip: 'Skipped because of sampling, write pressure or storage issues. Routing is not affected.',
      tipAvailable: 'Accounts that are not exhausted, cooling down or disabled.',
      tipExhausted: '{short} out of 5h quota, {long} out of weekly quota. They recover after reset.',
      tipStale: '{stale} stale, {unknown} unknown, {failed} failed to refresh. CPA routes when data is unreliable.',
      tipReset: 'Accounts with a quota window resetting within an hour.',
      colTime: 'Time',
      colModel: 'Model',
      colAccount: 'Account',
      colMode: 'Mode',
      colReason: 'Reason',
      colLatency: 'Latency',
      tipEventAccount: 'The account actually used. Shows the suggested one when CPA does not report it.',
      tipLatency: 'Time Pace took to decide, not the request duration.',
      eventOnlyRecommended: 'Suggested only',
      eventRecommended: 'Suggested {name}',
      colRank: 'Rank',
      tipRank: 'Weekly quota left ÷ hours to reset. Higher goes first. Example: 30% left with 2 hours to go scores 15. Hours never count below {min}.',
      colStatus: 'Status',
      tipStatus: 'The small text says why it was suggested or skipped.',
      colPriority: 'Priority',
      tipPriority: 'Set in the CPA auth file and read-only here. Higher priority always goes first.',
      tipShort: 'Quota left. The account is used less when this runs low.',
      tipLong: 'Quota left. This drives the ranking.',
      resetShort: 'resets {duration}',
      moreInfo: 'More',
      tipConfidence: 'Fresher data is more reliable. Expired data is not used for routing.',
      secQuota: 'Quota',
      frequency: 'Refresh frequency',
      tipFrequency: 'Light: every 60 min. Balanced: every 30 min. Frequent: every 10 min. Slows down when idle.',
      freqEco: 'Light',
      freqBalanced: 'Balanced (recommended)',
      freqFast: 'Frequent',
      freqCustom: 'Custom',
      advanced: 'Advanced',
      secScenario: 'Common situations',
      tipScenario: 'Apply only fills in the options above. Nothing changes until you save.',
      sceneNew: 'Just installed',
      sceneNewDo: 'Observe for a day or two',
      sceneReady: 'Suggestions look right',
      sceneReadyDo: 'Switch to Smart routing',
      sceneWaste: 'Quota resets unused',
      sceneWasteDo: 'Smart routing with frequent refresh',
      sceneMany: 'Many accounts, fewer queries',
      sceneManyDo: 'Use the Light frequency',
      sceneAffinity: 'CPA session affinity is on',
      sceneAffinityDo: 'Set the plugin role to advisor',
      sceneTrouble: 'Routing looks wrong',
      sceneTroubleDo: 'Turn Pace off and let CPA route',
      tipRole: 'Change role under Plugins → Codex Pace → Settings in CPAMC. It cannot be changed here.',
      apply: 'Apply',
      applied: 'In use',
      scenarioFilled: 'Filled in. Save to apply.'
    }
  };

  function T(key, vars) {
    var table = I18N[state.ui.lang] || I18N.zh;
    var raw = table[key];
    if (raw == null) raw = I18N.zh[key];
    if (raw == null) return key;
    if (!vars) return raw;
    return raw.replace(/\{(\w+)\}/g, function (_, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : '{' + name + '}';
    });
  }

  var ICONS = {
    overview: '<path d="M4 4h6v7H4zM14 4h6v4h-6zM4 15h6v5H4zM14 12h6v8h-6z"/>',
    accounts: '<path d="M16 20v-1.6a3.4 3.4 0 0 0-3.4-3.4H6.4A3.4 3.4 0 0 0 3 18.4V20"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M19 8v6M16 11h6"/>',
    history: '<path d="M3.2 12a8.8 8.8 0 1 0 2.6-6.3L3 8.4"/><path d="M3 4v4.4h4.4M12 7.5V12l3.2 2"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h8M17 18h3"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
    moon: '<path d="M20 15.2A8.2 8.2 0 0 1 8.8 4a8.5 8.5 0 1 0 11.2 11.2Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8.4A7 7 0 0 1 18.6 10M17.9 15.6A7 7 0 0 1 5.4 14"/>',
    search: '<circle cx="10.7" cy="10.7" r="6.2"/><path d="m15.3 15.3 4.2 4.2"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronRight: '<path d="m9 6 6 6-6 6"/>',
    chevronLeft: '<path d="m15 6-6 6 6 6"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    warning: '<path d="M10.3 3.7 2.5 17.2a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 16.5h.01"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 6.8"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.4 3.1 7.7 7.5 9.5 4.4-1.8 7.5-5.1 7.5-9.5V6L12 3Z"/><path d="m8.8 12 2.2 2.2 4.2-4.3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    gauge: '<path d="M4.2 17a9 9 0 1 1 15.6 0"/><path d="m12 13 4-5M7 17h10"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    alerts: '<path d="M12 8v5M12 16h.01"/><circle cx="12" cy="12" r="9"/>',
    clockOff: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    slash: '<circle cx="12" cy="12" r="9"/><path d="m6.5 6.5 11 11"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6M4.5 11.5v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/>',
    shieldCheck: '<path d="M12 3 4.5 6v5.5c0 4.4 3.1 7.7 7.5 9.5 4.4-1.8 7.5-5.1 7.5-9.5V6L12 3Z"/><path d="m8.8 12 2.2 2.2 4.2-4.3"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.5 6.3"/><path d="M14 10.5a4 4 0 0 0-5.7 0L5.5 13.3a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
    sort: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
    sortUp: '<path d="m7 14 5-5 5 5"/>',
    sortDown: '<path d="m7 10 5 5 5-5"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    playback: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5Z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.7"/>',
    trend: '<path d="m3 17 5.5-5.5 4 3.5L21 6.5"/><path d="M15.5 6.5H21V12"/>',
    empty: '<path d="M4 8.5 12 4l8 4.5v8L12 20l-8-3.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>'
  };
  function icon(name, cls) {
    var body = ICONS[name] || ICONS.info;
    return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }
  function setIcon(el, name) {
    if (!el) return;
    el.innerHTML = icon(name);
  }

  var state = {
    ui: {
      lang: 'zh', page: 'overview', theme: 'light',
      state: null, fatal: null, globalError: null, lastStateAt: 0, loading: false, refreshing: false,
      saving: false, clearing: false, settingsInit: false, settingsDirty: false,
      savedConfig: null, draft: null,
      accounts: { q: '', status: 'all', tier: 'all', sort: 'rank', dir: 'asc', selected: Object.create(null) },
      history: { q: '', outcome: 'all', page: 1 },
      drawer: { open: false, key: null, lastFocus: null, history: null, token: 0 },
      confirm: null
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  };
  function asNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') {
      var n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }
  function asText(v) { return v == null ? '' : (typeof v === 'string' ? v : String(v)); }
  function asTs(v) { var n = asNum(v); return n != null && n > 0 ? n : null; }
  function nowSec() { return Math.floor(Date.now() / 1000); }
  function dateLocale() { return state.ui.lang === 'zh' ? 'zh-CN' : 'en-US'; }
  function fmtDateTime(ts, withSeconds) {
    if (ts == null) return '—';
    var d = new Date(ts * 1000);
    if (isNaN(d.getTime())) return '—';
    var opts = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    if (withSeconds) opts.second = '2-digit';
    try { return new Intl.DateTimeFormat(dateLocale(), opts).format(d); } catch (e) { return d.toISOString(); }
  }
  function fmtFull(ts) {
    if (ts == null) return '';
    var d = new Date(ts * 1000);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(dateLocale(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d);
    } catch (e) { return d.toISOString(); }
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return T('durationUnderMinute');
    var days = Math.floor(sec / 86400);
    var hours = Math.floor((sec % 86400) / 3600);
    var mins = Math.floor((sec % 3600) / 60);
    if (days > 0) return T('durationDays', { d: days, h: hours });
    if (hours > 0) return T('durationHours', { h: hours, m: mins });
    return T('durationMinutes', { m: mins });
  }
  function windowResetAt(w) {
    if (!w) return null;
    var r = asTs(w.reset);
    if (r != null) return r;
    var s = asNum(w.seconds);
    return s != null ? nowSec() + s : null;
  }
  function fmtReset(w) {
    var ts = windowResetAt(w);
    if (ts == null) return { text: '—', title: '', due: false };
    var diff = ts - nowSec();
    if (diff <= 0) return { text: T('resetDue'), title: T('resetDueTitle') + ' · ' + fmtFull(ts), due: true };
    return { text: T('resetIn', { duration: fmtDuration(diff) }), title: fmtFull(ts), due: false, diff: diff };
  }
  function fmtResetAbsolute(w) {
    var ts = windowResetAt(w);
    return ts == null ? '—' : fmtDateTime(ts);
  }
  function fmtAgo(ts) {
    if (ts == null) return '—';
    var diff = nowSec() - ts;
    if (diff < 10) return T('justNow');
    if (diff < 60) return T('minutesAgo', { n: 1 });
    if (diff < 3600) return T('minutesAgo', { n: Math.floor(diff / 60) });
    if (diff < 86400) return T('hoursAgo', { n: Math.floor(diff / 3600) });
    if (diff < 86400 * 7) return T('daysAgo', { n: Math.floor(diff / 86400) });
    return fmtDateTime(ts);
  }
  function fmtNext(ts) {
    if (ts == null) return { text: '—', title: '' };
    var diff = ts - nowSec();
    if (diff <= 5) return { text: T('dueNow'), title: fmtFull(ts) };
    if (diff < 60) return { text: T('dueSoon'), title: fmtFull(ts) };
    return { text: T('inDuration', { duration: fmtDuration(diff) }), title: fmtFull(ts) };
  }
  function fmtPct(v) {
    if (v == null) return '—';
    var r = Math.round(v * 10) / 10;
    if (Math.abs(r - Math.round(r)) < 0.001) return String(Math.round(r)) + '%';
    return r.toFixed(1) + '%';
  }
  function fmtScore(v) {
    if (v == null) return '—';
    var abs = Math.abs(v);
    if (abs > 0 && abs < 0.01) return '<0.01';
    if (abs >= 1000) return v.toFixed(0);
    return v.toFixed(2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }
  function fmtLatency(micros) {
    if (micros == null) return '—';
    if (micros < 1000) return Math.round(micros) + ' µs';
    if (micros < 1000000) {
      var ms = micros / 1000;
      return ms.toFixed(ms < 10 ? 2 : 1) + ' ms';
    }
    return (micros / 1000000).toFixed(2) + ' s';
  }
  function clampPct(v) { return Math.max(0, Math.min(100, v)); }
  function toneFor(v, low, mid) {
    if (v == null) return 'none';
    if (v <= 0 || v < low) return 'danger';
    if (v < mid) return 'warn';
    return 'ok';
  }
  function meter(pct, tone, title) {
    var width = pct == null ? 0 : clampPct(pct);
    return '<div class="meter" role="img" aria-label="' + esc(title || fmtPct(pct)) + '" title="' + esc(title || '') + '"><div class="meter-fill ' + tone + '" style="width:' + width.toFixed(2) + '%"></div></div>';
  }

  var STATUS_KEYS = {
    fresh: 'statusFresh', aging: 'statusAging', stale: 'statusStale', unknown: 'statusUnknown',
    exhausted_short: 'statusExhaustedShort', exhausted_long: 'statusExhaustedLong', cooldown: 'statusCooldown',
    disabled: 'statusDisabled', refresh_failed: 'statusRefreshFailed'
  };
  var STATUS_TONES = {
    fresh: 'ok', aging: 'info', stale: 'warn', unknown: 'neutral', exhausted_short: 'danger', exhausted_long: 'danger',
    cooldown: 'warn', disabled: 'neutral', refresh_failed: 'warn'
  };
  function statusText(status) {
    if (!status) return T('statusUnknown');
    return STATUS_KEYS[status] ? T(STATUS_KEYS[status]) : status;
  }
  function statusTone(status) { return STATUS_TONES[status] || 'neutral'; }
  function statusBadge(status) {
    return '<span class="badge ' + statusTone(status) + '"><span class="dot"></span>' + esc(statusText(status)) + '</span>';
  }
  function isAvailableAccount(a) { return ['disabled', 'cooldown', 'exhausted_short', 'exhausted_long'].indexOf(a.status) === -1; }
  function isExhaustedAccount(a) { return a.status === 'exhausted_short' || a.status === 'exhausted_long'; }

  var SOURCE_KEYS = {
    response: 'srcResponse', passive: 'srcResponse', business_response: 'srcResponse', usage: 'srcBackground', event: 'srcResponse', signals: 'srcHost', usage_record: 'srcResponse', 'codex.rate_limits': 'srcResponse', headers: 'srcResponse', x_codex_headers: 'srcResponse',
    background: 'srcBackground', auto: 'srcBackground', auto_refresh: 'srcBackground', scheduler: 'srcBackground', refresh: 'srcBackground',
    manual: 'srcManual', manual_refresh: 'srcManual',
    cache: 'srcCache', disk: 'srcCache', persisted: 'srcCache', sqlite: 'srcCache', snapshot: 'srcCache',
    host: 'srcHost', cpa: 'srcHost', quota_provider: 'srcHost'
  };
  function sourceText(source) {
    if (!source) return T('srcUnknown');
    return String(source).split(/\s*\+\s*/).map(function (part) {
      var key = SOURCE_KEYS[part.toLowerCase()];
      return key ? T(key) : part;
    }).join(' + ');
  }
  var REASON_KEYS = {
    highest_pace: 'rHighestPace', top_ranked: 'rHighestPace', selected: 'rSelected', selected_highest_pace: 'rHighestPace',
    tie_rotation: 'rTieRotation', tied_rotation: 'rTieRotation', tie: 'rTieRotation', near_tie: 'rTieRotation',
    short_protected: 'rShortProtected', short_window_protected: 'rShortProtected', low_short_window: 'rShortProtected', protection: 'rShortProtected',
    lower_priority: 'rLowerPriority', lower_tier: 'rLowerPriority', priority_tier: 'rLowerPriority',
    exhausted_short: 'rExhaustedShort', short_exhausted: 'rExhaustedShort', exhausted_long: 'rExhaustedLong', weekly_exhausted: 'rExhaustedLong', exhausted: 'rExhaustedLong',
    cooldown: 'rCooldown', disabled: 'rDisabled', unknown: 'rUnknownData', unknown_data: 'rUnknownData', stale: 'rStaleData', stale_data: 'rStaleData', refresh_failed: 'rRefreshFailed',
    not_selected: 'rNotSelected', lower_pace: 'rNotSelected', same_tier_lower_pace: 'rNotSelected'
  };
  var EVENT_REASON_KEYS = {
    native: 'eNative', mode_native: 'eNative', observe: 'eObserve', mode_observe: 'eObserve', pace: 'eModePace', mode_pace: 'eModePace',
    session_affinity: 'eSessionAffinity', affinity: 'eSessionAffinity', affinity_yield: 'eSessionAffinity',
    pinned: 'ePinned', pinned_auth: 'ePinned', explicit_auth: 'ePinned',
    single_candidate: 'eSingleCandidate', only_candidate: 'eSingleCandidate',
    no_candidate: 'eNoCandidate', no_candidates: 'eNoCandidate', all_exhausted: 'eAllExhausted', exhausted: 'eAllExhausted',
    uncertain: 'eUncertain', unknown: 'eUncertain', insufficient_data: 'eUncertain', stale: 'eUncertain',
    plugin_error: 'ePluginError', error: 'ePluginError', tied: 'eTied', tie_rotation: 'eTied', fallback: 'eFallback',
    highest_pace: 'rHighestPace', tie: 'rTieRotation', near_tie: 'rTieRotation', short_protected: 'rShortProtected'
  };
  function reasonText(reason, isEvent) {
    var raw = asText(reason).trim();
    if (!raw) return '';
    var lower = raw.toLowerCase();
    var details = {
      short_protection:['5 小时额度偏低，少用','5h quota is low, used less'], burst_balance:['分散突发请求','Burst balancing'],
      mixed_provider:['候选里有非 Codex 账号','Mixed providers'], unsafe_context:['无法确认请求来源','Unknown request context'],
      incomplete_quota:['部分账号缺少额度数据','Some accounts lack quota data'], storage_unavailable:['存储不可用','Storage unavailable'],
      roster_unavailable:['账号列表未同步','Roster unavailable'], contention:['同时请求太多，由 CPA 选号','Too many at once, CPA picks'],
      websocket:['WebSocket 由 CPA 处理','WebSocket left to CPA'],child_session:['子会话由 CPA 处理','Child session left to CPA']
    };
    if (Object.hasOwn(details,lower)) return details[lower][state.ui.lang === 'zh' ? 0 : 1];
    if (isEvent && EVENT_REASON_KEYS[lower]) return T(EVENT_REASON_KEYS[lower]);
    if (REASON_KEYS[lower]) return T(REASON_KEYS[lower]);
    if (EVENT_REASON_KEYS[lower]) return T(EVENT_REASON_KEYS[lower]);
    return raw;
  }
  function modeLabel(mode) {
    if (mode === 'native') return T('modeNative');
    if (mode === 'observe') return T('modeObserve');
    if (mode === 'pace') return T('modePace');
    return mode ? mode : T('modeUnknown');
  }
  function modeBadge(mode) {
    var tone = mode === 'pace' ? 'info' : 'neutral';
    return '<span class="badge ' + tone + '">' + esc(modeLabel(mode)) + '</span>';
  }
  function strategyText(raw) {
    var s = asText(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!s) return T('strategyUnknown');
    if (s === 'round_robin' || s === 'roundrobin' || s === 'rr') return T('strategyRR');
    if (s === 'fill_first' || s === 'fillfirst' || s === 'fill') return T('strategyFill');
    if (s === 'weighted_round_robin' || s === 'weighted_roundrobin' || s === 'weighted' || s === 'wrr') return T('strategyWeighted');
    return asText(raw);
  }
  function affinityText(a) { return a === 'on' ? T('affinityOn') : (a === 'off' ? T('affinityOff') : T('affinityUnknown')); }
  function planText(plan) {
    if (!plan) return '—';
    var map = { plus: 'Plus', pro: 'Pro', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu', free: 'Free', basic: 'Basic' };
    return map[String(plan).toLowerCase()] || String(plan);
  }
  function confidenceText(v) {
    if (v == null || v === '') return T('confidenceUnknown');
    if (typeof v === 'number' && Number.isFinite(v)) {
      var p = v >= 0 && v <= 1 ? v * 100 : v;
      return Math.round(p) + '%';
    }
    var s = String(v).toLowerCase();
    if (s === 'high') return T('confidenceHigh');
    if (s === 'medium' || s === 'med') return T('confidenceMedium');
    if (s === 'low') return T('confidenceLow');
    return String(v);
  }

  function runtimeSummary(st) {
    if (!st) return null;
    var mode = st.config.mode, role = st.role, aff = st.affinity;
    if (mode === 'native') {
      return { label: modeLabel('native'), desc: T('rtNativeDesc'), tone: 'neutral', alert: false, observing: false };
    }
    if (st.storage === 'error' || !st.rosterFresh) return {label:T('rtYield'),desc:st.storage==='error'?T('storageErrorTitle'):(T('rtRosterStale')),tone:'warn',alert:true,observing:mode==='observe'};
    if (role === 'scheduler') {
      if (aff === 'on' || aff === 'unknown') {
        if (mode === 'observe') {
          return { label: T('rtObserve'), desc: T(aff === 'on' ? 'rtSchedulerAffinityOnObserve' : 'rtSchedulerAffinityUnknownObserve'), tone: 'warn', alert: true, observing: true };
        }
        return { label: T('rtYield'), desc: T(aff === 'on' ? 'rtSchedulerAffinityOnPace' : 'rtSchedulerAffinityUnknownPace'), tone: 'warn', alert: true, observing: false };
      }
      if (mode === 'pace') return { label: T('rtPace'), desc: T('rtPaceDesc'), tone: 'ok', alert: false, observing: false };
      if (mode === 'observe') return { label: T('rtObserve'), desc: T('rtObserveDesc'), tone: 'info', alert: false, observing: true };
    } else if (role === 'advisor') {
      if (aff === 'unknown') return {label:T('rtWaiting'),desc:T('rtWaitingDesc'),tone:'neutral',alert:false,observing:mode==='observe'};
      if (aff === 'on') {
        if (mode === 'pace') return { label: T('rtAdvisorPace'), desc: T('rtAdvisorPaceDesc'), tone: 'ok', alert: false, observing: false };
        if (mode === 'observe') return { label: T('rtObserve'), desc: T('rtAdvisorObserveDesc'), tone: 'info', alert: false, observing: true };
      } else {
        if (mode === 'pace') return { label: T('rtNoEffect'), desc: T('rtAdvisorNoAffinity'), tone: 'warn', alert: true, observing: false };
        return { label: T('rtNoEffect'), desc: T('rtAdvisorNoAffinityObserve'), tone: 'warn', alert: true, observing: false };
      }
    }
    return { label: T('rtUnknown'), desc: T('rtUnknownDesc'), tone: 'warn', alert: true, observing: false };
  }

  function normalizeConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var out = {};
    CONFIG_KEYS.forEach(function (key) {
      var def = DEFAULTS[key];
      if (key === 'mode') {
        out.mode = (src.mode === 'native' || src.mode === 'observe' || src.mode === 'pace') ? src.mode : def;
      } else if (typeof def === 'boolean') {
        out[key] = typeof src[key] === 'boolean' ? src[key] : def;
      } else {
        var n = asNum(src[key]);
        out[key] = n != null ? n : def;
      }
    });
    return out;
  }
  function cloneConfig(c) {
    var out = {};
    CONFIG_KEYS.forEach(function (k) { out[k] = c ? c[k] : DEFAULTS[k]; });
    return out;
  }
  function configsEqual(a, b) {
    if (!a || !b) return false;
    for (var i = 0; i < CONFIG_KEYS.length; i++) {
      var k = CONFIG_KEYS[i];
      if (k === 'mode' || typeof DEFAULTS[k] === 'boolean') {
        if (a[k] !== b[k]) return false;
      } else if (a[k] !== b[k]) {
        return false;
      }
    }
    return true;
  }
  function normalizeAccount(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var win = function (w) {
      if (!w || typeof w !== 'object') return null;
      return { remaining: asNum(w.remaining), reset: asTs(w.reset), seconds: asNum(w.seconds) };
    };
    var key = asText(raw.key);
    if (!key) return null;
    return {
      key: key, name: asText(raw.name) || key, plan: asText(raw.plan), priority: asNum(raw.priority),
      short: win(raw.short), long: win(raw.long), source: asText(raw.source), updated: asTs(raw.updated),
      next: asTs(raw.next), score: asNum(raw.score), rank: asNum(raw.rank), status: asText(raw.status),
      reason: asText(raw.reason), failure: asText(raw.failure), confidence: raw.confidence,
      selected: asNum(raw.selected)
    };
  }
  function normalizeState(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var arr = function (v) { return Array.isArray(v) ? v : []; };
    var accounts = arr(s.accounts).map(normalizeAccount).filter(Boolean);
    return {
      config: normalizeConfig(s.config),
      role: (s.role === 'scheduler' || s.role === 'advisor') ? s.role : 'unknown',
      strategy: asText(s.strategy),
      affinity: (s.affinity === 'on' || s.affinity === 'off') ? s.affinity : 'unknown',
      rosterFresh: s.rosterFresh !== false,
      storage: s.storage === 'error' ? 'error' : 'ok',
      refreshEnabled: typeof s.refreshEnabled === 'boolean' ? s.refreshEnabled : true,
      dropped: Math.max(0, asNum(s.dropped) || 0),
      accounts: accounts,
      distribution: arr(s.distribution).map(function (d) {
        if (!d || typeof d !== 'object') return null;
        var count = asNum(d.count);
        return { name: asText(d.name), count: count != null && count > 0 ? count : 0 };
      }).filter(function (d) { return d && d.count > 0; }),
      trend: arr(s.trend).map(function (p) {
        if (!p || typeof p !== 'object') return null;
        var at = asTs(p.at), rem = asNum(p.remaining);
        return at != null && rem != null ? { at: at, remaining: rem } : null;
      }).filter(Boolean).sort(function (a, b) { return a.at - b.at; }),
      events: arr(s.events).filter(function (e) { return e && typeof e === 'object'; })
    };
  }
  function normalizeHistory(raw) {
    var arr = raw && Array.isArray(raw.points) ? raw.points : [];
    return arr.map(function (p) {
      if (!p || typeof p !== 'object') return null;
      var at = asTs(p.at);
      if (at == null) return null;
      return { at: at, short: asNum(p.short), long: asNum(p.long) };
    }).filter(Boolean).sort(function (a, b) { return a.at - b.at; });
  }

  // ---- CPAMC session & presentation integration ----
  function xorDecode(b64, keyText) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var key = new TextEncoder().encode(keyText);
    var out = new Uint8Array(bytes.length);
    for (var j = 0; j < bytes.length; j++) out[j] = bytes[j] ^ key[j % key.length];
    return new TextDecoder().decode(out);
  }
  // With "remember password" off, allow a temporary key for this frame.
  // Never put a manually supplied key in storage, query parameters or HTML.
  var temporaryKey = '';
  function readCPAMCAuthKey() {
    if (temporaryKey) return temporaryKey;
    try {
      var raw = window.localStorage.getItem('cli-proxy-auth');
      if (!raw || raw.indexOf('enc::v2::') !== 0) return '';
      var plain = xorDecode(raw.slice('enc::v2::'.length), 'cli-proxy-api-webui::secure-storage|' + window.location.host);
      var parsed = JSON.parse(plain);
      var value = parsed && parsed.state && parsed.state.managementKey;
      return typeof value === 'string' ? value.trim() : '';
    } catch (e) { return ''; }
  }
  function readStoredJSON(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  // CPAMC hosts this iframe on its own origin. Read resolved tokens, never
  // change the parent document. Direct-open pages retain their own controls.
  var hostRoot = null;
  try {
    if (window.parent !== window && window.parent.location.origin === location.origin) {
      hostRoot = window.parent.document.documentElement;
    }
  } catch (_) {}
  function mirrorHost() {
    if (!hostRoot) return;
    document.documentElement.classList.add('embedded');
    var vars = window.parent.getComputedStyle(hostRoot);
    var tokens = {bg:'bg-secondary', surface:'bg-primary', 'surface-raised':'floating-surface',
      'surface-subtle':'bg-quinary','surface-hover':'bg-hover','tab-track':'bg-tertiary',
      border:'border-color','border-strong':'border-primary',text:'text-primary',
      'text-2':'text-secondary','text-3':'text-tertiary','text-4':'text-quaternary',
      'primary':'primary-color','primary-hover':'primary-hover','primary-solid':'primary-solid',
      'primary-solid-hover':'primary-solid-hover','on-primary':'primary-contrast',
      'chart-1':'primary-color','chart-grid':'border-color','chart-axis':'text-tertiary',
      success:'success-color',warning:'warning-color',danger:'error-color',shadow:'shadow'};
    Object.keys(tokens).forEach(function(k) {
      var value = vars.getPropertyValue('--' + tokens[k]).trim();
      if (value) document.documentElement.style.setProperty('--' + k, value);
    });
    document.documentElement.style.setProperty('--gutter', Math.max(20,Math.min(48,window.parent.innerWidth*.03)) + 'px');
    document.documentElement.style.setProperty('--font', window.parent.getComputedStyle(window.parent.document.body).fontFamily);
  }
  function cpamcTheme() {
    if (hostRoot) return hostRoot.dataset.theme || 'light';
    var obj = readStoredJSON('cli-proxy-theme');
    var value = obj && obj.state && obj.state.theme;
    if (value === 'dark') return 'dark';
    if (value === 'white') return 'white';
    if (value === 'light' || value === 'auto') {
      return (value === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    return null;
  }
  function cpamcLanguage() {
    var raw = readStoredJSON('cli-proxy-language');
    var value = raw && raw.state && raw.state.language;
    if (typeof value === 'string') return value.toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
    return null;
  }
  function ownTheme() {
    try { var v = window.localStorage.getItem(THEME_STORE); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; }
  }
  function ownLanguage() {
    try { var v = window.localStorage.getItem(LANG_STORE); return v === 'zh' || v === 'en' ? v : null; } catch (e) { return null; }
  }
  function resolveTheme() {
    if (hostRoot) return cpamcTheme();
    var own = ownTheme();
    if (own) return own;
    var cp = cpamcTheme();
    if (cp) return cp;
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  function resolveLanguage() {
    if (hostRoot && cpamcLanguage()) return cpamcLanguage();
    var own = ownLanguage();
    if (own) return own;
    var cp = cpamcLanguage();
    if (cp) return cp;
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'zh-CN';
    return String(nav).toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
  }
  function applyTheme(theme) {
    state.ui.theme = theme === 'dark' ? 'dark' : theme === 'white' ? 'white' : 'light';
    document.documentElement.setAttribute('data-theme', state.ui.theme);
    document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
    mirrorHost();
    var btn = $('btn-theme');
    if (btn) {
      btn.title = T('switchTheme');
      btn.setAttribute('aria-label', T('switchTheme'));
      var iconEl = $('theme-icon');
      if (iconEl) setIcon(iconEl, state.ui.theme === 'dark' ? 'sun' : 'moon');
    }
    updateOverviewIfVisible();
  }
  function applyLanguage(lang) {
    state.ui.lang = lang === 'en' ? 'en' : 'zh';
    document.documentElement.lang = state.ui.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = state.ui.lang === 'zh' ? 'Codex 额度调度 · Codex Pace' : 'Codex Pace · Quota scheduling';
    $('brand-title').textContent = T('appName');
    $('lang-label').textContent = state.ui.lang === 'zh' ? 'EN' : '中文';
    var langBtn = $('btn-lang');
    langBtn.title = T('switchLang');
    langBtn.setAttribute('aria-label', T('switchLang'));
    var skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = T('skip');
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = T(el.getAttribute('data-i18n')); });
    var bootText = $('boot-text');
    if (bootText) bootText.textContent = T('boot');
    var search = $('accounts-search');
    if (search) { search.placeholder = T('searchAccounts'); search.setAttribute('aria-label', T('searchAccounts')); }
    var hsearch = $('history-search');
    if (hsearch) { hsearch.placeholder = T('searchHistory'); hsearch.setAttribute('aria-label', T('searchHistory')); }
    document.querySelectorAll('[data-icon]').forEach(function (el) { setIcon(el, el.getAttribute('data-icon')); });
    var themeIconLang = $('theme-icon');
    if (themeIconLang) setIcon(themeIconLang, state.ui.theme === 'dark' ? 'sun' : 'moon');
    var themeBtn = $('btn-theme');
    if (themeBtn) { themeBtn.title = T('switchTheme'); themeBtn.setAttribute('aria-label', T('switchTheme')); }
    if (state.ui.state) {
      renderRuntime();
      updateControlsLanguage();
      renderCurrentPage();
      renderDrawer();
      renderFatal();
      renderGlobalError();
      refreshSettingsContext();
    }
  }

  // ---- API ----
  function ApiError(kind, status, detail) {
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status || 0;
    this.detail = detail || '';
  }
  ApiError.prototype = Object.create(Error.prototype);
  function extractErrorDetail(data) {
    if (!data) return '';
    if (typeof data === 'string') return data.slice(0, 300);
    if (typeof data !== 'object') return '';
    var candidates = [data.error, data.message, data.detail, data.msg];
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (typeof c === 'string' && c.trim()) return c.trim().slice(0, 300);
      if (c && typeof c === 'object') {
        if (typeof c.message === 'string' && c.message.trim()) return c.message.trim().slice(0, 300);
        if (typeof c.detail === 'string' && c.detail.trim()) return c.detail.trim().slice(0, 300);
      }
    }
    return '';
  }
  function apiRequest(path, opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      var key = readCPAMCAuthKey();
      if (!key) { reject(new ApiError('auth_missing', 0)); return; }
      var controller = new AbortController();
      var timeout = setTimeout(function () { controller.abort(); }, opts.timeoutMs || 18000);
      var headers = { 'Authorization': 'Bearer ' + key, 'Accept': 'application/json' };
      var init = { method: opts.method || 'GET', headers: headers, redirect: 'error', credentials: 'same-origin', cache: 'no-store', signal: controller.signal };
      if (opts.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.body);
      }
      fetch(API_BASE + path, init).then(function (res) {
        return res.text().then(function (text) {
          clearTimeout(timeout);
          var data = null, parseFailed = false;
          if (text) {
            try { data = JSON.parse(text); } catch (e) { parseFailed = true; }
          }
          if (!res.ok) {
            var detail = parseFailed ? (text.trim().charAt(0) === '<' ? '' : text.trim().slice(0, 300)) : extractErrorDetail(data);
            var kind = 'server';
            if (res.status === 401) kind = 'auth_invalid';
            else if (res.status === 403) kind = 'forbidden';
            else if (res.status === 404) kind = 'not_found';
            reject(new ApiError(kind, res.status, detail));
            return;
          }
          if (parseFailed) {
            if ((opts.method || 'GET') === 'GET') { reject(new ApiError('bad_response', res.status)); return; }
            resolve({});
            return;
          }
          resolve(data == null ? {} : data);
        });
      }).catch(function (err) {
        clearTimeout(timeout);
        if (err && err.name === 'AbortError') reject(new ApiError('timeout', 0));
        else if (err instanceof ApiError) reject(err);
        else reject(new ApiError('network', 0));
      });
    });
  }
  function errorKind(err) {
    return (err && err.kind) || 'server';
  }
  function describeError(err) {
    var kind = errorKind(err);
    if (kind === 'auth_missing') return T('errAuthMissing');
    if (kind === 'auth_invalid') return T('errAuthInvalid');
    if (kind === 'forbidden') return T('errForbidden');
    if (kind === 'not_found') return T('errNotFound');
    if (kind === 'network') return T('errNetwork');
    if (kind === 'timeout') return T('errTimeout');
    if (kind === 'bad_response') return T('errBadResponse');
    var detail = err && err.detail ? String(err.detail).trim() : '';
    return detail ? T('errServerDetail', { detail: detail }) : T('errServerNoDetail');
  }
  function fatalCopy(err) {
    var kind = errorKind(err);
    var map = {
      auth_missing: ['fatalAuthMissingTitle', 'fatalAuthMissingDesc', 'lock'],
      auth_invalid: ['fatalAuthInvalidTitle', 'fatalAuthInvalidDesc', 'lock'],
      forbidden: ['fatalForbiddenTitle', 'fatalForbiddenDesc', 'lock'],
      not_found: ['fatalNotFoundTitle', 'fatalNotFoundDesc', 'info'],
      network: ['fatalNetworkTitle', 'fatalNetworkDesc', 'info'],
      timeout: ['fatalTimeoutTitle', 'fatalTimeoutDesc', 'clock'],
      bad_response: ['fatalBadResponseTitle', 'fatalBadResponseDesc', 'warning']
    };
    var pair = map[kind] || ['fatalGenericTitle', 'fatalGenericDesc', 'warning'];
    return { title: T(pair[0]), desc: T(pair[1]), icon: pair[2], kind: kind };
  }

  // ---- Confirm dialog, toasts, busy ----
  function showConfirm(opts) {
    return new Promise(function (resolve) {
      var dialog = $('confirm-dialog');
      var prev = document.activeElement;
      $('confirm-title').textContent = opts.title;
      $('confirm-message').textContent = opts.message;
      $('confirm-cancel').textContent = T('confirmCancel');
      $('confirm-ok').textContent = opts.confirmLabel || T('save');
      $('confirm-ok').className = 'btn ' + (opts.danger ? 'danger-solid' : 'primary');
      $('confirm-icon').className = 'confirm-icon ' + (opts.danger ? 'danger' : (opts.info ? 'info' : ''));
      $('confirm-icon').innerHTML = icon(opts.danger ? 'trash' : (opts.info ? 'shield' : 'warning'));
      var settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        dialog.removeEventListener('cancel', onCancel);
        dialog.removeEventListener('close', onClose);
        $('confirm-ok').removeEventListener('click', onOk);
        $('confirm-cancel').removeEventListener('click', onCancelClick);
        if (dialog.open) dialog.close();
        state.ui.confirm = null;
        if (prev && prev.focus) { try { prev.focus(); } catch (e) {} }
        resolve(value);
      }
      function onCancel(e) { e.preventDefault(); finish(false); }
      function onClose() { finish(false); }
      function onOk() { finish(true); }
      function onCancelClick() { finish(false); }
      state.ui.confirm = { finish: finish };
      dialog.addEventListener('cancel', onCancel);
      dialog.addEventListener('close', onClose);
      $('confirm-ok').addEventListener('click', onOk);
      $('confirm-cancel').addEventListener('click', onCancelClick);
      dialog.showModal();
      $('confirm-cancel').focus();
    });
  }
  function toast(message, tone) {
    tone = tone || 'ok';
    var box = $('toasts');
    if (!box || !message) return;
    var el = document.createElement('div');
    el.className = 'toast ' + tone;
    el.innerHTML = icon(tone === 'error' ? 'warning' : (tone === 'info' ? 'info' : 'check'));
    var span = document.createElement('span');
    span.textContent = message;
    el.appendChild(span);
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstElementChild);
    setTimeout(function () { if (el.parentNode === box) box.removeChild(el); }, tone === 'error' ? 6200 : 4200);
  }
  function updateBusyUI() {
    document.querySelectorAll('[data-refresh-button]').forEach(function (btn) {
      btn.disabled = state.ui.refreshing;
      btn.classList.toggle('is-busy', state.ui.refreshing);
      btn.setAttribute('aria-busy', state.ui.refreshing ? 'true' : 'false');
    });
    var sel = $('btn-refresh-selected');
    if (sel) sel.hidden = selectedKeys().length === 0;
    updateAccountActions();
    updateSavebar();
    var drawerRefresh = $('drawer-refresh');
    if (drawerRefresh) {
      var a = currentDrawerAccount();
      if (!a) drawerRefresh.disabled = true;
    }
  }
  function selectedKeys() { return Object.keys(state.ui.accounts.selected); }
  function pruneSelection() {
    var valid = Object.create(null);
    if (state.ui.state) state.ui.state.accounts.forEach(function (a) { valid[a.key] = true; });
    var sel = state.ui.accounts.selected;
    Object.keys(sel).forEach(function (k) { if (!valid[k]) delete sel[k]; });
  }

  // ---- Tooltips: one floating element, usable by hover, focus and tap ----
  function tip(text) {
    return '<button type="button" class="tip" data-tip="' + esc(text) + '" aria-label="' + esc(text) + '">?</button>';
  }
  var tipAnchor = null;
  function hideTip() {
    tipAnchor = null;
    var box = $('tooltip');
    if (box.matches(':popover-open')) box.hidePopover();
  }
  function showTip(anchor) {
    var box = $('tooltip');
    if (box.matches(':popover-open')) box.hidePopover();
    tipAnchor = anchor;
    box.textContent = anchor.getAttribute('data-tip');
    box.showPopover(); // top layer, so it also works above the drawer
    var a = anchor.getBoundingClientRect(), b = box.getBoundingClientRect();
    var top = a.top - b.height - 8;
    if (top < 8) top = a.bottom + 8;
    box.style.top = top + 'px';
    box.style.left = Math.max(8, Math.min(window.innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2)) + 'px';
  }
  function bindTips() {
    var find = function (e) { return e.target.closest ? e.target.closest('[data-tip]') : null; };
    ['pointerover', 'focusin', 'click'].forEach(function (type) {
      document.addEventListener(type, function (e) {
        var el = find(e);
        if (el && el !== tipAnchor) showTip(el);
        else if (!el && tipAnchor) hideTip();
      });
    });
    document.addEventListener('scroll', hideTip, true);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !tipAnchor) return;
      e.preventDefault(); e.stopPropagation(); hideTip();
    }, true);
    // Polling replaces the page content; follow the equivalent new element.
    new MutationObserver(function () {
      if (!tipAnchor || tipAnchor.isConnected) return;
      var text = tipAnchor.getAttribute('data-tip');
      var next = Array.prototype.find.call(document.querySelectorAll('[data-tip]'), function (el) { return el.getAttribute('data-tip') === text; });
      if (next) showTip(next); else hideTip();
    }).observe(document.body, { childList: true, subtree: true });
  }

  // ---- State loading & mutations ----
  var loadSeq = 0;
  function setPage(page) {
    if (page !== 'overview' && page !== 'accounts' && page !== 'history' && page !== 'settings') page = 'overview';
    if (state.ui.page !== page) window.scrollTo(0,0);
    state.ui.page = page;
    if ($('tabs')) {
      $('tabs').querySelectorAll('[role="tab"]').forEach(function (tab) {
        var active = tab.getAttribute('data-page') === page;
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.tabIndex = active ? 0 : -1;
      });
    }
    ['overview', 'accounts', 'history', 'settings'].forEach(function (name) {
      var panel = $('page-' + name);
      if (panel) panel.hidden = name !== page;
    });
    if (state.ui.state) renderCurrentPage();
  }
  function renderCurrentPage() {
    var st = state.ui.state;
    if (!st) return;
    $('header-refresh').hidden = !st.refreshEnabled || state.ui.page !== 'overview';
    if (state.ui.page === 'overview') renderOverview();
    else if (state.ui.page === 'accounts') { updateControlsLanguage(); renderAccountsTable(); updateOverflowHint($('accounts-table-root')); }
    else if (state.ui.page === 'history') { updateControlsLanguage(); renderHistoryTable(); updateOverflowHint($('history-table-root')); }
    else if (state.ui.page === 'settings') { renderSettingsOnce(); refreshSettingsContext(); refreshSettingsValues(); }
  }
  function updateOverviewIfVisible() {
    if (state.ui.state && state.ui.page === 'overview') renderOverview();
  }
  function applyState(raw) {
    var normalized = normalizeState(raw);
    document.documentElement.classList.toggle('passive-only', !normalized.refreshEnabled);
    state.ui.state = normalized;
    state.ui.lastStateAt = Date.now();
    state.ui.globalError = null;
    pruneSelection();
    syncSettingsBaseline(normalized.config);
    renderRuntime();
    showApp();
    renderCurrentPage();
    if (state.ui.drawer.open) { renderDrawer(); }
    updateLiveState();
    renderGlobalError();
  }
  function syncSettingsBaseline(config) {
    var saved = cloneConfig(config);
    if (!state.ui.settingsInit) {
      state.ui.savedConfig = saved;
      state.ui.draft = cloneConfig(saved);
      state.ui.settingsDirty = false;
      state.ui.settingsInit = true;
      return;
    }
    var wasDirty = state.ui.settingsDirty;
    state.ui.savedConfig = saved;
    if (!wasDirty) {
      state.ui.draft = cloneConfig(saved);
      state.ui.settingsDirty = false;
    } else {
      state.ui.settingsDirty = !configsEqual(state.ui.draft, state.ui.savedConfig);
    }

  }
  function showApp() {
    $('boot-view').hidden = true;
    $('fatal-view').hidden = true;
    $('app-view').hidden = false;
    $('tabs').hidden = false;
    $('live-state').hidden = false;
  }
  function showFatal(err) {
    state.ui.fatal = err;
    state.ui.globalError = null;
    $('boot-view').hidden = true;
    $('app-view').hidden = true;
    $('tabs').hidden = true;
    $('header-refresh').hidden = true;
    $('live-state').hidden = true;
    $('fatal-view').hidden = false;
    renderFatal();
  }
  function renderFatal() {
    var view = $('fatal-view');
    if (!state.ui.fatal || view.hidden) return;
    var copy = fatalCopy(state.ui.fatal);
    var detail = state.ui.fatal.detail || (state.ui.fatal.status ? 'HTTP ' + state.ui.fatal.status : '');
    var note = (copy.kind === 'auth_missing' || copy.kind === 'auth_invalid' || copy.kind === 'forbidden') ? T('fatalAuthNote') : '';
    view.innerHTML = '<div class="fatal-card" role="alert">' +
      '<div class="fatal-icon ' + ((copy.kind === 'auth_missing' || copy.kind === 'auth_invalid') ? 'auth' : '') + '">' + icon(copy.icon) + '</div>' +
      '<h1>' + esc(copy.title) + '</h1><p>' + esc(copy.desc) + '</p>' +
      (detail ? '<div class="fatal-detail">' + esc(detail) + '</div>' : '') +
      '<div class="fatal-actions"><button class="btn primary" type="button" data-action="retry-load">' + icon('refresh') + '<span>' + esc(T('retry')) + '</span></button></div>' +
      (note ? '<p class="fatal-note">' + esc(note) + '</p>' : '') + '</div>';
    if (copy.kind==='auth_missing' || copy.kind==='auth_invalid') {
      temporaryKey = '';
      var form = document.createElement('form');
      form.className = 'temporary-auth';
      var input = document.createElement('input');
      input.type = 'password';
      input.required = true;
      input.autocomplete = 'off';
      input.placeholder = state.ui.lang === 'zh' ? '管理密钥（仅当前页面）' : 'Management key (this page only)';
      input.setAttribute('aria-label', input.placeholder);
      var submit = document.createElement('button');
      submit.className = 'btn primary'; submit.type = 'submit';
      submit.textContent = state.ui.lang === 'zh' ? '连接' : 'Connect';
      form.append(input,submit);
      form.addEventListener('submit',function(event) {
        event.preventDefault();
        temporaryKey = input.value.trim(); input.value = '';
        if (temporaryKey) loadState();
      });
      view.querySelector('.fatal-actions').replaceWith(form);
    }
  }
  function renderGlobalError() {
    var box = $('global-error');
    if (!box) return;
    if (!state.ui.state || !state.ui.globalError) { box.hidden = true; box.innerHTML = ''; return; }
    var err = state.ui.globalError;
    var copy = fatalCopy(err);
    var detail = err.detail || (err.status ? 'HTTP ' + err.status : '');
    var authStyle = ['auth_missing', 'auth_invalid', 'forbidden'].indexOf(errorKind(err)) !== -1;
    box.className = 'global-error' + (authStyle ? ' auth' : '');
    box.innerHTML = '<div><strong>' + esc(T('globalErrorTitle')) + '</strong>' + esc(T('globalErrorStale')) + ' ' + esc(describeError(err)) +
      (detail ? ' <span class="muted">(' + esc(detail) + ')</span>' : '') + '</div>' +
      '<div class="error-actions"><button class="btn small" type="button" data-action="retry-load">' + icon('refresh') + '<span>' + esc(T('retry')) + '</span></button></div>';
    box.hidden = false;
  }
  function updateLiveState() {
    var el = $('live-state');
    if (!el) return;
    var txt = $('live-state-text');
    var failed = !!state.ui.globalError || !!state.ui.fatal || (state.ui.state && !state.ui.state.rosterFresh);
    el.hidden = !state.ui.state && !state.ui.fatal;
    el.classList.toggle('stale', failed);
    txt.textContent = failed ? T('syncStale') : T('syncOk');
    el.title = state.ui.lastStateAt ? fmtFull(Math.floor(state.ui.lastStateAt / 1000)) : '';
  }
  function loadState(opts) {
    opts = opts || {};
    var seq = ++loadSeq;
    if (!state.ui.state) {
      $('boot-view').hidden = false;
      $('fatal-view').hidden = true;
      $('app-view').hidden = true;
      $('tabs').hidden = true;
      $('live-state').hidden = true;
      $('boot-text').textContent = T('boot');
    }
    return apiRequest('/state', { method: 'GET' }).then(function (raw) {
      if (seq !== loadSeq) return;
      state.ui.fatal = null;
      if (opts.forceSettings) {
        var saved = cloneConfig(normalizeState(raw).config);
        state.ui.savedConfig = saved;
        state.ui.draft = cloneConfig(saved);
        state.ui.settingsDirty = false;
        state.ui.settingsInit = false;
      }
      applyState(raw);
      if (opts.toast) toast(opts.toast, 'ok');
    }).catch(function (err) {
      if (seq !== loadSeq) return;
      if (!state.ui.state) {
        showFatal(err);
      } else {
        state.ui.globalError = err;
        if (opts.userInitiated) toast(describeError(err), 'error');
        renderGlobalError();
        updateLiveState();
        updateBusyUI();
      }
    }).finally(function () {
      if (seq === loadSeq && !state.ui.state) {
        $('boot-view').hidden = true;
      }
    });
  }
  function refreshQuotas(keys) {
    if (state.ui.refreshing || !state.ui.state || !state.ui.state.refreshEnabled) return;
    state.ui.refreshing = true;
    updateBusyUI();
    var payload = { keys: keys || [] };
    apiRequest('/refresh', { method: 'POST', body: payload, timeoutMs: 30000 }).then(function () {
      if (keys && keys.length) {
        keys.forEach(function (k) { delete state.ui.accounts.selected[k]; });
      }
      toast(T('refreshSuccess'), 'ok');
      return loadState({ quiet: true }).then(function () {
        if (state.ui.drawer.open && state.ui.drawer.key && (!keys || !keys.length || keys.indexOf(state.ui.drawer.key) !== -1)) {
          loadDrawerHistory(state.ui.drawer.key);
        }
      });
    }).catch(function (err) {
      toast(describeError(err) || T('refreshFailed'), 'error');
    }).finally(function () {
      state.ui.refreshing = false;
      updateBusyUI();
      if (state.ui.drawer.open && state.ui.page === 'accounts') renderAccountsTable();
    });
  }
  // One choice covers the related timing fields. Raw values stay under Advanced.
  var FREQUENCIES = {
    eco: { refreshMinutes: 60, idleMinutes: 360, ttlMinutes: 360, activeMinutes: 30 },
    balanced: { refreshMinutes: 30, idleMinutes: 120, ttlMinutes: 120, activeMinutes: 30 },
    fast: { refreshMinutes: 10, idleMinutes: 60, ttlMinutes: 60, activeMinutes: 30 }
  };
  // Common situations. They fill the form; nothing changes until it is saved.
  var SCENARIOS = [
    { key: 'New', patch: { mode: 'observe' } },
    { key: 'Ready', patch: { mode: 'pace' } },
    { key: 'Waste', patch: Object.assign({ mode: 'pace' }, FREQUENCIES.fast) },
    { key: 'Many', patch: FREQUENCIES.eco },
    { key: 'Affinity' },
    { key: 'Trouble', patch: { mode: 'native' } }
  ];
  function matchesPatch(draft, patch) { return Object.keys(patch).every(function (k) { return draft[k] === patch[k]; }); }
  function currentFrequency(draft) {
    return Object.keys(FREQUENCIES).find(function (name) { return matchesPatch(draft, FREQUENCIES[name]); }) || 'custom';
  }
  function fillDraft(patch) {
    Object.assign(state.ui.draft, patch);
    syncSettingsInputs();
  }
  function validateDraft() {
    var errors = {};
    FIELD_DEFS.forEach(function (f) {
      var v = state.ui.draft ? state.ui.draft[f.key] : null;
      if (f.kind === 'bool') return;
      if (typeof v !== 'number' || !Number.isFinite(v)) { errors[f.key] = T('errNumber'); return; }
      if (f.kind === 'int' && !Number.isInteger(v)) { errors[f.key] = T('errInteger'); return; }
      if (v < f.min || v > f.max) errors[f.key] = T('errRange', { min: f.min, max: f.max });
    });
    return errors;
  }
  function buildPayload() {
    var out = {};
    CONFIG_KEYS.forEach(function (k) { out[k] = state.ui.draft[k]; });
    return out;
  }
  function applyLocalSavedConfig(payload) {
    state.ui.savedConfig = cloneConfig(payload);
    state.ui.draft = cloneConfig(payload);
    state.ui.settingsDirty = false;
    if (state.ui.settingsBuiltLang === state.ui.lang && $('settings-root')) syncSettingsInputs();
  }
  function saveSettings() {
    if (state.ui.saving) return;
    var errs = validateDraft();
    if (Object.keys(errs).length || !state.ui.settingsDirty) { updateSavebar(errs); return; }
    state.ui.saving = true;
    updateSavebar(errs);
    var payload = buildPayload();
    apiRequest('/settings', { method: 'PUT', body: payload }).then(function () {
      state.ui.saving = false;
      state.ui.fatal = null;
      applyLocalSavedConfig(payload);
      toast(T('saveSuccess'), 'ok');
      return loadState({ forceSettings: true });
    }).catch(function (err) {
      state.ui.saving = false;
      updateSavebar();
      toast(describeError(err), 'error');
    });
  }
  function clearHistory() {
    if (state.ui.clearing) return;
    showConfirm({ title: T('clearConfirmTitle'), message: T('clearConfirmMessage'), confirmLabel: T('clearConfirmAction'), danger: true }).then(function (ok) {
      if (!ok) return;
      state.ui.clearing = true;
      updateSavebar();
      apiRequest('/clear', { method: 'POST', body: {}, timeoutMs: 30000 }).then(function () {
        state.ui.history.page = 1;
        if (state.ui.drawer.open) { state.ui.drawer.history = null; loadDrawerHistory(state.ui.drawer.key); }
        toast(T('clearSuccess'), 'ok');
        return loadState({ quiet: true });
      }).catch(function (err) {
        toast(describeError(err) || T('clearFailed'), 'error');
      }).finally(function () {
        state.ui.clearing = false;
        updateSavebar();
      });
    });
  }

  // ---- Runtime summary rendering ----
  function noticeHtml(tone, iconName, title, help) {
    return '<div class="notice ' + tone + '">' + icon(iconName) + '<span>' + esc(title) + '</span>' + (help ? tip(help) : '') + '</div>';
  }
  function runtimeNoticesHtml(st) {
    var html = '';
    if (st.storage === 'error') html += noticeHtml('warn', 'database', T('storageErrorTitle'), T('storageErrorDesc'));
    if (!st.refreshEnabled) html += noticeHtml('neutral', 'info', T('refreshDisabledTitle'), T('refreshDisabledDesc'));
    return html;
  }
  function renderRuntime() {
    var st = state.ui.state;
    if (!st) return;
    $('live-state').title = state.ui.lastStateAt ? fmtFull(Math.floor(state.ui.lastStateAt / 1000)) : '';
    var note = st.dropped > 0 ? noticeHtml('neutral', 'info', T('droppedText', { n: st.dropped }), T('droppedTip')) : '';
    if (st.storage === 'error') note += noticeHtml('warn', 'database', T('storageErrorTitle'), T('storageErrorDesc'));
    $('history-notice').innerHTML = note;
    $('history-notice').hidden = !note;
    refreshSettingsContext();
  }
  function refreshSettingsContext() {
    var box = $('settings-context');
    var st = state.ui.state;
    if (!box || !st) return;
    var rt = runtimeSummary(st);
    var html = (rt.alert && st.storage !== 'error' ? noticeHtml('warn', 'shield', rt.desc) : '') + runtimeNoticesHtml(st);
    box.innerHTML = html;
    box.hidden = !html;
  }

  // ---- SVG line chart (no dependencies) ----
  function renderLineChart(container, rows, series, opts) {
    opts = opts || {};
    if (!container || !Array.isArray(rows) || !rows.length) return false;
    var active = series.filter(function (s) {
      return rows.some(function (r) { return typeof r[s.key] === 'number' && Number.isFinite(r[s.key]); });
    });
    if (!active.length) return false;
    var W = Math.max(300, Math.min(760, Math.floor(container.clientWidth || 720)));
    var H = opts.height || 220;
    if (W < 440) H = Math.min(H, 196);
    var padL = 38, padR = 12, padT = 12, padB = 25;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var minT = rows[0].at, maxT = rows[rows.length - 1].at;
    function xFor(t) {
      if (maxT === minT) return padL + plotW / 2;
      return padL + ((t - minT) / (maxT - minT)) * plotW;
    }
    function yFor(v) {
      return padT + (1 - clampPct(v) / 100) * plotH;
    }
    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="presentation" aria-hidden="true">'];
    // Horizontal grid + y labels.
    [100, 75, 50, 25, 0].forEach(function (v) {
      var y = yFor(v);
      svg.push('<line class="chart-grid-line" x1="' + padL + '" y1="' + y.toFixed(2) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(2) + '"' + (v === 0 ? '' : ' stroke-dasharray="2 4"') + '/>');
      svg.push('<text class="chart-axis-label" x="' + (padL - 8) + '" y="' + (y + 3.5).toFixed(2) + '" text-anchor="end">' + v + '%</text>');
    });
    // X ticks.
    var n = rows.length;
    var tickIdx = [];
    if (n === 1) tickIdx = [0];
    else {
      var tickCount = W < 420 ? 2 : (W < 560 ? 3 : 4);
      for (var ti = 0; ti < tickCount; ti++) {
        var idx = Math.round(((n - 1) * ti) / (tickCount - 1));
        if (tickIdx.indexOf(idx) === -1) tickIdx.push(idx);
      }
    }
    var span = maxT - minT;
    var tickFmt = function (t) {
      var d = new Date(t * 1000);
      try {
        if (span !== 0 && span <= 2 * 86400) {
          return new Intl.DateTimeFormat(dateLocale(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
        }
        if (d.getFullYear() !== new Date().getFullYear()) {
          return new Intl.DateTimeFormat(dateLocale(), { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
        }
        return new Intl.DateTimeFormat(dateLocale(), { month: 'short', day: 'numeric' }).format(d);
      } catch (e) { return ''; }
    };
    tickIdx.forEach(function (idx, k) {
      var tx = xFor(rows[idx].at);
      var anchor = tickIdx.length === 1 ? 'middle' : (k === 0 ? 'start' : (k === tickIdx.length - 1 ? 'end' : 'middle'));
      svg.push('<text class="chart-axis-label" x="' + tx.toFixed(2) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '">' + esc(tickFmt(rows[idx].at)) + '</text>');
    });
    active.forEach(function (s, sIdx) {
      var cls = 's' + (sIdx % 2);
      var valid = [];
      rows.forEach(function (r) {
        if (typeof r[s.key] === 'number' && Number.isFinite(r[s.key])) valid.push({ t: r.at, v: r[s.key], x: xFor(r.at), y: yFor(r[s.key]) });
      });
      if (!valid.length) return;
      var d = '';
      var started = false;
      valid.forEach(function (p) {
        d += (started ? ' L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2);
        started = true;
      });
      if (opts.area && sIdx === 0 && valid.length > 1) {
        var areaD = d + ' L' + valid[valid.length - 1].x.toFixed(2) + ' ' + yFor(0).toFixed(2) + ' L' + valid[0].x.toFixed(2) + ' ' + yFor(0).toFixed(2) + ' Z';
        svg.push('<path class="chart-area ' + cls + '" d="' + areaD + '"/>');
      }
      svg.push('<path class="chart-line ' + cls + '" d="' + d + '"/>');
      if (valid.length <= 40 || opts.alwaysDots) {
        valid.forEach(function (p) {
          svg.push('<circle class="chart-dot ' + cls + '" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="' + (valid.length > 16 ? 2.1 : 2.6) + '"/>');
        });
      } else {
        var last = valid[valid.length - 1];
        svg.push('<circle class="chart-dot ' + cls + '" cx="' + last.x.toFixed(2) + '" cy="' + last.y.toFixed(2) + '" r="2.8"/>');
      }
    });
    svg.push('</svg>');
    container.innerHTML = '<div class="chart-shell" tabindex="0" role="img" aria-label="' + esc(opts.ariaLabel || '') + '">' + svg.join('') + '<div class="chart-tip" hidden></div></div>';
    var shell = container.querySelector('.chart-shell');
    var tip = shell.querySelector('.chart-tip');
    var activeIndex = rows.length - 1;
    function tipHtml(idx) {
      var r = rows[idx];
      var h = '<div class="chart-tip-time">' + esc(fmtFull(r.at)) + '</div>';
      active.forEach(function (s, sIdx) {
        var v = r[s.key];
        h += '<div class="chart-tip-row"><span class="chart-tip-label"><span class="tip-dot s' + (sIdx % 2) + '"></span>' + esc(s.label) + '</span><span class="chart-tip-val">' + (typeof v === 'number' && Number.isFinite(v) ? esc(fmtPct(v)) : '—') + '</span></div>';
      });
      return h;
    }
    function showTip(idx) {
      if (!rows.length) return;
      activeIndex = Math.max(0, Math.min(rows.length - 1, idx));
      tip.innerHTML = tipHtml(activeIndex);
      var pct = (xFor(rows[activeIndex].at) / W) * 100;
      tip.style.left = Math.max(16, Math.min(84, pct)) + '%';
      tip.hidden = false;
      var label = (opts.ariaLabel || '') + ' ' + T('trendPoint', { i: activeIndex + 1, n: rows.length });
      shell.setAttribute('aria-label', label);
    }
    function hideTip() { tip.hidden = true; }
    function nearest(clientX) {
      var rect = shell.getBoundingClientRect();
      if (!rect.width) return activeIndex;
      var svgX = ((clientX - rect.left) / rect.width) * W;
      var best = 0, bestDist = Infinity;
      rows.forEach(function (r, i) {
        var dist = Math.abs(xFor(r.at) - svgX);
        if (dist < bestDist) { bestDist = dist; best = i; }
      });
      return best;
    }
    shell.addEventListener('pointermove', function (e) { showTip(nearest(e.clientX)); });
    shell.addEventListener('pointerdown', function (e) { showTip(nearest(e.clientX)); });
    shell.addEventListener('pointerleave', hideTip);
    shell.addEventListener('focus', function () { showTip(activeIndex); });
    shell.addEventListener('blur', hideTip);
    shell.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); showTip(activeIndex - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); showTip(activeIndex + 1); }
      else if (e.key === 'Home') { e.preventDefault(); showTip(0); }
      else if (e.key === 'End') { e.preventDefault(); showTip(rows.length - 1); }
      else if (e.key === 'Escape') { hideTip(); }
    });
    return true;
  }

  // ---- Overview ----
  function accountCounts(st) {
    var counts = { total: st.accounts.length, available: 0, shortExhausted: 0, longExhausted: 0, stale: 0, unknown: 0, refreshFailed: 0, resetsSoon: 0, nearestReset: null };
    var now = nowSec();
    st.accounts.forEach(function (a) {
      if (isAvailableAccount(a)) counts.available++;
      if (a.status === 'exhausted_short') counts.shortExhausted++;
      if (a.status === 'exhausted_long') counts.longExhausted++;
      if (a.status === 'stale') counts.stale++;
      if (a.status === 'unknown') counts.unknown++;
      if (a.status === 'refresh_failed') counts.refreshFailed++;
      var resetsSoon = false;
      [a.short, a.long].forEach(function (w) {
        var ts = windowResetAt(w);
        if (ts != null) {
          var diff = ts - now;
          if (diff > 0 && diff <= 3600) {
            resetsSoon = true;
            if (counts.nearestReset == null || ts < counts.nearestReset) counts.nearestReset = ts;
          }
        }
      });
      if (resetsSoon) counts.resetsSoon++;
    });
    return counts;
  }
  function cardHead(id, title, help, extra) {
    return '<div class="card-head"><div class="card-title-row"><h2 id="' + id + '" class="card-title">' + esc(title) + '</h2>' + (help ? tip(help) : '') + '</div>' + (extra || '') + '</div>';
  }
  function emptyHtml(iconName, title, text, action) {
    return '<div class="table-empty"><div class="table-empty-icon">' + icon(iconName) + '</div><strong>' + esc(title) + '</strong>' + (text ? '<p>' + esc(text) + '</p>' : '') + (action || '') + '</div>';
  }
  function statHtml(label, help, value, tone) {
    return '<div class="stat ' + (tone || '') + '"><div class="stat-label">' + esc(label) + tip(help) + '</div><div class="stat-value">' + value + '</div></div>';
  }
  function eventTableHtml(events) {
    var resolve = buildRefResolver();
    return '<div class="table-scroll"><table class="data-table history-table"><caption class="sr-only">' + esc(T('navHistory')) + '</caption><thead><tr>' +
      '<th scope="col">' + esc(T('colTime')) + '</th><th scope="col">' + esc(T('colModel')) + '</th>' +
      '<th scope="col">' + esc(T('colAccount')) + tip(T('tipEventAccount')) + '</th>' +
      '<th scope="col">' + esc(T('colMode')) + '</th><th scope="col">' + esc(T('colReason')) + '</th>' +
      '<th scope="col" class="right">' + esc(T('colLatency')) + tip(T('tipLatency')) + '</th></tr></thead><tbody>' +
      events.map(function (e) { return eventRowHtml(e, resolve); }).join('') + '</tbody></table></div>';
  }
  function eventRowHtml(e, resolve) {
    var at = asTs(e.at), rec = asText(e.recommended), act = asText(e.actual);
    var different = differentKnownAccounts(rec, act, resolve);
    var note = !act ? (rec ? T('eventOnlyRecommended') : '') : (different ? T('eventRecommended', { name: rec }) : '');
    var why = [];
    [e.affinity === true ? T('eSessionAffinity') : '', eventFallbackText(e), eventReason(e)].forEach(function (x) { if (x && why.indexOf(x) === -1) why.push(x); });
    var pool = asNum(e.count) != null ? T('recentCandidates', { n: asNum(e.count), p: asNum(e.priority) != null ? asNum(e.priority) : '—' }) : '';
    return '<tr>' +
      '<td class="time-cell"><span class="time-main" title="' + esc(fmtFull(at)) + '">' + esc(fmtAgo(at)) + '</span></td>' +
      '<td class="model-cell">' + esc(asText(e.model) || '—') + '</td>' +
      '<td><span class="strong">' + esc(act || rec || '—') + '</span>' + (note ? '<span class="cell-sub' + (different ? ' differs' : '') + '">' + esc(note) + '</span>' : '') + '</td>' +
      '<td>' + modeBadge(asText(e.mode)) + '</td>' +
      '<td class="reason-cell"' + (pool ? ' data-tip="' + esc(why.concat(pool).join(' · ')) + '"' : '') + '>' + esc(why[0] || '—') + '</td>' +
      '<td class="num right">' + esc(fmtLatency(asNum(e.micros))) + '</td></tr>';
  }
  function renderOverview() {
    var root = $('page-overview');
    var st = state.ui.state;
    if (!root || !st) return;
    var overviewFocus = captureFocus(root);
    var rt = runtimeSummary(st), c = accountCounts(st);
    var notices = runtimeNoticesHtml(st);
    var html = notices ? '<div class="notice-stack">' + notices + '</div>' : '';
    html += '<section class="card hero ' + rt.tone + '"><div class="hero-main"><h2><span class="hero-dot" aria-hidden="true"></span>' + esc(rt.label) + '</h2><p>' + esc(rt.desc) + '</p></div>' +
      '<dl class="hero-facts"><div><dt>' + esc(T('summaryStrategy')) + tip(T('tipStrategy')) + '</dt><dd>' + esc(strategyText(st.strategy)) + '</dd></div>' +
      '<div><dt>' + esc(T('summaryAffinity')) + tip(T('tipAffinity')) + '</dt><dd>' + esc(affinityText(st.affinity)) + '</dd></div></dl>' +
      '<button class="btn" type="button" data-action="go-settings">' + esc(T('changeMode')) + '</button></section>';

    var exhausted = c.shortExhausted + c.longExhausted, stale = c.stale + c.unknown + c.refreshFailed;
    html += '<section class="card stats">' +
      statHtml(T('statAvailable'), T('tipAvailable'), c.available + '<small> / ' + c.total + '</small>') +
      statHtml(T('statExhausted'), T('tipExhausted', { short: c.shortExhausted, long: c.longExhausted }), exhausted, exhausted ? 'danger' : '') +
      statHtml(T('statStale'), T('tipStale', { stale: c.stale, unknown: c.unknown, failed: c.refreshFailed }), stale, stale ? 'warn' : '') +
      statHtml(T('statReset'), T('tipReset'), c.resetsSoon) + '</section>';

    var dist = st.distribution.slice().sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
    var distTotal = dist.reduce(function (sum, d) { return sum + d.count; }, 0);
    var distHtml = dist.length ? '<div class="dist-list">' + dist.map(function (d) {
      var pct = Math.round((d.count / distTotal) * 100), name = d.name || T('distributionUnknown');
      return '<div class="dist-row"><div class="dist-top"><span class="dist-name" title="' + esc(name) + '">' + esc(name) + '</span><span class="dist-val">' + esc(T('distributionCount', { n: d.count })) + '<span class="sub">' + pct + '%</span></span></div><div class="dist-track"><div class="dist-bar" style="width:' + Math.max(2, pct) + '%"></div></div></div>';
    }).join('') + '</div>' : emptyHtml('list', T('distributionEmpty'));
    html += '<div class="overview-panels"><section class="card chart-card" aria-labelledby="trend-title">' + cardHead('trend-title', T('trendTitle'), T('trendDesc')) + '<div id="overview-trend-chart" class="chart-area"></div></section>' +
      '<section class="card dist-card" aria-labelledby="dist-title">' + cardHead('dist-title', T('distributionTitle'), T('distributionDesc')) + distHtml + '</section></div>';

    var events = st.events.slice().sort(function (a, b) { return (asNum(b.at) || 0) - (asNum(a.at) || 0); }).slice(0, 5);
    html += '<section class="card table-card" aria-labelledby="recent-title">' + cardHead('recent-title', T('recentTitle'), T('recentDesc'),
      events.length ? '<button class="card-link" type="button" data-action="go-history">' + esc(T('viewAll')) + icon('chevronRight') + '</button>' : '') +
      (events.length ? eventTableHtml(events) : emptyHtml('history', T('recentEmpty'), T('recentEmptyHint'))) + '</section>';
    root.innerHTML = html;

    var chartEl = $('overview-trend-chart'), trend = st.trend;
    if (trend.length < 2 || !renderLineChart(chartEl, trend, [{ key: 'remaining', label: T('windowLongLabel') }], { area: true, height: 224, ariaLabel: T('trendAria', { n: trend.length }) })) {
      chartEl.innerHTML = emptyHtml('trend', T('trendEmpty'), trend.length ? T('trendLatest', { pct: fmtPct(trend[0].remaining) }) : '');
    }
    restoreFocus(root, overviewFocus);
  }
  function eventFallbackText(e) {
    var fb = e.fallback;
    if (typeof fb === 'boolean') return fb ? T('fallbackGeneric') : '';
    if (typeof fb === 'string') {
      var trimmed = fb.trim();
      if (!trimmed || ['none', 'false', 'no', 'null'].indexOf(trimmed.toLowerCase()) !== -1) return '';
      return reasonText(trimmed, true);
    }
    return '';
  }
  function eventReason(e) { return reasonText(e.reason, true); }

  // ---- Accounts page ----
  var accountControlsSig = '';
  function statusFilters() {
    return ['all', 'available', 'fresh', 'aging', 'stale', 'unknown', 'refresh_failed', 'exhausted_short', 'exhausted_long', 'cooldown', 'disabled'];
  }
  function statusFilterLabel(s) {
    if (s === 'all') return T('statusAll');
    if (s === 'available') return T('statusAvailable');
    return statusText(s);
  }
  function updateAccountControls() {
    var st = state.ui.state;
    if (!st) return;
    var priorities = [];
    st.accounts.forEach(function (a) { if (a.priority != null && priorities.indexOf(a.priority) === -1) priorities.push(a.priority); });
    priorities.sort(function (a, b) { return b - a; });
    var tierSel = $('accounts-tier');
    if (state.ui.accounts.tier !== 'all' && priorities.indexOf(Number(state.ui.accounts.tier)) === -1) state.ui.accounts.tier = 'all';
    if (statusFilters().indexOf(state.ui.accounts.status) === -1) state.ui.accounts.status = 'all';
    var sig = state.ui.lang + '|' + priorities.join(',');
    if (sig !== accountControlsSig) {
      accountControlsSig = sig;
      var statusSel = $('accounts-status');
      if (statusSel) {
        statusSel.innerHTML = statusFilters().map(function (s) { return '<option value="' + esc(s) + '">' + esc(statusFilterLabel(s)) + '</option>'; }).join('');
        statusSel.value = state.ui.accounts.status;
        statusSel.setAttribute('aria-label', T('filterStatusAria'));
      }
      if (tierSel) {
        tierSel.innerHTML = '<option value="all">' + esc(T('filterTierAll')) + '</option>' + priorities.map(function (p) {
          return '<option value="' + esc(String(p)) + '">' + esc(T('tierOption', { p: p })) + '</option>';
        }).join('');
        tierSel.value = state.ui.accounts.tier;
        tierSel.setAttribute('aria-label', T('filterTierAria'));
      }
    } else {
      if ($('accounts-status')) $('accounts-status').value = state.ui.accounts.status;
      var stSel = $('accounts-tier');
      if (stSel) stSel.value = state.ui.accounts.tier;
    }
    var hint2 = $('accounts-scroll-hint');
    if (hint2) hint2.textContent = T('scrollHint');
    var search = $('accounts-search');
    if (search) {
      search.placeholder = T('searchAccounts');
      search.setAttribute('aria-label', T('searchAccounts'));
      if (search.value !== state.ui.accounts.q) search.value = state.ui.accounts.q;
    }
    updateAccountActions();
  }
  function updateAccountActions() {
    var keys = selectedKeys();
    var selBtn = $('btn-refresh-selected');
    if (selBtn) {
      selBtn.hidden = keys.length === 0;
      selBtn.disabled = state.ui.refreshing;
      selBtn.classList.toggle('is-busy', state.ui.refreshing);
      var label = $('btn-refresh-selected-label');
      if (label) label.textContent = T('refreshSelected', { n: keys.length });
    }
    var allBtn = $('btn-refresh-all-accounts');
    if (allBtn) {
      allBtn.disabled = state.ui.refreshing;
      allBtn.classList.toggle('is-busy', state.ui.refreshing);
      var al = $('btn-refresh-all-label');
      if (al) al.textContent = T('refreshAll');
    }
  }
  function sortValue(a, key) {
    if (key === 'name') return a.name.toLowerCase();
    if (key === 'plan') return planText(a.plan).toLowerCase();
    if (key === 'priority') return a.priority;
    if (key === 'shortRemaining') return a.short ? a.short.remaining : null;
    if (key === 'shortReset') return windowResetAt(a.short);
    if (key === 'longRemaining') return a.long ? a.long.remaining : null;
    if (key === 'longReset') return windowResetAt(a.long);
    if (key === 'score') return a.score;
    if (key === 'rank') return a.rank && a.rank > 0 ? a.rank : null;
    if (key === 'status') return statusText(a.status).toLowerCase();
    if (key === 'source') return sourceText(a.source).toLowerCase();
    if (key === 'updated') return a.updated;
    if (key === 'next') return a.next;
    if (key === 'reason') return reasonText(a.reason, false).toLowerCase();
    return null;
  }
  function sortAccounts(list, key, dir) {
    var mul = dir === 'desc' ? -1 : 1;
    return list.slice().sort(function (a, b) {
      var va = sortValue(a, key), vb = sortValue(b, key);
      var aNull = va == null || va === '', bNull = vb == null || vb === '';
      if (aNull && bNull) return a.name.localeCompare(b.name, dateLocale());
      if (aNull) return 1;
      if (bNull) return -1;
      var cmp;
      if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
      else cmp = String(va).localeCompare(String(vb), dateLocale());
      if (cmp === 0) return a.name.localeCompare(b.name, dateLocale());
      return cmp * mul;
    });
  }
  function accountsFiltered() {
    var st = state.ui.state;
    if (!st) return [];
    var q = state.ui.accounts.q.trim().toLowerCase();
    var status = state.ui.accounts.status;
    var tier = state.ui.accounts.tier;
    var list = st.accounts.filter(function (a) {
      if (status === 'available') { if (!isAvailableAccount(a)) return false; }
      else if (status !== 'all') { if (a.status !== status) return false; }
      if (tier !== 'all') {
        if (a.priority == null || String(a.priority) !== String(tier)) return false;
      }
      if (q) {
        var hay = [a.name, a.key, a.plan, reasonText(a.reason, false), sourceText(a.source)].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    return sortAccounts(list, state.ui.accounts.sort, state.ui.accounts.dir);
  }
  var ACCOUNT_COLS = [
    ['name', 'colAccount', ''], ['rank', 'colRank', 'tipRank'], ['shortRemaining', 'windowShortLabel', 'tipShort'], ['longRemaining', 'windowLongLabel', 'tipLong'],
    ['status', 'colStatus', 'tipStatus'], ['priority', 'colPriority', 'tipPriority'], ['updated', 'factUpdated', '']
  ];
  function sortThHtml(col) {
    var key = col[0], label = T(col[1]), active = state.ui.accounts.sort === key;
    var ariaSort = active ? (state.ui.accounts.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return '<th scope="col" class="' + (key === 'name' ? 'col-name' : '') + '" aria-sort="' + ariaSort + '"><button class="th-sort" type="button" data-sort-key="' + esc(key) + '">' + esc(label) +
      '<span class="sort-icon" aria-hidden="true"><span class="sort-both">' + icon('sort') + '</span><span class="sort-up">' + icon('sortUp') + '</span><span class="sort-down">' + icon('sortDown') + '</span></span></button>' + (col[2] ? tip(T(col[2], { min: state.ui.state.config.minimumHours })) : '') + '</th>';
  }
  function renderAccountsEmpty() {
    if (!state.ui.state.accounts.length) return emptyHtml('accounts', T('emptyAccountsTitle'), T('emptyAccountsText'), '<button class="btn" type="button" data-action="reload-state">' + icon('refresh') + '<span>' + esc(T('retryLoad')) + '</span></button>');
    return emptyHtml('search', T('emptyFilteredTitle'), '', '<button class="btn" type="button" data-action="clear-account-filters">' + esc(T('clearFilters')) + '</button>');
  }
  function windowCell(win, low) {
    var v = win ? win.remaining : null;
    if (v == null) return '<span class="account-ref-muted">' + esc(T('noData')) + '</span>';
    var r = fmtReset(win);
    return '<div class="quota-top"><span class="quota-pct">' + esc(fmtPct(v)) + '</span><span class="quota-reset' + (r.due ? ' due' : '') + '" title="' + esc(r.title) + '">' + esc(r.text === '—' ? '' : r.due ? r.text : T('resetShort', { duration: r.text })) + '</span></div>' + meter(v, toneFor(v, low, 30), fmtPct(v));
  }
  function accountRowHtml(a, topPriority) {
    var cfg = state.ui.state.config;
    var selected = !!state.ui.accounts.selected[a.key];
    var reason = reasonText(a.reason, false);
    var ranked = a.rank != null && a.rank > 0;
    return '<tr class="' + (selected ? 'row-selected' : '') + '" data-row-key="' + esc(a.key) + '">' +
      '<td class="col-check"><input type="checkbox" data-account-check="' + esc(a.key) + '"' + (selected ? ' checked' : '') + ' aria-label="' + esc(T('selectAccountAria', { name: a.name })) + '"></td>' +
      '<td class="col-name"><button class="account-link" type="button" data-action="open-account" data-key="' + esc(a.key) + '" title="' + esc(T('detailsFor', { name: a.name })) + '"><span class="link-name">' + esc(a.name) + '</span>' + icon('chevronRight') + '</button><span class="cell-sub">' + esc(planText(a.plan)) + '</span></td>' +
      '<td>' + (ranked ? '<span class="rank' + (a.rank === 1 ? ' first' : '') + '">#' + esc(a.rank) + '</span><span class="score">' + esc(fmtScore(a.score)) + '</span>' : '<span class="account-ref-muted">—</span>') + '</td>' +
      '<td class="quota-cell">' + windowCell(a.short, cfg.protect ? cfg.threshold : 10) + '</td>' +
      '<td class="quota-cell">' + windowCell(a.long, 10) + '</td>' +
      '<td class="status-cell">' + statusBadge(a.status) + (reason && reason !== statusText(a.status) ? '<span class="cell-sub"' + (a.failure ? ' data-tip="' + esc(T('factFailure') + ': ' + a.failure) + '"' : '') + '>' + esc(reason) + '</span>' : '') + '</td>' +
      '<td><span class="prio' + (a.priority != null && a.priority === topPriority ? ' top' : '') + '">' + (a.priority != null ? esc(a.priority) : '—') + '</span></td>' +
      '<td class="time-cell"><span title="' + esc(fmtFull(a.updated)) + '">' + esc(fmtAgo(a.updated)) + '</span></td>' +
      '<td><button class="row-action" type="button" data-action="refresh-account" data-key="' + esc(a.key) + '" data-refresh-button aria-label="' + esc(T('refreshOneAria', { name: a.name })) + '" title="' + esc(T('refreshOne')) + '"><span class="btn-spinner" aria-hidden="true"></span>' + icon('refresh') + '</button></td></tr>';
  }
  function renderAccountsTable() {
    var st = state.ui.state;
    var root = $('accounts-table-root');
    if (!st || !root) return;
    var tableFocus = captureFocus(root);
    var list = accountsFiltered();
    var total = st.accounts.length;
    var countEl = $('accounts-count');
    if (countEl) countEl.textContent = T('displayCount', { shown: list.length, total: total });
    updateAccountActions();
    if (!list.length) {
      root.innerHTML = renderAccountsEmpty();
      updateOverflowHint(root);
      return;
    }
    var topPriority = null;
    st.accounts.forEach(function (a) { if (a.priority != null && (topPriority == null || a.priority > topPriority)) topPriority = a.priority; });
    var visibleKeys = list.map(function (a) { return a.key; });
    var allSelected = visibleKeys.length > 0 && visibleKeys.every(function (k) { return !!state.ui.accounts.selected[k]; });
    var someSelected = visibleKeys.some(function (k) { return !!state.ui.accounts.selected[k]; });
    var html = '<div class="table-scroll"><table class="data-table accounts-table"><caption class="sr-only">' + esc(T('navAccounts')) + '</caption><thead><tr>' +
      '<th scope="col" class="col-check"><input type="checkbox" id="accounts-check-all"' + (allSelected ? ' checked' : '') + ' aria-label="' + esc(T('selectAllAria')) + '"></th>';
    html += ACCOUNT_COLS.map(sortThHtml).join('') + '<th scope="col"><span class="sr-only">' + esc(T('refreshOne')) + '</span></th></tr></thead><tbody>';
    list.forEach(function (a) { html += accountRowHtml(a, topPriority); });
    html += '</tbody></table></div>';
    root.innerHTML = html;
    var checkAll = $('accounts-check-all');
    if (checkAll) checkAll.indeterminate = !allSelected && someSelected;
    updateOverflowHint(root);
    updateBusyUI();
    restoreFocus(root, tableFocus);
  }

  // ---- History page ----
  var historyControlsSig = '';
  function updateHistoryControls() {
    var st = state.ui.state;
    if (!st) return;
    var sig = state.ui.lang;
    if (sig !== historyControlsSig) {
      historyControlsSig = sig;
      var outSel = $('history-outcome');
      if (outSel) {
        outSel.innerHTML = [['all', T('outcomeAll')], ['observe', T('outcomeObserve')], ['pace', T('outcomePace')], ['fallback', T('outcomeFallback')], ['affinity', T('outcomeAffinity')], ['native', T('outcomeNative')]].map(function (p) {
          return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>';
        }).join('');
        outSel.value = state.ui.history.outcome;
        outSel.setAttribute('aria-label', T('filterOutcomeAria'));
      }
    } else {
      var os = $('history-outcome');
      if (os) os.value = state.ui.history.outcome;
    }
    var search = $('history-search');
    if (search) {
      search.placeholder = T('searchHistory');
      search.setAttribute('aria-label', T('searchHistory'));
      if (search.value !== state.ui.history.q) search.value = state.ui.history.q;
    }
    var hhint = $('history-scroll-hint');
    if (hhint) hhint.textContent = T('historyScrollHint');
  }
  function buildRefResolver() {
    var byName = Object.create(null);
    if (!state.ui.state) return function () { return null; };
    state.ui.state.accounts.forEach(function (a) {
      if (!byName[a.name]) byName[a.name] = a.key;
      else if (byName[a.name] !== a.key) byName[a.name] = null; // ambiguous desensitized names
    });
    return function (ref) {
      ref = asText(ref);
      if (!ref) return null;
      var accounts = state.ui.state ? state.ui.state.accounts : [];
      for (var i = 0; i < accounts.length; i++) { if (accounts[i].key === ref) return ref; }
      return Object.prototype.hasOwnProperty.call(byName, ref) ? byName[ref] : null;
    };
  }
  function differentKnownAccounts(rec, act, resolve) {
    if (!rec || !act || rec === act) return false;
    var ra = resolve(rec), rb = resolve(act);
    return ra != null && rb != null && ra !== rb;
  }
  function filterHistory(events) {
    var q = state.ui.history.q.trim().toLowerCase();
    var outcome = state.ui.history.outcome;
    return events.filter(function (e) {
      if (outcome === 'observe' && asText(e.mode) !== 'observe') return false;
      if (outcome === 'pace' && asText(e.mode) !== 'pace') return false;
      if (outcome === 'native' && asText(e.mode) !== 'native') return false;
      if (outcome === 'fallback' && !eventFallbackText(e) && e.fallback !== true) return false;
      if (outcome === 'affinity' && e.affinity !== true) return false;
      if (q) {
        var hay = [e.model, e.recommended, e.actual, e.reason, eventFallbackText(e), e.mode, reasonText(e.reason, true)].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) { return (asNum(b.at) || 0) - (asNum(a.at) || 0); });
  }
  function historyFilterActive() { return state.ui.history.q.trim() !== '' || state.ui.history.outcome !== 'all'; }
  function renderHistoryTable() {
    var st = state.ui.state;
    var root = $('history-table-root');
    var pager = $('history-pagination');
    if (!st || !root || !pager) return;
    var historyFocus = captureFocus(pager) || captureFocus(root);
    var all = filterHistory(st.events);
    var total = all.length;
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.ui.history.page > pages) state.ui.history.page = pages;
    if (state.ui.history.page < 1) state.ui.history.page = 1;
    var from = total === 0 ? 0 : (state.ui.history.page - 1) * PAGE_SIZE + 1;
    var to = Math.min(total, state.ui.history.page * PAGE_SIZE);
    var slice = all.slice(from === 0 ? 0 : from - 1, to);
    var countEl = $('history-count');
    if (countEl) countEl.textContent = T('historyCount', { n: total });
    if (!total) {
      var filtered = historyFilterActive() && st.events.length > 0;
      root.innerHTML = filtered ? emptyHtml('search', T('historyEmptyTitle'), '', '<button class="btn" type="button" data-action="clear-history-filters">' + esc(T('clearFilters')) + '</button>') : emptyHtml('history', T('recentEmpty'), T('recentEmptyHint'));
      pager.innerHTML = '';
      updateOverflowHint(root);
      restoreFocus(pager, historyFocus);
      return;
    }
    root.innerHTML = eventTableHtml(slice);
    updateOverflowHint(root);
    pager.innerHTML = '<span class="pagination-info">' + esc(T('pageInfo', { from: from, to: to, total: total })) + '</span>' +
      '<div class="pagination-actions"><button class="btn small" type="button" data-action="history-prev"' + (state.ui.history.page <= 1 ? ' disabled' : '') + '>' + icon('chevronLeft') + '<span>' + esc(T('prevPage')) + '</span></button>' +
      '<span class="page-number current" aria-current="page">' + esc(T('pageNumber', { page: state.ui.history.page, pages: pages })) + '</span>' +
      '<button class="btn small" type="button" data-action="history-next"' + (state.ui.history.page >= pages ? ' disabled' : '') + '><span>' + esc(T('nextPage')) + '</span>' + icon('chevronRight') + '</button></div>';
    restoreFocus(pager, historyFocus);
  }
  function updateControlsLanguage() {
    updateAccountControls();
    updateHistoryControls();
  }

  // ---- Settings page ----
  state.ui.settingsBuiltLang = '';
  function unitLabel(unit) {
    var map = { minutes: 'unitMinutes', seconds: 'unitSeconds', accounts: 'unitAccounts', percent: 'unitPercent', hours: 'unitHours', days: 'unitDays', records: 'unitRecords' };
    return T(map[unit] || 'unitPercent');
  }
  function fieldLabel(key) { return T('field' + key.charAt(0).toUpperCase() + key.slice(1)); }
  function helpLabel(key) { return T('help' + key.charAt(0).toUpperCase() + key.slice(1)); }
  function numberInputHtml(f) {
    var key = esc(f.key);
    return '<div class="input-wrap"><input id="cfg-' + key + '" type="number" inputmode="decimal" data-config="' + key + '" min="' + esc(f.min) + '" max="' + esc(f.max) + '" step="' + (f.kind === 'int' ? '1' : 'any') + '" aria-label="' + esc(fieldLabel(f.key)) + '" aria-describedby="err-' + key + '"><span class="input-unit">' + esc(unitLabel(f.unit)) + '</span></div>';
  }
  function fieldErrorHtml(key) { return '<p class="field-error" id="err-' + esc(key) + '" data-error-for="' + esc(key) + '" aria-live="polite"></p>'; }
  function numberFieldHtml(f) {
    return '<div class="field" data-field="' + esc(f.key) + '"><div class="field-label"><label for="cfg-' + esc(f.key) + '">' + esc(fieldLabel(f.key)) + '</label>' + tip(helpLabel(f.key)) + '</div>' + numberInputHtml(f) + fieldErrorHtml(f.key) + '</div>';
  }
  function switchFieldHtml(key, extra) {
    return '<div class="setting-row" data-field="' + esc(key) + '"><div class="setting-copy"><label for="cfg-' + esc(key) + '">' + esc(fieldLabel(key)) + '</label><span id="help-' + esc(key) + '">' + esc(helpLabel(key)) + '</span></div>' +
      '<div class="setting-control">' + (extra || '') + '<label class="switch"><input id="cfg-' + esc(key) + '" type="checkbox" data-config="' + esc(key) + '" aria-label="' + esc(fieldLabel(key)) + '" aria-describedby="help-' + esc(key) + '"><span class="switch-track" aria-hidden="true"></span></label></div></div>';
  }
  function modeCardHtml(mode, iconName, nameKey, descKey, tipKey) {
    return '<div class="mode-card" data-mode-card="' + esc(mode) + '"><label><input type="radio" name="pace-working-mode" value="' + esc(mode) + '" data-config="mode">' +
      '<span class="mode-icon">' + icon(iconName) + '</span><span class="mode-copy"><span class="mode-name">' + esc(T(nameKey)) + '</span><span class="mode-desc">' + esc(T(descKey)) + '</span></span></label>' + tip(T(tipKey)) + '</div>';
  }
  function settingsSection(id, title, help, body) {
    return '<section class="card settings-section" aria-labelledby="sec-' + id + '">' + cardHead('sec-' + id, title, help) + '<div class="settings-section-body">' + body + '</div></section>';
  }
  function actionRowHtml(title, help, button) {
    return '<div class="setting-row"><div class="setting-copy inline"><strong>' + esc(title) + '</strong>' + tip(help) + '</div>' + button + '</div>';
  }
  function renderSettingsOnce() {
    var root = $('settings-root');
    if (!root || !state.ui.state || state.ui.settingsBuiltLang === state.ui.lang) return;
    state.ui.settingsBuiltLang = state.ui.lang;
    var fields = function (group) {
      return FIELD_DEFS.filter(function (f) { return f.group === group && f.kind !== 'bool' && f.key !== 'threshold'; }).map(numberFieldHtml).join('');
    };
    var group = function (title, name) { return '<h3>' + esc(title) + '</h3><div class="form-grid">' + fields(name) + '</div>'; };
    var html = '<div class="settings-form">' +
      settingsSection('mode', T('secMode'), '', '<div class="mode-grid" role="radiogroup" aria-labelledby="sec-mode">' +
        modeCardHtml('observe', 'eye', 'modeObserve', 'modeObserveDesc', 'tipObserve') +
        modeCardHtml('pace', 'gauge', 'modePace', 'modePaceDesc', 'tipPace') +
        modeCardHtml('native', 'shield', 'modeNative', 'modeNativeDesc', 'tipNative') + '</div>') +
      settingsSection('quota', T('secQuota'), '',
        '<div class="setting-row"><div class="setting-copy inline"><strong id="freq-label">' + esc(T('frequency')) + '</strong>' + tip(T('tipFrequency')) + '</div>' +
        '<div class="segmented" role="radiogroup" aria-labelledby="freq-label">' + ['eco', 'balanced', 'fast', 'custom'].map(function (name) {
          return '<label><input type="radio" name="pace-frequency" value="' + name + '" data-frequency><span>' + esc(T({ eco: 'freqEco', balanced: 'freqBalanced', fast: 'freqFast', custom: 'freqCustom' }[name])) + '</span></label>';
        }).join('') + '</div></div>' +
        switchFieldHtml('protect', '<div class="inline-number"><span>' + esc(T('fieldThreshold')) + '</span>' + numberInputHtml(FIELD_BY_KEY.threshold) + '</div>') + fieldErrorHtml('threshold') +
        switchFieldHtml('startupRefresh')) +
      '<details class="card settings-section advanced" id="settings-advanced"><summary><span class="card-title">' + esc(T('advanced')) + '</span>' + icon('chevronDown') + '</summary><div class="settings-section-body">' +
        group(T('secRefresh'), 'refresh') + group(T('secSchedule'), 'schedule') + group(T('secRecord'), 'records') +
        actionRowHtml(T('clearTitle'), T('clearText'), '<button class="btn danger" type="button" data-action="clear-history" data-clear-button><span class="btn-spinner" aria-hidden="true"></span><span>' + esc(T('clearButton')) + '</span></button>') + '</div></details>' +
      settingsSection('scenario', T('secScenario'), T('tipScenario'), '<ul class="scenario-list">' + SCENARIOS.map(function (item, i) {
        return '<li><div><strong>' + esc(T('scene' + item.key)) + '</strong><span>' + esc(T('scene' + item.key + 'Do')) + '</span></div>' +
          (item.patch ? '<button type="button" class="btn small" data-action="apply-scenario" data-key="' + i + '">' + esc(T('apply')) + '</button>' : tip(T('tipRole'))) + '</li>';
      }).join('') + '</ul>') +
      '<div class="savebar" id="savebar" role="group" aria-label="' + esc(T('save')) + '"><div id="save-state" class="save-state"><span class="save-dot" aria-hidden="true"></span><span id="save-text" role="status" aria-live="polite"></span></div>' +
      '<div class="save-actions"><button class="btn" type="button" data-action="discard-settings" data-discard-button>' + esc(T('discard')) + '</button>' +
      '<button class="btn primary" type="button" data-action="save-settings" data-save-button><span class="btn-spinner" aria-hidden="true"></span><span id="save-label">' + esc(T('save')) + '</span></button></div></div></div>';
    root.innerHTML = html;
    syncSettingsInputs();
  }
  function syncSettingsInputs() {
    var root = $('settings-root');
    var draft = state.ui.draft;
    if (!root || !draft || state.ui.settingsBuiltLang !== state.ui.lang) return;
    root.querySelectorAll('[data-config]').forEach(function (input) {
      var key = input.getAttribute('data-config');
      if (key === 'mode') {
        input.checked = input.value === draft.mode;
      } else if (input.type === 'checkbox') {
        input.checked = !!draft[key];
      } else {
        if (document.activeElement !== input) input.value = Number.isFinite(draft[key]) ? String(draft[key]) : '';
      }
    });
    refreshSettingsControls();
  }
  function refreshSettingsControls() {
    var root = $('settings-root');
    var draft = state.ui.draft;
    if (!root || !draft || state.ui.settingsBuiltLang !== state.ui.lang) return;
    root.querySelectorAll('[data-mode-card]').forEach(function (card) {
      var selected = card.getAttribute('data-mode-card') === draft.mode;
      card.classList.toggle('is-selected', selected);
    });
    var thresholdInput = root.querySelector('[data-config="threshold"]');
    if (thresholdInput) {
      var protectOff = !draft.protect;
      thresholdInput.disabled = protectOff;
      var field = thresholdInput.closest('.inline-number');
      if (field) field.classList.toggle('is-disabled', protectOff);
    }
    var frequency = currentFrequency(draft);
    root.querySelectorAll('[data-frequency]').forEach(function (input) { input.checked = input.value === frequency; });
    root.querySelectorAll('[data-action="apply-scenario"]').forEach(function (button) {
      var active = matchesPatch(draft, SCENARIOS[Number(button.getAttribute('data-key'))].patch);
      button.disabled = active;
      button.textContent = active ? T('applied') : T('apply');
    });
    var errors = validateDraft();
    FIELD_DEFS.forEach(function (f) {
      if (f.kind === 'bool') return;
      var input = root.querySelector('[data-config="' + f.key + '"]');
      var errEl = root.querySelector('[data-error-for="' + f.key + '"]');
      var message = errors[f.key] || '';
      if (errEl) errEl.textContent = message;
      if (input) {
        if (message) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    });
    updateSavebar(errors);
  }
  function updateSavebar(errors) {
    var root = $('settings-root');
    if (!root || state.ui.settingsBuiltLang !== state.ui.lang) return;
    var st = state.ui.state;
    if (!st) return;
    var dirty = !configsEqual(state.ui.draft, state.ui.savedConfig);
    state.ui.settingsDirty = dirty;
    var errs = errors || validateDraft();
    var invalid = Object.keys(errs).length > 0;
    if (invalid && Object.keys(errs).some(function (k) { return k !== 'threshold'; })) $('settings-advanced').open = true;
    var busy = state.ui.saving;
    $('savebar').hidden = !dirty && !busy;
    var saveState = $('save-state');
    var saveText = $('save-text');
    if (saveText) {
      if (state.ui.saving) saveText.textContent = T('savingSummary');
      else if (invalid) saveText.textContent = T('invalidSummary');
      else if (dirty) saveText.textContent = T('unsaved');
      else saveText.textContent = T('allSaved');
    }
    if (saveState) {
      saveState.classList.toggle('dirty', dirty && !invalid && !busy);
      saveState.classList.toggle('invalid', invalid && !busy);
    }
    var saveBtn = root.querySelector('[data-save-button]');
    if (saveBtn) {
      saveBtn.disabled = !dirty || invalid || busy || state.ui.clearing;
      saveBtn.classList.toggle('is-busy', busy);
      var sl = $('save-label');
      if (sl) sl.textContent = busy ? T('saving') : T('save');
    }
    var discardBtn = root.querySelector('[data-discard-button]');
    if (discardBtn) discardBtn.disabled = !dirty || busy || state.ui.clearing;
    var clearBtn = root.querySelector('[data-clear-button]');
    if (clearBtn) {
      clearBtn.disabled = state.ui.clearing || busy;
      clearBtn.classList.toggle('is-busy', state.ui.clearing);
    }
  }
  function refreshSettingsValues() {
    if (state.ui.settingsBuiltLang !== state.ui.lang) { renderSettingsOnce(); return; }
    if (!state.ui.settingsDirty) syncSettingsInputs();
    else refreshSettingsControls();
  }
  function onSettingsInput(target) {
    if (target && target.matches('[data-frequency]')) {
      if (target.value === 'custom') $('settings-advanced').open = true;
      else fillDraft(FREQUENCIES[target.value]);
      return;
    }
    if (!target || !target.matches || !target.matches('[data-config]')) return;
    var key = target.getAttribute('data-config');
    if (key === 'mode') {
      state.ui.draft.mode = target.value;
    } else if (target.type === 'checkbox') {
      state.ui.draft[key] = target.checked;
    } else {
      state.ui.draft[key] = target.value.trim() === '' ? NaN : Number(target.value);
    }
    refreshSettingsControls();
  }

  // ---- Account drawer ----
  function currentDrawerAccount() {
    var st = state.ui.state;
    if (!st || !state.ui.drawer.key) return null;
    for (var i = 0; i < st.accounts.length; i++) {
      if (st.accounts[i].key === state.ui.drawer.key) return st.accounts[i];
    }
    return null;
  }
  function openDrawer(key) {
    if (!key) return;
    var d = state.ui.drawer;
    if (d.closeTimer) { clearTimeout(d.closeTimer); d.closeTimer = null; }
    d.open = true;
    d.key = key;
    d.lastFocus = document.activeElement;
    d.history = null;
    d.token++;
    var shell = $('drawer-shell');
    shell.hidden = false;
    // Next frame lets the slide transition run.
    window.requestAnimationFrame(function () { shell.classList.add('open'); });
    var app = document.querySelector('.app');
    if (app) { app.setAttribute('inert', ''); app.setAttribute('aria-hidden', 'true'); }
    document.body.style.overflow = 'hidden';
    renderDrawer();
    loadDrawerHistory(key);
    var closeBtn = shell.querySelector('.drawer-head [data-action="close-drawer"]');
    if (closeBtn) { try { closeBtn.focus(); } catch (e) {} }
  }
  function closeDrawer() {
    var d = state.ui.drawer;
    if (!d.open) return;
    d.open = false;
    d.token++;
    var shell = $('drawer-shell');
    shell.classList.remove('open');
    var app = document.querySelector('.app');
    if (app) { app.removeAttribute('inert'); app.removeAttribute('aria-hidden'); }
    document.body.style.overflow = '';
    var finish = function () {
      if (!state.ui.drawer.open) {
        shell.hidden = true;
        $('drawer-body').innerHTML = '';
      }
    };
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) finish(); else d.closeTimer = setTimeout(finish, 220);
    var focusTarget = d.lastFocus;
    d.key = null;
    d.lastFocus = null;
    d.history = null;
    if (focusTarget && document.contains(focusTarget) && focusTarget.focus) { try { focusTarget.focus(); } catch (e) {} }
  }
  function windowCardHtml(win, kind) {
    var cfg = state.ui.state.config;
    var label = kind === 'short' ? T('windowShortLabel') : T('windowLongLabel');
    if (!win) {
      return '<div class="window-card"><div class="window-head"><span>' + esc(label) + '</span>' + tip(T('windowUnknownNote')) + '</div><div class="window-big unavailable">' + esc(T('noData')) + '</div></div>';
    }
    var low = kind === 'short' ? (cfg.protect ? cfg.threshold : 10) : 10;
    var pct = win.remaining;
    var big = pct == null ? '<div class="window-big unavailable">' + esc(T('noData')) + '</div>' : '<div class="window-big">' + esc(fmtPct(pct).replace('%', '')) + '<small>%</small></div>';
    var ts = windowResetAt(win);
    var resetBlock;
    if (ts == null) {
      resetBlock = '<div class="window-reset"><span>' + esc(T('windowUnknownReset')) + '</span></div>';
    } else {
      var diff = ts - nowSec();
      var main = diff > 0 ? T('windowResetsIn', { duration: fmtDuration(diff) }) : T('windowEnded');
      resetBlock = '<div class="window-reset"><span' + (diff <= 0 ? ' class="affinity-yield"' : '') + '>' + esc(main) + '</span><small>' + esc(fmtDateTime(ts)) + '</small></div>';
    }
    return '<div class="window-card"><div class="window-head"><span>' + esc(label) + '</span></div>' + big +
      (pct != null ? meter(pct, toneFor(pct, low, 30), fmtPct(pct)) : '') + resetBlock + '</div>';
  }
  function drawerPaceHtml(a) {
    var min = state.ui.state.config.minimumHours, w = a.long;
    var rem = w ? w.remaining : null, ts = windowResetAt(w);
    if (rem == null || ts == null) return '<p>' + esc(T('drawerScoreUnavailable')) + '</p>';
    var hours = (ts - nowSec()) / 3600;
    if (hours <= 0) return '<p>' + esc(T('resetDue')) + '</p>';
    var base = rem / Math.max(hours, min);
    var adjusted = a.score != null && Math.abs(a.score - base) > Math.max(0.02, Math.abs(base) * 0.01);
    return '<strong class="score-big">' + esc(fmtScore(a.score != null ? a.score : base)) + '</strong><span class="formula">' + esc(T('drawerBaseFormula', { remaining: fmtScore(rem), hours: fmtScore(Math.max(hours, min)) })) + '</span>' + (adjusted ? tip(T('drawerScoreDiff')) : '');
  }
  function drawerHistoryLegend(points) {
    var hasShort = points.some(function (p) { return p.short != null; });
    var hasLong = points.some(function (p) { return p.long != null; });
    if (!hasShort && !hasLong) return '';
    var out = '<div class="chart-legend">';
    if (hasShort) out += '<span class="legend-item"><span class="legend-dot"></span>' + esc(T('windowShortLabel')) + '</span>';
    if (hasLong) out += '<span class="legend-item"><span class="legend-dot s1"></span>' + esc(T('windowLongLabel')) + '</span>';
    return out + '</div>';
  }
  function renderDrawerHistory() {
    var box = $('drawer-history-chart');
    var legendEl = $('drawer-history-legend');
    if (!box) return;
    var h = state.ui.drawer.history;
    if (!h || h.key !== state.ui.drawer.key) {
      box.innerHTML = '<div class="drawer-chart-empty"><span class="spinner" aria-hidden="true"></span><span>' + esc(T('drawerHistoryLoading')) + '</span></div>';
      if (legendEl) legendEl.innerHTML = '';
      return;
    }
    if (h.loading) {
      box.innerHTML = '<div class="drawer-chart-empty"><span class="spinner" aria-hidden="true"></span><span>' + esc(T('drawerHistoryLoading')) + '</span></div>';
      if (legendEl) legendEl.innerHTML = '';
      return;
    }
    if (h.error) {
      box.innerHTML = '<div class="inline-error"><span>' + esc(T('drawerHistoryError')) + '</span><button class="btn small" type="button" data-action="retry-history">' + icon('refresh') + '<span>' + esc(T('retry')) + '</span></button></div>';
      if (legendEl) legendEl.innerHTML = '';
      return;
    }
    var points = h.points || [];
    var hasAny = points.some(function (p) { return p.short != null || p.long != null; });
    if (!points.length || !hasAny) {
      box.innerHTML = '<div class="drawer-chart-empty">' + icon('trend') + '<span>' + esc(T('drawerHistoryEmpty')) + '</span></div>';
      if (legendEl) legendEl.innerHTML = '';
      return;
    }
    var ok = renderLineChart(box, points, [{ key: 'short', label: T('windowShortLabel') }, { key: 'long', label: T('windowLongLabel') }], { height: 176, ariaLabel: T('drawerHistoryTitle') + ' · ' + T('trendAria', { n: points.length }), alwaysDots: true });
    if (!ok) {
      box.innerHTML = '<div class="drawer-chart-empty"><strong>' + esc(T('drawerHistoryEmpty')) + '</strong></div>';
      if (legendEl) legendEl.innerHTML = '';
    } else if (legendEl) {
      legendEl.innerHTML = drawerHistoryLegend(points);
    }
  }
  function renderDrawer() {
    var shell = $('drawer-shell');
    if (!shell || !state.ui.drawer.open) return;
    var body = $('drawer-body');
    var active = document.activeElement;
    var focusAction = null, focusKey = null, focusHistory = false;
    if (body && active && body.contains(active)) {
      focusAction = active.getAttribute('data-action');
      focusKey = active.getAttribute('data-key');
      focusHistory = active.closest && active.closest('#drawer-history-chart') !== null;
    }
    var a = currentDrawerAccount();
    var title = $('drawer-title'), subtitle = $('drawer-subtitle');
    var refreshBtn = $('drawer-refresh'), refreshLabel = $('drawer-refresh-label');
    if (refreshLabel) refreshLabel.textContent = T('refreshDrawer');
    if (!a) {
      title.textContent = T('drawerMissingTitle');
      subtitle.innerHTML = '';
      body.innerHTML = '<div class="table-empty"><div class="table-empty-icon">' + icon('accounts') + '</div><strong>' + esc(T('drawerMissingTitle')) + '</strong></div>';
      if (refreshBtn) refreshBtn.disabled = true;
      return;
    }
    title.textContent = a.name;
    subtitle.innerHTML = '<span class="plan-text">' + esc(planText(a.plan)) + '</span>' + statusBadge(a.status);
    if (refreshBtn) refreshBtn.disabled = state.ui.refreshing;
    var reason = reasonText(a.reason, false);
    var moreOpen = !!body.querySelector('.drawer-more[open]') && body.getAttribute('data-key') === a.key;
    body.setAttribute('data-key', a.key);
    var next = fmtNext(a.next);
    var section = function (title, help, content) { return '<section class="drawer-section"><div class="drawer-section-title"><span>' + esc(title) + '</span>' + (help ? tip(help) : '') + '</div>' + content + '</section>'; };
    var fact = function (label, value, help) { return '<div class="fact"><dt>' + esc(label) + (help ? tip(help) : '') + '</dt><dd>' + value + '</dd></div>'; };
    var html = '<div class="window-grid">' + windowCardHtml(a.short, 'short') + windowCardHtml(a.long, 'long') + '</div>' +
      '<div class="drawer-callout">' + icon('info') + '<div><strong>' + esc(reason || T('noneRecorded')) + '</strong>' + (a.failure ? '<span>' + esc(T('factFailure') + ': ' + a.failure) + '</span>' : '') + '</div></div>' +
      section(T('colRank'), T('tipRank', { min: state.ui.state.config.minimumHours }), '<div class="drawer-formula">' + (a.rank > 0 ? '<span class="rank' + (a.rank === 1 ? ' first' : '') + '">#' + esc(a.rank) + '</span>' : '') + drawerPaceHtml(a) + '</div>') +
      section(T('drawerHistoryTitle'), '', '<div id="drawer-history-legend"></div><div id="drawer-history-chart" class="drawer-chart-box"></div>') +
      '<details class="drawer-more"' + (moreOpen ? ' open' : '') + '><summary>' + esc(T('moreInfo')) + icon('chevronDown') + '</summary><dl class="facts">' +
      fact(T('colPriority'), a.priority != null ? esc(a.priority) : '—', T('tipPriority')) +
      fact(T('factSelected'), a.selected != null ? esc(T('selectedCount', { n: a.selected })) : '—') +
      fact(T('factUpdated'), esc(fmtAgo(a.updated)) + (a.source ? ' · ' + esc(sourceText(a.source)) : '')) +
      fact(T('factNextRefresh'), '<span title="' + esc(next.title) + '">' + esc(next.text) + '</span>') +
      fact(T('factConfidence'), esc(confidenceText(a.confidence)), T('tipConfidence')) +
      fact(T('factKey'), '<span class="mono">' + esc(a.key) + '</span>') + '</dl></details>';
    body.innerHTML = html;
    renderDrawerHistory();
    if (focusAction) {
      var target = null;
      if (focusHistory) target = body.querySelector('#drawer-history-chart [data-action="' + focusAction + '"]');
      if (!target && focusAction === 'retry-history') target = body.querySelector('[data-action="retry-history"]');
      if (!target && focusKey) target = body.querySelector('[data-action="' + focusAction + '"][data-key="' + (window.CSS && CSS.escape ? CSS.escape(focusKey) : focusKey) + '"]');
      if (!target) target = body.querySelector('[data-action="' + focusAction + '"]');
      if (target) { try { target.focus(); } catch (e) {} }
    }
  }
  function loadDrawerHistory(key) {
    if (!key || state.ui.drawer.key !== key) return;
    var token = state.ui.drawer.token;
    state.ui.drawer.history = { key: key, loading: true, error: null, points: [] };
    renderDrawerHistory();
    apiRequest('/history?key=' + encodeURIComponent(key), { method: 'GET' }).then(function (raw) {
      if (token !== state.ui.drawer.token || state.ui.drawer.key !== key) return;
      state.ui.drawer.history = { key: key, loading: false, error: null, points: normalizeHistory(raw) };
      renderDrawerHistory();
    }).catch(function (err) {
      if (token !== state.ui.drawer.token || state.ui.drawer.key !== key) return;
      state.ui.drawer.history = { key: key, loading: false, error: err, points: [] };
      renderDrawerHistory();
    });
  }


  function updateOverflowHint(root) {
    if (!root) return;
    var card = root.closest('.table-card');
    if (!card) return;
    var scroller = root.querySelector('.table-scroll');
    var overflow = !!scroller && scroller.clientWidth > 0 && scroller.scrollWidth > scroller.clientWidth + 1;
    card.classList.toggle('has-overflow', overflow);
  }
  function updateAllOverflowHints() {
    updateOverflowHint($('accounts-table-root'));
    updateOverflowHint($('history-table-root'));
  }

  function captureFocus(root) {
    var active = document.activeElement;
    if (!root || !active || !root.contains(active)) return null;
    if (active.id) return { id: active.id };
    if (active.hasAttribute('data-sort-key')) return { sort: active.getAttribute('data-sort-key') };
    if (active.hasAttribute('data-account-check')) return { check: active.getAttribute('data-account-check') };
    if (active.hasAttribute('data-tip')) return { tip: active.getAttribute('data-tip') };
    if (active.hasAttribute('data-action')) return { action: active.getAttribute('data-action'), key: active.getAttribute('data-key') || '' };
    return null;
  }
  function restoreFocus(root, spec) {
    if (!root || !spec) return;
    if (spec.tip) {
      var same = Array.prototype.find.call(root.querySelectorAll('[data-tip]'), function (el) { return el.getAttribute('data-tip') === spec.tip; });
      if (same) same.focus({ preventScroll: true });
      return;
    }
    var sel = '';
    try {
      if (spec.id) sel = '#' + (window.CSS && CSS.escape ? CSS.escape(spec.id) : spec.id);
      else if (spec.sort) sel = '[data-sort-key="' + (window.CSS && CSS.escape ? CSS.escape(spec.sort) : spec.sort) + '"]';
      else if (spec.check) sel = '[data-account-check="' + (window.CSS && CSS.escape ? CSS.escape(spec.check) : spec.check) + '"]';
      else if (spec.action) sel = '[data-action="' + (window.CSS && CSS.escape ? CSS.escape(spec.action) : spec.action) + '"]' + (spec.key ? '[data-key="' + (window.CSS && CSS.escape ? CSS.escape(spec.key) : spec.key) + '"]' : '');
    } catch (e) { return; }
    if (!sel) return;
    var el = root.querySelector(sel);
    if (el && !el.disabled) { try { el.focus(); } catch (e) {} }
  }
  // ---- Actions & event wiring ----
  function defaultSortDir(key) {
    return ['rank', 'name', 'plan', 'status', 'source', 'reason', 'shortReset', 'longReset', 'next'].indexOf(key) !== -1 ? 'asc' : 'desc';
  }
  function closeConfirmIfOpen() {
    if (state.ui.confirm && state.ui.confirm.finish) state.ui.confirm.finish(false);
  }
  function handleAction(action, el) {
    if (!action) return false;
    if (action === 'refresh-all') { refreshQuotas([]); return true; }
    if (action === 'refresh-selected') { refreshQuotas(selectedKeys()); return true; }
    if (action === 'refresh-account') { refreshQuotas([el.getAttribute('data-key')]); return true; }
    if (action === 'refresh-drawer') {
      var da = currentDrawerAccount();
      if (da) refreshQuotas([da.key]);
      return true;
    }
    if (action === 'retry-load' || action === 'reload-state') { loadState({ userInitiated: true }); return true; }
    if (action === 'go-settings') { setPage('settings'); return true; }
    if (action === 'go-history') { setPage('history'); return true; }
    if (action === 'open-account') { openDrawer(el.getAttribute('data-key')); return true; }
    if (action === 'close-drawer') { closeDrawer(); return true; }
    if (action === 'retry-history') { loadDrawerHistory(state.ui.drawer.key); return true; }
    if (action === 'history-prev') {
      if (state.ui.history.page > 1) { state.ui.history.page--; renderHistoryTable(); }
      return true;
    }
    if (action === 'history-next') {
      state.ui.history.page++;
      renderHistoryTable();
      return true;
    }
    if (action === 'clear-account-filters') {
      state.ui.accounts.q = ''; state.ui.accounts.status = 'all'; state.ui.accounts.tier = 'all';
      accountControlsSig = '';
      updateAccountControls();
      renderAccountsTable();
      return true;
    }
    if (action === 'clear-history-filters') {
      state.ui.history.q = ''; state.ui.history.outcome = 'all'; state.ui.history.page = 1;
      historyControlsSig = '';
      updateHistoryControls();
      renderHistoryTable();
      return true;
    }
    if (action === 'discard-settings') {
      if (state.ui.savedConfig) {
        state.ui.draft = cloneConfig(state.ui.savedConfig);
        state.ui.settingsDirty = false;
        syncSettingsInputs();
      }
      return true;
    }
    if (action === 'save-settings') { saveSettings(); return true; }
    if (action === 'apply-scenario') {
      fillDraft(SCENARIOS[Number(el.getAttribute('data-key'))].patch);
      toast(T('scenarioFilled'), 'info');
      return true;
    }
    if (action === 'clear-history') { clearHistory(); return true; }
    return false;
  }
  function bindEvents() {
    $('btn-theme').addEventListener('click', function () {
      var next = state.ui.theme === 'dark' ? 'light' : 'dark';
      try { window.localStorage.setItem(THEME_STORE, next); } catch (e) {}
      applyTheme(next);
    });
    $('btn-lang').addEventListener('click', function () {
      var next = state.ui.lang === 'zh' ? 'en' : 'zh';
      try { window.localStorage.setItem(LANG_STORE, next); } catch (e) {}
      applyLanguage(next);
    });
    var tabs = $('tabs');
    if (tabs) {
      tabs.addEventListener('click', function (e) {
        var tab = e.target.closest('[role="tab"]');
        if (!tab) return;
        setPage(tab.getAttribute('data-page'));
      });
      tabs.addEventListener('keydown', function (e) {
        var tab = e.target.closest('[role="tab"]');
        if (!tab) return;
        var list = Array.prototype.slice.call(tabs.querySelectorAll('[role="tab"]'));
        var idx = list.indexOf(tab);
        if (e.key === 'ArrowRight') { e.preventDefault(); list[(idx + 1) % list.length].focus(); list[(idx + 1) % list.length].click(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); list[(idx - 1 + list.length) % list.length].focus(); list[(idx - 1 + list.length) % list.length].click(); }
        else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); list[0].click(); }
        else if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); list[list.length - 1].click(); }
      });
    }
    $('accounts-search').addEventListener('input', function (e) {
      state.ui.accounts.q = e.target.value;
      renderAccountsTable();
    });
    $('accounts-status').addEventListener('change', function (e) {
      state.ui.accounts.status = e.target.value;
      renderAccountsTable();
    });
    $('accounts-tier').addEventListener('change', function (e) {
      state.ui.accounts.tier = e.target.value;
      renderAccountsTable();
    });
    $('accounts-table-root').addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-account-check]')) {
        var key = t.getAttribute('data-account-check');
        if (t.checked) state.ui.accounts.selected[key] = true;
        else delete state.ui.accounts.selected[key];
        var row = t.closest('tr');
        if (row) row.classList.toggle('row-selected', t.checked);
        var checkAll = $('accounts-check-all');
        if (checkAll) {
          var boxes = Array.prototype.slice.call($('accounts-table-root').querySelectorAll('[data-account-check]'));
          var checkedCount = boxes.filter(function (b) { return b.checked; }).length;
          checkAll.checked = boxes.length > 0 && checkedCount === boxes.length;
          checkAll.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
        }
        updateAccountActions();
      } else if (t.id === 'accounts-check-all') {
        var boxes2 = Array.prototype.slice.call($('accounts-table-root').querySelectorAll('[data-account-check]'));
        boxes2.forEach(function (b) {
          var k = b.getAttribute('data-account-check');
          if (t.checked) state.ui.accounts.selected[k] = true; else delete state.ui.accounts.selected[k];
        });
        renderAccountsTable();
        var all2 = $('accounts-check-all');
        if (all2) { try { all2.focus(); } catch (err) {} }
      }
    });
    $('history-search').addEventListener('input', function (e) {
      state.ui.history.q = e.target.value; state.ui.history.page = 1; renderHistoryTable();
    });
    $('history-outcome').addEventListener('change', function (e) {
      state.ui.history.outcome = e.target.value; state.ui.history.page = 1; renderHistoryTable();
    });
    var settingsRoot = $('settings-root');
    settingsRoot.addEventListener('input', function (e) { onSettingsInput(e.target); });
    settingsRoot.addEventListener('change', function (e) { onSettingsInput(e.target); });
    $('drawer-backdrop').addEventListener('click', closeDrawer);
    document.addEventListener('click', function (e) {
      var actionEl = e.target.closest('[data-action]');
      if (actionEl) {
        if (actionEl.disabled) return;
        if (handleAction(actionEl.getAttribute('data-action'), actionEl)) return;
      }
      var sortEl = e.target.closest('[data-sort-key]');
      if (sortEl && $('accounts-table-root') && $('accounts-table-root').contains(sortEl)) {
        var key = sortEl.getAttribute('data-sort-key');
        if (state.ui.accounts.sort === key) state.ui.accounts.dir = state.ui.accounts.dir === 'asc' ? 'desc' : 'asc';
        else { state.ui.accounts.sort = key; state.ui.accounts.dir = defaultSortDir(key); }
        renderAccountsTable();
        var again = $('accounts-table-root').querySelector('[data-sort-key="' + key + '"]');
        if (again) { try { again.focus(); } catch (err) {} }
      }
    });
    document.addEventListener('keydown', function (e) {
      if (!state.ui.drawer.open) return;
      if (state.ui.confirm) return;
      if (e.key === 'Escape') { e.preventDefault(); closeDrawer(); return; }
      if (e.key !== 'Tab') return;
      var drawer = $('drawer');
      var focusables = Array.prototype.slice.call(drawer.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
      if (!focusables.length) { e.preventDefault(); drawer.focus(); return; }
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !drawer.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
      } else if (document.activeElement === last || !drawer.contains(document.activeElement)) {
        e.preventDefault(); first.focus();
      }
    });
    window.addEventListener('storage', function (e) {
      if (e.key === 'cli-proxy-auth' || e.key === 'isLoggedIn') temporaryKey = '';
      if (e.key === 'cli-proxy-theme' || e.key === THEME_STORE) { if (hostRoot || !ownTheme() || e.key === THEME_STORE) applyTheme(resolveTheme()); }
      if (e.key === 'cli-proxy-language' || e.key === LANG_STORE) { if (hostRoot || !ownLanguage() || e.key === LANG_STORE) applyLanguage(resolveLanguage()); }
      if (e.key === 'cli-proxy-auth' && state.ui.fatal && (errorKind(state.ui.fatal) === 'auth_missing' || errorKind(state.ui.fatal) === 'auth_invalid')) {
        loadState();
      }
    });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onMQ = function () { if (!ownTheme() && !cpamcTheme()) applyTheme(resolveTheme()); };
      if (mq.addEventListener) mq.addEventListener('change', onMQ); else if (mq.addListener) mq.addListener(onMQ);
    }
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        updateAllOverflowHints();
        if (state.ui.state && state.ui.page === 'overview') renderOverview();
        if (state.ui.drawer.open) renderDrawerHistory();
      }, 140);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (state.ui.fatal || !state.ui.state) loadState();
      else if (Date.now() - state.ui.lastStateAt > 5000) loadState();
    });
    window.addEventListener('beforeunload', function (e) {
      if (state.ui.settingsDirty) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  function boot() {
    if (hostRoot) {
      new MutationObserver(function() { applyTheme(resolveTheme()); }).observe(hostRoot, {attributes:true,attributeFilter:['data-theme']});
      window.addEventListener('resize', mirrorHost);
    }
    bindEvents();
    bindTips();
    applyLanguage(resolveLanguage());
    applyTheme(resolveTheme());
    loadState();
    setInterval(function () {
      if (document.hidden) return;
      if (state.ui.saving || state.ui.clearing || state.ui.refreshing) return;
      if (!state.ui.state) return; // fatal view retries are user initiated
      loadState({ quiet: true });
    }, POLL_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
