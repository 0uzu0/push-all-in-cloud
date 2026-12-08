# push-all-in-cloud（Server酱模式改写版）

保留原项目 17 个推送渠道，移除自带网页配置端、`GET /option` 和 `/forward`；只保留一个推送网关接口。渠道凭证、目标和默认模板全部写在 `docker-compose.yml`（绿联文件同理）；调用方只需要：

```
服务 URL + 服务 API_KEY + 渠道名称
```

## 渠道

`POST /push/{渠道名称}` 支持以下渠道（名称不区分大小写，也兼容原项目类名）：

| 渠道名 | 类名 | 主要环境变量 |
| --- | --- | --- |
| `serverchan` | ServerChanTurbo | `SERVER_CHAN_TURBO_SENDKEY` |
| `serverchan3` | ServerChanV3 | `SERVER_CHAN_V3_SENDKEY` |
| `email` | CustomEmail | `EMAIL_HOST/PORT/AUTH_USER/AUTH_PASS/TO_ADDRESS` |
| `dingtalk` | Dingtalk | `DINGTALK_ACCESS_TOKEN`, `DINGTALK_SECRET` |
| `wecom` | WechatRobot | `WECHAT_ROBOT_KEY` |
| `wecomapp` | WechatApp | `WECHAT_APP_CORPID/AGENTID/SECRET/USERID` |
| `feishu` | Feishu | `FEISHU_APP_ID/APP_SECRET/RECEIVE_ID` |
| `pushplus` | PushPlus | `PUSH_PLUS_TOKEN` |
| `igot` | IGot | `I_GOT_KEY` |
| `qmsg` | Qmsg | `QMSG_KEY`, `QMSG_QQ` |
| `xizhi` | XiZhi | `XI_ZHI_KEY` |
| `pushdeer` | PushDeer | `PUSH_DEER_PUSH_KEY`, `PUSH_DEER_ENDPOINT` |
| `discord` | Discord | `DISCORD_WEBHOOK` |
| `telegram` | Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
| `onebot` | OneBot | `ONE_BOT_BASE_URL`, `ONE_BOT_RECIEVER_ID` |
| `ntfy` | Ntfy | `NTFY_TOPIC`, `NTFY_URL` |
| `wxpusher` | WxPusher | `WX_PUSHER_APP_TOKEN`, `WX_PUSHER_UID` |

必填参数已填写的渠道才会启用；未填参数的渠道不会注册，`/push/{渠道名}` 返回 404。

## Docker Compose 部署

编辑 `docker-compose.yml` 的 `environment`，至少设置 `API_KEY` 和需要使用的渠道参数，然后启动：

```sh
docker compose up -d
```

默认使用 GitHub Actions 发布到 GHCR 的镜像 `ghcr.io/0uzu0/push-all-in-cloud:latest`。如需本地构建，先取消 compose 中 `build: .` 的注释，再运行 `docker compose build && docker compose up -d`。如需其他镜像源，直接修改 compose 中的 `image`。

所有参数直接在 `docker-compose.yml`（或 `docker-compose.ugreen.yaml`）的 `environment` 中修改，不再需要 `.env` / `env_file`。`.env.example` 只作为变量清单示例保留。

## 绿联 NAS 部署

使用 [docker-compose.ugreen.yaml](docker-compose.ugreen.yaml)：

1. 绿联 NAS Docker → 项目 → 新建项目 → 上传该文件。
2. 直接在文件里的 `environment` 修改 `API_KEY` 和渠道参数。
3. 创建并启动项目。

> 若 GHCR 私有仓库拉不到镜像，先在 NAS 上登录 GHCR，或把 `image` 改成可访问的镜像地址。

## 推送接口

```http
POST http://{服务器地址}:3000/push/{渠道名称}
Authorization: Bearer <API_KEY>
Content-Type: application/json

{
  "title": "标题",
  "desp": "内容（可选）",
  "option": { "msgtype": "text" }
}
```

`option` 可选，用于单次请求覆盖 compose 中渠道默认模板；普通调用只需 `title` 和 `desp`。

示例：

```sh
curl -X POST http://127.0.0.1:3000/push/serverchan \
  -H "Authorization: Bearer <API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"title":"测试","desp":"来自 curl 的推送"}'
```

上游返回明确业务失败（如企业微信 `errcode != 0`）时，网关返回 `502`，不会静默成功。响应头包含 `X-Push-Channel` 和 `X-Push-Type`，方便确认命中的渠道。

### 企业微信应用（WechatApp）手机端收不到

API 返回成功只代表企业微信已接收消息。手机端不显示通常与 `touser`、应用可见范围或客户端通知权限有关：

1. 确认 HTTP 200 且 `X-Push-Type: WechatApp`。
2. 如果 502，查看 `message` 中的企业微信 `errcode/errmsg`。
3. 把 `WECHAT_APP_USERID` 从 `@all` 改为明确成员 userid（多个用 `|` 分隔），并确认成员在应用可见范围内。
4. 确认企业微信 App 的通知权限、免打扰设置，且消息是在企业微信中查看；这不是普通微信个人消息。
5. 单次验证可用 `"option":{"msgtype":"text","touser":"你的userid"}` 覆盖默认模板。

## GitHub Actions 镜像构建与推送

`.github/workflows/docker.yml` 会在手动触发、推送 `master`/`beta`、推送 `v*` 标签和每周定时重建时构建并推送 amd64/arm64 镜像到 GHCR。镜像地址：`ghcr.io/0uzu0/push-all-in-cloud:latest`（master 分支）。

## 配置说明

通用参数：`NODE_ENV`、`TZ`、`PORT`、`TIMEOUT`、`NODEJS_HELPERS`、`LOGFILES`、`API_KEY`、`ALLOW_PUBLIC_PUSH`、`RATE_LIMIT_MAX`、`RATE_LIMIT_WINDOW_MS`、`TRUST_PROXY`、`CORS_ORIGIN`。渠道参数见上方渠道表，完整变量清单见 [.env.example](.env.example)。

生产环境必须配置 `API_KEY`；只有显式设置 `ALLOW_PUBLIC_PUSH=true` 才允许匿名调用（不推荐）。

## 审核与开发

```sh
pnpm install
pnpm typecheck
pnpm build
```

## 许可

AGPL-3.0
