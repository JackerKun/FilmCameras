# 胶片标本室 · Film & Camera

一个可以离线浏览的胶片相机与胶卷档案。目前收录 **215 台相机**和 **64 款胶卷**，覆盖 135、120 和即时相机，适合在手机或电脑上浏览。

<p>
  <img src="./assets/exhibits/camera-cutouts/voigtlander-bessa-ii-front.webp" alt="Voigtländer Bessa II 折叠相机正面图" width="220">
  <img src="./assets/exhibits/camera-cutouts/minolta-tc1-front.webp" alt="Minolta TC-1 胶片相机正面图" width="170">
  <img src="./assets/exhibits/film-cassettes/portra400.webp" alt="Kodak PORTRA 400 胶卷暗盒图" width="120">
</p>

## 馆藏里有什么

- **相机档案**按品牌、画幅和类型筛选，也可以搜索型号或参数。详情包括镜头、对焦、测光、快门和过片方式，最多可以并排对比三台。
- **胶卷档案**提供感光度、冲洗工艺及曝光建议。部分胶卷支持切换 135 暗盒、120 卷轴和标签卡。
- **随机展品**在首页轮播，可暂停或切换。界面默认浅色，右上角可切换深色。
- **手机导航**可在底部切换首页、相机、胶卷和对比，适用于网页版及小红书小工具。

## 本地打开

下载项目后，双击 `index.html` 即可离线浏览。也可以在项目根目录启动本地服务，再访问 [Film & Camera](http://127.0.0.1:8693/)。

```bash
python3 -m http.server 8693 --bind 127.0.0.1
```

网页由 HTML、CSS、JavaScript 和本地图片组成，直接使用仓库里的目录数据即可运行。Python 和 Node.js 用于本地服务、数据维护、测试或打包。

## 部署到 GitHub Pages

在仓库的 **Settings → Pages** 中选择 **Deploy from a branch**，选中已推送的分支并将目录设为 **`/(root)`**。保存后从 Pages 设置页打开发布地址。网站入口是根目录的 `index.html`。[GitHub Pages 发布配置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 数据与素材

| 路径 | 用途 |
| --- | --- |
| `data/cameras.tsv`、`data/films.tsv` | 相机和胶卷的介绍与拍摄建议 |
| `data/camera-specs.tsv`、`data/camera-references.tsv` | 相机规格、功能与参考资料 |
| `data/catalog.js`、`data/catalog.json` | 网页读取的目录与打包脚本使用的数据 |
| `assets/archive/`、`assets/exhibits/` | 从 PhotoFrame 同步的原始素材与网页展示图 |

修改相机技术参数或参考资料后，重新生成两个目录文件。

```bash
python3 scripts/apply_camera_specs.py
```

修改展品介绍、胶卷数据或 PhotoFrame 贴图时，使用完整导入。此步骤需要 Python 3.9+、Pillow、Node.js 和本地 PhotoFrame 工作区。

```bash
python3 -m pip install Pillow
python3 scripts/import_photoframe.py ../PhotoFrame
```

相机正面图参考实机资料绘制，网页版档案保留来源链接。标记为「待补资料」的项目仍有待核实。欢迎通过 Issues 提交纠错，附上机型、具体版本及参考来源。

## 小红书离线小工具

打包运行需要 Python 3.9+、Pillow 和小红书小工具构建指南提供的 `audit_artifact.py`。将命令里的审计脚本路径换成本机实际位置。

```bash
python3 -m pip install Pillow
python3 scripts/build_minitool.py --audit /path/to/audit_artifact.py
```

生成的 `dist/Film-Camera-Xiaohongshu.zip` 内含入口、目录数据和展示图。打包脚本会把多张展品图合成图集，并检查 ZIP 是否超过 200 个文件或 10 MiB。`dist/` 是本地构建输出，GitHub Pages 直接使用仓库根目录的静态资源。上传离线包后，可在创服平台模拟器及 Android、iOS 客户端验证同一份包。

## 本地验证

启动本地服务后，在另一个终端运行浏览器检查。脚本覆盖首页轮播、手机和桌面布局、目录搜索、参数档案和机型对比。

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/smoke.cjs http://127.0.0.1:8693/
```

验证离线包时，先解压 ZIP 并从解压目录启动新的 HTTP 服务，再将测试地址改为该服务地址并加上 `--minitool`。
