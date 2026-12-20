# AU画布

AU画布是一个本地优先的节点画布工作台，面向电商详情页工作流。项目库、节点、连线和素材保存在本机，支持从 `.xiaoyang` 导入项目。

## 当前能力

- 项目库主页、项目卡片、项目详情和返回项目库
- 节点菜单、端口拖线、剪线、Shift 改接、多选连线
- 电商详情工作流和本地项目自动保存
- 左侧「API 配置」入口与工作台「模型设置」共用同一套配置
- 「一键配置中转站」自动填入 `https://auttyt.top/v1`，读取模型列表并选择模型
- 文本模型和图片模型分别配置
- API Key 只从运行时输入，不写入源码、项目文件或 Git

「一键配置中转站」目前是客户输入自己 API Key 后读取模型的便捷配置流程。它不包含 FS88 那种登录账号、自动签发专用密钥的后端能力。

## 本地运行

需要 Python 3.11 或更新版本。在项目目录执行：

```bash
python3 server.py
```

然后打开终端输出的本机地址。项目库默认保存在 `~/Documents/AU画布/项目库`。

## macOS 桌面版

需要 macOS 14 或更新版本、Swift 编译器和一个可用的 CPython 运行时。构建脚本会生成 `AU画布.app`：

```bash
python3 desktop/build.py /tmp/AU画布.app
open /tmp/AU画布.app
```

如果使用自定义 Python 运行时，可以设置 `AU_PYTHON_RUNTIME`。教程 `.xiaoyang` 文件不随公开仓库发布，放入 `examples/tutorial.xiaoyang` 后桌面构建会自动打包。

## API 配置

打开项目库左侧栏底部的「API 配置」，或进入画布后点击右上角「模型设置」。填写客户自己的 API Key，点击「一键配置中转站」，软件会调用本地 `/api/models` 读取模型列表。远程服务地址要求使用 HTTPS，默认 AU 中转站地址为 `https://auttyt.top/v1`。

API Key 仅保存在当前应用会话中。关闭软件后需要重新输入。

## 测试

```bash
node --check canvas.js
node --check project-home.js
python3 -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.test.cjs
```

## 开源范围

仓库只包含源码、测试、桌面构建脚本和示例技能。原始 Windows 安装包、原包静态解析报告、本地教程案例和本机项目数据均不纳入版本库。

## License

MIT
