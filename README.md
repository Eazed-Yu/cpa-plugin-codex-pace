# Codex Pace · Codex 额度调度

[English](README.en.md) · [安装与 Docker](docs/deployment.md) · [参数](docs/configuration.md) · [路由](docs/routing-algorithm.md) · [宿主兼容性](docs/compatibility.md) · [实测](docs/validation.md)

`cpa-codex-pace` 是 **CLIProxyAPI v8.1.40** 的 Linux 原生插件。它为 Codex 认证文件收集 5 小时和周额度，在宿主允许的最高可用 `priority` 层内，优先使用重置前最可能浪费的额度。不改 CPA 或 CPAMC 源码，不修改认证文件。默认 **Observe**：只给建议，不选账号。

![官方 CPAMC v1.29.9 中的插件页面，数据来自本地合成账号](docs/images/overview.png)

## 安装前先选角色

| 现有 CPA 路由 | 在 CPAMC 的插件配置中设置 `role` | 生效位置 |
| --- | --- | --- |
| 未启用 session-affinity | `scheduler`（默认） | 普通文件选择。仅在确认是裸内置 selector 时允许接管。 |
| 已启用 session-affinity | `advisor`（推荐） | 原生选择器邀请创建或替换绑定时提供候选；已有绑定仍由 CPA 决定。 |

不要为了使用 Pace 改动亲和性。普通 Scheduler 在亲和选择器**之前**调用，已有会话仍可能进去。若使用默认角色且开启了亲和，Pace 会让行；请在 CPAMC **插件 → Codex Pace → 设置** 中选择 `advisor`。同一实例不能同时启用这两种官方能力。配置变更后查看概览，未获得实际路由证据时显示“未知”。[调用顺序及十二项核查](docs/compatibility.md)

## 快速开始

1. 确认 CPA 版本和架构。从 [Releases](https://github.com/Eazed-Yu/cpa-plugin-codex-pace/releases) 下载对应平台的 ZIP 和 `checksums.txt`，或从源码 `make release`。首次安装时合并以下配置，不要覆盖已有条目。需已有受保护的 Management API 和 Codex 认证文件。

   ```yaml
   plugins:
     enabled: true
     dir: "plugins"
     configs:
       cpa-codex-pace:
         enabled: true
         priority: 0       # 插件注册顺序，不是账号优先级
         role: scheduler   # 已开启原生会话亲和时改为 advisor
   ```

2. 在停止 CPA 后，将已校验 ZIP 根目录的 `cpa-codex-pace.so` 放进 `plugins.dir`。不要同时安装多个版本。为 CPA 进程配置可写 `PACE_DATA_DIR`。要主动刷新，请通过 `PACE_MANAGEMENT_KEY_FILE` 挂载本机 CPA **管理密钥**文件，默认访问 `http://127.0.0.1:8317`。不填时保留被动观测，不能主动刷新。不要提供 Codex OAuth Token 或客户端 API Key。
3. 启动 CPA，登录同源 CPAMC。侧栏 **插件 → Codex 额度调度** 包含概览、账号队列、调度历史、设置。启用主动刷新时先点一次“刷新全部额度”，默认不在启动时全量查询。检查账号优先级、窗口、状态、回退原因和实际分布，再将模式改成 Pace 并保存。
4. 异常时在设置页选「关闭」并保存，CPA 会恢复自己选号。需要完全移除插件对 CPA 选择路径的影响时，在宿主插件列表禁用它。[卸载、更新、备份和故障排查](docs/deployment.md)

## 如何做决定

`Pace = 剩余百分点 / max(距重置小时数, 0.5)`。例如同层 A 剩 80%、10 小时后重置，得 8；B 剩 30%、2 小时后重置，得 15。先选 B。若 B 被降权，即使得分更高也不能越过可用的 A。5h 低额保护和短期并发分流只在当前层内生效。

- **Native** 不作推荐；**Observe** 记录建议但返回未处理；**Pace** 只在有充分证据时返回宿主候选。不会猜测实际选择，宿主未提供关联信息时显示未知。
- 最高层任一未耗尽候选额度不可信，整次选择交还 CPA。全部耗尽亦不拒绝业务；CPA 若尚未将其冷却，仍可能选到这些凭证。
- 仅读取宿主归一的响应头、被动信号和必要的名册字段。主动查询经本机 CPA `/api-call`，由 CPA 代填 `$TOKEN$`。调度路径不访问数据库、文件或网络。没有 OAuth 重登、自动降权、禁用、删除、改模型、重置额度或第二套会话绑定。
- Codex Sentinel 可选。双方只通过 CPA 原生账号 `priority` 协作，不共享数据库或 API。**只让 Pace 参与调度**。用户无需重写优先级，0 和负值同样有效。

## 开发、验证与发布

需要 Go 1.26.10、CGO、GCC、Make、Python 3.11+、OpenSSL；交叉构建还需 `gcc-aarch64-linux-gnu libc6-dev-arm64-cross`；修改前端时需 Node.js / npm。已提交单文件内嵌产物 `web/dist/index.html`，Go 编译不需要 npm 或 CDN。

```sh
make web              # 修改 web/src 后重新打包 web/dist/index.html
make test-race vet
make bench
make integration      # 下载并构建固定 commit 或使用已有 CPA_BIN
make release          # dist/ 下生成 amd64、arm64 的 .so、ZIP 和 checksums.txt
```

- [架构](docs/architecture.md) · [决策与参考](docs/decisions.md) · [实现及验收顺序](docs/implementation-plan.md)
- [真实宿主测试](docs/integration.md) · [CPAMC 交互及浏览器测试](docs/ui.md) · [发布与 CI](docs/release.md)
- [MIT](LICENSE) · [第三方许可说明](third_party/licenses.md)。这是独立项目，并非官方内置功能；本地打包不代表已发布 GitHub Release 或已上架 Store。
