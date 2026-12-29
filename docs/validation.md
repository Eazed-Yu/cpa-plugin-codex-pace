# 0.1.0 本地验收记录

环境：Linux amd64，Go 1.26.10，CGO，AMD Ryzen 7 H 255（测试进程 16 个逻辑 CPU）。官方 CPA v8.1.40 `d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2`，官方 CPAMC v1.29.9 `98adea3111c90721ad458d7c9b547376e2829b9e`。均未修改核心源文件。全部使用合成凭证、隔离数据库与本地模拟 Codex；未消耗真实订阅。

| 范围 | 本地结果 |
|---|---|
| `go test -race ./...`、`go vet ./...`、`go mod verify` | 通过；根包 63 个顶层 Go 测试，单独 `go test -race -cover -count=1 .` 语句覆盖率 78.5% |
| `make web-check` | 通过，387 组中英文键，资源与源码一致，无外部资源 |
| `python3 integration/host.py` 设置 `CPAMC_HTML`，使用官方 commit 编译的宿主 | `RESULT passed=85 failed=0`。含 84 组宿主检查和 1 组 Playwright 验收。[测试路径](integration.md) |
| Chromium + Playwright 1.63.0 | 官方管理页真实登录、侧栏加载已编译插件的 iframe、主题背景对齐、四页切换、账号搜索/抽屉、设置写入、移动布局通过。见 [概览](images/overview.png)、[抽屉](images/drawer.png)、[窄屏](images/mobile.png) |
| `make release`、`make verify-release` | 两种架构的 ELF、ZIP 根目录、CRC 与 SHA-256 检查通过，校验文件见 `dist/checksums.txt` |
| `CPA_IMAGE=eceasy/cli-proxy-api:v8.1.40 scripts/smoke-docker.sh` | 官方 amd64 镜像，两次隔离启动和注册均通过，第二次仍能读取同一数据卷；另测 Debian Bookworm + 源码编译 CPA，`docker compose -f compose.example.yaml config --quiet` 通过 |
| `scripts/smoke-arm64.sh` | QEMU user + arm64 官方源码交叉构建 CPA 成功加载 arm64 插件，管理鉴权请求返回 scheduler、observe、SQLite ok。需要 `qemu-user`、`qemu-user-binfmt`、`/usr/aarch64-linux-gnu` 及 `make host build-arm64`，或指定 `CPA_ARM_BIN`。不是物理 arm64 性能或全量路由测试 |

## Benchmark

运行 `go test -run '^$' -bench '^BenchmarkScheduler$' -benchmem -count=1 .`，使用同分候选、真实原子读写和并发压力算法，按 Go 默认 benchmark 迭代。**仅测 picker，不包括 ABI 编解码、宿主构造候选、回调入队或端到端请求**。

| 同层候选数 | 迭代 | ns/op | B/op | allocs/op |
|---:|---:|---:|---:|---:|
| 8 | 3,261,643 | 343.2 | 8 | 1 |
| 64 | 464,984 | 2,576 | 8 | 1 |
| 256 | 124,279 | 10,923 | 8 | 1 |

## 尚未验证

- 真实 Codex 订阅、将来可能变化的上游接口、长期生产流量、真实 Sentinel、远程 Home、不同 CPA 版本、跨域 CPAMC 和物理 ARM 机器未验证。以上是本地验收结果；远端构建以 [GitHub Actions](https://github.com/Eazed-Yu/cpa-plugin-codex-pace/actions) 为准，发布状态见 [Releases](https://github.com/Eazed-Yu/cpa-plugin-codex-pace/releases)。尚未上架官方 Store。
- 真实 WebSocket 连接/重放、流式故障后的所有路径、跨模型的 `session-affinity-rebind-on-models`、500 与 429 策略差异、TTL 长时间自然过期没有逐项执行；此类请求不使用自建绑定，普通角色不接管有亲和或续接标记的请求。Advisor 只响应原生选择器邀请。
- UI 指示反映最近一次可识别的调用，不是全局配置实时镜像。账号文件热替换与名册读取存在时间差。后台数据可能延迟，SQLite 异常时让行。`native` 是插件不干预，不保证恢复未加载插件时的 manager fast path，宿主禁用插件才能对此做严格对照。
