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

## 复现

`web/src/{template.html,style.css,app.js}` 是源文件。修改后运行 `make web web-check`。`web/test_static.py` 检查两种语言、接口、字段、合并结果和外部资源，Node 存在时还检查语法。

```sh
make host build
work=$(mktemp -d)
curl -fLsS https://github.com/router-for-me/Cli-Proxy-API-Management-Center/releases/download/v1.29.9/management.html -o "$work/management.html"
echo "63930daf9177d0796772922d5192db6db75cada7b6415b529a4a21c0fb5e675a  $work/management.html" | sha256sum -c -
npm install --prefix "$work" playwright@1.63.0
"$work/node_modules/.bin/playwright" install chromium
NODE_PATH="$work/node_modules" CPAMC_HTML="$work/management.html" PACE_PANEL_ONLY=1 \
  PACE_SCREENSHOTS="$work" python3 integration/host.py
```

浏览器仅将 `/management.html` 映射到未修改的官方文件，其余页面、插件资源和数据由真实 CPA 提供，浏览器禁止外部请求。脚本实际登录、从侧栏进入，检查三个主题与宿主背景一致、搜索及抽屉、历史表、设置保存与窄屏不产生页面级横向滚动。`CHROME_PATH` 可指定浏览器。去掉 `PACE_PANEL_ONLY` 会继续全部宿主用例。浏览器测试不在日常 Go CI 的必需依赖中。
