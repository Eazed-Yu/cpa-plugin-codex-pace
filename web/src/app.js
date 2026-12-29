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
      appName: 'Codex 额度调度', brandSub: 'CPA · Codex Pace', skip: '跳到主要内容',
      navOverview: '调度概览', navAccounts: '账号队列', navHistory: '调度历史', navSettings: '设置',
      switchLang: '切换语言', switchTheme: '切换主题', syncOk: '已同步', syncStale: '同步延迟',
      boot: '正在读取调度状态…', retry: '重试', close: '关闭',
      fatalAuthMissingTitle: '需要 CPAMC 管理凭据',
      fatalAuthMissingDesc: 'Codex Pace 通过 CPA 管理接口读取状态与保存设置。请确认已在 CPAMC 登录并勾选“记住密码”，然后重试。',
      fatalAuthInvalidTitle: '管理凭据已失效',
      fatalAuthInvalidDesc: 'CPAMC 保存的管理凭据未能通过 CPA 验证。请在 CPAMC 重新登录并确认勾选“记住密码”，然后重试。',
      fatalForbiddenTitle: '没有管理访问权限',
      fatalForbiddenDesc: '当前 CPAMC 管理凭据无权访问 Codex Pace 接口。请检查 CPA 的管理鉴权配置。',
      fatalNotFoundTitle: '调度接口尚未就绪',
      fatalNotFoundDesc: 'CPA 没有提供 Codex Pace 的管理接口。请确认插件已启用、版本匹配且已完成加载。',
      fatalNetworkTitle: '无法连接 CPA',
      fatalNetworkDesc: '无法从当前页面访问 CPA 管理接口。请检查服务状态、网络与页面来源。',
      fatalTimeoutTitle: '请求超时',
      fatalTimeoutDesc: 'CPA 在预期时间内没有响应，请稍后重试。',
      fatalBadResponseTitle: '响应格式异常',
      fatalBadResponseDesc: 'CPA 返回了无法识别的数据。请确认插件版本与 CPA 版本匹配。',
      fatalGenericTitle: '无法读取调度状态',
      fatalGenericDesc: '加载 Codex Pace 状态时发生错误。请稍后重试。',
      fatalAuthNote: '也可以只在当前页面输入管理密钥。插件不会将密钥写入浏览器存储、数据库或日志。',
      fatalGenericNote: '无需修改 CPA 核心源码或认证文件；如果问题持续出现，请检查 CPA 日志中的 cpa-codex-pace 输出。',
      globalErrorTitle: '同步中断', globalErrorStale: '当前显示的是上次成功同步的数据。',
      errAuthMissing: '未找到 CPAMC 管理凭据，请登录并勾选“记住密码”后重试。',
      errAuthInvalid: '管理凭据已失效，请重新登录 CPAMC。',
      errForbidden: '当前凭据没有管理访问权限。',
      errNotFound: '调度管理接口不可用。',
      errNetwork: '无法连接 CPA，请检查服务与网络。',
      errTimeout: '请求超时，请稍后重试。',
      errBadResponse: 'CPA 返回了无法识别的响应。',
      errServerNoDetail: '请求失败，请稍后重试。', errServerDetail: '请求失败：{detail}',
      overviewTitle: '调度概览', overviewSubtitle: '在不跨越 CPA 原生优先级的前提下，让额度在重置前更从容地用完。',
      refreshAll: '刷新全部额度', refreshSelected: '刷新所选 ({n})', refreshOne: '刷新额度',
      refreshSuccess: '已提交额度刷新请求', refreshFailed: '额度刷新请求失败',
      roleScheduler: 'Scheduler 角色', roleAdvisor: '绑定顾问角色', roleUnknown: '未知角色',
      summaryMode: '当前工作模式', summaryModeSub: '插件配置值',
      summaryEffective: '实际生效', summaryStrategy: 'CPA 原生策略', summaryStrategySub: '可用性筛选与回退由 CPA 负责',
      summaryAffinity: '会话亲和性', summaryAffinitySubOnAdvisor: '仅新建或替换绑定时咨询', summaryAffinitySubOnScheduler: 'Pace 不抢占原生绑定', summaryAffinitySubOff: '未启用原生绑定', summaryAffinitySubUnknown: '兼容性尚未确认',
      modeNative: 'Native', modeObserve: 'Observe', modePace: 'Pace', modeUnknown: '未知模式',
      modeNativeTag: '原生', modeObserveTag: '观察（默认）', modePaceTag: '实际调度',
      modeNativeDesc: '不干预路由，完全遵循 CPA 原生策略与亲和性。',
      modeObserveDesc: '计算并记录推荐账号、排名与原因，但不改变实际选择。',
      modePaceDesc: '在 CPA 最高可用优先级层内，按剩余额度与重置时间选择账号。',
      strategyRR: '轮询', strategyFill: '优先填充', strategyWeighted: '加权轮询', strategyUnknown: '未知策略',
      affinityOn: '已开启', affinityOff: '未开启', affinityUnknown: '未知',
      rtNativeDesc: '不干预路由，完全遵循 CPA 原生策略与亲和性。',
      rtObserveDesc: '给出推荐账号与原因，但不改变实际选择；实际路由仍由 CPA 决定。',
      rtPaceDesc: '仅对 CPA 已完成可用性及优先级约束的候选执行 Pace 排序选择。',
      rtAdvisorPace: '新绑定生效', rtAdvisorPaceDesc: '仅影响新建或替换的原生会话绑定；已有会话始终由 CPA 保持。',
      rtAdvisorObserveDesc: '仅向新建或替换的原生会话绑定给出建议，不改变实际选择；已有会话始终由 CPA 保持。',
      rtYield: '交还原生', rtObserve: '仅观察', rtPace: 'Pace 生效', rtNoEffect: '未生效', rtUnknown: '兼容性未知',
      rtSchedulerAffinityOnPace: '检测到原生会话亲和性已开启。为避免抢占或迁移已有会话，Pace 交还 CPA 原生选择。',
      rtSchedulerAffinityOnObserve: '原生会话亲和性已开启。实际选择交还 CPA；观察记录仅用于评估，不会改变路由。',
      rtSchedulerAffinityUnknownPace: '无法确认宿主亲和性状态。为避免干扰可能的原生绑定，Pace 交还 CPA 原生选择。',
      rtSchedulerAffinityUnknownObserve: '无法确认宿主亲和性状态。实际选择交还 CPA；观察记录仅用于评估。',
      rtAdvisorNoAffinity: '原生会话亲和性未开启或无法确认。宿主不会调用会话绑定顾问，Pace 无法实际接管；请将插件角色改为 Scheduler。',
      rtAdvisorNoAffinityObserve: '原生会话亲和性未开启或无法确认。宿主不会调用会话绑定顾问，观察模式也无法产生绑定建议；请将角色改为 Scheduler。',
      rtUnknownDesc: '无法识别插件接入角色，交还 CPA 原生调度。',
      compatAlertTitle: '兼容性保护生效',
      observeNoticeTitle: '观察模式', observeNotice: '当前不会改变实际路由。推荐账号与排名用于评估，实际选择仍由 CPA 决定。',
      storageErrorTitle: '持久化暂不可用', storageErrorDesc: '当前可继续读取内存快照，但设置、历史或刷新状态可能无法保存。',
      refreshDisabledTitle: '主动额度刷新未启用', refreshDisabledDesc: '未检测到可用的管理访问配置。额度仍从业务响应与本地缓存更新。',
      droppedText: '有 {n} 条记录因采样或上限未保留。',
      statAvailable: '可用账号', statAvailableSub: '未被耗尽、冷却或禁用', statTotalAccounts: '共 {n} 个账号',
      statExhausted: '额度耗尽', statExhaustedSub: '5h {short} · 周额度 {long}', statExhaustedNone: '当前没有耗尽账号',
      statStale: '数据过期', statStaleSub: '未知 {unknown} · 刷新失败 {failed}', statStaleNone: '额度数据均在有效期内',
      statReset: '即将重置', statResetSub: '1 小时内至少一个窗口重置', statResetNearest: '最近 {duration}后', statResetNone: '未来 1 小时无窗口重置',
      trendTitle: '长窗口额度趋势', trendDesc: '按小时汇总的观测均值，不是账号额度总和。', trendEmpty: '暂无额度趋势', trendEmptyHint: '后台刷新或业务响应更新后，这里会出现真实观测值。',
      trendAria: '额度趋势图，共 {n} 个数据点', trendPoint: '数据点 {i} / {n}', trendLatest: '最近观测 {time} · 周额度 {pct}',
      distributionTitle: '调度分布', distributionDesc: '基于保留的采样记录，仅统计实际执行。', distributionEmpty: '暂无调度分布', distributionEmptyHint: '产生实际调度记录后，这里会显示各账号的真实执行次数。',
      distributionCount: '{n} 次', distributionPercent: '{p}%', distributionUnknown: '未知账号', distributionTotal: '共 {n} 次实际调度',
      formulaTitle: 'Pace 分数如何计算', formulaSub: '仅在最高可用优先级层内排序',
      formulaEquation: 'pace = 剩余额度% ÷ max(距重置小时, {min} 小时)',
      formulaExample: '当前最小时间分母为 {min} 小时。例：周额度剩余 30%、距重置 2 小时 → 30 ÷ 2 = 15。',
      formulaNote1: '先尊重宿主候选、可用性与 CPA priority；低优先级账号的 Pace 再高也不会越层。',
      formulaNote2: '5h 低于保护阈值只在同层内降低倾向；确认耗尽才会在重置前排除。',
      formulaNote3: '数据未知或过期时回退 CPA 原生策略，不会被当作耗尽。',
      recentTitle: '最近调度与回退', recentDesc: '只记录调度元数据，不记录请求内容、Prompt 或令牌。', viewAll: '查看全部历史',
      recentEmpty: '还没有调度记录', recentEmptyHint: '当 CPA 通过插件选择账号时，这里会出现推荐、实际结果与依据。',
      recentCols: ['时间', '模式', '模型', '推荐 → 实际', '选择依据与回退', '耗时'], recentCandidates: '{n} 个候选 · 最高层 priority {p}', recentScrollHint: '左右滑动查看完整调度记录。',
      hostActualMissing: '宿主未提供', recommendedShort: '推荐', actualShort: '实际',
      accountsTitle: '账号队列', accountsSubtitle: '查看每个 Codex 账号的额度窗口、同层 Pace 排名与选择原因；不会修改认证文件 priority。',
      searchAccounts: '搜索账号、订阅或标识', filterStatusAria: '按状态筛选', filterTierAria: '按优先级筛选',
      statusAll: '全部状态', statusAvailable: '可参与调度', filterTierAll: '全部 CPA priority', tierOption: 'priority {p}',
      sortHint: '点击列头排序', displayCount: '显示 {shown} / {total}', scrollHint: '表格可左右滑动查看全部列。点击账号名称查看详情。',
      accountCols: ['账号名称', '订阅类型', 'CPA priority', '5h 剩余', '5h 重置时间', '周额度剩余', '周额度重置时间', 'Pace 分数', '调度排名', '可用性状态', '数据来源', '数据更新时间', '下次刷新时间', '选择或跳过原因', '操作'],
      sortBy: '点击排序', detailsFor: '查看 {name} 的详情', refreshOneAria: '刷新 {name} 的额度', selectAccountAria: '选择 {name}', selectAllAria: '选择当前列表全部账号',
      emptyFilteredTitle: '没有匹配的账号', emptyFilteredText: '尝试清除搜索词或调整筛选条件。', clearFilters: '清除筛选',
      emptyAccountsTitle: '尚未发现 Codex 账号', emptyAccountsText: 'CPA 中还没有可调度的 Codex 认证文件，或插件尚未完成名册同步。已发现的账号会在这里显示真实额度数据。',
      retryLoad: '重新加载', rankLabel: '排名 {rank}', rankUnranked: '—',
      drawerDetailsEyebrow: '账号详情', refreshDrawer: '刷新此账号额度',
      drawerMissingTitle: '该账号已不在当前队列', drawerMissingText: '账号可能已被重命名、删除或替换。关闭详情后刷新列表以查看最新状态。',
      windowShortLabel: '5h 窗口', windowLongLabel: '周额度', noData: '暂无数据', windowUnknownNote: '缺少窗口数据不等于额度耗尽。',
      windowEnded: '窗口重置时间已过', windowUnknownReset: '重置时间未知', windowDue: '等待窗口刷新', windowResetsIn: '距重置 {duration}', windowResetAtLabel: '重置时间',
      drawerWhy: '选择或跳过原因', drawerWhyHint: '在最高可用优先级层内判断', drawerPaceTitle: 'Pace 分数计算', drawerPaceHint: '仅作同层排序依据',
      drawerBaseFormula: '基础值 = {remaining}% ÷ max({hours} h, {min} h) = {base}',
      drawerScoreMatches: '与当前 Pace 分数一致。', drawerScoreDiff: '最终分数 {score} 可能已包含 5h 低额度保护等调整，以调度分数为准。',
      drawerScoreUnavailable: '缺少周额度剩余或重置信息，暂无法套用基础公式。', drawerFormulaResetDue: '窗口重置时间已过，正在等待新窗口证据；此时不重新计算 Pace，下一次刷新后会更新。',
      drawerFormulaNote: '越接近重置且剩余越多，Pace 通常越高；仅在同一优先级层内比较。',
      factSource: '数据来源', factStatus: '可用性状态', factPriority: 'CPA priority', factRank: '调度排名', factScore: 'Pace 分数', factConfidence: '数据可信度', factUpdated: '上次更新', factNextRefresh: '下次刷新', factFailure: '最近失败原因', factSelected: '采样中的实际执行次数', factKey: '内部标识',
      noneRecorded: '无记录', selectedCount: '{n} 次', confidenceHigh: '高', confidenceMedium: '中', confidenceLow: '低', confidenceUnknown: '未知',
      drawerHistoryTitle: '额度历史', drawerHistoryDesc: '真实观测值 · 按时间升序', drawerHistoryLoading: '正在读取额度历史…', drawerHistoryEmpty: '暂无历史观测记录', drawerHistoryEmptyHint: '等待后台刷新或业务响应更新后，这里会出现额度趋势。',
      drawerHistoryError: '无法加载额度历史', drawerFootnote: '账号始终受 CPA 可用性、冷却与原生会话亲和性约束；插件只提供选择建议或排序。',
      historyTitle: '调度历史', historySubtitle: '最近 {n} 条采样记录 · 保留 {days} 天 · 记录上限 {max} 条 · 不记录请求内容、Prompt、Token 或敏感会话标识。',
      searchHistory: '搜索模型、账号或原因', filterModeAria: '按调度模式筛选', filterOutcomeAria: '按调度结果筛选',
      historyModeAll: '全部模式', outcomeAll: '全部结果', outcomeObserve: '观察模式', outcomePace: 'Pace 决策', outcomeFallback: '发生回退', outcomeAffinity: '因亲和性让行', outcomeNative: 'Native / 其他',
      historyCount: '共 {n} 条', historyCols: ['调度时间', '模型', '候选数量', '最高可用优先级', '推荐账号', '实际账号', '调度模式', '选择依据', '回退原因', '因亲和性放弃接管', '调度耗时'],
      historyEmptyTitle: '暂无符合条件的调度记录', historyScrollHint: '表格可左右滑动查看全部列。', historyEmptyFilteredText: '尝试调整搜索词或筛选条件。', historyEmptyText: '产生调度记录后，这里会展示模型、候选数、推荐账号、实际账号、依据与耗时。',
      clearHistoryFilters: '清除筛选', affinityYieldYes: '是', affinityYieldNo: '否', mismatchKnown: '与推荐不同', mismatchTip: '实际账号与推荐账号不同', fallbackGeneric: '已回退 CPA 原生调度',
      pageInfo: '第 {from}–{to} 条，共 {total} 条', pageNumber: '第 {page} / {pages} 页', prevPage: '上一页', nextPage: '下一页',
      settingsTitle: '设置', settingsSubtitle: '调整 Pace 的工作方式、额度刷新与记录保留策略。所有更改只影响本插件。',
      settingsContextTitle: '当前生效',
      save: '保存设置', saving: '正在保存…', discard: '放弃更改', allSaved: '所有更改已保存', unsaved: '有未保存的更改', invalidSummary: '无法保存：请检查标红的输入项', savingSummary: '正在保存更改…', saveSuccess: '设置已保存', saveFailed: '保存设置失败',
      secMode: '工作模式', secModeDesc: '选择插件如何参与 Codex 调度。观察模式用于评估，确认后再切换到 Pace。', modeHint: '接入角色由 CPAMC 的插件配置 role 决定；切换角色请修改配置并重载插件。',
      secRefresh: '额度刷新', secRefreshDesc: '额度优先来自业务响应和缓存；后台主动查询复用 CPA 管理能力，不在调度热路径访问远程接口。',
      secSchedule: '调度参数', secScheduleDesc: '这些参数作用于候选过滤后的同层排序与同级近似分流，不会改变 CPA priority。',
      secRecord: '历史与采样', secRecordDesc: '控制调度记录的采样、上限与保留时间。历史只包含调度元数据。',
      secActions: '恢复与清理', secActionsDesc: '快速恢复 CPA 原生调度，或清理插件保存的历史数据。',
      fieldRefreshMinutes: '后台刷新间隔', helpRefreshMinutes: '正常状态下两次额度查询的间隔。',
      fieldIdleMinutes: '空闲期刷新间隔', helpIdleMinutes: '长时间无业务流量时降低查询频率。',
      fieldTtlMinutes: '额度数据有效期', helpTtlMinutes: '超过有效期后快照标记为过期，并倾向于回退原生策略。',
      fieldResetDelaySeconds: '重置后复查延迟', helpResetDelaySeconds: '到达 reset_at 后等待多久再确认新窗口。',
      fieldConcurrency: '最大刷新并发', helpConcurrency: '每次批量刷新同时查询的账号数。',
      fieldActiveMinutes: '活跃期窗口', helpActiveMinutes: '最近多少分钟内有过业务流量视为活跃。',
      fieldStartupRefresh: '启动后立即刷新全部', helpStartupRefresh: '开启后插件加载完成即查询所有账号额度；关闭可减少启动流量。',
      fieldProtect: '5h 低额度保护', helpProtect: '5h 剩余低于阈值时，仅在同优先级层内降低选择倾向，不跨越优先级。',
      fieldThreshold: '5h 保护阈值', helpThreshold: '5h 剩余低于该比例时触发同层降权；不表示账号耗尽。',
      fieldMinimumHours: '最小 Pace 时间分母', helpMinimumHours: '公式中距重置小时数的下限，避免临近重置时分母趋近于零。',
      fieldTiePercent: '近似同分阈值', helpTiePercent: '同层 Pace 分数差距在该比例内视为近似同分，参与公平轮转。',
      fieldRetentionDays: '记录保留天数', helpRetentionDays: '超过保留期的调度历史和额度趋势会被清理。',
      fieldSamplePercent: '调度记录采样率', helpSamplePercent: '按比例记录调度事件；100% 表示全部记录。',
      fieldMaxRecords: '记录条数上限', helpMaxRecords: '达到上限后优先清理更旧的记录。',
      unitMinutes: '分钟', unitSeconds: '秒', unitAccounts: '个', unitPercent: '%', unitHours: '小时', unitDays: '天', unitRecords: '条',
      restoreTitle: '恢复原生调度', restoreText: '将工作模式设为 Native，立即停止 Pace 实际选择，交还 CPA 原生策略。不会修改账号、priority 或会话亲和性配置。', restoreButton: '恢复原生调度',
      clearTitle: '清空调度历史', clearText: '清空调度记录与额度趋势，不修改配置、认证文件或当前额度快照。', clearButton: '清理历史数据',
      clearSuccess: '调度历史已清理', clearFailed: '清理历史失败', restoreSuccess: '已恢复 CPA 原生调度',
      confirmCancel: '取消', restoreConfirmTitle: '恢复 CPA 原生调度？', restoreConfirmMessage: '保存后工作模式将设为 Native，Pace 不再改变路由。账号、priority、会话亲和性和其他设置保持不变。', restoreConfirmDirty: '保存后工作模式将设为 Native。当前尚未保存的其他设置更改会被丢弃；账号与 CPA 配置不会被修改。', restoreConfirmAction: '恢复原生调度',
      clearConfirmTitle: '清空调度历史？', clearConfirmMessage: '将清空调度记录与额度趋势，此操作无法恢复。配置、认证文件和额度快照不受影响。', clearConfirmAction: '确认清理',
      errNumber: '请输入数值。', errInteger: '请输入整数。', errRange: '请输入 {min}–{max} 之间的数值。', errSaveInvalid: '请先修正标红的输入项。',
      resetDue: '等待窗口刷新', resetDueTitle: '重置时间已过，等待新窗口证据', resetIn: '{duration}后', inDuration: '{duration}后', aboutDuration: '约 {duration}后', justNow: '刚刚', minutesAgo: '{n} 分钟前', hoursAgo: '{n} 小时前', daysAgo: '{n} 天前', dueSoon: '即将刷新', dueNow: '已到刷新时间', durationUnderMinute: '不到 1 分钟', durationDays: '{d} 天 {h} 小时', durationHours: '{h} 小时 {m} 分钟', durationMinutes: '{m} 分钟',
      statusFresh: '数据新鲜', statusAging: '数据渐旧', statusStale: '数据过期', statusUnknown: '数据未知', statusExhaustedShort: '5h 已耗尽', statusExhaustedLong: '周额度已耗尽', statusCooldown: '冷却中', statusDisabled: '已禁用', statusRefreshFailed: '刷新失败',
      srcResponse: '业务响应', srcBackground: '后台刷新', srcManual: '手动刷新', srcCache: '本地缓存', srcHost: 'CPA 宿主', srcUnknown: '未知来源',
      rHighestPace: '同层中 Pace 分数最高', rTieRotation: '近似同分，同层公平轮转', rShortProtected: '5h 低额度保护，同层倾向降低', rLowerPriority: '低于当前最高可用优先级', rExhaustedShort: '5h 窗口已耗尽，等待重置', rExhaustedLong: '周额度已耗尽，等待重置', rCooldown: 'CPA 原生冷却中', rDisabled: '认证文件已禁用', rUnknownData: '额度数据未知，交还 CPA 原生策略', rStaleData: '额度数据过期，交还 CPA 原生策略', rRefreshFailed: '额度刷新失败，沿用上次有效快照', rSelected: '已选为本次调度账号', rNotSelected: '同层已有更合适的账号',
      eNative: 'Native 模式，不干预路由', eObserve: '观察模式，不改变实际选择', eSessionAffinity: '原生会话亲和性保护，交还原生选择', ePinned: '指定认证文件，保持原账号', eSingleCandidate: '唯一候选，保持原账号', eNoCandidate: '无可用候选，遵循宿主行为', eAllExhausted: '候选额度均已耗尽，回退原生策略', eUncertain: '额度数据不足，回退原生策略', ePluginError: '插件内部错误，回退原生策略', eTied: '同分轮转', eModePace: 'Pace 模式选择', eFallback: '回退 CPA 原生调度'
    },
    en: {
      appName: 'Codex Pace', brandSub: 'CPA · Codex Pace', skip: 'Skip to main content',
      navOverview: 'Overview', navAccounts: 'Account queue', navHistory: 'Schedule history', navSettings: 'Settings',
      switchLang: 'Switch language', switchTheme: 'Switch color theme', syncOk: 'Synced', syncStale: 'Sync delayed',
      boot: 'Reading scheduling state…', retry: 'Retry', close: 'Close',
      fatalAuthMissingTitle: 'CPAMC management access required',
      fatalAuthMissingDesc: 'Codex Pace uses the CPA management API to read state and save settings. Sign in to CPAMC with “Remember password” enabled, then retry.',
      fatalAuthInvalidTitle: 'Management credentials expired',
      fatalAuthInvalidDesc: 'CPAMC\u0027s saved management credentials were rejected by CPA. Sign in to CPAMC again with “Remember password” enabled, then retry.',
      fatalForbiddenTitle: 'Management access denied',
      fatalForbiddenDesc: 'The current CPAMC management credentials cannot access the Codex Pace API. Check the CPA management authentication configuration.',
      fatalNotFoundTitle: 'Scheduling API not available',
      fatalNotFoundDesc: 'CPA did not expose the Codex Pace management API. Make sure the plugin is enabled, has a matching version, and finished loading.',
      fatalNetworkTitle: 'Cannot reach CPA',
      fatalNetworkDesc: 'The CPA management API is unreachable from this page. Check the server, network, and page origin.',
      fatalTimeoutTitle: 'Request timed out',
      fatalTimeoutDesc: 'CPA did not respond in time. Try again shortly.',
      fatalBadResponseTitle: 'Unexpected response',
      fatalBadResponseDesc: 'CPA returned data that could not be read. Make sure the plugin and CPA versions match.',
      fatalGenericTitle: 'Unable to read scheduling state',
      fatalGenericDesc: 'An error occurred while loading Codex Pace state. Try again shortly.',
      fatalAuthNote: 'You can also enter a key for this page only. The plugin never writes it to browser storage, the database or logs.',
      fatalGenericNote: 'No CPA core changes or auth-file edits are needed. If the problem persists, check the CPA log for cpa-codex-pace output.',
      globalErrorTitle: 'Sync interrupted', globalErrorStale: 'Showing data from the last successful sync.',
      errAuthMissing: 'No CPAMC management credential found. Sign in with “Remember password” enabled, then retry.',
      errAuthInvalid: 'Management credentials expired. Sign in to CPAMC again.',
      errForbidden: 'These credentials do not have management access.',
      errNotFound: 'The scheduling management API is unavailable.',
      errNetwork: 'Cannot reach CPA. Check the server and network.',
      errTimeout: 'The request timed out. Try again shortly.',
      errBadResponse: 'CPA returned an unreadable response.',
      errServerNoDetail: 'The request failed. Try again shortly.', errServerDetail: 'Request failed: {detail}',
      overviewTitle: 'Scheduling overview', overviewSubtitle: 'Use subscription quota more evenly before it resets, without crossing CPA\u0027s native priority tiers.',
      refreshAll: 'Refresh all quotas', refreshSelected: 'Refresh selected ({n})', refreshOne: 'Refresh quota',
      refreshSuccess: 'Quota refresh requested', refreshFailed: 'Quota refresh request failed',
      roleScheduler: 'Scheduler role', roleAdvisor: 'Binding advisor role', roleUnknown: 'Unknown role',
      summaryMode: 'Working mode', summaryModeSub: 'Plugin configuration',
      summaryEffective: 'Effective behavior', summaryStrategy: 'CPA native strategy', summaryStrategySub: 'Eligibility filtering and fallback stay in CPA',
      summaryAffinity: 'Session affinity', summaryAffinitySubOnAdvisor: 'Consulted for new or replaced bindings', summaryAffinitySubOnScheduler: 'Pace never overrides native bindings', summaryAffinitySubOff: 'Native bindings disabled', summaryAffinitySubUnknown: 'Compatibility not confirmed',
      modeNative: 'Native', modeObserve: 'Observe', modePace: 'Pace', modeUnknown: 'Unknown mode',
      modeNativeTag: 'Native', modeObserveTag: 'Observe (default)', modePaceTag: 'Active scheduling',
      modeNativeDesc: 'Leave routing untouched and follow CPA native strategy and affinity completely.',
      modeObserveDesc: 'Calculate and record recommendations, ranks, and reasons without changing the actual choice.',
      modePaceDesc: 'Pick within CPA\u0027s highest available priority tier using remaining quota and reset time.',
      strategyRR: 'Round-robin', strategyFill: 'Fill-first', strategyWeighted: 'Weighted round-robin', strategyUnknown: 'Unknown strategy',
      affinityOn: 'Enabled', affinityOff: 'Disabled', affinityUnknown: 'Unknown',
      rtNativeDesc: 'Leave routing untouched and follow CPA native strategy and affinity completely.',
      rtObserveDesc: 'Recommend accounts and explain why without changing the actual selection; CPA still routes requests.',
      rtPaceDesc: 'Ranks only the candidates CPA has already filtered for availability and priority.',
      rtAdvisorPace: 'Applied to new bindings', rtAdvisorPaceDesc: 'Only new or replaced native session bindings are advised. Established sessions always stay with CPA\u0027s binding.',
      rtAdvisorObserveDesc: 'Only advises new or replaced native session bindings without changing the actual choice. Established sessions stay native.',
      rtYield: 'Deferred to native', rtObserve: 'Observe only', rtPace: 'Pace active', rtNoEffect: 'Not in effect', rtUnknown: 'Compatibility unknown',
      rtSchedulerAffinityOnPace: 'Native session affinity is enabled. To avoid taking over or migrating established sessions, Pace defers to CPA native selection.',
      rtSchedulerAffinityOnObserve: 'Native session affinity is enabled. CPA keeps the actual choice; observation records are for evaluation only and never change routing.',
      rtSchedulerAffinityUnknownPace: 'The host affinity status cannot be confirmed. To avoid interfering with possible native bindings, Pace defers to CPA native selection.',
      rtSchedulerAffinityUnknownObserve: 'The host affinity status cannot be confirmed. CPA keeps the actual choice; observation records are for evaluation only.',
      rtAdvisorNoAffinity: 'Native session affinity is off or unknown. The host will not call a binding advisor, so Pace cannot take effect. Switch the plugin role to Scheduler.',
      rtAdvisorNoAffinityObserve: 'Native session affinity is off or unknown. The host will not call a binding advisor, so observation cannot produce binding advice either. Switch the role to Scheduler.',
      rtUnknownDesc: 'The plugin role is not recognized. CPA native scheduling remains in control.',
      compatAlertTitle: 'Compatibility protection active',
      observeNoticeTitle: 'Observe mode', observeNotice: 'Actual routing is not changed. Recommended accounts and ranks are for evaluation only; CPA still decides.',
      storageErrorTitle: 'Persistence unavailable', storageErrorDesc: 'In-memory snapshots remain readable, but settings, history, or refresh status may not be saved.',
      refreshDisabledTitle: 'Active quota refresh is off', refreshDisabledDesc: 'No usable management access configuration was detected. Quotas still update from business responses and local cache.',
      droppedText: '{n} records were not retained due to sampling or the record cap.',
      statAvailable: 'Available accounts', statAvailableSub: 'Not exhausted, cooling down, or disabled', statTotalAccounts: '{n} accounts in total',
      statExhausted: 'Quota exhausted', statExhaustedSub: '5h {short} · weekly {long}', statExhaustedNone: 'No account is exhausted',
      statStale: 'Stale data', statStaleSub: 'Unknown {unknown} · refresh failed {failed}', statStaleNone: 'All quota data is within its validity period',
      statReset: 'Resetting soon', statResetSub: 'At least one window resets within an hour', statResetNearest: 'Nearest in {duration}', statResetNone: 'No window resets in the next hour',
      trendTitle: 'Long-window quota trend', trendDesc: 'Hourly mean of observations, not a sum of account quotas.', trendEmpty: 'No quota trend yet', trendEmptyHint: 'Real observations will appear as background refreshes and business responses update quota data.',
      trendAria: 'Quota trend chart with {n} data points', trendPoint: 'Data point {i} / {n}', trendLatest: 'Latest observation {time} · weekly quota {pct}',
      distributionTitle: 'Schedule distribution', distributionDesc: 'Counts actual executions from retained sampled records.', distributionEmpty: 'No schedule distribution yet', distributionEmptyHint: 'Once actual selections are recorded, each account\u0027s real execution count appears here.',
      distributionCount: '{n} runs', distributionPercent: '{p}%', distributionUnknown: 'Unknown account', distributionTotal: '{n} actual selections',
      formulaTitle: 'How Pace is calculated', formulaSub: 'Ranked only inside the highest available tier',
      formulaEquation: 'pace = remaining% ÷ max(hours to reset, {min} h)',
      formulaExample: 'The minimum time denominator is {min} h. Example: 30% weekly left with 2 h to reset → 30 ÷ 2 = 15.',
      formulaNote1: 'Host candidates, availability, and CPA priority come first; a lower-tier account never moves up, however high its Pace.',
      formulaNote2: 'Low 5h quota only lowers preference within the same tier; it is excluded before reset only when confirmed exhausted.',
      formulaNote3: 'Unknown or stale data falls back to CPA native policy and is never treated as exhausted.',
      recentTitle: 'Recent schedules and fallbacks', recentDesc: 'Only scheduling metadata is recorded; request content, prompts, and tokens are never stored.', viewAll: 'View full history',
      recentEmpty: 'No schedule records yet', recentEmptyHint: 'When CPA selects an account through the plugin, recommendations, actual results, and reasons appear here.',
      recentCols: ['Time', 'Mode', 'Model', 'Recommended → actual', 'Basis and fallback', 'Latency'], recentCandidates: '{n} candidates · top priority {p}', recentScrollHint: 'Scroll horizontally to see the full schedule record.',
      hostActualMissing: 'Not reported by host', recommendedShort: 'Rec.', actualShort: 'Actual',
      accountsTitle: 'Account queue', accountsSubtitle: 'Inspect every Codex account\u0027s quota windows, same-tier Pace rank, and selection reason. Auth-file priority is never edited here.',
      searchAccounts: 'Search account, plan, or ID', filterStatusAria: 'Filter by status', filterTierAria: 'Filter by priority',
      statusAll: 'All statuses', statusAvailable: 'Schedulable', filterTierAll: 'All CPA priorities', tierOption: 'priority {p}',
      sortHint: 'Click a column heading to sort', displayCount: 'Showing {shown} of {total}', scrollHint: 'Scroll horizontally to see every column. Open an account name for details.',
      accountCols: ['Account', 'Plan', 'CPA priority', '5h remaining', '5h resets', 'Weekly remaining', 'Weekly resets', 'Pace score', 'Schedule rank', 'Availability', 'Source', 'Data updated', 'Next refresh', 'Selected / skipped because', 'Actions'],
      sortBy: 'sort', detailsFor: 'View details for {name}', refreshOneAria: 'Refresh quota for {name}', selectAccountAria: 'Select {name}', selectAllAria: 'Select all visible accounts',
      emptyFilteredTitle: 'No accounts match', emptyFilteredText: 'Try clearing the search or adjusting the filters.', clearFilters: 'Clear filters',
      emptyAccountsTitle: 'No Codex accounts found yet', emptyAccountsText: 'There are no schedulable Codex auth files in CPA yet, or the plugin has not finished syncing its roster. Real quota data will appear here once accounts are discovered.',
      retryLoad: 'Reload', rankLabel: 'Rank {rank}', rankUnranked: '—',
      drawerDetailsEyebrow: 'Account details', refreshDrawer: 'Refresh this account',
      drawerMissingTitle: 'This account is no longer in the queue', drawerMissingText: 'It may have been renamed, removed, or replaced. Close details and reload the list to see the latest state.',
      windowShortLabel: '5h window', windowLongLabel: 'Weekly quota', noData: 'No data', windowUnknownNote: 'Missing window data does not mean exhausted.',
      windowEnded: 'Reset time has passed', windowUnknownReset: 'Reset time unknown', windowDue: 'Awaiting the new window', windowResetsIn: 'Resets in {duration}', windowResetAtLabel: 'Reset time',
      drawerWhy: 'Why selected or skipped', drawerWhyHint: 'Judged inside the highest available tier', drawerPaceTitle: 'Pace score calculation', drawerPaceHint: 'Used only to rank within a tier',
      drawerBaseFormula: 'Base value = {remaining}% ÷ max({hours} h, {min} h) = {base}',
      drawerScoreMatches: 'Matches the current Pace score.', drawerScoreDiff: 'The final score {score} may include 5h low-quota protection or other adjustments. The scheduling score is authoritative.',
      drawerScoreUnavailable: 'Weekly remaining quota or reset information is missing, so the base formula cannot be applied.', drawerFormulaResetDue: 'The window reset time has passed and new-window evidence is pending. Pace is not recalculated until the next refresh.',
      drawerFormulaNote: 'Closer resets and more remaining quota usually raise Pace. Scores are compared only within one priority tier.',
      factSource: 'Data source', factStatus: 'Availability', factPriority: 'CPA priority', factRank: 'Schedule rank', factScore: 'Pace score', factConfidence: 'Data confidence', factUpdated: 'Last updated', factNextRefresh: 'Next refresh', factFailure: 'Last failure', factSelected: 'Actual runs in sampled records', factKey: 'Internal ID',
      noneRecorded: 'None recorded', selectedCount: '{n} runs', confidenceHigh: 'High', confidenceMedium: 'Medium', confidenceLow: 'Low', confidenceUnknown: 'Unknown',
      drawerHistoryTitle: 'Quota history', drawerHistoryDesc: 'Real observations · ascending time', drawerHistoryLoading: 'Loading quota history…', drawerHistoryEmpty: 'No quota observations yet', drawerHistoryEmptyHint: 'Trends will appear after background refreshes or business responses update quota data.',
      drawerHistoryError: 'Could not load quota history', drawerFootnote: 'CPA availability, cooldown, and native session affinity always constrain the account. The plugin only advises or ranks candidates.',
      historyTitle: 'Schedule history', historySubtitle: 'Latest {n} sampled records · retained {days} days · cap {max} records · request content, prompts, tokens, and sensitive session IDs are never stored.',
      searchHistory: 'Search model, account, or reason', filterModeAria: 'Filter by scheduling mode', filterOutcomeAria: 'Filter by outcome',
      historyModeAll: 'All modes', outcomeAll: 'All outcomes', outcomeObserve: 'Observe mode', outcomePace: 'Pace decisions', outcomeFallback: 'Fallback occurred', outcomeAffinity: 'Yielded to affinity', outcomeNative: 'Native / other',
      historyCount: '{n} records', historyCols: ['Scheduled at', 'Model', 'Candidates', 'Top available priority', 'Recommended', 'Actual', 'Mode', 'Basis', 'Fallback reason', 'Yielded to session affinity', 'Scheduling latency'],
      historyEmptyTitle: 'No matching schedule records', historyScrollHint: 'Scroll horizontally to see every column.', historyEmptyFilteredText: 'Try adjusting the search or filters.', historyEmptyText: 'Once schedules are recorded, the model, candidate count, recommended and actual accounts, reasons, and latency appear here.',
      clearHistoryFilters: 'Clear filters', affinityYieldYes: 'Yes', affinityYieldNo: 'No', mismatchKnown: 'Differs', mismatchTip: 'Actual account differs from the recommendation', fallbackGeneric: 'Fell back to CPA native scheduling',
      pageInfo: '{from}–{to} of {total}', pageNumber: 'Page {page} of {pages}', prevPage: 'Previous', nextPage: 'Next',
      settingsTitle: 'Settings', settingsSubtitle: 'Tune how Pace works, refreshes quota, and retains records. All changes affect this plugin only.',
      settingsContextTitle: 'Currently effective',
      save: 'Save settings', saving: 'Saving…', discard: 'Discard changes', allSaved: 'All changes saved', unsaved: 'Unsaved changes', invalidSummary: 'Cannot save: fix the highlighted fields', savingSummary: 'Saving changes…', saveSuccess: 'Settings saved', saveFailed: 'Could not save settings',
      secMode: 'Working mode', secModeDesc: 'Choose how the plugin participates in Codex scheduling. Use Observe to evaluate before switching to Pace.', modeHint: 'The integration role comes from the CPAMC plugin configuration key “role”. Change it there and reload the plugin.',
      secRefresh: 'Quota refresh', secRefreshDesc: 'Quota data comes from business responses and cache first. Background queries reuse CPA management capabilities and never run on the scheduling hot path.',
      secSchedule: 'Scheduling parameters', secScheduleDesc: 'These tune same-tier ranking and tie spreading after candidate filtering. They never change CPA priority.',
      secRecord: 'History and sampling', secRecordDesc: 'Control sampling, cap, and retention for schedule records. History stores scheduling metadata only.',
      secActions: 'Restore and cleanup', secActionsDesc: 'Return to CPA native scheduling quickly, or clear history saved by the plugin.',
      fieldRefreshMinutes: 'Background refresh interval', helpRefreshMinutes: 'Time between normal quota queries.',
      fieldIdleMinutes: 'Idle refresh interval', helpIdleMinutes: 'Query less often during long periods without business traffic.',
      fieldTtlMinutes: 'Quota data validity', helpTtlMinutes: 'Older snapshots are marked stale and favor native fallback.',
      fieldResetDelaySeconds: 'Post-reset recheck delay', helpResetDelaySeconds: 'How long to wait after reset_at before confirming the new window.',
      fieldConcurrency: 'Maximum refresh concurrency', helpConcurrency: 'Accounts queried at the same time during a batch refresh.',
      fieldActiveMinutes: 'Active-period window', helpActiveMinutes: 'Business traffic within this many minutes marks the plugin active.',
      fieldStartupRefresh: 'Refresh all immediately on startup', helpStartupRefresh: 'Query every account after load. Turn off to reduce startup traffic.',
      fieldProtect: '5h low-quota protection', helpProtect: 'When 5h remaining is below the threshold, reduce preference inside the same priority tier only.',
      fieldThreshold: '5h protection threshold', helpThreshold: 'Below this percentage, preference is reduced within the tier. It does not mean exhausted.',
      fieldMinimumHours: 'Minimum Pace time denominator', helpMinimumHours: 'Lower bound for hours to reset in the formula, avoiding a near-zero denominator.',
      fieldTiePercent: 'Near-tie threshold', helpTiePercent: 'Same-tier Pace scores within this percentage are treated as tied for fair rotation.',
      fieldRetentionDays: 'Record retention days', helpRetentionDays: 'Schedule history and quota trends older than this are cleaned up.',
      fieldSamplePercent: 'Schedule record sampling', helpSamplePercent: 'Share of schedule events recorded. 100% records everything.',
      fieldMaxRecords: 'Record cap', helpMaxRecords: 'Once the cap is reached, older records are removed first.',
      unitMinutes: 'min', unitSeconds: 'sec', unitAccounts: 'accounts', unitPercent: '%', unitHours: 'h', unitDays: 'days', unitRecords: 'records',
      restoreTitle: 'Restore native scheduling', restoreText: 'Set the working mode to Native to stop active Pace selection immediately and return routing to CPA. Account priority, auth files, and session affinity are untouched.', restoreButton: 'Restore native scheduling',
      clearTitle: 'Clear schedule history', clearText: 'Clear schedule records and quota trends without changing configuration, auth files, or current quota snapshots.', clearButton: 'Clear history data',
      clearSuccess: 'Schedule history cleared', clearFailed: 'Could not clear history', restoreSuccess: 'CPA native scheduling restored',
      confirmCancel: 'Cancel', restoreConfirmTitle: 'Restore CPA native scheduling?', restoreConfirmMessage: 'Saving sets the working mode to Native. Pace will no longer change routing. Accounts, priority, session affinity, and other settings stay as they are.', restoreConfirmDirty: 'Saving sets the working mode to Native. Other unsaved setting changes will be discarded; accounts and CPA configuration are untouched.', restoreConfirmAction: 'Restore native scheduling',
      clearConfirmTitle: 'Clear schedule history?', clearConfirmMessage: 'Schedule records and quota trends will be cleared. This cannot be undone. Configuration, auth files, and quota snapshots are not affected.', clearConfirmAction: 'Clear history',
      errNumber: 'Enter a number.', errInteger: 'Enter a whole number.', errRange: 'Enter a value from {min} to {max}.', errSaveInvalid: 'Fix the highlighted fields first.',
      resetDue: 'Awaiting window refresh', resetDueTitle: 'Reset time has passed; waiting for new-window evidence', resetIn: 'in {duration}', inDuration: 'in {duration}', aboutDuration: 'in about {duration}', justNow: 'Just now', minutesAgo: '{n} min ago', hoursAgo: '{n} h ago', daysAgo: '{n} d ago', dueSoon: 'Due shortly', dueNow: 'Due now', durationUnderMinute: '<1 min', durationDays: '{d} d {h} h', durationHours: '{h} h {m} min', durationMinutes: '{m} min',
      statusFresh: 'Fresh', statusAging: 'Aging', statusStale: 'Stale', statusUnknown: 'Unknown', statusExhaustedShort: '5h exhausted', statusExhaustedLong: 'Weekly exhausted', statusCooldown: 'Cooling down', statusDisabled: 'Disabled', statusRefreshFailed: 'Refresh failed',
      srcResponse: 'Business response', srcBackground: 'Background refresh', srcManual: 'Manual refresh', srcCache: 'Local cache', srcHost: 'CPA host', srcUnknown: 'Unknown source',
      rHighestPace: 'Highest Pace within the tier', rTieRotation: 'Near tie; fair rotation within the tier', rShortProtected: '5h low-quota protection lowers same-tier preference', rLowerPriority: 'Below the highest available priority', rExhaustedShort: '5h window exhausted; waiting for reset', rExhaustedLong: 'Weekly quota exhausted; waiting for reset', rCooldown: 'CPA native cooldown', rDisabled: 'Auth file disabled', rUnknownData: 'Quota data unknown; deferred to CPA native policy', rStaleData: 'Quota data stale; deferred to CPA native policy', rRefreshFailed: 'Quota refresh failed; using last valid snapshot', rSelected: 'Selected for this schedule', rNotSelected: 'A better same-tier account was available',
      eNative: 'Native mode; routing untouched', eObserve: 'Observe mode; actual selection unchanged', eSessionAffinity: 'Native session-affinity protection; deferred to native selection', ePinned: 'Explicit auth file kept', eSingleCandidate: 'Only candidate kept', eNoCandidate: 'No available candidate; host behavior retained', eAllExhausted: 'All candidates exhausted; native fallback', eUncertain: 'Insufficient quota data; native fallback', ePluginError: 'Plugin error; native fallback', eTied: 'Tie rotation', eModePace: 'Pace mode selection', eFallback: 'Fallback to CPA native scheduling'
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
      saving: false, clearing: false, restoring: false, settingsInit: false, settingsDirty: false,
      savedConfig: null, draft: null,
      accounts: { q: '', status: 'all', tier: 'all', sort: 'rank', dir: 'asc', selected: Object.create(null) },
      history: { q: '', mode: 'all', outcome: 'all', page: 1 },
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
      short_protection:['5h 低额度保护','5h protection'], burst_balance:['分散突发请求','Burst balancing'],
      mixed_provider:['非纯 Codex 候选','Mixed providers'], unsafe_context:['无法确认路由上下文','Unknown routing context'],
      incomplete_quota:['同层额度数据不完整','Incomplete quota in top tier'], storage_unavailable:['存储不可用','Storage unavailable'],
      roster_unavailable:['账号列表未同步','Roster unavailable'], contention:['并发竞争，交还宿主','Concurrent selection; native fallback'],
      websocket:['WebSocket 由宿主处理','WebSocket left to CPA'],child_session:['子会话由宿主处理','Child session left to CPA']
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
    var tone = mode === 'pace' ? 'info' : (mode === 'observe' ? 'warn' : (mode === 'native' ? 'neutral' : 'neutral'));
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
  function affinityTone(a) { return a === 'on' ? 'info' : (a === 'off' ? 'neutral' : 'warn'); }
  function roleText(r) { return r === 'scheduler' ? T('roleScheduler') : (r === 'advisor' ? T('roleAdvisor') : T('roleUnknown')); }
  function roleIcon(r) { return r === 'advisor' ? 'link' : 'sliders'; }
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
    if (st.storage === 'error' || !st.rosterFresh) return {label:T('rtYield'),desc:st.storage==='error'?T('storageErrorTitle'):(state.ui.lang==='zh'?'账号列表未同步，暂用原生调度。':'Roster unavailable. Using native routing.'),tone:'warn',alert:true,observing:mode==='observe'};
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
      if (aff === 'unknown') return {label:T('affinityUnknown'),desc:state.ui.lang==='zh'?'尚未收到原生绑定建议请求，无法确认亲和性。':'No binding invitations yet. Affinity not confirmed.',tone:'neutral',alert:false,observing:mode==='observe'};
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
    $('brand-sub').textContent = T('brandSub');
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
    $('brand-sub').textContent = T(state.ui.page + 'Subtitle', {n:st.events.length,days:st.config.retentionDays,max:st.config.maxRecords});
    $('header-refresh').hidden = !st.refreshEnabled || (state.ui.page !== 'overview' && state.ui.page !== 'settings');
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
    var note = (copy.kind === 'auth_missing' || copy.kind === 'auth_invalid' || copy.kind === 'forbidden') ? T('fatalAuthNote') : T('fatalGenericNote');
    view.innerHTML = '<div class="fatal-card" role="alert">' +
      '<div class="fatal-icon ' + ((copy.kind === 'auth_missing' || copy.kind === 'auth_invalid') ? 'auth' : '') + '">' + icon(copy.icon) + '</div>' +
      '<h1>' + esc(copy.title) + '</h1><p>' + esc(copy.desc) + '</p>' +
      (detail ? '<div class="fatal-detail">' + esc(detail) + '</div>' : '') +
      '<div class="fatal-actions"><button class="btn primary" type="button" data-action="retry-load">' + icon('refresh') + '<span>' + esc(T('retry')) + '</span></button></div>' +
      '<p class="fatal-note">' + esc(note) + '</p></div>';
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
  function restoreNative() {
    if (state.ui.saving || state.ui.restoring) return;
    var dirty = state.ui.settingsDirty;
    showConfirm({ title: T('restoreConfirmTitle'), message: T(dirty ? T('restoreConfirmDirty') : T('restoreConfirmMessage')), confirmLabel: T('restoreConfirmAction'), info: true }).then(function (ok) {
      if (!ok) return;
      var payload = cloneConfig(state.ui.savedConfig || (state.ui.state && state.ui.state.config));
      payload.mode = 'native';
      state.ui.restoring = true;
      state.ui.saving = true;
      updateSavebar();
      apiRequest('/settings', { method: 'PUT', body: payload }).then(function () {
        state.ui.saving = false;
        state.ui.restoring = false;
        applyLocalSavedConfig(payload);
        toast(T('restoreSuccess'), 'ok');
        return loadState({ forceSettings: true });
      }).catch(function (err) {
        state.ui.saving = false;
        state.ui.restoring = false;
        updateSavebar();
        toast(describeError(err), 'error');
      });
    });
  }

  // ---- Runtime summary rendering ----
  function noticeHtml(tone, iconName, title, text) {
    return '<div class="notice ' + tone + '">' + icon(iconName) + '<div class="notice-copy">' +
      (title ? '<strong>' + esc(title) + '</strong>' : '') + '<span>' + esc(text) + '</span></div></div>';
  }
  function runtimeNoticesHtml(st, compact) {
    var rt = runtimeSummary(st);
    var html = '';
    if (!rt) return html;
    if (rt.alert) html += noticeHtml('warn', 'shield', compact ? '' : T('compatAlertTitle'), rt.desc);
    if (rt.observing && compact && !rt.alert) html += noticeHtml('info', 'eye', '', T('observeNotice'));
    if (!compact) {
      if (st.storage === 'error') html += noticeHtml('warn', 'database', T('storageErrorTitle'), T('storageErrorDesc'));
      if (!st.refreshEnabled) html += noticeHtml('neutral', 'info', T('refreshDisabledTitle'), T('refreshDisabledDesc'));
    }
    return html;
  }
  function renderRuntime() {
    var st = state.ui.state;
    if (!st) return;
    var rt = runtimeSummary(st);
    var live = $('live-state');
    if (live) {
      live.title = state.ui.lastStateAt ? fmtFull(Math.floor(state.ui.lastStateAt / 1000)) : '';
    }
    var accNotice = $('accounts-notice');
    if (accNotice) {
      var notice = runtimeNoticesHtml(st, true);
      accNotice.innerHTML = notice;
      accNotice.hidden = !notice;
    }
    var histNotice = $('history-notice');
    if (histNotice) {
      var hnote = '';
      if (st.dropped > 0) hnote = noticeHtml('neutral', 'info', '', T('droppedText', { n: st.dropped }));
      if (st.storage === 'error') hnote += noticeHtml('warn', 'database', T('storageErrorTitle'), T('storageErrorDesc'));
      histNotice.innerHTML = hnote;
      histNotice.hidden = !hnote;
    }
    refreshSettingsContext();
  }
  function refreshSettingsContext() {
    var box = $('settings-context');
    var st = state.ui.state;
    if (!box || !st) return;
    var rt = runtimeSummary(st);
    var html = noticeHtml(rt.tone === 'ok' ? 'info' : (rt.tone === 'warn' ? 'warn' : 'neutral'), roleIcon(st.role), T('settingsContextTitle') + ' · ' + roleText(st.role), rt.label + ' — ' + rt.desc);

    if (st.storage === 'error') html += noticeHtml('warn', 'database', T('storageErrorTitle'), T('storageErrorDesc'));
    if (!st.refreshEnabled) html += noticeHtml('neutral', 'info', T('refreshDisabledTitle'), T('refreshDisabledDesc'));
    box.innerHTML = html;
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
  function renderOverview() {
    var root = $('page-overview');
    var st = state.ui.state;
    if (!root || !st) return;
    var overviewFocus = captureFocus(root);
    var rt = runtimeSummary(st);
    var cfg = st.config;
    var c = accountCounts(st);
    var notices = runtimeNoticesHtml(st, false);
    var strategy = strategyText(st.strategy);
    var affinitySub = st.affinity === 'on' ? (st.role === 'advisor' ? T('summaryAffinitySubOnAdvisor') : T('summaryAffinitySubOnScheduler')) : (st.affinity === 'off' ? T('summaryAffinitySubOff') : T('summaryAffinitySubUnknown'));
    var rtTone = rt.tone === 'ok' ? 'ok' : (rt.tone === 'warn' ? 'warn' : (rt.tone === 'info' ? 'info' : 'neutral'));
    var html = '';
    if (notices) html += '<div class="notice-stack">' + notices + '</div>';
    html += '<section class="card summary-card" aria-label="' + esc(T('summaryMode')) + '"><div class="summary-grid">' +
      '<div class="summary-cell"><div class="summary-label">' + icon('playback') + esc(T('summaryMode')) + '</div><div class="summary-value"><span class="badge ' + (cfg.mode === 'pace' ? 'info' : (cfg.mode === 'observe' ? 'warn' : 'neutral')) + '">' + esc(modeLabel(cfg.mode)) + '</span></div><div class="summary-sub">' + esc(cfg.mode === 'native' ? T('modeNativeTag') : (cfg.mode === 'observe' ? T('modeObserveTag') : T('modePaceTag'))) + '</div></div>' +
      '<div class="summary-cell"><div class="summary-label">' + icon('gauge') + esc(T('summaryEffective')) + '</div><div class="summary-value"><span class="badge ' + rtTone + '"><span class="dot"></span>' + esc(rt.label) + '</span></div><div class="summary-sub">' + esc(roleText(st.role) + ' · ' + rt.desc) + '</div></div>' +
      '<div class="summary-cell"><div class="summary-label">' + icon('sliders') + esc(T('summaryStrategy')) + '</div><div class="summary-value">' + esc(strategy) + '</div><div class="summary-sub">' + esc(T('summaryStrategySub')) + '</div></div>' +
      '<div class="summary-cell"><div class="summary-label">' + icon('link') + esc(T('summaryAffinity')) + '</div><div class="summary-value"><span class="badge ' + affinityTone(st.affinity) + '"><span class="dot"></span>' + esc(affinityText(st.affinity)) + '</span></div><div class="summary-sub">' + esc(affinitySub) + '</div></div>' +
      '</div></section>';

    // Stats
    var exhaustedSub = (c.shortExhausted + c.longExhausted) > 0 ? T('statExhaustedSub', { short: c.shortExhausted, long: c.longExhausted }) : T('statExhaustedNone');
    var staleAny = c.stale + c.unknown + c.refreshFailed;
    var staleSub = staleAny > 0 ? T('statStaleSub', { unknown: c.unknown, failed: c.refreshFailed }) : T('statStaleNone');
    var resetSub = c.resetsSoon > 0 ? T('statResetNearest', { duration: fmtDuration(Math.max(1, c.nearestReset - nowSec())) }) : T('statResetNone');
    html += '<div class="stat-grid">' +
      '<div class="card stat-card good"><div class="stat-info"><div class="stat-label">' + esc(T('statAvailable')) + '</div><div class="stat-value">' + c.available + '</div><div class="stat-sub">' + esc(T('statAvailableSub')) + ' · ' + esc(T('statTotalAccounts', { n: c.total })) + '</div></div><div class="stat-icon">' + icon('shieldCheck') + '</div></div>' +
      '<div class="card stat-card exhausted"><div class="stat-info"><div class="stat-label">' + esc(T('statExhausted')) + '</div><div class="stat-value">' + (c.shortExhausted + c.longExhausted) + '</div><div class="stat-sub">' + esc(exhaustedSub) + '</div></div><div class="stat-icon">' + icon('slash') + '</div></div>' +
      '<div class="card stat-card' + (staleAny > 0 ? ' attention' : '') + '"><div class="stat-info"><div class="stat-label">' + esc(T('statStale')) + '</div><div class="stat-value">' + c.stale + '</div><div class="stat-sub">' + esc(staleSub) + '</div></div><div class="stat-icon">' + icon(staleAny > 0 ? 'alerts' : 'database') + '</div></div>' +
      '<div class="card stat-card"><div class="stat-info"><div class="stat-label">' + esc(T('statReset')) + '</div><div class="stat-value">' + c.resetsSoon + '</div><div class="stat-sub">' + esc(resetSub) + '</div></div><div class="stat-icon">' + icon('clock') + '</div></div>' +
      '</div>';

    // Charts panels
    html += '<div class="overview-panels">';
    html += '<section class="card chart-card" aria-labelledby="trend-title"><div class="card-head"><div><h2 id="trend-title" class="card-title">' + esc(T('trendTitle')) + '</h2><p class="card-desc">' + esc(T('trendDesc')) + '</p></div></div><div id="overview-trend-chart" class="chart-area"></div></section>';
    var dist = st.distribution.slice().sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
    var distTotal = dist.reduce(function (sum, d) { return sum + d.count; }, 0);
    var distHtml = '';
    if (dist.length) {
      var maxCount = dist[0].count || 1;
      dist.forEach(function (d, i) {
        var pct = distTotal > 0 ? Math.round((d.count / distTotal) * 1000) / 10 : 0;
        var width = Math.max(2, (d.count / maxCount) * 100);
        distHtml += '<div class="dist-row"><div class="dist-top"><span class="dist-name" title="' + esc(d.name || T('distributionUnknown')) + '">' + esc(d.name || T('distributionUnknown')) + '</span><span class="dist-val">' + esc(T('distributionCount', { n: d.count })) + '<span class="sub">' + esc(T('distributionPercent', { p: pct })) + '</span></span></div><div class="dist-track"><div class="dist-bar c' + (i % 6) + '" style="width:' + width.toFixed(1) + '%"></div></div></div>';
      });
      distHtml += '<div class="chart-footnote">' + esc(T('distributionTotal', { n: distTotal })) + '</div>';
    } else {
      distHtml = '<div class="table-empty" style="padding:32px 10px 28px"><div class="table-empty-icon">' + icon('list') + '</div><strong>' + esc(T('distributionEmpty')) + '</strong><p>' + esc(T('distributionEmptyHint')) + '</p></div>';
    }
    html += '<section class="card dist-card" aria-labelledby="dist-title"><div class="card-head"><div><h2 id="dist-title" class="card-title">' + esc(T('distributionTitle')) + '</h2><p class="card-desc">' + esc(T('distributionDesc')) + '</p></div></div><div class="dist-list">' + distHtml + '</div></section>';
    html += '</div>';

    // Formula insight
    html += '<section class="card insight-card" aria-labelledby="formula-title"><div class="insight-icon">' + icon('gauge') + '</div><div class="insight-main"><div class="insight-title" id="formula-title">' + esc(T('formulaTitle')) + '<span>' + esc(T('formulaSub')) + '</span></div>' +
      '<div class="formula-line"><span class="formula">' + esc(T('formulaEquation', { min: cfg.minimumHours })) + '</span><span>' + esc(T('formulaExample', { min: cfg.minimumHours })) + '</span></div>' +
      '<div class="insight-notes"><span>' + esc(T('formulaNote1')) + '</span><span>' + esc(T('formulaNote2')) + '</span><span>' + esc(T('formulaNote3')) + '</span></div></div></section>';

    // Recent events
    var events = st.events.slice().sort(function (a, b) { return (asNum(b.at) || 0) - (asNum(a.at) || 0); }).slice(0, 6);
    html += '<section class="card recent-card" aria-labelledby="recent-title"><div class="card-head"><div><h2 id="recent-title" class="card-title">' + esc(T('recentTitle')) + '</h2><p class="card-desc">' + esc(T('recentDesc')) + '</p></div>' +
      '<button class="card-link" type="button" data-action="go-history">' + esc(T('viewAll')) + icon('chevronRight') + '</button></div>';
    if (events.length) {
      html += '<div class="table-scroll plain" style="margin-top:10px"><table class="data-table" style="min-width:860px"><thead><tr>' + T('recentCols').map(function (cLabel) { return '<th scope="col">' + esc(cLabel) + '</th>'; }).join('') + '</tr></thead><tbody>';
      events.forEach(function (e) { html += recentRowHtml(e); });
      html += '</tbody></table></div><p class="scroll-hint">' + esc(T('recentScrollHint')) + '</p>';
    } else {
      html += '<div class="table-empty"><div class="table-empty-icon">' + icon('history') + '</div><strong>' + esc(T('recentEmpty')) + '</strong><p>' + esc(T('recentEmptyHint')) + '</p></div>';
    }
    html += '</section>';
    root.innerHTML = html;

    // Trend chart (real data only)
    var chartEl = $('overview-trend-chart');
    if (chartEl) {
      var trend = st.trend;
      if (trend.length) {
        var latest = trend[trend.length - 1];
        var ok = renderLineChart(chartEl, trend, [{ key: 'remaining', label: T('windowLongLabel') }], { area: true, height: 224, ariaLabel: T('trendAria', { n: trend.length }) + ' · ' + fmtPct(latest.remaining) });
        if (ok) {
          var note = document.createElement('div');
          note.className = 'chart-footnote';
          note.textContent = T('trendLatest', { time: fmtDateTime(latest.at), pct: fmtPct(latest.remaining) });
          chartEl.appendChild(note);
        }
      }
      if (!chartEl.querySelector('.chart-shell')) {
        chartEl.innerHTML = '<div class="table-empty" style="padding:28px 12px"><div class="table-empty-icon">' + icon('trend') + '</div><strong>' + esc(T('trendEmpty')) + '</strong><p>' + esc(T('trendEmptyHint')) + '</p></div>';
      }
    }
    var recentScroller = root.querySelector('.recent-card .table-scroll');
    if (recentScroller) {
      recentScroller.closest('.recent-card').classList.toggle('has-overflow', recentScroller.scrollWidth > recentScroller.clientWidth + 1);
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
  function recentRowHtml(e) {
    var at = asTs(e.at);
    var rec = asText(e.recommended), act = asText(e.actual);
    var reason = eventReason(e);
    var fb = eventFallbackText(e);
    var actualHtml = act ? '<span class="strong">' + esc(act) + '</span>' : '<span class="account-ref-muted">' + esc(T('hostActualMissing')) + '</span>';
    var mode = asText(e.mode);
    return '<tr>' +
      '<td class="time-cell"><span class="time-main" title="' + esc(fmtFull(at)) + '">' + esc(fmtDateTime(at)) + '</span></td>' +
      '<td>' + modeBadge(mode) + '</td>' +
      '<td><span class="model-cell">' + esc(asText(e.model) || '—') + '</span></td>' +
      '<td><div class="cell-main"><span class="account-ref recommended">' + (rec ? esc(rec) : '—') + '</span>' + icon('arrowRight') + actualHtml + '</div>' +
      (asNum(e.count) != null || asNum(e.priority) != null ? '<span class="cell-sub">' + esc(T('recentCandidates', { n: asNum(e.count) != null ? asNum(e.count) : '—', p: asNum(e.priority) != null ? asNum(e.priority) : '—' })) + '</span>' : '') + '</td>' +
      '<td class="reason-cell">' + (reason ? '<span class="reason-text plain">' + esc(reason) + '</span>' : '') + (fb ? '<span class="cell-sub">' + esc(fb) + '</span>' : '') + (!reason && !fb ? '<span class="account-ref-muted">—</span>' : '') + '</td>' +
      '<td class="num">' + esc(fmtLatency(asNum(e.micros))) + '</td></tr>';
  }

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
    if (state.ui.accounts.status === 'all' || statusFilters().indexOf(state.ui.accounts.status) === -1) state.ui.accounts.status = 'all';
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
      if (statusSel) statusSel.value = state.ui.accounts.status;
      var stSel = $('accounts-tier');
      if (stSel) stSel.value = state.ui.accounts.tier;
    }
    var hint = $('accounts-hint');
    if (hint) hint.textContent = T('sortHint');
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
  var ACCOUNT_COL_KEYS = ['name', 'plan', 'priority', 'shortRemaining', 'shortReset', 'longRemaining', 'longReset', 'score', 'rank', 'status', 'source', 'updated', 'next', 'reason', null];
  function sortThHtml(label, key, id, extraClass) {
    if (!key) return '<th scope="col" class="' + extraClass + '">' + esc(label) + '</th>';
    var active = state.ui.accounts.sort === key;
    var ariaSort = active ? (state.ui.accounts.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return '<th scope="col" class="' + extraClass + '" aria-sort="' + ariaSort + '"><button class="th-sort" type="button" data-sort-key="' + esc(key) + '" aria-label="' + esc(label + ' — ' + T('sortBy')) + '">' + esc(label) +
      '<span class="sort-icon" aria-hidden="true"><span class="sort-both">' + icon('sort') + '</span><span class="sort-up">' + icon('sortUp') + '</span><span class="sort-down">' + icon('sortDown') + '</span></span></button></th>';
  }
  function renderAccountsEmpty() {
    var st = state.ui.state;
    var total = st.accounts.length;
    if (!total) {
      return '<div class="table-empty"><div class="table-empty-icon">' + icon('accounts') + '</div><strong>' + esc(T('emptyAccountsTitle')) + '</strong><p>' + esc(T('emptyAccountsText')) + '</p><button class="btn" type="button" data-action="reload-state">' + icon('refresh') + '<span>' + esc(T('retryLoad')) + '</span></button></div>';
    }
    return '<div class="table-empty"><div class="table-empty-icon">' + icon('search') + '</div><strong>' + esc(T('emptyFilteredTitle')) + '</strong><p>' + esc(T('emptyFilteredText')) + '</p><button class="btn" type="button" data-action="clear-account-filters">' + esc(T('clearFilters')) + '</button></div>';
  }
  function windowRemainingCell(win, low) {
    var v = win ? win.remaining : null;
    if (v == null) return '<span class="quota-pct muted">—</span><span class="cell-sub">' + esc(T('noData')) + '</span>';
    var tone = toneFor(v, low, 30);
    return '<div class="quota-top"><span class="quota-pct">' + esc(fmtPct(v)) + '</span></div>' + meter(v, tone, fmtPct(v));
  }
  function windowResetCell(win) {
    if (!win) return '<span class="account-ref-muted">—</span>';
    var ts = windowResetAt(win);
    if (ts == null) return '<span class="account-ref-muted">—</span>';
    var r = fmtReset(win);
    return '<div class="time-cell"><span class="time-main' + (r.due ? ' due' : '') + '" title="' + esc(r.title) + '">' + esc(r.text) + '</span><span class="time-sub">' + esc(fmtDateTime(ts)) + '</span></div>';
  }
  function accountRowHtml(a, topPriority) {
    var cfg = state.ui.state.config;
    var selected = !!state.ui.accounts.selected[a.key];
    var reason = reasonText(a.reason, false);
    var shortLow = cfg.protect ? cfg.threshold : 10;
    var failureSub = '';
    if (a.failure && a.failure !== a.reason) failureSub = '<span class="cell-sub failure-badge" title="' + esc(a.failure) + '">' + icon('warning') + esc(a.failure) + '</span>';
    var next = fmtNext(a.next);
    var prio = '<span class="prio' + (a.priority != null && a.priority === topPriority ? ' top' : '') + '">' + (a.priority != null ? esc(a.priority) : '—') + '</span>';
    var rank = (a.rank != null && a.rank > 0) ? '<span class="rank' + (a.rank === 1 ? ' first' : '') + '">#' + esc(fmtScore(a.rank)) + '</span>' : '<span class="account-ref-muted">—</span>';
    var upd = a.updated != null ? '<div class="time-cell"><span class="time-main" title="' + esc(fmtFull(a.updated)) + '">' + esc(fmtAgo(a.updated)) + '</span><span class="time-sub">' + esc(fmtDateTime(a.updated)) + '</span></div>' : '<span class="account-ref-muted">—</span>';
    var nextHtml = a.next != null ? '<div class="time-cell"><span class="time-main" title="' + esc(next.title) + '">' + esc(next.text) + '</span><span class="time-sub">' + esc(fmtDateTime(a.next)) + '</span></div>' : '<span class="account-ref-muted">—</span>';
    return '<tr class="' + (selected ? 'row-selected' : '') + '" data-row-key="' + esc(a.key) + '">' +
      '<td class="col-check"><input type="checkbox" data-account-check="' + esc(a.key) + '"' + (selected ? ' checked' : '') + ' aria-label="' + esc(T('selectAccountAria', { name: a.name })) + '"></td>' +
      '<td class="col-name"><button class="account-link" type="button" data-action="open-account" data-key="' + esc(a.key) + '" title="' + esc(T('detailsFor', { name: a.name })) + '"><span class="link-name">' + esc(a.name) + '</span>' + icon('chevronRight') + '</button>' +
      '<span class="cell-sub mono" title="' + esc(a.key) + '">' + esc(a.key.length > 14 ? a.key.slice(0, 12) + '…' : a.key) + '</span></td>' +
      '<td><span class="plan-text">' + esc(planText(a.plan)) + '</span></td>' +
      '<td>' + prio + '</td>' +
      '<td class="quota-cell">' + windowRemainingCell(a.short, shortLow) + '</td>' +
      '<td>' + windowResetCell(a.short) + '</td>' +
      '<td class="quota-cell">' + windowRemainingCell(a.long, 10) + '</td>' +
      '<td>' + windowResetCell(a.long) + '</td>' +
      '<td><span class="score">' + esc(fmtScore(a.score)) + '</span></td>' +
      '<td>' + rank + '</td>' +
      '<td>' + statusBadge(a.status) + '</td>' +
      '<td><span class="cell-main">' + esc(sourceText(a.source)) + '</span></td>' +
      '<td>' + upd + '</td>' +
      '<td>' + nextHtml + '</td>' +
      '<td class="reason-cell">' + (reason ? '<span class="reason-text" title="' + esc(reason) + '">' + esc(reason) + '</span>' : '<span class="reason-empty">—</span>') + failureSub + '</td>' +
      '<td><button class="row-action" type="button" data-action="refresh-account" data-key="' + esc(a.key) + '" data-refresh-button aria-label="' + esc(T('refreshOneAria', { name: a.name })) + '" title="' + esc(T('refreshOne')) + '"><span class="btn-spinner" aria-hidden="true"></span>' + icon('refresh') + '</button></td>' +
      '</tr>';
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
    var labels = T('accountCols');
    var visibleKeys = list.map(function (a) { return a.key; });
    var allSelected = visibleKeys.length > 0 && visibleKeys.every(function (k) { return !!state.ui.accounts.selected[k]; });
    var someSelected = visibleKeys.some(function (k) { return !!state.ui.accounts.selected[k]; });
    var html = '<div class="table-scroll"><table class="data-table accounts-table"><caption class="sr-only">' + esc(T('accountsTitle')) + '</caption><thead><tr>' +
      '<th scope="col" class="col-check"><input type="checkbox" id="accounts-check-all"' + (allSelected ? ' checked' : '') + ' aria-label="' + esc(T('selectAllAria')) + '"></th>';
    labels.forEach(function (label, i) {
      var cls = i === 0 ? 'col-name' : '';
      html += sortThHtml(label, ACCOUNT_COL_KEYS[i], 'accounts-col-' + i, cls);
    });
    html += '</tr></thead><tbody>';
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
      var modeSel = $('history-mode');
      if (modeSel) {
        modeSel.innerHTML = [['all', T('historyModeAll')], ['native', T('modeNative')], ['observe', T('modeObserve')], ['pace', T('modePace')]].map(function (p) {
          return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>';
        }).join('');
        modeSel.value = state.ui.history.mode;
        modeSel.setAttribute('aria-label', T('filterModeAria'));
      }
      var outSel = $('history-outcome');
      if (outSel) {
        outSel.innerHTML = [['all', T('outcomeAll')], ['observe', T('outcomeObserve')], ['pace', T('outcomePace')], ['fallback', T('outcomeFallback')], ['affinity', T('outcomeAffinity')], ['native', T('outcomeNative')]].map(function (p) {
          return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>';
        }).join('');
        outSel.value = state.ui.history.outcome;
        outSel.setAttribute('aria-label', T('filterOutcomeAria'));
      }
    } else {
      var ms = $('history-mode');
      if (ms) ms.value = state.ui.history.mode;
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
    var mode = state.ui.history.mode;
    var outcome = state.ui.history.outcome;
    return events.filter(function (e) {
      if (mode !== 'all' && asText(e.mode) !== mode) return false;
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
  function historyFilterActive() {
    return state.ui.history.q.trim() !== '' || state.ui.history.mode !== 'all' || state.ui.history.outcome !== 'all';
  }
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
      root.innerHTML = '<div class="table-empty"><div class="table-empty-icon">' + icon('history') + '</div><strong>' + esc(T('historyEmptyTitle')) + '</strong><p>' + esc(filtered ? T('historyEmptyFilteredText') : T('historyEmptyText')) + '</p>' +
        (filtered ? '<button class="btn" type="button" data-action="clear-history-filters">' + esc(T('clearHistoryFilters')) + '</button>' : '') + '</div>';
      pager.innerHTML = '';
      updateOverflowHint(root);
      restoreFocus(pager, historyFocus);
      return;
    }
    var resolve = buildRefResolver();
    var labels = T('historyCols');
    var html = '<div class="table-scroll"><table class="data-table history-table"><caption class="sr-only">' + esc(T('historyTitle')) + '</caption><thead><tr>' +
      labels.map(function (l) { return '<th scope="col">' + esc(l) + '</th>'; }).join('') + '</tr></thead><tbody>';
    slice.forEach(function (e) {
      var at = asTs(e.at);
      var rec = asText(e.recommended), act = asText(e.actual);
      var mode = asText(e.mode);
      var reason = eventReason(e);
      var fb = eventFallbackText(e);
      var diff = mode !== 'native' && differentKnownAccounts(rec, act, resolve);
      var fallbackCell = fb || (e.fallback === true ? T('fallbackGeneric') : '');
      var actualHtml = act ? '<div class="actual-line"><span class="account-ref" title="' + esc(act) + '">' + esc(act) + '</span>' +
        (diff ? '<span class="mismatch" title="' + esc(T('mismatchTip')) + '">' + icon('arrowRight') + esc(T('mismatchKnown')) + '</span>' : '') + '</div>' :
        '<span class="account-ref-muted">' + esc(T('hostActualMissing')) + '</span>';
      html += '<tr>' +
        '<td class="time-cell"><span class="time-main" title="' + esc(fmtFull(at)) + '">' + esc(fmtDateTime(at, true)) + '</span><span class="time-sub">' + esc(fmtAgo(at)) + '</span></td>' +
        '<td class="model-cell">' + esc(asText(e.model) || '—') + '</td>' +
        '<td class="num">' + (asNum(e.count) != null ? esc(asNum(e.count)) : '—') + '</td>' +
        '<td>' + (asNum(e.priority) != null ? '<span class="prio">' + esc(asNum(e.priority)) + '</span>' : '<span class="account-ref-muted">—</span>') + '</td>' +
        '<td>' + (rec ? '<span class="account-ref recommended" title="' + esc(rec) + '">' + esc(rec) + '</span>' : '<span class="account-ref-muted">—</span>') + '</td>' +
        '<td class="actual-cell">' + actualHtml + '</td>' +
        '<td>' + modeBadge(mode) + '</td>' +
        '<td class="reason-cell">' + (reason ? '<span class="reason-text" title="' + esc(reason) + '">' + esc(reason) + '</span>' : '<span class="account-ref-muted">—</span>') + '</td>' +
        '<td class="reason-cell">' + (fallbackCell ? '<span class="reason-text" title="' + esc(fallbackCell) + '">' + esc(fallbackCell) + '</span>' : '<span class="account-ref-muted">—</span>') + '</td>' +
        '<td>' + (e.affinity === true ? '<span class="affinity-yield">' + esc(T('affinityYieldYes')) + '</span>' : '<span class="account-ref-muted">' + esc(T('affinityYieldNo')) + '</span>') + '</td>' +
        '<td class="num">' + esc(fmtLatency(asNum(e.micros))) + '</td>' +
        '</tr>';
    });
    html += '</tbody></table></div>';
    root.innerHTML = html;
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
  function numberFieldHtml(f) {
    var key = f.key;
    var step = f.kind === 'int' ? '1' : '0.1';
    return '<div class="field" data-field="' + esc(key) + '">' +
      '<label for="cfg-' + esc(key) + '">' + esc(fieldLabel(key)) + '</label>' +
      '<div class="input-wrap"><input id="cfg-' + esc(key) + '" type="number" inputmode="decimal" data-config="' + esc(key) + '" min="' + esc(f.min) + '" max="' + esc(f.max) + '" step="' + step + '" aria-describedby="help-' + esc(key) + ' err-' + esc(key) + '"><span class="input-unit">' + esc(unitLabel(f.unit)) + '</span></div>' +
      '<p class="field-help" id="help-' + esc(key) + '">' + esc(helpLabel(key)) + '</p>' +
      '<p class="field-error" id="err-' + esc(key) + '" data-error-for="' + esc(key) + '" aria-live="polite"></p>' +
      '</div>';
  }
  function switchFieldHtml(key, helpKey, labelKey, disabled) {
    return '<div class="field switch-field' + (disabled ? ' is-disabled' : '') + '" data-field="' + esc(key) + '">' +
      '<div class="switch-copy"><label class="switch-label" for="cfg-' + esc(key) + '">' + esc(T(labelKey)) + '</label><span class="field-help" id="help-' + esc(key) + '">' + esc(T(helpKey)) + '</span></div>' +
      '<label class="switch"><input id="cfg-' + esc(key) + '" type="checkbox" data-config="' + esc(key) + '" aria-label="' + esc(T(labelKey)) + '" aria-describedby="help-' + esc(key) + '"><span class="switch-track" aria-hidden="true"></span></label></div>';
  }
  function modeCardHtml(mode, iconName, nameKey, tagKey, descKey) {
    return '<label class="mode-card" data-mode-card="' + esc(mode) + '">' +
      '<input type="radio" name="pace-working-mode" value="' + esc(mode) + '" data-config="mode">' +
      '<span class="mode-top"><span class="mode-icon">' + icon(iconName) + '</span><span class="mode-radio" aria-hidden="true"></span></span>' +
      '<span class="mode-name">' + esc(T(nameKey)) + '<span>' + esc(T(tagKey)) + '</span></span>' +
      '<span class="mode-desc">' + esc(T(descKey)) + '</span></label>';
  }
  function renderSettingsOnce() {
    var root = $('settings-root');
    var st = state.ui.state;
    if (!root || !st) return;
    if (state.ui.settingsBuiltLang === state.ui.lang) return;
    state.ui.settingsBuiltLang = state.ui.lang;
    var refreshFields = FIELD_DEFS.filter(function (f) { return f.group === 'refresh'; });
    var scheduleFields = FIELD_DEFS.filter(function (f) { return f.group === 'schedule'; });
    var recordFields = FIELD_DEFS.filter(function (f) { return f.group === 'records'; });
    var html = '<div class="settings-form">';
    // Mode
    html += '<section class="card settings-section" aria-labelledby="sec-mode-title"><div class="settings-section-head"><div><h2 class="settings-section-title" id="sec-mode-title"><span class="sec-icon">' + icon('playback') + '</span>' + esc(T('secMode')) + '</h2><p class="settings-section-desc">' + esc(T('secModeDesc')) + '</p></div></div>' +
      '<div class="settings-section-body"><div class="mode-grid" role="radiogroup" aria-label="' + esc(T('secMode')) + '">' +
      modeCardHtml('native', 'shield', 'modeNative', 'modeNativeTag', 'modeNativeDesc') +
      modeCardHtml('observe', 'eye', 'modeObserve', 'modeObserveTag', 'modeObserveDesc') +
      modeCardHtml('pace', 'gauge', 'modePace', 'modePaceTag', 'modePaceDesc') +
      '</div><p class="mode-hint">' + icon('info') + ' ' + esc(T('modeHint')) + '</p></div></section>';
    // Refresh
    html += '<section class="card settings-section" aria-labelledby="sec-refresh-title"><div class="settings-section-head"><div><h2 class="settings-section-title" id="sec-refresh-title"><span class="sec-icon">' + icon('refresh') + '</span>' + esc(T('secRefresh')) + '</h2><p class="settings-section-desc">' + esc(T('secRefreshDesc')) + '</p></div></div>' +
      '<div class="settings-section-body"><div class="form-grid">' + refreshFields.map(numberFieldHtml).join('') +
      switchFieldHtml('startupRefresh', 'helpStartupRefresh', 'fieldStartupRefresh', false) + '</div></div></section>';
    // Schedule
    html += '<section class="card settings-section" aria-labelledby="sec-schedule-title"><div class="settings-section-head"><div><h2 class="settings-section-title" id="sec-schedule-title"><span class="sec-icon">' + icon('sliders') + '</span>' + esc(T('secSchedule')) + '</h2><p class="settings-section-desc">' + esc(T('secScheduleDesc')) + '</p></div></div>' +
      '<div class="settings-section-body"><div class="form-grid">' +
      switchFieldHtml('protect', 'helpProtect', 'fieldProtect', false) + scheduleFields.map(function (f) { return f.key === 'protect' ? '' : numberFieldHtml(f); }).join('') + '</div></div></section>';
    // Records
    html += '<section class="card settings-section" aria-labelledby="sec-record-title"><div class="settings-section-head"><div><h2 class="settings-section-title" id="sec-record-title"><span class="sec-icon">' + icon('database') + '</span>' + esc(T('secRecord')) + '</h2><p class="settings-section-desc">' + esc(T('secRecordDesc')) + '</p></div></div>' +
      '<div class="settings-section-body"><div class="form-grid">' + recordFields.map(numberFieldHtml).join('') + '</div></div></section>';
    // Actions
    html += '<section class="card settings-section" aria-labelledby="sec-actions-title"><div class="settings-section-head"><div><h2 class="settings-section-title" id="sec-actions-title"><span class="sec-icon">' + icon('shieldCheck') + '</span>' + esc(T('secActions')) + '</h2><p class="settings-section-desc">' + esc(T('secActionsDesc')) + '</p></div></div>' +
      '<div class="settings-section-body"><div class="action-list">' +
      '<div class="action-row"><div class="action-copy"><strong>' + esc(T('restoreTitle')) + '</strong><p>' + esc(T('restoreText')) + '</p></div><button class="btn secondary" type="button" data-action="restore-native" data-restore-button><span class="btn-spinner" aria-hidden="true"></span><span class="btn-icon">' + icon('shield') + '</span><span>' + esc(T('restoreButton')) + '</span></button></div>' +
      '<div class="action-row"><div class="action-copy"><strong>' + esc(T('clearTitle')) + '</strong><p>' + esc(T('clearText')) + '</p></div><button class="btn danger" type="button" data-action="clear-history" data-clear-button><span class="btn-spinner" aria-hidden="true"></span><span class="btn-icon">' + icon('trash') + '</span><span>' + esc(T('clearButton')) + '</span></button></div>' +
      '</div></div></section>';
    // Savebar
    html += '<div class="savebar" role="group" aria-label="' + esc(T('save')) + '"><div id="save-state" class="save-state"><span class="save-dot" aria-hidden="true"></span><span id="save-text" role="status" aria-live="polite"></span></div>' +
      '<div class="save-actions"><button class="btn" type="button" data-action="discard-settings" data-discard-button>' + esc(T('discard')) + '</button>' +
      '<button class="btn primary" type="button" data-action="save-settings" data-save-button><span class="btn-spinner" aria-hidden="true"></span><span id="save-label">' + esc(T('save')) + '</span></button></div></div>';
    html += '</div>';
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
      var field = thresholdInput.closest('.field');
      if (field) field.classList.toggle('is-disabled', protectOff);
    }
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
    var busy = state.ui.saving || state.ui.restoring;
    var saveState = $('save-state');
    var saveText = $('save-text');
    if (saveText) {
      if (state.ui.saving || state.ui.restoring) saveText.textContent = T('savingSummary');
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
    var restoreBtn = root.querySelector('[data-restore-button]');
    if (restoreBtn) {
      restoreBtn.disabled = busy || state.ui.clearing;
      restoreBtn.classList.toggle('is-busy', state.ui.restoring);
    }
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
      return '<div class="window-card"><div class="window-head"><span>' + esc(label) + '</span></div><div class="window-big unavailable">' + esc(T('noData')) + '</div><div class="window-empty-note">' + esc(T('windowUnknownNote')) + '</div></div>';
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
      resetBlock = '<div class="window-reset"><span' + (diff <= 0 ? ' class="affinity-yield"' : '') + '>' + esc(main) + '</span><small>' + esc(T('windowResetAtLabel') + ' · ' + fmtDateTime(ts, true)) + '</small></div>';
    }
    var note = pct == null ? '<div class="window-empty-note">' + esc(T('windowUnknownNote')) + '</div>' : '';
    return '<div class="window-card"><div class="window-head"><span>' + esc(label) + '</span></div>' + big +
      (pct != null ? meter(pct, toneFor(pct, low, 30), fmtPct(pct)) : '') + note + resetBlock + '</div>';
  }
  function drawerPaceHtml(a) {
    var cfg = state.ui.state.config;
    var w = a.long;
    var rem = w ? w.remaining : null;
    var ts = windowResetAt(w);
    if (rem == null || ts == null) {
      return '<p>' + esc(T('drawerScoreUnavailable')) + '</p><p>' + esc(T('drawerFormulaNote')) + '</p>';
    }
    var sec = ts - nowSec();
    if (sec <= 0) {
      return '<p>' + esc(T('drawerFormulaResetDue')) + '</p>';
    }
    var hours = sec / 3600;
    var denom = Math.max(hours, cfg.minimumHours);
    var base = denom > 0 ? rem / denom : null;
    var formula = T('drawerBaseFormula', { remaining: fmtScore(rem), hours: fmtScore(hours), min: fmtScore(cfg.minimumHours), base: fmtScore(base) });
    var compare = '';
    if (a.score != null && base != null) {
      var tol = Math.max(0.02, Math.abs(base) * 0.01);
      compare = Math.abs(a.score - base) <= tol ? T('drawerScoreMatches') : T('drawerScoreDiff', { score: fmtScore(a.score) });
    }
    return '<span class="formula">' + esc(formula) + '</span><p>' + esc(compare) + ' ' + esc(T('drawerFormulaNote')) + '</p>';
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
      box.innerHTML = '<div class="drawer-chart-empty">' + icon('trend') + '<strong>' + esc(T('drawerHistoryEmpty')) + '</strong><span>' + esc(T('drawerHistoryEmptyHint')) + '</span></div>';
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
    var eyebrow = $('drawer-eyebrow'), title = $('drawer-title'), subtitle = $('drawer-subtitle');
    var refreshBtn = $('drawer-refresh'), refreshLabel = $('drawer-refresh-label');
    if (refreshLabel) refreshLabel.textContent = T('refreshDrawer');
    eyebrow.textContent = T('drawerDetailsEyebrow');
    if (!a) {
      title.textContent = T('drawerMissingTitle');
      subtitle.innerHTML = '';
      body.innerHTML = '<div class="table-empty"><div class="table-empty-icon">' + icon('accounts') + '</div><strong>' + esc(T('drawerMissingTitle')) + '</strong><p>' + esc(T('drawerMissingText')) + '</p></div>';
      if (refreshBtn) refreshBtn.disabled = true;
      return;
    }
    title.textContent = a.name;
    subtitle.innerHTML = '<span class="plan-text">' + esc(planText(a.plan)) + '</span>' + statusBadge(a.status);
    if (refreshBtn) refreshBtn.disabled = state.ui.refreshing;
    var cfg = state.ui.state.config;
    var reason = reasonText(a.reason, false);
    var html = '';
    // Quota windows
    html += '<section class="drawer-section" aria-label="' + esc(T('windowShortLabel') + ' / ' + T('windowLongLabel')) + '"><div class="drawer-section-title"><span>' + esc(T('windowShortLabel') + ' · ' + T('windowLongLabel')) + '</span></div><div class="window-grid">' +
      windowCardHtml(a.short, 'short') + windowCardHtml(a.long, 'long') + '</div></section>';
    // Why
    html += '<section class="drawer-section"><div class="drawer-section-title"><span>' + esc(T('drawerWhy')) + '</span><span>' + esc(T('drawerWhyHint')) + '</span></div>' +
      '<div class="drawer-callout">' + icon('info') + '<div><strong>' + esc(reason || T('noneRecorded')) + '</strong>' +
      (a.failure ? '<span>' + esc(T('factFailure') + ': ' + a.failure) + '</span>' : '') + '</div></div></section>';
    // Pace formula
    html += '<section class="drawer-section"><div class="drawer-section-title"><span>' + esc(T('drawerPaceTitle')) + '</span><span>' + esc(T('drawerPaceHint')) + '</span></div><div class="drawer-formula">' + drawerPaceHtml(a) + '</div></section>';
    // Facts
    var updHtml = a.updated != null ? '<span title="' + esc(fmtFull(a.updated)) + '">' + esc(fmtDateTime(a.updated) + ' · ' + fmtAgo(a.updated)) + '</span>' : '—';
    var nextObj = fmtNext(a.next);
    var nextHtml = a.next != null ? '<span title="' + esc(nextObj.title) + '">' + esc(fmtDateTime(a.next) + ' · ' + nextObj.text) + '</span>' : '—';
    var prioHtml = a.priority != null ? '<span class="prio">' + esc(a.priority) + '</span>' : '—';
    var rankHtml = (a.rank != null && a.rank > 0) ? '<span class="rank' + (a.rank === 1 ? ' first' : '') + '">#' + esc(fmtScore(a.rank)) + '</span>' : '—';
    var scoreHtml = '<span class="score">' + esc(fmtScore(a.score)) + '</span>';
    html += '<section class="drawer-section"><div class="drawer-section-title"><span>' + esc(T('drawerDetailsEyebrow')) + '</span></div><dl class="facts">' +
      '<div class="fact"><dt>' + esc(T('factPriority')) + '</dt><dd>' + prioHtml + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factRank')) + '</dt><dd>' + rankHtml + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factScore')) + '</dt><dd>' + scoreHtml + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factStatus')) + '</dt><dd>' + statusBadge(a.status) + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factSource')) + '</dt><dd>' + esc(sourceText(a.source)) + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factConfidence')) + '</dt><dd>' + esc(confidenceText(a.confidence)) + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factUpdated')) + '</dt><dd>' + updHtml + '</dd></div>' +
      '<div class="fact"><dt>' + esc(T('factNextRefresh')) + '</dt><dd>' + nextHtml + '</dd></div>' +
      '<div class="fact wide"><dt>' + esc(T('factSelected')) + '</dt><dd>' + (a.selected != null ? esc(T('selectedCount', { n: a.selected })) : '—') + '</dd></div>' +
      '<div class="fact wide"><dt>' + esc(T('factFailure')) + '</dt><dd class="' + (a.failure ? 'failure' : '') + '">' + esc(a.failure || T('noneRecorded')) + '</dd></div>' +
      '<div class="fact wide"><dt>' + esc(T('factKey')) + '</dt><dd class="mono">' + esc(a.key) + '</dd></div>' +
      '</dl></section>';
    // History
    html += '<section class="drawer-section"><div class="drawer-section-title"><span>' + esc(T('drawerHistoryTitle')) + '</span><span>' + esc(T('drawerHistoryDesc')) + '</span></div>' +
      '<div id="drawer-history-legend"></div><div id="drawer-history-chart" class="drawer-chart-box"><div class="drawer-chart-empty"><span class="spinner" aria-hidden="true"></span><span>' + esc(T('boot')) + '</span></div></div></section>';
    html += '<p class="drawer-footnote">' + esc(T('drawerFootnote')) + '</p>';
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
    if (active.hasAttribute('data-action')) return { action: active.getAttribute('data-action'), key: active.getAttribute('data-key') || '' };
    return null;
  }
  function restoreFocus(root, spec) {
    if (!root || !spec) return;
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
      state.ui.history.q = ''; state.ui.history.mode = 'all'; state.ui.history.outcome = 'all'; state.ui.history.page = 1;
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
    if (action === 'restore-native') { restoreNative(); return true; }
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
    $('history-mode').addEventListener('change', function (e) {
      state.ui.history.mode = e.target.value; state.ui.history.page = 1; renderHistoryTable();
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
    applyLanguage(resolveLanguage());
    applyTheme(resolveTheme());
    loadState();
    setInterval(function () {
      if (document.hidden) return;
      if (state.ui.saving || state.ui.restoring || state.ui.clearing || state.ui.refreshing) return;
      if (!state.ui.state) return; // fatal view retries are user initiated
      loadState({ quiet: true });
    }, POLL_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
