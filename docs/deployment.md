# 安装、备份与卸载

## Linux / systemd

1. 固定官方 **CPA v8.1.40**，使用启用了 CGO 插件支持的构建和官方 CPAMC **v1.29.9**。本项目仅支持本地账号管理模式。先备份原 CPA 配置，确认 `management.secret-key` 已启用，CPAMC 可正常登录，账号由 CPA 管理。安装前停止 CPA。原生库与宿主同进程运行，仅信任已审查的来源。
2. 从本地 `make release` 的 `dist/` 或受信任发布取得 ZIP。示例在 `dist/` 执行，按现场替换路径：

   ```sh
   set -eu
   case $(uname -m) in x86_64) arch=amd64;; aarch64|arm64) arch=arm64;; *) exit 1;; esac
   archive="cpa-codex-pace_0.1.0_linux_${arch}.zip"
   grep -F "  $archive" checksums.txt | sha256sum -c -
   unzip -o "$archive" cpa-codex-pace.so
   install -Dm755 cpa-codex-pace.so /opt/cli-proxy-api/plugins/cpa-codex-pace.so
   ```

   `plugins.dir` 指向该目录。检查 `file`、`ldd`，不要把 `.h`、测试探针、不同版本或两个架构同时放进去。校验和用于检查包完整性，不能代替验证发布者。项目不要求 Store；尚未上架时请手动安装。
3. 合并 [README](../README.md) 的 plugins 配置。注意 `role` 和 `enabled` 是同一级。不要调整任何凭证的 `priority`；不要修改已有 session-affinity。默认 `scheduler`，开启原生亲和时选 `advisor`。两种角色不能并存。可在 CPAMC 插件列表调整插件专有字段，或停机改插件节点。
4. 为进程创建私有可写数据目录。推荐通过 systemd 服务的 `Environment` + `LoadCredential` 注入管理密钥（是 CPA 管理密码明文，不是配置中的 bcrypt 散列、API 客户端 key 或 OAuth）：

   ```ini
   [Service]
   StateDirectory=codex-pace
   StateDirectoryMode=0700
   Environment=PACE_DATA_DIR=/var/lib/codex-pace
   Environment=PACE_MANAGEMENT_URL=http://127.0.0.1:8317
   LoadCredential=pace-key:/etc/cli-proxy-api/management-key
   Environment=PACE_MANAGEMENT_KEY_FILE=%d/pace-key
   ```

   `LoadCredential` 和 `%d` 需要支持它们的 systemd。否则传入服务用户可读的 0600 文件路径。管理密钥权限较大，插件不会把它返回页面、保存至 SQLite 或写入日志；密钥文件由部署者管理。无密钥可删掉最后两行，仅使用被动能力。不要把服务器日志、凭证目录或密钥文件放入公开目录。设置变更或轮换密钥后重新启动 CPA。
5. `systemctl daemon-reload`，按你的服务名启动 CPA。日志应出现 `plugin registered` 和 `plugin_id=cpa-codex-pace`。打开同源 `/management.html`，查看左侧“Codex 额度调度”，按 [页面说明](ui.md) 验收。先观察，再接管。建议首次主动刷新一个账号核对代理、套餐、窗口和下次刷新时间，再批量刷新。发起刷新返回 200 表示任务入队，不等于上游成功。

## Docker

官方 v8.1.40 使用 Debian Bookworm，选择 glibc ZIP。将插件复制到宿主机 `./plugins`，使用已配置的 `config.yaml`，其中 `plugins.dir: /CLIProxyAPI/plugins`、`oauth.auth-dir: /root/.cli-proxy-api`，CPA 在容器内的监听地址须可通过容器回环访问。按 [compose.example.yaml](../compose.example.yaml) 合并 volumes、environment 及 secrets，不要覆盖原有账号卷。密钥文件只包含本机同一管理密码；关闭主动查询则去掉对应 secret 与 `PACE_MANAGEMENT_KEY_FILE`。

```sh
docker compose -f compose.example.yaml config --quiet
docker compose -f compose.example.yaml up -d
docker compose -f compose.example.yaml logs cpa | grep cpa-codex-pace
```

示例只发布至宿主机回环。容器端口映射请求在 CPA 看来可能不是 localhost。CPAMC 若需跨网络访问，按 CPA 管理策略经受保护的 HTTPS 反向代理/VPN 访问，限制来源并使用强管理密码；不要为插件单独公开管理口。其他宿主功能所需端口按现有部署保留。插件自己的主动请求始终走**同一容器的回环**。每个 CPA 副本使用独立本地卷，不要共享 SQLite/WAL，尤其不要放在 NFS 上。

## 排查与回滚

- 没有侧栏：先确认全局/单插件均启用、文件名正确、CPU 和 libc 匹配，CPAMC 登录的是同一实例。检查 `/v0/management/plugins` 的 `menus`。资源页 `/v0/resource/plugins/cpa-codex-pace/index.html` 是公开空壳，单独 200 不等于管理鉴权通过。
- 策略未知：未配服务端管理密钥或策略查询失败。亲和状态未知：还没收到可判别的请求或 Advisor 邀请。看路由状态及真实请求历史，不要通过禁用亲和来试错。
- 没有额度：确认有支持的 Codex OAuth 文件、管理密钥有效、CPA 账号代理可达上游。一次失败保留最后有效窗口；普通 429 不会被推导为 5h 耗尽。名册失败指数重试，超过 90 秒不接管。出错前后可用 Native 模式对照。切勿在报告中附带令牌或完整请求。
- 存储异常：确认目录权限、空间、进程锁和 `pace.db` 完整性。初始化失败会停止后台采集、让行流量；不会自动删库。停机后备份**整个**数据目录，再恢复有效备份或换空目录重新以 Observe 启动。
- 版本升级与卸载：先在设置中选“一键恢复原生调度”，再从 CPAMC 插件列表禁用；停机后移走该 `.so`，备份/删除本插件目录和环境项。保留 auth 目录、其他插件目录及 CPA 配置；不需回写账号。不要删除正在使用的 `-wal`、`-shm`、锁文件或用 `docker compose down -v` 误删其他卷。重启后核对插件路由已消失。
