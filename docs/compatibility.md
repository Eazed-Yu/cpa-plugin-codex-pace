# CPA 兼容性调查

目标：[CLIProxyAPI v8.1.40 / d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2](https://github.com/router-for-me/CLIProxyAPI/tree/d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2)。以下文件与行号相对于该提交；仅承诺官方本地 auth manager 路径，非 Home、自定义 SDK embedding 或其他 release。ABI v2，schema 16。不是根据接口示意推断。

## 请求路径和十二项核查

1. **顺序**。以 POST /v1/responses 为例：internal/api/server_routes.go:94 → sdk/api/handlers/openai/openai_responses_handlers.go:1251,1323 → handlers_execution.go:53–146 或 handlers_stream.go:626 → sdk/cliproxy/auth/conductor_execution.go Execute/ExecuteStream → executeMixedOnce:1930 / executeStreamMixedOnce:2674 → pickNextMixedWithLazyDiscovery:1900 → conductor_selection.go:3491 pickNextMixed。存在 Scheduler 走 Legacy:3198，先做可用性，再 :3340 pickViaPluginScheduler → plugin_scheduler.go PluginSchedulerPlan.Pick → internal/pluginhost/scheduler.go PickAuth → rpc_client.go:667 Pick。**未处理才**在 :3347 后执行 selector（可包 SessionAffinitySelector.Pick，selector.go:1912）。单 provider 路径 :2651–2850 对称。没有一般性的“绑定前置保护”。
2. **已有绑定**也可能进 scheduler.pick；执行器直接复用或 pin 可能使集合缩到一个或完全不经过。selector.go:1904 起，绑定可压过 priority；:2227 起还处理并发绑定竞争。禁止在这里用分数抢占。
3. **分层**。conductor_selection.go:1185 availableAuthsForSelector；有插件时 plan 可能先取全池以应对重载，但 pluginhost/scheduler.go:271 默认再截最高层。普通角色显式请求 scheduler_across_priorities，故按实际收到集合自行分层，不从名册补账号。
4. **可见性**。:1447 schedulerAuthCandidates 填入 ID、provider、authPriority（selector.go:802，含默认 0）、状态和安全属性，不发凭证 Metadata。跨层也非全部文件。advisor 只获 ID/provider/priority，不能假装知道模型。
5. **指定调用**。internal/pluginhost/host_callbacks.go:505–547（流式见 host_model_stream_callbacks.go）→ sdk/api/handlers/model_execution.go:121,159 WithPinnedAuthID → handlers.go:436 → conductor_selection.go:3263,3290。走 manager 时仍可进入 Scheduler，pin 限制在先；weighted 的全池记账不扩大选择范围。
6. **安全判据**。v8.1.40 在 :2667,3236 重写 session_affinity_model；:1224 selectionArgForSelector 仅对 :97 三种裸内置 selector 返回空串，亲和包装返回原模型。仅允许模型非空、键存在且为字符串空值的正常本地调用，缺失/非空/异常一律让行。此为版本特定源码不变量，不是跨版本 API 保证。额外跳过 pinned_auth_id、单候选、WebSocket 续接等；不查猜测的会话 ID。host.affinity.lookup 需要精确 namespace/model/session，无法代替父会话、LCP、alias、并发提交。
7. **重试**。conductor_execution.go:1951–2020,2689–2884 的 tried 在 :3296 被过滤。一次选择循环内已试账号被剔除，外层重试轮次/流重放可再试，不能永久拉黑。
8. **可用性**。:3259–3319 先判 disabled、provider、executor、eligibility、模型注册/别名、pin、tried，再 :1112 和 selector.go:1217 isAuthBlockedForModelWithOptions 处理模型级状态、冷却及恢复；weighted 排除零权重。Pace 不复活、不改权重。宿主返回全部不可用时插件可能根本没被调用。
9. **亲和及 WebSocket**。selector.go Pick/pickLCP/OnResult 和 session_binding_advisor.go:50–110 处理子会话、有效绑定、any/quota/never、模型级 never、TTL、失败重绑。advisor 仅在宿主发出新建/替换邀请时建议，跳过 preserve、pin、count、单候选；宿主可采纳并发获胜者。openai_responses_websocket.go:848 起维护 pin、失败重放；普通角色不接管有 execution_session_id/Upgrade 的请求。advisor 不见传输类型，只答复原生允许的候选。**同一实例不可兼任**：pluginhost/scheduler.go:398,416 排除 Scheduler，故配置必须二选一。无亲和时 advisor 不会参与普通路由。仅注册全量 Scheduler 已会改变 fast path，且 :3302 的 canInspectUnavailableAffinity 对全不可用有区别；严格还原无插件路径应禁用插件或使用 advisor。
10. **委托**。:1592 pickViaPluginScheduler 的 DelegateBuiltin 只支持 fill-first 或 round-robin，走单独 pickViaBuiltinScheduler，不等于按原配置回退，不可用于亲和。Pace 返回空响应，不 Reject、不 Exclude；其余插件或配置的 RR、fill-first、weighted RR（selector.go:1032,1086,1190）继续。全耗尽时 CPA 若未冷却仍可能选中这些账号，这是可用性优先的代价。
11. **链**。pluginhost/snapshot.go:258 按注册 priority 降序、同值 ID 升序；scheduler.go:17–62 首个有效处理终止，未处理可累积排除，非法选择跳过，错误可能终止请求。注册优先级不等于凭证 priority。只推荐部署一个调度决策者。
12. **热更新**。每次以当前候选和 priority 为准；重载 plan 与 pluginhost/scheduler.go:277 起保护重试。认证文件名册异步同步，非原子跨系统事务，替换检测有轮询延迟。不能凭旧名册覆盖新 priority。原生绑定并不因 Pace 分数变化而迁移。

## 数据与边界

internal/runtime/executor/helps/codex_quota.go:29 将 codex.rate_limits 归一成 X-Codex-*；codex_executor_terminal.go:396,567 区分 usage_limit_reached。sdk/pluginapi/types.go:2301 UsageRecord 有 AuthID、SelectionID 和 ResponseHeaders，非每次均有，未处理的 selection_id 不向后传播。internal/api/handlers/management/auth_files.go:672,745,881 提供 quota.signals、observed_at 与提取的账户声明。host.auth.list（pluginhost/auth_callbacks.go:779）不含全部声明；host.http.do 的 HTTPRequest 没有 auth_index。故主动刷新采用 CPAMC 相同的 /v0/management/api-call（api_tools.go:133–242，Codex :281–302）限定 GET wham/usage，由宿主按 auth_index 代填 $TOKEN$；不是请求 host.auth.get/get_runtime。绝不抓取或刷新 OAuth。无管理授权时保留被动观测。

CPAMC 98adea3 src/features/plugins/PluginResourcePage.tsx 使用菜单路径 iframe；pluginhost/management.go:121–198 区分公开壳 Resources 与鉴权 Routes。参考 [scheduler](https://help.router-for.me/cn/plugin/scheduler)、[callbacks](https://help.router-for.me/cn/plugin/host-callbacks)、[management](https://help.router-for.me/cn/plugin/management-api) 和 examples/plugin/scheduler/go，按真实版本覆核。
