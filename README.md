# push-all-in-cloud（改写版）

一个极简的推送网关：在 `.env` 中集中配置各渠道的 API Key 与默认推送模板，调用方只需：

```
服务 URL + 服务 API_KEY + 渠道名称
```

即可推送。已移除原项目自带网页配置端与 `GET /option`；同时保留 `/forward` 供需要临时指定渠道和配置的调用方使用。

## 快速开始

1. 准备配置文件：

```sh
cp .env.example .env
```

2. 编辑 `.env`：

- 把 `API_KEY` 换成自己的服务访问密钥。
- 按需修改 `HOST_PORT`（NAS 对外端口）和 `PORT`（容器内端口）。
- 在 `PUSH_CHANNELS`（JSON，单行）中配置渠道，例如：

```json
{
  "serverchan": {
    "type": "ServerChanTurbo",
    "apiKey": "your-serverchan-sendkey"
  },
  "dingtalk": {
    "type": "Dingtalk",
    "apiKey": "your-dingtalk-access-token",
    "template": { "msgtype": "markdown" }
  },
  "telegram": {
    "type": "Telegram",
    "apiKey": "your-telegram-bot-token",
    "config": { "TELEGRAM_CHAT_ID": 123456789 }
  }
}
```

3. 启动（默认拉取 GitHub Actions 发布到 GHCR 的镜像）：

```sh
docker compose up -d
```

如需本机从源码构建镜像，把 `docker-compose.yml` 中服务增加 `build: .` 后运行：

```sh
docker compose build
docker compose up -d
```

或使用其他镜像源：

```sh
DOCKER_IMAGE=your-registry/your-image:tag docker compose up -d
```

## 绿联 NAS 部署

使用 [docker-compose.ugreen.yaml](docker-compose.ugreen.yaml)：

1. 把 `.env.example` 复制为 `.env` 并修改。
2. 绿联 NAS Docker → 项目 → 新建项目 → 上传 `docker-compose.ugreen.yaml` 和 `.env`。
3. 创建并启动项目。
4. 访问端口由 `.env` 中的 `HOST_PORT` 决定，默认 `3000`；容器内固定 `3000`。

> 若 GHCR 私有仓库拉不到镜像，先在 NAS 上登录 GHCR，或把 `image` 改成可访问的镜像地址。

## 推送接口

```
POST http://{服务器地址}:{HOST_PORT}/push/{渠道名称}
Authorization: Bearer <API_KEY>
Content-Type: application/json

{
  "title": "标题",
  "desp": "内容（可选）",
  "option": { "msgtype": "text" }
}
```

`option` 可选，用于对本次推送覆盖 `.env` 中 `template` 的默认项。示例：

```sh
curl -X POST http://127.0.0.1:3000/push/serverchan \
  -H "Authorization: Bearer replace-me" \
  -H "Content-Type: application/json" \
  -d '{"title":"测试","desp":"来自 curl 的推送"}'
```

## 自定义临时推送接口

```
POST http://{服务器地址}:{HOST_PORT}/forward
Authorization: Bearer <FORWARD_API_KEY>
Content-Type: application/json

{
  "title": "标题",
  "desp": "内容（可选）",
  "type": "Ntfy",
  "config": { "NTFY_URL": "https://ntfy.sh", "NTFY_TOPIC": "topic" },
  "option": { "priority": 3 }
}
```

`/forward` 使用请求体中的 `type/config/option` 临时构造推送渠道，适合不走后台 `PUSH_CHANNELS` 的一次性推送。默认会校验 URL，阻止私网/环回/云元数据地址透传；只有在可信内网中才应设置 `ALLOW_PRIVATE_FORWARD=true`。生产环境必须配置 `FORWARD_API_KEY` 或显式设置 `ALLOW_PUBLIC_FORWARD=true`。

## GitHub Actions 镜像构建与推送

`.github/workflows/docker.yml` 会在以下情况构建并推送多架构（amd64/arm64）镜像到 GHCR：

- 手动触发 `workflow_dispatch`
- 推送到 `master` / `beta` 分支
- 推送 `v*` 标签
- 每周一 UTC 03:00 定时重建

镜像地址：`ghcr.io/0uzu0/push-all-in-cloud:latest`（master 分支），其他分支/标签也会生成对应 tag。发布到 GHCR 需要仓库开启 Packages 权限，工作流使用内置 `GITHUB_TOKEN` 登录，无需额外密钥。

## 配置说明

所有参数集中在 `.env` 中，两个 compose 文件都通过 `env_file` 读取：

- `API_KEY`：本服务的访问密钥。生产环境建议必须配置；否则需显式开启 `ALLOW_PUBLIC_PUSH=true`（不推荐）。
- `FORWARD_API_KEY`：`/forward` 的访问密钥；生产环境必须配置，或显式开启 `ALLOW_PUBLIC_FORWARD=true`。
- `ALLOW_PRIVATE_FORWARD`：是否允许 `/forward` 中的私网/环回地址；公网部署必须保持 `false`。
- `PUSH_CHANNELS`：渠道配置 JSON。每个渠道的键即调用方用的渠道名称；支持字段：
  - `type`：`push-all-in-one` 的渠道类名，如 `ServerChanTurbo`、`Dingtalk`、`Telegram`、`Ntfy`。
  - `apiKey`：该渠道主密钥（自动映射到对应渠道的 config 字段）。
  - `url`：支持自定义 URL 的渠道可填（如 `Ntfy`、`OneBot`、`Discord`）。
  - `config`：该渠道其他必填参数（如 `TELEGRAM_CHAT_ID`、`DINGTALK_SECRET`）。
  - `template`：默认推送 option 模板（如 `msgtype`、`priority`），可被单次请求的 `option` 覆盖。
  - `enabled`: 设为 `false` 可禁用渠道。
- 通用参数：`HOST_PORT`、`PORT`、`TIMEOUT`、`LOGFILES`、`RATE_LIMIT_MAX`、`RATE_LIMIT_WINDOW_MS`、`TRUST_PROXY`、`CORS_ORIGIN`、`TZ`。

## 审核与开发

```sh
pnpm install
pnpm typecheck
pnpm build
```

## 许可

AGPL-3.0
