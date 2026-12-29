# 构建、发布与部署产物

本文只描述 **Codex Pace 0.1.0** 的构建和发布。调度语义与安装参数见根目录 README 和 `docs/compatibility.md`。目标宿主为 **CLIProxyAPI v8.1.40**（commit `d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2`），插件 ABI v2 / schema 16。

## 1. 产物与平台

| 产物 | 路径 | 用途 |
| --- | --- | --- |
| Linux amd64 插件 | `dist/linux_amd64/cpa-codex-pace.so` | Debian/Ubuntu 宿主，包括 CPA 官方 bookworm Docker 镜像 |
| Linux arm64 插件 | `dist/linux_arm64/cpa-codex-pace.so` | 原生或 ARM64 模拟环境中的 glibc 宿主 |
| amd64 发布包 | `dist/cpa-codex-pace_0.1.0_linux_amd64.zip` | CPAMC/插件 Store 安装 |
| arm64 发布包 | `dist/cpa-codex-pace_0.1.0_linux_arm64.zip` | CPAMC/插件 Store 安装 |
| 校验文件 | `dist/checksums.txt` | 两个 zip 的 SHA-256，`sha256sum` 格式 |

官方 [CLIProxyAPI-Plugins-Store README](https://github.com/router-for-me/CLIProxyAPI-Plugins-Store) 要求：tag 是 `v0.1.0`，资产名使用去掉 `v` 的版本；每个平台 zip 根目录必须有对应动态库；本仓库只放这一个文件；不得有嵌套库、绝对路径或路径穿越；上传一个 `checksums.txt`。`scripts/package.sh` 与 `scripts/verify-release.sh` 按这个规则生成并复核。

默认 `make build` **只构建 linux_amd64**，方便本机调试。`make release-artifacts` 才构建两个架构并生成正式 zip。

## 2. 本机构建

要求：Go **1.26.10**、GNU make、Bash、Python 3.11+、CGO 编译器；修改前端时需要 Node.js / npm。`web/dist/index.html` 已作为单文件构建产物提交到仓库，修改 `web/src` 后先运行 `make web`。设置 `GITHUB_REPOSITORY=owner/cpa-plugin-codex-pace` 后构建脚本写入实际仓库链接，Actions 自动提供；未设置时默认使用 `Eazed-Yu/cpa-plugin-codex-pace`。

- Debian/Ubuntu amd64：`sudo apt-get install -y build-essential python3`
- Debian/Ubuntu 交叉编译 arm64：`sudo apt-get install -y gcc-aarch64-linux-gnu libc6-dev-arm64-cross`
- 默认编译器：amd64 使用 `gcc`，arm64 使用 `aarch64-linux-gnu-gcc`。可用 `CC` 覆盖；`VERSION` 可用 `VERSION=0.1.1` 覆盖。

```bash
make clean
make test-race
make build                         # dist/linux_amd64/cpa-codex-pace.so
make release-artifacts VERSION=0.1.0
make verify-release VERSION=0.1.0  # 校验 dist/checksums.txt 和 zip 内部布局
```

单独构建：

```bash
./scripts/build.sh linux_amd64
./scripts/build.sh linux_arm64
VERSION=0.1.0 ./scripts/package.sh
VERSION=0.1.0 ./scripts/verify-release.sh
```

构建参数：`-buildmode=c-shared`、`-trimpath`、`-buildvcs=false`、`-ldflags "-s -w -X main.version=<version>"`；amd64 固定 `GOAMD64=v1` 与 `-march=x86-64`，arm64 固定 `GOARM64=v8.0` 与 `-march=armv8-a`，避免在较老虚拟 CPU 上出现不支持的指令集。插件编译为 CGO 动态库，内含 SQLite；不需要目标机另装 SQLite 动态库。

### glibc 兼容性

**发布 zip 由 GitHub Actions 在 `golang:1.26.10-bookworm` 容器内构建**，与官方 CPA bookworm 镜像的 glibc 基线一致。不要在更新的发行版（例如 glibc 2.39 的 Ubuntu 24.04）上直接构建后当作可移植发布包；Go/SQLite 对 libc 的符号版本要求随链接器环境变化。本机 `make build` 用于同发行版部署；发布 zip 以 CI 产物为准。可用容器复现发布构建：

```bash
docker run --rm --platform linux/amd64 -v "$PWD:/src" -w /src \
  golang:1.26.10-bookworm bash -lc \
  'apt-get update && apt-get install -y --no-install-recommends build-essential python3 gcc-aarch64-linux-gnu libc6-dev-arm64-cross && make release-artifacts'
```

发布包面向 glibc（如 Debian bookworm、Ubuntu 22.04/24.04 和官方 CPA 容器）。Fedora/RHEL 等自带更新 glibc 且 ABI 兼容的宿主通常可直接使用，但需以 `ldd` 验证；非 glibc 宿主见下一节。

## 3. Alpine / musl 构建（可选）

**musl 插件不能用于官方 Debian/glibc CPA 二进制，glibc 插件也不能在纯 Alpine 中加载。** 如果自行使用 Alpine 版 CPA，请构建匹配的 musl 插件；它们不进入默认 Store zip，以免破坏标准资产名。

使用 Zig（推荐，支持跨架构）：

```bash
# Zig 可原生交叉编译 C，无需 sudo 安装 musl 工具链。
VERSION=0.1.0 ./scripts/build-musl.sh amd64
VERSION=0.1.0 ./scripts/build-musl.sh arm64
# 输出：dist/linux_amd64_musl/cpa-codex-pace.so 与 dist/linux_arm64_musl/cpa-codex-pace.so
```

也可设置 `ZIG=/path/to/zig`，或使用 `x86_64-linux-musl-gcc` / `aarch64-linux-musl-gcc`。有 Docker Buildx（含 arm64 模拟）时可自动在 `golang:1.26.10-alpine` 内编译并导出：

```bash
make musl-docker VERSION=0.1.0
```

之后把对应 `cpa-codex-pace.so` 放进 Alpine CPA 的插件目录并重启。不要将 musl 文件改名为官方 zips 发布。

## 4. 测试与集成

```bash
make test-race      # go test -race ./...
make vet
make bench          # go test -run '^$' -bench . -benchmem ./...
make integration    # 启动官方 CPA v8.1.40 二进制 + 模拟上游，无需真实账号
```

`make integration` 在 `CPA_BIN` 不存在时调用 `scripts/build-host.sh` 固定拉取并构建官方 commit `d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2`（缓存在 `.cache/CLIProxyAPI`），随后执行 `integration/host.py`。需要 `CPA_BIN` 可指向已有的同版本二进制；需要 `PACE_SO` 可指向待测 `.so`。集成测试只使用临时 auth 文件和 Python 模拟上游，不访问真实 Codex。设置 `CPA_DIR` 可改用另一个干净构建目录。集成测试既验证 `.so` 能被宿主实际加载，也验证 management API、资源页面及调度接管；单元测试不代替这项验证。

CI 的 `build-test` job 在 bookworm 容器中执行 race、vet、双架构编译、真实宿主集成、打包校验和 benchmark。测试结果以 Actions 实际日志为准；当前环境没有真实账号凭据，因此未声称验证真实 OpenAI 额度接口或实际订阅额度消耗。

## 5. GitHub Actions 发布流程

`.github/workflows/ci.yml`：每次 push/PR 运行测试、集成、双架构打包校验与 benchmark，保留构建产物 7 天。

`.github/workflows/release.yml`：

1. 推送 `v*` tag；job 检查 `v$(make -s print-version)` 与 tag 全等，否则失败。
2. 在 bookworm 容器中执行 race 测试和真实宿主集成。
3. 执行 `make release-artifacts`，生成两个 zip 和 `checksums.txt`。
4. 发布 job 下载产物，独立执行 `scripts/verify-release.sh`。
5. `gh release create` 创建 GitHub Release，附上两个 zip 与 `checksums.txt`；已存在 Release 时改用 `gh release upload --clobber`，便于失败重试。需要仓库 `GITHUB_TOKEN` 具备 `contents: write`（workflow 已声明）。

正常发版：

```bash
# 先确保 Makefile 中 VERSION 与本次 tag 一致
git tag -a v0.1.0 -m "Codex Pace v0.1.0"
git push origin v0.1.0
```

手动复核下载资产：

```bash
sha256sum -c checksums.txt
unzip -l cpa-codex-pace_0.1.0_linux_amd64.zip   # 只应有 cpa-codex-pace.so
file cpa-codex-pace.so                         # ELF 64-bit LSB shared object, x86-64
```

上架官方 Store 时只提交 `registry.json` 条目（id `cpa-codex-pace`），并提供上述 release 中 zip 与 `checksums.txt` 存在的证据；registry 不需要每次版本更新，发布新 GitHub Release 即用于更新检测。

## 6. 安装、升级、卸载与 Docker

项目尚未上架。校验 ZIP 并解压，把根目录的 `cpa-codex-pace.so` 放在 CPA 的 `plugins.dir`，在 CPA 配置中启用插件，再重启 CPA；完整示例见 [安装教程](deployment.md)。默认 observe 不接管。亲和性开启时需要显式选择 advisor 角色，详见 [调用路径](compatibility.md)。

从旧版本升级前停止 CPA 或禁用插件，备份插件数据库（默认位于插件数据目录；Docker 中必须把该目录挂载到卷外，不能在重建容器时丢弃）和 CPA 配置，替换 `.so` 后启动。zip 下载可用 `checksums.txt` 核对完整性。

卸载：先通过 CPAMC 切回 `native`（或禁用插件），停止 CPA，删除 `plugins/cpa-codex-pace.so` 及插件专属数据卷；插件没有修改 CPA 凭证、priority 或 CPA 核心配置，所以无需恢复认证文件。其他调度插件在 Pace 禁用后恢复接管。

Docker 使用官方的 `eceasy/cli-proxy-api:v8.1.40`，配置文件、auth 目录、插件目录、插件数据分别挂载。参见 [compose.example.yaml](../compose.example.yaml)。

## 7. 第三方许可与校验

根目录 `LICENSE` 为 MIT。Go module、SQLite 及传递依赖的许可证核查、完整文本与义务见 `third_party/licenses.md` 和 `third_party/licenses/`。发布前必须保证 `go.mod`/`go.sum` 与核查记录一致；新增依赖时重新执行核查并更新该文件。`scripts/verify-release.sh` 校验 ELF 位数、字节序、架构和动态库类型，但不替代在同架构真实 CPA 上的加载测试。
