# Goofish Frida RPC Client

一个基于 Frida 的闲鱼签名抓取与请求示例项目。

项目通过将 `goofish_rpc.js` 注入到 Android 端闲鱼进程，捕获 `mtopsdk.security.InnerSignImpl` 的签名实例，再由 `goofish_client.py` 通过 Frida RPC 调用签名逻辑，最终构造带签名请求访问闲鱼网关接口。

## 功能概览

- 连接 USB 或远程 Frida 设备
- 启动并附加 `com.taobao.idlefish`
- Hook `InnerSignImpl.getUnifiedSign`
- 通过 RPC 返回 `x-sign`、`x-sgext`、`x-mini-wua` 等签名字段
- 使用 Python 组装请求头并调用闲鱼接口
- 内置常见 SSL Pinning 绕过逻辑，便于调试和抓包

## 文件说明

- `goofish_client.py`：Python 客户端，负责连接设备、加载 Frida 脚本、请求签名并发起 HTTP 请求
- `goofish_rpc.js`：当前实际使用的 Frida RPC 脚本，包含 SSL Pinning 绕过、签名实例捕获和 RPC 导出
- `goofish.js`：较通用的 Hook/绕过脚本，包含更多 SSL Pinning 处理逻辑，适合调试参考

## 运行环境

- Python 3.9+
- Android 设备或模拟器
- 已安装并可用的 Frida
- 目标设备上运行中的 `frida-server`
- 已安装闲鱼 App（包名：`com.taobao.idlefish`）

## 安装依赖

```bash
pip install -r requirements.txt
```

如果你本机尚未安装 Frida 命令行工具，也可以额外安装：

```bash
pip install frida-tools
```

## 使用方式

### 1. 启动 Frida 服务

确保设备上的 `frida-server` 版本与本机 `frida` Python 包主版本兼容，并且设备可以被当前机器访问。

如果使用远程连接，确认 `frida.get_remote_device()` 能访问到目标设备。

如果使用 USB 连接，可将 `goofish_client.py` 中初始化方式改为：

```python
client = GoofishClient(device_type="usb")
```

### 2. 运行脚本

```bash
python goofish_client.py
```

脚本会执行以下流程：

1. 连接 Frida 设备
2. 启动闲鱼 App
3. 注入 `goofish_rpc.js`
4. 等待捕获签名实例
5. 调用签名 RPC
6. 请求 `mtop.taobao.idle.awesome.detail.unit/1.0/`

## 关键参数

`GoofishClient` 内置了一组默认参数，必要时需要按你的环境调整：

- `appkey`
- `ttid`
- `utdid`
- `umid`
- `uid`
- `sid`
- `app_ver`
- `base_url`

这些参数当前写在 `goofish_client.py` 的 `GoofishClient.__init__` 中。

## 示例接口

当前示例默认请求的是商品详情接口：

- API：`mtop.taobao.idle.awesome.detail.unit`
- Version：`1.0`

请求体中的 `itemId` 可以替换为你自己的商品 ID。

## 注意事项

- `uid`、`sid`、`utdid`、`umid` 这类设备和登录态参数不匹配时，接口大概率会失败
- 目标 App 版本变化后，`InnerSignImpl` 的方法签名或调用链可能变化，需要重新适配 `goofish_rpc.js`
- 本项目关闭了 HTTPS 证书校验，仅适合本地调试和逆向分析
- `requests.Session().send(..., verify=False)` 会忽略证书校验，不适合生产环境
- 如果长时间未捕获到签名实例，通常是 App 尚未完成加载，或 Hook 点已随版本变化

## 常见问题

### 连接超时

报错 `Timeout: sign instance not captured.` 时，优先检查：

- `frida-server` 是否正常运行
- 设备是否已被 Frida 正确识别
- 闲鱼当前版本是否仍存在 `mtopsdk.security.InnerSignImpl`
- App 是否已进入能触发签名逻辑的页面

### 签名失败

如果返回 `signInstance is null`、`cachedFactory is null` 或 `unifiedSignMethod is null`，说明 Hook 尚未成功捕获实例，或者类加载时机发生了变化。

### 请求失败

如果服务端返回风控、鉴权或签名错误，需要优先核对：

- App 版本与 `ttid`、`app_ver` 是否一致
- 登录态是否有效
- `data` 是否与实际请求格式一致
- 设备参数是否来自同一台真实设备环境

## 免责声明

本项目仅用于 Frida 调试、逆向分析与安全研究学习，请确保你的使用行为符合当地法律法规以及目标平台的服务条款。
