# 实现与验收顺序

1. 锁定官方稳定 tag 和 commit；从 handlers 读到 manager、插件和 selector，确认 pin、热更、亲和及回退，形成 compatibility.md。
2. 以官方二进制 ABI 接入两个互斥角色；纯函数决策和窗口解析先用固定时钟验证。
3. 加入本地快照、SQLite 迁移、刷新和只读观测，验证错误、并发、取消、恢复。
4. 用 CPAMC Resource + Management 接入四页 UI；验证管理权限、脱敏、无 CDN。
5. 实际编译 CPA，加载 .so 并用合成账号和模拟响应测试；运行 race 与 benchmark；双架构打包，按 Store 校验；分别记录实测与未测试范围。
