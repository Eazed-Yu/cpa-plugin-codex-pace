# 真实 CPA 宿主集成测试

`integration/host.py` 启动**未修改的官方 CLIProxyAPI v8.1.40**（commit `d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2`），在真实 `plugins.dir` 中加载 `cpa-codex-pace.so`，经真实 HTTP `/v1/responses`、Auth Manager、Scheduler、Session Affinity、Usage 回调及 Management API 完成测试。不是 mock 宿主，也没有给 CPA 打补丁。

## 运行

```bash
# 1. 目标 CPA（可以使用 CI/本地缓存中的官方源码构建产物）
#    go build -o .cache/CLIProxyAPI/CLIProxyAPI ./cmd/server
# 2. 插件
make build
# 3. 完整黑盒测试
CPA_BIN="$PWD/.cache/CLIProxyAPI/CLIProxyAPI" \
PACE_SO="$PWD/dist/linux_amd64/cpa-codex-pace.so" \
python3 integration/host.py
# 或 make integration（Makefile 会构建 CPA 与本机插件）
```

需要 Go 1.26.10（额外编译仅用于测试的宿主回调插件）、Python 3.11+、`openssl` 命令、可执行的官方 CPA v8.1.40。`CPA_BIN` 缺省为 `.cache/CLIProxyAPI/CLIProxyAPI`，`PACE_SO` 缺省为 `dist/linux_amd64/cpa-codex-pace.so`。脚本退出码 0 表示全部通过，失败会逐条打印 `FAIL` 和最后 `RESULT passed=N failed=M`。

调试时可设 `PACE_KEEP=1` 保留临时目录（首行打印 `workdir=...`，含 CPA 日志、配置、fake auth 文件、SQLite 与证书），便于查看日志。测试结束不会自动删除用户数据：所有状态都位于 `tempfile` 临时目录（或 `PACE_KEEP` 的指定目录）内，进程退出后不保留服务。

## 完全本地、无真实额度消耗

- 每个账号是运行时生成的合成 Codex OAuth auth JSON（`type: codex`、合成 JWT、假 refresh token、一次性测试邮箱/账户 ID），从未使用真实账号，也不会调用 OpenAI OAuth 刷新或真实推理服务。
- 上游由 `host.py` 内嵌的 loopback TLS 代理模拟。每个 fake auth 文件带 `proxy_url`，CPA 进程通过 `SSL_CERT_FILE` 信任测试 CA（临时 `openssl` 生成）。代理响应合成 Codex SSE、429 和固定的 `chatgpt.com/backend-api/wham/usage` 查询；其他域名/路径返回 404，`auth.openai.com/oauth/token` 返回合成 `invalid_grant`。不会转发到互联网。
- CPA 进程设置 `HTTP_PROXY/HTTPS_PROXY=http://127.0.0.1:1` 阻断外部更新/目录请求（`NO_PROXY=127.0.0.1,localhost` 保留回环），并使用 `-local-model` 加载内置模型目录。
- 可控额度变化场景由内嵌的 loopback **CPA Management API mock** 提供：`GET /v0/management/auth-files` 返回合成账号（同 CPA 返回字段），`POST /v0/management/api-call` 按 `auth_index` 返回 wham/usage 形态 JSON 与 `X-Codex-*` 响应头。插件通过 `PACE_MANAGEMENT_URL`/`PACE_MANAGEMENT_KEY` 实际走 `gateway.go` 的只读查询路径；host 自己仍使用真实 CPA `/v0/management` 鉴权、`/v1/responses`、`/v8/management/credentials/verify` 和 Scheduler。
- 每个测试 CPA 使用独立随机端口、独立 auth-dir 与插件目录。启动时先让 mock 的 roster 返回 503，待脚本从真实 CPA 读取本次运行的 `auth_index` 后才放行，确保 `auth_index` 是真实 CPA 分配的而不是猜测值。

## 覆盖内容（基础流程 66 组，加扩展用例共 84 组，启用浏览器后 85 组）

