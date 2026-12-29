# CPAMC 界面及验收

页面以官方 CPAMC **v1.29.9**（`98adea3111c90721ad458d7c9b547376e2829b9e`）为参照，作为 `ManagementRegistrationResponse.Resources` 的 `index.html` 注册。`PluginResourcePage.tsx` 会把已生效插件的菜单加载到 iframe。左侧中文菜单由宿主按插件提供的固定名称显示，内页中英文随 CPAMC 语言变化。不向宿主注入脚本、样式或菜单代码。

## 视觉与操作

- 对照 `src/styles/{themes,variables,layout,components}.scss`、`features/plugins/PluginsPage.module.scss` 和 `PluginViewSwitch.module.scss`。iframe 中没有第二套品牌导航、主题按钮或侧栏。页面顶部和抽屉为 CPAMC 浮动工具栏预留空间，标题、摘要行、胶囊分段控件、色板、字号和按钮采用同一套层次。
- 同源时读取父文档计算后的主题变量与字体，并监听 `data-theme` 切换，支持浅色、纯白、深色。独立打开时显示语言与主题开关，使用本地内嵌样式，不加载第三方脚本、字体、图表服务或 CDN。
- **概览**先用一句话说明当前状态，再列出关键数字、趋势、分布和最近 5 条记录。没有观测时显示空状态。说明文字统一放在“?”提示里，悬停、聚焦或点按都能打开，Esc 关闭。
- **账号**可搜索、筛选、排序和勾选刷新，额度与重置时间合并显示。窄屏允许表内横向滚动，点击账号打开详情抽屉，次要信息在“更多信息”里。排名是全局名册静态参考，不代表给定模型的候选名次。
- **历史**对比推荐与实际账号，可按结果筛选；缺少可靠关联时留空。**设置**有三种方式：关闭、只观察、智能调度。“常见情况”可一键填好推荐组合，保存后才生效；具体数值在“高级设置”里。选“关闭”即恢复 CPA 自己选号，不删除数据。

![官方 CPAMC 暗色主题内的账号抽屉，合成账号](images/drawer.png)

## 管理鉴权

公开资源只有页面和 `licenses.txt`，不返回账号或配置。所有数据写读都经过同源 CPA Management API，页面 CSP 限制 `connect-src` 和 `frame-ancestors` 为自身来源。CPAMC 若勾选记住密码，按当前官方管理文档读取同源 `cli-proxy-auth`；未保存时可为当前页临时输入管理密码，离开页面失效。插件不另存密码。只安装信任的插件，管理站点对外应使用 HTTPS。跨域独立托管面板不属于验证范围。

## 构建

前端位于 `web/`，采用 React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui (Base UI) + Vite (`vite-plugin-singlefile`)。修改源码后运行 `npm --prefix web install`（首次）和 `make web`，生成单文件 `web/dist/index.html` 并由 `management.go` 内嵌到插件动态库中。所有脚本与样式均内联打包，不引用外部 CDN 或 WebFont。
