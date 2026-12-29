# 第三方依赖与许可证

Codex Pace 自身以 MIT 许可证发布，见根目录 `LICENSE`。本插件是独立项目，不包含任何 Sentinel 源码、数据库或私有协议，也不复制 Quota Scheduler / Magpie 源码。构建和分发版本中直接或间接链接的第三方 Go module、C 库及其许可证义务如下。许可证原文随仓库保存在 `third_party/licenses/`，版本以 `go.mod`、`go.sum` 为准。

## 直接依赖

| Module / 组件 | 锁定版本 | 用途 | 许可证 | 义务与文本 |
| --- | --- | --- | --- | --- |
| `github.com/router-for-me/CLIProxyAPI/v8`（仅 SDK 包） | `v8.1.40` | 官方插件 API、ABI v2 与 native bridge | MIT | 保留版权与许可声明；`CLIProxyAPI-LICENSE.txt` |
| `github.com/mattn/go-sqlite3` | `v1.14.32` | 链接 SQLite C 实现，提供独立插件数据库 | MIT（Go 绑定）；SQLite 本身为 Public Domain | 保留 MIT 声明；不把绑定许可证误作 SQLite 独有许可；`go-sqlite3-LICENSE.txt`、`SQLite-PUBLIC-DOMAIN.txt` |
| `gopkg.in/yaml.v3` | `v3.0.1` | 解析插件 YAML 配置（如启用） | MIT + Apache-2.0（双许可文件） | 保留版权/NOTICE 与 Apache 2.0 全文；`yaml-v3-LICENSE.txt`、`yaml-v3-NOTICE.txt`、`Apache-2.0.txt` |

## 编译时传递依赖

以下模块由上述 SDK 或本插件实际 import 的包引入；`go mod tidy` 可能将它们标记为 `// indirect`。只把实际链接的包计入二进制，模块图中未编译的包不因此再分发。

| Module | 锁定版本 | 引入原因 | 许可证 | 文本 |
| --- | --- | --- | --- | --- |
| `github.com/MoeForge/moego` | `v0.1.0-alpha.6` | CLIProxyAPI SDK JSON 类型与 ABI v2 序列化 | MIT | `moego-LICENSE.txt` |
| `google.golang.org/protobuf` | `v1.34.1` | ABI v2 wire protobuf 运行时 | BSD-3-Clause（含专利附加许可） | `protobuf-LICENSE.txt`、`protobuf-PATENTS.txt` |
| `golang.org/x/sys` | `v0.49.0` | SDK 的跨平台系统适配（Linux 共享库构建未必链接其包） | BSD-3-Clause | `x-sys-LICENSE.txt` |

实际发布的插件链接 `libc`（glibc 或按文档另建的 musl）、Go 标准库运行时和 SQLite。Go 标准库按 BSD-3-Clause 分发，`go` 工具链的副本与许可证可从本机 `go env GOROOT` 获取；操作系统 libc 由目标宿主提供，不随插件 zip 再分发。SQLite 的公有领域声明随 `go-sqlite3` 融合源码保留在源码依赖中；为便于离线审阅另附 `SQLite-PUBLIC-DOMAIN.txt`。

## 许可证兼容性结论

MIT、BSD-3-Clause、Apache-2.0 与 Public Domain 对静态/动态链接和再分发兼容，允许本项目整体以 MIT 许可发布，但第三方文件仍保留其原始版权与许可证，MIT 不覆盖也不替代它们。Apache-2.0 要求保留 NOTICE 和许可证文本，并包含其专利终止条款；`third_party/licenses/` 已包含对应文本。插件不修改这些依赖的许可证头，不引入 GPL/AGPL/LGPL 代码。发布前应使用 `go mod tidy` 后复核本表与 `go list -deps`，若新增编译依赖，必须先追加许可证文本才可发版。

## 独立发布的核查记录

- 官方 CPAMC v1.29.9 的主题与交互规范用于样式适配与测试截图，MIT 声明见 CPAMC-LICENSE.txt。Go 运行时见 Go-LICENSE.txt。安装后可在 `/v0/resource/plugins/cpa-codex-pace/licenses.txt` 查看二进制随附的许可文本。
- CLIProxyAPI tag `v8.1.40`，commit `d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2`：根 LICENSE 为 MIT。
- Magpie main `246720a186c9c85ef1a5dfa3c30f793c5bbbc603`：根 LICENSE 为 MIT；仅作为行为参考，未复制源码。
- Codex Quota Scheduler `35fad07ec4d45e33875f34a37310bd2b3942704a`：根 LICENSE 为 MIT；仅作为集成思路参考，未复制源码。Pace 不调用、不读取也不依赖该插件。
- 本插件没有直接依赖 Sentinel，也没有引入新的 OSS 包到 Web UI：前端全部源码由本仓库提供，无 CDN、无 npm 运行时依赖。
