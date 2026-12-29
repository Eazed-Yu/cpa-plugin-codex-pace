# 决策记录

- Magpie [PR 517](https://github.com/yetone/magpie/pull/517)、[issue 717](https://github.com/yetone/magpie/issues/717)，main 246720a 的 internal/provider/routing.go:1178–1288 Allowance.pace 对预算取限制窗口，考虑短窗比例，internal/gateway/routing.go:4528–4615 汇集已知与未读并处理 resting。这里按需求用 30 分钟下限和可配置 5h 保护，不推测未知周预算、不消费 banked reset、不引入 Magpie 的钱包与路由状态。
- [Quota Scheduler](https://github.com/JefferyZhang2019/cpa-plugin-codex-quota-scheduler/tree/35fad07ec4d45e33875f34a37310bd2b3942704a) 的 scheduler.go、stream_observer.go、refresh.go、management.go 分别参考候选分层、事件和响应头、退避与资源注册。不同点：不读写令牌，不复制其调度优先级、巡检、凭证事务或会话逻辑。
- 官方 v8.1.40 的 advisor 是保留亲和性时的首选。普通角色不使用配置文件轮询结果推断单次请求是否安全，不委托内置策略。两者共用一个 ID、一份数据库与同一算法。
- 管理网关仅用于固定只读查询，管理密钥属于部署秘密，不由插件页面持久化。Store d98ea84 按 ID、版本和平台打包。