| 验收项 | 实际验证 |
| --- | --- |
| 真实加载与 ABI | 官方 CPA `plugin_host` 加载 c-shared 插件，`/v0/management/plugins` 中 `registered=true / effective_enabled=true`；`state.role=scheduler/advisor` |
| Management 鉴权 | 无 key、错误 key 均 401/403；正确 CPA 管理 key 可访问；公开 CPAMC HTML 无需 key；HTML 不引用外部脚本/样式；settings 全量 schema 校验（非法 mode、越界阈值 400 且不落库） |
| native / observe / pace | native 模式 4 个新会话原生 round-robin 只落在 {A,B} 且不写调度事件；observe 6 个新会话同样由原生服务，事件记录 recommended 与空 actual；切到 pace 后仅在最高层按 Pace 选 B，actual 关联到 B |
| 严格优先级分层 | A/B=100、C=50、D=-100；D 的 Pace=100/h（大于其他所有账号）仍不能跨层。把 B 降为 -100 后新会话选 A；B 恢复、A 降权后选 B；A 恢复后只返回 {A,B} 顶层。禁用 A/B 后只选 C（虽然 D Pace 更高）；只余 D 时选择 D |
| Sentinel 协作语义 | 直接修改 auth JSON 的 `priority`（等价 Sentinel 降权/恢复会写入 CPA 的原生 priority），等真实 CPA `/v0/management/auth-files` 观察到新 priority 后发新会话；不调用 Sentinel 或读取其数据库 |
| 定向巡检/固定凭证 | `POST /v8/management/credentials/verify?name=c.json` 触发 CPA 原生 pinned 调用；上游只能收到 C，Pace 不改道 |
| 会话亲和性开启 | A/B 顶层，同 session 连续 3 轮固定；将绑定账号 priority 降到 -100，已绑定 session 的 2 轮仍固定；保持高优先级的另一账号服务所有新会话（4/4）；插件的调度事件带 `fallback=session_affinity, affinity=true` |
| 子会话继承 | 使用 CPA 官方 Codex Multi-Agent 头（`Session-Id`, `Thread-Id`, `X-Openai-Subagent: collab_spawn`, `X-Codex-Turn-Metadata` JSON），子会话实际沿用父会话绑定账号 |
| 亲和性关闭 | scheduler 角色：新会话按原生策略分布，不自行模拟 affinity；advisor 角色 + affinity 关闭时完全不介入原生路由（6 轮只落 {A,B}） |
| advisor 模式 | `role=advisor` 与 `session-affinity: true`：6 个新 session 全部由原生 affinity 绑定到 Pace 推荐的 B；重复轮次保持；B 降权后新会话转 A；状态 role=advisor，请求仍经过真实原生 SessionAffinitySelector |
| 额度采集与缓存 | 真实 `/api-call` 路径从 mock 解析 5h/week 剩余、reset、duration；`history` 端点有持久化点；`clear` 清空调度历史但保留当前额度；全部账号重启后先 `login(do_refresh=False)` 检查 SQLite 恢复的 B=30% 与评分，再手动刷新 |
| 额度耗尽与刷新故障 | 主动刷新返回非法 JSON 时保留上一有效 snapshot 并显示 `refresh_failed`，随后恢复；B 周额度 used=100% 时 `exhausted_long` 并被排除，A 接手；恢复新 reset deadline（推迟超过 300 秒，排除相对时间抖动）后重新进入 Pace；A 的 5h=0 时 `exhausted_short`，B 降权时允许下一层 C；恢复后重新参与 |
| 并发保护 | 24 个并发新会话全部 200，全部落最高层 {A,B}，A/B 均被选择（实际 burst balance，未全部集中到一个账号） |
| 热禁用/重载/单 worker | 通过 CPA `PATCH /v0/management/plugins/cpa-codex-pace/enabled` 禁用：插件状态路由移除、原请求纯原生；重新启用后 settings 仍为 pace，手动刷新恰好 4 次（不翻倍），新 Pace 请求正常 |
| 无候选/单候选 | 全禁用得到 CPA 自己的错误响应（不挂起、不返回 200）；恢复后服务正常；单候选 D 被原样选择 |
| 隐私 | 插件 `state` JSON 不包含测试邮箱明文、refresh token 或 JWT 签名；账号名称已脱敏，负 priority 原样保留 |

另外实测的用例：

- **真实管理 API**：不使用名册 mock，插件直接回调同一 CPA，读取 auth-files 和 strategy，通过 /api-call 以正确的合成凭证及代理命中本地 wham/usage。HTTP 业务响应头进一步更新余量；关闭管理密钥后测试 host.auth.list 和被动 Usage。覆盖 fill-first、weighted-round-robin 和全部耗尽回退。CPA 尚未冷却的凭证在回退时确实会被重新选中。
- **重绑矩阵**：用独立 CPA 进程和原生绑定，向绑定凭证注入合成 429，实际确认 any / quota 切换到另一账号且后续沿用，never 未跨账号。此组没有用临时 500 验证 any 与 quota 的差异。
- **定向模型回调**：单独编译 `integration/probe` 到临时目录，作为另一个没有 Scheduler 的独立原生插件加载。它使用 `host.model.execute` 的 AuthID 固定 C，验证上游只见 C；另验证 excluded_models 过滤。**不要部署测试插件**。
- **浏览器**：按 [UI 测试](ui.md) 设置 CPAMC_HTML，可在常规 84 项之外再执行一套真实 CPAMC 登录及插件页操作。

## 未由本套件证明的范围

- 不访问真实 OpenAI/Codex 服务，不验证真实订阅窗口数值、真实 OAuth 刷新、真实 429/usage_limit_reached 文案、WebSocket 传输或真实 Sentinel 插件。它们是刻意隔离的外部依赖；算法/解析/故障分类由 Go 单元测试补充，宿主层行为以 v8.1.40 源码与本地协议模拟验证。
- 配置取自实例节点顶层 `role`；兼容嵌套 `config.role` 但不推荐，顶层优先。面板只编辑声明的顶层字段。
- advisor 模式下，插件在首次被 CPA 调用 `AdviseSessionBinding` 之前 `state.affinity` 为 `unknown`（尚无实际绑定邀请，无法从请求证明 affinity 开）；首次 advisor 调用后变为 `on`。测试在请求后校验，不把未知状态伪装为已验证。
- 高并发测试验证不集中和高层约束，不提供固定比例；比例受 `TiePercent`、虚拟 finish、并发到达顺序影响。
